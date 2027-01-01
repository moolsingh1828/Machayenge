import {inspect,decision} from './check.js'
const $=id=>document.getElementById(id)
const repo='moolsingh1828/Machayenge', gh='https://github.com/'+repo
const branch='dev/offline-desktop-r8-r13'
const add=(parent,tag,text,cls)=>{
 const n=document.createElement(tag)
 if(cls)n.className=cls
 if(text!==undefined)n.textContent=text
 parent.append(n)
 return n
}
function button(parent,label,fn,cls){
 const b=add(parent,'button',label,cls);b.onclick=fn;return b
}
function link(parent,label,url){
 const a=add(parent,'a',label);a.href=url;a.target='_blank';a.rel='noopener'
}
function note(msg=''){$('alert').hidden=!msg;$('alert').textContent=msg}
function modal(title){
 $('heading').textContent=title;$('body').replaceChildren();$('modal').showModal();return $('body')
}
$('close').onclick=()=>$('modal').close()
$('desktop').onclick=()=>{
 const body=modal('Machayenge for Windows')
 add(body,'p','Download the repository ZIP and extract it. Open offline-desktop and double-click Machayenge.cmd. The scripted demo works without Ollama.')
 add(body,'p','Requires Node.js 22 or 24 and Python 3.10+ with Tkinter. For real tasks, start Ollama with qwen2.5-coder:1.5b and qwen2.5-coder:3b installed.','muted')
 link(body,'Download R13 source ZIP ↗',gh+'/archive/refs/heads/'+branch+'.zip')
 link(body,'Setup guide ↗',gh+'/tree/'+branch+'/offline-desktop')
}
let queue=[],cards=[],active='',local=false,epoch=0,loading=false
function display(){
 $('tasks').replaceChildren();$('agents').replaceChildren();$('detail').replaceChildren()
 $('count').textContent=cards.length
 $('runs').hidden=local
 const selected=cards.find(t=>t.task.id===active)||cards[0]
 if(!selected){add($('detail'),'h2','No tasks yet');return}
 active=selected.task.id
 for(const c of cards){
  const b=button($('tasks'),c.task.id,()=>{active=c.task.id;display()})
  b.setAttribute('aria-pressed',String(c===selected))
  add(b,'span',c.state)
 }
 const {task,author,reviewer,state,pair,findings}=selected,d=$('detail')
 for(const [role,r] of [['Author',author],['Reviewer',reviewer]]){
  const item=add($('agents'),'div');add(item,'b',role[0]);add(item,'strong',role);add(item,'span',r?.model||'Pending')
 }
 const title=add(d,'div',undefined,'row')
 add(title,'h2',task.id);add(title,'strong',state,'pill');add(d,'p',task.prompt)
 if(findings?.length){
  const box=add(d,'div',undefined,'warning')
  add(box,'b','Review flags')
  for(const message of findings)add(box,'p',message)
 }
 if(author){
  add(d,'small','AUTHOR  /  '+author.model)
  let draft=author.output
  try{
   const parsed=JSON.parse(draft)
   if(Array.isArray(parsed.files))draft=parsed.files.map(f=>f.path+'\n'+f.content).join('\n\n')
  }catch{}
  add(d,'pre',draft)
 }
 if(reviewer){
  const box=add(d,'details');add(box,'summary','Reviewer feedback · '+reviewer.model);add(box,'p',reviewer.output)
  if(!findings?.length)box.open=true
 }
 if(pair){
  const actions=add(d,'div',undefined,'actions')
  button(actions,'Review decision',()=>decide(pair),'primary')
  if(!local&&/^\d+$/.test(author.runId))link(actions,'View run ↗',gh+'/actions/runs/'+author.runId)
  add(d,'p','Decisions download to your device. No generated code is executed.','muted')
 }
}
function card(task,author,reviewer){
 if(!author&&!reviewer)return {task,state:'Queued'}
 if(!reviewer&&author?.role==='author'&&author.task?.id===task.id&&author.task?.prompt===task.prompt&&typeof author.output==='string')return {task,author,state:'Awaiting review'}
 const pair=[author,reviewer],v=inspect(pair)
 if(v.id!==task.id||v.author.task.prompt!==task.prompt||v.author!==author)throw Error('Task and records differ.')
 return {task,pair,author,reviewer,findings:v.findings,state:v.findings.length?'Revision required':'Reviewed'}
}
function decide(pair){
 const body=modal('Review '+pair[0].task.id),choices=add(body,'select')
 choices.setAttribute('aria-label','Decision')
 for(const [value,name] of [['request-revision','Request revision'],['accept-draft','Accept for testing'],['reject-draft','Reject draft']]){
  const o=add(choices,'option',name);o.value=value;o.disabled=value==='accept-draft'&&inspect(pair).findings.length>0
 }
 add(body,'label','Reason').htmlFor='reason'
 const reason=add(body,'textarea');reason.id='reason';reason.rows=4;reason.maxLength=1500
 const feedback=add(body,'p','','muted');feedback.setAttribute('role','status')
 button(body,'Download decision',()=>{
  try{
   const record=decision(pair,choices.value,reason.value)
   const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(record,null,2)],{type:'application/json'}))
   a.download='review-'+record.id+'-'+Date.now()+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),10000)
   feedback.textContent='Download requested. A revision request can be opened with Revise.cmd on your PC.'
  }catch(e){feedback.textContent=e.message}
 },'primary')
 add(body,'p','The file includes both original records. This action does not modify GitHub.','muted')
}
async function fetchRecord(path,optional=false){
 const r=await fetch('https://raw.githubusercontent.com/'+repo+'/refs/heads/agents/shared/.agents/r7/'+path+'.json?t='+Math.floor(Date.now()/10000),{cache:'no-store',signal:AbortSignal.timeout(14000)})
 if(optional&&r.status===404)return null
 if(!r.ok)throw Error('GitHub returned '+r.status)
 return r.json()
}
async function sync(){
 const seq=++epoch
 loading=true;$('refresh').disabled=true
 try{
  const q=await fetchRecord('queue')
  if(!Array.isArray(q)||q.length>5||q.some(t=>typeof t.id!=='string'||!/^[a-z][a-z0-9-]{0,39}$/.test(t.id)||typeof t.prompt!=='string')||new Set(q.map(t=>t.id)).size!==q.length)throw Error('Check the GitHub queue format.')
  const rows=await Promise.all(q.map(async task=>card(task,...await Promise.all(['author','reviewer'].map(role=>fetchRecord('records/'+task.id+'.'+role,true))))))
  if(seq!==epoch)return
  const changed=local||JSON.stringify(cards)!==JSON.stringify(rows)||!rows.length;local=false;queue=q;cards=rows
  $('origin').textContent='GITHUB  /  AGENTS/SHARED';$('refresh').textContent='Refresh'
  $('sync').textContent='Checked '+new Date().toLocaleTimeString()+' · Every 30s'
  note();if(changed)display()
 }catch(e){
  if(seq===epoch){note('Could not sync. '+e.message+' Previous results may be stale.');if(!cards.length)$('detail').textContent='Refresh to retry or open a local pair.';$('sync').textContent='Sync failed'}
 }finally{if(seq===epoch){loading=false;$('refresh').disabled=false}}
}
$('refresh').onclick=sync
$('load').onclick=()=>{$('files').value='';$('files').click()}
$('files').onchange=async e=>{
 const files=[...e.target.files]
 try{
  if(files.length!==2||files.some(f=>f.size>256000))throw Error('Choose exactly two files together, the author and reviewer JSON records for one task.')
  const pair=await Promise.all(files.map(async f=>JSON.parse(await f.text())))
  const v=inspect(pair)
  const row=card(v.author.task,v.author,v.reviewer)
  epoch++;local=true;loading=false;cards=[row];queue=[];note()
  $('refresh').disabled=false;$('refresh').textContent='GitHub queue'
  $('origin').textContent='THIS DEVICE  /  PRIVATE REVIEW';$('sync').textContent='Local files · Sync paused'
  display()
 }catch(err){note(err.message)}
}
$('create').onclick=()=>{
 const b=modal('New GitHub task')
 add(b,'p','This task will be public. Do not include private code, credentials or personal data. The two GitHub models start after you commit the queue.')
 add(b,'label','Task description').htmlFor='prompt'
 const prompt=add(b,'textarea');prompt.id='prompt';prompt.maxLength=1200;prompt.rows=4;prompt.placeholder='Write a JavaScript function and include one test case…'
 const msg=add(b,'p','','muted')
 const prepare=button(b,'Prepare queue',async()=>{
  if(!prompt.value.trim()){msg.textContent='Enter a task first.';return}
  prepare.disabled=true
  try{
   const q=await fetchRecord('queue')
   if(!Array.isArray(q)||q.length>=5)throw Error('Check the queue. It holds up to five tasks.')
   const data=JSON.stringify([...q,{id:'task-'+Date.now(),prompt:prompt.value.trim()}],null,2)
   prompt.readOnly=true;prepare.hidden=true
   msg.textContent='Copy the full queue below. In GitHub, check that the original tasks have not changed, replace the JSON and commit to agents/shared. Return here and refresh.'
   const box=add(b,'textarea');box.readOnly=true;box.rows=7;box.value=data;box.setAttribute('aria-label','Queue JSON')
   const copy=button(b,'Copy queue',async()=>{try{await navigator.clipboard.writeText(data);copy.textContent='Copied'}catch{box.select();copy.textContent='Press Ctrl+C'}})
   link(b,'Edit queue on GitHub ↗',gh+'/edit/agents/shared/.agents/r7/queue.json')
  }catch(e){msg.textContent=e.message;prepare.disabled=false}
 },'primary')
}
sync()
setInterval(()=>{if(!document.hidden&&!local&&!loading&&!$('modal').open)sync()},30000)
