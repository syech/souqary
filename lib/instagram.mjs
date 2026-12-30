// FASE 8 — Instagram: konten harian + balasan DM/komentar (Meta Graph API resmi).
// Prinsip aman (keputusan wajib spec): jalur API resmi, BUKAN automation
// unofficial; DAN pager utama tetap manusia — tidak ada auto-post/auto-reply:
//  - Konten: topik DETERMINISTIK dari DB (produk) → draft 35B caption/ide
//    (aturan brand: tone syar'i, tanpa musik, tanpa angka/promo, catatan
//    logo+caption wajib di tiap gambar produk) → 'pending' → approval →
//    outbox posting (Graph API). Fallback template 4 varian bila 35B down.
//  - Inbox: polling DM/komentar (dry-run: fixture simulasi; live: Instagram
//    Platform API + Graph API comments) → draft balasan 35B (tanpa angka —
//    pertanyaan harga diarahkan ke WA/kasir) → 'pending' → approval → outbox.
//  - Rate-limit harian IG_DAILY_MAX berbasis DB (bukan in-memory), dibagi
//    antara konten + inbox (mirip kuotaOutreach FASE 6) — tahan crash/restart.
// Mode DRY-RUN (default, tanpa token): semua panggilan API disimulasikan,
// alur E2E terverifikasi penuh. Live: set IG_ACCESS_TOKEN + IG_DRY_RUN=false.
import prisma from './db.mjs';
import { runBatchDraft } from './llm-batch.mjs';
import { kuotaOutreach, startOfDayWib } from './outreach.mjs';
import { normDraft, draftSudahDipakai, pickProspectVariant } from './prospect.mjs';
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
const GRAPH = 'https://graph.instagram.com/v21.0';

// ------------------------------------------------------------------
// ENV / MODE
// ------------------------------------------------------------------

/** igLive() — live hanya jika token diset DAN IG_DRY_RUN bukan 'true'.
 *  Default aman: tanpa token → dry-run (simulasi, tidak ada panggilan API). */
export function igLive() {
  const token = process.env.IG_ACCESS_TOKEN || env.IG_ACCESS_TOKEN;
  const dry = process.env.IG_DRY_RUN !== undefined ? process.env.IG_DRY_RUN : env.IG_DRY_RUN;
  return !!token && String(dry).toLowerCase() !== 'true';
}

function igDailyCap() {
  const n = Number(process.env.IG_DAILY_MAX || env.IG_DAILY_MAX);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 10;
}

// ------------------------------------------------------------------
// PURE — aturan brand + template (unit-test tanpa DB/LLM/API)
// ------------------------------------------------------------------

/** Aturan brand konten (spec FASE 8): tone syar'i, TANPA musik, tanpa angka
 *  (harga/fakta angka = domain DB/kasir, bukan caption AI), logo+caption
 *  wajib di tiap gambar produk (catatan instruksi di akhir draft). */
export const IG_BRAND_RULES = [
  "tone sopan & syar'i, tidak lebay, tidak hard-sell",
  'tanpa referensi musik/audio apa pun (aturan brand: tanpa musik)',
  'tanpa angka: harga/promo/stok/diskon (fakta angka hanya dari DB/kasir)',
  'catatan instruksi gambar di akhir: foto produk harus bermuatan logo Bawazier + caption',
];

/** checkIgDraftText(text) — pagar aturan brand. Return {ok, reasons[]}.
 *  Digunakan utk MENOLAK draft 35B yg melanggar (fallback template aman). */
