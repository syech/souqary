// FASE 6 — Customer Outreach (pelanggan lama) — TANPA AUTO-KIRIM.
//  - Kandidat: DETERMINISTIK dari DB (repeat-buy produk tertentu). AI tidak
//    memilih siapa yang dihubungi — hanya draft isi pesannya (35B), dan
//    draft itu tetap butuh approval manusia sebelum terkirim.
//  - Draft: 35B (tone syar'i, tidak lebay, tanpa angka/promo) — fallback
//    template deterministik bila model down (crash-safe, batch tetap jalan).
//  - Kirim: staff approve di dashboard → status 'approved' → outbox:
//    process bot WA (cron-internal) yang punya socket mengirimnya → 'sent'.
//  - Rate-limit harian berbasis DB (bukan in-memory): tahan crash/restart,
//    dan berlaku lintas proses (POS server approve, bot kirim).
// Fungsi "pure" (data masuk → hasil keluar) di-unit-test tanpa DB/LLM.
import prisma from './db.mjs';
import { runBatchDraft } from './llm-batch.mjs';
import fs from 'node:fs';
import path from 'node:path';

function loadEnv(file) {
  const out = {};
  try {
    for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Za-z0-9_]+)\s*=\s*(.*)\s*$/);
      if (m) out[m[1]] = m[2].trim().replace(/^["']|["']$/g, '');
    }
  } catch {}
  return out;
}
const env = { ...loadEnv(path.join(process.cwd(), '.env')), ...process.env };

// ------------------------------------------------------------------
// PURE — bisa di-unit-test deterministik
// ------------------------------------------------------------------

/**
 * summarizeRepeatPatterns(rows) — baris flat dari order_items completed:
 * [{customerId, orderId, productNama, productKategori, tanggal, totalOrder}]
 * → kandidat repeat-buy per (customer, produk):
 * [{customerId, produk, kategori, pola, jumlahOrder, terakhirBeli, omzet}]
 * jumlahOrder = jumlah ORDER BERBEDA (bukan jumlah baris item) yang memuat
 * produk tsb. Hanya yang >= minOrders. Pola tag: `<kategori>_buyer`
 * (mis. kategori 'ihram' → 'ihram_buyer') — tag pola beli sesuai spec FASE 6.
 */
export function summarizeRepeatPatterns(rows, minOrders = 2, sinceDays = 90, now = new Date()) {
  const cutoff = new Date(now.getTime() - sinceDays * 86400000);
  const map = new Map(); // `${customerId}:${produk}` -> acc
  for (const r of rows || []) {
    if (r.status && r.status !== 'completed') continue;
    const d = new Date(r.tanggal);
    if (d < cutoff) continue;
    const key = `${r.customerId}:${r.productNama}`;
    let acc = map.get(key);
    if (!acc) {
      acc = {
        customerId: r.customerId,
        produk: r.productNama,
        kategori: r.productKategori,
        jumlahOrder: 0,
        orderIds: new Set(),
        terakhirBeli: d,
        omzet: 0,
      };
      map.set(key, acc);
    }
    if (r.orderId !== undefined && r.orderId !== null) {
      if (!acc.orderIds.has(r.orderId)) acc.omzet += r.totalOrder || 0;
      acc.orderIds.add(r.orderId);
    } else {
      acc.orderIds.add(String(r.tanggal));
    }
    if (d > acc.terakhirBeli) acc.terakhirBeli = d;
  }
  return [...map.values()]
    .map((a) => ({
      customerId: a.customerId,
      produk: a.produk,
      kategori: a.kategori,
      jumlahOrder: a.orderIds.size,
      terakhirBeli: a.terakhirBeli,
      omzet: a.omzet,
    }))
    .filter((a) => a.jumlahOrder >= minOrders)
    .map((a) => {
      const umur = umurHari(a.terakhirBeli, now);
      const terakhir = umur === 0 ? 'hari ini' : `${umur} hari lalu`;
      return { ...a, pola: polaTag(a.kategori), alasan: `${a.jumlahOrder}x order ${a.produk} (terakhir ${terakhir})` };
    })
    .sort((a, b) => b.omzet - a.omzet);
}

