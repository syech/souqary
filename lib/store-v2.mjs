import {defaultRekeningId} from './rekening.mjs'
import db from './db.mjs'
import {addStockTx,takeStockTx} from './batch.mjs'
import {expiryDate,shopDay} from './retail.mjs'

function check(value,message='Periksa data formulir'){
  if(!value)throw new Error(message)
}
function number(n,min=1){
  check(Number.isInteger(n)&&n>=min&&n<=2147483647,'Jumlah atau nominal tidak valid')
  return n
}
function label(s){
  check(typeof s==='string'&&s.trim()&&s.length<=160,'Nama atau keterangan wajib diisi')
  return s.trim()
}
async function account(tx,id){
  const a=await tx.rekening.findFirst({where:{id:number(id),aktif:true}})
  check(a,'Rekening tidak aktif')
  return a.id
}
export async function writeStore(tx,staff,b){
  const log=(aksi,target,detail)=>tx.auditLog.create({data:{staffId:staff.id,aksi,target,detail}})
  async function cash(kategori,catatan,jumlah,tipe='expense',tanggal=new Date()){
    const rekeningId=await account(tx,b.rekeningId)
    const row=await tx.ledgerEntry.create({data:{kategori,catatan,jumlah:number(jumlah),tipe,tanggal,rekeningId}})
    await log('kas_'+kategori,'kas#'+row.id,{jumlah,catatan,rekeningId,tipe})
    return row
  }
  switch(b.action){
    case 'return':{
      const id=number(b.orderId),target='order#'+id
      await tx.$queryRaw`SELECT id FROM orders WHERE id=${id} FOR UPDATE`
      const o=await tx.order.findUnique({where:{id},include:{invoice:true,items:true}})
      check(o?.status==='completed'&&!o.invoice&&!o.diskon&&(o.uangDibayar==null||o.uangDibayar>=o.total),'Retur sebagian hanya untuk penjualan lunas tanpa diskon dan invoice')
      const item=o.items.find(x=>x.id===b.itemId)
      check(item,'Barang tidak ditemukan')
      const prior=await tx.auditLog.findMany({where:{aksi:'retur_item',target}})
      const used=prior.filter(x=>x.detail.itemId===item.id).reduce((n,x)=>n+x.detail.qty,0)
      const qty=number(b.qty)*(item.satuanFaktor||1)
      check(qty+used<=item.qty,'Jumlah melebihi barang yang belum diretur')
      const amt=n=>Math.round(item.hargaTransaksi*n/item.qty)
      const refund=amt(used+qty)-amt(used)
      const note=label(b.note),restock=b.condition==='jual'
      const entry=await cash('retur_item','Retur #'+id+' · '+note,refund)
      if(restock)await addStockTx(tx,{productId:item.productId,qty,kode:'RT-'+entry.id,kadaluwarsa:expiryDate(b.exp),sumber:'Retur #'+id})
      if(o.customerId)await tx.customer.update({where:{id:o.customerId},data:{totalBelanja:{decrement:refund}}})
      await log('retur_item',target,{itemId:item.id,productId:item.productId,qty,refund,note,restock,ledgerId:entry.id,modal:item.modalSaatJual})
      return entry
    }
    case 'returnPurchase':{
      const bill=await tx.penerimaan.findUnique({where:{id:number(b.id)}})
      check(bill&&!bill.sisa,'Selesaikan pembayaran supplier dahulu')
      const pos=number(b.pos,0),line=bill.rincian[pos],qty=number(b.qty)
      check(line,'Barang tidak ditemukan')
      const batch=await tx.productBatch.updateMany({where:{productId:line.productId,kode:'BL-'+bill.id+'-'+(pos+1),qty:{gte:qty}},data:{qty:{decrement:qty}}})
      check(batch.count,'Stok batch tidak mencukupi')
      const product=await tx.product.updateMany({where:{id:line.productId,stok:{gte:qty}},data:{stok:{decrement:qty}}})
      check(product.count,'Stok produk tidak mencukupi')
      const entry=await cash('retur_beli','Retur BL-'+bill.id+' · '+label(b.note),qty*line.harga,'income')
      await log('retur_supplier','BL-'+bill.id,{pos,qty,ledgerId:entry.id})
      return entry
    }
    case 'supplier':{
      const noWa=label(b.noWa)
      check(/^\+?\d{9,15}$/.test(noWa),'Periksa nomor WA supplier')
      const data={nama:label(b.nama),noWa,alamat:String(b.alamat||'').slice(0,200)}
      const s=await tx.supplier.create({data})
      await log('supplier','supplier#'+s.id,data)
      return s
    }
    case 'payable':{
      const id=number(b.id),jumlah=number(b.jumlah)
      const changed=await tx.penerimaan.updateMany({where:{id,sisa:{gte:jumlah}},data:{sisa:{decrement:jumlah}}})
      check(changed.count,'Pembayaran melebihi sisa tagihan')
      return cash('utang','Pembayaran supplier BL-'+id,jumlah)
    }
    case 'expense':
    case 'salary':
    case 'withdraw':{
      const t=expiryDate(b.tanggal)
      check(t&&b.tanggal<=shopDay(),'Periksa tanggal')
      return cash(b.action,label(b.note),b.jumlah,'expense',b.tanggal===shopDay()?new Date():t)
    }
    case 'mapping':{
      for(const method of ['tunai','transfer','qris','wa']){
        const key='REK_'+method,value=String(await account(tx,b[method]))
        await tx.setting.upsert({where:{key},create:{key,value},update:{value}})
      }
      await log('pemetaan_rekening','kas',b)
      return {ok:true}
    }
    case 'open':{
      const rekeningId=await account(tx,b.rekeningId)
      const row=await tx.sesiKas.create({data:{staffId:staff.id,rekeningId,aktif:rekeningId,awal:number(b.awal,0)}})
      await log('buka_kas','sesi#'+row.id,{awal:row.awal,rekeningId})
      return row
    }
    case 'close':{
      const id=number(b.id),s=await tx.sesiKas.findUnique({where:{id}})
      check(s?.aktif&&(staff.role==='owner'||s.staffId===staff.id),'Sesi tidak tersedia')
      const fisik=number(b.fisik,0),harapan=await expected(tx,s)
      const catatan=fisik===harapan?'':label(b.note)
      const row=await tx.sesiKas.update({where:{id,aktif:s.aktif},data:{selesai:new Date(),aktif:null,fisik,harapan,catatan}})
      await log('tutup_kas','sesi#'+id,{fisik,harapan,catatan})
      return row
    }
    case 'opname':{
      const productId=number(b.id),stok=number(b.stok,0),alasan=label(b.note)
      const p=await tx.product.findUnique({where:{id:productId}})
      check(p&&p.stok===b.before,'Stok berubah. Muat ulang dahulu.')
      const delta=stok-p.stok
      if(delta>0)await addStockTx(tx,{productId,qty:delta,sumber:'opname',kadaluwarsa:expiryDate(b.exp)})
      if(delta<0)await takeStockTx(tx,{productId,qty:-delta})
      await log('opname','product#'+productId,{nama:p.nama,stok,delta,alasan})
      return {stok}
    }
    case 'purchase':
    case 'po':break
    default:throw new Error('Aksi tidak dikenali')
  }
  const po=b.poId?await tx.purchaseOrder.findUnique({where:{id:number(b.poId)},include:{items:true}}):null
  if(b.poId)check(po&&['pending','partial'].includes(po.status)&&b.action==='purchase','PO sudah diterima atau tidak ditemukan')
  const vendor=po||await tx.supplier.findUnique({where:{id:number(b.vendor)}})
  check(vendor,'Pilih supplier')
  const supplier=po?po.supplier:vendor.nama,kontak=po?po.kontak:vendor.noWa
  check(Array.isArray(b.lines)&&b.lines.length&&b.lines.length<=100,'Pilih 1–100 barang')
  const rincian=[]
  let total=0
  for(const line of b.lines){
    const productId=number(line.productId),qty=number(line.qty),harga=number(line.harga)
    const p=await tx.product.findUnique({where:{id:productId}})
    check(p?.aktif,'Produk tidak aktif')
    if(po){
      const item=po.items.find(i=>i.id===line.itemId&&i.productId===productId)
      check(item&&qty<=item.qty-item.diterima,'Jumlah melebihi sisa PO')
      await tx.poItem.update({where:{id:item.id,diterima:item.diterima},data:{diterima:{increment:qty}}})
      item.diterima+=qty
    }
    total=number(total+qty*harga)
    rincian.push({productId,nama:p.nama,qty,harga,exp:expiryDate(line.exp)?.toISOString().slice(0,10)||null})
  }
  if(b.action==='po'){
    const order=await tx.purchaseOrder.create({data:{supplier,kontak,items:{create:rincian.map(({exp,...i})=>i)}}})
    await log('po_create','po#'+order.id,{supplier,total,rincian})
    return order
  }
  const masuk=expiryDate(b.masuk),tempo=expiryDate(b.tempo),sisa=total-number(b.paid,0)
  check(masuk&&b.masuk<=shopDay()&&sisa>=0&&(!sisa||tempo&&tempo>=masuk),'Periksa tanggal masuk, pembayaran dan jatuh tempo')
  const nota=String(b.nota||'').trim().slice(0,80)
  check(!nota||!await tx.penerimaan.findFirst({where:{supplier,nota}}),'Nota supplier ini sudah tercatat')
  const bill=await tx.penerimaan.create({data:{kode:label(b.kode),supplier,kontak,nota,poId:po?.id,masuk,tempo:sisa?tempo:null,total,sisa,rincian}})
  for(const [i,l] of rincian.entries()){
    const {batch}=await addStockTx(tx,{productId:l.productId,qty:l.qty,kode:'BL-'+bill.id+'-'+(i+1),sumber:'BL-'+bill.id,kadaluwarsa:expiryDate(l.exp)})
    await tx.productBatch.update({where:{id:batch.id},data:{masuk}})
    await tx.product.update({where:{id:l.productId},data:{hargaModal:l.harga}})
  }
  if(po)await tx.purchaseOrder.update({where:{id:po.id},data:{status:po.items.every(i=>i.qty===i.diterima)?'received':'partial'}})
  if(b.paid)await cash('purchase','Pembelian BL-'+bill.id+' · '+supplier,b.paid,'expense',b.masuk===shopDay()?new Date():masuk)
  await log('penerimaan','BL-'+bill.id,{total,sisa,supplier,rincian})
  return bill
}
async function expected(tx,s){
  const rows=await tx.ledgerEntry.groupBy({by:['tipe'],where:{rekeningId:s.rekeningId,tanggal:{gte:s.mulai}},_sum:{jumlah:true}})
  return rows.reduce((n,r)=>n+(r.tipe==='income'?1:-1)*r._sum.jumlah,s.awal)
}
async function drawer(tx){
 const setting=await tx.setting.findUnique({where:{key:'REK_tunai'}})
 return setting?Number(setting.value):defaultRekeningId(tx)
}
import {enrichedSales} from './store-insights.mjs'
export function installStore(app,auth,owner){
  app.get('/api/my-shift',auth,async(req,res)=>{
    const rekeningId=await drawer(db)
    if(!rekeningId)return res.status(400).json({error:'Belum ada rekening kas'})
    const s=await db.sesiKas.findUnique({where:{aktif:rekeningId}})
    res.json(s && s.staffId!==req.staff.id?{occupied:true}:s?{...s,harapan:await expected(db,s)}:{rekeningId})
  })
  app.post('/api/my-shift',auth,async(req,res)=>{
    try{
      const result=await db.$transaction(async tx=>{
        check(['open','close'].includes(req.body?.action))
        return writeStore(tx,req.staff,{...req.body,rekeningId:await drawer(tx)})
      },{isolationLevel:'Serializable'})
      res.status(201).json(result)
    }catch(e){res.status(400).json({error:e.code?'Sesi berubah. Periksa kembali kasir.':e.message})}
  })
  app.post('/api/store-v2',auth,owner,async(req,res)=>{
    try{
      const row=await db.$transaction(tx=>writeStore(tx,req.staff,req.body),{isolationLevel:'Serializable',timeout:20000})
      res.status(201).json(row)
    }catch(e){
      res.status(400).json({error:e.code==='P2002'?'Data ganda atau sesi sudah dibuka':e.code?'Data berubah atau tidak valid. Periksa kembali.':e.message})
    }
  })
  app.get('/api/store-v2/:kind',auth,owner,async(req,res)=>{
    const recent={orderBy:{id:'desc'}}
    const queries={
      suppliers:()=>db.supplier.findMany({orderBy:{nama:'asc'}}),
      bills:()=>db.penerimaan.findMany(recent),
      returns:async()=>(await db.auditLog.findMany({where:{aksi:'retur_item'},select:{target:true,detail:true,createdAt:true},...recent})),
      sessions:async()=>Promise.all((await db.sesiKas.findMany(recent)).map(async s=>s.aktif?{...s,harapan:await expected(db,s)}:s)),
      mapping:async()=>Object.fromEntries((await db.setting.findMany({where:{key:{startsWith:'REK_'}}})).map(r=>[r.key,r.value])),
      sales:enrichedSales,
      ledger:()=>db.ledgerEntry.findMany({...recent,include:{rekening:true}}),
      audit:async()=>(await db.auditLog.findMany({...recent,take:1000,select:{staff:{select:{username:true}},aksi:true,target:true,createdAt:true}})),
      staff:()=>db.staff.findMany({select:{username:true,role:true}}),
    }
    try{
      if(!Object.hasOwn(queries,req.params.kind))return res.sendStatus(404)
      res.json(await queries[req.params.kind]())
    }catch{res.status(500).json({error:'Gagal membaca data toko'})}
  })
}

