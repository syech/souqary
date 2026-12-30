import prisma from '../db.mjs';

export function registerLedger(app, authRequired, ownerOnly) {
  // ---- LEDGER / LAPORAN (owner only) ----
  // FASE 19: filter `tipe` (income|expense) + `limit` untuk seksi Pemasukan/Pengeluaran.
  app.get('/api/ledger', authRequired, ownerOnly, async (req, res) => {
    const since = req.query.since ? new Date(req.query.since) : null;
    const tipe = ['income', 'expense'].includes(req.query.tipe) ? req.query.tipe : null;
    const limit = Math.min(Math.max(Number(req.query.limit) || 200, 1), 1000);
    const where = since ? { tanggal: { gte: since } } : {};
    if (tipe) where.tipe = tipe;
    const entries = await prisma.ledgerEntry.findMany({ where, orderBy: { tanggal: 'desc' }, take: limit });
    const [inc, exp] = await prisma.$transaction([
      prisma.ledgerEntry.aggregate({ where: { tipe: 'income', ...(since ? { tanggal: { gte: since } } : {}) }, _sum: { jumlah: true } }),
      prisma.ledgerEntry.aggregate({ where: { tipe: 'expense', ...(since ? { tanggal: { gte: since } } : {}) }, _sum: { jumlah: true } }),
    ]);
    res.json({
      saldo: (inc._sum.jumlah || 0) - (exp._sum.jumlah || 0),
      totalMasuk: inc._sum.jumlah || 0,
      totalKeluar: exp._sum.jumlah || 0,
      entries,
    });
  });
}
