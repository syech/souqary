import {service,restoreOrders} from './wa-service.mjs'
import {priceForQty} from './pos.mjs'
import {findCityMention,rp,normalize} from './rules.mjs'

const hour=3600000
const numbers={satu:1,sebotol:1,dua:2,tiga:3,empat:4,lima:5,enam:6,tujuh:7,delapan:8,sembilan:9,sepuluh:10,selusin:12}
const clean=t=>normalize(t).replace(/cokelat/g,'coklat').replace(/\b(?:sekilo|1 kilo)\b/g,'1 kg').replace(/(\d+)\s*(kg|kilogram|gram|gr|g|kilo)\b/g,(_,n,u)=>n+' '+(u.startsWith('k')?'kg':'gr'))
const family=t=>clean(t).replace(/\b\d+ (kg|gr)\b/g,'').trim()
const contains=(t,s)=>(' '+t+' ').includes(' '+s+' ')
function quantity(t){
 const plain=t.replace(/\d+ (gr|kg)\b/g,'')
 const m=plain.match(/\b(\d+|satu|sebotol|dua|tiga|empat|lima|enam|tujuh|delapan|sembilan|sepuluh|selusin)\b/)
 return m?numbers[m[1]]??Number(m[1]):undefined
}
export function fresh(saved={},now=Date.now()){
 const s=restoreOrders(structuredClone({items:[],history:[],...saved}))
 if(!s.at||now-s.at>=hour){
  if(s.at&&now-s.at<24*hour)s.recent=s.history.length?s.history:s.recent
  else {delete s.recent;delete s.topic;delete s.awaiting;delete s.budget;delete s.reorder;delete s.choices}
  s.history=[];delete s.repeat;delete s.suggestion;delete s.estimate
  if(!s.submitted&&s.items.length)s.dormant=true
 }
 if(!s.at||now-(s.cartAt||s.at)>=24*hour){
  s.orders=s.orders.filter(o=>o.status!=='draf'||o.wasSubmitted)
  if(!s.submitted)return {orders:s.orders,seq:s.seq,history:[],items:[],review:s.review,preference:s.preference,preferenceConsent:s.preferenceConsent}
 }
 return s
}
export function remember(s,input,result,now=Date.now()){
 s.at=now
 if(!s.dormant)s.cartAt=now
 s.history=[...(s.recent||[]),...s.history,{role:'user',content:input.slice(0,800)},{role:'assistant',content:result.teks.slice(0,800)}].slice(-20)
 delete s.recent
 return s
}
export function respond(input,s,catalog,config,hint,today){
 return service(input,s,catalog,cart,config,hint,today)
}
function cart(input,s,{products,shipping}){
 const t=clean(input)
 const reply=(teks,aturan='sesi')=>({teks,aturan})
 const byId=id=>products.find(p=>p.id===id)
 const price=(p,q=1)=>priceForQty(p.tiers||[],q,p.hargaDasar)
 const info=p=>p.nama+(p.stok>0?' tersedia '+p.stok+' '+p.satuan:' sedang habis')+'. '+(price(p)==null?'Harganya perlu dicek dulu':rp(price(p))+'/'+p.satuan)
 const handoff=msg=>{s.review=true;return reply(msg,'kasir')}
 if(/\b(batal|batalkan|cancel|reset|jangan pesan|ga jadi|gak jadi|nggak jadi|tidak jadi)\b/.test(t)){
  const submitted=s.submitted
  Object.keys(s).forEach(k=>delete s[k]);Object.assign(s,{items:[],history:[]})
  if(submitted||/invoice|transaksi|sudah bayar/.test(t))return handoff('Saya minta kasir memeriksa pembatalan. Transaksi yang sudah tercatat belum berubah.')
  return reply('Baik Kak, pesanan sementara saya kosongkan. Transaksi yang sudah tercatat tidak berubah.','batal')
 }
 if(/\b(admin|manusia|kasir|komplain|refund|retur)\b/.test(t))return handoff('Baik Kak, saya tandai percakapan ini untuk ditinjau kasir.')
 if(/harga modal|margin|omzet|laba toko/.test(t))return reply('Saya bisa membantu mengecek harga jual dan stok produk, Kak.')
 if(/^(baru|pesanan baru|mulai baru)$/.test(t)&&!s.submitted){
  Object.keys(s).forEach(k=>delete s[k])
  Object.assign(s,{items:[],history:[]})
  return reply('Baik Kak, mau pesan produk apa?')
 }

 if(s.dormant){
  if(/\blanjut(kan)?\b/.test(t)){delete s.dormant;s.focus=s.items.at(-1)?.id}
  else if(s.items.length&&!/\bbaru\b/.test(t))return reply('Masih ada keranjang sebelumnya. Ketik “lanjut” untuk melihatnya atau “baru” untuk mulai lagi.')
  else {delete s.dormant;s.items=[]}
 }
 if(/\b(sudah|udah|sya|saya) (bayar|transfer|tf)\b/.test(t))return handoff('Terima kasih, Kak. Kasir perlu memeriksa pembayaran sebelum dinyatakan lunas.')
 if(/^(hai|halo|pagi|siang|malam|assalamu.?alaikum)( kak)?$/.test(t))return reply((t.startsWith('assalamu')?'Waalaikumsalam':'Halo')+' Kak, ada yang bisa kami bantu?')
 if(/^(terima kasih|makasih|thanks)( kak)?$/.test(t))return reply('Sama-sama Kak.')
 const city=findCityMention(t,shipping)
 if(city)s.city=city
 const lines=s.items
 if(s.suggestion&&/^(yaudah |ya |oke )?(itu aja|itu saja|yang itu|setuju)$/.test(t)){
  s.items=s.suggestion;delete s.suggestion
  delete s.quoted;s.focus=s.items.at(-1).id
  return cart('total',s,{products,shipping})
 }
 delete s.suggestion
 const quote=(confirm=false)=>{
  if(!lines.length){delete s.quoted;return reply('Produk dan jumlahnya yang mana, Kak?')}
  let sum=0
  const list=[]
  for(const {id,qty} of lines){
   const p=byId(id)
   if(!p||price(p,qty)==null)return handoff('Produk atau harganya perlu diperiksa kasir terlebih dahulu.')
   if(p.stok<qty)return reply(info(p)+'. Jumlah belum cukup. Mau ubah jumlahnya?')
   const amount=price(p,qty)*qty
   sum+=amount;list.push(qty+' × '+p.nama+' = '+rp(amount))
  }
  const rates=shipping.filter(r=>r.kotaTujuan===s.city)
  const delivery=s.city?'\nTujuan '+s.city+'. '+(rates.length?rates.map(r=>r.beratBracket+': '+rp(r.ongkir)).join(', ')+'. ':'')+'Berat kirim perlu dikonfirmasi kasir.':''
  const summary=list.join('\n')+'\nSubtotal '+rp(sum)+' (belum termasuk ongkir).'+delivery
  if(confirm&&s.quoted===summary){
   s.submitted=true
   return handoff(summary+'\nPesanan sementara menunggu pemeriksaan kasir. Belum ada transaksi atau pembayaran.')
  }
  s.quoted=summary
  return reply(summary+'\nKetik “konfirmasi” untuk meneruskan ke kasir atau “batal” untuk mengosongkan.')
 }
 if(/^(konfirmasi|checkout|proses|iya|ya|oke|ok|jadi pesan)( kak| saja| aja)?$/.test(t)&&lines.length)return quote(true)
 let named=products.filter(p=>contains(t,clean(p.nama)))
 named=named.filter(p=>!named.some(q=>q!==p&&contains(clean(q.nama),clean(p.nama))))
 const focus=byId(s.focus)
 const families=[...new Set(products.map(p=>family(p.nama)).filter(f=>f&&contains(t,f)))]
 const base=families[0]||s.family||(focus&&family(focus.nama))
 const sizes=t.match(/\b\d+ (?:gr|kg)\b/g)||[]
 const variants=products.filter(p=>family(p.nama)===base)
 if(base&&sizes.length&&families.length<=1){
  const selected=sizes.map(size=>variants.find(p=>contains(clean(p.nama),size)))
  if(selected.some(p=>!p))return reply('Ukuran tersebut belum ditemukan. Pilihan yang tercatat:\n'+variants.map(info).join('\n'))
  named=[...new Set(selected)]
 }
 if(!named.length&&!families.length&&!sizes.length&&/^(harga|ada|stok|mau|beli|pesan|berapa harga) /.test(t)){
  const candidates=products.filter(p=>contains(t,clean(p.nama).split(' ')[0]))
  if(candidates.length>1){
   delete s.focus;delete s.family
   return reply(candidates.map(info).join('\n')+'\nMau yang mana, Kak?')
  }
 }
 if(!named.length&&families.length&&variants.length>1){
  s.family=base;delete s.focus
  return reply(variants.map(info).join('\n')+'\nMau ukuran yang mana, Kak?')
 }
 const q=quantity(t)
 const order=/\b(pesan|pesankan|ambil|beli|mau|tambah|tambahin|ganti|ubah|jadi|aja|saja|kurangi|hapus)\b/.test(t)
 const asking=/\b(harga|stok|ready|berapa|ada|tersedia|murah|bandingkan)\b/.test(t)
 if(named.length>1){
  if(!order||asking)return reply(named.map(info).join('\n'))
  const parts=t.split(/\s+(?:dan|sama|plus)\s+|\s*\+\s*/)
  const add=named.map(p=>({id:p.id,qty:quantity(parts.find(x=>contains(x,clean(p.nama)))||'')}))
  if(add.some(x=>!x.qty||x.qty>9999)||lines.length)return reply('Mohon tulis satu produk dan jumlah per pesan agar jumlahnya tepat, Kak.')
  s.items=add;return cart('total',s,{products,shipping})
 }
 if(!named.length&&/\b(ongkir|kirim|ongkos)\b/.test(t)&&!city&&/\bke \w+/.test(t)){
  delete s.city;delete s.quoted
  return reply('Tarif tujuan tersebut belum ditemukan. Mohon konfirmasi kota atau kabupaten, Kak.')
 }
 if(!named.length&&(city||/\b(ongkir|kirim|ongkos)\b/.test(t))){
  if(!city&&/\bke \w+/.test(t)){delete s.city;return reply('Tarif tujuan tersebut belum ditemukan. Mohon konfirmasi kota atau kabupaten, Kak.')}
  if(!s.city)return reply('Kirim ke kota atau kabupaten mana, Kak?')
  if(lines.length)return quote()
  return reply('Tarif ke '+s.city+': '+shipping.filter(r=>r.kotaTujuan===s.city).map(r=>r.beratBracket+' '+rp(r.ongkir)).join(', '))
 }
 if(!named.length&&/\b(total|subtotal|keranjang|lanjut|lanjutkan)\b/.test(t))return quote()
 if(!named.length&&focus&&/^(yang tadi|produk tadi|tadi apa|yang mana tadi|berapa tadi|berapa harganya|harganya berapa|stoknya berapa)$/.test(t))return reply(info(focus))
 const p=named[0]||focus
 if(!p)return null
 if(!named.length&&q!=null&&/\b(?:hp|wa|nomor|alamat|jalan|jl|rekening|invoice|resi|kode|telp|telepon)\b/.test(t))return handoff('Terima kasih, Kak. Saya tandai detail ini untuk kasir.')
 if(!named.length&&/\b(pesan|beli|mau|ambil)\s+[a-z]+/.test(t)&&!/\b(itu|ini|yang|tadi|satu|dua|tiga|empat|lima|enam|tujuh|delapan|sembilan|sepuluh|selusin)\b/.test(t))return reply('Produk yang dimaksud belum jelas. Bisa tuliskan nama dan ukurannya, Kak?')
 if(!named.length&&q!=null&&(!order&&!asking&&!/^(?:yang |itu |ini )?(?:\d{1,4}|satu|dua|tiga|empat|lima|enam|tujuh|delapan|sembilan|sepuluh|selusin)(?: (?:botol|pack|pcs|buah|kak))?$/.test(t)))return null
 if(!named.length&&!/^(yang |kalau |jadi |kalo |tambah |kurangi |ganti |ubah |ambil |pesan |mau |berapa|stok|harga|hapus|beli |itu |ini )/.test(t)&&q==null)return null
 if(!named.length&&/\b(harga|stok|ada)\s+[a-z]+/.test(t)&&!/\b(itu|tadi|nya|ini|lagi|berapa)\b/.test(t))return null
 const prev=s.focus
 s.focus=p.id;s.family=family(p.nama)
 if(q!=null&&(!Number.isSafeInteger(q)||q<1||q>9999))return reply('Jumlah harus 1 sampai 9.999, Kak.')
 if(/\b(murah|hemat)\b/.test(t)&&variants.length>1){
  const units=variants.map(v=>{
   const match=clean(v.nama).match(/(\d+) (kg|gr)\b/)
   return [v,match?+match[1]*(match[2]==='kg'?1000:1):0]
  }).filter(([v,g])=>g&&v.stok>0&&price(v)!=null).sort(([a,x],[b,y])=>price(a)/x-price(b)/y)
  if(units.length>1&&lines.length===1){
   const source=units.find(([v])=>v.id===lines[0].id)
   if(source){
    const [old,grams]=source,qty=lines[0].qty
    const [best,g]=units[0]
    const n=Math.floor(qty*grams/g),rem=qty*grams-n*g
    const rest=units.find(([,weight])=>weight===rem)?.[0]
    if(n>0&&n<=best.stok&&(!rem||rest)&&best.id!==old.id){
     const cost=price(best,n)*n+(rest?price(rest):0)
     const save=price(old,qty)*qty-cost
     if(save>0){
      s.suggestion=[{id:best.id,qty:n},...(rest?[{id:rest.id,qty:1}]:[])]
      return reply('Untuk berat yang sama, '+n+' × '+best.nama+(rest?' dan 1 × '+rest.nama:'')+' = '+rp(cost)+'. Hemat '+rp(save)+'. Mau ganti ke pilihan ini?')
     }
    }
   }
  }
  if(units.length>1)return reply('Paling hemat per gram: '+info(units[0][0])+'\n'+units.slice(1).map(([v])=>info(v)).join('\n'))
 }
 if(asking||(!order&&q==null)){
  if(q&&q>p.stok)return reply(info(p)+'. Stok belum cukup untuk '+q+' '+p.satuan+'.')
  if(q&&price(p,q)!=null){
   s.estimate={id:p.id,qty:q}
   return reply(q+' × '+p.nama+' = '+rp(price(p,q)*q)+' (belum termasuk ongkir).')
  }
  return reply(info(p))
 }
 const replacing=/\b(ganti|ubah)\b/.test(t)
 const index=lines.findIndex(x=>x.id===(replacing?prev:p.id))
 const old=lines[index]?.qty||0
 if(/\bhapus\b/.test(t)){
  if(index<0)return reply('Produk ini belum ada di keranjang.')
  lines.splice(index,1)
  delete s.quoted;return lines.length?quote():reply('Keranjang sekarang kosong.')
 }
 let qty=q??(replacing?old||s.estimate?.qty||1:s.estimate?.id===p.id?s.estimate.qty:1)
 delete s.estimate
 if(/\btambah(in)?\b/.test(t))qty+=old
 if(/\bkurangi\b/.test(t))qty=old-qty
 if(qty<=0||qty>9999)return reply('Jumlah belum diubah. Ketik “hapus” untuk menghapus produk.')
 if(qty>p.stok)return reply(info(p)+'. Stok belum cukup. Keranjang belum diubah.')
 if(lines.some((x,i)=>i!==index&&x.id===p.id))return reply('Varian tersebut sudah ada. Berapa jumlah akhirnya?')
 if(index<0&&lines.length>=8)return handoff('Untuk pesanan lebih dari delapan jenis produk, kasir akan membantu memeriksa rinciannya.')
 if(index<0)lines.push({id:p.id,qty})
 else lines[index]={id:p.id,qty}
 return quote()
}
