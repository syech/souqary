// FASE 4 — Handler grup internal staff.
// Aturan spec: bot HANYA bicara di grup internal kalau DI-MENTION (@bot).
// Tidak di-mention → SILENT (tidak log balasan, tidak kirim apa pun).
// Jawaban: LLM internal (lib/llm-internal) + tool internal (modal/margin/keuangan).
// Pesan @staff tertentu boleh disisipkan (mentions Baileys) — nomor hanya dari direktori staff.
// Hold semantics sama dengan DM: jawaban disimpan di pending_replies, gagal kirim → hold message.
import prisma from './db.mjs';
import { rateLimiter, HOLD_MESSAGE, logChat } from './wa-rate.mjs';
import { answerInternal } from './llm-internal.mjs';
import { extractMentions, getStaffDirectory } from './tools-internal.mjs';

const log = (m) => console.log(`[wa-internal] ${m}`);

export const GROUP_FALLBACK =
  'Maaf, permintaan Anda belum bisa saya proses saat ini. Silakan coba lagi nanti ya.';

/** JID grup internal (env). null/ kosong = off. */
export function internalGroupJid() {
  return process.env.INTERNAL_GROUP_JID || null;
}

/** Nama grup internal (env, case-insensitive). Dipakai karena JID grup sulit diketahui
 *  dari kode undangan link — nama grup lebih stabil. */
export function internalGroupName() {
  return process.env.INTERNAL_GROUP_NAME || null;
}

/** JID grup internal yang TERESOLUSI (dideteksi Baileys saat connect).
 *  env INTERNAL_GROUP_JID sering berisi kode undangan (bukan JID asli) — resolusi
 *  ini dipakai cron/test-msg agar mengirim ke JID grup yang benar. */
let resolvedGroupJid = null;
export function setResolvedInternalJid(jid) {
  if (jid) resolvedGroupJid = jid;
}
/** JID grup efektif untuk kirim: hasil resolusi Baileys, fallback ke env. */
export function effectiveGroupJid() {
  return resolvedGroupJid || internalGroupJid();
}

/** JID grup di Baileys modern: '<id>@g.us' (legacy: 'group@<id>.whatsapp.net'). */
export function isGroupJid(from) {
  return typeof from === 'string' && (from.endsWith('@g.us') || from.startsWith('group@'));
}

/** Pure: pesan grup ini harus ditangani bot? (grup internal + bot di-mention).
 *  Grup dianggap internal jika JID cocok ATAU nama grup (subject) cocok. */
export function shouldHandleGroup(from, msg, botJid, internalJid, groupSubject = null, internalName = null, botLid = null) {
  if (!isGroupJid(from)) return false;
  const isInternal =
    (!!internalJid && from === internalJid) ||
    (!!internalName && !!groupSubject && groupSubject.toLowerCase() === internalName.toLowerCase());
  if (!isInternal) return false;
  return isBotMentioned(msg, botJid, botLid);
}

/** Pure: bot ada di daftar mention pesan.
 *  WA akun LID menyimpan mention di contextInfo.mentionedJid (format LID, bisa tanpa
 *  suffix device) — jadi kita cek dua sumber + normalisasi (strip domain & device :N). */
export function isBotMentioned(msg, botJid, botLid = null) {
  const raw = [
    ...(Array.isArray(msg?.mentionedJid) ? msg.mentionedJid : []),
    ...(Array.isArray(msg?.message?.extendedTextMessage?.contextInfo?.mentionedJid)
      ? msg.message.extendedTextMessage.contextInfo.mentionedJid
      : []),
  ];
  if (!raw.length) return false;
  const norm = (s) => String(s || '').split('@')[0].split(':')[0];
  const botIds = [botJid, botLid].filter(Boolean).map(norm);
  if (!botIds.length) return false;
  return raw.some((m) => botIds.includes(norm(m)));
}

/**
 * Buat jawaban untuk pesan grup internal: LLM internal + tool internal → fallback eksplisit.
 * (Tanpa rule engine customer — context internal terpisah sesuai spec.)
 */
export async function generateInternalReply(text) {
  try {
    const r = await answerInternal(text);
    return { teks: r.text, aturan: 'llm-internal', toolTrace: r.toolTrace };
  } catch (e) {
    log(`error LLM internal: ${e.message} — pakai fallback eksplisit`);
    return { teks: GROUP_FALLBACK, aturan: null, toolTrace: null };
  }
}

/** Ganti token @<angka> mentah (LID mention WA, mis. @<nomor>) dengan token
 *  terbaca — sebelumnya LLM salah baca sebagai nomor WA ("Nomor @... tidak terdaftar").
 *  Mention bot → "@Bot", lainnya → "@staff". Idempoten (token tanpa angka tak tersentuh). */
export function sanitizeMentions(text, botIds = []) {
  const norm = (s) => String(s || '').split('@')[0].split(':')[0];
  const botNorms = new Set(botIds.filter(Boolean).map(norm));
  return String(text).replace(/@\d+/g, (tok) =>
    botNorms.has(tok.slice(1).split(':')[0]) ? '@Bot' : '@staff',
  );
}

/**
 * Kirim ke grup dengan rate-limit + mentions (JID staff yang disebut di teks).
 * sendFn: (teks, mentions) => Promise
 */
