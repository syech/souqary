import prisma from '../db.mjs';
import { addStockTx } from '../batch.mjs';

export function registerPurchaseOrders(app, authRequired, ownerOnly) {
  // ---- PURCHASE ORDER (FASE 19 — owner only, atomik) ----
  // Rencana beli ke supplier. 'receive' = stok +qty (1 tx: status + stok + audit).
  // Pembayaran stok tetap lewat endpoint pembelian biasa (ledger di sana).
  app.post('/api/po', authRequired, ownerOnly, async (req, res) => {
    const supplier = String(req.body?.supplier || '').trim();
    const items = Array.isArray(req.body?.items) ? req.body.items : [];
    if (supplier.length < 2 || supplier.length > 50) return res.status(400).json({ error: 'supplier 2–50 karakter' });
    if (!items.length) return res.status(400).json({ error: 'items minimal 1' });
    for (const it of items) {
      if (!String(it?.nama || '').trim()) return res.status(400).json({ error: 'nama item wajib' });
      if (!Number.isInteger(it?.qty) || it.qty < 1) return res.status(400).json({ error: 'qty item harus bilangan bulat > 0' });
    }
    try {
      const r = await prisma.$transaction(async (tx) => {
        const po = await tx.purchaseOrder.create({
          data: {
            supplier,
            items: { create: items.map(it => ({ nama: String(it.nama).trim(), qty: it.qty, productId: it.productId ? Number(it.productId) : null, harga: it.harga != null ? Number(it.harga) : null })) },
          },
          include: { items: true },
        });
        await tx.auditLog.create({ data: { staffId: req.staff.id, aksi: 'po_create', target: `po#${po.id}`, detail: { supplier, items: po.items.map(i => ({ nama: i.nama, qty: i.qty })) } } });
        return po;
      });
      res.status(201).json(r);
    } catch (e) {
      res.status(400).json({ error: e.message });
    }
  });

  app.get('/api/po', authRequired, ownerOnly, async (req, res) => {
    try {
      const status = ['pending', 'received'].includes(req.query.status) ? req.query.status : null;
      res.json(await prisma.purchaseOrder.findMany({ where: status ? { status } : {}, orderBy: { id: 'desc' }, include: { items: true } }));
    } catch (e) {
      res.status(400).json({ error: e.message });
    }
  });

  app.post('/api/po/:id/receive', authRequired, ownerOnly, async (req, res) => {
    const id = Number(req.params.id);
    try {
      const r = await prisma.$transaction(async (tx) => {
        const po = await tx.purchaseOrder.findUnique({ where: { id }, include: { items: true } });
        if (!po) return { status: 404, error: 'PO tidak ditemukan' };
        if (po.status !== 'pending') return { status: 400, error: 'PO sudah diterima' };
        const hasil = [];
        for (const it of po.items) {
          if (!it.productId) { hasil.push({ nama: it.nama, qty: it.qty, stok: null }); continue; }
          const p = await tx.product.findUnique({ where: { id: it.productId } });
          if (!p) { hasil.push({ nama: it.nama, qty: it.qty, stok: null }); continue; }
          // FASE 20 T2: stok masuk lewat batch (kode harian, sumber PO#id)
          await addStockTx(tx, { productId: p.id, qty: it.qty, sumber: `PO#${po.id}` });
          const after = await tx.product.findUnique({ where: { id: p.id } });
          hasil.push({ nama: it.nama, qty: it.qty, stok: after.stok });
        }
        await tx.purchaseOrder.update({ where: { id }, data: { status: 'received' } });
        await tx.auditLog.create({ data: { staffId: req.staff.id, aksi: 'po_receive', target: `po#${id}`, detail: { supplier: po.supplier, hasil } } });
        return { id, hasil }; // tanpa field status: res.status(r.status || 201) memakai status numerik dari jalur gagal
      });
      res.status(r.status || 201).json(r);
    } catch (e) {
      res.status(400).json({ error: e.message });
    }
  });
}