/** polaTag(kategori) — tag pola beli: 'ihram' → 'ihram_buyer'. */
export function polaTag(kategori) {
  return `${(kategori || 'umum').toLowerCase().trim()}_buyer`;
}

/** umurHari(date, now) — selisih hari (bulat ke atas minimum 0). */
export function umurHari(date, now = new Date()) {
  return Math.max(0, Math.floor((now - new Date(date)) / 86400000));
}

/**
 * kuotaOutreach(sentHariIni, cap) — status rate-limit harian:
 * {terpakai, sisa, penuh}. Approval ditolak bila sisa < 1.
 */
export function kuotaOutreach(sentHariIni, cap) {
  const terpakai = Math.max(0, Math.floor(Number(sentHariIni) || 0));
  const c = Math.max(1, Math.floor(Number(cap) || 0));
  const sisa = Math.max(0, c - terpakai);
  return { terpakai, sisa, cap: c, penuh: sisa === 0 };
}

/**
 * buildTemplateDraft(nama, cand) — draft FALLBACK deterministik (35B down).
 * Tone syar'i, tidak lebay, tanpa angka/promo (pagar risiko WA & brand).
 */
export function buildTemplateDraft(nama, cand) {
  return [
    `Assalamu'alaikum, ${nama}.`,
    `Kami dari Bawazier Store. Kami perhatikan Anda sudah memesan ${cand.produk} beberapa kali — alhamdulillah, stok ${cand.produk} kembali tersedia.`,
    'Jika suatu saat membutuhkan, silakan hubungi kami kapan saja. Wassalamu\'alaikum.',
  ].join('\n');
}

/** buildOutreachJid(noWa) — normalisasi noWa customer → JID Baileys.
 *  '0812…' → '62812…@s.whatsapp.net'; '62812…' langsung; jid utuh tetap. */
export function buildOutreachJid(noWa) {
  let n = String(noWa || '').trim().replace(/@.*/, ''); // buang @s.whatsapp.net bila ada
  if (n.startsWith('0')) n = '62' + n.slice(1);
  if (!/^62\d{6,14}$/.test(n)) return null; // nomor tidak valid — jangan dikirim
  return `${n}@s.whatsapp.net`;
}

/** startOfDayWib(now) — tengah malam WIB (untuk hitung "hari ini" DB-based). */
export function startOfDayWib(now = new Date()) {
  const key = new Date(now).toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' });
  return new Date(key + 'T00:00:00+07:00');
}

// ------------------------------------------------------------------
// DB WRAPPER
// ------------------------------------------------------------------

/**
 * getRepeatBuyCandidates({sinceDays, minOrders, cooldownHari}) — kandidat
 * outreach dari DB: pelanggan repeat-buy, DEDUP: lewati yang sudah punya
 * baris pending/approved untuk produk sama, dan yang baru dikontak < cooldown.
 */
