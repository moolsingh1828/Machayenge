import {createServer} from 'node:http'
import {DatabaseSync} from 'node:sqlite'
import {readFileSync} from 'node:fs'
import {join,resolve,dirname} from 'node:path'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {records} from './app.mjs'

export async function start(folder,port=0){
 const spec=JSON.parse(readFileSync(join(folder,'schema.json'),'utf8'))
 const html=readFileSync(join(folder,'index.html'))
 const validate=records(spec).clean
 const keys=spec.fields.map(f=>f.key)
 if(!keys.length||keys.some(k=>!/^[a-z][a-z0-9_]{0,24}$/.test(k)))throw Error('Invalid field key')
 const names=keys.map(k=>'f_'+k)
 const db=new DatabaseSync(join(folder,'records.sqlite'))
 db.exec('PRAGMA busy_timeout=3000; CREATE TABLE IF NOT EXISTS entries (id INTEGER PRIMARY KEY AUTOINCREMENT, revision INTEGER NOT NULL DEFAULT 1,'+names.map(n=>n+' TEXT NOT NULL').join(',')+') STRICT')
 const list=db.prepare('SELECT * FROM entries ORDER BY id')
 const find=db.prepare('SELECT id FROM entries WHERE id=?')
 const create=db.prepare('INSERT INTO entries ('+names.join(',')+') VALUES ('+keys.map(()=>'?').join(',')+')')
 const update=db.prepare('UPDATE entries SET revision=revision+1,'+names.map(n=>n+'=?').join(',')+' WHERE id=? AND revision=?')
 const remove=db.prepare('DELETE FROM entries WHERE id=? AND revision=?')
 const rows=()=>list.all().map(r=>({id:r.id,revision:r.revision,values:Object.fromEntries(keys.map(k=>[k,r['f_'+k]]))}))
 let origin
 const server=createServer(async(req,res)=>{
  res.setHeader('Cache-Control','no-store')
  res.setHeader('X-Content-Type-Options','nosniff')
  res.setHeader('X-Frame-Options','DENY')
  function send(status,data){
   res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'})
   res.end(JSON.stringify(data))
  }
  try{
   if('http://'+req.headers.host!==origin||req.headers.origin&&req.headers.origin!==origin)return send(403,'Local requests only')
   if(req.url==='/'&&req.method==='GET'){
    res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});return res.end(html)
   }
   const m=/^\/api\/records(?:\/([1-9]\d{0,14}))?$/.exec(req.url)
   if(!m)return send(404,'Not found')
   const id=Number(m[1]||0)
   if(!id&&req.method==='GET')return send(200,rows())
   if(!(id?['PUT','DELETE']:['POST']).includes(req.method))return send(405,'Unsupported method')
   if(req.headers['content-type']!=='application/json')return send(415,'Expected JSON')
   let body=''
   req.setEncoding('utf8')
   for await(const chunk of req){
    body+=chunk
    if(body.length>16000)return send(413,'Record too large')
   }
   let data,values
   try{
    data=JSON.parse(body)
    if(id&&(!Number.isSafeInteger(data.revision)||data.revision<1))throw Error()
    if(req.method!=='DELETE'){
     if(!data.values||Object.keys(data.values).length!==keys.length||keys.some(k=>typeof data.values[k]!=='string'))throw Error()
     const clean=validate(data.values)
     values=keys.map(k=>clean[k])
    }
   }catch{return send(400,'Check the record fields')}
   if(id&&!find.get(id))return send(404,'Record removed. Reload before editing.')
   const result=!id?create.run(...values):req.method==='DELETE'?remove.run(id,data.revision):update.run(...values,id,data.revision)
   if(!result.changes)return send(409,'Another edit was saved first. Reload before trying again.')
   send(id?200:201,rows())
  }catch{if(!res.headersSent)send(500,'Database request failed')}
 })
 server.once('close',()=>db.close())
 await new Promise((ok,fail)=>{
  server.once('error',fail)
  server.listen(port,'127.0.0.1',()=>{origin='http://127.0.0.1:'+server.address().port;ok()})
 })
 return {origin,stop:()=>new Promise(done=>server.close(done))}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 const {origin}=await start(dirname(fileURLToPath(import.meta.url)),Number(process.env.PORT||4173))
 console.log('Open '+origin+' in your browser. Ctrl+C stops this app.')
}
