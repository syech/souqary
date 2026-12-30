const fs=require('node:fs'),path=require('node:path')
module.exports=async ({appOutDir})=>{
 const from=path.resolve(__dirname,'../stage/node_modules')
 const to=path.join(appOutDir,'resources/runtime/node_modules')
 fs.cpSync(from,to,{recursive:true,filter:p=>{
  const file=path.relative(from,p).replaceAll('\\','/')
  if(/(^|\/)(\.cache|\.bin)(\/|$)/.test(file))return false
  if(fs.lstatSync(p).isSymbolicLink()||/(^|\/)(\.env($|\.)|\.baileys-session|backups|.*\.dump$)/.test(file))throw Error('Berkas tidak diizinkan '+file)
  return true
 }})
 // Do not distribute absolute build paths written by Prisma.
 for(const name of ['index.js','edge.js','wasm.js']){
  const file=path.join(to,'.prisma/client',name)
  if(fs.existsSync(file)){
   const prefix=JSON.stringify(path.dirname(from)+path.sep).slice(1,-1)
   fs.writeFileSync(file,fs.readFileSync(file,'utf8').replaceAll(prefix,''))
  }
 }
 for(const file of ['.prisma/client/query_engine-windows.dll.node','prisma/build/index.js','@prisma/engines/schema-engine-windows.exe','@whiskeysockets/baileys/package.json','express/package.json']){
  if(!fs.existsSync(path.join(to,file)))throw Error('Runtime belum lengkap '+file)
 }
}
