'use strict';
function retailIcon(name){
  return '<svg aria-hidden="true" class="retailIcon" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"><use href="/retail-icons.svg#'+name+'"/></svg>';
}

function productArt(p){
let c=['#693620','#ab6428','#502734','#87542c','#206358','#723849','#375975','#975825','#c17c19','#303732','#667339','#b45219'][p.id%12],k=['kurma','coklat','herbal','parfum','ihram','oleh-oleh'].indexOf(p.kategoriDasar)
return `<svg aria-hidden="true" class="art" viewBox="0 0 100 80" style="background:${c}16"><ellipse cx="51" cy="71" rx="31" ry="4" fill="#213226" opacity=".1"/><g fill="${c}">${k===0||k===5?`<path d="M26 10h48l-4 52 4 8H26l4-8Z"/><path d="M28 15h44" stroke="#fff8"/><rect x="31" y="38" width="38" height="24" rx="5" fill="#f6deac"/>${Array.from({length:8},(_,i)=>`<ellipse cx="${36+i%4*9}" cy="${44+(i>>2)*11}" rx="4" ry="5" fill="${i%2?c:'#854525'}"/>`).join('')}`:k===1?'<g transform="rotate(-12 50 40)"><rect x="29" y="8" width="42" height="62" rx="3"/><path fill="#e2bd74" d="M29 12h42v4H29zm0 44h42v10H29z"/><path fill="#462517" d="M36 43h28v10H36z"/></g>':k===4?'<rect x="20" y="29" width="60" height="39" rx="7" fill="#fff" stroke="#c5c9bf"/><rect x="24" y="17" width="52" height="31" rx="6" fill="#fafbf9" stroke="#ccc"/><path d="M40 17h20v51H40z"/>':'<rect x="39" y="6" width="22" height="17" rx="3" fill="#31352f"/><rect x="36" y="19" width="28" height="6" fill="#dcb471"/><rect x="28" y="24" width="44" height="46" rx="9"/><rect x="32" y="31" width="36" height="27" rx="3" fill="#fff2"/>'}</g><text x="50" y="${k===2||k===3?49:33}" text-anchor="middle" font-family="Georgia" font-size="14" fill="#fff2ca">B</text></svg>`}

