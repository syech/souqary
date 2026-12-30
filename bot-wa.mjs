#!/usr/bin/env node
// FASE 2 — Bot WA (Baileys): rule-based reply, session persisten, rate-limit, chat_logs.
// Pakai: node bot-wa.mjs
//   - First run: scan QR dari WA (Device → Linked Devices)
//   - Restart: session dipertahankan (.baileys-session/) — TIDAK scan ulang
import 'dotenv/config';
import makeWASocket, {
  useMultiFileAuthState,
  fetchLatestBaileysVersion,
  DisconnectReason,
} from '@whiskeysockets/baileys';
import pino from 'pino';
import terminal from 'qrcode-terminal';import fs from 'node:fs';
import { spawnSync } from 'node:child_process';
import {installStorage,pause} from './lib/operations.mjs'
import { handleInbound, flushPendingReplies } from './lib/wa-handler.mjs';
import {
  internalGroupJid,
  internalGroupName,
  effectiveGroupJid,
  setResolvedInternalJid,
  isGroupJid,
  shouldHandleGroup,
  handleGroupInbound,
  flushGroupPendingReplies,
} from './lib/wa-internal.mjs';
import { startInternalCrons, stopInternalCrons } from './lib/cron-internal.mjs';

const sessionDir = '.baileys-session';
const statusFile = '.wa-status.json';
// Diagnostic mode opens the regular connection without reading messages,
// flushing queues, sending group notifications or scheduling jobs.
const standby = process.argv.includes('--standby');
const lockFile = '.wa-bot.lock';
let lastSock = null;
let cachedVersion = null;
let heartbeat;
let flushTimer = null; // interval flush pending_replies (aktif saat koneksi open)

// --- guard single-instance: 2 proses dengan 1 sesi WA = loop conflict/replaced ---
function pidAlive(pid) {
  try {
    const r = spawnSync('tasklist', ['/FI', `PID eq ${pid}`], { encoding: 'utf8' });
    // tasklist /FI PID eq N hanya memuat baris N kalau prosesnya ada
    return r.status === 0 && r.stdout.includes(String(pid));
  } catch {
    return true; // ragu → anggap hidup, jangan ambil alih
  }
}
if (fs.existsSync(lockFile)) {
  const oldPid = Number(fs.readFileSync(lockFile, 'utf8').trim());
  if (oldPid > 0 && pidAlive(oldPid)) {
    console.error(`[wa] bot WA lain sudah jalan (PID ${oldPid}) — proses ini keluar. Jangan jalankan 2 bot dengan 1 sesi (conflict).`);
    process.exit(0);
  }
  // lock basi (proses sudah mati) → timpa
}
fs.writeFileSync(lockFile, String(process.pid));
process.on('exit', () => {
  try { if (Number(fs.readFileSync(lockFile, 'utf8').trim()) === process.pid) fs.rmSync(lockFile, { force: true }); } catch {}
});

// --- guard runtime: error tak-terjaga dari Baileys/usync TIDAK boleh mematikan proses ---
process.on('uncaughtException', (e) => console.error('[wa] uncaught exception (bot tetap jalan):', e?.message || e));
process.on('unhandledRejection', (e) => console.error('[wa] unhandled rejection (bot tetap jalan):', e?.message || e));

function writeStatus(obj) {
  fs.writeFileSync(statusFile, JSON.stringify({ ...obj, pid:process.pid, mode:standby?'standby':'normal', waktu: new Date().toISOString() }, null, 2));
}

function isConnected(sock) {
  return sock.ws?.readyState === 1;
}

// --- FASE 4: cache subject (nama) grup — JID grup sulit ditebak dari kode undangan ---
const groupSubjectCache = new Map();
async function groupSubject(sock, jid) {
  if (groupSubjectCache.has(jid)) return groupSubjectCache.get(jid);
  try {
    const m = await sock.groupMetadata(jid);
    const s = m?.subject || null;
    if (s) groupSubjectCache.set(jid, s);
    return s;
  } catch (e) {
    console.log(`[wa] metadata grup ${jid} gagal: ${e.message}`);
    return null;
  }
}

