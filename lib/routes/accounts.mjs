import prisma from '../db.mjs';
import { validasiTransfer, saldoPerRekening } from '../rekening.mjs';

export function registerAccounts(app, authRequired, ownerOnly) {
  // ---- REKENING / TRANSFER (FASE 19 — owner only) ----
  // Rekening master + transfer antar-rekening: 2 entri ledger atomik (expense dari, income ke).

  app.get('/api/rekening', authRequired, ownerOnly, async (req, res) => {
    try {
      res.json({ rekening: await saldoPerRekening() });
    } catch (e) {
      res.status(400).json({ error: e.message });
    }
  });

  app.post('/api/rekening', authRequired, ownerOnly, async (req, res) => {
    const nama = String(req.body?.nama || '').trim();
    if (nama.length < 2 || nama.length > 50) return res.status(400).json({ error: 'nama rekening 2–50 karakter' });
    const saldoMula = req.body?.saldoMula != null ? Number(req.body.saldoMula) : 0;
    if (!Number.isInteger(saldoMula)) return res.status(400).json({ error: 'saldoMula harus bilangan bulat' });
    try {
      const r = await prisma.rekening.create({ data: { nama, saldoMula } });
      await prisma.auditLog.create({
        data: { staffId: req.staff.id, aksi: 'buka_rekening', target: `rekening#${r.id}`, detail: { nama, saldoMula } },
      });
      res.status(201).json({ id: r.id, nama: r.nama, saldoMula: r.saldoMula });
    } catch (e) {
      if (e.code === 'P2002') return res.status(409).json({ error: 'nama rekening sudah ada' });
      res.status(400).json({ error: e.message });
    }
  });

  app.post('/api/rekening/transfer', authRequired, ownerOnly, async (req, res) => {
    const dari = Number(req.body?.dari), ke = Number(req.body?.ke);
    const jumlah = Number(req.body?.jumlah);
    const catatan = req.body?.catatan ? String(req.body.catatan).slice(0, 200) : null;
    try {
      const [rDari, rKe] = await prisma.$transaction([
        prisma.rekening.findUnique({ where: { id: dari } }),
        prisma.rekening.findUnique({ where: { id: ke } }),
      ]);
      if (!rDari || !rDari.aktif || !rKe || !rKe.aktif) return res.status(404).json({ error: 'rekening tidak ditemukan/nonaktif' });
      const semua = await saldoPerRekening();
      const saldoDari = semua.find((r) => r.id === dari)?.saldo || 0;
      const err = validasiTransfer({ dari, ke, jumlah, saldoDari });
      if (err) return res.status(400).json({ error: err });
      await prisma.$transaction(async (tx) => {
        await tx.ledgerEntry.create({ data: { tipe: 'expense', jumlah, rekeningId: dari, catatan: catatan ? `transfer ${rDari.nama}→${rKe.nama}: ${catatan}` : `transfer ${rDari.nama}→${rKe.nama}` } });
        await tx.ledgerEntry.create({ data: { tipe: 'income', jumlah, rekeningId: ke, catatan: catatan ? `transfer ${rDari.nama}→${rKe.nama}: ${catatan}` : `transfer ${rDari.nama}→${rKe.nama}` } });
        await tx.auditLog.create({
          data: {
            staffId: req.staff.id,
            aksi: 'transfer_rekening',
            target: `rekening#${dari}→rekening#${ke}`,
            detail: { dari: rDari.nama, ke: rKe.nama, jumlah, catatan },
          },
        });
      });
      res.status(201).json({ ok: true, dari: rDari.nama, ke: rKe.nama, jumlah });
    } catch (e) {
      res.status(400).json({ error: e.message });
    }
  });
}
