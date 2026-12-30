// FASE 2/3 — Handler pesan WA: log in/out ke chat_logs, rule engine, LLM+tools,
// rate-limit keluar, fallback eksplisit, dan HOLD: pesan yang belum bisa terkirim
// ditahan di DB (pending_replies) lalu dikirim ulang saat koneksi pulih.
// Prinsip: angka selalu dari DB via rules.mjs / tools.mjs — bot tidak pernah mengarang.
import {combine} from './wa-assistant.mjs'
import {respond,remember} from './conversation.mjs'
import {classify,identify,avoidRepeat} from './wa-service.mjs'
import {session} from './operations.mjs'
import prisma from './db.mjs';
import { normalize, loadCatalog, evaluate, FALLBACK } from './rules.mjs';
import { answerWithLLM } from './llm.mjs';
import { rateLimiter, HOLD_MESSAGE, logChat } from './wa-rate.mjs';

// Re-export — import lama (bot-wa, test) tetap jalan.
export { rateLimiter, HOLD_MESSAGE, logChat };

const log = (m) => console.log(`[wa] ${m}`);

/**
 * Buat jawaban untuk satu pertanyaan: Tier 1 (rule) → Tier 2/3 (LLM+tools) → fallback eksplisit.
 * Dipakai handleInbound DAN flushPendingReplies (satu jalur, satu perilaku).
 */
export async function generateReply(text,state,config={}) {
  let out = null, aturan = null, toolTrace = null, provider;
  try {
    const catalog = await loadCatalog();
    let turn=state && respond(text,state,catalog,config)
    if(!turn&&state&&config.ai==='aktif'&&!identify(text)&&!/[0-9]|batal|admin|konfirmasi|tambah|alamat|penerima|harga|stok/i.test(text)){
      const hint=await classify(text,state).catch(()=>'')
      if(hint){
        turn=respond(text,state,catalog,config,hint)
        if(turn?.aturan==='sesi')turn.aturan='ai-intent'
      }
    }
    if(turn)return turn
    const r = evaluate(text, catalog);
    if (r) {
      out = r.teks;
      aturan = r.aturan;
    }
  } catch (e) {
    if(state)return {teks:'Katalog belum bisa diperiksa. Saya tandai untuk ditinjau kasir.',aturan:null}
    log(`error rule engine: ${e.message}`);
  }

  if (!out) {
    // FASE 3 — Tier 2: rule tidak match → LLM + tool-calling (angka tetap dari DB).
    try {
      if(config.ai==='nonaktif'||/alamat|penerima|tujuan|untuk |jalan |jl\.|@|https?:/i.test(text))return {teks:'Saya tandai pertanyaan ini untuk admin.',aturan:'kasir'}
      const history=[...(state?.recent||[]),...(state?.history||[])].slice(-20).filter(m=>!/alamat|penerima|tujuan|untuk |atas nama|jalan |jl\.|@|https?:|nomor rekening|transfer |qris|ucapan/i.test(m.content)).map(m=>({...m,content:m.content.replace(/\+?\d[\d -]{7,}\d/g,'[kontak]')}))
      const r = await answerWithLLM(text.replace(/\+?\d[\d -]{7,}\d/g,'[kontak]'),{history});
      if(/\b(?:rekening|qris|sudah dibayar|sudah lunas|berhasil dibatalkan|pesanan berhasil|telah dikirim|transfer ke|pembayaran diterima|sudah dikonfirmasi)\b/i.test(r.text)||(!r.toolTrace?.length&&/(?:rp\s*\d|\d{5})/i.test(r.text)))return {teks:'Informasi ini perlu diverifikasi oleh kasir terlebih dahulu.',aturan:'kasir'}
      out = r.text;
      aturan = 'llm';
      provider=r.provider
      toolTrace = r.toolTrace;
    } catch (e) {
      log(`error LLM: ${e.message} — pakai fallback eksplisit`);
    }
  }

  if (!out) {
    // fallback eksplisit: LLM gagal/teknis, atau jawaban kosong → teruskan ke kasir
    out = FALLBACK;
    aturan = null;
  }
  return { teks: out, aturan, toolTrace, ...(provider?{provider}:{}) };
}

