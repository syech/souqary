// FASE 2/4 — Util kirim WA bersama (rate-limit global, pesan hold, log audit).
// Dipakai handler DM (wa-handler) DAN handler grup internal (wa-internal) —
// satu antrean keluar, satu celah minimum: habit aman sejak FASE 2.
import prisma from './db.mjs';

/** Rate-limit global pesan keluar: antrean + celah minimum antar pesan. */
class RateLimiter {
  constructor(minGapMs = 2500) {
    this.minGap = minGapMs;
    this.last = 0;
    this.queue = Promise.resolve();
  }
  send(fn) {
    const next = this.queue.then(async () => {
      const wait = this.last + this.minGap - Date.now();
      if (wait > 0) await new Promise((r) => setTimeout(r, wait));
      this.last = Date.now();
      return fn();
    });
    this.queue = next.catch(() => {});
    return next;
  }
}

export const rateLimiter = new RateLimiter(Number(process.env.WA_RATE_LIMIT_MS || 2500));

// Pesan hold otomatis: dikirim kalau jawaban jadi tapi belum bisa terkirim (koneksi goyah).
export const HOLD_MESSAGE = 'Mohon ditunggu sebentar ya, jawaban Anda sedang kami kirimkan.';

export async function logChat(peerJid, arah, teks, aturan = null, toolTrace = null) {
  try {
    await prisma.chatLog.create({ data: { peerJid, arah, teks, aturan, toolTrace } });
  } catch (e) {
    console.log(`[wa] gagal tulis chat_logs: ${e.message}`);
  }
}
