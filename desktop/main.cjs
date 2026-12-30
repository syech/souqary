const {app,BrowserWindow,Tray,Menu,dialog,ipcMain,session,safeStorage,nativeImage,Notification,shell,screen}=require('electron')
const {autoUpdater}=require('electron-updater')
const {Storage,freePort,key}=require('./database.cjs')
const {spawn}=require('node:child_process')
const {once}=require('node:events')
const path=require('node:path'),fs=require('node:fs')
const {pathToFileURL}=require('node:url')
const qr=require('qrcode')
const base=app.isPackaged?path.join(process.resourcesPath,'runtime'):path.join(__dirname,'stage')
const home=app.isPackaged?path.join(process.env.LOCALAPPDATA,'Souqary','Data'):path.join(__dirname,'qa-data','dev')
app.setPath('userData',path.join(home,'browser'))
app.setAppUserModelId('org.souqary.desktop')
const icon=path.join(__dirname,'icon.png')
let logo=''
const secret=key(),local=pathToFileURL(path.join(__dirname,'panel.html')).href
let db,web,bot,win,panel,tray,origin,code='',busy=false,ending=false,ready=false,downloaded=false,updateStatus='Belum diperiksa',starting=true
function notice(body){
 if(Notification.isSupported())new Notification({title:'Souqary',body,icon}).show()
}
function show(){
 const w=panel&&!panel.isDestroyed()?panel:win
 if(w&&!w.isDestroyed()){if(w.isMinimized())w.restore();w.show();w.focus()}
}
function windowOf(title){
 const {width,height}=screen.getPrimaryDisplay().workAreaSize
 const w=new BrowserWindow({title,icon,width:Math.min(width,1400),height:Math.min(height,900),minWidth:Math.min(width,1024),minHeight:Math.min(height,620),autoHideMenuBar:true,backgroundColor:'#f5f7f3',webPreferences:{preload:path.join(__dirname,'preload.cjs'),sandbox:true,contextIsolation:true,nodeIntegration:false,webviewTag:false}})
 w.webContents.on('before-input-event',(e,input)=>{if(input.key==='F11'&&input.type==='keyDown'){e.preventDefault();w.setFullScreen(!w.isFullScreen())}})
 w.webContents.setWindowOpenHandler(({url})=>{
  if(/^https:\/\/wa\.me\//.test(url))shell.openExternal(url)
  return {action:'deny'}
 })
 w.webContents.on('will-navigate',(e,url)=>{if(!origin||new URL(url).origin!==origin)e.preventDefault()})
 return w
}
function setup(){
 if(!panel){
  panel=windowOf('Souqary • Desktop')
  panel.on('close',e=>{
   if(!ending&&(starting||busy||!ready)){e.preventDefault();if(!busy&&!starting)quit()}
  })
  panel.on('closed',()=>{panel=null})
  panel.loadURL(local)
 }
 show()
}
function finishPanel(){
 if(panel){const p=panel;panel=null;p.destroy()}
 show()
}
async function owner(){
 if(!ready||!origin)return false
 try{
  const r=await session.defaultSession.fetch(origin+'/api/me',{headers:{'x-souqary-desktop':secret},credentials:'include'})
  return r.ok&&(await r.json()).staff?.role==='owner'
 }catch{return false}
}
async function settings(){
 if(!ready)return setup()
 if(!await owner()){show();return dialog.showMessageBox(win,{message:'Masuk sebagai owner terlebih dahulu.'})}
 setup()
}
function child(file,ipc=false){
 return spawn(db.node,[path.join(base,file)],{cwd:home,windowsHide:true,stdio:ipc?['ignore','ignore','ignore','ipc']:'ignore',
 env:{...db.env(),PORT:new URL(origin).port,SOUQARY_DESKTOP_KEY:secret}})
}
function launchBot(){
 if(!db.data.bot||bot||ending)return
 const proc=child('bot-wa.mjs',true);bot=proc
 proc.on('message',async m=>{
  if(bot!==proc)return
  if(m.qr)code=await qr.toDataURL(m.qr,{width:220,margin:2})
  if(m.connected){code='';notice('WhatsApp terhubung.')}
  refresh()
 })
 proc.on('exit',n=>{
  if(proc!==bot)return
  bot=null;code=''
  if(!ending&&db.data.bot){
   notice('Layanan WhatsApp berhenti. Periksa pengaturan Desktop.')
   if(n!==0&&n!==2)setTimeout(launchBot,15000)
  }
 })
}
async function stop(proc){
 if(proc&&proc.exitCode===null&&proc.signalCode===null){
  const done=once(proc,'exit');proc.kill();await done
 }
}
async function stopServices(){
 ready=false
 const prev=[web,bot];web=bot=null;code=''
 await Promise.all(prev.map(stop))
}
async function openPOS(){
 origin='http://127.0.0.1:'+await freePort()
 const proc=child('server.mjs');web=proc
 proc.on('exit',()=>{
  if(web===proc&&ready&&!ending){ready=false;web=null;setup();refresh()}
 })
 for(let i=0;i<120;i++){
  if(proc.exitCode!==null)break
  try{
   const res=await fetch(origin+'/api/me',{headers:{'x-souqary-desktop':secret},signal:AbortSignal.timeout(800)})
   if(res.status===401){
    if(!win){
     win=windowOf('Souqary')
     win.maximize()
     win.on('close',async e=>{
      if(ending)return
      e.preventDefault()
      if(db.data.hide){win.hide();return}
      const a=await dialog.showMessageBox(win,{message:'Tutup Souqary?',detail:'Pilih Simpan di tray agar aplikasi dan bot yang aktif tetap berjalan.',buttons:['Simpan di tray','Keluar','Batal'],cancelId:2,checkboxLabel:'Selalu simpan di tray saat menutup jendela'})
      if(a.response===0){db.save({hide:a.checkboxChecked});win.hide()}
      if(a.response===1)quit()
     })
    }
    ready=true
    await win.loadURL(origin)
    launchBot()
    finishPanel()
    daily()
    return
   }
  }catch{}
  await new Promise(r=>setTimeout(r,250))
 }
 throw Error('Layanan kasir belum siap')
}
let saving
function backup(){
 if(!saving)saving=db.backup().finally(()=>{saving=null})
 return saving
}
async function daily(){
 if(ending||!ready||busy||!db.data.db)return
 if(db.data.daily===new Date().toDateString())return
 try{await backup();db.save({daily:new Date().toDateString()})}catch{notice('Cadangan harian gagal. Periksa ruang disk.')}
}
async function quit(update=false){
 if(ending||busy||starting)return
 const readyBeforeExit=ready
 ending=true
 try{
  await saving?.catch(()=>{})
  await stopServices()
  if(db?.running&&db.data.db&&readyBeforeExit)await backup().catch(()=>notice('Pencadangan terakhir gagal.'))
  await db?.stop()
 }finally{if(update)autoUpdater.quitAndInstall(false,true);else app.exit()}
}
function refresh(){panel?.webContents.send('refresh')}
function state(){
 return {starting,ready,existing:!!db?.data.db,shop:db?.data.shop,bot:!!bot,enabled:db?.data.bot,code,ai:!!db?.data.ai,hide:db?.data.hide,updateStatus,downloaded,launch:app.getLoginItemSettings().openAtLogin}
}
async function action(e,cmd,v={}){
 if(!panel||e.sender!==panel.webContents||e.senderFrame.url!==local)return
 if(cmd==='state')return state()
 if(starting||busy)return {error:'Tunggu proses yang sedang berjalan.'}
 if(cmd==='exit'){quit();return}
 if(!db?.running)return {error:'Database belum tersedia. Tutup dan buka kembali aplikasi.'}
 if(ready&&!await owner())return {error:'Sesi berakhir. Tutup panel dan masuk kembali sebagai owner.'}
 if(cmd==='close'&&ready){finishPanel();return}
 if(cmd==='update'&&ready&&downloaded){try{await backup()}catch{return {error:'Cadangan gagal. Pembaruan ditunda.'}}quit(true);return}
 busy=true
 try{
  if(cmd==='logo'&&!db.data.db){
   const pick=await dialog.showOpenDialog(panel,{properties:['openFile'],filters:[{name:'Logo toko',extensions:['png','jpg','jpeg']}]})
   if(pick.canceled)return {}
   if(fs.statSync(pick.filePaths[0]).size>3000000)return {error:'Pilih gambar di bawah 3 MB.'}
   const image=nativeImage.createFromPath(pick.filePaths[0])
   if(image.isEmpty())return {error:'Pilih PNG atau JPEG.'}
   logo=image.resize({width:90,height:90}).toDataURL()
   return {logo}
  }
  if(cmd==='retry'&&!ready&&db.data.db){await stopServices();await openPOS()}
  else if(cmd==='new'&&!db.data.db){
   await db.create({shop:v.shop,password:v.password,logo})
   await openPOS()
  }else if(cmd==='restore'&&(ready||!db.data.db)){
   const file=await dialog.showOpenDialog(panel,{properties:['openFile'],filters:[{name:'Cadangan PostgreSQL',extensions:['dump']}]})
   if(file.canceled)return {}
   if((await dialog.showMessageBox(panel,{buttons:['Batal','Pulihkan'],cancelId:0,message:'Pulihkan hanya cadangan milik Anda yang tepercaya.',detail:'Database sebelumnya tetap tersimpan. Gunakan akun dari cadangan setelah pemulihan. WhatsApp akan dinonaktifkan.'})).response!==1)return {}
   const previous=ready
   await saving
   await stopServices()
   try{await db.create({source:file.filePaths[0]})}
   catch(err){if(previous)await openPOS();throw err}
   await openPOS()
  }else if(ready){
   if(cmd==='backup'){await backup();await shell.openPath(db.backups)}
   if(cmd==='folder')await shell.openPath(db.backups)
   if(cmd==='save'){
    app.setLoginItemSettings({openAtLogin:!!v.launch})
    const ai=v.clear?'':v.ai?.trim()||db.data.ai
    if(ai!==db.data.ai||!v.bot){const b=bot;bot=null;code='';await stop(b)}
    db.save({ai,hide:!!v.hide,bot:!!v.bot})
    launchBot()
   }
   if(cmd==='check')checkUpdates()
  }
  return {}
 }catch(err){
  fs.appendFileSync(path.join(home,'logs','errors.log'),new Date().toISOString()+' '+cmd+' '+(Number.isInteger(err.code)?err.code:'failed')+'\n')
  return {error:cmd==='restore'?'Pemulihan gagal. Periksa format cadangan dan akun owner. Data sebelumnya dipertahankan.':'Proses gagal. Periksa ruang penyimpanan, izin dan konfigurasi.'}
 }finally{busy=false;refresh()}
}
async function checkUpdates(){
 updateStatus='Memeriksa GitHub…';refresh()
 try{await autoUpdater.checkForUpdates()}catch{updateStatus='Belum ada rilis atau GitHub tidak dapat dijangkau.'}
 refresh()
}
async function start(){
 Menu.setApplicationMenu(null)
 session.defaultSession.setPermissionRequestHandler((w,p,answer)=>answer(false))
 session.defaultSession.webRequest.onBeforeSendHeaders((d,cb)=>{
  if(origin&&new URL(d.url).origin===origin)d.requestHeaders['x-souqary-desktop']=secret
  cb({requestHeaders:d.requestHeaders})
 })
 ipcMain.handle('desktop',action)
 ipcMain.on('options',e=>{if(e.sender===win?.webContents)settings()})
 setup()
 tray=new Tray(nativeImage.createFromPath(icon).resize({width:24,height:24}))
 tray.setToolTip('Souqary')
 tray.on('click',show)
 tray.setContextMenu(Menu.buildFromTemplate([{label:'Buka Souqary',click:show},{label:'Pengaturan desktop',click:settings},{label:'Layar penuh',click:()=>win?.setFullScreen(!win.isFullScreen())},{label:'Keluar',click:()=>quit()}]))
 try{
  db=new Storage(home,base,safeStorage);db.version=app.getVersion()
  await db.start()
  if(db.data.db)await openPOS()
 }catch{dialog.showErrorBox('Souqary','Layanan lokal gagal dimulai. Periksa ruang disk dan log PostgreSQL di '+home+'. Jangan hapus data lama.')}
 finally{starting=false;refresh()}
 setInterval(daily,3600000)
 if(app.isPackaged){
  autoUpdater.allowPrerelease=true
  autoUpdater.channel='latest'
  autoUpdater.allowDowngrade=false
  autoUpdater.autoDownload=false
  autoUpdater.autoInstallOnAppQuit=false
  autoUpdater.on('error',()=>{updateStatus='Pembaruan tidak tersedia.';refresh()})
  autoUpdater.on('update-not-available',()=>{updateStatus='Versi terbaru.';refresh()})
  autoUpdater.on('update-available',async()=>{
   updateStatus='Mengunduh versi baru…';refresh()
   try{await autoUpdater.downloadUpdate()}catch{updateStatus='Unduhan gagal.';refresh()}
  })
  autoUpdater.on('update-downloaded',()=>{downloaded=true;updateStatus='Versi baru siap dipasang.';refresh();notice(updateStatus)})
  checkUpdates()
 }
}
if(!app.requestSingleInstanceLock())app.quit()
else{
 app.on('second-instance',show)
 app.on('before-quit',e=>{if(!ending){e.preventDefault();quit()}})
 app.whenReady().then(start)
}