export async function getRepeatBuyCandidates({ sinceDays = 90, minOrders = 2, cooldownHari = 30 } = {}) {
  const since = new Date(Date.now() - sinceDays * 86400000);
  const rows = await prisma.orderItem.findMany({
    where: { order: { status: 'completed', tanggal: { gte: since } } },
    include: {
      order: { select: { customerId: true, tanggal: true, total: true, status: true } },
      product: { select: { nama: true, kategoriDasar: true } },
    },
  });
  const flat = rows.map((r) => ({
    customerId: r.order.customerId,
    orderId: r.orderId,
    productNama: r.product?.nama ?? '(produk dihapus)',
    productKategori: r.product?.kategoriDasar ?? 'umum',
    tanggal: r.order.tanggal,
    totalOrder: r.order.total,
    status: r.order.status,
  }));
  const candidates = summarizeRepeatPatterns(flat.filter((f) => f.customerId), minOrders, sinceDays);

  // dedup: pelanggan+produk yang masih antri (pending/approved) → lewati
  const active = await prisma.outreachQueue.findMany({
    where: { status: { in: ['pending', 'approved'] } },
    select: { customerId: true, produk: true },
  });
  const activeKeys = new Set(active.map((a) => `${a.customerId}:${a.produk}`));

  // cooldown: yang baru dikirim < cooldownHari → lewati
  const coolSince = new Date(Date.now() - cooldownHari * 86400000);
  const recentSent = await prisma.outreachQueue.findMany({
    where: { status: 'sent', terkirimAt: { gte: coolSince } },
    select: { customerId: true, produk: true },
  });
  const coolKeys = new Set(recentSent.map((a) => `${a.customerId}:${a.produk}`));

  return candidates
    .filter((c) => !activeKeys.has(`${c.customerId}:${c.produk}`) && !coolKeys.has(`${c.customerId}:${c.produk}`))
    .map((c) => ({ ...c, jid: null })); // jid diisi caller setelah ambil customer
}

/** draftWith35B(nama, cand) — draft personalisasi; TOLAKAN/error → null. */
export async function draftWith35B(nama, cand, opts = {}) {
  // FASE 11: rantai batch NIM → lokal 35B, sensitive (nama customer + riwayat
  // beli) — tidak pernah OpenRouter (lib/llm-batch). Semua provider gagal →
  // null → caller pakai template (crash-safe).
  const system = [
    'Kamu copywriter WhatsApp Bawazier Store (oleh-oleh: kurma, coklat, herbal, parfum, set ihram).',
    'Tulis pesan PENDEK (2-4 kalimat) mengajak customer lama untuk memesan ulang.',
    'ATURAN KAKU: tone sopan & syar\'i, tidak lebay, tanpa angka (harga/ongkir/stok), tanpa promo/diskon, tanpa hard-sell.',
    'Sapa pakai nama customer, sebutkan produk yang pernah dia beli, akhiri dengan penawaran lembut.',
  ].join('\n');
  const user = `Nama customer: ${nama}\nPernah beli (fakta dari DB): ${cand.produk}, ${cand.jumlahOrder}x, terakhir ${cand.terakhirBeli ? umurHari(cand.terakhirBeli, new Date()) : '?'} hari lalu.`;
  const r = await runBatchDraft({ systemPrompt: system, userText: user, ...(opts.timeoutMs ? { timeoutMs: opts.timeoutMs } : {}), sensitive: true });
  if (!r) return null; // LLM down → caller pakai template
  const t = (r.text || '').trim();
  if (!t) return null;
  // pagar: jangan biarkan model nyelip angka/promo
  if (/rp\s?[\d.]+|\bgratis\b|\bdiskon\b/i.test(t)) return null;
  return t;
}

/**
 * runOutreachBatch({maxDraft, sinceDays, minOrders, cooldownHari}) —
 * satu batch: cari kandidat → draft (35B, fallback template) → simpan
 * 'pending'. Return {kandidat, dibuat, pakaiTemplate}. Deterministik:
 * siapa yang jadi kandidat = hasil query DB, bukan AI.
 */
