import {priceForQty} from './pos.mjs'
import {rp,normalize} from './rules.mjs'

export function combine(parts){
 if(parts.length===1)return parts[0]
 if(parts.some(p=>p.startsWith('[Lampiran]')))return '[Lampiran] '+parts.join(' ')
 const clean=parts.map(x=>x.trim()).filter(x=>!/^(halo|kak|kakak|mau tanya|permisi|min)[.!?]*$/i.test(x))
 return (clean.length?clean:parts).join(' ').replace(/\byang (?=\d+\s*(?:gr?|kg|gram)\b)/ig,'')
}
export function assist(input,s,cat,o,config){
 const t=normalize(input)
 const reply=(teks,aturan='sesi')=>({teks,aturan})
 if(/^(?:oke |ok |baik )?(?:terima kasih|terimakasih|makasih|makasi|thanks|thank you|trims)(?: banyak| ya| kak| min)*$/.test(t))return reply('Sama-sama, Kak. Kalau ada yang ingin ditanyakan lagi, silakan kabari saya.')
 if(t==='ingat pilihan saya'){
  s.preferenceConsent=true
  return reply('Baik, saya akan mengingat pilihan produk dari pembelian berikutnya. Ketik “lupakan pilihan saya” untuk berhenti.')
 }
 if(t==='lupakan pilihan saya'){
  delete s.preference;delete s.preferenceConsent;delete s.reorder
  return reply('Preferensi produk sudah dihapus. Riwayat transaksi toko tetap tersimpan.')
 }
 const label=o?.recipient?' untuk '+o.recipient:''
 const brief=items=>items.map(x=>x.qty+' × '+(cat.products.find(p=>p.id===x.id)?.nama||'produk lama')).join(', ')
 if(/^(bagaimana|gimana|gmn|terus|lalu|jadi|terus bagaimana|terus gimana|kabar(nya)? gimana)( ini| dong| ya| nih| kak| min)*$/.test(t)){
  if(o?.status==='minta batal')return reply('Permintaan pembatalannya masih menunggu pemeriksaan kasir. Pesanan belum dibatalkan.')
  if(o?.payment==='Perlu verifikasi')return reply('Pembayarannya masih perlu dicek kasir. Tidak perlu transfer lagi, ya.')
  if(s.awaiting==='choose')return reply('Pesanan yang mana, ya? Sebutkan nomor pesanan yang ingin diubah.')
  if(s.awaiting==='another')return reply('Mau saya gabungkan dengan pesanan sebelumnya atau dibuat terpisah?')
  if(o&&s.awaiting==='edit')return reply('Untuk '+brief(o.items)+label+', tulis saja perubahan yang diinginkan. Mau ganti jumlah, tanggal pengiriman, atau hal lain?')
  if(s.topic==='payment')return reply('Tunggu total akhir dari kasir dulu, ya. Setelah itu baru lakukan pembayaran.')
  if(o)return reply('Untuk '+brief(o.items)+label+', '+(o.gift&&!o.phone?'boleh kirim nomor WhatsApp penerimanya?':s.submitted?'kasir masih perlu memeriksa pesanan ini.':'apakah jumlahnya sudah sesuai?'))
  if(s.focus){const p=cat.products.find(p=>p.id===s.focus);if(p)return reply('Masih membahas '+p.nama+'? Mau cek harga atau jumlah yang tersedia?')}
  return reply('Boleh diperjelas sedikit? Mau cek pesanan atau tanya produk?','klarifikasi')
 }
 if(/^(?:saya |aku )?(?:mau )?(?:pesan |pesen |beli |order )?(?:lagi )?(?:seperti|kayak|sama dengan|yang) (?:kemarin|terakhir|sebelumnya|biasanya)(?: aja| ya| dong)?$/.test(t)){
  const items=s.preferenceConsent&&s.preference
  if(!items?.length)return reply('Belum ada pembelian sebelumnya yang bisa saya cocokkan. Produk apa yang ingin dipesan?')
  if(o)return reply('Masih ada pesanan aktif. Mau menambah produk atau membuat pesanan terpisah?')
  s.reorder=items.map(({id,qty})=>({id,qty}))
  return reply('Pesanan sebelumnya '+brief(items)+'. Mau saya cek ulang harga dan stoknya? Balas “cek ulang”.')
 }
 if(s.reorder&&!/^(?:cek ulang|iya|ya|boleh|oke)$/.test(t))delete s.reorder
 const pick=t.match(/^(?:pilih |mau |yang |nomor |opsi )+(?:nomor |opsi )?([123])$/)
 if(pick&&s.choices){
  if(!s.choices[pick[1]-1])return reply('Pilih nomor yang tersedia di daftar tadi, ya.')
  s.reorder=s.choices[pick[1]-1];delete s.choices
  return reply('Pilihan '+pick[1]+' berisi '+brief(s.reorder)+'. Mau cek ulang harga dan stoknya sebelum pesan?')
 }
 if(s.reorder&&/^(?:cek ulang|iya|ya|boleh|oke)$/.test(t)){
  const items=s.reorder;delete s.reorder
  if(o)return reply('Sudah ada pesanan aktif. Mau menambahkan produk atau membuat pesanan baru?')
  if(items.some(x=>{const p=cat.products.find(p=>p.id===x.id);return !p||p.stok<x.qty||priceForQty(p.tiers||[],x.qty,p.hargaDasar)==null}))return reply('Ada produk yang belum tersedia sesuai jumlah sebelumnya. Mau saya bantu cari alternatif?')
  delete s.city;delete s.quoted;delete s.dormant;delete s.awaiting
  s.items=items;s.focus=items.at(-1).id
  return {reprice:true}
 }
 const budget=input.toLowerCase().match(/(?:budget|bujet|anggaran|dana|maksimal|maks)\s*(?:nya)?\s*(?:rp\.?\s*)?([\d.]+)\s*(rb|ribu|jt|juta|k)?\b/)
 const people=t.match(/\b(\d+)\s*(?:orang|org|pax)\b/)
 if(budget||people&&s.budget){
  const money=budget?Number(budget[1].replaceAll('.',''))*({rb:1000,ribu:1000,k:1000,jt:1e6,juta:1e6}[budget[2]]||1):s.budget
  if(!Number.isSafeInteger(money)||money<1)return reply('Berapa anggaran totalnya dalam rupiah?')
  if(!people){s.budget=money;return reply('Untuk berapa orang? Sebutkan misalnya “10 orang”.')}
  const n=Number(people[1]);delete s.budget
  if(n<1||n>9999)return reply('Boleh cek lagi jumlah orangnya?')
  delete s.choices
  const options=cat.products.filter(p=>p.stok>=n).map(p=>({p,c:priceForQty(p.tiers||[],n,p.hargaDasar)})).filter(x=>x.c>0&&x.c*n<=money).sort((a,b)=>b.c-a.c)
  if(!options.length)return reply('Belum ada pilihan satu produk per orang dalam anggaran itu. Apakah anggarannya bisa disesuaikan?')
  s.choices=options.slice(0,3).map(({p})=>[{id:p.id,qty:n}])
  const choices=options.slice(0,3).map(({p,c})=>p.nama+' × '+n+' = '+rp(c*n))
  if(options.length>1){
   const a=options[0],b=options.at(-1),k=Math.floor(n/2)
   const total=k*priceForQty(a.p.tiers||[],k,a.p.hargaDasar)+(n-k)*priceForQty(b.p.tiers||[],n-k,b.p.hargaDasar)
   if(k&&total>0&&total<=money&&a.p.hargaDasar&&b.p.hargaDasar){s.choices[2]=[{id:a.p.id,qty:k},{id:b.p.id,qty:n-k}];choices[2]=a.p.nama+' × '+k+' + '+b.p.nama+' × '+(n-k)+' = '+rp(total)}
  }
  return reply('Untuk '+n+' orang, satu produk per orang, pilihannya:\n'+choices.map((v,i)=>(i+1)+'. '+v).join('\n')+'\nBelum termasuk ongkir. Mana yang paling cocok? Balas “pilih 1” untuk pilihan pertama.','rekomendasi')
 }
 if(config.lessons?.[t]&&Object.hasOwn(config.lessons,t))return reply(config.lessons[t],'koreksi')
}