export function checkIgDraftText(text) {
  const t = String(text || '');
  const reasons = [];
  // "tanpa musik/audio" (termasuk "tanpa audio musik") = frasa PATUHAN (lolos);
  // sebutan musik lainnya = tolak.
  const stripNeg = t
    .replace(/tanpa\s+(?:musik\s+audio|audio\s+musik|musik|musical|audio|soundtrack|lagu)\b/gi, '')
    .replace(/no\s+(musik|audio|music)\b/gi, '')
    .replace(/without\s+(music|audio)\b/gi, '');
  if (/musik|musical|lagu|audio|soundtrack|🎵|sound\s?on|music\s?by/i.test(stripNeg))
    reasons.push('sebut musik/audio (aturan: tanpa musik)');
  if (/\d/.test(t)) reasons.push('memuat angka (harga/fakta angka hanya dari DB/kasir, bukan AI)');
  if (/rp\s?[\d.,]*|\bdiskon\b|\bpromo\b|\bgratis\b/i.test(t)) reasons.push('memuat angka/harga/promo');
  if (/\bterbaik se-|no\.?\s?1\b|sultan|100%|garansi uang|paling laris/i.test(t)) reasons.push('kalimat lebay');
  if (t.trim().length < 10) reasons.push('terlalu pendek');
  return { ok: reasons.length === 0, reasons, text: t };
}

/** IG_NOTE_GAMBAR — baris instruksi wajib (logo+caption di tiap gambar). */
export const IG_NOTE_GAMBAR = 'Catatan gambar: gunakan foto produk bermuatan logo Bawazier + caption.';

export const IG_CONTENT_TEMPLATES = {
  caption: [
    (topik) => `Assalamu'alaikum, kami dari Bawazier Store.\n${topik} siap menyertakan bekal perjalanan Anda — pilihan yang rapi, rasa yang jujur, untuk oleh-oleh yang berkesan.\n${IG_NOTE_GAMBAR}\n#BawazierStore #OlehOlehUmrah`,
    (topik) => `Barokallahu fiikum, pelanggan setia Bawazier Store.\nLaporan dari dapur kami: ${topik} tersedia dengan kualitas yang kami jaga.\nSampaikan kebutuhan Anda, insyaAllah kami siapkan.\n${IG_NOTE_GAMBAR}\n#BawazierStore #Kurma #OlehOlehUmrah`,
    (topik) => `Wa'alaikumussalam, pecinta oleh-oleh umrah.\n${topik} — pilihan sederhana yang banyak dicari jamaah: rasanya jujur, kemasannya rapi.\nSilakan tanya ketersediaan lewat DM atau WhatsApp kami.\n${IG_NOTE_GAMBAR}\n#BawazierStore #OlehOleh`,
    (topik) => `Assalamu'alaikum warahmatullahi.\nUntuk Anda yang menyiapkan bekal pulang: ${topik} dari Bawazier Store siap.\nKami rangkum pertanyaan umum di highlight, dan ramah menjawab lewat DM.\n${IG_NOTE_GAMBAR}\n#BawazierStore #Umrah #OlehOlehUmrah`,
  ],
  story: [
    (topik) => `Hari ini di Bawazier Store: ${topik}.\nKualitas terjaga, siap dipesan.\n${IG_NOTE_GAMBAR}`,
    (topik) => `Reminder lembut: ${topik} selalu jadi favorit oleh-oleh.\nStok & detail — tanya via DM.\n${IG_NOTE_GAMBAR}`,
  ],
  reel_ide: [
    (topik) => `IDE REEL: unboxing ${topik} — shot tangan membuka kemasan, close-up produk, teks overlay nama + "oleh-oleh umrah". Tanpa musik, pakai voice-over narasi lembut (suara asli). ${IG_NOTE_GAMBAR}`,
    (topik) => `IDE REEL: "sebelum & sesudah" — dari kemasan grosir ke parcel siap kirim, produk utama ${topik}. Narasi syar'i, tanpa musik, voice-over saja. ${IG_NOTE_GAMBAR}`,
  ],
};

/** pickIgContentVariant(key, jenis) — rotasi varian deterministik per topik. */
export function pickIgContentVariant(key, jenis) {
  const n = (IG_CONTENT_TEMPLATES[jenis] || IG_CONTENT_TEMPLATES.caption).length;
  return pickProspectVariant(`${jenis}:${key}`, n);
}

