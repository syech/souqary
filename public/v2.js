'use strict';
const storeGroups={
 transaksi:{transaksi:'Semua transaksi',retur:'Retur & pembatalan',invoice:'Invoice'},
 stok:{stok:'Daftar produk',mutasi:'Riwayat stok',opname:'Opname',exp:'Kedaluwarsa'},
 pembelian:{pembelian:'Pembelian',po:'Pesanan / PO',supplier:'Supplier',returPembelian:'Retur'},
 pelanggan:{pelanggan:'Pelanggan',grup:'Grup pelanggan',loyalitas:'Loyalitas'},
 arus:{arus:'Arus kas',shift:'Kas & shift',piutang:'Piutang',utang:'Utang supplier',rekening:'Rekening',gaji:'Gaji'},
 laporan:{laporan:'Keuangan',laporanProduk:'Produk',analisis:'Analisis',penjualanReport:'Penjualan',belanjaReport:'Pembelian',pegawaiReport:'Karyawan'},
 sesiWA:{sesiWA:'Percakapan',waOrders:'Pesanan',waTasks:'Perlu tindakan',waKnowledge:'Info toko',waPrefs:'Bot',waEval:'Evaluasi',outreach:'Promosi WA'},
 kampanye:{kampanye:'Kampanye',instagram:'Instagram',prospek:'Prospek PPIU'},
 pengaturan:{pengaturan:'Toko & perangkat',pemetaan:'Pembayaran',akses:'Pengguna',aktivitas:'Aktivitas',integrasi:'Integrasi',ekspor:'Ekspor data'}
}
const storeDialog=$('#storeDialog')
let storeKey='',storeSerial=0
const vDay=(v=new Date())=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Jakarta'}).format(new Date(v))
const vDate=v=>v?new Date(v).toLocaleDateString('id-ID',{day:'numeric',month:'short',year:'numeric',timeZone:'Asia/Jakarta'}):'—'
const vSum=(rows,fn)=>rows.reduce((a,x)=>a+fn(x),0)
const vBtn=(text,action,primary=false)=>{
 const b=document.createElement('button')
 b.className=primary?'sm':'sm ghost';b.type='button';b.textContent=text
 b.onclick=async()=>{try{await action()}catch(e){vError(e)}}
 return b
}
function vError(e){
 if(storeDialog.open)$('#vError').textContent=e.message
 else toast(e.message,'err')
}
async function vGet(url){
 const r=await j(url.startsWith('/')?url:'/api/store-v2/'+url)
 if(!r.ok)throw Error(r.data?.error||'Gagal memuat data')
 return r.data
}
async function vPost(data,url='/api/store-v2'){
 const r=await j(url,data,'POST')
 if(!r.ok)throw Error(r.data?.error||'Gagal menyimpan, periksa kembali data')
 return r.data
}
function vRefresh(msg='Data tersimpan'){
 storeDialog.close();toast(msg,'ok');route()
}
function vShow(title,body,buttons=[]){
 storeDialog.innerHTML='<div class="dashBar"><h3>'+esc(title)+'</h3><form method="dialog"><button class="sm ghost">Tutup</button></form></div>'+body+'<p role="alert" id="vError"></p><div class="vActions"></div>'
 storeDialog.querySelector('.vActions').append(...buttons)
 if(!storeDialog.open)storeDialog.showModal()
 vFit()
}
function vFit(){
 storeDialog.style.zoom=''
 if(!storeDialog.open)return
 const ratio=Math.min(1,(innerHeight-28)/storeDialog.offsetHeight,(innerWidth-18)/storeDialog.offsetWidth)
 if(ratio<1)storeDialog.style.zoom=ratio*.98
}
window.addEventListener('resize',vFit)
function vInfo(title,fields,buttons){
 vShow(title,'<dl>'+fields.map(([k,v])=>'<div><dt>'+esc(k)+'</dt><dd>'+esc(v??'—')+'</dd></div>').join('')+'</dl>',buttons)
}
function vForm(title,fields,save,action='Simpan'){
 const body=fields.map(([name,label,type,value,min=0,max=2147483647,optional=false])=>{
 const attrs=' name="'+name+'" '+(optional?'':'required')
 const control=Array.isArray(type)?'<select'+attrs+'>'+type.map(([key,text])=>'<option value="'+esc(String(key))+'" '+(String(key)===String(value)?'selected':'')+'>'+esc(String(text))+'</option>').join('')+'</select>':
 '<input'+attrs+' type="'+type+'" value="'+esc(String(value??''))+'" '+(type==='number'?'min="'+min+'" max="'+max+'"':'maxlength="150"')+'>'
 return '<label>'+esc(label)+control+'</label>'
 }).join('')
 vShow(title,'<form id="vForm">'+body+'<button>'+esc(action)+'</button></form>')
 const f=$('#vForm')
 f.onsubmit=async e=>{
  e.preventDefault()
  const b=f.querySelector('button')
  if(b.disabled)return
  b.disabled=true
  try{
    const data=Object.fromEntries(new FormData(f))
    for(const [key,,type] of fields)if(type==='number')data[key]=Number(data[key])
    await save(data)
  }catch(e){vError(e)}finally{b.disabled=false}
 }
 return f
}
const vOpts=rows=>rows.map(r=>[r.id,r.nama])
async function vAccounts(){return (await vGet('/api/rekening')).rekening}
function storeRoute(key){
 storeKey=key;storeSerial++;storeDialog.close()
 const alias={pelunasan:'piutang',pendanaan:'shift',pemasukan:'arus',pengeluaran:'arus'}
 const selected=alias[key]||key
 const group=Object.keys(storeGroups).find(g=>Object.hasOwn(storeGroups[g],selected))||key
 $$('.nav [data-nav]').forEach(a=>{
  const active=a.dataset.nav===(group==='sesiWA'&&!isOwner()?'kampanye':group);a.classList.toggle('active',active)
  if(active)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current')
 })
 $('.storeTabs')?.remove()
 const section=$('.seksi.on')
 if(!section)return
 const options=Object.entries(group==='sesiWA'&&!isOwner()?{outreach:'Promosi WA',...storeGroups.kampanye}:storeGroups[group]||{}).filter(([id])=>isOwner()||!OWNER_ROUTES.has(id))
 if(options.length>1){
  const tabs=document.createElement('div');tabs.className='storeTabs'
  tabs.innerHTML=options.map(([id,name])=>'<a href="#/'+id+'" class="'+(selected===id?'current':'')+'">'+name+'</a>').join('')
  section.firstElementChild.after(tabs)
 }
 if(section.id==='seksi-store'){
  section.querySelector('h2').textContent=options.find(([k])=>k===key)?.[1]||'Toko'
  $('#storeView').textContent='Memuat…'
 }
 if(key==='pelunasan')vAccounts().then(rows=>$('#payAccount').innerHTML=rows.map(r=>'<option value="'+r.id+'">'+esc(r.nama)+'</option>').join('')).catch(vError)
 requestFit()
}
function arrivalLabel(p){
 const latest=p.batches?.map(x=>x.masuk).sort().at(-1)
 return latest?'<small class="vArrival">Masuk '+vDate(latest)+'</small>':''
}
function vLink(label,route){return vBtn(label,()=>{storeDialog.close();location.hash='#/'+route})}
function vTable(headers,rows,buttons=[],filters=[],metrics=[]){
 const target=$('#storeView')
 target.innerHTML=(metrics.length?reportMetrics(metrics):'')+'<div class="vTools"><input type="search" placeholder="Cari di daftar" aria-label="Cari di daftar"></div><div class="vResults"></div>'
 const tools=target.querySelector('.vTools'),input=tools.firstChild,select=document.createElement('select')
 if(filters.length){
   select.setAttribute('aria-label','Filter')
   for(const item of ['Semua',...filters])select.add(new Option(item,item))
   tools.append(select)
 }
 tools.append(...buttons)
 const refresh=()=>{
  const data=rows.filter(r=>(!filters.length||select.value==='Semua'||select.value===r[2])&&r[0].join(' ').toLowerCase().includes(input.value.trim().toLowerCase()))
  const root=target.querySelector('.vResults')
  root.innerHTML=tblWrap('Daftar '+storeKey,'<table><thead><tr>'+headers.map(h=>'<th>'+esc(h)+'</th>').join('')+'<th>Detail</th></tr></thead><tbody>'+data.map(([cells])=>'<tr>'+cells.map(c=>'<td>'+esc(String(c??'—'))+'</td>').join('')+'<td><button class="sm ghost">Lihat</button></td></tr>').join('')+'</tbody></table>')+(data.length?'':'<div class="empty">Belum ada data yang sesuai.</div>')
  root.querySelectorAll('tbody tr').forEach((tr,i)=>tr.onclick=async()=>{
   try{const [values,fn]=data[i];if(fn)await fn();else vInfo(headers[0]+' · '+values[0],headers.map((k,j)=>[k,values[j]]))}
   catch(e){vError(e)}
  })
  requestFit()
 }
 select.onchange=input.oninput=refresh
 refresh()
}
async function vCustomer(c){
 const info=isOwner()?await vGet('/api/credit/'+c.id):null
 const pick=vBtn('Pilih di kasir',()=>{
   storeDialog.close();location.hash='#/kasir';pickCustomer(c)
 },true)
 vInfo(c.nama,[['WhatsApp',c.noWa],['Total belanja',money(c.totalBelanja)],['Terakhir belanja',vDate(c.terakhirBeli)],['Tag',c.tags.join(', ')||'—'],...(info?[['Sisa piutang POS',money(info.balance)],['Batas kredit',info.limit==null?'Tanpa batas':money(info.limit)]]:[])],[pick,...(info?[vBtn('Batas kredit',()=>creditForm(c,info))]:[])])
}
async function vSale(o,invoice=false){
 const history=(await vGet('returns')).filter(r=>r.target==='order#'+o.id)
 const text=buildReceiptTextClient(o,true)+history.map(r=>'\nRetur '+vDate(r.createdAt)+' · '+money(r.detail.refund)+' · '+r.detail.note).join('')+(history.length?'\nSetelah retur '+money(o.total-vSum(history,r=>r.detail.refund)):'')
 const buttons=[]
 if(o.status==='completed'&&!o.invoice&&!history.length)buttons.push(vBtn('Buat invoice',()=>vInfo('Konfirmasi invoice',[['Transaksi','#'+o.id],['Pelanggan',o.customer?.nama||'Umum'],['Total',money(o.total)]],[vBtn('Terbitkan',async()=>{
   const data=await vPost({},'/api/transaksi/'+o.id+'/invoice');o.invoice=data;route();vSale(o,true)
 },true)])))
 if(o.invoice&&!invoice)buttons.push(vBtn('Lihat invoice',()=>vSale(o,true)))
 if(o.status==='completed')buttons.push(vBtn('Cetak / PDF',()=>window.print()))
 if(o.status==='completed'&&!o.invoice&&!o.diskon&&(o.uangDibayar==null||o.uangDibayar>=o.total)){
  const lines=o.items.map(x=>({...x,left:x.qty-vSum(history.filter(r=>r.detail.itemId===x.id),r=>r.detail.qty)})).filter(x=>x.left>0)
  if(lines.length)buttons.push(vBtn('Retur barang',async()=>{
   const f=vForm('Retur #'+o.id,[
    ['item','Barang',lines.map(x=>[x.id,x.product.nama+' · '+x.left/(x.satuanFaktor||1)+' '+(x.satuanLabel||x.product.satuan)])],
    ['qty','Jumlah','number',1,1],
    ['condition','Kondisi',[['jual','Layak jual'],['rusak','Rusak · tidak masuk stok']]],
    ['exp','Kedaluwarsa bila ada','date','',0,0,true],
    ['rek','Sumber pengembalian',vOpts(await vAccounts())],
    ['note','Alasan','text']
   ],async d=>{
     await vPost({...d,itemId:+d.item,orderId:o.id,rekeningId:+d.rek,action:'return'})
     products=[];vRefresh('Retur tercatat')
   },'Simpan retur')
   const update=()=>{
     const l=lines[f.elements.item.selectedIndex],qty=f.elements.qty,unit=l.satuanFaktor||1
     qty.max=l.left/unit
     f.querySelector('button').textContent='Kembalikan '+money(Math.round(l.hargaTransaksi*(+qty.value*unit+l.qty-l.left)/l.qty)-Math.round(l.hargaTransaksi*(l.qty-l.left)/l.qty))
   }
   f.oninput=update;update()
  }))
 }
 if(o.status==='completed'&&o.debt)buttons.push(vBtn(o.debt.jumlah?'Pelunasan':'Riwayat bayar',()=>{storeDialog.close();debtReceipt(o.debt)}))
 else if(o.status==='completed'&&o.uangDibayar!=null&&o.uangDibayar<o.total)buttons.push(vLink('Cicilan','piutang'))
 if(o.status==='completed'&&o.customer?.noWa&&!history.length&&!o.debt?.pelunasans?.length)buttons.push(vBtn('Kirim struk WA',async()=>{
  if(!confirm('Antrekan struk #'+o.id+' untuk '+o.customer.nama+'?'))return
  const result=await vPost({},'/api/orders/'+o.id+'/kirim-wa')
  toast(result.already?'Struk sudah diantrekan atau terkirim':'Struk masuk antrean','ok')
 }))
 const title=invoice?o.invoice.nomor:'Transaksi #'+o.id
 vShow(title,'<pre class="pastReceipt vPrint">'+esc((o.status==='cancelled'?'BATAL · '+reason(o)+'\n':'')+(invoice?title+'\n':'')+(invoice?text.replace('Struk Pembelian','Referensi'):text)+'\nSumber: '+(o.source||o.channel)+(o.debt?'\n\nPEMBAYARAN TERKINI\n'+o.debt.pelunasans.map(x=>vDate(x.createdAt)+' · '+money(x.jumlah)).join('\n')+'\nSisa saat ini: '+money(o.debt.jumlah):''))+'</pre>',buttons)
}
async function vLedgerDetail(x){
 const match=x.catatan?.match(/BL-(\d+)/)
 if(match&&['purchase','utang'].includes(x.kategori)){
  const b=(await vGet('bills')).find(b=>b.id===Number(match[1]))
  if(b)return vBill(b)
 }
 if(x.orderId){const o=(await vGet('sales')).find(o=>o.id===x.orderId);if(o)return vSale(o)}
 vInfo('Bukti kas #'+x.id,[['Tanggal',vDate(x.tanggal)],['Keterangan',x.catatan],['Rekening',x.rekening?.nama??x.rekeningId],['Nominal',money(x.jumlah)]],x.kategori==='pelunasan'?[vLink('Riwayat piutang','piutang')]:[])
}
function vSession(s){
 vInfo('Sesi kas #'+s.id,[['Dibuka',new Date(s.mulai).toLocaleString('id-ID')],['Kas awal',money(s.awal)],['Kas seharusnya',money(s.harapan)],['Fisik',s.aktif?'—':money(s.fisik)],['Selisih',s.aktif?'—':money(s.fisik-s.harapan)],['Catatan',s.catatan]],s.aktif?[vBtn('Tutup kasir',()=>vForm('Tutup kasir · '+money(s.harapan),[['fisik','Uang fisik','number'],['note','Alasan jika selisih','text','',0,0,true]],async data=>{await vPost({...data,action:'close',id:s.id},isOwner()?'/api/store-v2':'/api/my-shift');vRefresh()}),true)]:[])
}
async function vSpend(action){
 const rows=await vAccounts()
 vForm(({expense:'Catat pengeluaran',salary:'Bayar gaji',withdraw:'Penarikan owner'})[action],[
 ['tanggal','Tanggal','date',vDay()],...(action==='expense'?[['category','Kategori',['Listrik','Sewa','Transportasi','Operasional','Kemasan','Internet','Lainnya'].map(n=>[n,n])]]:[]),
 ['note',action==='salary'?'Karyawan dan periode':'Keterangan','text'],['jumlah','Nominal (Rp)','number','',1],['a','Sumber dana',vOpts(rows)]],
 async d=>{await vPost({action,...d,note:(d.category?d.category+' · ':'')+d.note,rekeningId:+d.a});vRefresh()})
}
function vBill(b,page=0){
 const actions=[]
 if(!b.sisa)actions.push(vBtn('Retur supplier',async()=>vForm('Retur BL-'+b.id,[['line','Barang',b.rincian.map((l,i)=>[i,l.nama+' · '+money(l.harga)])],['qty','Jumlah','number',1,1],['rek','Rekening penerima',vOpts(await vAccounts())],['note','Alasan','text']],async d=>{
  await vPost({...d,action:'returnPurchase',id:b.id,pos:+d.line,rekeningId:+d.rek});products=[];vRefresh('Retur supplier tercatat')
 })))
 if(page)actions.push(vBtn('Sebelumnya',()=>vBill(b,page-1)))
 if((page+1)*3<b.rincian.length)actions.push(vBtn('Berikutnya',()=>vBill(b,page+1)))
 if(b.sisa)actions.push(vBtn('Bayar supplier',async()=>vForm('Bayar BL-'+b.id,[['jumlah','Nominal','number',b.sisa,1,b.sisa],['rek','Rekening',vOpts(await vAccounts())]],async d=>{await vPost({action:'payable',id:b.id,jumlah:d.jumlah,rekeningId:+d.rek});vRefresh()}),true))
 vInfo('Pembelian BL-'+b.id,[['Supplier',b.supplier],['Nota',b.nota||'—'],['Masuk',vDate(b.masuk)],...b.rincian.slice(page*3,page*3+3).map(x=>[x.nama,x.qty+' × '+money(x.harga)]),['Total',money(b.total)],['Sisa',money(b.sisa)],['Jatuh tempo',vDate(b.tempo)]],actions)
}
async function vProcure(mode='purchase',order=null,initial,recommended=1){
 const [vendors,items,accounts]=await Promise.all([vGet('suppliers'),vGet('/api/products'),vAccounts()])
 if(!vendors.length&&!order)return vInfo('Supplier belum ada',[['Langkah pertama','Tambahkan supplier beserta nomor WhatsApp.']],[vLink('Daftar supplier','supplier')])
 const lines=[],kode=crypto.randomUUID()
 let vendor=vendors[0]?.id
 const available=order?order.items.filter(x=>x.qty>x.diterima):items.filter(x=>x.aktif)
 function add(){
  if(!available.length)return vInfo('Penerimaan',[['Status','Tidak ada produk tersisa untuk diterima.']])
  const pick=id=>available.find(x=>x.id===+id)
  const first=pick(initial)||available.find(p=>!order||p.qty-p.diterima>vSum(lines.filter(x=>x.itemId===p.id),x=>x.qty))||available[0]
  const remaining=order?available.filter(p=>p.qty-p.diterima>vSum(lines.filter(x=>x.itemId===p.id),x=>x.qty)):available
  if(!remaining.length)return review()
  const fields=[['prod','Produk',vOpts(remaining),first.id],['qty','Jumlah · satuan dasar','number',initial?recommended:1,1],['harga','Harga beli per satuan','number','',1]]
  if(mode!=='po')fields.push(['exp','Kedaluwarsa (opsional)','date','',0,0,true])
  const f=vForm('Tambah barang',fields,d=>{
   const p=pick(d.prod)
   if(order&&!p.productId)throw Error('Produk PO belum terhubung ke katalog')
    if(order&&d.qty>p.qty-p.diterima-vSum(lines.filter(x=>x.itemId===p.id),x=>x.qty))throw Error('Jumlah melebihi sisa PO')
   lines.push({...d,productId:order?p.productId:p.id,itemId:order?p.id:null,nama:p.nama})
   initial=null;review(Math.floor((lines.length-1)/3))
  },'Tambahkan')
  const fill=()=>{
    const p=pick(f.elements.prod.value)
    f.elements.harga.value=(order?p.harga:p.hargaModal)||''
    if(order){
      const left=p.qty-p.diterima-vSum(lines.filter(x=>x.itemId===p.id),x=>x.qty)
      f.elements.qty.value=left;f.elements.qty.max=left
    }
  }
  f.elements.prod.onchange=fill;fill()
  if(lines.length)storeDialog.querySelector('.vActions').append(vBtn('Kembali ke daftar',()=>review()))
  if(order&&!lines.length)storeDialog.querySelector('.vActions').append(vBtn('Isi seluruh PO',()=>{
   if(available.some(p=>!p.harga||!p.productId))throw Error('Lengkapi harga dan produk PO terlebih dahulu.')
   for(const p of available)lines.push({productId:p.productId,itemId:p.id,nama:p.nama,harga:p.harga,qty:p.qty-p.diterima,exp:null})
   review()
  }))
 }
 function review(page=0){
  const total=vSum(lines,x=>x.harga*x.qty)
  vShow('Rincian · '+money(total),(order?'<b>'+esc(order.supplier)+'</b>':'<label>Supplier<select id="vVendor">'+vendors.map(s=>'<option value="'+s.id+'" '+(vendor===s.id?'selected':'')+'>'+esc(s.nama)+'</option>').join('')+'</select></label>')+'<div id="vLines"></div>')
  if(!order)$('#vVendor').onchange=e=>vendor=+e.target.value
  lines.slice(page*3,page*3+3).forEach((x,i)=>{
   const row=document.createElement('div');row.className='dashBar line'
   row.append(x.nama+' · '+x.qty+' × '+money(x.harga),vBtn('Ubah',()=>{
    const item=order?available.find(p=>p.id===x.itemId):null
    const max=item?item.qty-item.diterima-vSum(lines.filter(l=>l!==x&&l.itemId===x.itemId),l=>l.qty):2147483647
    vForm(x.nama,[['qty','Jumlah','number',x.qty,1,max],['harga','Harga beli per satuan','number',x.harga,1],...(mode==='po'?[]:[['exp','Kedaluwarsa (opsional)','date',x.exp||'',0,0,true]])],d=>{Object.assign(x,d);review(page)},'Simpan perubahan')
    storeDialog.querySelector('.vActions').append(vBtn('Kembali',()=>review(page)))
   }),vBtn('Hapus',()=>{lines.splice(page*3+i,1);review()}))
   $('#vLines').append(row)
  })
  const buttons=storeDialog.querySelector('.vActions')
  if(page)buttons.append(vBtn('Sebelum',()=>review(page-1)))
  if((page+1)*3<lines.length)buttons.append(vBtn('Berikut',()=>review(page+1)))
  if(!order||available.some(p=>p.qty-p.diterima>vSum(lines.filter(x=>x.itemId===p.id),x=>x.qty)))buttons.append(vBtn('+ Barang',add))
  if(!lines.length)return
  if(order&&vSum(lines,x=>x.qty)<vSum(available,p=>p.qty-p.diterima))buttons.prepend(vBtn('Isi semua sisa',()=>{
   if(available.some(p=>!p.harga||!p.productId))throw Error('Lengkapi harga dan produk PO terlebih dahulu.')
   for(const p of available){
    const qty=p.qty-p.diterima-vSum(lines.filter(x=>x.itemId===p.id),x=>x.qty)
    if(qty>0&&p.harga&&p.productId)lines.push({productId:p.productId,itemId:p.id,nama:p.nama,harga:p.harga,qty,exp:null})
   }
   review(page)
  }))
  const payload={action:mode,vendor,lines,kode,poId:order?.id}
  if(mode==='po'){
    buttons.append(vBtn('Buat PO',async()=>{if(payload.busy)return;payload.busy=true;try{await vPost({...payload,vendor});vRefresh()}finally{payload.busy=false}},true))
  }else buttons.append(vBtn('Pembayaran',()=>{
   vForm('Total '+money(total),[['masuk','Tanggal barang masuk','date',vDay()],['nota','Nomor nota (opsional)','text','',0,0,true],['rek','Rekening',vOpts(accounts)],['paid','Bayar sekarang · 0 untuk tempo','number',total,0,total],['tempo','Jatuh tempo jika belum lunas','date','',0,0,true]],async d=>{
    await vPost({...payload,...d,vendor,rekeningId:+d.rek});products=[];vRefresh('Barang masuk dan pembayaran tersimpan')
   },'Konfirmasi penerimaan')
   storeDialog.querySelector('.vActions').append(vBtn('Kembali',()=>review(page)))
  },true))
  vFit()
 }
 add()
}