$('#dashView').onchange=()=>{
  $('#seksi-ringkasan').dataset.view=$('#dashView').value;
  requestFit();
};
$('#mobileMenu').addEventListener('click',requestFit);
$('#sidebarToggle').addEventListener('click',requestFit);
// Dashboard: the trend shows completed sales, independently of cash received.
async function loadTrend(){
  const period=$('#trendPeriod').value;
  const r=await j('/api/trend?period='+period);
  if(period!==$('#trendPeriod').value)return;
  const box=$('#trend');
  if(!r.ok || !Array.isArray(r.data)){box.textContent='Tren belum tersedia';return}
  const top=Math.max(1,...r.data.map(d=>d.total));
  const points=r.data.map(({total},i)=>[10+i*100,126-110*total/top]);
  const line=points.map(p=>p.join(',')).join(' ');
  box.innerHTML='<output></output><svg viewBox="0 0 620 140" preserveAspectRatio="none" aria-hidden="true">'+
    '<path d="M0 20H620M0 72H620M0 126H620" stroke="#dfe6df" stroke-dasharray="4 4"/>'+
    '<polygon points="10,132 '+line+' 610,132" fill="#e0f2e9"/><polyline points="'+line+'" fill="none" stroke="#176549" stroke-width="3"/>'+
    points.map(([x,y])=>'<circle cx="'+x+'" cy="'+y+'" r="4" fill="#176549"/>').join('')+'</svg>'+
    '<div class="dashBar">'+r.data.map(d=>'<button class="sm ghost" title="'+money(d.total)+'">'+esc(d.label)+'</button>').join('')+'</div>';
  const show=i=>{box.querySelector('output').textContent=r.data[i].label+' · '+money(r.data[i].total)};
  box.querySelectorAll('button').forEach((b,i)=>{b.onclick=b.onfocus=b.onmouseenter=()=>show(i)});
  show(6);
}
$('#trendPeriod').onchange=loadTrend;
function reportMetrics(entries){
  return '<div class="metrics">'+entries.map(([name,value])=>'<div><span>'+esc(name)+'</span><strong>'+esc(String(value))+'</strong></div>').join('')+'</div>';
}
function productRank(p){return [p.nama,p.qty+' terjual',money(p.omzet)]}
function stockRank(p){return [p.nama,'Sisa',p.stok+' '+(p.satuan||'unit')]}
function rankList(title,rows,empty,link=''){
  return '<article class="card ranking"><div class="dashBar"><h3>'+esc(title)+'</h3>'+link+'</div><div class="rankRows">'+
    (rows.map(([label,qty,value])=>'<div><span>'+esc(label)+'</span><small>'+esc(qty)+'</small><b>'+esc(value)+'</b></div>').join('')||esc(empty))+'</div></article>';
}
function detail(title,html,rekon=false){
  $('#detailTitle').textContent=title;
  $('#detailBody').innerHTML=html;
  $('#rekonWrap').hidden=!rekon;
  $('#dashDetail').showModal();
  requestFit();
}
function reason(o){return o.catatan?.trim()||'Alasan tidak dicatat'}
function transactionRows(target,orders){
  target.innerHTML=orders.map(o=>'<button type="button" class="ghost dashBar saleRow"><span>#'+o.id+' · '+esc(o.customer?.nama||'Umum')+'</span>'+
    (o.status==='cancelled'?'<b class="cancelled">Batal · '+esc(reason(o))+'</b>':'<b>'+money(o.total)+'</b>')+'</button>').join('')||'Belum ada transaksi';
  target.querySelectorAll('button').forEach((btn,i)=>btn.onclick=()=>{
    const o=orders[i];
    detail('Transaksi #'+o.id,'<pre class="pastReceipt"></pre>');
    $('.pastReceipt').textContent=(o.status==='cancelled'?'DIBATALKAN · '+reason(o)+'\n\n':'')+buildReceiptTextClient(o,true);
  });
}
function dashboardActions({rep,rp,outq,igq,cPend}){
  function queue(ig,status){
    if(ig){
      $('#igst').value=status;
      $('#igPanel').value=status==='pending'&&!cPend?'inbox':'content';
      $('#igPanel').onchange();
    }else $('#ost').value=status;
    location.hash=ig?'#/instagram':'#/outreach';
  }
  function quota(ig,q){
    detail('Kuota '+(ig?'Instagram':'WhatsApp')+' hari ini',reportMetrics([['Batas harian',q.cap],['Terpakai',q.terpakai],['Tersisa',q.sisa]])+'<button id="seeQueue">Lihat pengiriman</button>');
    $('#seeQueue').onclick=()=>{$('#dashDetail').close();queue(ig,'sent')};
  }
  function low(){
    $('#stokSearch').value=$('#stokKat').value=$('#expiryFilter').value='';
    $('#stokFilter').value='all';
    $('#availability').value='low';
    stokPage=1;
    location.hash='#/stok';
  }
  async function today(){
    const n=rep.data.ringkasan.jumlahOrder;
    const r=n?await j('/api/orders?limit='+n):{ok:true,data:[]};
    if(!r.ok)return toast('Gagal memuat transaksi');
    detail('Pesanan hari ini','<div id="todayRows"></div>');
    const date=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Jakarta'});
    transactionRows($('#todayRows'),r.data.filter(o=>date.format(new Date(o.tanggal))===rep.data.perBucket[0]?.key));
    paginate($('#todayRows'),[...$('#todayRows').children],5);
  }
  const actions={
    'Omzet hari':['wallet',()=>{$('#rper').value='day';$('#rn').value='1';laporanPage=1;location.hash='#/laporan'}],
    'Order hari':['receipt',today],
    'Order macet':['clock',()=>detail('Rekonsiliasi WhatsApp','',true)],
    'Stok rendah':['package',low],
    'Outreach menunggu':['messages-square',()=>queue(false,'pending')],
    'IG menunggu':['send',()=>queue(true,'pending')],
    'Kuota WA hari':['circle-check',()=>quota(false,outq)],
    'Kuota IG hari':['circle-check',()=>quota(true,igq)]
  };
  $$('#kpiWrap .kpi').forEach(c=>{
    const [icon,go]=actions[c.querySelector('.label').textContent];
    c.insertAdjacentHTML('afterbegin',retailIcon(icon));
    if(c.querySelector('a'))return;
    c.setAttribute('role','button');c.tabIndex=0;c.onclick=go;
    c.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();go()}};
  });
  $('#insights').innerHTML='';
  if(!isOwner())return;
  if(rep?.ok)$('#insights').innerHTML=rankList('Omzet produk tertinggi hari ini',rep.data.topProducts.slice(0,3).map(productRank),'Belum ada penjualan','<a href="#/laporanProduk">Laporan →</a>');
  if(rp?.ok){
    const rows=rp.data.filter(p=>p.rendah).sort((a,b)=>a.stok-b.stok).slice(0,3);
    $('#insights').insertAdjacentHTML('beforeend',rankList('Perlu isi ulang',rows.map(stockRank),'Stok mencukupi','<a id="lowLink" href="#/stok">Lihat stok →</a>'));
    $('#lowLink').onclick=low;
  }
}
async function loadDashboardPanels(){
  loadTrend();
  const [orders,debts]=await Promise.all([j('/api/orders?limit=4'),j('/api/piutang?status=aktif')]);
  if(orders.ok)transactionRows($('#recent'),orders.data);else $('#recent').textContent='Gagal memuat transaksi';
  if(debts.ok)$('#debtSummary').textContent='Piutang '+money(debts.data.reduce((sum,p)=>sum+p.jumlah,0))+' →';
}