/** buildIgContentTemplate(jenis, topik) — fallback deterministik. Selalu lolos
 *  checkIgDraftText (tanpa musik/angka/lebay) + memuat instruksi logo+caption. */
export function buildIgContentTemplate(jenis, topik) {
  const fns = IG_CONTENT_TEMPLATES[jenis] || IG_CONTENT_TEMPLATES.caption;
  const f = fns[pickIgContentVariant(topik, jenis) % fns.length];
  return f(topik || 'produk kami');
}

/** buildIgReplyTemplate(tipe, teks) — balasan inbox fallback: sopan, syar'i,
 *  TANPA angka — pertanyaan harga/ongkir diarahkan ke WA (kasir pegang DB). */
export function buildIgReplyTemplate(tipe, teks) {
  const i = pickProspectVariant(`${tipe}:${normDraft(teks).slice(0, 40)}`, 3);
  const variants = [
    `Assalamu'alaikum, terima kasih sudah mampir ke Bawazier Store.\nMohon maaf atas keterlambatan jawaban kami. Untuk detail (ketersediaan & harga), silakan hubungi kami via WhatsApp — tim kami siap membantu.\nWassalamu'alaikum.`,
    `Wa'alaikumussalam. Alhamdulillah, masih ada kesempatan berdialog dengan Anda.\nSoal pertanyaan Anda, sebaiknya langsung ke WhatsApp kami agar kami bisa mengecek dan menjawab dengan pasti.\nBarakallahu fiikum.`,
    `Assalamu'alaikum. Terima kasih sudah bertanya di Instagram kami.\nKami alihkan ke WhatsApp agar jawabannya akurat (stok & harga kami pantau di sistem kasir). Nomor WA ada di bio.\nSemoga membantu.`,
  ];
  return variants[i % variants.length];
}

/** igInboxHash(tipe, dari, teks) — kunci dedup polling inbox. */
export function igInboxHash(tipe, dari, teks) {
  return `${tipe}|${String(dari || '').trim().toLowerCase()}|${normDraft(teks)}`;
}

// ------------------------------------------------------------------
// 35B — draft konten & balasan
// ------------------------------------------------------------------

/** draftIgContentWith35B({jenis, topik, alasan}) — draft caption/ide; null
 *  bila model down/timeout ATAU draft melanggar aturan brand (guard). */
export async function draftIgContentWith35B({ jenis, topik, alasan }, opts = {}) {
  // FASE 11: rantai batch NIM → OpenRouter :free (lib/llm-batch) — konten
  // ide NON-sensitif (tanpa data customer) boleh lewat OpenRouter.
  // Semua provider gagal → null → caller pakai template (crash-safe).
  const system = [
    'Kamu copywriter Instagram Bawazier Store (oleh-oleh umrah: kurma, set ihram, coklat, herbal, parfum).',
    `Tulis konten jenis "${jenis}" untuk topik: ${topik}. Fakta produk hanya dari konteks — jangan mengarang.`,
    ...IG_BRAND_RULES.map((r) => `ATURAN KAKU: ${r}.`),
    'Panjang: 2-4 baris (caption) atau ringkas (story/reel idea). Akhiri dengan instruksi: ' + IG_NOTE_GAMBAR,
  ].join('\n');
  const user = `Topik (dari DB): ${topik}\nKonteks: ${alasan || ''}`;
  const r = await runBatchDraft({ systemPrompt: system, userText: user, ...(opts.timeoutMs ? { timeoutMs: opts.timeoutMs } : {}), sensitive: false });
  if (!r) return null; // LLM down → caller pakai template
  const t = (r.text || '').trim();
  const chk = checkIgDraftText(t);
  if (!chk.ok) return null; // melanggar aturan brand → fallback template
  return t;
}

