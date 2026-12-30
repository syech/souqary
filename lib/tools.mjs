// FASE 3 — Tools untuk LLM (Tier 2 & 3).
// Prinsip proyek: SEMUA angka faktual dari DB — LLM hanya menyusun kalimat dari hasil tool.
// Fungsi-fungsi ini deterministik & di-unit-test (tests/fase3/tools.test.mjs).
import prisma from './db.mjs';
import { priceForQty } from './pos.mjs';
import { findProductMention, findCityMention, normalize } from './rules.mjs';

/** Daftar tag valid (enum) dari DB live — di-embed ke system prompt. */
export async function loadValidTags() {
  const rows = await prisma.productTag.findMany({ distinct: ['tag'] });
  return [...new Set(rows.map((r) => r.tag))].sort();
}

/**
 * get_products_by_tag(tag): produk dengan tag eksak (case-insensitive).
 * Tag tidak dikenal / kosong → [] — LLM harus bilang "belum ada data", bukan menebak.
 */
export async function getProductsByTag(tag) {
  const norm = normalize(tag);
  if (!norm) return [];
  const rows = await prisma.productTag.findMany({
    where: { tag: { equals: norm, mode: 'insensitive' }, product: { aktif: true } },
    include: { product: true },
  });
  // dedup by product, urut nama
  const byId = new Map();
  for (const r of rows) byId.set(r.productId, r.product);
  return [...byId.values()]
    .sort((a, b) => a.nama.localeCompare(b.nama))
    .map((p) => ({
      nama: p.nama,
      stok: p.stok,
      satuan: p.satuan,
      hargaDasar: p.hargaDasar,
    }));
}

/**
 * get_price(product, qty): harga per satuan + total untuk qty, via tier
 * (logika SAMA dengan POS — satu sumber kebenaran: priceForQty di lib/pos.mjs).
 * qty tidak diinformasikan → qty = 1. Produk tidak ketemu / tidak ada harga → null.
 */
export async function getPrice(productName, qty = 1) {
  const products = await prisma.product.findMany({
    where: { aktif: true },
    include: { tiers: true },
  });
  const p = findProductMention(String(productName || ''), products);
  if (!p) return null;
  // Model kecil kadang menyelipkan qty ke nama produk ("praline 10 pack") — rescues di tool
  let q = Number.isFinite(Number(qty)) && Number(qty) >= 1 ? Math.floor(Number(qty)) : 1;
  if (q === 1) {
    const m = String(productName || '').match(/(\d+(?:\.\d+)?)\s*(?:pack|botol|kg|buah|pcs|biji|kotak|box|kemasan)/i);
    if (m) q = Number(m[1]);
  }
  const hargaPerSatuan = priceForQty(p.tiers, q, p.hargaDasar);
  if (hargaPerSatuan == null) return null;
  const tierDipakai = p.tiers.filter((t) => t.qtyMinimum <= q).sort((a, b) => b.qtyMinimum - a.qtyMinimum)[0] || null;
  return {
    product: p.nama,
    qty: q,
    satuan: p.satuan,
    hargaPerSatuan,
    total: hargaPerSatuan * q,
    tierDipakai: tierDipakai ? `${tierDipakai.qtyMinimum}+ ${p.satuan}: ${tierDipakai.harga}` : 'hargaDasar',
    stok: p.stok,
  };
}

/**
 * get_stock(product): stok aktual dari tabel products (produk ATAU kata kategori).
 * Deterministik, tanpa DB-magang: tidak ketemu apa pun → { found: false } —
 * LLM harus bilang jujur "belum ada data", bukan mengarang angka.
 */
export async function getStock(productName) {
  const products = await prisma.product.findMany({ where: { aktif: true } });
  const p = findProductMention(String(productName || ''), products);
  if (p) return { found: true, nama: p.nama, stok: p.stok, satuan: p.satuan };
  // kata kategori ("kurma", "coklat") → rangkum stok per produk di kategori itu
  const norm = normalize(productName);
  for (const c of [...new Set(products.map((x) => x.kategoriDasar))].sort((a, b) => b.length - a.length)) {
    if (norm && norm.includes(normalize(c))) {
      return {
        found: true,
        kategori: c,
        items: products.filter((x) => x.kategoriDasar === c).map((x) => ({ nama: x.nama, stok: x.stok, satuan: x.satuan })),
      };
    }
  }
  return { found: false };
}

