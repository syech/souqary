import prisma from '../db.mjs';
import { parseUnitInput, assertUnitNotBase } from '../units.mjs';

export function registerUnits(app, authRequired, ownerOnly) {
  // ---- SATUAN TAMBAHAN (FASE 20 T3) ----
  app.get('/api/products/:id/units', authRequired, async (req, res) => {
    const id = Number(req.params.id);
    const product = await prisma.product.findUnique({ where: { id }, select: { id: true } });
    if (!product) return res.status(404).json({ error: 'produk tidak ditemukan' });
    res.json(await prisma.productUnit.findMany({ where: { productId: id }, orderBy: { faktor: 'asc' } }));
  });

  app.post('/api/products/:id/units', authRequired, ownerOnly, async (req, res) => {
    try {
      const productId = Number(req.params.id);
      const product = await prisma.product.findUnique({ where: { id: productId } });
      if (!product) return res.status(404).json({ error: 'produk tidak ditemukan' });
      const input = parseUnitInput(req.body);
      assertUnitNotBase(input.nama, product.satuan);
      const dup = await prisma.productUnit.findFirst({
        where: { productId, nama: { equals: input.nama, mode: 'insensitive' } },
      });
      if (dup) return res.status(400).json({ error: `satuan "${input.nama}" sudah ada untuk produk ini` });
      const unit = await prisma.productUnit.create({ data: { productId, ...input } });
      await prisma.auditLog.create({
        data: {
          staffId: req.staff.id,
          aksi: 'create_unit',
          target: `product#${productId}`,
          detail: { id: unit.id, nama: unit.nama, faktor: unit.faktor, harga: unit.harga },
        },
      });
      res.status(201).json(unit);
    } catch (e) {
      res.status(400).json({ error: e.message });
    }
  });

  app.patch('/api/units/:id', authRequired, ownerOnly, async (req, res) => {
    try {
      const id = Number(req.params.id);
      const before = await prisma.productUnit.findUnique({ where: { id }, include: { product: { select: { satuan: true } } } });
      if (!before) return res.status(404).json({ error: 'satuan tidak ditemukan' });
      const input = parseUnitInput(req.body, { partial: true });
      if (input.nama) assertUnitNotBase(input.nama, before.product?.satuan);
      if (input.nama && input.nama.toLowerCase() !== before.nama.toLowerCase()) {
        const dup = await prisma.productUnit.findFirst({
          where: { productId: before.productId, nama: { equals: input.nama, mode: 'insensitive' } },
        });
        if (dup) return res.status(400).json({ error: `satuan "${input.nama}" sudah ada untuk produk ini` });
      }
      const unit = await prisma.productUnit.update({ where: { id }, data: input });
      await prisma.auditLog.create({
        data: {
          staffId: req.staff.id,
          aksi: 'update_unit',
          target: `unit#${id}`,
          detail: { productId: before.productId, sebelum: { nama: before.nama, faktor: before.faktor, harga: before.harga }, sesudah: input },
        },
      });
      res.json(unit);
    } catch (e) {
      res.status(400).json({ error: e.message });
    }
  });

  app.delete('/api/units/:id', authRequired, ownerOnly, async (req, res) => {
    try {
      const id = Number(req.params.id);
      const before = await prisma.productUnit.findUnique({ where: { id } });
      if (!before) return res.status(404).json({ error: 'satuan tidak ditemukan' });
      await prisma.productUnit.delete({ where: { id } });
      await prisma.auditLog.create({
        data: {
          staffId: req.staff.id,
          aksi: 'delete_unit',
          target: `unit#${id}`,
          detail: { productId: before.productId, nama: before.nama, faktor: before.faktor, harga: before.harga },
        },
      });
      res.json({ ok: true });
    } catch (e) {
      res.status(400).json({ error: e.message });
    }
  });
}