/** draftIgReplyWith35B({tipe, dari, teks}) — balasan DM/komentar; null bila
 *  down ATAU memuat angka (aturan: pertanyaan harga → arahkan ke WA). */
export async function draftIgReplyWith35B({ tipe, dari, teks }, opts = {}) {
  const system = [
    'Kamu admin DM Instagram Bawazier Store (oleh-oleh umrah).',
    'Balas PENDEK (1-3 kalimat), sopan & syar\'i, tidak lebay.',
    "ATURAN KAKU: JANGAN sebut angka apa pun (harga/promo/stok/ongkir) — jika ditanya, arahkan ke WhatsApp ('tim kasir kami menjawab detail di WA'). Tanpa referensi musik/audio.",
    'Salam pembuka singkat boleh, tutup hangat.',
  ].join('\n');
  const user = `Tipe pesan: ${tipe}\nPengirim: ${dari}\nTeks masuk: ${teks}`;
  // teks DM customer = data customer → rantai sensitive (NIM → lokal 35B,
  // tidak pernah OpenRouter :free).
  const r = await runBatchDraft({ systemPrompt: system, userText: user, ...(opts.timeoutMs ? { timeoutMs: opts.timeoutMs } : {}), sensitive: true });
  if (!r) return null; // LLM down → caller pakai template
  const t = (r.text || '').trim();
  if (!t) return null;
  if (/\d/.test(t)) return null; // aturan: balasan bebas angka (harga/fakta → DB/kasir) → tolak → template
  if (/musik|lagu|audio/i.test(t)) return null; // aturan: tanpa musik
  return t;
}

// ------------------------------------------------------------------
// KONTEN — kandidat deterministik dari DB (produk), dedup + cooldown
// ------------------------------------------------------------------

/** getIgContentTopics({jenis, cooldownHari}) — topik konten = produk dari DB
 *  (AI tidak mengarang produk). Lewati topik yang masih antri (pending/
 *  approved topik sama) atau baru dipost < cooldownHari. */
export async function getIgContentTopics({ jenis = 'caption', cooldownHari = 14 } = {}) {
  const prods = await prisma.product.findMany({ where: { aktif: true }, orderBy: [{ id: 'asc' }] });
  const active = await prisma.igContent.findMany({
    where: { jenis, status: { in: ['pending', 'approved'] } },
    select: { topik: true },
  });
  const activeKeys = new Set(active.map((a) => a.topik));
  const coolSince = new Date(Date.now() - cooldownHari * 86400000);
  const recentSent = await prisma.igContent.findMany({
    where: { jenis, status: 'sent', terkirimAt: { gte: coolSince } },
    select: { topik: true },
  });
  const coolKeys = new Set(recentSent.map((a) => a.topik));
  return prods
    .filter((p) => !activeKeys.has(p.nama) && !coolKeys.has(p.nama))
    .map((p) => ({
      topik: p.nama,
      alasan: `Produk DB: ${p.nama} (kategori ${p.kategoriDasar || 'umum'})`,
    }));
}

/** runIgContentBatch({maxDraft, jenis}) — draft konten per topik (35B,
 *  guard keunikan antar draft, fallback template varian) → 'pending'. */