async function vLoad(key){
 const serial=storeSerial
 if(['waOrders','waTasks','waKnowledge','waPrefs','waEval'].includes(key))return loadDesk(key,serial)
 if(key==='analisis')return renderInsights(serial)
 function show(...args){if(serial===storeSerial)vTable(...args)}
 if(['pelanggan','grup','loyalitas'].includes(key)){
  const people=await vGet('/api/customers')
  const tag=c=>c.tags.filter(t=>!t.startsWith('promo-')).join(', ')||'Umum'
  if(key==='grup'){
   const groups=[...new Set(people.map(tag))]
   return show(['Grup','Pelanggan','Total belanja'],groups.map(g=>{const a=people.filter(c=>tag(c)===g);return [[g,a.length,money(vSum(a,c=>c.totalBelanja))]]}))
  }
  return show(['Nama','WhatsApp','Grup','Belanja',key==='loyalitas'?'Poin estimasi':'Terakhir beli'],people.map(c=>[[c.nama,c.noWa,tag(c),money(c.totalBelanja),key==='loyalitas'?Math.floor(c.totalBelanja/10000):vDate(c.terakhirBeli)],()=>vCustomer(c)]),[vBtn('+ Pelanggan',()=>vForm('Pelanggan baru',[['nama','Nama','text'],['noWa','Nomor WA','tel']],async d=>{await vPost(d,'/api/customers');vRefresh()}),true)])
 }
 if(['transaksi','invoice','penjualanReport'].includes(key)){
  const [orders,history]=await Promise.all([vGet('sales'),vGet('returns')])
  return show(['Referensi','Tanggal','Pelanggan','Sumber','Total','Status'],orders.filter(o=>key!=='invoice'||o.invoice).map(o=>{
   const refunded=vSum(history.filter(r=>r.target==='order#'+o.id),r=>r.detail.refund)
   const state=refunded?'Retur':o.status==='cancelled'?'Batal':o.status!=='completed'?o.status:o.debt?o.debt.jumlah===0?'Lunas':o.debt.jumlah<o.total?'DP':'Utang':o.uangDibayar!=null&&o.uangDibayar<o.total?o.uangDibayar?'DP':'Utang':'Lunas'
   return [[key==='invoice'?o.invoice.nomor:'#'+o.id,vDate(o.tanggal),o.customer?.nama||'Umum',o.source,money(o.total-refunded),state],()=>vSale(o,key==='invoice'),state]
  }),[vLink('POS Kasir','kasir')],['Lunas','DP','Utang','Batal','Retur'])
 }
 if(key==='supplier'){
  const data=await vGet('suppliers')
  return show(['Supplier','WhatsApp','Alamat'],data.map(s=>[[s.nama,s.noWa,s.alamat]]),[vBtn('+ Supplier',()=>vForm('Supplier baru',[['nama','Supplier','text'],['noWa','WhatsApp','tel'],['alamat','Alamat (opsional)','text','',0,0,true]],async d=>{await vPost({action:'supplier',...d});vRefresh()}),true)])
 }
 if(key==='po'){
  const data=await vGet('/api/po')
  return show(['Nomor','Supplier','Kontak','Diterima','Status'],data.map(p=>{
   const status=p.status==='received'?'Selesai':p.status==='partial'?'Sebagian':'Dipesan'
   const qty=vSum(p.items,x=>x.qty)
   const rows=p.items.map(l=>[l.nama,l.qty+' × '+money(l.harga||0)+' · Sisa '+(p.status==='received'?0:l.qty-l.diterima)])
   function preview(i=0){
    const a=[]
    if(i)a.push(vBtn('Sebelumnya',()=>preview(i-1)))
    if(i+5<rows.length)a.push(vBtn('Berikut',()=>preview(i+5)))
    if(p.status!=='received')a.push(vBtn('Terima barang',()=>vProcure('purchase',p),true))
    if(p.kontak&&p.status==='pending')a.push(vBtn('Siapkan WA',()=>draftPO(p)))
    vInfo('PO #'+p.id+' · '+p.supplier,rows.slice(i,i+5),a)
   }
   return [['#'+p.id,p.supplier,p.kontak,(p.status==='received'?qty:vSum(p.items,x=>x.diterima))+' / '+qty,status],()=>preview(),status]
  }),[vBtn('+ Buat PO',()=>vProcure('po'),true),vLink('Supplier','supplier')],['Dipesan','Sebagian','Selesai'])
 }
 if(['pembelian','utang','belanjaReport'].includes(key)){
  const bills=await vGet('bills')
  return show(['Referensi','Supplier',key==='utang'?'Tempo':'Masuk','Total','Sisa'],bills.filter(b=>key!=='utang'||b.sisa).map(b=>[['BL-'+b.id,b.supplier,vDate(key==='utang'?b.tempo:b.masuk),money(b.total),money(b.sisa)],()=>vBill(b)]),[vBtn('+ Pembelian baru',()=>vProcure(),true),vLink('Pesanan / PO','po')])
 }
 if(key==='opname'){
  const data=await vGet('/api/products')
  return show(['Produk','Stok','Satuan'],data.map(p=>[[p.nama,p.stok,p.satuan],()=>vForm('Opname · '+p.nama,[['stok','Stok fisik','number',p.stok],['note','Alasan','text'],['exp','EXP jika ada tambahan','date','',0,0,true]],async d=>{await vPost({...d,id:p.id,before:p.stok,action:'opname'});products=[];vRefresh()})]))
 }
 if(key==='exp'||key==='mutasi'){
  const batches=await vGet('/api/batches?limit=5000')
  const rows=batches.filter(b=>key==='mutasi'||b.qty&&b.kadaluwarsa).sort((a,b)=>key==='mutasi'?b.id-a.id:a.kadaluwarsa.localeCompare(b.kadaluwarsa))
  return show(['Produk','Batch','Masuk','Sisa','EXP'],rows.map(b=>[[b.product.nama,b.kode,vDate(b.masuk),b.qty,vDate(b.kadaluwarsa)],()=>vInfo(b.product.nama,[['Batch',b.kode],['Sumber',b.sumber],['Masuk',vDate(b.masuk)],['Sisa',b.qty],['EXP',vDate(b.kadaluwarsa)]])]),[vLink('Penjualan','transaksi'),vLink('Riwayat pembelian','pembelian')])
 }
 if(key==='shift'){
  const [sessions,accounts]=await Promise.all([vGet('sessions'),vAccounts()])
  return show(['Mulai','Rekening','Awal','Seharusnya','Status'],sessions.map(s=>[[vDate(s.mulai),accounts.find(a=>a.id===s.rekeningId)?.nama,money(s.awal),money(s.harapan),s.aktif?'Buka':'Tutup'],()=>vSession(s)]),[vBtn('Buka kasir',()=>vForm('Buka kasir',[['rek','Laci / rekening',vOpts(accounts)],['awal','Uang fisik awal (Rp)','number','']],async d=>{await vPost({action:'open',rekeningId:+d.rek,awal:d.awal});vRefresh()}),true),vLink('Setoran owner','pendanaan'),vBtn('Penarikan',()=>vSpend('withdraw'))])
 }
 if(key==='arus'||key==='gaji'){
  const rows=(await vGet('ledger')).filter(x=>key!=='gaji'||x.kategori==='salary')
  const tg=x=>!x.kategori&&x.catatan?.startsWith('transfer ')?'Transfer':x.tipe==='income'?'Pemasukan':'Pengeluaran'
  const amount=t=>vSum(rows.filter(x=>tg(x)===t),x=>x.jumlah)
  const buttons=key==='gaji'?[vBtn('+ Bayar gaji',()=>vSpend('salary'),true)]:[vBtn('+ Pengeluaran',()=>vSpend('expense'),true),vLink('Pemasukan','pemasukan'),vLink('Pengeluaran','pengeluaran')]
  return show(['Tanggal','Keterangan','Rekening','Arus','Nominal'],rows.map(x=>[[vDate(x.tanggal),x.catatan,x.rekening?.nama,tg(x),money(x.jumlah)],()=>vLedgerDetail(x),tg(x)]),buttons,['Pemasukan','Pengeluaran','Transfer'],[['Total masuk',money(amount('Pemasukan'))],['Total keluar',money(amount('Pengeluaran'))],['Arus bersih',money(amount('Pemasukan')-amount('Pengeluaran'))]])
 }
 if(key==='pemetaan'){
  const [prefs,accounts]=await Promise.all([vGet('mapping'),vAccounts()])
  const methods=['tunai','transfer','qris','wa']
  const change=()=>vForm('Rekening pembayaran',methods.map(k=>[k,k==='wa'?'WA (data lama)':k.toUpperCase(),vOpts(accounts),prefs['REK_'+k]]),async d=>{
   await vPost({action:'mapping',...Object.fromEntries(methods.map(k=>[k,+d[k]]))});vRefresh()
  })
  return show(['Metode','Rekening tujuan'],methods.map(k=>[[k==='wa'?'WA (data lama)':k.toUpperCase(),accounts.find(a=>a.id==prefs['REK_'+k])?.nama||'Default · '+(accounts[0]?.nama||'—')],change]),[vBtn('Atur rekening',change,true)])
 }
 if(key==='ekspor')return show(['Data','Format'],[['Penjualan','sales'],['Penerimaan','bills'],['Arus kas','ledger'],['Produk','/api/products']].map(([title,key])=>[[title,'JSON'],()=>vInfo('Ekspor '+title,[['Isi','Data toko termasuk informasi transaksi. Simpan di tempat aman.']],[vBtn('Unduh JSON',async()=>{
  const data=await vGet(key)
  const a=document.createElement('a')
  a.href=URL.createObjectURL(new Blob([JSON.stringify(data)],{type:'application/json'}));a.download=title+'-'+vDay()+'.json';a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),5000)
 },true)])]))
 if(key==='akses')return show(['Pengguna','Peran'],(await vGet('staff')).map(s=>[[s.username,s.role]]),[vBtn('Buat staf',()=>{$('#pengaturanList').dataset.tab='Buat staff';location.hash='#/pengaturan'})])
 if(key==='aktivitas'||key==='pegawaiReport'){
  const logs=await vGet('audit')
  if(key==='pegawaiReport')return show(['Pengguna','Penjualan','Pembatalan'],[...new Set(logs.map(x=>x.staff.username))].map(n=>[[n,...['create_order','cancel_order'].map(a=>logs.filter(x=>x.aksi===a&&x.staff.username===n).length)]]))
  return show(['Tanggal','Petugas','Aktivitas','Referensi'],logs.map(l=>[[new Date(l.createdAt).toLocaleString('id-ID'),l.staff.username,l.aksi,l.target]]))
 }
 if(key==='sesiWA'){
  const sessions=await vGet('/api/wa-sessions')
  function detail(r){
   const act=async action=>{
    if(action==='end'&&!confirm('Akhiri percakapan dan kosongkan draf biasa? Pesanan terkonfirmasi dan log tetap tersimpan.'))return
    await vPost({peer:r.peer,action},'/api/wa-sessions')
    vRefresh('Sesi diperbarui')
   }
   vInfo('WhatsApp · '+r.peer.split('@')[0],[['Pesan terakhir',r.last.slice(0,350)],['Keranjang',r.summary||'Belum ada'],['Balasan manual','Gunakan WhatsApp pada perangkat toko.']],
    [vBtn('Riwayat',()=>chatPages(r.peer)),vBtn('Pesanan',()=>showCustomerOrders(r.peer)),vBtn(r.paused?'Aktifkan bot':'Ambil alih 30 menit',()=>act(r.paused?'resume':'pause'),true),vBtn('Akhiri sesi',()=>act('end'))])
  }
  return show(['Kontak WA','Waktu','Status','Pesan terakhir'],sessions.map(r=>[[r.peer.split('@')[0],new Date(r.updated).toLocaleString('id-ID'),r.paused?'Manual':r.review?'Perlu kasir':'Otomatis',r.last.slice(0,45)],()=>detail(r)]),[vBtn('Perbarui',route)])
 }
 if(key==='integrasi'){
  const d=await vGet('/api/operations')
  const [a,b,c]=await Promise.all(['/api/outreach?status=pending','/api/ig/content?status=pending','/api/ig/inbox?status=pending'].map(vGet))
  return show(['Layanan','Status','Keterangan'],[
   [['Server POS','Terhubung','Diperiksa '+new Date().toLocaleTimeString('id-ID')]],
   [['PostgreSQL',d.db,'Kueri berhasil']],
   [['WhatsApp',d.wa,d.pending+' tertahan · '+d.failed+' kiriman gagal'],()=>location.hash='#/sesiWA'],
   [['Backup teruji',d.backup?new Date(d.backup).toLocaleString('id-ID'):'Belum ada','Verifikasi pemulihan terakhir']],
   ...[a,b,c].map((r,i)=>[[['Promosi WA','Konten IG','Inbox IG'][i],r.items.length+' menunggu','Sisa kuota '+r.kuota?.sisa],()=>location.hash=i?'#/instagram':'#/outreach'])
  ],[vBtn('Periksa ulang',route)])
 }
 if(key==='kampanye'){
  const [a,b,c]=await Promise.all(['/api/outreach?status=pending','/api/ig/content?status=pending','/api/ig/inbox?status=pending'].map(vGet))
  return show(['Antrean','Menunggu','Sisa kuota'],[a,b,c].map((r,i)=>[[['WhatsApp','Konten IG','Inbox IG'][i],r.items.length,r.kuota?.sisa],()=>{location.hash=i?'#/instagram':'#/outreach'}]))
 }
}
for(const routes of Object.values(storeGroups))for(const key of Object.keys(routes)){
 if(LOADERS[key]&&!['transaksi','po'].includes(key))continue
 KAS_ALIAS[key]='store'
 if(!['pelanggan','grup','loyalitas','kampanye'].includes(key))OWNER_ROUTES.add(key)
 LOADERS[key]=()=>vLoad(key)
}
$('#pelunasanJumlah').closest('.field').insertAdjacentHTML('afterend','<label class="field">Rekening<select id="payAccount" required></select></label>')
const restock=vBtn('Catat pembelian',()=>vProcure(),true)
restock.dataset.gate='owner'
$('#gridToggle').before(restock)
const shiftLink=document.createElement('a')
shiftLink.href='#/shift';shiftLink.textContent='Kas & shift';
shiftLink.onclick=async e=>{
 if(isOwner())return
 e.preventDefault()
 try{
   const s=await vGet('/api/my-shift')
   if(s.occupied)return toast('Laci kas sedang digunakan petugas lain','err')
   if(s.aktif)return vSession(s)
   vForm('Buka kasir',[['awal','Kas fisik awal (Rp)','number']],async data=>{
     await vPost({...data,action:'open'},'/api/my-shift');vRefresh('Kasir dibuka')
   },'Buka kasir')
 }catch(err){vError(err)}
}
$('.cashHead').append(shiftLink)
async function storeDashboard(rep,rp){
 const [comparison,debts,bills]=await Promise.all([vGet('/api/reports?periode=day&n=2'),vGet('/api/piutang?status=aktif'),vGet('bills')])
 if(!isOwner()||storeKey!=='ringkasan'||!rep?.ok||!rp?.ok)return
 const s=rep.data.ringkasan
 const actions=Array.from($('#kpiWrap').querySelectorAll('.kpi')).map(c=>c.onclick)
 const list=[
 ['Omzet hari ini',money(s.omzet),'wallet',actions[0]],
 [s.estimasi?'Estimasi laba kotor':'Laba kotor',s.labaKotor==null?'—':money(s.labaKotor),'chart-column',()=>profitDetail(s)],
 ['Transaksi selesai',s.jumlahOrderSelesai,'receipt',actions[1]],
 ['Pengeluaran',money(s.pengeluaran),'wallet',vTodayExpenses],
 ['Kas masuk hari ini',money(s.masuk),'wallet',()=>todayIncome(s)],
 ['Piutang',money(vSum(debts,x=>x.jumlah)),'receipt','piutang'],
 ['Utang supplier',money(vSum(bills,x=>x.sisa)),'store','utang'],
 ['Stok rendah',rp.data.filter(p=>p.rendah).length,'package',actions[3]||'stok']]
 const cards=$('#kpiWrap .kpis')
 cards.replaceChildren(...list.map(([label,value,icon,go],i)=>{
  const b=vBtn('',()=>typeof go==='function'?go():location.hash='#/'+go)
  b.className='kpi ghost'+(i?'':' accent')
  b.innerHTML='<span class="label">'+retailIcon(icon)+label+'</span><strong>'+esc(String(value))+'</strong>'
  return b
 }))
 const old=$('#dashExtras')
 if(old)old.remove()
 const extra=document.createElement('div');extra.id='dashExtras'
 if(actions[2])extra.append(vBtn('Rekonsiliasi WA',actions[2]))
 const yesterday=comparison.perBucket.at(-2)?.omzet||0
 const change=yesterday?((s.omzet-yesterday)*100/yesterday).toLocaleString('id-ID',{maximumFractionDigits:1})+'%':'—'
 extra.prepend(vBtn('Omzet vs kemarin '+change,()=>vInfo('Penjualan hari ini',[['Kemarin',money(yesterday)],['Hari ini',money(s.omzet)],['Perubahan',money(s.omzet-yesterday)],['Rata-rata transaksi',s.jumlahOrderSelesai?money(Math.round(s.omzet/s.jumlahOrderSelesai)):'—']],[vLink('Penjualan','transaksi')])))
 extra.append(vLink('Analisis usaha','analisis'),vLink('Pesan WA','sesiWA'),vLink('Pemasaran','kampanye'))
 $('#insights').after(extra)
}
async function vTodayExpenses(){
 const list=(await vGet('ledger')).filter(x=>x.tipe==='expense'&&vDay(x.tanggal)===vDay()&&
   !['withdraw','retur_item'].includes(x.kategori)&&(x.kategori||!/^(transfer |pembatalan order#)/i.test(x.catatan||'')))
 function show(start=0){
  const actions=[vLink('Semua arus kas','arus'),vBtn('+ Pengeluaran',()=>vSpend('expense'),true)]
  if(start)actions.push(vBtn('Sebelumnya',()=>show(start-4)))
  if(list.length>start+4)actions.push(vBtn('Berikut',()=>show(start+4)))
  vInfo('Pengeluaran hari ini',list.slice(start,start+4).map(r=>[r.catatan||'Kas #'+r.id,money(r.jumlah)]).concat([['Total',money(vSum(list,x=>x.jumlah))]]),actions)
 }
 show()
}


function vHeader(){
 function icon(label,path,action){
  const b=vBtn('',action)
  b.title=label;b.setAttribute('aria-label',label)
  b.innerHTML='<svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round">'+path+'</svg>'
  return b
 }
 if(window.souqary&&isOwner())$('#sideUser').prepend(icon('Desktop · Ctrl ,','<rect x="2" y="3" width="20" height="14" rx="2"/><path d="M12 17v4m-5 0h10"/>',()=>window.souqary.options()))
 $('#sideUser').prepend(icon('Cari · Ctrl K','<circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/>',vSearch),
 icon('Perlu perhatian','<path d="M5 9a7 7 0 0 1 14 0c0 4 2 7 2 8H3c0-1 2-4 2-8M10 21h4"/>',async()=>{
   const list=await vGet('/api/products')
   const fields=[['Stok rendah',list.filter(x=>x.rendah).length],['Stok kedaluwarsa',list.filter(x=>x.expired).length+' produk']]
   const actions=[vLink('Produk','stok'),vLink('Antrean','kampanye')]
   if(isOwner()){
    const [po,bills,d,health]=await Promise.all([vGet('/api/po'),vGet('bills'),vGet('/api/piutang?status=aktif'),vGet('/api/operations')])
    const next=vDay(Date.now()+30*86400000)
    fields.push(['EXP dalam 30 hari',list.filter(p=>p.batches?.some(b=>b.qty>0&&b.kadaluwarsa&&vDay(b.kadaluwarsa)>=vDay()&&vDay(b.kadaluwarsa)<=next)).length+' produk'],['WhatsApp',health.wa])
    actions.push(vLink('Integrasi','integrasi'))
    fields.push(['PO terbuka',po.filter(x=>x.status!=='received').length],['Tagihan supplier jatuh tempo',bills.filter(x=>x.sisa&&x.tempo&&vDay(x.tempo)<=vDay()).length],['Piutang aktif',d.length])
    actions.push(vLink('PO','po'),vLink('Piutang','piutang'),vLink('Utang','utang'))
   }
   vInfo('Perlu perhatian',fields,actions)
 }))
}
async function vSearch(){
 const owner=isOwner()
 const [list,customers,sales,vendors]=await Promise.all([vGet('/api/products'),vGet('/api/customers'),owner?vGet('sales'):[],owner?vGet('suppliers'):[]])
 const targets=[
   ...$$('.nav a:not([hidden])').map(a=>[a.title,()=>{storeDialog.close();a.click()}]),
   ...list.map(p=>[p.nama+' · Produk',()=>{storeDialog.close();$('#stokSearch').value=p.nama;$('#stokFilter').value='all';$('#stokKat').value=$('#availability').value=$('#expiryFilter').value='';stokPage=1;if(storeKey==='stok')loadStok();else location.hash='#/stok'}]),
   ...customers.map(c=>[c.nama+' · '+c.noWa,()=>vCustomer(c)]),
   ...sales.map(s=>['#'+s.id+' · '+(s.invoice?.nomor||s.customer?.nama||'Penjualan'),()=>vSale(s,!!s.invoice)]),
   ...vendors.map(s=>[s.nama+' · Supplier',()=>vInfo(s.nama,[['WhatsApp',s.noWa],['Alamat',s.alamat]])])
 ]
 vShow('Cari di toko','<input type="search" id="vSearchField" aria-label="Cari di toko" placeholder="Produk, pelanggan, nomor transaksi…"><div id="vHits"></div>')
 const input=$('#vSearchField')
 function renderHits(start=0){
  const data=targets.filter(([title])=>title.toLowerCase().includes(input.value.trim().toLowerCase()))
  $('#vHits').replaceChildren(...data.slice(start,start+5).map(([title,fn])=>vBtn(title,fn)))
  const actions=storeDialog.querySelector('.vActions')
  actions.replaceChildren()
  if(start)actions.append(vBtn('Sebelumnya',()=>renderHits(start-5)))
  if(start+5<data.length)actions.append(vBtn('Berikut',()=>renderHits(start+5)))
  if(!data.length)$('#vHits').textContent='Tidak ditemukan'
  vFit()
 }
 input.oninput=()=>renderHits()
 input.focus();renderHits()
}
document.addEventListener('keydown',e=>{
 if(!staff||$('dialog[open]')||!$('#receiptWrap').hidden)return
 if(e.ctrlKey&&e.key.toLowerCase()==='k'){e.preventDefault();vSearch().catch(vError);return}
 if(storeKey!=='kasir')return
 const action={F1:()=>$('#kasirSearch').focus(),F3:()=>{if(innerWidth<=860)$('#seksi-kasir').classList.add('cartOnly');$('#custNama').focus()},F4:holdSale,F6:()=>$('#heldBtn').click()}[e.key]
 if(action){e.preventDefault();action()}
})
