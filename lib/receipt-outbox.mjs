// Antrean struk pembelian. Server menulis baris 'pending' OTOMATIS saat order
// disimpan (tombol "Kirim ke WA" kasir = retry fallback); proses bot WA
// (lib/cron-internal.mjs) yang punya socket mengirim lalu menandai 'sent' atau
// 'failed' (retry maks 3x, crash-safe). Setelah kirim ke pelanggan sukses,
// notif ringkas dikirim ke grup internal staff. Order TANPA nomor WA pelanggan
// → baris "group-only" (jid null): bot hanya kirim notif ke grup — penjualan
// wajib diinfo ke grup walau tanpa pelanggan.
import prisma from './db.mjs';
import { buildOutreachJid } from './outreach.mjs';
import { buildReceiptText, buildGroupReceiptText } from './receipt.mjs';
import { rateLimiter, logChat } from './wa-rate.mjs';
import { effectiveGroupJid } from './wa-internal.mjs';

const JENIS = 'receipt';
const MAX_PERCOBAAN = 3;

function dto(row, order, extra = {}) {
  return {
    id: row.id,
    orderId: row.orderId,
    status: row.status,
    noWa: order?.customer?.noWa || null,
    nama: order?.customer?.nama || null,
    dibuat: row.dibuat,
    terkirimAt: row.terkirimAt || null,
    error: row.error || null,
    percobaan: row.percobaan ?? 0,
    ...extra,
  };
}

async function loadReceiptOrder(db, orderId) {
  const order = await db.order.findUnique({
    where: { id: orderId },
    include: {
      items: { include: { product: { select: { nama: true, satuan: true } } } },
      customer: { select: { id: true, nama: true, noWa: true } },
    },
  });
  if (!order) return null;
  const audit = await db.auditLog.findFirst({
    where: { aksi: 'create_order', target: `order#${orderId}` },
    orderBy: { id: 'asc' },
    include: { staff: { select: { username: true } } },
  });
  return { ...order, kasir: audit?.staff?.username || null };
}

/** Masukkan struk order ke antrean WA (idempoten: pending/sent yang ada dipakai ulang).
 *  Tanpa pelanggan/nomor WA valid → baris "group-only" (jid null): bot hanya
 *  kirim notif ke grup internal — penjualan wajib diinfo ke grup. */
export async function enqueueReceiptWa(orderId, staff) {
  const id = Number(orderId);
  if (!Number.isInteger(id) || id <= 0) throw new Error('orderId tidak valid');
  const order = await loadReceiptOrder(prisma, id);
  if (!order) throw new Error(`order #${id} tidak ditemukan`);
  if (order.status !== 'completed') throw new Error('order belum selesai atau sudah dibatalkan');
  const jid = order.customer ? buildOutreachJid(order.customer.noWa) : null;

  const activeWhere = { orderId: id, jenis: JENIS, status: { in: ['pending', 'sent'] } };
  const existing = await prisma.waOutbox.findFirst({ where: activeWhere, orderBy: { id: 'desc' } });
  if (existing) return dto(existing, order, { already: true });

  const pesan = buildReceiptText(order);
  try {
    const row = await prisma.$transaction(async (tx) => {
      const created = await tx.waOutbox.create({
        data: {
          jenis: JENIS,
          orderId: id,
          customerId: order.customer?.id ?? null,
          jid,
          pesan,
          status: 'pending',
        },
      });
      await tx.auditLog.create({
        data: {
          staffId: staff.id,
          aksi: 'send_receipt_wa',
          target: `order#${id}`,
          detail: { outboxId: created.id, noWa: order.customer?.noWa ?? null, nama: order.customer?.nama ?? null },
        },
      });
      return created;
    });
    return dto(row, order, { already: false });
  } catch (e) {
    // balapan dua klik bersamaan → partial unique index menolak duplikat
    if (e?.code === 'P2002') {
      const again = await prisma.waOutbox.findFirst({ where: activeWhere, orderBy: { id: 'desc' } });
      if (again) return dto(again, order, { already: true });
    }
    throw e;
  }
}

/** Status kirim struk terakhir untuk sebuah order (atau status:null bila belum pernah). */
export async function getReceiptWaStatus(orderId) {
  const id = Number(orderId);
  if (!Number.isInteger(id) || id <= 0) throw new Error('orderId tidak valid');
  const order = await prisma.order.findUnique({
    where: { id },
    include: { customer: { select: { id: true, nama: true, noWa: true } } },
  });
  if (!order) throw new Error(`order #${id} tidak ditemukan`);
  const row = await prisma.waOutbox.findFirst({
    where: { orderId: id, jenis: JENIS },
    orderBy: { id: 'desc' },
  });
  if (!row) return { orderId: id, status: null, noWa: order.customer?.noWa || null, nama: order.customer?.nama || null };
  return dto(row, order);
}

/** Dipanggil bot WA: ambil antrean pending tertua. */
export async function pollPendingReceiptOutbox(limit = 5) {
  const n = Math.max(1, Math.floor(Number(limit) || 5));
  return prisma.waOutbox.findMany({
    where: { jenis: JENIS, status: 'pending' },
    orderBy: { dibuat: 'asc' },
    take: n,
  });
}

// Recheck after the rate limiter has released the slot. The order may have
// been returned while WhatsApp was offline or waiting for its turn.
export async function receiptStillDue(row) {
  const order = row.orderId && await prisma.order.findUnique({
    where:{id:row.orderId}, select:{status:true}
  });
  if (order?.status === 'completed') return true;
  await prisma.waOutbox.updateMany({
    where:{id:row.id,status:'pending'},
    data:{status:'failed',error:'Pengiriman dilewati: transaksi batal atau tidak ditemukan'}
  });
  return false;
}

/** Tandai terkirim SETELAH sock.sendMessage sukses (crash-safe). */
export async function markReceiptOutboxSent(id) {
  const r = await prisma.waOutbox.updateMany({
    where: { id, status: 'pending' },
    data: { status: 'sent', terkirimAt: new Date(), error: null },
  });
  return r.count;
}

/** Catat percobaan gagal; status jadi 'failed' setelah MAX_PERCOBAAN. */
export async function markReceiptOutboxFailed(id, err, maxAttempts = MAX_PERCOBAAN) {
  const row = await prisma.waOutbox.findUnique({ where: { id } });
  if (!row || row.status !== 'pending') return null;
  const attempts = (row.percobaan || 0) + 1;
  const failed = attempts >= maxAttempts;
  const updated = await prisma.waOutbox.update({
    where: { id },
    data: {
      percobaan: attempts,
      error: String(err?.message || err || 'gagal kirim').slice(0, 500),
      ...(failed ? { status: 'failed' } : {}),
    },
  });
  return { ...updated, failed };
}

/** Notif ringkas penjualan baru ke grup internal staff (Bawazier Store).
 *  Dipanggil setelah struk pelanggan sukses terkirim; best-effort. */
export async function notifyGroupReceipt(sock, orderId) {
  const jid = effectiveGroupJid();
  if (!jid) return; // grup internal belum dikonfigurasi → skip diam
  const order = await loadReceiptOrder(prisma, orderId);
  if (order?.status !== 'completed') throw new Error('Transaksi tidak aktif');
  const text = buildGroupReceiptText(order);
  await rateLimiter.send(() => sock.sendMessage(jid, { text }));
  await logChat(jid, 'out', text, 'receipt');
}