export async function runIgContentBatch(opts = {}) {
  const jenis = opts.jenis || 'caption';
  const topics = (await getIgContentTopics(opts)).slice(0, opts.maxDraft ?? 5);
  // anti copy-paste: draft yg sudah pernah dibuat (recent 50) masuk recentSet
  const recentRows = await prisma.igContent.findMany({
    where: { status: { in: ['sent', 'approved', 'pending'] } },
    orderBy: [{ dibuat: 'desc' }],
    take: 50,
    select: { draft: true },
  });
  const recentSet = new Set(recentRows.map((r) => normDraft(r.draft)));
  let dibuat = 0;
  let pakaiTemplate = 0;
  const details = [];
  for (const t of topics) {
    const d35b = await draftIgContentWith35B({ jenis, ...t }, {});
    const draft = d35b || buildIgContentTemplate(jenis, t.topik);
    if (!d35b) pakaiTemplate++;
    if (draftSudahDipakai(draft, recentSet)) {
      // guard keunikan (sangat jarang — template sudah rotasi varian per topik):
      // coba varian template lainnya hingga unik; masih tabrakan → suffix varian.
      const fns = IG_CONTENT_TEMPLATES[jenis] || IG_CONTENT_TEMPLATES.caption;
      let final = draft;
      let unik = false;
      for (let k = 1; k <= fns.length; k++) {
        const alt = fns[(pickProspectVariant(t.topik, fns.length) + k) % fns.length](t.topik);
        if (!draftSudahDipakai(alt, recentSet)) {
          final = alt;
          unik = true;
          break;
        }
      }
      if (!unik) final = `${draft} (varian ${jenis}-${Date.now() % 97})`;
      recentSet.add(normDraft(final));
      await prisma.igContent.create({
        data: { jenis, topik: t.topik, alasan: t.alasan, draft: final, status: 'pending' },
      });
      dibuat++;
      details.push({ topik: t.topik, jenis, template: !d35b, varianDipaksa: true });
      continue;
    }
    recentSet.add(normDraft(draft));
    await prisma.igContent.create({
      data: { jenis, topik: t.topik, alasan: t.alasan, draft, status: 'pending' },
    });
    dibuat++;
    details.push({ topik: t.topik, jenis, template: !d35b });
  }
  return { kandidat: topics.length, dibuat, pakaiTemplate, jenis };
}

// ------------------------------------------------------------------
// INBOX — polling DM/komentar (dry-run fixture / live API) + draft balasan
// ------------------------------------------------------------------

/** IG_INBOX_FIXTURE — DM/komentar simulasi utk dry-run E2E (deterministik,
 *  tidak mengirim apa-apa). Dedup: tiap fixture hanya masuk sekali (hash). */
export const IG_INBOX_FIXTURE = [
  { tipe: 'dm', dari: '@sahabat_umrah', teks: "Assalamu'alaikum, kurma medjool masih tersedia?" },
  { tipe: 'dm', dari: '@ibnu_travel', teks: 'Set ihram pria untuk 20 jamaah, bisa?' },
  { tipe: 'comment', dari: '@penyehati_kurma', teks: 'Coklat praline-nya masih ada ya?' },
  { tipe: 'dm', dari: '@hafizh_99', teks: 'Berapa ongkir ke Medan?' },
];

/** pollNewIgInbox({}) — temukan pesan masuk BARU (belum di-DB via hash).
 *  DRY-RUN: fixture simulasi. LIVE: Instagram Platform API (conversations)
 *  + Graph API (comments media terakhir). Baru → draft balasan 35B (guard:
 *  tanpa angka → fallback template) → simpan 'pending' dengan reply. */
export async function pollNewIgInbox(opts = {}) {
  let fresh = [];
  if (igLive()) {
    fresh = await fetchLiveInbox(); // best-effort; throw ditangani caller
  } else {
    const ada = await prisma.igInbox.findMany({ select: { hash: true } });
    const seen = new Set(ada.map((a) => a.hash));
    fresh = IG_INBOX_FIXTURE.filter((f) => !seen.has(igInboxHash(f.tipe, f.dari, f.teks)));
  }
  let baru = 0;
  let pakaiTemplate = 0;
  for (const f of fresh) {
    const h = igInboxHash(f.tipe, f.dari, f.teks);
    const dup = await prisma.igInbox.findUnique({ where: { hash: h } });
    if (dup) continue; // race antar run — lewati
    const r35b = await draftIgReplyWith35B(f, {});
    const reply = r35b || buildIgReplyTemplate(f.tipe, f.teks);
    if (!r35b) pakaiTemplate++;
    await prisma.igInbox.create({
      data: {
        tipe: f.tipe,
        dari: f.dari,
        ref: f.ref || null,
        teks: f.teks,
        hash: h,
        reply,
        sumber: r35b ? '35b' : 'template',
        status: 'pending',
      },
    });
    baru++;
  }
  return { dicek: fresh.length, baru, pakaiTemplate };
}