export async function runOutreachBatch(opts = {}) {
  const candidates = await getRepeatBuyCandidates(opts);
  let dibuat = 0;
  let pakaiTemplate = 0;
  const details = [];
  for (const c of candidates.slice(0, opts.maxDraft ?? 10)) {
    const cust = await prisma.customer.findUnique({ where: { id: c.customerId } });
    if (!cust || cust.tags?.includes('promo-tidak')) continue;
    c.jid = buildOutreachJid(cust.noWa);
    if (!c.jid) continue; // nomor tidak valid — jangan antre (cegah WA error)
    const template = buildTemplateDraft(cust.nama, c);
    const draft35b = await draftWith35B(cust.nama, c);
    const draft = draft35b || template;
    if (!draft35b) pakaiTemplate++;
    await prisma.outreachQueue.create({
      data: {
        customerId: cust.id,
        produk: c.produk,
        pola: c.pola,
        alasan: c.alasan,
        pesan: draft,
        status: 'pending',
      },
    });
    dibuat++;
    details.push({ customer: cust.nama, produk: c.produk, template: !draft35b });
  }
  return { kandidat: candidates.length, dibuat, pakaiTemplate, details };
}

/** Ambil daftar untuk dashboard (default: pending). Row FASE 6 = customer,
 *  row FASE 7 = prospek (prospectId) — label menampilkan yang tersedia. */
export async function listOutreach(status = 'pending') {
  const rows = await prisma.outreachQueue.findMany({
    where: status ? { status } : {},
    orderBy: [{ dibuat: 'asc' }],
    take: status ? 100 : 20,
  });
  if (!rows.length) return [];
  const custIds = [...new Set(rows.map((r) => r.customerId).filter((x) => x != null))];
  const prospIds = [...new Set(rows.map((r) => r.prospectId).filter((x) => x != null))];
  const [customers, prospects] = await Promise.all([
    custIds.length ? prisma.customer.findMany({ where: { id: { in: custIds } } }) : Promise.resolve([]),
    prospIds.length ? prisma.prospect.findMany({ where: { id: { in: prospIds } } }) : Promise.resolve([]),
  ]);
  const cMap = new Map(customers.map((c) => [c.id, c]));
  const pMap = new Map(prospects.map((p) => [p.id, p]));
  return rows.map((r) => {
    const cust = cMap.get(r.customerId);
    const prosp = pMap.get(r.prospectId);
    if (cust?.tags?.includes('promo-tidak')) return {...r,jid:null};
      const jid = r.customerId != null ? buildOutreachJid(cust?.noWa) : buildOutreachJid(prosp?.no_hp);
    return {
      ...r,
      customer: cust || null,
      prospect: prosp || null,
      label: cust?.nama || prosp?.nama_agen || '(hilang)',
      jid,
    };
  });
}

/** Edit draft (hanya status 'pending' — setelah approve tidak boleh diubah). */
export async function editOutreachDraft(id, pesan) {
  const teks = String(pesan || '').trim();
  if (!teks) throw new Error('pesan kosong');
  const r = await prisma.outreachQueue.updateMany({ where: { id, status: 'pending' }, data: { pesan: teks } });
  if (r.count === 0) throw new Error('draft tidak ditemukan atau sudah tidak pending');
  return { id, edited: true };
}

/**
 * approveOutreach(id, staff) — APPROVAL MANUSIA (pager utama anti-ban WA).
 * Rate-limit harian DB: hitung 'sent' hari ini (WIB) + 'approved' yang belum
 * terkirim. Jika melampaui cap → DITOLAK (criterion: tidak mungkin approve
 * lebih dari batas harian dalam sekali klik).
 */
export async function approveOutreach(id, staff = null, { dailyCap } = {}) {
  const cap = dailyCap ?? envIntOutreach();
  const dayStart = startOfDayWib(new Date());
  const [sentToday, approvedWait] = await Promise.all([
    prisma.outreachQueue.count({ where: { status: 'sent', terkirimAt: { gte: dayStart } } }),
    prisma.outreachQueue.count({ where: { status: 'approved' } }),
  ]);
  const q = kuotaOutreach(sentToday + approvedWait, cap);
  if (q.penuh) {
    return { ok: false, alasan: `batas harian ${cap} tercapai (${q.terpakai} terpakai, ${approvedWait} antri) — coba lagi besok` };
  }
  const r = await prisma.outreachQueue.updateMany({
    where: { id, status: 'pending' },
    data: { status: 'approved', disetujuiAt: new Date(), disetujuiOleh: staff ? String(staff) : null },
  });
  if (r.count === 0) return { ok: false, alasan: 'draft tidak ditemukan atau sudah tidak pending' };
  return { ok: true, sisa: q.sisa - 1, staff: staff || null };
}

