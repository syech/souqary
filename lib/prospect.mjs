// FASE 7 — Prospecting B2B: agen travel Umrah (sumber data PPIU Kemenag).
//  - Import data prospek (nama agen, no HP, wilayah, status, sumber) → upsert
//    tabel `prospects`. Wilayah target: Sumut, Sumbar, Aceh, Riau (spec).
//  - Validitas WA dicek process BOT (cron, `sock.fetchJid`) — tidak mengirim
//    apa-apa, hanya verifikasi nomor ada di WhatsApp. Hanya prospek
//    wa_valid=true yang boleh masuk antrian kirim (pencegah WA error/ban).
//  - Draft: 35B personalisasi PER AGEN (kriteria lulus: kalimat benar-benar
//    berbeda antar agen, bukan copy-paste). Guard keunikan: draft identik
//    dengan draft lain → retry 1x dgn instruksi variatif → fallback template
//    4 varian deterministik (per nama agen). Fallback = crash-safe.
//  - Masuk outreach_queue (reused dari FASE 6): 'pending' → approval manusia
//    + rate-limit harian DB → 'approved' → outbox bot WA → 'sent'.
// Prinsip proyek: AI tidak menghitung fakta/angka — nama, wilayah, sumber,
// validitas WA semuanya dari DB; AI (rantai batch NIM → lokal 35B, sensitive)
// hanya merangkai kata.
import prisma from './db.mjs';
import { runBatchDraft } from './llm-batch.mjs';
import { buildOutreachJid } from './outreach.mjs';

// ------------------------------------------------------------------
// PURE — bisa di-unit-test deterministik
// ------------------------------------------------------------------

/** normalizeNoHp(s) — '0812…' | '+62812…' | '62812…' → E.164 tanpa '+'
 *  ('62812…'). Invalid → null. (Nomor simpan DB selalu bentuk normal ini.) */
export function normalizeNoHp(s) {
  let n = String(s || '').trim().replace(/[\s\-().]/g, '');
  if (n.startsWith('+')) n = n.slice(1);
  if (n.startsWith('0')) n = '62' + n.slice(1);
  return /^62\d{6,14}$/.test(n) ? n : null;
}

/**
 * parseProspectRows(text, sumber) — parse teks tempel (import PPIU / manual):
 * satu prospek per baris, kolom dipisah '|' ATAU tab: `Nama|0812…|Sumut`.
 * Baris tanpa nomor valid → DILEWATI (dicatat, tidak crash). Return
 * {rows:[{namaAgen,noHp,wilayah,sumber}], skipped:[teks baris]}.
 */
export function parseProspectRows(text, sumber = 'manual') {
  const rows = [];
  const skipped = [];
  for (const raw of String(text || '').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const parts = line.includes('|')
      ? line.split('|').map((x) => x.trim())
      : line.split('\t').map((x) => x.trim());
    const namaAgen = (parts[0] || '').trim();
    const noHp = normalizeNoHp(parts[1]);
    if (!namaAgen || !noHp) {
      skipped.push(line);
      continue;
    }
    rows.push({
      namaAgen,
      noHp,
      wilayah: (parts[2] || '').trim() || null,
      sumber,
    });
  }
  return { rows, skipped };
}

/** hashKey(s) — djb2 sederhana, deterministik (untuk rotasi varian template). */
export function hashKey(s) {
  let h = 5381;
  for (const c of String(s || '')) h = (h * 33) ^ c.charCodeAt(0);
  return h >>> 0;
}

/** pickProspectVariant(key, nVarian) — index varian template deterministik
 *  per nama agen (agen berbeda → cenderung varian berbeda → kalimat beda). */
export function pickProspectVariant(key, nVarian = 4) {
  return hashKey(key) % Math.max(1, nVarian);
}

/** 4 varian draft B2B untuk prospek — tone syar'i, tidak lebay, TANPA
 *  angka/promo (pagar risiko WA & brand, sama dgn FASE 6). Varian dipilih
 *  deterministik per nama agen → fallback template pun tidak copy-paste. */
