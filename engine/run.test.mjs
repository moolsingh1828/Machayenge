import {test} from 'node:test'
import assert from 'node:assert/strict'
import {join} from 'node:path'
import {mkdtempSync,rmSync,readFileSync,existsSync,readdirSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {build} from './run.mjs'
import {records,mount} from './app.mjs'
const goal='Track expenses in INR by category and date with a total.'
const responses={
 plan:{title:'Expenses',dataTask:'Design expense fields',copyTask:'Label the form',metricTask:'Calculate total'},
 data:{fields:[{key:'amount',label:'Amount',type:'number',choices:[]},{key:'date',label:'Date',type:'date',choices:[]},{key:'category',label:'Category',type:'choice',choices:['Food','Travel']}]},
 copy:{intro:'Track spending',add:'Add expense',empty:'No expenses'},
 metric:{operation:'sum',field:'amount',label:'Total INR'}
}
function temp(t){
 const root=mkdtempSync(join(tmpdir(),'machayenge-'))
 t.after(()=>rmSync(root,{recursive:true,force:true}))
 return root
}
test('two workers share a plan, repair a wrong field, integrate and release',async t=>{
 const root=temp(t),seen=new Set()
 let attempts=0
 const dir=await build({goal,root,parallel:2,ask:async({id,model,input})=>{
  seen.add(model)
  if(id!=='plan')assert.deepEqual(input.plan,responses.plan)
  if(id==='metric'){
   assert.deepEqual(input.data,responses.data)
   if(++attempts===1)return {...responses.metric,field:'date'}
   assert.match(input.correction,/numeric/)
  }
  return structuredClone(responses[id])
 }})
 assert.equal(seen.size,2)
 assert.equal(attempts,2)
 assert.match(readFileSync(join(dir,'delivery/index.html'),'utf8'),/Total INR/)
 assert.equal(JSON.parse(readFileSync(join(dir,'validation.json'))).passed,true)
})
test('failure blocks dependents but independent work finishes without a release',async t=>{
 const root=temp(t)
 await assert.rejects(build({root,goal,ask:async({id})=>id==='data'?{}:responses[id]}),/No release/)
 const dir=join(root,readdirSync(root)[0])
 const states=Object.fromEntries(JSON.parse(readFileSync(join(dir,'report.json'))).tasks.map(t=>[t.id,t.status]))
 assert.deepEqual(states,{plan:'succeeded',data:'failed',copy:'succeeded',metric:'skipped'})
 assert.equal(existsSync(join(dir,'delivery')),false)
})
test('input cannot become executable markup',async t=>{
 const dir=await build({root:temp(t),goal,ask:async({id})=>id==='plan'?{...responses.plan,title:'</script><script>throw Error()</script>'}:responses[id]})
 assert.equal(readFileSync(join(dir,'delivery/index.html'),'utf8').split('<script>').length,2)
})
test('form handlers persist entries, filter, edit and delete using a simulated DOM',()=>{
 class El{
  children=[];value=''
  append(el){this.children.push(el)}
  replaceChildren(){this.children=[]}
  focus(){} reset(){}
 }
 const nodes={}
 const el=id=>nodes[id]??=new El()
 globalThis.document={createElement:()=>new El(),getElementById:el}
 globalThis.confirm=()=>true
 const storage=new Map()
 globalThis.localStorage={getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)}
 const spec={...responses.data,metric:responses.metric,copy:responses.copy,title:'Expenses'}
 mount(spec,records(spec),'test')
 const [amount,date,category]=el('fields').children.map(n=>n.children[0])
 const submit=()=>el('form').onsubmit({preventDefault(){}})
 amount.value='99.50';date.value='2026-03-10';category.value='Food';submit()
 amount.value='150';category.value='Travel';submit()
 assert.equal(el('value').textContent,'249.50')
 el('search').value='travel';el('search').oninput()
 assert.equal(el('value').textContent,'150.00')
 const action=n=>el('list').children[0].children[3].children[n].onclick()
 action(0);amount.value='160';submit()
 assert.equal(el('value').textContent,'259.50')
 action(1)
 assert.equal(JSON.parse(storage.get('test'))[0].amount,'160')
 assert.equal(el('value').textContent,'160.00')
})