// Checkout retains the existing price tiers, unit handling and receipt queue.
let currentTotal=0;
function paymentIssue(){
  const type=$('#payType').value, value=parseUang($('#uangDibayar').value);
  if(currentTotal<0)return 'Periksa diskon';
  const customer=bacaPelanggan(type!=='lunas'||$('#promoConsent').checked);
  if(customer.errors.length)return customer.errors[0].msg;
  if(type==='dp'&&(!value||value>=currentTotal))return 'DP harus lebih dari nol dan kurang dari total';
  if(type!=='lunas'&&typeof creditProblem==='function'&&creditProblem(type,currentTotal,value))return 'Batas kredit terlampaui'
  if(type==='utang'&&!currentTotal)return 'Total harus lebih dari nol';
  if(type==='lunas'&&$('#metodeBayar').value==='tunai'&&(value==null||value<currentTotal))return value==null?'Masukkan nominal atau pilih Uang pas':'Masih kurang '+money(currentTotal-value)+' · Pilih DP untuk bayar sebagian';
  return '';
}
function updatePayment(total,valid){
  currentTotal=total;
  $('#payOpen').disabled=!valid||savingOrder;
  $('#payOpen').textContent='Bayar · '+money(total)+'   F2';
  $('#holdBtn').disabled=!$('#items').children.length||savingOrder;
  $('#mobileCart').textContent=$('#seksi-kasir').classList.contains('cartOnly')?'Produk':'Keranjang ('+$('#items').children.length+')';
  const type=$('#payType').value, cash=$('#metodeBayar').value==='tunai';
  $('#metodeBayar').parentElement.hidden=type==='utang';
  $('label[for="uangDibayar"]').textContent=type==='dp'?'Uang muka (DP)':'Uang diterima';
  if(!savingOrder)$('#go').textContent=type==='utang'?'Catat utang':type==='dp'?'Simpan DP dan sisa tagihan':'Simpan pembayaran';
  $('#kasirpay').hidden=type==='utang'||(!cash&&type==='lunas');
  $('#quickpay').hidden=type!=='lunas'||!cash;
  $('#paySum').textContent=money(total);
  const paid=type==='utang'?0:parseUang($('#uangDibayar').value)||0;
  const issue=paymentIssue();
  if(typeof previewLimit==='function')previewLimit(type,total,paid)
  $('#payStatus').dataset.state=issue?'info':type==='lunas'?'paid':'due';
  $('#payStatus').textContent=issue||(type!=='lunas'?'Sisa tagihan '+money(total-paid):cash?'Kembalian '+money(paid-total):'Pastikan pembayaran diterima.');
}
const checkoutBox=$('#checkout');
// Keep the dialog visible when a resize switches the mobile cart panel.
$('#seksi-kasir').append(checkoutBox);
$('.payChoices').append($('#metodeBayar').parentElement);
const customerFields=$('.kasircust'), customerHome=customerFields.parentElement;
function placeCustomer(){
  const target=$('#payType').value!=='lunas'||bacaPelanggan($('#promoConsent').checked).errors.length?$('#payCustomer'):customerHome;
  target.append(customerFields);
}
checkoutBox.addEventListener('close',()=>customerHome.append(customerFields));
customerFields.addEventListener('input',()=>{if(checkoutBox.open)updateKasirTotals()});
$('#payOpen').onclick=()=>{
  clearKasirErrors();
  placeCustomer();
  updateKasirTotals();
  const amounts=new Set([currentTotal,...[10000,50000,100000].map(d=>(Math.floor(currentTotal/d)+1)*d)]);
  $('#quickpay').innerHTML=[...amounts].map((a,i)=>'<button class="sm ghost" data-uang="'+a+'">'+(i?money(a):'Uang pas')+'</button>').join('');
  checkoutBox.showModal();
  if(!$('#kasirpay').hidden)$('#uangDibayar').focus();
};
$('#closePay').onclick=()=>checkoutBox.close();
$('#payType').onchange=()=>{
  $('#uangDibayar').value='';
  placeCustomer();
  updateKasirTotals();
};
$('#custNo').addEventListener('input',()=>$('#promoConsent').checked=false);
$('#mobileCart').onclick=()=>{$('#seksi-kasir').classList.toggle('cartOnly');updateKasirTotals()};
document.addEventListener('keydown',e=>{
  if(!$('#seksi-kasir.on')||$('dialog[open]')||!$('#receiptWrap').hidden)return;
  if(e.key==='F2'){e.preventDefault();if(innerWidth<=860)$('#seksi-kasir').classList.add('cartOnly');$('#payOpen').click()}
  if(e.key==='/'&&!e.target.matches('input,select,textarea')){e.preventDefault();$('#kasirSearch').focus()}
});

