import db from './db.mjs'
import {shopDay,stockInfo} from './retail.mjs'
import {applyReturns} from './reports.mjs'

export const sources=['Toko','WhatsApp','Instagram','Marketplace','Lainnya']
export async function credit(tx,id,lock=false){
 if(lock)await tx.$executeRaw`SELECT pg_advisory_xact_lock(5141,${id}::int)`
 const pref=await tx.setting.findUnique({where:{key:'credit:'+id}})
 const ids=(await tx.order.findMany({where:{customerId:id},select:{id:true}})).map(o=>o.id)
 const debt=await tx.piutang.aggregate({where:{orderId:{in:ids},status:'aktif'},_sum:{jumlah:true}})
 return {limit:pref?Number(pref.value):null,balance:debt._sum.jumlah||0}
}
export async function enrichedSales(){
 const [orders,debts,log]=await Promise.all([
 db.order.findMany({orderBy:{id:'desc'},include:{items:{include:{product:{select:{nama:true,satuan:true}}}},customer:true,invoice:true}}),
 db.piutang.findMany({where:{orderId:{not:null},status:{not:'batal'}},include:{pelunasans:{orderBy:{id:'desc'}}}}),
 db.auditLog.findMany({where:{aksi:'create_order'},select:{target:true,detail:true}})])
 const byOrder=new Map(debts.filter(x=>x.catatan?.startsWith('POS #')).map(x=>[x.orderId,x]))
 const meta=new Map(log.map(x=>[x.target,x.detail]))
 return orders.map(o=>({...o,debt:byOrder.get(o.id),source:meta.get('order#'+o.id)?.source||(o.channel==='wa'?'WhatsApp':'Toko')}))
}
const dayNumber=d=>Date.parse(shopDay(d))/86400000
export function insights(products,orders,days,cover,today=new Date()){
 const end=dayNumber(today),map=new Map(),people=new Map()
 for(const p of products){
  const {sellable,next,expired}=stockInfo(p,shopDay(today))
  map.set(p.id,{id:p.id,nama:p.nama,satuan:p.satuan,stock:sellable,active:p.aktif,next,expired,qty:0,sales:0,cost:0,known:true,estimated:false,last:null,modal:p.hargaModal})
 }
 for(const o of orders){
  if(o.status!=='completed')continue
  const day=dayNumber(o.tanggal)
  if(day>end)continue
  const inside=day>end-days
  if(o.customer&&o.total>0){
   const person=people.get(o.customer.id)||{id:o.customer.id,name:o.customer.nama,last:day,count:0,sales:0}
   person.last=Math.max(person.last,day)
   if(inside){person.count++;person.sales+=o.total}
   people.set(person.id,person)
  }
  for(const item of o.items){
   const p=map.get(item.productId)
   if(!p||item.qty<=0)continue
   p.last=Math.max(p.last??day,day)
   if(!inside)continue
   p.qty+=item.qty;p.sales+=item.hargaTransaksi
   const cost=item.modalSaatJual??p.modal
   if(cost==null)p.known=false
   if(item.modalSaatJual==null)p.estimated=true
   p.cost+=item.qty*(cost??0)
  }
 }
 const items=[...map.values()].map(p=>{
  const profit=p.known?p.sales-p.cost:null
  return {...p,profit,margin:profit==null||!p.sales?null:100*profit/p.sales,idle:p.last==null?null:end-p.last,
   remaining:p.qty?Math.floor(p.stock*days/p.qty):null,buy:Math.max(0,Math.ceil(p.qty*cover/days)-p.stock)}
 })
 return {items,people:[...people.values()].map(p=>({...p,idle:end-p.last}))}
}
export function installInsights(app,auth,owner){
 app.get('/api/credit/:id',auth,async(req,res)=>{
  const id=Number(req.params.id)
  if(!Number.isSafeInteger(id)||id<1)return res.sendStatus(400)
  res.json(await credit(db,id))
 })
 app.post('/api/credit/:id',auth,owner,async(req,res)=>{
  const id=Number(req.params.id),limit=req.body.limit
  if(!Number.isSafeInteger(id)||id<1||!(limit===null||Number.isSafeInteger(limit)&&limit>=0&&limit<=2147483647))return res.sendStatus(400)
  await db.$transaction(async tx=>{
   await tx.customer.findUniqueOrThrow({where:{id}})
   const before=await credit(tx,id,true)
   const key='credit:'+id,value=String(limit)
   if(limit===null)await tx.setting.deleteMany({where:{key}})
   else await tx.setting.upsert({where:{key},create:{key,value},update:{value}})
   await tx.auditLog.create({data:{staffId:req.staff.id,aksi:'batas_kredit',target:'customer#'+id,detail:{before:before.limit,limit}}})
  })
  res.json({ok:true})
 })
 app.get('/api/insights',auth,owner,async(req,res)=>{
  const days=Number(req.query.days||30),cover=Number(req.query.cover||14)
  if(![30,60,90].includes(days)||![7,14,30].includes(cover))return res.sendStatus(400)
  const [products,orders]=await Promise.all([db.product.findMany({include:{batches:true}}),db.order.findMany({where:{status:'completed'},include:{items:true,customer:{select:{id:true,nama:true}}}})])
  await applyReturns(orders,orders.flatMap(o=>o.items))
  res.json(insights(products,orders,days,cover))
 })
}
