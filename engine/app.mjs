// This same implementation is embedded in each deliverable and exercised before release.
export function records(spec){
 const fields=spec.fields
 function clean(raw){
  const result={}
  for(const {key,label,type,choices} of fields){
   const value=String(raw[key]??'').trim()
   if(!value||value.length>250)throw Error('Check '+label)
   if(type==='number'&&(!/^-?\d+(\.\d{1,2})?$/.test(value)||Math.abs(Number(value))>1e9))throw Error('Use a number with up to two decimal places for '+label)
   if(type==='date'&&(!/^\d{4}-\d\d-\d\d$/.test(value)||!Number.isFinite(Date.parse(value))||new Date(value).toISOString().slice(0,10)!==value))throw Error('Check '+label)
   if(type==='choice'&&!choices.includes(value))throw Error('Choose '+label)
   result[key]=value
  }
  return result
 }
 function save(rows,index,raw){
  const row=clean(raw)
  if(index===-1)return [...rows,row]
  if(!rows[index])throw Error('Record no longer exists')
  return rows.map((r,i)=>i===index?row:r)
 }
 function remove(rows,index){return rows.filter((_,i)=>i!==index)}
 function view(rows,query=''){
  const visible=rows.map((row,index)=>({row,index})).filter(({row})=>Object.values(row).some(v=>v.toLowerCase().includes(query.trim().toLowerCase())))
  const {operation,field}=spec.metric
  const cents=visible.reduce((n,{row})=>n+Math.round(Number(row[field]||0)*100),0)
  return {visible,total:operation==='count'?visible.length:cents/100}
 }
 return {clean,save,remove,view}
}

export function mount(spec,api,storeKey,remote=false){
 let saved=[],busy=false
 async function request(path='',method='GET',payload){
  const r=await fetch('/api/records'+path,{method,headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)})
  const data=await r.json()
  if(!r.ok)throw Error(data)
  saved=data
  return data.map(r=>api.clean(r.values))
 }
 const el=id=>document.getElementById(id)
 function make(parent,tag,text){
  const n=document.createElement(tag)
  if(text!==undefined)n.textContent=text
  parent.append(n);return n
 }
 const form=el('form'),inputs={}
 let rows=[],editing=-1
 el('title').textContent=spec.title
 el('note').textContent=spec.copy.intro
 el('search').placeholder='Search all fields'
 el('metric').textContent=spec.metric.label
 for(const f of spec.fields){
  const label=make(el('fields'),'label',f.label)
  const input=inputs[f.key]=make(label,f.type==='choice'?'select':'input')
  if(f.type==='choice'){
   make(input,'option','Choose…').value=''
   for(const v of f.choices)make(input,'option',v).value=v
  }else{input.type=f.type;if(f.type==='number')input.step='0.01'}
  input.required=true;input.maxLength=250
  make(el('headers'),'th',f.label)
 }
 make(el('headers'),'th','Actions')
 function reset(){
  editing=-1;form.reset();el('submit').textContent=spec.copy.add;el('cancel').hidden=true
 }
 function draw(){
  const {visible,total}=api.view(rows,el('search').value)
  el('value').textContent=spec.metric.operation==='sum'?total.toFixed(2):String(total)
  el('list').replaceChildren()
  el('empty').textContent=visible.length?'':rows.length?'No matching records':spec.copy.empty
  for(const {row,index} of visible){
   const tr=make(el('list'),'tr')
   for(const f of spec.fields)make(tr,'td',row[f.key])
   const actions=make(tr,'td')
   make(actions,'button','Edit').onclick=()=>{
    if(busy)return
    editing=index
    for(const f of spec.fields)inputs[f.key].value=row[f.key]
    el('submit').textContent='Save changes';el('cancel').hidden=false
    inputs[spec.fields[0].key].focus()
   }
   make(actions,'button','Delete').onclick=()=>{
    if(!busy&&confirm('Delete this record?'))return persist(api.remove(rows,index),index,true)
   }
  }
 }
 async function persist(next,index=editing,deleting=false){
  if(busy)return
  busy=true;el('submit').disabled=true
  try{
   if(remote){
    const record=saved[index]
    const payload={revision:record?.revision,values:deleting?undefined:next[index<0?next.length-1:index]}
    rows=await request(record?'/'+record.id:'',deleting?'DELETE':record?'PUT':'POST',payload)
   }else{
    localStorage.setItem(storeKey,JSON.stringify(next));rows=next
   }
   reset();el('search').value='';draw();el('message').textContent=remote?'Saved to SQLite.':'Saved in this browser.'
  }catch(e){el('message').textContent=remote?e.message:'Storage unavailable. Changes were not saved.'}
  finally{busy=false;el('submit').disabled=false}
 }
 form.onsubmit=e=>{
  e.preventDefault()
  try{return persist(api.save(rows,editing,Object.fromEntries(spec.fields.map(f=>[f.key,inputs[f.key].value]))))}
  catch(error){el('message').textContent=error.message}
 }
 el('cancel').onclick=reset;el('search').oninput=draw
 if(remote){
  busy=true;el('submit').disabled=true;el('message').textContent='Loading records…'
  return request().then(data=>{
   rows=data;reset();draw();busy=false;el('submit').disabled=false;el('message').textContent='Saved on this computer in SQLite.'
  }).catch(()=>{el('message').textContent='Database unavailable. Start the server and reload.'})
 }
 try{rows=JSON.parse(localStorage.getItem(storeKey)||'[]').map(api.clean)}
 catch{el('message').textContent='Cannot read existing data. Saving is disabled to preserve it.';el('submit').disabled=true;form.onsubmit=e=>e.preventDefault()}
 reset();draw()
}

