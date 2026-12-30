import {feedbackRoutes,review} from './wa-feedback.mjs'
import db from './db.mjs'
import {restoreOrders,openOrders} from './wa-service.mjs'
import {fresh} from './conversation.mjs'
import {expiryDate} from './retail.mjs'
const fieldNames=['hours','address','delivery','returns','credit','faq','bank','cash','cod','qris','bot','ai','greeting','schedule','gift','wholesale','shop']
const fail=()=>{throw Error('Pesanan sudah berubah atau tidak tersedia. Muat ulang daftar WhatsApp.')}
async function mutate(tx,ref,fn){
 if(!ref||typeof ref.peer!=='string')fail()
 const [row]=await tx.$queryRaw`SELECT state FROM wa_sessions WHERE peer=${ref.peer} FOR UPDATE`
 if(!row)fail()
 const state=restoreOrders(row.state)
 const o=state.orders.find(x=>x.id===ref.id&&x.rev===ref.rev)
 if(!o||o.status==='batal'||o.status==='selesai')fail()
 await fn(o,state)
 o.rev++
 if(state.active===o.id){
  if(o.saleId||o.status==='batal'){
   for(const key of ['active','submitted','focus','quoted','family','estimate','suggestion','city','awaiting'])delete state[key]
   state.items=[]
  }else state.submitted=o.status!=='draf'
 }
 state.review=openOrders(state).some(x=>!x.saleId&&x.status!=='draf')
 await tx.$executeRaw`UPDATE wa_sessions SET state=${JSON.stringify(state)}::jsonb,updated=now() WHERE peer=${ref.peer}`
}
export async function linkSale(tx,ref,order,paid,staff){
 if(staff.role!=='owner')throw Error('Hanya owner yang dapat memproses draf WA')
 await mutate(tx,ref,(o,state)=>{
  if(o.saleId||o.status!=='siap kasir')fail()
  const list=order.items
  if(list.length!==o.items.length||!o.items.every(p=>list.some(i=>i.productId===p.id&&i.qty===p.qty)))throw Error('Isi keranjang berbeda dari pesanan WhatsApp')
  if(state.preferenceConsent)state.preference=o.items.map(({id,qty})=>({id,qty}))
  o.saleId=order.id;o.status='diproses';o.payment=paid>=order.total?'Lunas':paid?'DP':'Utang'
 })
}
export function desk(app,auth,owner){
 const path='/api/wa-desk'
 feedbackRoutes(app,path,auth,owner)
 app.get(path+'/qris',auth,owner,async(req,res)=>{
  const row=await db.setting.findUnique({where:{key:'WA_QRIS'}})
  res.set('Cache-Control','no-store').json({image:row?.value||''})
 })
 app.get(path,auth,owner,async(req,res)=>{
  const [prefs,data,metrics]=await Promise.all([
   db.setting.findUnique({where:{key:'WA_SERVICE'}}),
   db.$queryRaw`SELECT peer,state,paused_until>now() AS paused,updated FROM wa_sessions ORDER BY updated DESC`,
   db.pendingReply.groupBy({by:['aturan','status'],where:{dibuat:{gte:new Date(Date.now()-7*86400000)},peerJid:{not:{endsWith:'@g.us'}}},_count:true})
  ])
  const orders=data.flatMap(r=>fresh(r.state).orders.map(o=>({...o,peer:r.peer,updated:r.updated,paused:r.paused})))
  const ids=orders.map(o=>o.saleId).filter(Boolean)
  const [debts,cancelled]=await Promise.all([db.piutang.findMany({where:{orderId:{in:ids},status:{not:'batal'}}}),db.order.findMany({where:{id:{in:ids},status:'cancelled'},select:{id:true}})])
  for(const o of orders){
   const debt=debts.find(d=>d.orderId===o.saleId)
   if(debt)o.payment=debt.jumlah?'Sisa Rp'+debt.jumlah.toLocaleString('id-ID'):'Lunas'
   if(cancelled.some(x=>x.id===o.saleId))o.status='batal'
  }
  res.json({config:{bot:'aktif',ai:'aktif',...JSON.parse(prefs?.value||'{}')},orders,metrics})
 })
 app.get(path+'/messages',auth,owner,async(req,res)=>{
  if(typeof req.query.peer!=='string')return res.sendStatus(400)
  const where={peerJid:req.query.peer}
  const page=Math.max(0,Math.min(100000,parseInt(req.query.page)||0))
  const [total,rows]=await Promise.all([db.chatLog.count({where}),db.chatLog.findMany({where,orderBy:{id:'desc'},take:4,skip:4*page,select:{arah:true,waktu:true,teks:true,aturan:true}})])
  res.json({total,rows:rows.reverse()})
 })
 app.post(path,auth,owner,async(req,res)=>{
  const {action,ref,fields}=req.body||{}
  try{
   await db.$transaction(async tx=>{
    if(action==='review'){await review(tx,ref.id,fields)}else if(action==='qris'){
     const value=fields.image
     if(typeof value!=='string'||value.length>90000||value&&!/^data:image\/(?:png;base64,iVBORw0KGgo|jpeg;base64,\/9j\/)[A-Za-z0-9+/]+=*$/.test(value))throw Error('Gunakan PNG atau JPG maksimal 64 KB')
     await tx.setting.upsert({where:{key:'WA_QRIS'},create:{key:'WA_QRIS',value},update:{value}})
    }else if(action==='config'){
     const prev=await tx.setting.findUnique({where:{key:'WA_SERVICE'}})
     const config=JSON.parse(prev?.value||'{}')
     for(const [key,val] of Object.entries(fields)){
      if(!fieldNames.includes(key)||typeof val!=='string'||val.length>1200)throw Error('Periksa isian pengaturan')
      config[key]=val.trim()
     }
     const value=JSON.stringify(config)
     await tx.setting.upsert({where:{key:'WA_SERVICE'},create:{key:'WA_SERVICE',value},update:{value}})
    }else if(action==='update'){
     await mutate(tx,ref,o=>{
      if(o.saleId){
       if(!['diproses','dikirim','selesai'].includes(fields.status))fail()
      }else if(!['draf','tinjau','tinjau perubahan','siap kasir','batal'].includes(fields.status))fail()
      for(const k of ['recipient','address','date','time','phone','card','preference']){
       if(k in fields)o[k]=String(fields[k]).trim().slice(0,200)
      }
      if(o.address)o.fulfillment='Kirim'
      if(o.date)expiryDate(o.date)
      if(o.phone&&!/^\+?\d{9,15}$/.test(o.phone))throw Error('Nomor penerima tidak valid')
      o.status=fields.status
      if('hidePrice' in fields)o.hidePrice=fields.hidePrice==='ya'
      if(o.status==='siap kasir'&&o.gift&&o.fulfillment!=='Ambil di toko'&&(!o.recipient||!o.address||!o.phone))throw Error('Lengkapi penerima, tujuan dan kontak hadiah')
     })
    }else fail()
    await tx.auditLog.create({data:{staffId:req.staff.id,aksi:'wa_'+action,target:action==='qris'?'WA_QRIS':action==='config'?'WA_SERVICE':'WA #'+ref.id,detail:{fields:Object.keys(fields)}}})
   })
   res.json({ok:true})
  }catch(e){res.status(400).json({error:e.code?'Data berubah, coba lagi.':e.message})}
 })
}