/** Kirim + tandai delivered; kalau gagal (koneksi) → tetap pending + coba pesan hold. */
async function deliver(peerJid, row, sendFn) {
  // Klaim atomik: handler & flush bisa berebut baris yang sama → hanya satu yang kirim
  // (penyebab balasan dobel previously: flush regenerasi baris yang masih diproses).
  const claim = await prisma.pendingReply.updateMany({
    where: { id: row.id, status: 'pending' },
    data: { status: 'sending' },
  });
  if (!claim.count) return; // jalur lain sudah klaim → jangan kirim dobel
  let sent=false
  try {
    await rateLimiter.send(async () => {
      const current=await prisma.pendingReply.findUnique({where:{id:row.id}})
      if(current?.status!=='sending'||(await session(peerJid)).paused){
        await prisma.pendingReply.update({where:{id:row.id},data:{status:'manual'}})
        return
      }
      await sendFn(row.balas);sent=true
    });
    if(!sent)return
    await prisma.pendingReply.update({ where: { id: row.id }, data: { status: 'delivered', dikirim: new Date() } });
  } catch (e) {
    if(sent){log('Konfirmasi penyimpanan gagal, periksa manual #'+row.id);return}
    await prisma.pendingReply.update({ where: { id: row.id }, data: { status: 'pending' } }).catch(() => {});
    throw e;
  }
  if(row.aturan==='kasir'){
    await prisma.$executeRaw`update wa_sessions set paused_until=now()+interval '30 minutes',state=state-'pauseRequested' where peer=${peerJid} and state->>'pauseRequested'='true'`
  }
  await logChat(peerJid, 'out', row.balas, row.aturan, row.aturan === 'llm' ? row.toolTrace : null);
  log(`out ${peerJid} [${row.aturan || 'fallback'}]: ${row.balas.slice(0, 60)}`);
}

/**
 * Proses pesan masuk dari customer (grup DM 1-1).
 * @param sock Baileys socket
 * @param from JID pengirim
 * @param text teks pesan
 * @param sendFn (teks) => Promise — kirim balasan ke `from`
 */
const queues=new Map()
export function serial(peer,fn){
 const task=(queues.get(peer)||Promise.resolve()).catch(()=>{}).then(fn)
 queues.set(peer,task)
 return task.finally(()=>{if(queues.get(peer)===task)queues.delete(peer)})
}
async function prepare(pending){
 const peer=pending.peerJid
 const {state,paused,version}=await session(peer)
 if(paused){
  await prisma.$executeRaw`update wa_sessions set updated=now() where peer=${peer}`
  await prisma.pendingReply.updateMany({where:{id:pending.id,status:'pending'},data:{status:'manual'}})
  return null
 }
 const config=JSON.parse((await prisma.setting.findUnique({where:{key:'WA_SERVICE'}}))?.value||'{}')
 if(config.bot==='nonaktif'){
  await prisma.pendingReply.updateMany({where:{id:pending.id,status:'pending'},data:{status:'manual'}})
  return null
 }
 const lesson=normalize(pending.teksMasuk).length<=120&&await prisma.setting.findUnique({where:{key:'WA_LESSON:'+normalize(pending.teksMasuk)}})
 if(lesson)config.lessons={[normalize(pending.teksMasuk)]:lesson.value}
 const started=Date.now()
 const r=avoidRepeat(state,await generateReply(pending.teksMasuk,state,{ai:'aktif',...config}))
 const trace={ms:Date.now()-started,provider:r.provider||null,steps:r.toolTrace||[],version:'wa3'}
 if(!r.aturan||r.aturan==='kasir')state.review=true
 remember(state,pending.teksMasuk,r)
 return prisma.$transaction(async tx=>{
  const [latest]=await tx.$queryRaw`select xmin::text as v from wa_sessions where peer=${peer} for update`
  if(latest?.v!==version){
    await tx.pendingReply.updateMany({where:{id:pending.id,status:'pending'},data:{status:'manual'}})
    await tx.$executeRaw`update wa_sessions set state=state||'{"review":true}'::jsonb where peer=${peer}`
    return null
  }
  const changed=await tx.pendingReply.updateMany({where:{id:pending.id,status:'pending',balas:null},
   data:{balas:r.teks,aturan:r.aturan,toolTrace:trace}})
  if(!changed.count)return null
  await tx.$executeRaw`insert into wa_sessions(peer,state) values(${peer},${JSON.stringify(state)}::jsonb)
    on conflict(peer) do update set state=excluded.state,updated=now()`
  return r
 })
}
const timers=new Map()
export function handleInbound(sock,from,text,sendFn,messageId,delay=0){
 return serial(from,async()=>{
  let pending=await prisma.$transaction(async tx=>{
   if(messageId&&!await tx.$executeRaw`insert into wa_seen(peer,message_id) values(${from},${messageId}) on conflict do nothing`)return null
   const row=await tx.pendingReply.create({data:{peerJid:from,teksMasuk:text,status:delay?'buffer':'pending'}})
   if(messageId)await tx.$executeRaw`update wa_seen set pending_id=${row.id} where peer=${from} and message_id=${messageId}`
   return row
  })
  if(!pending)return
  await logChat(from, 'in', text);
  log('Pesan masuk #'+pending.id);

  if(delay){
   clearTimeout(timers.get(from))
   const timer=setTimeout(()=>serial(from,async()=>{
    timers.delete(from)
    const row=await drain(from)
    if(row)await answerRow(row,sendFn)
   }).catch(e=>log('Gagal memproses rangkaian: '+e.message)),delay)
   timers.set(from,timer)
   return
  }
  return answerRow(pending,sendFn)
 })
}
async function drain(from){
 return prisma.$transaction(async tx=>{
  const rows=await tx.pendingReply.findMany({where:{peerJid:from,status:'buffer'},orderBy:{id:'asc'}})
  if(!rows.length)return
  const ids=rows.map(x=>x.id)
  const claim=await tx.pendingReply.updateMany({where:{id:{in:ids},status:'buffer'},data:{status:'merged'}})
  if(claim.count!==ids.length)throw Error('Rangkaian sudah berubah')
  return tx.pendingReply.update({where:{id:ids.at(-1)},data:{teksMasuk:combine(rows.map(x=>x.teksMasuk)),status:'pending'}})
 })
}
async function answerRow(pending,sendFn){
  const from=pending.peerJid
  // Tahan pertanyaan di DB SEJAK MUKA — crash di tengah proses pun tidak menghilangkan pesan.
  const r=await prepare(pending)
  if(!r)return

  try {
    await deliver(from, { id: pending.id, peerJid: from, balas: r.teks, aturan: r.aturan, toolTrace: r.toolTrace }, sendFn);
  } catch (e) {
    // koneksi goyah: jawaban tetap pending → flushPendingReplies kirim ulang nanti.
    log(`gagal kirim jawaban (pending #${pending.id} ditahan): ${e.message}`);
    try {
      await rateLimiter.send(() => sendFn(HOLD_MESSAGE));
      await logChat(from, 'out', HOLD_MESSAGE, 'hold');
    } catch {
      log('pesan hold juga belum bisa terkirim — akan terkirim setelah koneksi pulih (flush)');
    }
  }
}

