'use strict'
const deskPath='/api/wa-desk'
const deskInfo={
 waKnowledge:[
 ['Profil & jam buka',['shop','Nama dan profil'],['hours','Jam operasional'],['address','Alamat dan tautan peta']],
 ['Pengiriman',['delivery','Wilayah, tarif dan kurir'],['schedule','Ketentuan jadwal'],['gift','Hadiah dan kartu']],
 ['Kebijakan',['returns','Retur'],['credit','DP dan utang'],['wholesale','Grosir']],
 ['Tanya jawab',['faq','Satu baris per pertanyaan · pertanyaan | jawaban']]
 ],
 waPrefs:[
 ['Balasan otomatis',['bot','Bot DM'],['ai','AI untuk maksud dan jawaban'],['greeting','Salam pembuka']],
 ['Pembayaran terverifikasi',['bank','Bank, nomor rekening, pemilik'],['qris','Nama merchant dan petunjuk QRIS'],['cash','Ketentuan tunai'],['cod','Wilayah COD']]
 ]
}
function deskEdit(title,fields,cfg){
 const form=fields.map(([k,label])=>{
  const v=cfg[k]||''
  const input=['bot','ai'].includes(k)?'<select name="'+k+'"><option value="aktif">Aktif</option><option value="nonaktif" '+(v==='nonaktif'?'selected':'')+'>Nonaktif</option></select>':'<textarea rows="2" maxlength="'+(k==='faq'?900:250)+'" name="'+k+'">'+esc(v)+'</textarea>'
  return '<label>'+label+input+'</label>'
 }).join('')
 const save=async()=>{
  const fields=Object.fromEntries(new FormData($('#waEdit')))
  if('bank' in fields&&!confirm('Semua metode yang diisi akan ditawarkan kepada pelanggan. Apakah informasi sudah diverifikasi?'))return
  await vPost({action:'config',fields},deskPath);vRefresh('Pengaturan tersimpan')
 }
 vShow(title,'<form id="waEdit">'+form+'</form><small>Informasi ini dapat dibaca pelanggan. Kosongkan pilihan yang tidak tersedia.</small>',[vBtn('Simpan',save,true)])
 const fit=()=>{for(const t of storeDialog.querySelectorAll('textarea')){t.style.height='auto';t.style.height=t.scrollHeight+4+'px'}vFit()}
 $('#waEdit').oninput=fit;fit()
}
async function chatPages(peer,page=0){
 const data=await vGet(deskPath+'/messages?peer='+encodeURIComponent(peer)+'&page='+page)
 const chunks=data.rows.flatMap(m=>Array.from(m.teks.matchAll(/[\s\S]{1,270}/gu),x=>({...m,teks:x[0]})))
 function show(index){
  const buttons=[]
  if(index>0)buttons.push(vBtn('←',()=>show(index-1)))
  else if((page+1)*4<data.total)buttons.push(vBtn('Lebih lama',()=>chatPages(peer,page+1)))
  if(index+2<chunks.length)buttons.push(vBtn('→',()=>show(index+1)))
  else if(page)buttons.push(vBtn('Lebih baru',()=>chatPages(peer,page-1)))
  buttons.push(vBtn('Pesanan',()=>showCustomerOrders(peer)))
  const body=chunks.slice(index,index+2).map(m=>'<article class="waBubble '+(m.arah==='in'?'':'waAnswer')+'"><small>'+esc(m.arah==='in'?'Pelanggan':'Bot · '+(m.aturan||'bantuan'))+' · '+esc(new Date(m.waktu).toLocaleString('id-ID'))+'</small><p>'+esc(m.teks)+'</p></article>').join('')
  vShow('Riwayat · '+peer.split('@')[0],body||'Belum ada pesan',buttons)
 }
 show(Math.max(0,chunks.length-2))
}
const refWA=o=>({id:o.id,peer:o.peer,rev:o.rev})
const waLabel=o=>'#'+o.id+' · '+(o.recipient||o.peer.split('@')[0])
async function showCustomerOrders(peer){
 const rows=(await vGet(deskPath)).orders.filter(x=>x.peer===peer).reverse()
 function show(i){
  const buttons=rows.slice(i,i+3).map(o=>vBtn(waLabel(o)+' · '+o.status,()=>deskOrder(o)))
  if(i)buttons.push(vBtn('Sebelumnya',()=>show(i-3)))
  if(i+3<rows.length)buttons.push(vBtn('Berikut',()=>show(i+3)))
  buttons.push(vBtn('Riwayat',()=>chatPages(peer)))
  vShow('Pesanan pelanggan',rows.length?'Pilih pesanan':'Belum ada pesanan',buttons)
 }
 show(0)
}
function deskOrder(o){
 const actions=[vBtn('Percakapan',()=>chatPages(o.peer))]
 if(o.status!=='batal'&&o.status!=='selesai')actions.push(vBtn('Ubah rincian',()=>{
  const states=o.saleId?['diproses','dikirim','selesai']:['draf','tinjau','tinjau perubahan','minta batal','siap kasir','batal']
  vForm(waLabel(o),[
   ['status','Tahap',states.map(x=>[x,x]),o.status],
   ['recipient','Penerima','text',o.recipient,0,0,true],['phone','WA penerima','tel',o.phone,0,0,true],
   ['address','Alamat','text',o.address,0,0,true],['date','Jadwal','date',o.date,0,0,true],
   ['time','Waktu','text',o.time,0,0,true],['card','Ucapan','text',o.card,0,0,true],
   ['hidePrice','Nota penerima',[['ya','Tanpa harga'],['tidak','Biasa']],o.hidePrice?'ya':'tidak']
  ],async fields=>{
   if(fields.status==='batal'&&!confirm('Batalkan draf WhatsApp ini?'))return
   await vPost({action:'update',ref:refWA(o),fields},deskPath);vRefresh('Pesanan diperbarui')
  })
 }))
 if(o.status==='siap kasir'&&!o.saleId)actions.push(vBtn('Proses ke kasir',()=>deskCart(o),true))
 if(o.saleId)actions.push(vBtn('Transaksi #'+o.saleId,async()=>vSale((await vGet('sales')).find(x=>x.id===o.saleId))))
 if(o.hidePrice||o.gift)actions.push(vBtn('Nota hadiah',async()=>{
  const products=await vGet('/api/products')
  const text=['Bawazier','Untuk '+(o.recipient||'penerima'),...o.items.map(i=>i.qty+' × '+(products.find(p=>p.id===i.id)?.nama||'Produk #'+i.id)),o.card||''].join('\n')
  vShow('Nota tanpa harga','<pre class="pastReceipt vPrint">'+esc(text)+'</pre>',[vBtn('Cetak / PDF',()=>window.print()),vBtn('Kembali',()=>deskOrder(o))])
 }))
 const fields=[['Pemesan',o.peer.split('@')[0]],['Status',o.status],['Pesanan',o.quote],['Penerima',o.recipient],['WA penerima',o.phone],['Tujuan',o.address||o.fulfillment],['Jadwal',[o.date,o.time].filter(Boolean).join(' ')],['Pembayaran',o.payment||o.preference||'Belum diverifikasi'],['Ucapan',o.card]]
 vInfo(waLabel(o),fields.filter(x=>x[1]),actions)
}
async function deskQR(){
 const {image}=await vGet(deskPath+'/qris')
 const save=async()=>{
  const file=$('#waFile').files[0]
  if(!file||file.size>65536||!['image/png','image/jpeg'].includes(file.type))throw Error('Pilih PNG atau JPG maksimal 64 KB')
  const reader=new FileReader()
  const value=await new Promise((resolve,reject)=>{
   reader.onload=()=>resolve(reader.result);reader.onerror=reject;reader.readAsDataURL(file)
  })
  const preview=new Image()
  preview.src=value
  await preview.decode()
  if(!confirm('Kode QRIS sudah dicek dan nama merchant sesuai?'))return
  await vPost({action:'qris',fields:{image:value}},deskPath);vRefresh('QRIS tersimpan')
 }
 const buttons=[vBtn('Simpan',save,true)]
 if(image)buttons.unshift(vBtn('Hapus',async()=>{
  if(confirm('Hapus gambar QRIS toko?')){
   await vPost({action:'qris',fields:{image:''}},deskPath);vRefresh('QRIS dihapus')
  }
 }))
 vShow('QRIS toko','<p>Bagikan secara manual setelah total dikonfirmasi. Periksa mutasi sebelum menandai lunas.</p>'+
  (image?'<a download="QRIS-toko" href="'+esc(image)+'"><img style="display:block;max-width:100%;height:30vh;object-fit:contain" src="'+esc(image)+'">Unduh QRIS</a>':'')+
  '<label>Gambar merchant · PNG atau JPG hingga 64 KB<input type="file" id="waFile" accept="image/png,image/jpeg"></label>',buttons)
}
async function loadDesk(key,serial){
 const data=await vGet(deskPath)
 if(serial!==storeSerial)return
 const refresh=vBtn('Perbarui',route)
 if(deskInfo[key])return vTable(['Bagian','Pengaturan'],deskInfo[key].map(([title,...fields])=>[[title,fields.map(([k,l])=>l+' · '+(['bot','ai'].includes(k)?data.config[k]:data.config[k]?'Diisi':'Kosong')).join(' / ')],()=>deskEdit(title,fields,data.config)]),key==='waPrefs'?[vBtn('Gambar QRIS',deskQR)]:[])
 if(key==='waEval'){
  const summary=(types)=>vSum(data.metrics.filter(m=>types.includes(m.aturan)),m=>m._count)
  return vTable(['Jalur respons · 7 hari','Status','Pesan'],data.metrics.map(m=>[[m.aturan||'Bantuan',({delivered:'Terkirim',manual:'Manual',pending:'Menunggu',buffer:'Dikumpulkan',merged:'Digabung',sending:'Mengirim'})[m.status]||m.status,m._count]]),[vBtn('Nilai jawaban',()=>reviews(),true),refresh],[],[['Pesan masuk',vSum(data.metrics,m=>m._count)],['AI',summary(['llm','ai-intent'])],['Klarifikasi',summary(['klarifikasi'])],['Untuk kasir',summary(['kasir'])]])
 }
 const actions=[refresh]
 const rows=data.orders.filter(o=>key==='waOrders'||['tinjau','tinjau perubahan','minta batal','siap kasir'].includes(o.status)).map(o=>[[waLabel(o),o.peer.split('@')[0],o.date||'—',o.status,o.payment||'—'],()=>deskOrder(o)])
 if(key==='waTasks'){
  const sessions=await vGet('/api/wa-sessions')
  for(const r of sessions.filter(x=>x.review||x.paused))rows.push([['Percakapan',r.peer.split('@')[0],'—',r.paused?'Manual':'Perlu admin','—'],()=>chatPages(r.peer)])
  if(serial!==storeSerial)return
 }
 vTable(['Pesanan','Pemesan','Jadwal','Tahap','Pembayaran'],rows,actions)
}
let waRef=null
function waCartRef(){return waRef}
function setWaDraft(ref){
 waRef=ref
 $('#saleSource').disabled=!!ref
 $('#waRelease')?.remove()
 if(ref){
  const b=vBtn('WA #'+ref.id+' · Lepas',()=>{
   if(!confirm('Keluarkan draf dari keranjang? Pesanan tetap tersedia di WhatsApp.'))return
   $('#items').replaceChildren();setWaDraft(null);$('#saleSource').value='Toko';updateItemsUI()
  })
  b.id='waRelease';$('#holdBtn').before(b)
 }
}
async function deskCart(o){
 if($('#items').children.length||waRef||!$('#receiptWrap').hidden)throw Error('Selesaikan atau tunda keranjang kasir lebih dulu.')
 await muatKatalogKasir()
 for(const line of o.items){
  const p=products.find(x=>x.id===line.id)
  if(!p||!p.aktif||(p.sellable??p.stok)<line.qty)throw Error('Stok tidak cukup atau produk tidak aktif.')
 }
 if(!confirm('Periksa ulang jadwal, harga, ongkir dan pembayaran. Gunakan kontak pemesan untuk struk.'))return
 storeDialog.close()
 location.hash='#/kasir'
 $('#custNama').value=$('#custNo').value=$('#uangDibayar').value=''
 $('#promoConsent').checked=false
 $('#otype').value='retail';$('#payType').value='lunas';$('#metodeBayar').value='tunai'
 $('#ongkir').value=$('#diskon').value='0'
 for(const line of o.items){
  tambahProdukKeOrder(line.id)
  const row=$('#items .orderrow[data-pid="'+line.id+'"]')
  row.querySelector('.q').value=line.qty
  updateRow(row)
 }
 $('#saleSource').value='WhatsApp';setWaDraft(refWA(o));updateItemsUI()
}
function reviewMessage(row,i=0){
 const pages=('Pelanggan\n'+row.teksMasuk+'\n\nBot\n'+row.balas).match(/[\s\S]{1,300}/gu)
 const buttons=[]
 if(i)buttons.push(vBtn('←',()=>reviewMessage(row,i-1)))
 if(i+1<pages.length)buttons.push(vBtn('→',()=>reviewMessage(row,i+1)))
 buttons.push(vBtn('Nilai & koreksi',()=>reviewForm(row),true))
 vShow('Pesan #'+row.id+' · '+(row.aturan||'Bantuan')+' · '+(i+1)+'/'+pages.length,'<p style="white-space:pre-wrap;overflow-wrap:anywhere">'+esc(pages[i])+'</p>',buttons)
}
function reviewForm(row){
 const rating=row.rating||'Belum dinilai'
 const form='<label>Penilaian<select id="waScore">'+['Belum dinilai','Bagus','Kurang'].map(t=>'<option '+(rating===t?'selected':'')+'>'+t+'</option>').join('')+'</select></label>'+
 '<label>Koreksi jawaban<textarea id="waCorrection" maxlength="220" rows="3">'+esc(row.correction||'')+'</textarea></label>'+
 '<label><input type="checkbox" id="waTest" '+(row.test?'checked':'')+'> Jadikan skenario uji lokal</label><br>'+
 '<label><input type="checkbox" id="waPublish" '+(row.publish?'checked':'')+'> Publikasikan sebagai FAQ untuk pertanyaan yang sama</label><p>Hanya untuk informasi umum. Hindari data pribadi dan rincian transaksi.</p>'
 vShow('Penilaian #'+row.id,form,[vBtn('Kembali',()=>reviewMessage(row)),vBtn('Simpan',async()=>{
  const fields={rating:$('#waScore').value,correction:$('#waCorrection').value,test:$('#waTest').checked,publish:$('#waPublish').checked}
  if(fields.publish&&!confirm('Jawaban ini akan dibaca pelanggan lain. Apakah sudah benar, bersifat umum dan bebas data pribadi?'))return
  await vPost({action:'review',ref:{id:row.id},fields},deskPath)
  storeDialog.close();toast('Penilaian disimpan','ok');await reviews()
 },true)])
 const t=$('#waCorrection')
 t.oninput=()=>{t.style.height='auto';t.style.height=t.scrollHeight+6+'px';vFit()}
 t.oninput()
}
async function reviews(page=0){
 const {rows,count}=await vGet(deskPath+'/reviews?page='+page)
 if(storeKey!=='waEval')return
 const buttons=[vBtn('Statistik',route)]
 if(page)buttons.push(vBtn('Lebih baru',()=>reviews(page-1)))
 if((page+1)*20<count)buttons.push(vBtn('Lebih lama',()=>reviews(page+1)))
 vTable(['Pesan','Pertanyaan','Jalur','Waktu proses','Penilaian'],rows.map(r=>[['#'+r.id,r.teksMasuk.slice(0,34),r.provider||r.aturan||'Bantuan',r.ms==null?'—':r.ms+' ms',r.rating||'Belum dinilai'],()=>reviewMessage(r)]),buttons)
}

