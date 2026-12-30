const $=id=>document.getElementById(id)
let mode='',pending=false
function page(id,t){
 mode=id
 for(const k of ['new','start','retry','options'])$(k).hidden=id!==k
 $('title').textContent=t
 $('msg').textContent=''
}
function tab(id){
 for(const k of ['general','wa','data'])$(k).hidden=id!==k
 for(const b of document.querySelectorAll('[data-tab]'))b.className=b.dataset.tab===id?'primary':''
 $('save').hidden=id==='data'
 $('msg').textContent=''
}
async function refresh(){
 const s=await desktop.run('state')
 if(s.starting)return
 if(!s.ready){if(s.existing)page('retry','Kasir belum siap');else if(mode!=='new')page('start','Selamat datang');return}
 if(mode!=='options'){
  page('options','Pengaturan desktop');tab('general')
  for(const k of ['launch','hide','bot'])$(k).checked=k==='bot'?s.enabled:s[k]
 }
 $('version').textContent=s.updateStatus
 $('check').dataset.cmd=s.downloaded?'update':'check'
 $('check').textContent=s.downloaded?'Cadangkan dan perbarui':'Periksa pembaruan'
 $('ai').placeholder=s.ai?'Tersimpan • kosongkan bila tidak berubah':'Masukkan kunci pribadi'
 $('status').textContent=s.code?'Menunggu pemindaian QR':s.bot?'Proses bot berjalan. Lihat status koneksi di menu WhatsApp.':'Proses bot tidak aktif.'
 if(s.code)$('qr').src=s.code;else $('qr').removeAttribute('src')
}
async function act(cmd,v={}){
 if(pending)return
 pending=true
 $('msg').textContent='Mohon tunggu…'
 document.querySelectorAll('button').forEach(b=>b.disabled=true)
 try{
  const r=await desktop.run(cmd,v)
  if(r?.logo){$('preview').src=r.logo;$('preview').hidden=false}
  $('msg').textContent=r?.error||(cmd==='save'?'Pengaturan tersimpan.':'')
  $('ai').value='';$('clear').checked=false
 }catch{$('msg').textContent='Operasi belum berhasil.'}
 finally{pending=false;document.querySelectorAll('button').forEach(b=>b.disabled=false)}
}
$('create').onclick=()=>{page('new','Siapkan akun pemilik');$('shop').focus()}
$('back').onclick=()=>page('start','Selamat datang')
$('new').onsubmit=e=>{
 e.preventDefault()
 if($('again').value!==$('pass').value){$('msg').textContent='Kata sandi berbeda.';return}
 act('new',{shop:$('shop').value,password:$('pass').value})
}
document.querySelectorAll('[data-tab]').forEach(b=>b.onclick=()=>tab(b.dataset.tab))
document.querySelectorAll('[data-cmd]').forEach(b=>b.onclick=()=>act(b.dataset.cmd,b.id==='save'?{launch:$('launch').checked,hide:$('hide').checked,bot:$('bot').checked,ai:$('ai').value,clear:$('clear').checked}:{}))
desktop.listen(refresh)
refresh()