/**
 * Kirim ulang balasan DM yang tertahan (pending_replies.status = 'pending', peer ≠ grup).
 * Baris grup internal ditangani flushGroupPendingReplies (wa-internal).
 * Dipanggil saat koneksi open + tiap 15 detik. Kalau masih gagal → break, coba lagi nanti.
 */
export async function flushPendingReplies(sock) {
  const buffered=await prisma.pendingReply.findMany({where:{status:'buffer',dibuat:{lt:new Date(Date.now()-10000)}},select:{peerJid:true},distinct:['peerJid']})
  for(const {peerJid} of buffered)await serial(peerJid,async()=>{
   if(timers.has(peerJid))return
   const row=await drain(peerJid)
   if(row)await answerRow(row,text=>sock.sendMessage(peerJid,{text}))
  })
  let rows;
  try {
    rows = await prisma.pendingReply.findMany({ where: { status: 'pending' }, orderBy: { dibuat: 'asc' }, take: 50 });
  } catch (e) {
    log(`flush gagal baca pending_replies: ${e.message}`);
    return;
  }
  // baris grup (FASE 4) diurus flushGroupPendingReplies — jangan ganda.
  const isGroup = (j) => typeof j === 'string' && (j.endsWith('@g.us') || j.startsWith('group@'));
  rows = rows.filter((p) => !isGroup(p.peerJid));
  // Baris balas=null yang BARU dibuat masih diproses handleInbound (LLM bisa lama)
  // → SKIP (regenerasi baris aktif = balasan dobel). Hanya baris basi (>3 menit,
  // kandidat crash) yang diproses ulang.
  const STALE_MS = 3 * 60_000;
  for (const p of rows) {
    let { balas, aturan, toolTrace } = p;
    if (!balas) {
      if (Date.now() - new Date(p.dibuat).getTime() < STALE_MS) continue;
      // crash sebelum jawaban jadi → proses ulang dari pertanyaan asli
      const r=await serial(p.peerJid,()=>prepare(p)); if(!r)continue;
      balas = r.teks;
      aturan = r.aturan;
      toolTrace = r.toolTrace;

    }
    const sendFn = async (t) => sock.sendMessage(p.peerJid, { text: t });
    try {
      await deliver(p.peerJid, { ...p, balas, aturan, toolTrace }, sendFn);
      log(`pending #${p.id} terkirim → ${p.peerJid}`);
    } catch (e) {
      log(`pending #${p.id} belum bisa dikirim (koneksi masih down?) — coba lagi: ${e.message}`);
      break; // sambungan belum pulih; flush berikutnya yang lanjut
    }
  }
}