// Store held orders only for this tab. Keep DOM rows with their original event listeners.
const heldSales=[];
const heldFields=['saleSource','custNama','custNo','otype','diskon','ongkir','metodeBayar','payType','uangDibayar'];
function holdSale(){
  if(savingOrder||!$('#items').children.length)return;
  const fields=Object.fromEntries(heldFields.map(k=>[k,$('#'+k).value]));
  heldSales.push({fields,wa:waCartRef(),rows:[...$('#items').children],promo:$('#promoConsent').checked,total:currentTotal});
  setWaDraft(null)
  $('#items').replaceChildren();
  $('#custNama').value=$('#custNo').value=$('#uangDibayar').value='';
  $('#diskon').value=$('#ongkir').value='0';
  $('#saleSource').value='Toko';$('#otype').value='retail';$('#payType').value='lunas';$('#metodeBayar').value='tunai';
  $('#promoConsent').checked=false;
  $('#heldBtn').textContent='Ditunda ('+heldSales.length+')';
  clearKasirErrors();updateItemsUI();
}
$('#holdBtn').onclick=holdSale;
const heldDialog=document.createElement('dialog');
document.body.append(heldDialog);
function showHeld(start=0){
  if(savingOrder)return;
  heldDialog.innerHTML='<div class="dashBar"><h3>Ditunda di tab ini</h3><button class="sm ghost">Tutup</button></div>'+
    '<p>'+(heldSales.length?'Pilih untuk melanjutkan. Keranjang sekarang akan ditunda.':'Belum ada transaksi ditunda.')+'</p>';
  heldDialog.querySelector('button').onclick=()=>heldDialog.close();
  heldSales.slice(start,start+5).forEach(({fields,wa,rows,promo,total},i)=>{
    const b=document.createElement('button');b.textContent=(fields.custNama||'Umum')+' · '+money(total);
    b.onclick=()=>{
      holdSale();heldSales.splice(start+i,1);
      $('#items').replaceChildren(...rows);
      heldFields.forEach(k=>$('#'+k).value=fields[k]);$('#promoConsent').checked=promo;
      $('#heldBtn').textContent='Ditunda ('+heldSales.length+')';
      setWaDraft(wa);rows.forEach(updateRow);updateItemsUI();heldDialog.close();
    };
    heldDialog.append(b);
  });
  for(const next of [start-5,start+5])if(next>=0&&next<heldSales.length){
    const b=document.createElement('button');b.textContent=next<start?'Kembali':'Berikutnya';b.onclick=()=>showHeld(next);heldDialog.append(b);
  }
  if(!heldDialog.open)heldDialog.showModal();
}
$('#heldBtn').onclick=()=>showHeld();
window.addEventListener('beforeunload',e=>{if(heldSales.length){e.preventDefault();e.returnValue=true}});
$('#debtState').onchange=loadPiutang;
function debtReceipt(p){
  const d=document.createElement('dialog');
  d.innerHTML='<div class="dashBar"><h3>Piutang #'+p.id+'</h3><button class="sm ghost">Tutup</button></div>'+
    '<div class="receipt-body" style="max-height:60dvh"><b>'+esc(p.nama)+'</b><p>'+esc(p.catatan)+'</p><p>Tagihan awal '+money(p.total)+'</p>'+
    p.pelunasans.map(x=>'<p>'+new Date(x.createdAt).toLocaleString('id-ID')+' · '+money(x.jumlah)+'</p>').join('')+
    '<strong>Sisa '+money(p.jumlah)+'</strong></div>';
  document.body.append(d);
  d.querySelector('button').onclick=()=>d.close();
  if(p.jumlah>0)d.append(vBtn('Catat pembayaran',async()=>{
    d.close()
    const accounts=await vAccounts()
    vForm('Sisa '+money(p.jumlah),[['jumlah','Bayar sekarang','number',p.jumlah,1,p.jumlah],['rek','Rekening',vOpts(accounts)],['catatan','Catatan (opsional)','text','',0,0,true]],async data=>{
      await vPost({...data,rekeningId:+data.rek},'/api/piutang/'+p.id+'/pelunasan')
      vRefresh('Pembayaran tercatat')
    })
  },true))
  d.onclose=()=>d.remove();
  d.showModal();
}
let gridProducts=false;
function batchFields(p){
  const batches=p?.batches||[];
  $('#batchLabel').hidden=!p||!batches.length;
  $('#expLabel').hidden=!!p&&!batches.length;
  $('#newExpLabel').hidden=!p;
  $('#newExp').value='';
  $('#npBatch').replaceChildren(...batches.map(b=>new Option(b.kode+' · '+b.qty,b.id)));
  $('#npBatch').onchange=()=>{
    $('#npExp').value=batches.find(b=>String(b.id)===$('#npBatch').value)?.kadaluwarsa?.slice(0,10)||'';
  };
  $('#npBatch').onchange();
}
function filterStock(p,mode){
  const stock=p.sellable??p.stok;
  return !mode || (mode==='low'?p.rendah:mode==='empty'?stock<=0:stock>0);
}
$('#availability').onchange=()=>{stokPage=1;loadStok()};
const filtersBox=document.createElement('dialog');
filtersBox.innerHTML='<h3>Filter produk</h3>';
for(const [source,id] of [['availability','cashStock'],['expiryFilter','cashExpiry']]){
  const select=$('#'+source).cloneNode(true);
  select.id=id;
  select.onchange=()=>{kasirPage=1;renderKasirProducts()};
  filtersBox.append(select);
}
filtersBox.insertAdjacentHTML('beforeend','<button class="ghost">Reset</button><button>Tampilkan hasil</button>');
filtersBox.querySelector('button').onclick=()=>{
  $('#cashStock').value=$('#cashExpiry').value=$('#kasirKat').value='';
  $('#kasirSort').value='nama';kasirPage=1;renderKasirProducts();
};
filtersBox.lastChild.onclick=()=>filtersBox.close();
document.body.append(filtersBox);
$('#cashFilters').onclick=()=>filtersBox.showModal();
function matchExpiry(p,mode=$('#expiryFilter').value){
  switch(mode){
    case 'soon':return p.next&&Date.parse(p.next)-Date.parse(p.today)<=30*86400000;
    case 'expired':return p.expired>0;
    case 'none':return !p.next&&!p.expired;
    default:return true;
  }
}
function expiryBadge(p){
  return (p.next?'<small class="dateTag">EXP '+esc(p.next)+'</small>':'')+
    (p.expired?'<small class="dateTag warn">'+p.expired+' kedaluwarsa</small>':'');
}
function renderStockGrid(el,rows,own){
  const grid=document.createElement('div');
  grid.className='stockCards';
  const actions=[...el.querySelectorAll('tr')].slice(1);
  rows.forEach((p,i)=>{
    const c=document.createElement('article');
    c.className='card';
    c.innerHTML='<small>'+esc(p.kategoriDasar)+'</small><h3>'+esc(p.nama)+'</h3><b>'+money(priceOf(p,1))+'</b> · Stok '+p.stok+' '+esc(p.satuan)+expiryBadge(p);
    if(own){
      const bar=document.createElement('div');bar.className='dashBar';
      bar.append(...actions[i].querySelectorAll('button'));c.append(bar);
    }
    grid.append(c);
  });
  el.querySelector('.tablewrap').replaceWith(grid);
}
$('#expiryFilter').onchange=()=>{stokPage=1;loadStok()};
$('#gridToggle').onclick=()=>{
  gridProducts=!gridProducts;$('#gridToggle').textContent=gridProducts?'Tabel':'Grid';stokPage=1;loadStok();
};
$('#mobileMenu').onclick=()=>$('#app').classList.toggle('menuOpen');
for(const group of $$('.nav details')){
  group.addEventListener('toggle',()=>{
    if(group.open)for(const other of $$('.nav details'))if(other!==group)other.open=false;
    requestFit();
  });
}
$('.nav').addEventListener('click',e=>{if(e.target.closest('a'))$('#app').classList.remove('menuOpen')});

