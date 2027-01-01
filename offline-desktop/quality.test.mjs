import {test} from 'node:test'
import assert from 'node:assert/strict'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {mkdtempSync,mkdirSync,rmSync,writeFileSync,readFileSync,symlinkSync,existsSync} from 'node:fs'
import {lint,scan} from './validate.mjs'
import {report} from './report.mjs'
import {propose,apply} from './repair.mjs'
import {publish,current,rollback} from './release.mjs'
import {digest} from './project.mjs'
const goal='Example goal'
const file=(path,content)=>({path,content,task:'task-1'})
function setup(t,files=[file('src/main.mjs','import "./missing.mjs"'),file('src/util.mjs','export const x=1')]){
 const dir=mkdtempSync(join(tmpdir(),'quality-'))
 t.after(()=>rmSync(dir,{force:true,recursive:true}))
 const src=publish(dir,goal,{history:[],files,token:'fixture'},()=>true)
 return {dir,src,s:scan(dir,goal)}
}
const fake=(content='import "./util.mjs"',verdict='ready',override)=>({async ready(){},async generate(m,sys,data){
 if(m.endsWith(':1.5b'))return JSON.stringify({files:[{path:override||data.path,content}]})
 assert.equal(data.proposed,content)
 return JSON.stringify({verdict,feedback:'Simulated reviewer response'})
}})
test('syntax and JSON failures attributed to source',()=>{
 const issues=lint([file('a.mjs','const = 1'),file('b.js','if ('),file('c.json','{')])
 assert.deepEqual(issues.map(x=>x.code).sort(),['json','syntax','syntax'])
 assert.ok(issues.every(x=>x.task==='task-1'))
})
test('static imports and reexports use exact paths',()=>{
 const issues=lint([file('src/a.js','import "../b.mjs"; export * from "./B.mjs"; import "../../c.mjs"'),file('b.mjs','export default 42')])
 assert.deepEqual(issues.map(x=>x.code).sort(),['missing-import','outside'])
})
test('unknown languages and bare dependencies are notices',()=>{
 const issues=lint([file('a.ts','x'),file('b.js','import "unknown"')])
 assert.equal(issues.length,2);assert.ok(issues.every(x=>x.severity==='notice'))
})
test('generated source never runs',t=>{
 const {dir}=setup(t)
 const marker=join(dir,'should-not-exist')
 const code='import fs from "node:fs"; fs.writeFileSync('+JSON.stringify(marker)+',"x"); throw Error("do not run")'
 assert.deepEqual(lint([file('a.mjs',code)]),[])
 assert.equal(existsSync(marker),false)
})
test('changes stop inference before any calls',async t=>{
 const {src,dir}=setup(t)
 writeFileSync(join(src,'src/util.mjs'),'export const x=9')
 writeFileSync(join(src,'secret.txt'),'private')
 const s=scan(dir,goal)
 assert.equal(s.issues.length,2)
 assert.ok(!JSON.stringify(s).includes('private'))
 await assert.rejects(propose(s,goal,{ready:assert.fail}),/Manual/)
})
test('missing file and linked subdirectory are blocked',t=>{
 const {dir,src}=setup(t)
 rmSync(join(src,'src'),{recursive:true})
 assert.equal(scan(dir,goal).issues.length,2)
 symlinkSync(dir,join(src,'src'),'junction')
 assert.ok(scan(dir,goal).issues.every(i=>i.code==='integrity'))
})
test('clean project makes no model calls',async t=>{
 const {s}=setup(t,[file('x.json','{}')])
 await assert.rejects(propose(s,goal,{ready:assert.fail}),/No supported/)
})
test('proposal, recheck, isolated build and rollback',async t=>{
 const {dir,src,s}=setup(t)
 const p=await propose(s,goal,fake())
 assert.equal(p.ready,true)
 assert.equal(current(dir),src)
 const fixed=apply(dir,goal,p,digest(p))
 assert.notEqual(fixed,src)
 assert.equal(scan(dir,goal).issues.length,0)
 assert.equal(readFileSync(join(src,'src/main.mjs'),'utf8'),'import "./missing.mjs"')
 assert.equal(rollback(dir,fixed),src)
})
test('invalid repairs cannot pass on reviewer approval alone',async t=>{
 const {dir,s}=setup(t)
 for(const engine of [fake('const ='),fake('import "unknown-package"'),fake('import "./absent.js"'),fake('import "./util.mjs"','revise')]){
  const p=await propose(s,goal,engine)
  assert.equal(p.ready,false)
  assert.throws(()=>apply(dir,goal,p,digest(p)),/rejected/)
 }
})
test('arbitrary file changes rejected',async t=>{
 const {s}=setup(t)
 await assert.rejects(propose(s,goal,fake('valid','ready','src/other.js')),/unrelated/)
})
test('stale or edited proposals do not apply',async t=>{
 const {s,dir,src}=setup(t)
 const p=await propose(s,goal,fake()),key=digest(p)
 assert.throws(()=>apply(dir,goal,{...p,ready:false},key),/Stale/)
 writeFileSync(join(src,'src/util.mjs'),'manual edits')
 assert.throws(()=>apply(dir,goal,p,key),/Stale/)
 assert.equal(current(dir),src)
})
test('report safely presents model output',async t=>{
 const {s}=setup(t)
 const p=await propose(s,goal,fake())
 p.changes[0].feedback='<script>alert(1)</script>'
 const html=report(s,p)
 assert.ok(!html.includes('<script>'))
 assert.match(html,/&lt;script&gt;/)
})