/** fetchLiveInbox() — LIVE ONLY (unverified tanpa kredensial):
 *  DM via Instagram Platform API conversations; komentar via Graph API
 *  (media terakhir → comments). Format parse defensive — bila schema API
 *  berbeda, error ditangkap di caller (cron log, bot tetap jalan). */
async function fetchLiveInbox() {
  const out = [];
  const token = process.env.IG_ACCESS_TOKEN || env.IG_ACCESS_TOKEN;
  const uid = process.env.IG_USER_ID || env.IG_USER_ID;
  if (!uid) throw new Error('IG_USER_ID belum diset (butuh utk polling inbox live)');
  const h = { Authorization: `Bearer ${token}` };
  const dmRes = await fetch(`${GRAPH}/${uid}/conversations?limit=25`, { headers: h });
  if (dmRes.ok) {
    const d = await dmRes.json();
    for (const c of d.data || []) {
      const items = c.message_items || [];
      const last = items[items.length - 1];
      const teks = last?.text || last?.message?.text;
      if (!teks) continue;
      out.push({ tipe: 'dm', dari: c.peer?.name || c.peer?.id || String(c.id), teks, ref: { conversationId: String(c.id) } });
    }
  }
  const mediaRes = await fetch(`${GRAPH}/${uid}/media?limit=5&fields=id`, { headers: h });
  if (mediaRes.ok) {
    const md = await mediaRes.json();
    for (const m of md.data || []) {
      const cRes = await fetch(`${GRAPH}/${m.id}/comments?limit=25&fields=from.name,text`, { headers: h });
      if (!cRes.ok) continue;
      const cd = await cRes.json();
      for (const cm of cd.data || []) {
        if (!cm.text) continue;
        out.push({ tipe: 'comment', dari: cm.from?.name || '(komentar)', teks: cm.text, ref: { mediaId: m.id, postTopik: m.id } });
      }
    }
  }
  return out;
}

// ------------------------------------------------------------------
// ANTREAN — list / edit / approve / reject (kuota harian bersama)
// ------------------------------------------------------------------

export async function listIgContent(status = 'pending') {
  const rows = await prisma.igContent.findMany({
    where: status ? { status } : {},
    orderBy: [{ dibuat: 'asc' }],
    take: status ? 100 : 20,
  });
  return { items: rows, kuota: await getIgDailyQuota() };
}

export async function listIgInbox(status = 'pending') {
  const rows = await prisma.igInbox.findMany({
    where: status ? { status } : {},
    orderBy: [{ dibuat: 'asc' }],
    take: status ? 100 : 20,
  });
  return { items: rows, kuota: await getIgDailyQuota() };
}

/** kuotaIG hari ini (DB-based, WIB) — konten + inbox berbagi IG_DAILY_MAX. */
export async function getIgDailyQuota() {
  const cap = igDailyCap();
  const dayStart = startOfDayWib(new Date());
  const [cSent, cWait, iSent, iWait] = await Promise.all([
    prisma.igContent.count({ where: { status: 'sent', terkirimAt: { gte: dayStart } } }),
    prisma.igContent.count({ where: { status: 'approved' } }),
    prisma.igInbox.count({ where: { status: 'sent', terkirimAt: { gte: dayStart } } }),
    prisma.igInbox.count({ where: { status: 'approved' } }),
  ]);
  return kuotaOutreach(cSent + cWait + iSent + iWait, cap);
}

