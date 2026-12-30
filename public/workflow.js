'use strict'
// Shared customer lookup in the cart and checkout.
let knownCustomers=[], selectedCredit=null, lookupVersion=0, currentStaff
const choices=document.createElement('div')
choices.id='customerMatches'
choices.hidden=true
customerFields.append(choices)
function hideMatches(){choices.hidden=true;choices.replaceChildren()}
async function fetchCustomerList(){
 const owner=staff
 if(!owner)return []
 const list=await vGet('/api/customers')
 if(owner!==staff)return []
 currentStaff=owner;knownCustomers=list
 return list
}
async function checkCredit(){
 const number=normalizeNoWaClient($('#custNo').value)
 const version=++lookupVersion
 selectedCredit=null
 if(checkoutBox.open)updateKasirTotals()
 if(!number)return
 const customers=await fetchCustomerList()
 const person=customers.find(c=>normalizeNoWaClient(c.noWa)===number)
 if(!person||version!==lookupVersion)return
 const d=await vGet('/api/credit/'+person.id)
 if(version!==lookupVersion||number!==normalizeNoWaClient($('#custNo').value))return
 selectedCredit={...d,number}
 if(checkoutBox.open)updateKasirTotals()
}
function creditProblem(type,total,paid){
 return selectedCredit?.number===normalizeNoWaClient($('#custNo').value)&&selectedCredit.limit!=null&&selectedCredit.balance+total-(type==='dp'?paid||0:0)>selectedCredit.limit
}
function previewLimit(type,total,paid){
 const el=$('#creditPreview')
 el.hidden=type==='lunas'
 if(el.hidden)return
 const d=selectedCredit?.number===normalizeNoWaClient($('#custNo').value)?selectedCredit:null
 const due=Math.max(0,total-paid)
 const amount=(d?.balance||0)+due
 const over=d?.limit!=null&&amount>d.limit
 el.classList.toggle('limitExceeded',over)
 el.textContent=d?'Piutang sebelumnya '+money(d.balance)+' · Setelah transaksi '+money(amount)+(d.limit==null?'':' · Batas '+money(d.limit))+(over?' · Naikkan DP atau hubungi owner.':''):'Saldo lama diperiksa berdasarkan nomor WA yang terdaftar.'

}
function pickCustomer(person){
 $('#custNama').value=person.nama;$('#custNo').value=person.noWa
 $('#promoConsent').checked=person.tags.includes('promo-ya')
 sizeName();hideMatches();clearKasirErrors();updateKasirTotals()
 checkCredit().catch(vError)
}
let lookupTimer
for(const field of [$('#custNo'),$('#custNama')]){
 field.addEventListener('focus',()=>{fetchCustomerList().catch(vError)})
 field.addEventListener('input',()=>{
  hideMatches();clearTimeout(lookupTimer);lookupVersion++;selectedCredit=null
  const term=field.value.trim().toLowerCase()
  if(term.length<2)return
  lookupTimer=setTimeout(async()=>{
   try{
    const list=currentStaff===staff&&knownCustomers.length?knownCustomers:await fetchCustomerList()
    if(document.activeElement!==field||field.value.trim().toLowerCase()!==term)return
    const digits=term.replace(/\D/g,'').replace(/^(62|0)/,'')
    const matches=list.filter(c=>c.nama.toLowerCase().includes(term)||(digits.length>=2&&c.noWa.includes(digits)))
    for(const c of matches.slice(0,3)){
     const b=vBtn(c.nama+' · '+c.noWa,()=>pickCustomer(c))
     b.title=b.textContent;choices.append(b)
    }
    choices.hidden=!matches.length
    if(field.id==='custNo')await checkCredit()
   }catch(e){vError(e)}
  },150)
 })
 field.addEventListener('keydown',e=>{
  if(!choices.hidden&&e.key==='Escape'){e.preventDefault();hideMatches()}
  if(!choices.hidden&&e.key==='ArrowDown'){e.preventDefault();choices.firstElementChild.focus()}
 })
}
document.addEventListener('focusin',e=>{if(!customerFields.contains(e.target))hideMatches()})
document.addEventListener('pointerdown',e=>{if(!customerFields.contains(e.target))hideMatches()})
$('#custNama').placeholder='Cari nama'
$('#kasirSearch').title='F1 Cari produk · F2 Bayar · F3 Pelanggan · F4 Tunda · F6 Ditunda'
$('#heldBtn').title='Lihat transaksi ditunda (F6)'
$('#holdBtn').title='Tunda transaksi (F4)'
$('#payOpen').addEventListener('click',()=>{hideMatches();checkCredit().catch(vError)})
checkoutBox.addEventListener('close',hideMatches)
checkoutBox.addEventListener('keydown',e=>{
 if(e.key==='Enter'&&!e.repeat&&e.target.id==='uangDibayar'&&!$('#go').disabled&&!savingOrder){e.preventDefault();$('#go').click()}
})
function creditForm(c,info){
 const f=vForm('Batas kredit · '+c.nama,[['amount','Rupiah · kosong tanpa batas, 0 untuk menolak utang baru','number',info.limit??'',0,2147483647,true]],async()=>{
  const raw=f.elements.amount.value
  await vPost({limit:raw===''?null:Number(raw)},'/api/credit/'+c.id)
  selectedCredit=null
  vRefresh('Batas kredit diperbarui')
 })
}
function draftPO(p){
 const text=['Pesanan pembelian #'+p.id,'Yth. '+p.supplier,...p.items.map(x=>x.nama+' × '+x.qty+' @ '+money(x.harga||0)),'Total '+money(vSum(p.items,x=>x.qty*x.harga)),'Mohon konfirmasi harga dan ketersediaan.'].join('\n')
 const link=receiptWaLinkClient(p.kontak,text)
 if(!link)throw Error('Periksa nomor WhatsApp supplier.')
 window.open(link,'_blank','noopener,noreferrer')
}
function profitDetail(s){
 const title=s.estimasi||s.belumTerpilah?'Estimasi laba operasi':'Laba operasi'
 const expense=()=>vInfo('Arus kas periode terpilih',[
 ['Kas masuk',money(s.masuk)],['Kas keluar',money(s.keluar)],['Perubahan kas',money(s.arusBersih)],['Pengeluaran belum terpilah',money(s.belumTerpilah)],
 ['Catatan','Transfer internal dikecualikan. Pembelian stok masuk arus kas, biaya barang diakui lewat HPP.']
 ],[vBtn('Laba rugi',()=>profitDetail(s)),vLink('Buku kas','arus')])
 vInfo('Laba rugi periode terpilih',[
 ['Penjualan setelah retur',money(s.omzet)],['Harga pokok (HPP)',s.hpp==null?'Modal belum lengkap':money(s.hpp)],
 ['Laba kotor',s.labaKotor==null?'—':money(s.labaKotor)],['Operasional & gaji',money(s.beban)],
 [title,s.labaOperasi==null?'—':money(s.labaOperasi)],
 ...(s.estimasi?[['Modal lama','Sebagian menggunakan modal katalog.']]:[]),
 ...(s.belumTerpilah?[['Belum dikurangkan',money(s.belumTerpilah)+' belum terpilah']]:[])
 ],[vBtn('Arus kas',expense,true),vLink('Analisis','analisis')])
}
let insightView='margin',intervalDays=30,coverDays=14,insightVersion=0
async function renderInsights(serial){
 const version=++insightVersion
 const data=await vGet('/api/insights?days='+intervalDays+'&cover='+coverDays)
 if(serial!==storeSerial||version!==insightVersion)return
 const items=data.items, sold=items.filter(p=>p.qty>0)
 function selector(name,options,value,change){
  const el=document.createElement('select');el.setAttribute('aria-label',name)
  for(const [key,label] of options)el.add(new Option(label,key))
  el.value=value;el.onchange=()=>{change(el.value);renderInsights(serial).catch(vError)}
  return el
 }
 const buttons=[selector('Analisis',[['margin','Margin produk'],['buy','Saran stok'],['slow','Produk lambat'],['people','Pelanggan']],insightView,v=>insightView=v),
 selector('Periode',[30,60,90].map(d=>[d,d+' hari']),intervalDays,v=>intervalDays=+v)]
 const price=n=>n==null?'—':money(n)
 const margin=p=>p.margin==null?'—':p.margin.toFixed(1).replace('.',',')+'%'
 const idle=p=>p.idle==null?'Belum terjual':p.idle+' hari'
 const detail=p=>vInfo(p.nama,[
  ['Terjual · '+intervalDays+' hari',p.qty+' '+p.satuan],['Stok layak jual',p.stock+' '+p.satuan],
  ['Kedaluwarsa terdekat',vDate(p.next)],['Tidak terjual',idle(p)],
  ['Laba produk',price(p.profit)+(p.estimated?' · estimasi':'')],['Margin',margin(p)],
  ['Saran untuk '+coverDays+' hari',p.buy+' '+p.satuan+' · rata-rata '+(p.qty/intervalDays).toFixed(2)+'/hari']
 ],[vBtn('Catat pembelian',()=>vProcure('purchase',null,p.id,p.buy||1),true),vLink('Riwayat stok','mutasi')])
 if(insightView==='people'){
  const rows=data.people.sort((a,b)=>b.sales-a.sales)
  return vTable(['Pelanggan','Transaksi','Belanja','Rata-rata','Terakhir beli'],rows.map(c=>[[c.name,c.count,money(c.sales),c.count?money(Math.round(c.sales/c.count)):'—',c.idle+' hari lalu'],async()=>{
   const person=(await vGet('/api/customers')).find(x=>x.id===c.id)
   if(person)await vCustomer(person)
  }]),buttons)
 }
 if(insightView==='slow'){
  const rows=items.filter(p=>p.active&&p.stock>0&&!p.qty).sort((a,b)=>b.stock*b.modal-a.stock*a.modal)
  return vTable(['Tanpa penjualan','Stok','Nilai modal','Terakhir terjual','EXP terdekat'],rows.map(p=>[[p.nama,p.stock,p.modal==null?'—':money(p.stock*p.modal),idle(p),vDate(p.next)],()=>detail(p)]),buttons)
 }
 if(insightView==='buy'){
  buttons.push(selector('Target persediaan',[7,14,30].map(d=>[d,'Target '+d+' hari']),coverDays,v=>coverDays=+v))
  const rows=items.filter(p=>p.active).sort((a,b)=>b.buy-a.buy||a.stock-b.stock)
  return vTable(['Produk','Stok jual','Terjual','Perkiraan habis','Saran beli'],rows.map(p=>[[p.nama,p.stock,p.qty,p.remaining==null?'Data kurang':p.remaining+' hari',p.buy+' '+p.satuan],()=>detail(p)]),buttons)
 }
 buttons.push(vBtn('Cara hitung',()=>vInfo('Margin produk',[['Omzet barang','Sesudah retur, sebelum diskon transaksi dan ongkir.'],['HPP','Jumlah terjual × modal saat penjualan. Tanda ≈ memakai modal katalog.'],['Margin','Laba kotor barang dibagi omzet barang.']])))
 return vTable(['Produk','Terjual','Omzet barang','Laba kotor','Margin'],sold.sort((a,b)=>(b.profit??-Infinity)-(a.profit??-Infinity)).map(p=>[[p.nama,p.qty,money(p.sales),(p.estimated&&p.profit!=null?'≈ ':'')+price(p.profit),margin(p)],()=>detail(p)]),buttons)
}
async function todayIncome(s){
 const rows=(await vGet('ledger')).filter(l=>l.tipe==='income'&&vDay(l.tanggal)===vDay()&&l.kategori!=='transfer'&&(l.kategori||!/^transfer /i.test(l.catatan||'')))
 function page(n){
  const actions=[vLink('Arus kas','arus')]
  if(n)actions.push(vBtn('Sebelumnya',()=>page(n-1)))
  if((n+1)*4<rows.length)actions.push(vBtn('Berikut',()=>page(n+1)))
  vShow('Kas masuk hari ini · '+money(s.masuk),'<div id="incomeList"></div>',actions)
  for(const row of rows.slice(n*4,n*4+4)){
   const b=vBtn((row.catatan||'Kas #'+row.id)+' · '+money(row.jumlah),()=>vLedgerDetail(row))
   $('#incomeList').append(b)
  }
  vFit()
 }
 page(0)
}
function sizeName(){
 const el=$('#custNama')
 el.toggleAttribute('data-long',el.value.length>18)
 if(!CSS.supports('field-sizing','content')&&el.clientWidth){
  el.style.height='auto'
  el.style.height=el.scrollHeight+2+'px'
 }
}
$('#custNama').addEventListener('input',sizeName)
$('#custNama').addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();$('#custNo').focus()}})
$('#custNama').addEventListener('blur',sizeName)
new ResizeObserver(sizeName).observe(customerFields)

