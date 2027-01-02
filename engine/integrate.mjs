import {execFile} from 'node:child_process'
import {Script} from 'node:vm'
import {writeFileSync,mkdirSync,renameSync} from 'node:fs'
import {join} from 'node:path'

// Only a small expression language is released. Never accept general statements,
// computed properties, templates, arbitrary function calls or user-supplied paths.
export const rules='Return one JavaScript expression using the string variable input. No return, semicolon, arrow function, markup or code fences. Allowed: input, numeric literals, quoted simple strings, parentheses, + - * / %, Number, String, parseFloat, parseInt, Math.round/floor/ceil/abs/sqrt, .length, .trim(), .toUpperCase(), .toLowerCase(), .split(), .reverse(), .join(), .slice(), .substring(), .toFixed(). No regex.'
export function source(task,expr){
 if(typeof expr!=='string'||expr.length>300||!expr.includes('input')||/\/\/|\/\*|\*\*/.test(expr))throw Error(rules)
 const token=/\s+|"(?:[a-zA-Z0-9 _.,:!?-]*)"|'(?:[a-zA-Z0-9 _.,:!?-]*)'|\d+(?:\.\d+)?|\b(?:input|Number|String|parseFloat|parseInt|Math\.(?:round|floor|ceil|abs|sqrt))\b|\.(?:length|trim|toUpperCase|toLowerCase|split|reverse|join|slice|substring|toFixed)\b|[(),+*/%\-]/gy
 let pos=0,depth=0,usesInput=false
 while(pos<expr.length){
  const part=token.exec(expr)?.[0]
  if(!part)throw Error(rules)
  if(part==='input')usesInput=true
  if(part==='(')depth++
  if(part===')'&&--depth<0)throw Error('Unbalanced expression')
  pos=token.lastIndex
 }
 if(depth||!usesInput||!/^([a-z][a-z0-9-]{0,23})$/.test(task.id))throw Error('Use a balanced expression with input')
 const code='features["'+task.id+'"] = (input) => ('+expr.trim()+');\n'
 new Script(code)
 return code
}
// The browser and the isolated test runner use exactly the same routing function.
export function evaluate(features,parents,id,input){
 const route=[]
 while(id!==null){
  if(!Object.hasOwn(parents,id)||route.includes(id))throw Error('Broken dependency')
  route.push(id)
  id=parents[id]
 }
 let value=input
 for(const name of route.reverse()){
  value=features[name](String(value))
  if(!['string','number'].includes(typeof value)||typeof value==='number'&&!Number.isFinite(value)||String(value).length>10000)throw Error('Invalid output')
 }
 return String(value)
}
const parentsFor=parts=>Object.fromEntries(parts.map(p=>[p.task.id,p.task.parent??null]))
const runner=`let raw='';
process.stdin.setEncoding('utf8');
process.stdin.on('data',x=>raw+=x).on('end',()=>{
 const {code,samples,parents}=JSON.parse(raw);
 const features=Object.create(null);
 Function('features','"use strict";\\n'+code)(features);
 const results=samples.map(({id,input})=>{
 const value=parents?(${evaluate})(features,parents,id,input):features[id](input);
 if(!['string','number'].includes(typeof value)||typeof value==='number'&&!Number.isFinite(value))throw Error('Output must be finite text or number');
 return String(value)
 });
 process.stdout.write(JSON.stringify(results))
})`
export function isolated(code,samples,parents){
 return new Promise((resolve,reject)=>{
  const child=execFile('docker',['run','--rm','--network=none','--read-only','--cap-drop=ALL','--security-opt=no-new-privileges','--pids-limit=32','--memory=128m','--cpus=1','--user=1000:1000','-i','node:24-alpine','node','-e',runner],{timeout:30000,maxBuffer:65536},(err,out,stderr)=>{
   if(err)return reject(Error('Isolated test failed '+stderr.slice(-350)))
   try{resolve(JSON.parse(out))}catch{reject(Error('Invalid test output'))}
  })
  child.stdin.on('error',()=>{})
  child.stdin.end(JSON.stringify({code,parents,samples:samples.map(({id,input})=>({id,input}))}))
 })
}
export async function verify(parts,execute=isolated){
 const samples=parts.flatMap(p=>p.cases.map(c=>({...c,id:p.task.id})))
 const values=await execute(parts.map(p=>p.code).join('\n'),samples)
 if(!Array.isArray(values)||values.length!==samples.length)throw Error('Missing results')
 samples.forEach(({id,input,expected},i)=>{
  if(values[i]!==expected)throw Error(JSON.stringify({id,input,expected,actual:String(values[i]).slice(0,140)}))
 })
 return samples.length
}
export async function checkPipeline(parts,checks,execute=isolated){
 if(!checks?.length)return 0
 const samples=checks.flatMap(({input,outputs})=>{
  if(typeof input!=='string'||!Array.isArray(outputs)||outputs.length!==parts.length)throw Error('Wrong number of outputs for the goal')
  return parts.map(({task},i)=>({id:task.id,input,expected:outputs[i]}))
 })
 const actual=await execute(parts.map(p=>p.code).join('\n'),samples,parentsFor(parts))
 if(!Array.isArray(actual)||actual.length!==samples.length)throw Error('Missing pipeline outputs')
 for(const [i,test] of samples.entries())if(actual[i]!==test.expected)throw Error('Pipeline mismatch '+JSON.stringify({...test,actual:actual[i]}))
 return samples.length
}
const escape=text=>text.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
export function deliver(dir,plan,parts){
 const temp=join(dir,'stage')
 mkdirSync(temp)
 const save=(file,data)=>writeFileSync(join(temp,file),data,{flag:'wx'})
 for(const {task,code} of parts)save(task.file,code)
 const html=`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>${escape(plan.title)}</title>
<style>*{box-sizing:border-box}body{max-width:760px;margin:7vh auto;padding:0 22px;background:#f4f6fa;color:#162d41;font:16px/1.6 system-ui}
textarea,section{display:block;width:100%;border:1px solid #dae0eb;border-radius:12px;margin:10px 0;padding:18px;background:white;font:inherit}textarea:focus{outline:2px solid #3268ca}h2{font-size:14px;color:#42587a;margin:0 0 4px}output{white-space:pre-wrap;overflow-wrap:anywhere;font-size:19px}</style>
<h1>${escape(plan.title)}</h1><label for="input">Enter a value</label><textarea id="input" rows="4" maxlength="1000"></textarea>
<main aria-live="polite">${parts.map(({task})=>'<section><h2>'+escape(task.label)+'</h2><output id="out-'+task.id+'"></output></section>').join('')}</main>
<script src="start.js"></script>${parts.map(({task})=>'<script src="'+task.file+'"></script>').join('')}<script src="app.js"></script></html>`
 save('start.js','const features = Object.create(null);\n')
 save('app.js',`const parents=${JSON.stringify(parentsFor(parts))}
${evaluate}
const field=document.getElementById('input')
field.oninput=()=>{
 for(const [id,fn] of Object.entries(features)){
  const result=document.getElementById('out-'+id)
  try{
   const value=evaluate(features,parents,id,field.value)
   result.textContent=typeof value==='number'&&!Number.isFinite(value)?'Check your input':String(value)
  }catch{result.textContent='Check your input'}
 }
}
field.oninput()\n`)
 save('index.html',html)
 renameSync(temp,join(dir,'delivery'))
}

// For every root example, compare step-by-step handoff against the same route
// used by the delivered UI. Root expectations come from the tester's records.
export async function verifyRoutes(parts,execute=isolated){
 if(!parts.some(p=>p.task.parent))return 0
 const parents=parentsFor(parts)
 const code=parts.map(p=>p.code).join('\n')
 const samples=[]
 const known=new Map()
 for(const {task,cases} of parts){
  if(!task.parent){known.set(task.id,cases);continue}
  const upstream=known.get(task.parent)
  if(!upstream)throw Error('No verified parent for '+task.id)
  const direct=await execute(code,upstream.map(c=>({id:task.id,input:c.expected})))
  if(!Array.isArray(direct)||direct.length!==upstream.length||direct.some(v=>typeof v!=='string'))throw Error('Invalid downstream result')
  const linked=upstream.map((c,i)=>({id:task.id,input:c.input,expected:direct[i]}))
  known.set(task.id,linked)
  samples.push(...linked)
 }
 const actual=await execute(code,samples,parents)
 if(actual.length!==samples.length||samples.some((s,i)=>s.expected!==actual[i]))throw Error('Linked feature produced a different result from its individual steps')
 return samples.length
}
