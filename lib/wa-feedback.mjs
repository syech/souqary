import {normalize} from './rules.mjs'
import db from './db.mjs'
const key=id=>'WA_REVIEW:'+id
const protectedText=/\d|@|https?:|alamat|jalan |jl\.|penerima|nomor|untuk |rekening|transfer|qris|lunas|bayar|konfirmasi|pesan|batal|harga|stok|rupiah|\brp\b|admin|ongkir|diskon|kirim|sudah|status|ubah|ganti|^ya$|^oke$|^iya$|^bagaimana$|^gimana$/i
export async function review(tx,id,f){
 if(!Number.isSafeInteger(id))throw Error('Pesan tidak valid')
 const message=await tx.pendingReply.findUnique({where:{id}})
 if(!message?.balas||message.peerJid.endsWith('@g.us'))throw Error('Pesan tidak tersedia')
 const q=normalize(message.teksMasuk)
 const a=String(f.correction||'').trim()
 if(!['Bagus','Kurang','Belum dinilai'].includes(f.rating)||a.length>220)throw Error('Periksa penilaian dan koreksi')
 if((f.publish||f.test)&&!a)throw Error('Isi jawaban yang diharapkan')
 const lesson='WA_LESSON:'+q
 const prev=await tx.setting.findUnique({where:{key:key(id)}})
 const old=JSON.parse(prev?.value||'{}')
 if(f.publish){
  if(q.length<5||q.length>120||protectedText.test(q)||protectedText.test(a))throw Error('Hanya FAQ umum tanpa kontak, nominal, transaksi atau data pribadi yang dapat dipublikasikan.')
  await tx.setting.upsert({where:{key:lesson},create:{key:lesson,value:a},update:{value:a}})
 }else if(old.publish)await tx.setting.deleteMany({where:{key:lesson,value:old.correction}})
 const value=JSON.stringify({rating:f.rating,correction:a,publish:!!f.publish,test:!!f.test})
 await tx.setting.upsert({where:{key:key(id)},create:{key:key(id),value},update:{value}})
}
export function feedbackRoutes(app,path,auth,owner){
 app.get(path+'/reviews',auth,owner,async(req,res)=>{
  const page=Math.max(0,Math.min(100000,Number.parseInt(req.query.page)||0))
  const where={peerJid:{not:{endsWith:'@g.us'}},balas:{not:null},status:'delivered'}
  const [count,data]=await Promise.all([db.pendingReply.count({where}),db.pendingReply.findMany({where,take:20,skip:page*20,orderBy:{id:'desc'},select:{id:true,dibuat:true,aturan:true,teksMasuk:true,balas:true,toolTrace:true}})])
  const notes=new Map((await db.setting.findMany({where:{key:{in:data.map(r=>key(r.id))}}})).map(r=>[r.key,JSON.parse(r.value)]))
  res.json({count,rows:data.map(({toolTrace,...r})=>({...r,provider:toolTrace?.provider,ms:toolTrace?.ms,version:toolTrace?.version,...notes.get(key(r.id))}))})
 })
}
