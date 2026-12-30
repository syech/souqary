// FASE 4 — Reminder terjadwal (node-cron) ke grup internal staff.
//  - DIGEST HARIAN: omzet 30 hari, stok rendah, order macet.
//  - STOK RENDAH:  cek tiap 30 menit; hanya kirim bila daftar berubah (dedup).
//  - ORDER MACET:  cek tiap 30 menit; hanya kirim bila daftar berubah (dedup).
//  - UMUMKAN 35B:  klaim hasil analytics_requests yang 'done' tapi belum diumumkan.
//  - REMINDER ON-DEMAND: pengingat sekali-permintaan (tool set_reminder / DB
//    `reminders`) — tiap menit cek yang JATUH TENGAH → kirim ke grup.
// Semua angka dari DB (tools-internal) — deterministic. Semua job catch error:
// reminder yang gagal TIDAK BOLEH mematikan bot (prinsip tahan-crash proyek).
import cron from 'node-cron';
import { rateLimiter, logChat } from './wa-rate.mjs';
import {
  getFinancialSummary,
  getLowStock,
  getStuckOrders,
  peekCompletedAnalytics,
  markAnalyticsAnnounced,
  fmtRupiah,
  getDueReminders,
  markRemindersSent,
  buildReminderAlert,
} from './tools-internal.mjs';
import {
  pollApprovedOutreach,
  countApprovedOutreach,
  markOutreachSent,
  runOutreachBatch,
} from './outreach.mjs';
import { prospectsAwaitingWaCheck, markProspectWaChecked } from './prospect.mjs';
import {
  pollApprovedIg,
  sendIgItem,
  markIgContentSent,
  markIgInboxSent,
  pollNewIgInbox,
  runIgContentBatch,
} from './instagram.mjs';
import { effectiveGroupJid } from './wa-internal.mjs';
import {
  pollPendingReceiptOutbox, receiptStillDue,
  markReceiptOutboxSent,
  markReceiptOutboxFailed,
  notifyGroupReceipt,
} from './receipt-outbox.mjs';

const log = (m) => console.log(`[cron-internal] ${m}`);

function envInt(name, def) {
  const n = Number(process.env[name]);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : def;
}

// ------------------------------------------------------------------
// PURE — teks reminder (unit-test tanpa DB/cron)
// ------------------------------------------------------------------

