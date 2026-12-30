import prisma from '../db.mjs';

export function registerInvoices(app, authRequired, ownerOnly) {
  // ---- DAFTAR TRANSAKSI & INVOICE (FASE 19 — owner only, atomik) ----
  // "Transaksi" = order penjualan (model Order existing — tidak dibuat model
  // terpisah agar data tidak ganda). Invoice = dokumen formal per order:
  // nomor INV-tahun-seq unik, total disalin saat terbit (riwayat tetap akurat).
  app.get('/api/transaksi', authRequired, ownerOnly, async (req, res) => {
    try {
      const daftar = await prisma.order.findMany({
        where: { status: 'completed' },
        orderBy: { id: 'desc' },
        take: Number(req.query.limit) || 50,
        include: { invoice: true, customer: { select: { nama: true } } },
      });
      res.json(daftar);
    } catch (e) {
      res.status(400).json({ error: e.message });
    }
  });

  app.post('/api/transaksi/:id/invoice', authRequired, ownerOnly, async (req, res) => {
    const id = Number(req.params.id);
    try {
      const r = await prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM orders WHERE id=${id} FOR UPDATE`;
        const o = await tx.order.findUnique({ where: { id }, include: { invoice: true } });
        if (!o || o.status !== 'completed') return { status: 404, error: 'order selesai tidak ditemukan' };
        if (o.invoice) return { status: 400, error: 'order sudah punya invoice ' + o.invoice.nomor };
        if(await tx.auditLog.findFirst({where:{aksi:'retur_item',target:'order#'+id}}))return {status:400,error:'Pesanan telah diretur. Periksa rincian penjualan.'};
        const tahun = new Date().getFullYear();
        const n = await tx.invoice.count({ where: { createdAt: { gte: new Date(tahun, 0, 1) } } });
        const inv = await tx.invoice.create({ data: { orderId: o.id, nomor: `INV-${tahun}-${String(n + 1).padStart(4, '0')}`, total: o.total } });
        await tx.auditLog.create({ data: { staffId: req.staff.id, aksi: 'issue_invoice', target: `order#${o.id}`, detail: { nomor: inv.nomor, total: o.total } } });
        return inv;
      });
      res.status(r.status || 201).json(r);
    } catch (e) {
      res.status(400).json({ error: e.message });
    }
  });
}