const PROSPEK_TEMPLATES = [
  (nama, wilayah) =>
    `Assalamu'alaikum, ${nama}.\nKami dari Bawazier Store, penyuplai oleh-oleh umrah (kurma, set ihram, herbal, coklat) untuk agen travel${wilayah ? ` di ${wilayah}` : ''}. Apakah agensi Anda berkenan bermitra sebagai reseller? Kami dengan senang hati mengirimkan katalog produk.\nWassalamu'alaikum.`,
  (nama, wilayah) =>
    `Assalamu'alaikum, ${nama}.\nPerkenalkan, kami Bawazier Store. Beberapa agen travel umrah${wilayah ? ` di wilayah ${wilayah}` : ''} sudah mempercayakan oleh-oleh jamaah mereka kepada kami — kurma pilihan, set ihram, sampai oleh-oleh herbal. Jika ${nama} tertarik bermitra, kami terbuka untuk berdiskusi.\nBarakallahu fiik.`,
  (nama, wilayah) =>
    `Wa'alaikumassalam warahmatullahi, ${nama}.\nKami sedang menjajaki mitra agen travel umrah${wilayah ? ` di ${wilayah}` : ''} untuk menyediakan oleh-oleh jamaah: kurma, set ihram, coklat, dan herbal. Jika tertarik, silakan balas pesan ini — insyaAllah kami kirimkan katalog dan skema kerja sama.\nWassalam.`,
  (nama, wilayah) =>
    `Assalamu'alaikum, ${nama}.\nBawazier Store siap mendukung agen travel umrah${wilayah ? ` di ${wilayah}` : ''} dengan oleh-oleh jamaah yang berkualitas: kurma premium, set ihram, hingga oleh-oleh khas yang jamaah sukai. Jika agensi Anda berminat, cukup balas pesan ini dan kami siap memproses.\nSemoga selalu diridlai.`,
];

/** buildProspectTemplateDraft(namaAgen, wilayah, varian) — fallback deterministik. */
export function buildProspectTemplateDraft(namaAgen, wilayah, varian) {
  const i = Number(varian) % PROSPEK_TEMPLATES.length;
  return PROSPEK_TEMPLATES[i](namaAgen, wilayah);
}

