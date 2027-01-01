import {test} from 'node:test'
import assert from 'node:assert/strict'
import {inspect,decision} from './check.mjs'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
const read=file=>readFileSync(new URL(file,import.meta.url),'utf8')
const [a,r]=['author','reviewer'].map(role=>JSON.parse(read('example/count-blocked-001.'+role+'.json')))
const pair=[a,r],clean=[a,{...r,output:'Check empty inputs.'}]
test('actual R7 regression',()=>assert.match(inspect(pair).findings[1],/give 0/))
test('role order independent',()=>assert.deepEqual(inspect([r,a]),inspect(pair)))
test('mismatched sources',()=>assert.throws(()=>inspect([a,{...r,source:'old'}]),/different draft/))
test('reject changed prompt',()=>assert.throws(()=>inspect([a,{...r,task:{...r.task,prompt:'changed'}}]),/differ/))
test('reject duplicate roles and missing records',()=>{for(const p of [[a,a],[],[null,r],[a,{...r,output:''}]])assert.throws(()=>inspect(p))})
test('cannot accept conflict',()=>assert.throws(()=>decision(pair,'accept-draft','yes'),/warnings/))
test('mandatory reason',()=>assert.throws(()=>decision(clean,'reject-draft',' ')))
test('human review by default',()=>assert.equal(inspect(clean).status,'human-review'))
test('decision keeps original evidence',()=>assert.deepEqual(decision(clean,'accept-draft','checked').reviewer,clean[1]))
test('other literal, correct and incorrect expectations',()=>{
 const task={id:'test',prompt:"countDone(items) counts exact lowercase 'done' strings"}
 const check=n=>inspect([{...a,task},{...r,task,output:"countDone(['done','DONE']) Expected Output: "+n}]).findings.length
 assert.equal(check(1),0);assert.equal(check(2),1)
})
test('offline page loads sample, rejects stale import and exports decision',async()=>{
 const elements={},get=id=>elements[id]??={replaceChildren(...items){this.items=items}}
 let file,clicked=false
 const html=read('Machayenge-R8.html')
 assert.match(html,/default-src 'none'/)
 runInNewContext(html.split('<script>')[1].split('</script>')[0],{
  document:{getElementById:get,createElement:()=>({click(){clicked=true}})},Blob,
  URL:{createObjectURL:b=>{file=b;return 'blob:test'}},setTimeout(){}
 })
 assert.equal(get('accept').disabled,true)
 assert.equal(get('warnings').items.length,2)
 get('note').value='Use strict comparison';get('save').onclick()
 assert.equal(clicked,true);assert.equal(JSON.parse(await file.text()).choice,'request-revision')
 const load=rows=>get('files').onchange({target:{files:rows.map(x=>({size:200,text:async()=>JSON.stringify(x)}))}})
 await load([a,a]);assert.equal(get('report').hidden,true)
 await load(clean);assert.equal(get('report').hidden,false);assert.equal(get('accept').disabled,false)
 assert.equal(get('note').value,'')
})