async function deliverGroup(from, row, sendFn) {
  // Klaim atomik: handler & flush bisa berebut baris yang sama → hanya satu yang
  // kirim. (Duanya penyebab balasan DOBEL previously: flush regenerasi baris yang
  // masih diproses handler, lalu handler ikut kirim jawabannya sendiri.)
  const claim = await prisma.pendingReply.updateMany({
    where: { id: row.id, status: 'pending' },
    data: { status: 'sending' },
  });
  if (!claim.count) return; // jalur lain sudah klaim → jangan kirim dobel
  let mentions = [];
  try {
    const staff = await getStaffDirectory();
    mentions = extractMentions(row.balas, staff.map((s) => s.noWa));
  } catch (e) {
    log(`gagal ambil direktori staff utk mention: ${e.message}`);
  }
  try {
    await rateLimiter.send(async () => {
      await sendFn(row.balas, mentions);
    });
    await prisma.pendingReply.update({ where: { id: row.id }, data: { status: 'delivered', dikirim: new Date() } });
  } catch (e) {
    // kirim gagal → balikkan ke pending supaya flush coba lagi nanti
    await prisma.pendingReply.update({ where: { id: row.id }, data: { status: 'pending' } }).catch(() => {});
    throw e;
  }
  await logChat(from, 'out', row.balas, row.aturan, row.aturan === 'llm-internal' ? row.toolTrace : null);
  log(`out ${from} [${row.aturan || 'fallback'}] mentions=${mentions.length}: ${row.balas.slice(0, 60)}`);
}

/**
 * Proses pesan grup internal yang TER-TRIGGER (bot sudah di-mention).
 * Pertanyaan ditahan di pending_replies SEJAK MUKA (crash-safe, sama dengan DM).
 * Teks di-sanitasi sebelum masuk LLM (token @<LID> mentah → "@Bot"/"@staff").
 * @param sendFn (teks, mentions) => Promise
 * @param botIds [jid/lid bot] — untuk tahu mention mana yang milik bot
 */
export async function handleGroupInbound(sock, from, text, sendFn, botIds = []) {
  await logChat(from, 'in', text); // audit: teks asli
  log(`in ${from}: ${text.slice(0, 80)}`);

  const cleanText = sanitizeMentions(text, botIds);
  const pending = await prisma.pendingReply.create({ data: { peerJid: from, teksMasuk: cleanText } });
  const r = await generateInternalReply(cleanText);
  await prisma.pendingReply.update({
    where: { id: pending.id },
    data: { balas: r.teks, aturan: r.aturan, toolTrace: r.aturan === 'llm-internal' ? r.toolTrace : null },
  });

  try {
    await deliverGroup(from, { id: pending.id, peerJid: from, balas: r.teks, aturan: r.aturan, toolTrace: r.toolTrace }, sendFn);
  } catch (e) {
    // koneksi goyah: jawaban tetap pending → flushGroupPendingReplies kirim ulang nanti.
    log(`gagal kirim jawaban grup (pending #${pending.id} ditahan): ${e.message}`);
    try {
      await rateLimiter.send(() => sendFn(HOLD_MESSAGE, []));
      await logChat(from, 'out', HOLD_MESSAGE, 'hold');
    } catch {
      log('pesan hold grup juga belum bisa terkirim — akan terkirim setelah koneksi pulih (flush)');
    }
  }
}

/**
 * Kirim ulang balasan grup internal yang tertahan (pending_replies, peer = grup).
 * Dipanggil saat koneksi open + interval flush (barengan flush DM di wa-handler).
 */
export async function flushGroupPendingReplies(sock) {
  let rows;
  try {
    rows = await prisma.pendingReply.findMany({ where: { status: 'pending' }, orderBy: { dibuat: 'asc' }, take: 50 });
  } catch (e) {
    log(`flush grup gagal baca pending_replies: ${e.message}`);
    return;
  }
  rows = rows.filter((p) => isGroupJid(p.peerJid));
  // Baris balas=null yang BARU dibuat masih diproses handler (rantai LLM bisa ~2 menit)
  // → SKIP. Regenerasi baris aktif = balasan dobel. Hanya baris basi (>3 menit,
  // kandidat crash di tengah proses) yang diproses ulang.
  const STALE_MS = 3 * 60_000;
  for (const p of rows) {
    let { balas, aturan, toolTrace } = p;
    if (!balas) {
      if (Date.now() - new Date(p.dibuat).getTime() < STALE_MS) continue;
      const r = await generateInternalReply(p.teksMasuk);
      balas = r.teks;
      aturan = r.aturan;
      toolTrace = r.toolTrace;
      await prisma.pendingReply.update({
        where: { id: p.id },
        data: { balas, aturan, toolTrace: aturan === 'llm-internal' ? toolTrace : null },
      });
    }
    const sendFn = async (t, mentions) => sock.sendMessage(p.peerJid, { text: t, mentions });
    try {
      await deliverGroup(p.peerJid, { ...p, balas, aturan, toolTrace }, sendFn);
      log(`pending grup #${p.id} terkirim → ${p.peerJid}`);
    } catch (e) {
      log(`pending grup #${p.id} belum bisa dikirim (koneksi masih down?) — coba lagi: ${e.message}`);
      break;
    }
  }
}
