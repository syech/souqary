// FASE 2 — Rule engine (Tier 1): regex/keyword untuk stok, harga, ongkir, daftar produk.
// Semua angka dari DB (fresh per pesan) — TIDAK ada yang dikarang.
// Tidak match → return null → handler pakai fallback "diteruskan ke kasir".
import {stockInfo,shopDay} from './retail.mjs'
import prisma from './db.mjs';

export function normalize(t) {
  return String(t || '')
    .toLowerCase()
    .replace(/[.,!?;:'"()\u2018\u2019\u201c\u201d]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// sinonim umum customer → istilah produk di DB (hanya mapping kata, bukan angka)
const ALIASES = { cokelat: 'coklat' };

function normalizeForMatch(t) {
  let s = normalize(t);
  for (const [from, to] of Object.entries(ALIASES)) s = s.replace(new RegExp(`\\b${from}\\b`, 'g'), to);
  return s;
}

/** Kunci nama produk untuk matching: isi kurung (mis. "goni") tidak wajib disebut. */
function nameKey(nama) {
  return String(nama).toLowerCase().replace(/\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim();
}

// rupiah → "Rp120.000"
export const rp = (n) => 'Rp' + Number(n).toLocaleString('id-ID');

/** Muat katalog fresh dari DB per pesan (murah di skala ini, selalu akurat). */
export async function loadCatalog() {
  const [products, shipping] = await Promise.all([
    prisma.product.findMany({ where: { aktif: true }, include: { batches:true, tiers: { orderBy: { qtyMinimum: 'asc' } } }, orderBy: { nama: 'asc' } }),
    prisma.shippingRate.findMany({ orderBy: [{ kotaTujuan: 'asc' }, { beratBracket: 'asc' }] }),
  ]);
  for(const p of products)if(p.batches)p.stok=stockInfo(p,shopDay()).sellable
  return { products, shipping };
}

// token yang tidak perlu disebut customer (kata generik)
const COMMON_TOKENS = new Set(['set']);

/** Cari produk yang disebut di teks. Prioritas: nama (tanpa isi kurung) terpanjang dulu, lalu token nama. */
export function findProductMention(text, products) {
  const normText = normalizeForMatch(text);
  const sorted = [...products].sort((a, b) => nameKey(b.nama).length - nameKey(a.nama).length);
  // 1) nama penuh (isi kurung diabaikan)
  for (const p of sorted) {
    const key = nameKey(p.nama);
    if (key && normText.includes(key)) return p;
  }
  // 2) semua token nama non-generik harus ada di teks — mis. "ihram wanita" → Set Ihram Wanita
  for (const p of sorted) {
    const toks = nameKey(p.nama).split(' ').filter((t) => t.length >= 3 && !COMMON_TOKENS.has(t));
    if (toks.length === 0) continue;
    if (toks.every((t) => normText.includes(t))) return p;
  }
  return null;
}

/** Cari kota yang disebut di teks. */
export function findCityMention(text, shipping) {
  const normText = normalizeForMatch(text);
  const cities = [...new Set(shipping.map((s) => s.kotaTujuan))].sort((a, b) => b.length - a.length);
  for (const c of cities) {
    if (normText.includes(normalize(c))) return c;
  }
  return null;
}

const INTENTS = {
  daftar: /daftar|menu|katalog|apa (saja|aja)|barang apa|^ada apa/,
  ongkir: /ongkir|ongkos|kirim|ship|kurir|resi|biaya/,
  stok: /stok|sisa|ready|persediaan|tersedia|masih (ada|sedia)/,
  harga: /harga|berapa|mahal|murah|bayar|nominal|rate/,
};

/**
 * Evaluasi satu pesan customer → { aturan, teks, aturanId } atau null (tidak match → fallback).
 * Precedence: daftar < ongkir < stok < harga (harga paling umum, jadi cek belakangan
 * tapi menang kalau stok+harga muncul bareng, mis. "stok & harga kurma").
 */
export function evaluate(text, catalog) {
  const norm = normalizeForMatch(text);
  if (!norm || norm.length < 3) return null;

  const { products, shipping } = catalog;

  // ---- daftar / menu ----
  if (INTENTS.daftar.test(norm) && !findProductMention(norm, products) && !findCityMention(norm, shipping)) {
    const lines = products.map((p) => {
      const tiers = [...p.tiers].sort((a, b) => b.qtyMinimum - a.qtyMinimum);
      const harga = tiers[0] ? rp(tiers[0].harga) : (p.hargaDasar != null ? rp(p.hargaDasar) : '-');
      const tierInfo = tiers.length > 1 ? ` (mulai ${rp(tiers[tiers.length - 1].harga)} untuk ${tiers[tiers.length - 1].qtyMinimum}+ ${p.satuan || 'sat'})` : '';
      return `• ${p.nama} — ${harga}/${p.satuan || 'sat'}${tierInfo} — stok ${p.stok} ${p.satuan || 'sat'}`;
    });
    return rule('daftar', `Assalamu'alaikum. Berikut produk yang kami punya:\n${lines.join('\n')}\nUntuk jumlah besar / grosir, boleh diinfokan kuantitasnya agar kami hitung harga terbaik.`);
  }

  // ---- ongkir ----
  if (INTENTS.ongkir.test(norm)) {
    const kota = findCityMention(norm, shipping);
    if (kota) {
      const rows = shipping.filter((s) => s.kotaTujuan === kota).map((s) => `${s.beratBracket}: ${rp(s.ongkir)}`);
      return rule('ongkir', `Ongkir ke ${kota}:\n${rows.join('\n')}\nMohon maaf jika ada perubahan ongkir dari ekspedisi, kami kabarkan lagi ya.`);
    }
    // kota tidak dikenal → jangan karang angka, teruskan
    return null;
  }

  // ---- stok / harga (butuh produk yang disebut) ----
  const p = findProductMention(norm, products);
  const wantStok = INTENTS.stok.test(norm);
  const wantHarga = INTENTS.harga.test(norm);
  if (p && (wantStok || wantHarga)) {
    const parts = [];
    if (wantStok) {
      parts.push(p.stok > 0 ? `${p.nama} — stok ${p.stok} ${p.satuan || 'sat'}` : `${p.nama} — sedang kosong, akan kami kabari saat tersedia lagi`);
    }
    if (wantHarga) {
      const tiers = [...p.tiers].sort((a, b) => b.qtyMinimum - a.qtyMinimum);
      if (tiers.length > 0) {
        const first = tiers[tiers.length - 1]; // tier qtyMinimum terkecil
        let h = `${p.nama} — ${rp(first.harga)}/${p.satuan || 'sat'}`;
        const rest = tiers.slice(0, -1).reverse(); // urut qty ascending agar enak dibaca
        if (rest.length > 0) h += `; mulai ${rest.map((t) => `${t.qtyMinimum}+ ${p.satuan || 'sat'}: ${rp(t.harga)}/${p.satuan || 'sat'}`).join(', ')}`;
        parts.push(h);
      } else if (p.hargaDasar != null) {
        parts.push(`${p.nama} — ${rp(p.hargaDasar)}/${p.satuan || 'sat'}`);
      } else {
        return null; // tidak ada harga di DB → jangan karang
      }
    }
    return rule(wantStok ? 'stok' : 'harga', parts.join('\n'));
  }

  // produk disebut tapi intent tidak jelas → jawab stok+harga sekalian (aman, dari DB)
  if (p) {
    return rule('harga', buildDefault(p));
  }

  // kata kategori (mis. "stok kurma" tanpa nama spesifik) → rangkum semua produk kategori itu
  if (wantStok || wantHarga) {
    const cats = [...new Set(products.map((x) => x.kategoriDasar))].sort((a, b) => b.length - a.length);
    for (const c of cats) {
      if (norm.includes(c)) {
        const ps = products.filter((x) => x.kategoriDasar === c);
        const lines = ps.map((x) => '• ' + buildDefault(x)).join('\n');
        return rule(wantStok ? 'stok' : 'harga', `${c} yang tersedia:\n${lines}`);
      }
    }
  }
  return null;
}

function buildDefault(p) {
  const tiers = [...p.tiers].sort((a, b) => b.qtyMinimum - a.qtyMinimum);
  const harga = tiers.length > 0 ? rp(tiers[tiers.length - 1].harga) : (p.hargaDasar != null ? rp(p.hargaDasar) : null);
  const sat = p.satuan || 'sat';
  const h = harga ? `; harga ${harga}/${sat}` : '';
  return `${p.nama} — stok ${p.stok} ${sat}${h}`;
}

function rule(id, teks) {
  return teks ? { aturan: id, teks, aturanId: id } : null;
}

// Fallback eksplisit (best practice FASE 2): tidak match → "sedang diteruskan", bukan LLM (itu FASE 3).
export const FALLBACK = `Wa'alaikumussalam. Pertanyaan tersebut sedang kami teruskan ke kasir ya, mohon ditunggu sebentar.`;
