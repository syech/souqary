import prisma from '../db.mjs';
import { defaultRekeningId } from '../rekening.mjs';
import { addStockTx, takeStockTx, addStock, takeStock } from '../batch.mjs';
import { expiryDate } from '../retail.mjs';
import { dbAmbang } from './threshold.mjs';

export function registerInventory(app, authRequired, ownerOnly) {
  // ---- STOK / CUSTOMER ----
  app.post('/api/products/:id/stock', authRequired, ownerOnly, async (req, res) => {
    const { qty, alasan } = req.body || {};
    if (!Number.isInteger(qty) || qty === 0) return res.status(400).json({ error: 'qty harus bilangan bulat ≠ 0' });
    const before = await prisma.product.findUnique({ where: { id: Number(req.params.id) } });
    if (!before) return res.status(404).json({ error: 'produk tidak ditemukan' });
    // FASE 20 T2: masuk → batch harian; keluar → FEFO (invariant stok == SUM(batch) terjaga)
    if (qty > 0) await addStock({ productId: before.id, qty, sumber: 'manual' });
    else await takeStock({ productId: before.id, qty: -qty });
    const after = await prisma.product.findUnique({ where: { id: before.id } });
    await prisma.auditLog.create({
      data: {
        staffId: req.staff.id,
        aksi: 'update_stock',
        target: `product#${before.id}`,
        detail: { nama: before.nama, dari: before.stok, ke: after.stok, alasan },
      },
    });
    res.json({ id: after.id, nama: after.nama, stok: after.stok });
  });

  // ---- BATCH & FEFO (FASE 20 T2) ----
  // Invariant: products.stok == SUM(product_batches.qty) — semua mutasi lewat lib/batch.mjs.
  app.get('/api/batches', authRequired, async (req, res) => {
    try {
      const where = {};
      if (req.query.productId) where.productId = Number(req.query.productId);
      const batches = await prisma.productBatch.findMany({
        where,
        orderBy: [{ productId: 'asc' }, { kadaluwarsa: { sort: 'asc', nulls: 'last' } }, { masuk: 'asc' }],
        include: { product: { select: { id: true, nama: true, satuan: true, stok: true } } },
        take: Number(req.query.limit) || 500,
      });
      res.json(batches);
    } catch (e) {
      res.status(400).json({ error: e.message });
    }
  });

  // Stok masuk: +batch (kode upsert / default harian) & +Product.stok atomik.
  app.post('/api/batches', authRequired, ownerOnly, async (req, res) => {
    try {
      const { productId, qty, kode, kadaluwarsa } = req.body || {};
      if (!Number.isInteger(qty) || qty < 1) return res.status(400).json({ error: 'qty harus integer > 0' });
      const product = await prisma.product.findUnique({ where: { id: Number(productId) } });
      if (!product) return res.status(404).json({ error: 'produk tidak ditemukan' });
      const r = await addStock({ productId: product.id, qty, kode, kadaluwarsa, sumber: 'manual' });
      await prisma.auditLog.create({
        data: {
          staffId: req.staff.id,
          aksi: 'update_batch',
          target: `batch#${r.batch.id}`,
          detail: { product: product.nama, kode: r.kode, qty, kadaluwarsa, stok: product.stok + qty },
        },
      });
      res.status(201).json({ ok: true, batch: r.batch, kode: r.kode });
    } catch (e) {
      res.status(400).json({ error: e.message });
    }
  });

  // Ubah kadaluwarsa / qty batch (re-adjust Product.stok atomik).
  app.patch('/api/batches/:id', authRequired, ownerOnly, async (req, res) => {
    const { kadaluwarsa, qty } = req.body || {};
    if (qty !== undefined && (!Number.isInteger(qty) || qty < 0)) return res.status(400).json({ error: 'qty harus integer >= 0' });
    try {
      const r = await prisma.$transaction(async (tx) => {
        const b = await tx.productBatch.findUnique({ where: { id: Number(req.params.id) }, include: { product: true } });
        if (!b) return { status: 404, error: 'batch tidak ditemukan' };
        const data = {};
        if (kadaluwarsa !== undefined) data.kadaluwarsa = kadaluwarsa ? new Date(kadaluwarsa) : null;
        if (qty !== undefined) data.qty = qty;
        if (!Object.keys(data).length) return { status: 400, error: 'tidak ada field untuk diubah' };
        if (qty !== undefined && qty !== b.qty) {
          await tx.product.update({ where: { id: b.productId }, data: { stok: { increment: qty - b.qty } } });
        }
        const after = await tx.productBatch.update({ where: { id: b.id }, data });
        return { after, b };
      });
      if (r.status) return res.status(r.status).json(r);
      await prisma.auditLog.create({
        data: {
          staffId: req.staff.id,
          aksi: 'update_batch',
          target: `batch#${r.after.id}`,
          detail: { product: r.b.product.nama, dari: { qty: r.b.qty, kadaluwarsa: r.b.kadaluwarsa }, ke: { qty: r.after.qty, kadaluwarsa: r.after.kadaluwarsa } },
        },
      });
      res.json({ ok: true, batch: r.after });
    } catch (e) {
      res.status(400).json({ error: e.message });
    }
  });

  // Alert: batch yang kadaluwarsa <= now + N hari (N dari Setting, fallback env).
  app.get('/api/batches/alert', authRequired, ownerOnly, async (req, res) => {
    try {
      const hari = await dbAmbang('BATCH_ALERT_HARI', 30);
      const batas = new Date(Date.now() + hari * 86400000);
      const batches = await prisma.productBatch.findMany({
        where: { qty: { gt: 0 }, kadaluwarsa: { lte: batas } },
        orderBy: { kadaluwarsa: 'asc' },
        include: { product: { select: { id: true, nama: true, satuan: true } } },
      });
      res.json({ hari, items: batches.map((b) => ({ ...b, hariSisa: Math.ceil((b.kadaluwarsa - Date.now()) / 86400000) })) });
    } catch (e) {
      res.status(400).json({ error: e.message });
    }
  });

  app.post('/api/products/:id/pembelian', authRequired, ownerOnly, async (req, res) => {
    const { qty } = req.body || {};
    if (qty == null || !Number.isInteger(qty) || qty < 1) return res.status(400).json({ error: 'qty harus bilangan bulat > 0' });
    const id = Number(req.params.id);
    try {
      const product = await prisma.product.findUnique({ where: { id } });
      if (!product) return res.status(404).json({ error: 'produk tidak ditemukan' });
      const harga = product.hargaModal != null ? product.hargaModal : 0;
      const total = qty * harga;
      await prisma.$transaction(async (tx) => {
        // 1) stok + qty (FASE 20 T2: lewat batch harian)
        await addStockTx(tx, { productId: id, qty, sumber: 'beli stok',kadaluwarsa:expiryDate(req.body.exp) });
        // 2) ledger expense (belum punya orderId karena ini pembelian biasa, bukan order)
        await tx.ledgerEntry.create({
          data: {
            tipe: 'expense',
            jumlah: total,
            catatan: `beli stok atomik produk#${id} qty${qty}`,
            rekeningId: await defaultRekeningId(tx),
          },
        });
        // 3) audit beli_stok
        await tx.auditLog.create({
          data: {
            staffId: req.staff.id,
            aksi: 'beli_stok',
            target: `product#${id}`,
            detail: { nama: product.nama, qty, hargaSatuan: harga, total },
          },
        });
      });
      const updated = await prisma.product.findUnique({ where: { id }, select: { id: true, nama: true, stok: true, hargaModal: true } });
      res.json({ id: updated.id, nama: updated.nama, stok: updated.stok, hargaModal: updated.hargaModal });
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  // ---- RETUR PEMBELIAN & PENDANAAN (FASE 19 — owner only, atomik) ----
  // Retur pembelian = balik stok ke supplier: stok -qty + ledger income (reversal biaya) + audit.
  app.post('/api/products/:id/retur-pembelian', authRequired, ownerOnly, async (req, res) => {
    const { qty } = req.body || {};
    if (!Number.isInteger(qty) || qty < 1) return res.status(400).json({ error: 'qty harus bilangan bulat > 0' });
    const catatan = req.body?.catatan ? String(req.body.catatan).slice(0, 200) : null;
    const id = Number(req.params.id);
    try {
      const r = await prisma.$transaction(async (tx) => {
        const product = await tx.product.findUnique({ where: { id } });
        if (!product) return { status: 404, error: 'produk tidak ditemukan' };
        if (product.stok < qty) return { status: 400, error: 'stok tidak cukup untuk retur' };
        const harga = product.hargaModal != null ? product.hargaModal : 0;
        const total = qty * harga;
        await takeStockTx(tx, { productId: id, qty }); // FASE 20 T2: keluar FEFO
        if (total > 0) await tx.ledgerEntry.create({
          data: {
            tipe: 'income',
            jumlah: total,
            catatan: `retur pembelian produk#${id} ${product.nama} qty${qty}`,
            rekeningId: await defaultRekeningId(tx),
          },
        });
        await tx.auditLog.create({
          data: {
            staffId: req.staff.id,
            aksi: 'retur_pembelian',
            target: `product#${id}`,
            detail: { nama: product.nama, qty, hargaSatuan: harga, total, catatan },
          },
        });
        return { ok: true, id, nama: product.nama, qty, total };
      });
      res.status(r.status || 201).json(r);
    } catch (e) {
      res.status(400).json({ error: e.message });
    }
  });
}
