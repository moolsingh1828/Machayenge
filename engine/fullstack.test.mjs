import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync,readdirSync,readFileSync,existsSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {mount,records} from './app.mjs'
import {fullstack} from './fullstack.mjs'
import {folderMemory} from './memory.mjs'

const goal='Manage expenses using SQLite and a REST API.'
const outputs={
 plan:{title:'Expenses',dataTask:'Create fields',metricTask:'Sum',copyTask:'Label'},
 data:{fields:[{key:'cost',type:'number',label:'Cost',choices:[]},{key:'note',type:'text',label:'Note',choices:[]}]},
 metric:{field:'cost',operation:'sum',label:'Total'},
 copy:{intro:'Expenses',add:'New expense',empty:'No entries'}
}
function temp(t){
 const root=mkdtempSync(join(tmpdir(),'api-build-'))
 t.after(()=>rmSync(root,{recursive:true,force:true}))
 return root
}
const ask=async({id})=>structuredClone(outputs[id])
test('deliver a self-contained API with an empty SQLite database and a functioning client',async t=>{
 const root=temp(t)
 const store=folderMemory(join(root,'shared'))
 const dir=await fullstack({goal,root,ask,store,parallel:2})
 const folder=join(dir,'delivery')
 assert(!existsSync(join(folder,'records.sqlite')))
 assert.equal((await store.get('validation')).tests.length,20)
 const spec=JSON.parse(readFileSync(join(folder,'schema.json')))
 const {start}=await import('./server.mjs')
 const server=await start(folder)
 const original=globalThis.fetch
 const before={document:globalThis.document,confirm:globalThis.confirm}
 try{
  class El{
   children=[];value=''
   append(c){this.children.push(c)}
   replaceChildren(){this.children=[]}
   reset(){} focus(){}
  }
  const nodes={},el=id=>nodes[id]??=new El()
  globalThis.document={getElementById:el,createElement:()=>new El()}
  globalThis.fetch=(path,opts)=>original(server.origin+path,opts)
  globalThis.confirm=()=>true
  await mount(spec,records(spec),null,true)
  const [cost,note]=el('fields').children.map(n=>n.children[0])
  cost.value='19.50';note.value='Bus'
  const submit=()=>el('form').onsubmit({preventDefault(){}})
  await submit()
  assert.equal(el('value').textContent,'19.50')
  const click=n=>el('list').children[0].children[2].children[n].onclick()
  click(0);cost.value='5.55';await submit()
  assert.equal(el('value').textContent,'5.55')
  await click(1)
  assert.equal(el('value').textContent,'0.00')
 }finally{Object.assign(globalThis,before,{fetch:original});await server.stop()}
})
test('failed acceptance check cannot deliver a database project',async t=>{
 const root=temp(t)
 await assert.rejects(fullstack({goal,root,ask,accept(){throw Error('wrong contract')}}),/wrong contract/)
 assert(!existsSync(join(root,readdirSync(root)[0],'delivery')))
})