/** buildDigest(fin, low, stuck) — teks digest harian. */
export function buildDigest(fin, low, stuck) {
  const lines = ['DIGEST HARIAN BAWAZIER'];
  lines.push(
    `Periode ${fin.periodeHari} hari — order: ${fin.jumlahOrder} (selesai ${fin.jumlahOrderSelesai}) • omzet ${fmtRupiah(fin.omzet)} • pengeluaran ${fmtRupiah(fin.pengeluaran)} • net ${fmtRupiah(fin.net)}`,
  );
  lines.push(low.length ? `Stok rendah: ${low.map((p) => `${p.nama} (${p.stok} ${p.satuan || 'unit'})`).join(', ')}` : 'Stok: aman.');
  lines.push(stuck.length ? `Order macet (WA tanpa entri kas): ${stuck.map((o) => `#${o.id} (${fmtRupiah(o.total)}, ${o.umurHari} hari)`).join(', ')}` : 'Order macet: tidak ada.');
  return lines.join('\n');
}

/** buildStockAlert(low) — teks reminder stok rendah. */
export function buildStockAlert(low, threshold) {
  return ['PERINGATAN STOK RENDAH']
    .concat(low.map((p) => `- ${p.nama}: ${p.stok} ${p.satuan || 'unit'} (ambang ${threshold})`))
    .concat('Mohon cek pengadaan.')
    .join('\n');
}

/** buildStuckAlert(stuck, days) — teks reminder order macet. */
export function buildStuckAlert(stuck, days) {
  return ['PERINGATAN ORDER MACET (order WA belum rekonsiliasi kas)']
    .concat(stuck.map((o) => `- order #${o.id}: ${fmtRupiah(o.total)}, ${o.umurHari} hari${o.catatan ? ` (${o.catatan})` : ''}`))
    .concat(`Ambang: ${days} hari. Mohon rekonsiliasi kas di POS.`)
    .concat('Rekonsiliasi di web: seksi Dashboard → Order macet (dashboard).')
    .join('\n');
}

/** buildAnalyticsAnnouncement(rows) — teks hasil 35B ke grup. */
export function buildAnalyticsAnnouncement(rows) {
  return rows
    .map((r) => `HASIL ANALISIS (35B) #${r.id}\nPertanyaan: "${r.pertanyaan}"\n\n${r.hasil || '(kosong)'}`)
    .join('\n\n---\n\n');
}

/** Dedup: snapshot JSON list item (nama/ID) — kirim hanya bila berubah. */
export function changedSince(snapshotJson, items, key) {
  const cur = JSON.stringify(items.map((i) => i[key]));
  const last = snapshotJson ? String(snapshotJson) : '';
  return { changed: cur !== last, snapshot: cur };
}

// ------------------------------------------------------------------
// EXECUTORS — ambil data + kirim (catch semua: tidak crash bot)
// ------------------------------------------------------------------

function groupJid() {
  return effectiveGroupJid();
}

async function sendToGroup(sock, text) {
  const jid = groupJid();
  if (!jid) {
    log('INTERNAL_GROUP_JID belum diset — reminder tidak dikirim (no-op).');
    return;
  }
  await rateLimiter.send(() => sock.sendMessage(jid, { text }));
  await logChat(jid, 'out', text, 'cron');
  log(`kirim reminder ke grup: ${text.slice(0, 60)}`);
}

async function runDailyDigest(sock) {
  try {
    const threshold = envInt('LOW_STOCK_THRESHOLD', 10);
    const stuckDays = envInt('ORDER_MACET_HARI', 3);
    const [fin, low, stuck] = await Promise.all([
      getFinancialSummary(30),
      getLowStock(threshold),
      getStuckOrders(stuckDays),
    ]);
    await sendToGroup(sock, buildDigest(fin, low, stuck));
  } catch (e) {
    log(`digest gagal (bot tetap jalan): ${e.message}`);
  }
}

async function runStockCheck(sock) {
  try {
    const threshold = envInt('LOW_STOCK_THRESHOLD', 10);
    const low = await getLowStock(threshold);
    const key = stockSnapshot;
    const { changed, snapshot } = changedSince(key.last, low, 'nama');
    key.last = snapshot; // update walau kosong → item pulih, boleh alert lagi nanti
    if (low.length === 0 || !changed) return;
    await sendToGroup(sock, buildStockAlert(low, threshold));
  } catch (e) {
    log(`cek stok gagal (bot tetap jalan): ${e.message}`);
  }
}

async function runStuckCheck(sock) {
  try {
    const days = envInt('ORDER_MACET_HARI', 3);
    const stuck = await getStuckOrders(days);
    const key = stuckSnapshot;
    const { changed, snapshot } = changedSince(key.last, stuck, 'id');
    key.last = snapshot;
    if (stuck.length === 0 || !changed) return;
    await sendToGroup(sock, buildStuckAlert(stuck, days));
  } catch (e) {
    log(`cek order macet gagal (bot tetap jalan): ${e.message}`);
  }
}

async function runAnalyticsAnnouncement(sock) {
  try {
    const rows = await peekCompletedAnalytics(5);
    if (rows.length === 0) return;
    await sendToGroup(sock, buildAnalyticsAnnouncement(rows));
    // tandai HANYA setelah kirim sukses — koneksi turun → baris tetap di antrean
    await markAnalyticsAnnounced(rows.map((r) => r.id));
  } catch (e) {
    log(`umumkan hasil 35B gagal (bot tetap jalan): ${e.message}`);
  }
}

/** Reminder on-demand: kirim pengingat yang JATUH TENGAH (fireAt <= now).
 *  Tiap menit. Tandai sent HANYA setelah kirim sukses — crash/koneksi turun →
 *  reminder tetap pending, dikirim lagi run berikutnya (crash-safe). */
async function runReminderFiring(sock) {
  try {
    const due = await getDueReminders(new Date());
    if (due.length === 0) return;
    await sendToGroup(sock, buildReminderAlert(due));
    await markRemindersSent(due.map((r) => r.id));
    log(`reminder terkirim: ${due.map((r) => `#${r.id}`).join(', ')}`);
  } catch (e) {
    log(`kirim reminder gagal (bot tetap jalan, retry run berikut): ${e.message}`);
  }
}

/** FASE 6 — OUTBOX outreach: ambil baris 'approved' (sudah lewat approval
 *  manusia + rate-limit), kirim DM ke customer via socket bot. Rate-limit
 *  harian sudah ditegakkan saat approve (DB), di sini hanya kirim antrian
 *  yang sah. Tandai sent HANYA setelah kirim sukses (crash-safe, retry).
 *  Jadwal diatur oleh startOutreachOutbox (acak 1–5 menit + watcher
 *  kirim-seketika bila antrian cuma 1). */
async function runOutreachOutbox(sock) {
  try {
    const rows = await pollApprovedOutreach(5);
    if (rows.length === 0) return;
    for (const r of rows) {
      const text = r.pesan;
      await rateLimiter.send(() => sock.sendMessage(r.jid, { text }));
      await logChat(r.jid, 'out', text, 'outreach');
      log(`outreach #${r.id} terkirim ke ${r.jid} (${r.label})`);
      await markOutreachSent([r.id]); // per baris: 1 gagal tidak memblokir yang lain
    }
  } catch (e) {
    log(`outbox outreach gagal (bot tetap jalan, retry run berikut): ${e.message}`);
  }
}

/** OUTBOX struk pembelian: kirim antrean 'pending' — diantre OTOMATIS saat order
 *  disimpan. jid ada → struk lengkap ke WA pelanggan, lalu notif ringkas ke grup
 *  internal (best-effort). jid null (order tanpa no WA pelanggan) → notif grup
 *  saja, ikut retry outbox. Gagal → catat percobaan, retry maks 3x. */
async function runReceiptOutbox(sock) {
  try {
    const rows = await pollPendingReceiptOutbox(5);
    if (rows.length === 0) return;
    for (const r of rows) {
      try {
        if (r.jid) {
          let sent=false;
          await rateLimiter.send(async () => {
            if(!await receiptStillDue(r))return;
            await sock.sendMessage(r.jid, { text: r.pesan });
            sent=true;
          });
          if(!sent)continue;
          await logChat(r.jid, 'out', r.pesan, 'receipt');
          await markReceiptOutboxSent(r.id);
          log(`struk order #${r.orderId ?? '-'} terkirim ke ${r.jid}`);
          // Best-effort: notif grup gagal tidak membatalkan baris pelanggan yang sudah sent.
          try { await notifyGroupReceipt(sock, r.orderId); }
          catch (e) { log(`notif grup struk #${r.orderId ?? '-'} dilewati: ${e?.message || e}`); }
        } else {
          if(!await receiptStillDue(r))continue;
          // Baris group-only: notif grup = aksi utama, retry ikut outbox (maks 3x).
          await notifyGroupReceipt(sock, r.orderId);
          await markReceiptOutboxSent(r.id);
          log(`notif grup struk order #${r.orderId ?? '-'} terkirim (tanpa no WA pelanggan)`);
        }
      } catch (e) {
        const failed = await markReceiptOutboxFailed(r.id, e);
        log(`struk outbox #${r.id} gagal (${failed?.percobaan ?? '?'}/${3}): ${e?.message || e}`);
      }
    }
  } catch (e) {
    log(`outbox struk gagal (bot tetap jalan, retry run berikut): ${e.message}`);
  }
}

// FASE 6+ — SCHEDULER outbox outreach (permintaan owner): TIDAK lagi cron
// tetap */5 menit. Dua mekanisme:
//  1. TIMER ACAK 1–5 menit: flush antrian 'approved' (mks. 60_000–300_000 ms).
//     Rantai reschedule sendiri tiap flush selesai.
//  2. WATCHER 15 detik: kalau yang menunggu CUMA 1 pesan → kirim SEKETIKA,
//     tidak usah nunggu slot. Pesan lebih dari 1 tetap lewat timer acak.
//  Guard outboxBusy: watcher dan timer tidak boleh flush barengan.
let outboxTimers = [];
let outboxBusy = false;
let receiptOutboxBusy = false;

function stopOutreachOutbox() {
  for (const t of outboxTimers) {
    try { clearTimeout(t); clearInterval(t); } catch {}
  }
  outboxTimers = [];
}

export function startOutreachOutbox(sock) {
  stopOutreachOutbox();
  outboxBusy = false;
  const randAcak = () => 60_000 + Math.floor(Math.random() * 240_001); // 1–5 menit
  const scheduleNext = (ms) => {
    const t = setTimeout(async () => {
      await flushOutreachOutbox(sock);
      scheduleNext(randAcak());
    }, ms);
    outboxTimers.push(t);
  };
  scheduleNext(randAcak());
  const w = setInterval(async () => {
    try {
      const n = await countApprovedOutreach();
      if (n === 1) {
        log('outbox watcher: hanya 1 pesan nunggu → kirim sekarang');
        await flushOutreachOutbox(sock);
      }
    } catch (e) {
      log(`outbox watcher gagal: ${e.message}`);
    }
  }, 15_000);
  outboxTimers.push(w);
  // struk pembelian: cek tiap 5 detik agar kirim WA terasa seketika setelah kasir klik
  const wr = setInterval(() => { flushReceiptOutbox(sock); }, 5_000);
  outboxTimers.push(wr);
  flushReceiptOutbox(sock);
  log(`outreach outbox aktif (acak 1–5 menit + watcher 15 detik) + outbox struk WA (5 detik)`);
}

async function flushOutreachOutbox(sock) {
  if (outboxBusy) return;
  outboxBusy = true;
  try {
    await runOutreachOutbox(sock);
  } finally {
    outboxBusy = false;
  }
}

async function flushReceiptOutbox(sock) {
  if (receiptOutboxBusy) return;
  receiptOutboxBusy = true;
  try {
    await runReceiptOutbox(sock);
  } finally {
    receiptOutboxBusy = false;
  }
}

/** FASE 20 T2 — reminder kadaluwarsa (harini) ke grup internal. */
async function runBatchAlert(sock) {
  try {
    const hari = envInt('BATCH_ALERT_HARI', 30);
    const batches = await getBatchAlertHari(hari);
    if (batches.length === 0) return;
    const items = batches.map((b) => {
      const lama = new Date(b.kadaluwarsa || b.masuk);
      const sisa = Math.ceil((bata - Date.now()) / 86400000);
      return `- ${b.product.nama}: kadaluwarsa ${sisa} hari lagi (${b.kode || 'AWAL'})`;
    });
    await sendToGroup(sock, ['PERINGATAN BATCH KADALUWARSA', ...items, `Ambang: ${hari} hari`, 'Silakan cek/update di POS'].join('\n'));
  } catch (e) {
    log(`cek batch expiry gagal (bot tetap jalan): ${e.message}`);
  }
}

/** FASE 6 — BATCH outreach (opsional terjadwal): cari kandidat + draft.
 *  Default MATI (staff trigger manual via dashboard / cron malam bila diset).
 *  Kandidat deterministik dari DB; draft 35B fallback template. */
async function runOutreachBatchJob() {
  try {
    const res = await runOutreachBatch({ maxDraft: 10 });
    log(`outreach batch: ${res.kandidat} kandidat, ${res.dibuat} draft dibuat (${res.pakaiTemplate} pakai template)`);
  } catch (e) {
    log(`outreach batch gagal (bot tetap jalan): ${e.message}`);
  }
}

/** FASE 7 — CEK VALIDITAS WA PROSPEK (passive, TIDAK mengirim pesan):
 *  `sock.fetchJid(E.164)` → nomor ada di WhatsApp? Tandai wa_valid di DB.
 *  Hanya prospek valid yang boleh masuk antrian kirim. Tiap 30 menit. */
async function runProspectWaCheck(sock) {
  try {
    const rows = await prospectsAwaitingWaCheck(20);
    if (rows.length === 0) return;
    let valid = 0;
    let invalid = 0;
    for (const p of rows) {
      const jid = await sock.fetchJid(p.e164);
      const ok = jid != null;
      await markProspectWaChecked(p.id, ok);
      if (ok) valid++;
      else invalid++;
    }
    log(`cek WA prospek: ${rows.length} dicek (${valid} valid, ${invalid} tidak valid)`);
  } catch (e) {
    log(`cek WA prospek gagal (bot tetap jalan, retry run berikut): ${e.message}`);
  }
}

/** FASE 8 — OUTBOX IG: ambil baris 'approved' (konten + inbox, sudah lewat
 *  approval manusia + rate-limit harian bersama), kirim: DRY-RUN = simulasikan
 *  (mark sent), LIVE = Meta Graph API (content: container+publish; inbox DM:
 *  Platform API; komentar: Graph API). Tandai sent HANYA setelah sukses —
 *  crash-safe: gagal → retry run berikut. Tiap 5 menit. */
async function runIgOutbox() {
  try {
    const rows = await pollApprovedIg(5);
    if (rows.length === 0) return;
    for (const r of rows) {
      const res = await sendIgItem(r);
      if (r.kind === 'content') await markIgContentSent(r.id, res.payload || null);
      else await markIgInboxSent(r.id);
      log(`ig outbox #${r.id} (${r.kind}) terkirim [${res.dryRun ? 'dry-run' : 'live'}]`);
    }
  } catch (e) {
    log(`outbox IG gagal (bot tetap jalan, retry run berikut): ${e.message}`);
  }
}

/** FASE 8 — POLLING INBOX IG: ambil DM/komentar BARU (dedup hash), draft
 *  balasan 35B (guard tanpa angka, fallback template) → 'pending' di antrean.
 *  DRY-RUN: fixture simulasi; LIVE: Instagram Platform API + Graph API.
 *  Tiap 15 menit. */
async function runIgInboxPoll() {
  try {
    const res = await pollNewIgInbox({});
    if (res.baru > 0) log(`ig inbox: ${res.baru} pesan baru didraft (${res.pakaiTemplate} pakai template)`);
  } catch (e) {
    log(`polling inbox IG gagal (bot tetap jalan, retry run berikut): ${e.message}`);
  }
}

/** FASE 8 — BATCH KONTEN IG (opsional terjadwal): draft caption dari produk
 *  DB (35B, fallback template). Default MATI — owner trigger via dashboard. */
async function runIgContentBatchJob() {
  try {
    const res = await runIgContentBatch({ maxDraft: 5 });
    log(`ig konten batch: ${res.dibuat} draft (${res.pakaiTemplate} template) [${res.jenis}]`);
  } catch (e) {
    log(`batch konten IG gagal (bot tetap jalan): ${e.message}`);
  }
}

// state dedup antar run (memory; reset saat bot restart = boleh alert ulang)
const stockSnapshot = { last: null };
const stuckSnapshot = { last: null };

// ------------------------------------------------------------------
// SCHEDULER
// ------------------------------------------------------------------

const TZ = process.env.TZ || 'Asia/Jakarta';
let tasks = [];

/** Mulai semua job cron. Dipanggil saat koneksi WA open. Idempoten (stop dulu). */
export function startInternalCrons(sock) {
  stopInternalCrons();
  const expr = (name, def) => process.env[name] || def;
  const opts = { timezone: TZ };
  tasks.push(cron.schedule(expr('INTERNAL_DIGEST_CRON', '0 7 * * *'), () => runDailyDigest(sock), opts));
  tasks.push(cron.schedule(expr('INTERNAL_REMINDER_CRON', '*/30 * * * *'), () => {
    runStockCheck(sock);
    runStuckCheck(sock);
  }, opts));
  tasks.push(cron.schedule(expr('ANALYTICS_ANNOUNCE_CRON', '*/15 * * * *'), () => runAnalyticsAnnouncement(sock), opts));
  tasks.push(cron.schedule(expr('BATCH_ALERT_CRON', '0 9 * * *'), () => runBatchAlert(sock), opts));
  tasks.push(cron.schedule(expr('REMINDER_FIRE_CRON', '* * * * *'), () => runReminderFiring(sock), opts));
  startOutreachOutbox(sock); // outbox outreach: acak 1–5 menit + watcher kirim-seketika
  tasks.push(cron.schedule(expr('PROSPECT_WA_CHECK_CRON', '*/30 * * * *'), () => runProspectWaCheck(sock), opts));
  tasks.push(cron.schedule(expr('IG_OUTBOX_CRON', '*/5 * * * *'), () => runIgOutbox(), opts));
  tasks.push(cron.schedule(expr('IG_INBOX_POLL_CRON', '*/15 * * * *'), () => runIgInboxPoll(), opts));
  if (process.env.OUTREACH_BATCH_CRON) {
    tasks.push(cron.schedule(expr('OUTREACH_BATCH_CRON', '0 20 * * *'), runOutreachBatchJob, opts));
  }
  if (process.env.IG_CONTENT_CRON) {
    tasks.push(cron.schedule(expr('IG_CONTENT_CRON', '0 9 * * *'), runIgContentBatchJob, opts));
  }
  log(`cron internal aktif (digest=${expr('INTERNAL_DIGEST_CRON', '0 7 * * *')}, reminder=${expr('INTERNAL_REMINDER_CRON', '*/30 * * * *')}, analytics=${expr('ANALYTICS_ANNOUNCE_CRON', '*/15 * * * *')}, reminder-on-demand=${expr('REMINDER_FIRE_CRON', '* * * * *')}, outreach-outbox=acak 1–5menit+watcher-15detik, cek-wa-prospek=${expr('PROSPECT_WA_CHECK_CRON', '*/30 * * * *')}, ig-outbox=${expr('IG_OUTBOX_CRON', '*/5 * * * *')}, ig-inbox=${expr('IG_INBOX_POLL_CRON', '*/15 * * * *')}${process.env.OUTREACH_BATCH_CRON ? `, outreach-batch=${process.env.OUTREACH_BATCH_CRON}` : ''}${process.env.IG_CONTENT_CRON ? `, ig-konten=${process.env.IG_CONTENT_CRON}` : ''})`);
}

/** Hentikan semua job cron (saat koneksi tutup / sebelum stop). */
export function stopInternalCrons() {
  stopOutreachOutbox();
  for (const t of tasks) {
    try { t.stop(); } catch {}
  }
  tasks = [];
}

/** Eksekusi sekali (untuk test/script — tanpa scheduler). */
export const runOnce = { dailyDigest: runDailyDigest, stockCheck: runStockCheck, stuckCheck: runStuckCheck, analyticsAnnouncement: runAnalyticsAnnouncement, reminderFiring: runReminderFiring, outreachOutbox: runOutreachOutbox, outreachBatch: runOutreachBatchJob, prospectWaCheck: runProspectWaCheck, igOutbox: runIgOutbox, igInboxPoll: runIgInboxPoll, igContentBatch: runIgContentBatchJob, receiptOutbox: runReceiptOutbox };
