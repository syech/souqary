// FASE 4 — Tools INTERNAL-ONLY (grup staff). Dipisahkan total dari lib/tools.mjs
// (customer) sesuai spec: dua context berbeda, data modal/margin tidak pernah
// menyentuh jalur customer.
// Prinsip proyek: SEMUA angka faktual dari DB — LLM internal hanya menyusun kalimat.
// Fungsi "pure" (data masuk → hasil keluar) di-unit-test tanpa DB; wrapper async tipis.
import prisma from './db.mjs';

// ------------------------------------------------------------------
// PURE — bisa di-unit-test deterministik
// ------------------------------------------------------------------

export function fmtRupiah(n) {
  return 'Rp' + Number(n || 0).toLocaleString('id-ID');
}

/**
 * summarizeFinance(orders, expenses) — agregat periodik:
 * omzet = total order completed; pengeluaran = sum ledger expense; net = selisih.
 * (Deterministik — angka dari data, bukan dari model.)
 */
export function summarizeFinance(orders, expenses) {
  const omzet = orders.filter((o) => o.status === 'completed').reduce((s, o) => s + o.total, 0);
  const pengeluaran = (expenses || []).reduce((s, e) => s + e.jumlah, 0);
  return {
    jumlahOrder: orders.length,
    jumlahOrderSelesai: orders.filter((o) => o.status === 'completed').length,
    omzet,
    pengeluaran,
    net: omzet - pengeluaran,
  };
}

/**
 * findStuckOrders(orders, paidOrderIds, days) — definisi DETERMINISTIK "order macet":
 * order channel WA, status completed, lebih tua dari N hari, DAN belum punya
 * entri kas income di ledger (buku belum rekonsiliasi). Order kasir di luar scope
 * (rekonsiliasi kasir lokal).
 */
export function findStuckOrders(orders, paidOrderIds, days, now = new Date()) {
  const cutoff = new Date(now.getTime() - days * 86400000);
  const paid = new Set(paidOrderIds || []);
  return (orders || [])
    .filter(
      (o) =>
        o.channel === 'wa' &&
        o.status === 'completed' &&
        new Date(o.tanggal) < cutoff &&
        !paid.has(o.id),
    )
    .map((o) => ({
      id: o.id,
      total: o.total,
      tanggal: o.tanggal,
      umurHari: Math.max(0, Math.floor((now - new Date(o.tanggal)) / 86400000)),
      catatan: o.catatan || null,
    }))
    .sort((a, b) => b.id - a.id);
}

/** findLowStock(products, threshold) — stok <= ambang, urut yang paling kecil. */
export function findLowStock(products, threshold) {
  return (products || [])
    .filter((p) => p.stok <= threshold)
    .map((p) => ({ nama: p.nama, stok: p.stok, satuan: p.satuan }))
    .sort((a, b) => a.stok - b.stok);
}

/**
 * computeOrderDetail(order, items, ledgerRows) — detail order + harga modal + margin.
 * Margin per baris = (harga - modal) * qty; kalau ada modal null → marginTotal null
 * (jujur: data modal belum lengkap), TIDAK dikarang.
 */
export function computeOrderDetail(order, items, ledgerRows) {
  const kasDiterima = (ledgerRows || [])
    .filter((l) => l.tipe === 'income')
    .reduce((s, l) => s + l.jumlah, 0);
  const detailItems = (items || []).map((it) => {
    const modal = it.product?.hargaModal ?? null;
    return {
      product: it.product?.nama ?? null,
      qty: it.qty,
      satuan: it.product?.satuan ?? null,
      harga: it.hargaSatuan,
      modal,
      marginBaris: modal != null ? (it.hargaSatuan - modal) * it.qty : null,
    };
  });
  const semuaModalTersedia = detailItems.length > 0 && detailItems.every((i) => i.modal != null);
  return {
    id: order.id,
    tanggal: order.tanggal,
    status: order.status,
    channel: order.channel,
    total: order.total,
    umurHari: Math.max(0, Math.floor((Date.now() - new Date(order.tanggal)) / 86400000)),
    items: detailItems,
    kasDiterima,
    selisih: order.total - kasDiterima,
    marginTotal: semuaModalTersedia ? detailItems.reduce((s, i) => s + i.marginBaris, 0) : null,
    semuaModalTersedia,
    catatan: order.catatan || null,
  };
}