/** normDraft(t) — normalisasi teks untuk cek keunikan (huruf kecil, spasi rapat). */
export function normDraft(t) {
  return String(t || '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/** draftSudahDipakai(draft, recentSet) — guard anti copy-paste antar draft. */
export function draftSudahDipakai(draft, recentSet) {
  const n = normDraft(draft);
  return n.length > 0 && (recentSet || new Set()).has(n);
}

// ------------------------------------------------------------------
// 35B — draft personalisasi per agen
// ------------------------------------------------------------------

/** draftProspekWith35B(prospect, opts) — draft B2B; null bila down/ditolak.
 *  Bila draftSudahDipakai → retry 1x dgn instruksi "variasi kalimat";
 *  masih duplikat → null (caller pakai template varian, yang memang beda
 *  per nama agen). */
export async function draftProspekWith35B(p, opts = {}) {
  // FASE 11: rantai batch NIM → lokal 35B, sensitive (data prospek) — tidak
  // pernah OpenRouter (lib/llm-batch). Semua provider gagal → null → caller
  // pakai template (crash-safe).
  const system = [
    'Kamu copywriter WhatsApp Bawazier Store (oleh-oleh umrah: kurma, set ihram, coklat, herbal, parfum).',
    'Tulis pesan PENDEK (2-4 kalimat) ke AGEN TRAVEL UMRAH, mengajak mereka bermitra/reseller oleh-oleh jamaah.',
    "ATURAN KAKU: tone sopan & syar'i, tidak lebay, tanpa angka (harga/ongkir/stok), tanpa promo/diskon, tanpa hard-sell.",
    'Sapa pakai nama agen, sebut wilayah bila ada, akhiri ajakan kerja sama yang lembut.',
  ].join('\n');
  const user = (vari) =>
    `Nama agen: ${p.nama_agen}\nWilayah: ${p.wilayah || 'tidak diketahui'}\nSumber data: ${p.sumber || 'PPIU'}${vari ? `\n\nPENTING: hasil sebelumnya mirip draft lain — ubah struktur kalimat & kata pembuka secara jelas.` : ''}`;
  const recentSet = opts.recentSet;
  for (let attempt = 0; attempt < 2; attempt++) {
    const r = await runBatchDraft({
      systemPrompt: system,
      userText: user(attempt > 0),
      ...(opts.timeoutMs ? { timeoutMs: opts.timeoutMs } : {}),
      sensitive: true, // data prospek (nama/agen) — jangan ke OpenRouter
    });
    if (!r) return null; // LLM down → caller pakai template
    const t = (r.text || '').trim();
    if (!t) return null;
    if (/rp\s?[\d.]+|\bgratis\b|\bdiskon\b/i.test(t)) return null; // pagar angka/promo
    if (draftSudahDipakai(t, recentSet)) {
      // duplikat dgn draft lain → coba 1x lagi dgn instruksi variasi
      continue;
    }
    return t;
  }
  return null;
}

// ------------------------------------------------------------------
// DB WRAPPER
// ------------------------------------------------------------------

const STATUS_PROSPEK = ['new', 'contacted', 'interested', 'converted', 'dead'];

/** importProspects(rows, sumber) — upsert by no_hp. Nomor duplikat diperbarui
 *  (nama/wilayah/sumber), status tidak di-reset. Return {dibuat, diperbarui}. */
export async function importProspects(rows, sumber = 'manual') {
  let dibuat = 0;
  let diperbarui = 0;
  for (const r of rows || []) {
    const noHp = normalizeNoHp(r.noHp);
    if (!noHp) continue;
    const ada = await prisma.prospect.findUnique({ where: { no_hp: noHp } });
    if (!ada) {
      await prisma.prospect.create({
        data: {
          nama_agen: r.namaAgen,
          no_hp: noHp,
          wilayah: r.wilayah || null,
          sumber: r.sumber || sumber,
        },
      });
      dibuat++;
    } else {
      await prisma.prospect.update({
        where: { id: ada.id },
        data: {
          nama_agen: r.namaAgen,
          wilayah: r.wilayah || ada.wilayah,
          sumber: r.sumber || sumber,
        },
      });
      diperbarui++;
    }
  }
  return { dibuat, diperbarui };
}

/** listProspects(status) — untuk dashboard (default: semua). */
export async function listProspects(status = null) {
  const rows = await prisma.prospect.findMany({
    where: status ? { status } : {},
    orderBy: [{ dibuat: 'asc' }],
  });
  return rows.map((r) => ({ ...r, jid: buildOutreachJid(r.no_hp) }));
}

/**
 * getProspectOutreachCandidates({cooldownHari}) — prospek yang BOLEH di-draft:
 * wa_valid=true, status belum converted/dead, DEDUP: lewati yang masih punya
 * baris outreach pending/approved, dan yang baru dikirim < cooldown.
 */
export async function getProspectOutreachCandidates({ cooldownHari = 30 } = {}) {
  const dasar = await prisma.prospect.findMany({
    where: { wa_valid: true, status: { notIn: ['converted', 'dead'] } },
    orderBy: [{ dibuat: 'asc' }],
  });
  const active = await prisma.outreachQueue.findMany({
    where: { status: { in: ['pending', 'approved'] } },
    select: { prospectId: true },
  });
  const activeKeys = new Set(active.map((a) => a.prospectId).filter((x) => x != null));
  const coolSince = new Date(Date.now() - cooldownHari * 86400000);
  const recentSent = await prisma.outreachQueue.findMany({
    where: { status: 'sent', terkirimAt: { gte: coolSince } },
    select: { prospectId: true },
  });
  const coolKeys = new Set(recentSent.map((a) => a.prospectId).filter((x) => x != null));
  return dasar
    .filter((p) => !activeKeys.has(p.id) && !coolKeys.has(p.id))
    .map((p) => ({ ...p, jid: buildOutreachJid(p.no_hp) }));
}

/**
 * runProspectOutreachBatch({maxDraft, cooldownHari}) — draft per agen
 * (35B personal, guard keunikan, fallback template varian) → outreach_queue
 * 'pending'. Deterministik: siapa yang jadi kandidat = query DB, bukan AI.
 */
export async function runProspectOutreachBatch(opts = {}) {
  const candidates = await getProspectOutreachCandidates(opts);
  // recent: pesan outreach yang sudah pernah dibuat (anti copy-paste antar batch)
  const recentRows = await prisma.outreachQueue.findMany({
    where: { status: { in: ['sent', 'approved', 'pending'] } },
    orderBy: [{ dibuat: 'desc' }],
    take: 50,
    select: { pesan: true },
  });
  const recentSet = new Set(recentRows.map((r) => normDraft(r.pesan)));
  let dibuat = 0;
  let pakaiTemplate = 0;
  const details = [];
  for (const p of candidates.slice(0, opts.maxDraft ?? 10)) {
    const draft35b = await draftProspekWith35B(p, { recentSet });
    const draft =
      draft35b || buildProspectTemplateDraft(p.nama_agen, p.wilayah, pickProspectVariant(p.nama_agen));
    if (!draft35b) pakaiTemplate++;
    recentSet.add(normDraft(draft));
    const row = await prisma.outreachQueue.create({
      data: {
        prospectId: p.id,
        produk: 'B2B (agen travel PPIU)',
        pola: 'prospek_ppiu',
        alasan: `Agen PPIU — ${p.nama_agen}${p.wilayah ? ` (${p.wilayah})` : ''}, sumber: ${p.sumber || 'PPIU-Kemenag'}, WA terverifikasi`,
        pesan: draft,
        status: 'pending',
      },
    });
    dibuat++;
    details.push({ id: row.id, agen: p.nama_agen, wilayah: p.wilayah, template: !draft35b });
  }
  return { kandidat: candidates.length, dibuat, pakaiTemplate, details };
}

/**
 * prospectsAwaitingWaCheck(limit) — prospek yang perlu cek WA:
 * wa_valid belum dikonfirmasi (cek_wa_at null) ATAU gagal > 24 jam lalu.
 * Dipanggil cron process bot (yang punya socket).
 */
export async function prospectsAwaitingWaCheck(limit = 20) {
  const balasan = new Date(Date.now() - 24 * 3600000);
  const rows = await prisma.prospect.findMany({
    where: { status: { notIn: ['dead', 'converted'] }, OR: [{ cek_wa_at: null }, { cek_wa_at: { lte: balasan } }] },
    orderBy: [{ dibuat: 'asc' }],
    take: Math.max(1, Math.floor(limit)),
  });
  return rows.map((r) => ({ ...r, e164: normalizeNoHp(r.no_hp) }));
}

/** markProspectWaChecked(id, valid, at) — hasil fetchJid bot → DB. */
export async function markProspectWaChecked(id, valid, at = new Date()) {
  const r = await prisma.prospect.updateMany({
    where: { id },
    data: { wa_valid: !!valid, cek_wa_at: at },
  });
  return r.count;
}

/** updateProspect(id, {status, waValid}) — status lifecycle + override manual
 *  validitas WA (untuk dev/test nomor dummy; produksi mengandalkan cron bot). */
export async function updateProspect(id, { status, waValid } = {}) {
  const data = {};
  if (status != null) {
    if (!STATUS_PROSPEK.includes(status)) throw new Error(`status tidak dikenal: ${status}`);
    data.status = status;
  }
  if (waValid != null) data.wa_valid = !!waValid;
  const r = await prisma.prospect.updateMany({ where: { id }, data });
  if (r.count === 0) throw new Error('prospek tidak ditemukan');
  return { id, ...data };
}
