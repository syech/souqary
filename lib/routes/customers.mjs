import prisma from '../db.mjs';
import { upsertCustomerTx } from '../customers.mjs';

export function registerCustomers(app, authRequired) {
  app.get('/api/customers', authRequired, async (req, res) => {
    res.json(await prisma.customer.findMany({ orderBy: { totalBelanja: 'desc' } }));
  });

  // Simpan pelanggan dari kasir (nama + kontak WA) — upsert by noWa, diaudit.
  app.post('/api/customers', authRequired, async (req, res) => {
    try {
      const r = await prisma.$transaction(async (tx) => {
        const saved = await upsertCustomerTx(tx, req.body || {});
        await tx.auditLog.create({
          data: {
            staffId: req.staff.id,
            aksi: 'save_customer',
            target: `customer#${saved.customer.id}`,
            detail: { nama: saved.customer.nama, noWa: saved.customer.noWa, baru: saved.baru, via: 'kasir' },
          },
        });
        return saved;
      });
      res.status(r.baru ? 201 : 200).json({ ...r.customer, baru: r.baru });
    } catch (e) {
      res.status(400).json({ error: e.message });
    }
  });
}
