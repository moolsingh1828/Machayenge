import {SourceTextModule,Script} from 'node:vm'
import {readFileSync} from 'node:fs'
// Parse only. Never link, evaluate, import or run any supplied source.
const files=JSON.parse(readFileSync(0,'utf8'))
const results=files.map(({path,content})=>{
 try{
  const mod=new SourceTextModule(content)
  return {imports:mod.moduleRequests?.map(r=>r.specifier)??mod.dependencySpecifiers}
 }catch(error){
  if(error.name!=='SyntaxError')throw error
  if(/\.js$/i.test(path)){
   try{new Script(content);return {imports:[]}}catch{}
  }
  return {error:error.message.slice(0,180)}
 }
})
process.stdout.write(JSON.stringify(results))