export function render(spec,key,remote=false){
 const data=JSON.stringify(spec).replaceAll('<','\\u003c')
 return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; ${remote?"connect-src 'self';":""} script-src 'unsafe-inline'; style-src 'unsafe-inline'; form-action 'none'; base-uri 'none'">
<title>Offline tracker</title>
<style>
*{box-sizing:border-box}body{max-width:1000px;margin:5vh auto;padding:0 4%;font:16px/1.5 system-ui;color:#182d37;background:#f4f7f7}
h1,p{margin:0 0 12px}header,form,section{padding:22px;background:white;border-radius:15px;margin-bottom:16px}
header{background:#104944;color:white;display:flex;justify-content:space-between;gap:15px;flex-wrap:wrap}strong{display:block;font-size:1.7rem}
#fields{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:14px;margin-bottom:16px}
label,th{font-weight:600;font-size:14px}
input,select,button{font:inherit;border:1px solid #ccd8d9;border-radius:8px;padding:9px;background:white;color:inherit}
input,select{display:block;width:100%;margin-top:5px}button{cursor:pointer;margin:3px}button:hover{border-color:#137267}
#submit{background:#11655b;color:white}section{overflow:auto}table{border-collapse:collapse;width:100%;text-align:left;margin:18px 0}
td,th{border-bottom:1px solid #e7ecec;padding:10px;overflow-wrap:anywhere;min-width:95px}#message{font-size:14px}
</style>
<header><div><h1 id="title"></h1><p id="note"></p></div><div><span id="metric"></span><strong id="value"></strong></div></header>
<form id="form"><div id="fields"></div><button id="submit" type="submit"></button><button id="cancel" type="button">Cancel</button><p role="status" id="message">Stored only in this browser.</p></form>
<section><input type="search" aria-label="Search records" id="search"><table><thead><tr id="headers"></tr></thead><tbody id="list"></tbody></table><p id="empty"></p></section>
<script>const spec=${data};document.title=spec.title;(${mount})(spec,(${records})(spec),${JSON.stringify(key)},${remote})</script></html>`
}