/**
 * clampReminderMenit(n) — durasi reminder dalam menit, dibatasi 1..43200 (30 hari).
 * Non-number/NaN → default 60. (Pure — unit-test tanpa DB.)
 */
export function clampReminderMenit(n, def = 60) {
  const v = Math.floor(Number(n));
  if (!Number.isFinite(v) || v < 1) return def;
  return Math.min(v, 43200);
}

/**
 * dueReminders(rows, now) — reminder yang JATUH TENGAH: status pending dan
 * fireAt <= now. Urut dari fireAt terlama dulu. (Pure — unit-test tanpa DB.)
 */
export function dueReminders(rows, now = new Date()) {
  const t = now.getTime();
  return (rows || [])
    .filter((r) => r.status === 'pending' && new Date(r.fireAt).getTime() <= t)
    .sort((a, b) => new Date(a.fireAt) - new Date(b.fireAt));
}

/** buildReminderAlert(rows) — teks pengingat ke grup (deterministik). */
export function buildReminderAlert(rows) {
  return rows
    .map((r) => `PENGINGAT #${r.id}: ${r.pesan}`)
    .join('\n');
}

/**
 * extractMentions(text, staffJids) — deterministik: angka @<noWa> yang ditulis LLM
 * dicocokkan dengan direktori staff (hanya nomor yang terdaftar di staff.noWa).
 * Hasil: daftar JID utk parameter `mentions` Baileys. Nomor asing tidak di-mention.
 */
export function extractMentions(text, staffJids) {
  const found = [];
  for (const jid of staffJids || []) {
    const num = String(jid).split('@')[0];
    if (num && new RegExp(`@\\+?${num}(?![\\d])`).test(text || '')) found.push(jid);
  }
  return found;
}

// ------------------------------------------------------------------
// DB WRAPPER — tipis, panggil fungsi pure di atas
// ------------------------------------------------------------------

/** get_financial_summary(days): omzet/pengeluaran/net + jumlah order periode N hari. */
export async function getFinancialSummary(days = 30) {
  const n = Number(days);
  if (!Number.isFinite(n) || n < 1) days = 30; else days = Math.min(Math.floor(n), 3650);
  const since = new Date(Date.now() - days * 86400000);
  const [orders, expenses] = await Promise.all([
    prisma.order.findMany({ where: { tanggal: { gte: since } } }),
    prisma.ledgerEntry.findMany({ where: { tipe: 'expense', tanggal: { gte: since } } }),
  ]);
  return { periodeHari: days, ...summarizeFinance(orders, expenses) };
}

/** get_order_status_detail(order_id): detail + harga modal + margin + status kas. */
export async function getOrderStatusDetail(orderId) {
  const id = Number(orderId);
  if (!Number.isFinite(id) || id < 1) return null;
  const order = await prisma.order.findUnique({
    where: { id },
    include: { customer: { select: { nama: true, noWa: true } } },
  });
  if (!order) return null;
  const items = await prisma.orderItem.findMany({
    where: { orderId: id },
    include: { product: { select: { nama: true, satuan: true, hargaModal: true } } },
  });
  const ledger = await prisma.ledgerEntry.findMany({ where: { orderId: id } });
  const detail = computeOrderDetail(order, items, ledger);
  return { ...detail, customer: order.customer };
}

/** get_low_stock(threshold): produk dengan stok <= ambang. */
export async function getLowStock(threshold = 10) {
  const t = Number.isFinite(Number(threshold)) ? Number(threshold) : 10;
  const products = await prisma.product.findMany({ select: { nama: true, stok: true, satuan: true } });
  return findLowStock(products, t);
}

/** get_stuck_orders(days): order WA > N hari tanpa entri kas (definisi di findStuckOrders). */
export async function getStuckOrders(days = 3) {
  const n = Number(days);
  const d = Number.isFinite(n) && n >= 1 ? Math.floor(n) : 3;
  const cutoff = new Date(Date.now() - d * 86400000);
  const [orders, ledger] = await Promise.all([
    prisma.order.findMany({ where: { tanggal: { lt: cutoff } }, select: { id: true, tanggal: true, total: true, status: true, channel: true, catatan: true } }),
    prisma.ledgerEntry.findMany({ where: { tipe: 'income', orderId: { not: null } }, select: { orderId: true } }),
  ]);
  return findStuckOrders(orders, ledger.map((l) => l.orderId), d);
}