async function main() {
  if (!fs.existsSync(sessionDir)) fs.mkdirSync(sessionDir, { recursive: true });
  // bersihkan socket lama + timer flush lama sebelum bikin yang baru (reconnect)
  if (flushTimer) { clearInterval(flushTimer); flushTimer = null; }
  if (lastSock) { try { lastSock.end(); } catch {} lastSock = null; }

  const { state, saveCreds } = await useMultiFileAuthState(sessionDir);
  if (!cachedVersion) {
    try {
      cachedVersion = (await fetchLatestBaileysVersion()).version;
    } catch {
      cachedVersion = undefined; // Baileys fetch sendiri di socket (butuh internet saat connect)
    }
  }

  const sock = makeWASocket({
    version: cachedVersion,
    auth: state,
    logger: pino({ level: 'error' }),
    syncFullGroups: false,
    generateHighQualityLinkPreview: false,
  });
  lastSock = sock;
  if(!standby)await installStorage()
  const sent=new Set()
  const send=sock.sendMessage.bind(sock)
  sock.sendMessage=async(...args)=>{
    const result=await send(...args)
    if(result?.key?.id)sent.add(result.key.id)
    if(sent.size>1500)sent.delete(sent.values().next().value)
    return result
  }

  sock.ev.on('creds.update', saveCreds);

  sock.ev.on('connection.update', async (up) => {
    const { connection, lastDisconnect, qr } = up;
    if (standby && qr) {
      writeStatus({connected:false,needsPairing:true});
      console.log('[wa] Perangkat perlu ditautkan kembali.');
      process.exit(2);
    }
    if (qr) {
      if(process.send)process.send({qr});else terminal.generate(qr, { small: true });
      console.log('\n[wa] SCAN QR: buka WA → Linked Devices → Link a Device → arahkan ke QR di atas.');
      console.log('[wa] Sesi tersimpan di .baileys-session — restart TIDAK perlu scan ulang.\n');
    }
    if (connection === 'open') {
      process.send?.({connected:true})
      if(standby){
        writeStatus({connected:true});
        clearInterval(heartbeat);heartbeat=setInterval(()=>writeStatus({connected:true}),30000);
        console.log('[wa] Terhubung dalam mode siaga. Semua pengiriman dan cron nonaktif.');
        return;
      }
      console.log('[wa] KONEKSI BUKA. Bot aktif (Tier 1 rule + Tier 2/3 LLM).');
      writeStatus({ connected: true });
      // FASE 4: deteksi JID grup internal ASLI (kode undangan link ≠ JID grup).
      // 1) resolve kode undangan → JID grup; 2) daftar semua grup bot + cocokkan nama.
      const invJid = internalGroupJid();
      if (invJid) {
        const codePart = invJid.replace(/@g\.us$/, '');
        if (!/^[\d-]+$/.test(codePart)) {
          // kode undangan (non-numerik) → minta JID grup aslinya ke server WA
          try {
            const meta = await sock.groupGetInviteInfo(codePart);
            console.log(`[wa] invite "${codePart}" → JID grup asli: ${meta.id} ("${meta.subject}")`);
            setResolvedInternalJid(meta.id);
            if (meta.subject) groupSubjectCache.set(meta.id, meta.subject);
          } catch (e) {
            console.log(`[wa] groupGetInviteInfo gagal (akan coba daftar grup): ${e.message}`);
          }
        }
      }
      try {
        const all = await sock.groupFetchAllParticipating();
        for (const [jid, meta] of Object.entries(all || {})) {
          console.log(`[wa] grup bot: ${jid} — "${meta?.subject}"`);
          if (meta?.subject) groupSubjectCache.set(jid, meta.subject);
        }
        const wantName = internalGroupName();
        const hit = Object.entries(all || {}).find(
          ([, m]) => m?.subject && wantName && m.subject.toLowerCase() === wantName.toLowerCase(),
        );
        if (hit) {
          const [, meta] = hit;
          if (hit[0] !== effectiveGroupJid()) {
            console.log(`[wa] grup "${meta.subject}" JID asli: ${hit[0]} — dipakai untuk cron + gating`);
            setResolvedInternalJid(hit[0]);
          }
        }
      } catch (e) {
        console.log(`[wa] groupFetchAllParticipating gagal (tidak fatal): ${e.message}`);
      }
      // Test one-shot: kirim pesan ke grup internal (hapus INTERNAL_GROUP_TEST_MSG dari .env setelah terverifikasi)
      if (process.env.INTERNAL_GROUP_TEST_MSG) {
        const jid = effectiveGroupJid();
        if (jid) {
          sock.sendMessage(jid, { text: process.env.INTERNAL_GROUP_TEST_MSG })
            .then(() => console.log(`[wa] TEST MSG terkirim ke ${jid}`))
            .catch((e) => console.log(`[wa] TEST MSG gagal ke ${jid}: ${e.message}`));
        } else {
          console.log('[wa] INTERNAL_GROUP_TEST_MSG diset tapi JID grup belum teresolusi — skip');
        }
      }
      // kirim ulang balasan yang tertahan (mis. setelah crash/koneksi turun)
      if (flushTimer) clearInterval(flushTimer);
      let flushing = false;
      const flushBoth = async () => {
        // guard in-flight: tick yang tumpang tindih akan kirim ulang baris yang
        // masih 'pending' → balasan sama terkirim berulang (spam grup).
        if (flushing) return;
        flushing = true;
        try {
          await Promise.all([
            flushPendingReplies(sock).catch((e) => console.error('[wa] flush DM gagal:', e.message)),
            flushGroupPendingReplies(sock).catch((e) => console.error('[wa] flush grup gagal:', e.message)),
          ]);
        } finally {
          flushing = false;
        }
      };
      flushBoth();
      flushTimer = setInterval(() => flushBoth(), 15_000);
      // FASE 4: reminder terjadwal (digest/stok/macet/35B) aktif saat koneksi open
      startInternalCrons(sock);
      const ready = () => writeStatus({connected:true, jobsReady:true, cloudOnly:process.env.POS_CLOUD_ONLY==='1'});
      ready();
      clearInterval(heartbeat);
      heartbeat=setInterval(ready,30000);
    }
    if (connection === 'close') {
      clearInterval(heartbeat);
      if (flushTimer) { clearInterval(flushTimer); flushTimer = null; }
      stopInternalCrons();
      const code = lastDisconnect?.error?.output?.statusCode;
      console.log(`[wa] koneksi tutup (status ${code})`);
      writeStatus({ connected: false, statusCode: code });
      if(standby && code===DisconnectReason.loggedOut){
        writeStatus({connected:false,loggedOut:true});
        process.exit(2);
      }
      if (code !== DisconnectReason.loggedOut) {
        // reconnect biasa (stream error, timeout, dsb.)
        console.log('[wa] reconnect dalam 5 detik (proses tetap jalan)...');
        setTimeout(() => main().catch((e) => console.error('[wa] reconnect gagal:', e.message)), 5000);
      } else {
        // 401: sesi WA tidak valid lagi (belum pernah ber-pairing / device di-unlink).
        console.log('[wa] Tautkan ulang perangkat. Sesi lama dipertahankan.')
        writeStatus({connected:false,loggedOut:true})
        process.exit(2)
      }
    }
  });

  if(standby)return;
  sock.ev.on('messages.upsert', async ({ messages,type }) => {
    for (const msg of messages) {
      if (!msg) continue;
      if (msg.key.remoteJid === 'status@broadcast') continue;
      const from = msg.key.remoteJid;
      if (!from) continue;
      if (!/@(s\.whatsapp\.net|lid|g\.us)$/.test(from))continue
      if (msg.key.fromMe){
        if(type==='notify'&&/@(s.whatsapp.net|lid)$/.test(from)&&msg.key.id&&msg.message&&Date.now()/1000-Number(msg.messageTimestamp)<90){
          setTimeout(()=>{if(!sent.has(msg.key.id))pause(from,30).catch(e=>console.error(e.message))},1200)
        }
        continue
      } // balas dari perangkat sendiri — skip
      const media = msg.message?.imageMessage || msg.message?.documentMessage;
      const text = msg.message?.conversation || msg.message?.extendedTextMessage?.text ||
        (media && !isGroupJid(from) ? '[Lampiran] ' + (media.caption || '') : '');
      if (!text.trim()) continue;

      // FASE 4: grup — jawab HANYA grup internal + bot DI-MENTION; lainnya SILENT (diabaikan total)
      if (isGroupJid(from)) {
        const subject = await groupSubject(sock, from);
        const mentioned = [
          ...(Array.isArray(msg.mentionedJid) ? msg.mentionedJid : []),
          ...(Array.isArray(msg.message?.extendedTextMessage?.contextInfo?.mentionedJid)
            ? msg.message.extendedTextMessage.contextInfo.mentionedJid
            : []),
        ];
        console.log(`[wa] pesan grup "${subject || '?'}" (${from}) dari ${msg.key.participant || '-'} mention=[${mentioned.join(',')}] teks="${text.slice(0, 80)}"`);
        if (shouldHandleGroup(from, msg, sock.user?.id, effectiveGroupJid(), subject, internalGroupName(), sock.user?.lid)) {
          const sendFn = async (t, mentions = []) => {
            await sock.sendMessage(from, { text: t, mentions });
          };
          // error tidak mematikan proses (guard runtime di atas) — ditahan di pending_replies
          handleGroupInbound(sock, from, text, sendFn, [sock.user?.id, sock.user?.lid]).catch((e) =>
            console.error(`[wa] handleGroupInbound error: ${e.message}`),
          );
        }
        continue; // pesan grup lain / grup internal tanpa mention → silent
      }

      const sendFn = async (t) => {
        await sock.sendMessage(from, { text: t });
      };
      // error handler tidak boleh mematikan proses (guard runtime di atas) — tahan di pending_replies
      handleInbound(sock, from, text, sendFn,msg.key.id,3500).catch((e) => console.error(`[wa] handleInbound error: ${e.message}`));
    }
  });
}

main().catch((e) => {
  console.error(e);
  writeStatus({ connected: false, error: e.message });
  process.exit(1);
});
