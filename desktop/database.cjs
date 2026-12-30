const path=require('node:path'),fs=require('node:fs'),net=require('node:net')
const {randomBytes}=require('node:crypto')
const exec=require('node:util').promisify(require('node:child_process').execFile)
const key=()=>randomBytes(24).toString('hex')
const freePort=()=>new Promise((resolve,reject)=>{
 const s=net.createServer().on('error',reject)
 s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>resolve(p))})
})
class Storage{
 constructor(home,base,crypt){
  this.home=home;this.base=base;this.crypt=crypt
  this.node=path.join(base,'node.exe')
  this.dir=path.join(home,'postgres18')
  this.backups=path.join(home,'backups')
  this.config=path.join(home,'settings.bin')
  fs.mkdirSync(this.backups,{recursive:true})
  fs.mkdirSync(path.join(home,'logs'),{recursive:true})
  this.opts={cwd:home,windowsHide:true,timeout:180000}
  this.data=fs.existsSync(this.config)?JSON.parse(crypt.decryptString(fs.readFileSync(this.config))):null
  if(!this.data){
   if(fs.existsSync(this.dir))throw Error('Konfigurasi lokal tidak ditemukan')
   this.data={password:key(),db:null,bot:false}
   this.save({})
  }
 }
 save(update){
  const next={...this.data,...update}
  fs.writeFileSync(this.config+'.new',this.crypt.encryptString(JSON.stringify(next)))
  fs.renameSync(this.config+'.new',this.config)
  this.data=next
 }
 env(db=this.data.db){
  const env={...process.env}
  for(const k of Object.keys(env))if(/^(PG|DATABASE_URL|NODE_OPTIONS|NODE_PATH|DOTENV_|PRISMA_|SOUQARY_|GROQ_|NIM_|WA_|IG_)/i.test(k))delete env[k]
  return {...env,PGHOST:'127.0.0.1',PGPORT:String(this.port),PGUSER:'souqary',PGPASSWORD:this.data.password,
   DATABASE_URL:'postgresql://souqary:'+this.data.password+'@127.0.0.1:'+this.port+'/'+db,
   POS_BIND_ADDRESS:'127.0.0.1',POS_CLOUD_ONLY:'1',IG_DRY_RUN:'true',GROQ_API_KEY:this.data.ai||'',DOTENV_CONFIG_PATH:path.join(this.home,'disabled.env')}
 }
 pg(tool,...args){
  if(tool==='pg_ctl'&&args.includes('start'))return new Promise((resolve,reject)=>{
   const p=require('node:child_process').spawn(path.join(this.base,'pg/bin/pg_ctl.exe'),args,{...this.opts,env:this.env(),stdio:'ignore'})
   p.once('error',reject).once('exit',n=>n===0?resolve():reject(Error('PostgreSQL gagal dimulai')))
  })
  return exec(path.join(this.base,'pg/bin',tool+'.exe'),args,{...this.opts,env:this.env()})
 }
 async start(){
  this.port=await freePort()
  if(!fs.existsSync(path.join(this.dir,'PG_VERSION'))){
   if(fs.existsSync(this.dir))throw Error('Folder data tidak lengkap')
   const temp=path.join(this.home,'init-'+key())
   const pwd=temp+'.pw'
   fs.writeFileSync(pwd,this.data.password+'\n',{flag:'wx'})
   try{await this.pg('initdb','-D',temp,'--username=souqary','--encoding=UTF8','--locale=C','--auth=scram-sha-256','--pwfile='+pwd)}
   finally{fs.unlinkSync(pwd)}
   fs.renameSync(temp,this.dir)
  }
  if(fs.existsSync(path.join(this.dir,'postmaster.pid'))){
   const pid=Number(fs.readFileSync(path.join(this.dir,'postmaster.pid'),'utf8').split('\n')[0])
   let alive=true
   try{process.kill(pid,0)}catch(e){if(e.code==='ESRCH')alive=false}
   if(alive)await this.pg('pg_ctl','-D',this.dir,'-m','fast','-w','stop')
  }
  await this.pg('pg_ctl','-D',this.dir,'-o','-p '+this.port+' -h 127.0.0.1','-l',path.join(this.home,'logs','postgres.log'),'-w','start')
  this.running=true
  if(this.data.db){
   if(this.data.version!==this.version){await this.backup();await this.migrate(this.data.db);this.save({version:this.version})}
   await this.sql(this.data.db,'SELECT 1 FROM staff LIMIT 1')
  }
 }
 async sql(db,q){return (await this.pg('psql','-X','-At','-v','ON_ERROR_STOP=1','-d',db,'-c',q)).stdout.trim()}
 migrate(db){
  return exec(this.node,['node_modules/prisma/build/index.js','migrate','deploy'],{...this.opts,cwd:this.base,env:{...this.env(db),CHECKPOINT_DISABLE:'1',PRISMA_HIDE_UPDATE_MESSAGE:'true'}})
 }
 async create({shop,password,source,logo}){
  if(!source&&(!shop?.trim()||shop.trim().length<2||password?.trim().length<16))throw Error('Periksa nama dan sandi')
  if(this.data.db)await this.backup()
  const db='shop_'+key().slice(0,16)
  await this.pg('createdb',db)
  if(source){
   await this.pg('pg_restore','--no-owner','--no-privileges','--exit-on-error','--single-transaction','-d',db,source)
  }
  await this.migrate(db)
  if(!source){
   const cmd="const {hashPassword}=await import('./lib/auth.mjs');const db=(await import('./lib/db.mjs')).default;await db.$transaction([db.staff.create({data:{nama:'Owner',username:'owner',role:'owner',passwordHash:hashPassword(process.env.INIT_PASS)}}),db.storeProfile.create({data:{nama:process.env.INIT_SHOP}}),db.setting.create({data:{key:'STORE_LOGO',value:process.env.INIT_LOGO||''}})]);await db.$disconnect()"
   await exec(this.node,['--input-type=module','-e',cmd],{...this.opts,cwd:this.base,env:{...this.env(db),INIT_PASS:password,INIT_SHOP:shop.trim(),INIT_LOGO:logo||''}})
  }
  if(await this.sql(db,"SELECT 1 FROM staff WHERE role='owner' AND active LIMIT 1")!=='1')throw Error('Akun owner tidak ditemukan')
  this.save({db,version:this.version,bot:false,ai:'',daily:null,shop:await this.sql(db,'SELECT nama_toko FROM store_profile LIMIT 1')||'Souqary'})
 }
 async backup(){
  if(!this.data.db)throw Error('Belum ada toko')
  const name=path.join(this.backups,'Souqary-'+new Date().toISOString().replace(/:/g,'-')+'.dump')
  await this.pg('pg_dump','-Fc','-f',name+'.partial','-d',this.data.db)
  await this.pg('pg_restore','-l',name+'.partial')
  fs.renameSync(name+'.partial',name)
  return name
 }
 async stop(){
  if(this.running)await this.pg('pg_ctl','-D',this.dir,'-w','-m','fast','stop')
  this.running=false
 }
}
module.exports={Storage,key,freePort}