// Keep the original value for saving, including all pages of long messages.
let frame;
function pageEditor(source){
  if(source.hidden)return;
  source.hidden=true;
  const editor=document.createElement('textarea');
  editor.className='visibleText';
  editor.setAttribute('aria-label',source.getAttribute('aria-label')||'Daftar agen');
  editor.placeholder=source.placeholder;
  const nav=document.createElement('div');
  nav.className='pager';
  source.after(editor,nav);
  let pages=[],index=0;
  function split(){
    pages=[''];
    for(const char of source.value){
      const last=pages.at(-1);
      if(last.length>=220 || (last.match(/\n/g)||[]).length>=6)pages.push('');
      pages[pages.length-1]+=char;
    }
  }
  function show(next){
    index=Math.min(next,pages.length-1);
    editor.value=pages[index];
    nav.replaceChildren();
    if(pages.length>1){
      for(const [text,to] of [['‹',index-1],[(index+1)+' / '+pages.length,index],['›',index+1]]){
        const b=document.createElement('button');
        b.type='button';b.className='ghost sm';b.textContent=text;
        b.disabled=to===index||to<0||to>=pages.length;
        b.onclick=()=>show(to);nav.append(b);
      }
    }
    requestFit();
  }
  editor.oninput=()=>{
    pages[index]=editor.value;
    source.value=pages.join('');
    if(editor.value.length>240||editor.value.split('\n').length>8){
      const cursor=pages.slice(0,index).join('').length+editor.selectionStart;
      split();
      let offset=0,next=0;
      while(next<pages.length-1&&offset+pages[next].length<cursor)offset+=pages[next++].length;
      show(next);editor.setSelectionRange(cursor-offset,cursor-offset);
    }
    requestFit();
  };
  source.addEventListener('refreshText',()=>{split();show(0)});
  split();show(0);
}

