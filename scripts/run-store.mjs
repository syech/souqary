// Run from the project root. --web-only is for maintenance / isolated testing.
import 'dotenv/config'
import {spawn} from 'node:child_process'
import net from 'node:net'
import fs from 'node:fs'
import {setTimeout as wait} from 'node:timers/promises'
import {statusWA} from '../lib/operations.mjs'
const onlyWeb=process.argv.includes('--web-only')
const children=new Set()
let stopping=false
function stop(){
 stopping=true
 for(const child of children)child.kill()
 process.exit()
}
for(const sig of ['SIGINT','SIGTERM'])process.on(sig,stop)
const log=msg=>console.log(new Date().toISOString(),msg)
async function supervise(file){
 let failures=0
 while(!stopping){
  const started=Date.now()
  const p=spawn(process.execPath,[file],{stdio:'inherit',windowsHide:true,env:{...process.env,POS_CLOUD_ONLY:'1'}})
  children.add(p)
  log(file+' PID '+p.pid)
  const code=await new Promise(resolve=>p.once('exit',resolve))
  children.delete(p)
  if(stopping)return
  if(file==='bot-wa.mjs'&&(code===0||code===2)){log('WA dihentikan. Cek sesi perangkat atau bot lain.');return}
  if(Date.now()-started>60000)failures=0
  const delay=Math.min(60000,3000*2**Math.min(failures++,5))
  log(file+' berhenti. Mulai ulang dalam '+delay/1000+' detik.')
  await wait(delay)
 }
}
// Hold one local guard per POS port. Do not restart an unrelated service.
const port=Number(process.env.PORT||3000)
const guard=net.createServer(c=>c.end())
guard.on('error',()=>{console.error('Supervisor sudah aktif atau port kontrol tidak tersedia');process.exit(1)})
guard.listen(0+port+10000,'127.0.0.1',()=>{
 const check=net.connect(port,'127.0.0.1')
 check.once('connect',()=>{console.error('Port POS sudah digunakan.');process.exit(1)})
 check.once('error',e=>{
  if(e.code!=='ECONNREFUSED')throw e
  supervise('server.mjs')
  if(!onlyWeb&&statusWA()!=='Aktif')supervise('bot-wa.mjs')
 })
})
// Daily local dump. Never rotate unrelated backups or overwrite the last good file.
if(!onlyWeb && fs.existsSync('scripts/verify-backup.mjs')){
 let running=false
 const tick=()=>{
  const day=new Date().toISOString().slice(0,10)
  const file='backups/daily-'+day+'.dump'
  if(running||fs.existsSync(file))return
  running=true
  const proc=spawn(process.execPath,['scripts/verify-backup.mjs','--daily'],{windowsHide:true,stdio:'inherit'})
  children.add(proc)
  proc.on('exit',code=>{children.delete(proc);running=false;log(code?'Backup gagal, akan dicoba lagi.':'Dump harian tersimpan.')})
 }
 setInterval(tick,3600000)
 setTimeout(tick,15000)
}
