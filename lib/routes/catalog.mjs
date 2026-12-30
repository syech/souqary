import prisma from '../db.mjs';
import { parseProdukInput } from '../product-input.mjs';
import { addStockTx, takeStockTx } from '../batch.mjs';
import { expiryDate, shopDay, stockInfo, trend } from '../retail.mjs';
import { dbAmbang } from './threshold.mjs';

export function registerCatalog(app, authRequired, ownerOnly) {
  app.get('/api/trend', authRequired, ownerOnly, async (req,res)=>{
    const days={hour:1,day:8,week:51,month:220};
    const period=String(req.query.period);
    if(!Object.hasOwn(days,period)) return res.status(400).json({error:'Periode tidak valid'});
    const now=new Date();
    const orders=await prisma.order.findMany({
      where:{status:'completed',tanggal:{gte:new Date(+now-days[period]*86400000),lte:now}},
      select:{id:true,tanggal:true,total:true}
    });
    await (await import('../reports.mjs')).applyReturns(orders);
    res.json(trend(period,orders,now));
  });

  app.get('/api/products', authRequired, async (req, res) => {
    const isOwn = req.staff.role === 'owner';
    const ambangStok = await dbAmbang('LOW_STOCK_THRESHOLD', 10); // DB overrides env; sama semantik dengan cron stok rendah
    const today=shopDay();
    const products = (await prisma.product.findMany({
      where: isOwn ? {} : { aktif: true },
      include: { tiers: true, units: true, batches:{select:{id:true,kode:true,kadaluwarsa:true,qty:true,masuk:true}} },
      orderBy: { nama: 'asc' },
    })).map(p => ({ ...stockInfo(p,today), rendah: p.stok <= ambangStok }));
    // hargaModal = data internal owner — jangan pernah sampai ke kasir
    res.json(isOwn ? products : products.map(({ hargaModal, batches, ...rest }) => rest));
  });

  app.post('/api/products', authRequired, ownerOnly, async (req, res) => {
    try {
      const input = parseProdukInput(req.body);
      const dup = await prisma.product.findFirst({ where: { nama: { equals: input.nama, mode: 'insensitive' } } });
      if (dup) return res.status(400).json({ error: `produk "${input.nama}" sudah ada (#${dup.id})` });

      const produkBaru = await prisma.product.create({
        data: {
          nama: input.nama,
          kategoriDasar: input.kategoriDasar,
          satuan: input.satuan,
          stok: input.stok,
          hargaDasar: input.hargaDasar,
          hargaModal: input.hargaModal,
          kemasanPorsi: input.kemasanPorsi ?? null,
          deskripsi: input.deskripsi ?? null,
          aktif: true,
          tiers: { create: input.tiers },
          // FASE 20 T2: stok awal → batch AWAL (invariant stok == SUM(batch))
          batches: input.stok > 0
            ? { create: { kode: 'AWAL', kadaluwarsa:expiryDate(req.body.exp), qty: input.stok, sumber: 'awal' } }
            : undefined,
        },
        include: { tiers: true, units: true },
      });
      await prisma.auditLog.create({
        data: {
          staffId: req.staff.id,
          aksi: 'create_product',
          target: `product#${produkBaru.id}`,
          detail: { nama: produkBaru.nama, kategoriDasar: input.kategoriDasar, satuan: input.satuan, stok: input.stok, hargaDasar: input.hargaDasar, hargaModal: input.hargaModal, jumlahTier: input.tiers.length },
        },
      });
      res.status(201).json(produkBaru);
    } catch (e) {
      res.status(400).json({ error: e.message });
    }
  });

  // Edit produk lengkap (owner): nama, kategori, satuan, stok, harga dasar, modal, kemasan, tier.
  app.put('/api/products/:id', authRequired, ownerOnly, async (req, res) => {
    try {
      const id = Number(req.params.id);
      const before = await prisma.product.findUnique({ where: { id }, include: { tiers: true, units: true } });
      if (!before) return res.status(404).json({ error: 'produk tidak ditemukan' });
      const input = parseProdukInput(req.body);
      const dup = await prisma.product.findFirst({ where: { nama: { equals: input.nama, mode: 'insensitive' } } });
      if (dup && dup.id !== id) return res.status(400).json({ error: `produk "${input.nama}" sudah ada (#${dup.id})` });
      if (input.satuan.toLowerCase() !== before.satuan.toLowerCase() && (before.units || []).length) {
        return res.status(400).json({ error: 'hapus satuan tambahan dulu sebelum mengganti satuan dasar' });
      }

      const updated = await prisma.$transaction(async (tx) => {
        await tx.priceTier.deleteMany({ where: { productId: id } });
        // FASE 20 T2: stok tidak di-set langsung — selisih lama vs baru lewat batch (invariant)
        const delta = Number(input.stok) - Number(before.stok);
        if(req.body.batchId && req.body.exp!==undefined){
          const result=await tx.productBatch.updateMany({
            where:{id:Number(req.body.batchId), productId:id,qty:{gt:0}},
            data:{kadaluwarsa:expiryDate(req.body.exp)}
          });
          if(!result.count) throw new Error('Batch berubah. Muat ulang produk.');
        }
        if (delta > 0) await addStockTx(tx, { productId: id, qty: delta, sumber: 'manual',kadaluwarsa:expiryDate(req.body.newExp) });
        else if (delta < 0) await takeStockTx(tx, { productId: id, qty: -delta });
        return tx.product.update({
          where: { id },
          data: {
            nama: input.nama,
            kategoriDasar: input.kategoriDasar,
            satuan: input.satuan,
            hargaDasar: input.hargaDasar,
            hargaModal: input.hargaModal,
            // field yang tidak dikirim UI (deskripsi) / opsional tetap dipertahankan bila undefined
            kemasanPorsi: input.kemasanPorsi === undefined ? before.kemasanPorsi : input.kemasanPorsi,
            deskripsi: input.deskripsi === undefined ? before.deskripsi : input.deskripsi,
            tiers: { create: input.tiers },
          },
          include: { tiers: true, units: true },
        });
      });

      const normTiers = (ts) => [...(ts || [])]
        .map((t) => ({ qtyMinimum: t.qtyMinimum, harga: t.harga }))
        .sort((a, b) => a.qtyMinimum - b.qtyMinimum);
      const perubahan = {};
      for (const key of ['nama', 'kategoriDasar', 'satuan', 'stok', 'hargaDasar', 'hargaModal', 'kemasanPorsi', 'deskripsi']) {
        if (before[key] !== updated[key]) perubahan[key] = { dari: before[key], ke: updated[key] };
      }
      if (JSON.stringify(normTiers(before.tiers)) !== JSON.stringify(normTiers(updated.tiers))) {
        perubahan.tiers = { dari: normTiers(before.tiers), ke: normTiers(updated.tiers) };
      }
      await prisma.auditLog.create({
        data: {
          staffId: req.staff.id,
          aksi: 'update_product',
          target: `product#${id}`,
          detail: { nama: updated.nama, perubahan },
        },
      });
      res.json(updated);
    } catch (e) {
      res.status(400).json({ error: e.message });
    }
  });

  app.post('/api/products/:id/toggle', authRequired, ownerOnly, async (req, res) => {
    try {
      const id = Number(req.params.id);
      const before = await prisma.product.findUnique({ where: { id } });
      if (!before) return res.status(404).json({ error: 'produk tidak ditemukan' });
      const targetAktif = req.body?.aktif !== undefined ? Boolean(req.body.aktif) : !before.aktif;
      const updated = await prisma.product.update({
        where: { id },
        data: { aktif: targetAktif },
        include: { tiers: true },
      });
      await prisma.auditLog.create({
        data: {
          staffId: req.staff.id,
          aksi: 'update_product_status',
          target: `product#${id}`,
          detail: { nama: updated.nama, aktifSebelum: before.aktif, aktifSesudah: updated.aktif },
        },
      });
      res.json(updated);
    } catch (e) {
      res.status(400).json({ error: e.message });
    }
  });
}