/**
 * Cocokkan berat (kg) ke bracket shipping ("0-1kg", "1-5kg", "5kg+") — PURE.
 * Bracket setengah-terbuka [lo, hi): 1kg masuk "1-5kg", bukan "0-1kg".
 */
export function bracketMatch(bracket, kg) {
  const s = String(bracket || '').trim().toLowerCase();
  const m = s.match(/^(\d+(?:\.\d+)?)\s*-\s*(\d+(?:\.\d+)?)\s*kg$/) || s.match(/^(\d+(?:\.\d+)?)\s*kg\+?$/);
  if (!m) return false;
  return kg >= Number(m[1]) && (!m[2] || kg < Number(m[2]));
}

/**
 * get_shipping_cost(kota, beratKg?): ongkir dari shipping_rates per kota + bracket.
 * Kota tidak ada di DB → { found: false, reason: "kota tidak terdaftar" } — jangan karang.
 * Tanpa berat → daftar semua bracket kota (LLM bisa memaparkan opsinya).
 */
export async function getShippingCost(city, berat) {
  const all = await prisma.shippingRate.findMany();
  const kota = findCityMention(String(city || ''), all);
  if (!kota) return { found: false, reason: 'kota tidak terdaftar' };
  const rows = all.filter((r) => r.kotaTujuan === kota);
  const hasBerat = berat !== undefined && berat !== null && String(berat).trim() !== '' && Number.isFinite(Number(berat));
  if (!hasBerat) return { found: true, kota, brackets: rows.map((r) => ({ beratBracket: r.beratBracket, ongkir: r.ongkir })) };
  const kg = Number(berat);
  const hit = rows.filter((r) => bracketMatch(r.beratBracket, kg));
  if (hit.length === 0) return { found: false, reason: `berat ${kg}kg tidak masuk bracket kota ${kota}` };
  return { found: true, kota, beratKg: kg, matches: hit.map((r) => ({ beratBracket: r.beratBracket, ongkir: r.ongkir })) };
}

/**
 * Core pemilihan paket — PURE (tanpa DB) agar bisa di-unit-test:
 * paket valid = cocok_orang_min <= jumlahOrang <= cocok_orang_maks DAN harga <= budget.
 * Pilih harga TERTINGGI yang masih muat (manfaatkan budget maksimal).
 * Tidak ada yang cocok → null (caller harus bilang jujur "tidak ada paket", bukan karang).
 */
export function selectPaket(bundles, budget, jumlahOrang) {
  const matches = bundles.filter(
    (b) => b.cocokOrangMin <= jumlahOrang && jumlahOrang <= b.cocokOrangMaks && b.harga <= budget,
  );
  if (matches.length === 0) return null;
  return matches.sort((a, b) => b.harga - a.harga)[0];
}

/**
 * find_paket(budget, jumlah_orang): query paket_bundles (bukan dihitung dari satuan
 * produk/porsi) + selectPaket. Hasil null = tidak ada paket yang cocok.
 */
export async function findPaket(budget, jumlahOrang) {
  const b = Number(budget), n = Number(jumlahOrang);
  if (!Number.isFinite(b) || !Number.isFinite(n) || n < 1 || b < 0) return null;
  const bundles = await prisma.paketBundle.findMany({
    include: { items: { include: { product: { select: { nama: true, satuan: true } } } } },
  });
  const pick = selectPaket(bundles, b, n);
  if (!pick) return null;
  return {
    namaPaket: pick.namaPaket,
    harga: pick.harga,
    cocokOrangMin: pick.cocokOrangMin,
    cocokOrangMaks: pick.cocokOrangMaks,
    deskripsi: pick.deskripsi,
    isi: pick.items.map((i) => `${i.qty} ${i.product.satuan ?? 'sat'} ${i.product.nama}`),
  };
}