function settingsPanels(){
  const root=$('#pengaturanList');
  const tabs=document.createElement('div');
  tabs.className='toolbar panelTabs';
  const panels=[];
  for(const node of [...root.children]){
    if(node.matches('p.label')){
      const panel=document.createElement('article');
      panel.className='card';
      const b=document.createElement('button');
      b.className='sm ghost';b.textContent=node.querySelector('b').textContent;
      b.onclick=()=>{
        panels.forEach(p=>p.hidden=p!==panel);
        for(const tab of tabs.children)tab.classList.toggle('ghost',tab!==b);
        root.dataset.tab=b.textContent;
      };
      panels.push(panel);tabs.append(b);
    }
    panels.at(-1).append(node);
  }
  root.replaceChildren(tabs,...panels);
  ([...tabs.children].find(b=>b.textContent===root.dataset.tab)||tabs.firstChild).click();
}
$('#igPanel').onchange=()=>{
  $('#igc').hidden=$('#igPanel').value!=='content';
  $('#igi').hidden=!$('#igc').hidden;
};
$('#igPanel').onchange();
pageEditor($('#prospimp'));

// Paginate actual elements, retaining their listeners, form values and role gates.
function paginate(container,rows,limit){
  if(!container)return;
  let start=0;
  const prior=container.nextElementSibling;
  if(prior?.classList.contains('autoPages')){
    if(+prior.dataset.limit===limit)return;
    start=+prior.dataset.start;
    prior.remove();
    rows.forEach(r=>r.hidden=false);
  }
  if(rows.length<=limit)return;
  const pager=document.createElement('div');pager.className='pager autoPages';
  container.after(pager);
  function show(page){
    pager.dataset.start=page*limit;
    pager.dataset.limit=limit;
    rows.forEach((r,i)=>r.hidden=Math.floor(i/limit)!==page);
    pager.replaceChildren();
    const pages=Math.ceil(rows.length/limit);
    for(let i=0;i<pages;i++){
      if(Math.abs(i-page)>2&&i!==0&&i!==pages-1)continue;
      const b=document.createElement('button');b.type='button';
      b.className='pagenum'+(i===page?' on':'');b.textContent=i+1;
      b.onclick=()=>show(i);pager.append(b);
    }
  }
  show(Math.floor(start/limit));
}
function requestFit(){
  cancelAnimationFrame(frame);frame=requestAnimationFrame(fitScreen);
}
function fitScreen(){
  const section=$('.seksi.on');
  if(!section)return;
  const compact=innerWidth<=860;
  if(section.id==='seksi-ringkasan')section.dataset.view=isOwner()?$('#dashView').value:'other';
  const limit=compact?3:Math.max(4,Math.floor((innerHeight-360)/60));
  if(!section.matches('#seksi-stok,#seksi-kasir')){
    for(const t of section.querySelectorAll('table')){
      if(t.closest('.receipt')||t.closest('.tablewrap')?.nextElementSibling?.querySelector('[data-lpage]'))continue;
      const labels=[...t.querySelectorAll('thead th')].map(th=>th.textContent);
      const rows=[...t.querySelectorAll('tbody>tr')];
      const draft=!!t.querySelector('.draftcell');
      t.classList.toggle('recordTable',labels.length>4||draft);
      for(const row of rows) [...row.cells].forEach((c,i)=>c.dataset.caption=labels[i]||'');
      paginate(t.closest('.tablewrap')||t,rows,draft?1:compact&&labels.length>4?2:limit);
      t.querySelectorAll('.draftcell textarea:not(.visibleText):not([hidden])').forEach(pageEditor);
    }
    for(const list of section.querySelectorAll('#rekonWrap>.card')){
      const cards=[...list.children].filter(c=>c.matches('div,article')&&!c.matches('.pager,.toolbar,.tablewrap'));
      paginate(list.lastElementChild?.classList.contains('autoPages')?list.lastElementChild.previousElementSibling:list.lastElementChild,cards,compact?1:3);
    }
  }
  for(const list of section.querySelectorAll('.rankRows')){
    paginate(list,[...list.children],compact?2:innerHeight<800?3:5);
  }
  const main=$('#main');
  if(compact&&section.id==='seksi-stok')section.querySelectorAll('tbody>tr').forEach(row=>{
    const labels=['Produk','Kategori','Stok','Harga','Modal','Nilai','Status',''];
    [...row.children].forEach((cell,i)=>cell.dataset.caption=isOwner()?labels[i]:['Produk','Stok','Harga'][i]);
  });
  const fit=(node,width,height)=>{
    if(!node||!node.offsetHeight)return;
    node.style.zoom='';
    const k=Math.min(1,width/node.scrollWidth,height/Math.max(node.offsetHeight,node.scrollHeight));
    if(k<1)node.style.zoom=String(k*.98);
  };
  section.style.zoom='';
  section.querySelectorAll('.visibleText').forEach(field=>{
    if(!field.offsetWidth)return;
    field.style.height='auto';
    field.style.height=(field.scrollHeight+4)+'px';
  });
  if(section.id!=='seksi-kasir'){
    fit(section,main.clientWidth-(compact?18:32),main.clientHeight-(compact?58:30));
  }
  fit($('#addProd:not([hidden])>.card'),innerWidth-30,innerHeight-32);
  fit($('dialog[open]'),innerWidth-20,innerHeight-20);
  const sidebar=$('.sidebar');
  fit($('.sidebar .nav'),sidebar.clientWidth,sidebar.clientHeight-$('.sidebar-head').offsetHeight-(compact?22:64));
}
new MutationObserver(requestFit).observe($('#main'),{childList:true,subtree:true,attributes:true,attributeFilter:['hidden','open']});
window.addEventListener('hashchange',requestFit);
window.addEventListener('resize',()=>{
  KASIR_PAGE_SIZE=innerWidth<=860?8:20;
  STOK_PAGE_SIZE=innerWidth<=860?2:Math.max(3,Math.floor((innerHeight-330)/55));
  if($('#seksi-kasir.on'))renderKasirProducts();
  if($('#seksi-stok.on'))loadStok();
  requestFit();
});
requestFit();
