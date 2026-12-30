import prisma from '../db.mjs';
import { defaultRekeningId } from '../rekening.mjs';

export function registerFunding(app, authRequired, ownerOnly) {
  // Pendanaan = owner suntik uang ke toko: 1 entri income + audit, tanpa efek stok.
  app.post('/api/pendanaan', authRequired, ownerOnly, async (req, res) => {
    const jumlah = Number(req.body?.jumlah);
    const catatan = req.body?.catatan ? String(req.body.catatan).slice(0, 200) : null;
    const rekeningId = req.body?.rekeningId ? Number(req.body.rekeningId) : null;
    if (!Number.isInteger(jumlah) || jumlah < 1) return res.status(400).json({ error: 'jumlah harus bilangan bulat > 0' });
    try {
      let target = await defaultRekeningId();
      if (rekeningId) {
        const acc = await prisma.rekening.findUnique({ where: { id: rekeningId } });
        if (!acc || !acc.aktif) return res.status(404).json({ error: 'rekening tidak ditemukan/nonaktif' });
        target = rekeningId;
      }
      const nama = (await prisma.rekening.findUnique({ where: { id: target } }))?.nama || 'Kas';
      await prisma.$transaction(async (tx) => {
        await tx.ledgerEntry.create({ data: { tipe: 'income', jumlah, rekeningId: target, catatan: catatan ? `pendanaan: ${catatan}` : 'pendanaan' } });
        await tx.auditLog.create({
          data: { staffId: req.staff.id, aksi: 'pendanaan', target: `rekening#${target}`, detail: { nama, jumlah, catatan } },
        });
      });
      res.status(201).json({ ok: true, jumlah, rekening: nama });
    } catch (e) {
      res.status(400).json({ error: e.message });
    }
  });
}
