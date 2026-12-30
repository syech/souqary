// FASE 20 T2 — Batch stok & FEFO (first-expired, first-out).
// Invariant: Product.stok == SUM(ProductBatch.qty). Semua mutasi stok yang
// menyentuh Product.stok PAKSA lewat helper ini (lib/pos.mjs, server.mjs).
// FEFO: kadaluwarsa terkecil dulu (NULL terakhir), tie → masuk terlama → id terkecil.
import {shopDay} from './retail.mjs';
import prisma from './db.mjs';

const todayKode = () => {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `D-${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}`;
};

const fefoOrder = [
  { kadaluwarsa: { sort: 'asc', nulls: 'last' } },
  { masuk: 'asc' },
  { id: 'asc' },
];

/**
 * Stok MASUK: upsert batch (produk + kode) + qty, dan +qty ke Product.stok.
 * tx = client Prisma atau klien transaksi. Return: { batch, kode }.
 */
export async function addStockTx(tx, { productId, qty, kode, kadaluwarsa = null, sumber = 'manual' }) {
  if (!Number.isInteger(qty) || qty < 1) throw new Error('qty masuk harus integer > 0');
  const k = kode ? String(kode).trim().toUpperCase().slice(0, 30) : todayKode() + (kadaluwarsa ? '-' + new Date(kadaluwarsa).toISOString().slice(0,10) : '');
  const where = { productId_kode: { productId, kode: k } };
  const existing = await tx.productBatch.findUnique({ where });
  if (existing) {
    const b = await tx.productBatch.update({
      where: { id: existing.id },
      data: { qty: { increment: qty }, ...(kadaluwarsa ? { kadaluwarsa: new Date(kadaluwarsa) } : {}) },
    });
    await tx.product.update({ where: { id: productId }, data: { stok: { increment: qty } } });
    return { batch: b, kode: k };
  }
  const b = await tx.productBatch.create({
    data: { productId, kode: k, qty, sumber, ...(kadaluwarsa ? { kadaluwarsa: new Date(kadaluwarsa) } : {}) },
  });
  await tx.product.update({ where: { id: productId }, data: { stok: { increment: qty } } });
  return { batch: b, kode: k };
}

/**
 * Stok KELUAR (FEFO): verifikasi total (Product.stok), tarik dari batch
 * terkadaluwarsa-dulu, -qty ke Product.stok. Throw bila stok kurang.
 * Self-heal invariant: kalau total batch < stok (produk warisan / tak sinkron),
 * selisihnya ditambal batch "SELISIH" dulu — alur penjualan tidak berhenti.
 * shortcut: selisih ditambal tanpa tahu asal; upgrade bila audit batch per
 * kadaluwarsa menuntut akurasi penuh (periksa kolom `sumber='selisih'`).
 */
export async function takeStockTx(tx, { productId, qty, sale = false }) {
  if (!Number.isInteger(qty) || qty < 1) throw new Error('qty keluar harus integer > 0');
  const p = await tx.product.findUnique({ where: { id: productId } });
  if (!p) throw new Error(`produk #${productId} tidak ditemukan`);
  if (p.stok < qty) throw new Error(`stok ${p.nama} kurang: punya ${p.stok}, diminta ${qty}`);

  let batches = await tx.productBatch.findMany({
    where: { productId, qty: { gt: 0 } },
    orderBy: fefoOrder,
  });
  const punya = batches.reduce((s, b) => s + b.qty, 0);
  if (punya < p.stok) {
    const sel = await tx.productBatch.create({
      data: { productId, kode: 'SELISIH-' + Date.now(), qty: p.stok - punya, sumber: 'selisih-invariant' },
    });
    batches = [...batches, sel];
  }

  if (sale) {
    const today=shopDay();
    batches=batches.filter(b=>!b.kadaluwarsa || b.kadaluwarsa.toISOString().slice(0,10)>=today);
    if (batches.reduce((n,b)=>n+b.qty,0)<qty) throw new Error('Stok layak jual tidak cukup, cek EXP '+p.nama);
  }
  let sisa = qty;
  for (const b of batches) {
    if (sisa <= 0) break;
    const ambil = Math.min(b.qty, sisa);
    const changed = await tx.productBatch.updateMany({ where: { id:b.id, qty:{gte:ambil} }, data:{qty:{decrement:ambil}} });
    if(!changed.count) throw new Error('Stok berubah, muat ulang produk');
    sisa -= ambil;
  }
  if (sisa > 0) throw new Error('invariant batch rusak: qty tidak bisa didistribusikan');
  await tx.product.update({ where: { id: productId }, data: { stok: { decrement: qty } } });
}

/** Pembungkus di luar transaksi (endpoint CRUD batch). */
export function addStock(opts) {
  return prisma.$transaction((tx) => addStockTx(tx, opts));
}
export function takeStock(opts) {
  return prisma.$transaction((tx) => takeStockTx(tx, opts));
}
