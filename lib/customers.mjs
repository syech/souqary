// Pelanggan: upsert by noWa (unik). Dipakai endpoint pelanggan & transaksi kasir.
import { parseCustomerInput } from './customer-input.mjs';

/** Upsert pelanggan di dalam transaksi Prisma (tx).
 *  - kontak sudah terdaftar → nama diperbarui bila berubah, pelanggan lama dipakai
 *  - kontak baru → pelanggan baru (tags kosong, siap kena outreach dari riwayat order)
 *  Return { customer, baru }. */
export async function upsertCustomerTx(tx, raw) {
  const input = parseCustomerInput(raw);
  const existing = await tx.customer.findUnique({ where: { noWa: input.noWa } });
  if (existing) {
    const customer = existing.nama === input.nama
      ? existing
      : await tx.customer.update({ where: { id: existing.id }, data: { nama: input.nama } });
    return { customer, baru: false };
  }
  const customer = await tx.customer.create({
    data: { nama: input.nama, noWa: input.noWa, tags: [] },
  });
  return { customer, baru: true };
}