/** Quota check bersama: return {ok, alasan?} — DITOLAK bila cap penuh. */
async function igQuotaSlot() {
  const q = await getIgDailyQuota();
  if (q.penuh) {
    return { ok: false, alasan: `batas harian IG ${q.cap} tercapai (${q.terpakai} terpakai) — coba lagi besok` };
  }
  return { ok: true, sisa: q.sisa };
}

export async function editIgContent(id, draft) {
  const teks = String(draft || '').trim();
  if (!teks) throw new Error('draft kosong');
  const r = await prisma.igContent.updateMany({ where: { id, status: 'pending' }, data: { draft: teks } });
  if (r.count === 0) throw new Error('draft tidak ditemukan atau sudah tidak pending');
  return { id, edited: true };
}

export async function editIgReply(id, reply) {
  const teks = String(reply || '').trim();
  if (!teks) throw new Error('balasan kosong');
  const r = await prisma.igInbox.updateMany({ where: { id, status: 'pending' }, data: { reply: teks } });
  if (r.count === 0) throw new Error('draft tidak ditemukan atau sudah tidak pending');
  return { id, edited: true };
}

/** approveIgContent(id, staff) — approval manusia + rate-limit harian. */
export async function approveIgContent(id, staff = null) {
  const q = await igQuotaSlot();
  if (!q.ok) return { ok: false, alasan: q.alasan };
  const r = await prisma.igContent.updateMany({
    where: { id, status: 'pending' },
    data: { status: 'approved', disetujuiAt: new Date(), disetujuiOleh: staff ? String(staff) : null },
  });
  if (r.count === 0) return { ok: false, alasan: 'draft tidak ditemukan atau sudah tidak pending' };
  return { ok: true, sisa: q.sisa - 1, staff: staff || null };
}

export async function rejectIgContent(id, staff = null) {
  const r = await prisma.igContent.updateMany({
    where: { id, status: 'pending' },
    data: { status: 'rejected', disetujuiOleh: staff ? `rejected:${staff}` : 'rejected' },
  });
  if (r.count === 0) throw new Error('draft tidak ditemukan atau sudah tidak pending');
  return { id, rejected: true };
}

/** approveIgInbox(id, staff) — approval manusia + rate-limit harian (bersama). */
export async function approveIgInbox(id, staff = null) {
  const q = await igQuotaSlot();
  if (!q.ok) return { ok: false, alasan: q.alasan };
  const r = await prisma.igInbox.updateMany({
    where: { id, status: 'pending' },
    data: { status: 'approved', disetujuiAt: new Date(), disetujuiOleh: staff ? String(staff) : null },
  });
  if (r.count === 0) return { ok: false, alasan: 'draft tidak ditemukan atau sudah tidak pending' };
  return { ok: true, sisa: q.sisa - 1, staff: staff || null };
}

export async function rejectIgInbox(id, staff = null) {
  const r = await prisma.igInbox.updateMany({
    where: { id, status: 'pending' },
    data: { status: 'rejected', disetujuiOleh: staff ? `rejected:${staff}` : 'rejected' },
  });
  if (r.count === 0) throw new Error('draft tidak ditemukan atau sudah tidak pending');
  return { id, rejected: true };
}

// ------------------------------------------------------------------
// OUTBOX — kirim baris approved (dry-run: simulasikan; live: Graph API)
// ------------------------------------------------------------------

/** pollApprovedIg() — ambil baris approved tertua (konten + inbox). */
export async function pollApprovedIg(limit = 5) {
  const n = Math.max(1, Math.floor(limit));
  const [contents, inboxes] = await Promise.all([
    prisma.igContent.findMany({ where: { status: 'approved' }, orderBy: [{ disetujuiAt: 'asc' }], take: n }),
    prisma.igInbox.findMany({ where: { status: 'approved' }, orderBy: [{ disetujuiAt: 'asc' }], take: n }),
  ]);
  const items = [
    ...contents.map((c) => ({ kind: 'content', ...c })),
    ...inboxes.map((c) => ({ kind: 'inbox', ...c })),
  ].sort((a, b) => new Date(a.disetujuiAt) - new Date(b.disetujuiAt));
  return items.slice(0, n);
}