/** rejectOutreach(id, staff) — staff memutuskan tidak kirim (mis. tone tidak cocok). */
export async function rejectOutreach(id, staff = null) {
  const r = await prisma.outreachQueue.updateMany({
    where: { id, status: 'pending' },
    data: { status: 'rejected', disetujuiOleh: staff ? `rejected:${staff}` : 'rejected' },
  });
  if (r.count === 0) throw new Error('draft tidak ditemukan atau sudah tidak pending');
  return { id, rejected: true };
}

// ------------------------------------------------------------------
// OUTBOX — dipanggil process bot WA (yang punya socket), bukan POS server
// ------------------------------------------------------------------

/** Ambil N baris 'approved' tertua → bot WA kirim DM (customer FASE 6 /
 *  prospek FASE 7). jid di-resolve dari customer, fallback prospek. */
export async function pollApprovedOutreach(limit = 5) {
  const rows = await prisma.outreachQueue.findMany({
    where: { status: 'approved' },
    orderBy: [{ disetujuiAt: 'asc' }],
    take: Math.max(1, Math.floor(limit)),
  });
  if (!rows.length) return [];
  const custIds = [...new Set(rows.map((r) => r.customerId).filter((x) => x != null))];
  const prospIds = [...new Set(rows.map((r) => r.prospectId).filter((x) => x != null))];
  const [customers, prospects] = await Promise.all([
    custIds.length ? prisma.customer.findMany({ where: { id: { in: custIds } } }) : Promise.resolve([]),
    prospIds.length ? prisma.prospect.findMany({ where: { id: { in: prospIds } } }) : Promise.resolve([]),
  ]);
  const cMap = new Map(customers.map((c) => [c.id, c]));
  const pMap = new Map(prospects.map((p) => [p.id, p]));
  return rows
    .map((r) => {
      const cust = cMap.get(r.customerId) || null;
      const prosp = pMap.get(r.prospectId) || null;
      const jid = r.customerId != null ? buildOutreachJid(cust?.noWa) : buildOutreachJid(prosp?.no_hp);
      return { ...r, label: cust?.nama || prosp?.nama_agen || null, jid };
    })
    .filter((r) => r.jid); // nomor tidak valid → tidak dikirim (tetap approved, bisa dicek manual)
}

/** Jumlah baris 'approved' yang menunggu outbox (untuk watcher kirim-diri sendirian). */
export async function countApprovedOutreach() {
  return prisma.outreachQueue.count({ where: { status: 'approved' } });
}

/** Tandai terkirim SETELAH kirim WA sukses (crash-safe: gagal → retry run berikut). */
export async function markOutreachSent(ids) {
  if (!ids?.length) return 0;
  const r = await prisma.outreachQueue.updateMany({
    where: { id: { in: ids }, status: 'approved' },
    data: { status: 'sent', terkirimAt: new Date() },
  });
  return r.count;
}

/** Stat kuota harian untuk dashboard (tanpa approval). */
export async function getDailyQuota({ dailyCap } = {}) {
  const cap = dailyCap ?? envIntOutreach();
  const dayStart = startOfDayWib(new Date());
  const [sentToday, approvedWait] = await Promise.all([
    prisma.outreachQueue.count({ where: { status: 'sent', terkirimAt: { gte: dayStart } } }),
    prisma.outreachQueue.count({ where: { status: 'approved' } }),
  ]);
  return kuotaOutreach(sentToday + approvedWait, cap);
}

function envIntOutreach() {
  const n = Number(process.env.OUTREACH_DAILY_MAX || env.OUTREACH_DAILY_MAX);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 10;
}
