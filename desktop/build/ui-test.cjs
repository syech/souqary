const {_electron}=require('playwright-core'),path=require('node:path'),fs=require('fs'),assert=require('node:assert')
const exec=path.resolve(process.argv[2]||'dist/win-unpacked/Souqary.exe')
fs.mkdirSync('qa-data',{recursive:true})
const user=fs.mkdtempSync(path.resolve('qa-data','UI '))
const pass=require('crypto').randomUUID()
async function fit(p){
 const result=await p.evaluate(()=>[document.documentElement.scrollHeight-innerHeight,document.documentElement.scrollWidth-innerWidth])
 assert(result.every(x=>x<=1),JSON.stringify(result))
}
async function test(fresh){
 const env={...process.env,LOCALAPPDATA:user,APPDATA:user}
 delete env.ELECTRON_RUN_AS_NODE
 const dev=process.argv[2]==='dev';const app=await _electron.launch({executablePath:dev?require('electron'):exec,args:dev?['.']:[],env,timeout:40000})
 try{
  if(!dev&&!String(await app.evaluate(({app})=>app.getPath('userData'))).startsWith(user))throw Error('wrong profile')
  const panel=await app.firstWindow();console.log('panel ready');panel.on('console',m=>console.log('console',m.text().slice(0,140)));setTimeout(async()=>{if(!panel.isClosed())console.log('state',await panel.evaluate(()=>[typeof desktop,document.body.innerText.slice(-170)]).catch(()=>{}))},8500).unref()
  panel.setDefaultTimeout(30000)
  panel.on('pageerror',e=>console.log('panel',e.message))
  if(fresh){
   await panel.click('#create');console.log('create')
   await panel.setViewportSize({width:1158,height:640})
   await panel.fill('#shop','Demo Desktop')
   await panel.fill('#pass',pass)
   await panel.fill('#again',pass)
   await fit(panel)
   await panel.click('form button.primary');console.log('submit')
  }
  const p=app.windows().find(w=>w!==panel)||await app.waitForEvent('window',{timeout:50000})
  p.on('pageerror',e=>console.log('kasir',e.message))
  await p.fill('#u','owner');await p.fill('#p',pass);await p.click('#loginBtn')
  await p.waitForSelector('#app.on')
  console.log('login OK',fresh?'new':'restart')
  await p.click('[title^="Desktop"]',{timeout:5000})
  const cfg=app.windows().find(w=>w!==p)||await app.waitForEvent('window',{timeout:5000})
  await cfg.waitForSelector('#options')
  for(const height of [640,720,848,1080]){
   await cfg.setViewportSize({width:1158,height})
   for(const t of ['general','wa','data']){await cfg.click('[data-tab="'+t+'"]');await fit(cfg)}
  }
  await cfg.click('[data-cmd="close"]')
  console.log('options OK')
  await app.evaluate(({BrowserWindow})=>{const w=BrowserWindow.getAllWindows()[0];w.hide();w.show()})
 }finally{
  console.log("quitting");await app.evaluate(({app})=>{setTimeout(()=>app.quit(),100)}).catch(()=>{})
  await app.waitForEvent('close',{timeout:25000}).catch(()=>app.close())
 }
}
;(async()=>{await test(true);await test(false);console.log('PASS')})().catch(e=>{console.error(e.message.slice(0,350));process.exitCode=1})
