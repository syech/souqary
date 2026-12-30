import db from './db.mjs'
import fs from 'node:fs'
import {fresh} from './conversation.mjs'
export async function installStorage(){
 await db.$transaction(async tx=>{
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(78418135)`
  await tx.$executeRaw`CREATE TABLE IF NOT EXISTS wa_sessions(peer text PRIMARY KEY, state jsonb NOT NULL DEFAULT '{}', paused_until timestamptz, updated timestamptz NOT NULL DEFAULT now())`
  await tx.$executeRaw`CREATE TABLE IF NOT EXISTS wa_seen(peer text, message_id text, pending_id integer, PRIMARY KEY(peer,message_id))`
  await tx.$executeRaw`CREATE TABLE IF NOT EXISTS pos_requests(staff integer, request_id text, order_id integer, PRIMARY KEY(staff,request_id))`
 })
}
export async function session(peer,tx=db){
 const [row]=await tx.$queryRaw`select *,xmin::text as v,paused_until>now() as paused from wa_sessions where peer=${peer}`
 return {version:row?.v,state:fresh(row?.state),paused:!!row?.paused}
}
export async function pause(peer,minutes){
 await db.$transaction(async tx=>{
  await tx.$executeRaw`insert into wa_sessions(peer,paused_until) values(${peer},now()+${minutes}*interval '1 minute') on conflict(peer) do update set paused_until=excluded.paused_until, updated=now()`
  if(minutes)await tx.pendingReply.updateMany({where:{peerJid:peer,status:{in:['pending','buffer']}},data:{status:'manual'}})
 })
}
export function statusWA(now=Date.now()){
 try{
  const v=JSON.parse(fs.readFileSync('.wa-status.json','utf8'))
  const age=now-Date.parse(v.waktu)
  if(!Number.isFinite(age)||age<0||age>90000)return 'Status kedaluwarsa'
  if(!v.connected)return v.needsPairing||v.loggedOut?'Perlu taut ulang':'Terputus'
  if(!Number.isInteger(v.pid)||v.pid<=0||Number(fs.readFileSync('.wa-bot.lock','utf8'))!==v.pid)return 'Proses tidak cocok'
  process.kill(v.pid,0)
  return v.mode==='normal'&&v.jobsReady?'Aktif':'Siaga'
 }catch{return 'Tidak aktif'}
}
export function operations(app,auth,owner){
 app.get('/api/operations',auth,owner,async(req,res)=>{
  try{
   const failed=await db.waOutbox.count({where:{status:'failed'}})
   const [pending]=await db.$queryRaw`select count(*)::int n from pending_replies where status in ('pending','sending')`
   const file=fs.readdirSync('backups').filter(x=>/^bawazier_qa_\d+\.json$/.test(x)&&fs.existsSync('backups/'+x.replace('.json','.dump'))).sort().pop()
   res.json({wa:statusWA(),failed,pending:pending.n,backup:process.env.SOUQARY_DESKTOP_KEY ? (fs.readdirSync('backups').filter(x=>/^Souqary-.*[.]dump$/.test(x)).sort().at(-1)?.slice(9,19)||null) : file?JSON.parse(fs.readFileSync('backups/'+file)).verified:null,db:'Terhubung'})
  }catch{res.status(503).json({error:'Pemeriksaan layanan gagal. Periksa database dan cadangan.'})}
 })
 app.get('/api/wa-sessions',auth,owner,async(req,res)=>{
  const rows=await db.$queryRaw`select s.*, (select teks from chat_logs where peer_jid=s.peer and arah='in' order by waktu desc,id desc limit 1) as latest from wa_sessions s order by updated desc`
  res.json(rows.map(({peer,state,updated,paused_until,latest})=>({peer,updated,paused:paused_until>new Date(),review:!!state.review,summary:fresh(state).quoted||'',last:latest||state.history?.filter(x=>x.role==='user').at(-1)?.content||''})))
 })
 app.post('/api/wa-sessions',auth,owner,async(req,res)=>{
  const {peer,action}=req.body||{}
  if(typeof peer!=='string'||!['pause','resume','end'].includes(action))return res.sendStatus(400)
  if(!/^\d+@(s\.whatsapp\.net|lid)$/.test(peer)&&!peer.endsWith('@example.invalid'))return res.sendStatus(400)
  if(action==='pause')await pause(peer,30)
  else await db.$transaction(async tx=>{
   await tx.$executeRaw`update wa_sessions set state=case when ${action}='end' then jsonb_build_object('preferenceConsent',state->'preferenceConsent','preference',state->'preference','seq',state->'seq','orders',coalesce((select jsonb_agg(x) from jsonb_array_elements(state->'orders') x where x->>'status'<>'draf' or x->>'wasSubmitted'='true'),'[]'::jsonb)) else state-'review'-'pauseRequested' end, paused_until=null,updated=now() where peer=${peer}`
   if(action==='end')await tx.pendingReply.updateMany({where:{peerJid:peer,status:{in:['buffer','pending']}},data:{status:'manual'}})
  })
  res.json({ok:true})
 })
}