/** get_batch_alert_hari(hari): batch yang kadaluwarsa <= N hari dari sekarang (qty > 0). */
export async function getBatchAlertHari(hari = 30) {
  const n = Number.isFinite(Number(hari)) && Number(hari) >= 0 ? Math.floor(Number(hari)) : 30;
  const batas = new Date(Date.now() + n * 86400000);
  const batches = await prisma.productBatch.findMany({
    where: { qty: { gt: 0 }, kadaluwarsa: { lte: batas } },
    orderBy: { kadaluwarsa: 'asc' },
    include: { product: { select: { id: true, nama: true, satuan: true } } },
  });
  return batches;
}

/** get_staff_directory(): staff aktif yang punya noWA — utk mention. */
export async function getStaffDirectory() {
  return prisma.staff.findMany({
    where: { active: true, noWa: { not: null } },
    select: { nama: true, role: true, noWa: true },
    orderBy: { nama: 'asc' },
  });
}

/** request_analytics(question): catat eskalasi 35B (batch-load). 9B hanya mengantar. */
export async function requestAnalytics(question, konteks = null) {
  const row = await prisma.analyticsRequest.create({
    data: { pertanyaan: String(question || '').trim(), konteks: konteks ?? undefined },
  });
  return {
    id: row.id,
    status: 'pending',
    info: 'akan diproses model besar (35B) secara batch; hasilnya dikirim ke grup setelah selesai',
  };
}

/** Ambil hasil 35B yang sudah selesai tapi belum diumumkan (tanpa menandai). */
export async function peekCompletedAnalytics(limit = 5) {
  return prisma.analyticsRequest.findMany({
    where: { status: 'done', diumumkan: false },
    orderBy: { diselesaikanAt: 'asc' },
    take: limit,
    select: { id: true, pertanyaan: true, hasil: true },
  });
}

/** Tandai hasil 35B sudah diumumkan ke grup (dipanggil SETELAH kirim sukses). */
export async function markAnalyticsAnnounced(ids) {
  if (!ids?.length) return 0;
  const r = await prisma.analyticsRequest.updateMany({
    where: { id: { in: ids } },
    data: { diumumkan: true, diumumkanAt: new Date() },
  });
  return r.count;
}

/** Klaim = peek + tandai sekaligus (untuk konteks non-cron/test). */
export async function claimCompletedAnalytics(limit = 5) {
  const rows = await peekCompletedAnalytics(limit);
  if (rows.length > 0) await markAnalyticsAnnounced(rows.map((r) => r.id));
  return rows;
}

// ------------------------------------------------------------------
// REMINDER ON-DEMAND (FASE 4+) — staff minta "N menit lagi ingatkan ..."
// 9B (tool set_reminder) buat baris; scheduler cron tiap menit (cron-internal)
// mengirim yang JATUH TENGAH ke grup. Deterministik dari DB.
// ------------------------------------------------------------------

/** set_reminder(pesan, menit): jadwalkan pengingat sekali-kirim. */
export async function createReminder(pesan, menit = 60, dibuatOleh = null) {
  const durasiMenit = clampReminderMenit(menit);
  const fireAt = new Date(Date.now() + durasiMenit * 60000);
  const row = await prisma.reminder.create({
    data: { pesan: String(pesan || '').trim(), fireAt, dibuatOleh },
  });
  return {
    id: row.id,
    pesan: row.pesan,
    fireAt: row.fireAt.toISOString(),
    info: `pengingat dijadwalkan ${durasiMenit} menit dari sekarang (${row.fireAt.toLocaleString('id-ID')})`,
  };
}

/** Ambil reminder pending yang JATUH TENGAH (fireAt <= now), terlama dulu. */
export async function getDueReminders(now = new Date()) {
  const rows = await prisma.reminder.findMany({ where: { status: 'pending', fireAt: { lte: now } } });
  return dueReminders(rows, now);
}

/** Tandai reminder sudah dikirim (dipanggil SETELAH kirim sukses ke grup). */
export async function markRemindersSent(ids) {
  if (!ids?.length) return 0;
  const r = await prisma.reminder.updateMany({
    where: { id: { in: ids } },
    data: { status: 'sent', terkirimAt: new Date() },
  });
  return r.count;
}
