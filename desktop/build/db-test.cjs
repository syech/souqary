const {Storage,key}=require('../database.cjs')
const fs=require('fs'),path=require('path'),assert=require('assert')
const base=path.resolve(process.argv[2]||'stage')
const dir=fs.mkdtempSync(path.resolve('qa-data','Test App '))
const db=new Storage(dir,base,{encryptString:Buffer.from,decryptString:b=>b.toString()})
db.version='test'
;(async()=>{
try{
 await db.start();console.log('Postgres siap')
 await db.create({shop:'Demo QA',password:key()});console.log('Migrasi dan owner OK')
 const first=db.data.db
 const source=await db.backup();console.log('Dump OK')
 await db.create({source});assert.notEqual(db.data.db,first)
 assert.equal(db.data.shop,'Demo QA')
 const current=db.data.db
 await assert.rejects(()=>db.create({source:path.join(dir,'settings.bin')}))
 assert.equal(db.data.db,current)
 console.log('Restore OK, dump rusak ditolak')
 await db.stop();db.version='test2';await db.start()
 assert.equal(await db.sql(first,'SELECT count(*) FROM staff'),'1')
 console.log('Restart dan upgrade OK')
}finally{await db.stop()}
})().catch(e=>{console.error(e.stack?.replace(/[a-f0-9]{40,}/g,'***').slice(0,1000));process.exitCode=1})