/** sendIgItem(item) — DRY-RUN: simulasikan sukses (payload {dryRun:true}).
 *  LIVE: konten = container create + publish; inbox DM = POST conversations
 *  messages; komentar = POST media comments. Crash-safe: caller mark sent
 *  hanya setelah sukses (gagal → retry run berikut, FASE 6 pattern). */
export async function sendIgItem(item) {
  if (!igLive()) {
    return { dryRun: true, id: item.id, kind: item.kind, payload: { simulasi: true } };
  }
  const token = process.env.IG_ACCESS_TOKEN || env.IG_ACCESS_TOKEN;
  const uid = process.env.IG_USER_ID || env.IG_USER_ID;
  const h = { Authorization: `Bearer ${token}` };
  if (item.kind === 'content') {
    // post gambar: container create → publish (URL gambar dari ops, diset
    // manual/di asset — di dev, container disimulasikan payload)
    const img = process.env.IG_DEFAULT_IMAGE_URL || env.IG_DEFAULT_IMAGE_URL;
    if (!img) throw new Error('IG_DEFAULT_IMAGE_URL belum diset (live post butuh URL gambar)');
    const cRes = await fetch(`${GRAPH}/${uid}/media`, {
      method: 'POST',
      headers: { ...h, 'Content-Type': 'application/json' },
      body: JSON.stringify({ image_url: img, caption: item.draft, accessibility_caption: item.draft }),
    });
    if (!cRes.ok) throw new Error(`container create gagal: ${cRes.status}`);
    const cid = (await cRes.json()).id;
    const pRes = await fetch(`${GRAPH}/${uid}/ig_media_publish`, {
      method: 'POST',
      headers: { ...h, 'Content-Type': 'application/json' },
      body: JSON.stringify({ ig_media_container_id: cid }),
    });
    if (!pRes.ok) throw new Error(`publish gagal: ${pRes.status}`);
    return { live: true, payload: { containerId: cid } };
  }
  // inbox: DM (Platform API) atau komentar (Graph API)
  const teks = item.reply;
  if (!teks) throw new Error('balasan kosong — tidak bisa kirim');
  if (item.tipe === 'dm' && item.ref?.conversationId) {
    const r = await fetch(`${GRAPH}/${uid}/conversations/${item.ref.conversationId}/messages`, {
      method: 'POST',
      headers: { ...h, 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: teks }),
    });
    if (!r.ok) throw new Error(`kirim DM gagal: ${r.status}`);
    return { live: true, payload: { dm: true } };
  }
  if (item.tipe === 'comment' && item.ref?.mediaId) {
    const r = await fetch(`${GRAPH}/${item.ref.mediaId}/comments`, {
      method: 'POST',
      headers: { ...h, 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: teks }),
    });
    if (!r.ok) throw new Error(`kirim komentar gagal: ${r.status}`);
    return { live: true, payload: { comment: true } };
  }
  throw new Error('context ref hilang (dry-run fixture tanpa conversationId/mediaId) — kirim hanya valid live');
}

/** markIgContentSent(id, payload?) / markIgInboxSent(id) — crash-safe. */
export async function markIgContentSent(id, payload = null) {
  const r = await prisma.igContent.updateMany({
    where: { id, status: 'approved' },
    data: { status: 'sent', terkirimAt: new Date(), ...(payload ? { payload: payload } : {}) },
  });
  return r.count;
}

export async function markIgInboxSent(id) {
  const r = await prisma.igInbox.updateMany({
    where: { id, status: 'approved' },
    data: { status: 'sent', terkirimAt: new Date() },
  });
  return r.count;
}
