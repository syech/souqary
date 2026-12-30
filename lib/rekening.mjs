// FASE 19 — Transfer rekening.
// Saldo per rekening = saldo_mula + Σ income − Σ expense (ledger_entries.rekening_id).
// Entri lama (sebelum rekening ada) sudah di-backfill ke rekening "Kas" (id 1).
import prisma from './db.mjs';

// pure: saldo dari agregat — teruji unit
export function saldoRekening(saldoMula, masuk, keluar) {
  return (saldoMula || 0) + (masuk || 0) - (keluar || 0);
}

/**
 * Validasi transfer: murni agar teruji.
 * @returns {string|null} pesan error, atau null bila valid.
 */
export function validasiTransfer({ dari, ke, jumlah, saldoDari }) {
  if (dari === ke) return 'rekening asal dan tujuan harus berbeda';
  if (!Number.isInteger(jumlah) || jumlah < 1) return 'jumlah harus bilangan bulat > 0';
  if (jumlah > (saldoDari || 0)) return 'saldo rekening asal tidak cukup';
  return null;
}

// Rekening default untuk entri ledger baru yang tak memilih rekening eksplisit
// (semua write lama → "Kas"). null hanya bila tak ada rekening aktif.
export async function defaultRekeningId(tx = prisma) {
  const r = await tx.rekening.findFirst({ where: { aktif: true }, orderBy: { id: 'asc' } });
  return r ? r.id : null;
}

// Saldo setiap rekening aktif dari ledger (agregat DB, deterministik).
export async function saldoPerRekening(tx = prisma) {
  const rekening = await tx.rekening.findMany({ where: { aktif: true }, orderBy: { id: 'asc' } });
  const entri = await tx.ledgerEntry.groupBy({
    by: ['tipe', 'rekeningId'],
    _sum: { jumlah: true },
    where: { rekeningId: { not: null } },
  });
  const hasil = {};
  for (const g of entri) {
    const total = g._sum.jumlah || 0;
    hasil[g.rekeningId] = (hasil[g.rekeningId] || 0) + (g.tipe === 'income' ? total : -total);
  }
  return rekening.map((r) => ({ ...r, saldo: saldoRekening(r.saldoMula, 0, 0) + (hasil[r.id] || 0) }));
}
