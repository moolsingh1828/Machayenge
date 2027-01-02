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
 $('heading').textContent=title;$('body').replaceChildren();if(!$('modal').open)$('modal').showModal();$('modal').scrollTop=0;return $('body')
}
$('close').onclick=()=>$('modal').close()
$('desktop').onclick=()=>{
 const body=modal('Machayenge for Windows')
 add(body,'p','Download the repository ZIP and extract it. Open offline-desktop and double-click Machayenge.cmd. The scripted demo works without Ollama.')
 add(body,'p','Requires Node.js 22 or 24 and Python 3.10+ with Tkinter. For real tasks, start Ollama with qwen2.5-coder:1.5b and qwen2.5-coder:3b installed.','muted')
 link(body,'Download R13 source ZIP ↗',gh+'/archive/refs/heads/'+branch+'.zip')
 link(body,'Setup guide ↗',gh+'/tree/'+branch+'/offline-desktop')
}
let queue=[],cards=[],active=location.hash.startsWith('#task/')?location.hash.slice(6):'',local=false,epoch=0,loading=false
const lanes=['todo','tasks','done'], names=['To do','In progress','Done']
const key='machayenge.personal.v1'
let personal=[], viewing=!!active
try{
 const data=JSON.parse(localStorage.getItem(key)||'[]')
 if(Array.isArray(data))personal=data.filter(t=>typeof t?.prompt==='string'&&lanes.includes(t.lane))
}catch{}
$('tools').addEventListener('click',e=>{if(['A','BUTTON'].includes(e.target.tagName))$('tools').open=false})
window.addEventListener('click',e=>{if(!$('tools').contains(e.target))$('tools').open=false})
window.addEventListener('keydown',e=>{if(e.key==='Escape')$('tools').open=false})
function home(){
 viewing=false;active='';history.replaceState(null,'',location.pathname);display()
}
$('back').onclick=home
function edit(item,draft=item){
 const body=modal(item?'Edit task':'New task')
 add(body,'label','What needs to be done?').htmlFor='description'
 const input=add(body,'textarea');input.id='description';input.rows=4;input.maxLength=1200;input.value=draft?.prompt||''
 input.placeholder='Describe the work and what you expect…'
 add(body,'label','Status').htmlFor='stage'
 const stage=add(body,'select');stage.id='stage'
 lanes.forEach((id,i)=>{add(stage,'option',names[i]).value=id})
 stage.value=draft?.lane||'todo'
 const msg=add(body,'p','Personal tasks stay in this browser. AI tasks require a public GitHub commit.','muted')
 const actions=add(body,'div',undefined,'actions')
 function save(remove=false){
  if(!remove&&!input.value.trim()){msg.textContent='Describe the task first.';return}
  const next=personal.filter(t=>t!==item)
  if(!remove)next.unshift({prompt:input.value.trim(),lane:stage.value})
  try{localStorage.setItem(key,JSON.stringify(next))}catch{msg.textContent='Browser storage unavailable. Task was not saved.';return}
  personal=next;if(filter==='shared')filter='all';close();home()
 }
 button(actions,item?'Save changes':'Add to board',()=>save(),'primary')
 button(actions,'Prepare AI task',()=>{if(input.value.trim())compose(input.value.trim(),value=>edit(item,{prompt:value,lane:stage.value}));else msg.textContent='Describe the task first.'})
 if(item)button(actions,'Delete',e=>{e.currentTarget.textContent='Confirm delete';e.currentTarget.onclick=()=>save(true)})
 input.focus?.()
}
function status(c){
 if(!local&&c.pair)try{
  const r=JSON.parse(localStorage.getItem('machayenge.review.'+c.task.id))?.record
  if(r?.author.output===c.author.output&&r.reviewer.output===c.reviewer.output&&r.author.task.prompt===c.task.prompt){
   if(r.choice==='accept-draft'&&!c.findings.length)return 'Accepted for testing'
   if(r.choice==='request-revision')return 'Revision requested'
   if(r.choice==='reject-draft')return 'Rejected'
  }
 }catch{}
 return c.state
}
let filter='all',dragged=null
for(const id of ['all','mine','shared']){
 $(id).onclick=()=>{filter=id;display()}
}
function stopDrag(){
 dragged=null
 for(const id of ['waiting','working','finished'])$(id).className=''
}
for(const [index,id] of ['waiting','working','finished'].entries()){
 const zone=$(id)
 zone.ondragover=e=>{
  if(!dragged)return
  e.preventDefault();e.dataTransfer.dropEffect='move';zone.className='target'
 }
 zone.ondragleave=e=>{if(!zone.contains?.(e.relatedTarget))zone.className=''}
 zone.ondrop=e=>{
  if(!dragged)return
  e.preventDefault()
  const item=dragged
  stopDrag()
  if(item.lane===lanes[index]||!personal.includes(item)||local)return
  const next=personal.map(t=>t===item?{...t,lane:lanes[index]}:t)
  try{localStorage.setItem(key,JSON.stringify(next))}
  catch{note('Could not save the move. Check browser storage.');return}
  personal=next;display()
 }
}
function tile(lane,prompt,label,source,fn,item){
 const b=button($(lane),'',fn,'card')
 if(item){
  b.draggable=true
  b.title='Drag to another column or click to change status'
  b.ondragstart=e=>{dragged=item;e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('text/plain','Personal task')}
  b.ondragend=stopDrag
 }
 add(b,'span',label,'tag')
 add(b,'strong',prompt)
 add(b,'small',source+'  →')
}
function openTask(id){
 active=id;viewing=true
 if(!local)history.replaceState(null,'','#task/'+id)
 display();$('detail').focus?.()
}
function display(){
 for(const id of lanes)$(id).replaceChildren()
 $('agents').replaceChildren();$('detail').replaceChildren()
 $('runs').hidden=local
 $('create').hidden=local
 if(!local&&filter!=='shared')for(const t of personal)tile(t.lane,t.prompt,'Personal','Edit task',()=>edit(t),t)
 for(const c of cards){
  if(!local&&filter==='mine')continue
  const label=status(c)
  const lane=/^(accepted|accepted for testing|done|completed)$/i.test(label)?'done':/^(queued|ready|pending|blocked|waiting|rejected|planned|to do)$/i.test(label)?'todo':'tasks'
  tile(lane,local?c.task.prompt.split('\nTask: ').at(-1):c.task.prompt,label,local?c.task.id:'GitHub · '+c.task.id,()=>openTask(c.task.id))
 }
 lanes.forEach((id,i)=>{
  const count=$(id).children.length
  $(['todoCount','count','doneCount'][i]).textContent=count
  if(!count)add($(id),'p',['No tasks waiting','No active tasks','No completed tasks'][i],'empty')
 })
 const selected=cards.find(t=>t.task.id===active)
 $('board').hidden=!!(viewing&&selected);$('view').hidden=!$('board').hidden
 $('filters').hidden=local||$('board').hidden
 for(const id of ['all','mine','shared'])$(id).setAttribute('aria-pressed',String(filter===id))
 if(!selected||!viewing)return
 const {task,author,reviewer,state,pair,findings}=selected,d=$('detail')
 for(const [role,r] of [['Author',author],['Reviewer',reviewer]]){
  const item=add($('agents'),'div');add(item,'b',role[0]);add(item,'strong',role);add(item,'span',r?.model||'Pending')
 }
 const title=add(d,'div',undefined,'row')
 add(title,'h2',task.id);add(title,'strong',status(selected),'pill');add(d,'p',task.prompt)
 if(selected.notes)add(d,'p',selected.notes,'meta')
 if(selected.deps?.length)for(const id of selected.deps)button(d,'Open dependency · '+id,()=>openTask(id))
 if(findings?.length){
  const box=add(d,'div',undefined,'warning')
  add(box,'b','Check before accepting')
  for(const message of findings)add(box,'p',message)
 }
 if(author){
  const output=add(d,'details');add(output,'summary','View draft')
  let draft=author.output
  try{
   const parsed=JSON.parse(draft)
   if(Array.isArray(parsed.files))draft=parsed.files.map(f=>f.path+'\n'+f.content).join('\n\n')
  }catch{}
  add(output,'pre',draft)
 }
 if(reviewer){
  const box=add(d,'details');add(box,'summary','Reviewer feedback');add(box,'p',reviewer.output)

 }
 if(pair&&!author.demo){
  const actions=add(d,'div',undefined,'actions')
  button(actions,'Review decision',()=>decide(pair),'primary')
  const extra=add(d,'details');add(extra,'summary','Files and activity')
  button(extra,'Download records',()=>saveJSON({author,reviewer},task.id+'-pair.json'))
  if(!local)button(actions,'Prepare follow-up',()=>compose('Follow-up to '+task.id+'\n'+task.prompt+'\nAddress the following review points: '+reviewer.output))
  if(!local&&/^\d+$/.test(author.runId))link(extra,'View run ↗',gh+'/actions/runs/'+author.runId)
  if(!local){try{const saved=JSON.parse(localStorage.getItem('machayenge.review.'+task.id));if(saved?.record?.author?.output===author.output&&saved.record.reviewer.output===reviewer.output)add(d,'p','Your saved decision · '+saved.record.choice,'muted')}catch{}}
  add(extra,'p','Decisions download to your device. No generated code is executed.','muted')
 }
}
function card(task,author,reviewer){
 if(!author&&!reviewer)return {task,state:'Queued'}
 if(!reviewer&&author?.role==='author'&&author.task?.id===task.id&&author.task?.prompt===task.prompt&&typeof author.output==='string')return {task,author,state:'Awaiting review'}
 const pair=[author,reviewer],v=inspect(pair)
 if(v.id!==task.id||v.author.task.prompt!==task.prompt||v.author!==author)throw Error('Task and records differ.')
 return {task,pair,author,reviewer,findings:v.findings,state:v.findings.length?'Revision required':'Reviewed'}
}
function saveJSON(record,name){
 const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(record,null,2)],{type:'application/json'}))
 a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),10000)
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
   const name='review-'+record.id+'-'+Date.now()+'.json'
   saveJSON(record,name)
   if(!local){
    try{localStorage.setItem('machayenge.review.'+record.id,JSON.stringify({name,record}));display()}catch{feedback.textContent='Downloaded. History storage unavailable.';return}
   }
   feedback.textContent='Download requested. '+(record.choice==='request-revision'?'Drag it onto Revise.cmd on your PC.':record.choice==='accept-draft'&&record.author.origin?'Drag it onto Accept.cmd in the matching desktop project.':'Keep the decision with your records.')
  }catch(e){feedback.textContent=e.message}
 },'primary')
 add(body,'p','The file includes both original records. This action does not modify GitHub.','muted')
}
async function fetchRecord(path,optional=false,stage='r7',fresh=false){
 const r=await fetch('https://raw.githubusercontent.com/'+repo+'/refs/heads/agents/shared/.agents/'+stage+'/'+path+'.json?t='+(fresh?Date.now():Math.floor(Date.now()/10000)),{cache:'no-store',signal:AbortSignal.timeout(14000)})
 if(optional&&r.status===404)return null
 if(!r.ok)throw Error('GitHub returned '+r.status)
 return r.json()
}
async function sync(fresh=false){
 const seq=++epoch
 loading=true;$('refresh').disabled=true
 try{
  const q=await fetchRecord('queue',false,'r7',fresh===true)
  if(!Array.isArray(q)||q.length>5||q.some(t=>typeof t.id!=='string'||!/^[a-z][a-z0-9-]{0,39}$/.test(t.id)||typeof t.prompt!=='string')||new Set(q.map(t=>t.id)).size!==q.length)throw Error('Check the GitHub queue format.')
  const rows=await Promise.all(q.map(async task=>card(task,...await Promise.all(['author','reviewer'].map(role=>fetchRecord('records/'+task.id+'.'+role,true))))))
  if(seq!==epoch)return
  if(local){$('summary').textContent='';viewing=location.hash.startsWith('#task/');active=location.hash.slice(6)}
  const changed=local||JSON.stringify(cards)!==JSON.stringify(rows)||!rows.length;local=false;queue=q;cards=rows
  $('origin').textContent='GitHub';$('refresh').textContent='Refresh'
  $('sync').textContent='Checked '+new Date().toLocaleTimeString()+' · Every 30s'
  note();if(changed)display()
 }catch(e){
  if(seq===epoch){note('Could not sync. '+e.message+' Previous results may be stale.');if(!cards.length)display();$('sync').textContent='Sync failed'}
 }finally{if(seq===epoch){loading=false;$('refresh').disabled=false}}
}
$('refresh').onclick=()=>sync(true)
$('load').onclick=()=>{$('files').value='';$('files').click()}
$('files').onchange=async e=>{
 const files=[...e.target.files]
 try{
  if(![1,2].includes(files.length)||files.some(f=>f.size>256000))throw Error('Select an exported pair, a decision, or two author and reviewer JSON files.')
  let pair=await Promise.all(files.map(async f=>JSON.parse(await f.text())))
  if(pair.length===1)pair=[pair[0].author,pair[0].reviewer]
  const v=inspect(pair)
  const row=card(v.author.task,v.author,v.reviewer)
  epoch++;local=true;history.replaceState(null,'',location.pathname);loading=false;$('summary').textContent='';cards=[row];queue=[];note();active=row.task.id;viewing=true
  $('refresh').disabled=false;$('refresh').textContent='GitHub queue'
  $('origin').textContent='Private review';$('sync').textContent='Local files · Sync paused'
  display()
 }catch(err){note(err.message)}
}
$('create').onclick=()=>edit()
function compose(initial,back){
 const b=modal('Prepare AI task')
 add(b,'p','GitHub tasks are public. Remove private information. The agents start only after you commit on GitHub.')
 add(b,'label','Task description').htmlFor='prompt'
 const prompt=add(b,'textarea');prompt.id='prompt';prompt.value=initial;prompt.maxLength=1200;prompt.rows=4;prompt.placeholder='Write a JavaScript function and include one test case…'
 const msg=add(b,'p',initial.length>1200?'Shorten this draft to 1200 characters before continuing.':'','muted')
 const prepare=button(b,'Continue',async()=>{
  if(prompt.value.length>1200){msg.textContent='Shorten the draft to 1200 characters before continuing.';return}
  if(!prompt.value.trim()){msg.textContent='Enter a task first.';return}
  prepare.disabled=true;prompt.readOnly=true
  try{
   const q=await fetchRecord('queue',false,'r7',true)
   if(!Array.isArray(q)||q.some(t=>!t||typeof t.id!=='string'||typeof t.prompt!=='string'))throw Error('The GitHub queue is invalid. Check it before continuing.')
   if(q.length>=5)throw Error('The GitHub queue already has five tasks. Free a slot before preparing another.')
   if(prepare.isConnected===false||!$('modal').open)return
   const task={id:'task-'+Date.now(),prompt:prompt.value.trim()}
   const data=JSON.stringify([...q,task],null,2)
   const page=modal('Send to agents')
   add(page,'p',task.prompt,'preview')
   add(page,'p','Nothing has been sent. Your task becomes public only after you confirm it on GitHub or in the Windows helper.','muted')
   const setup=add(page,'details')
   add(setup,'summary','First time? Set up the Windows helper')
   add(setup,'p','Download and extract the project ZIP. Open the Send-to-agents folder. Keep Send.cmd and send.mjs together. Requires Node.js 22+ and Git with write access to this project.')
   link(setup,'Download project ZIP ↗',gh+'/archive/refs/heads/main.zip')
   const guide=add(page,'ol',undefined,'steps')
   const save=add(guide,'li')
   button(save,'Download task',()=>saveJSON(task,'machayenge-'+task.id+'.json'),'primary')
   add(guide,'li','Double-click Send.cmd to open the latest task in Downloads, or drag the downloaded file onto Send.cmd. Check the task and type SEND to publish.')
   const last=add(guide,'li')
   const manual=add(page,'details')
   add(manual,'summary','Use GitHub without the Windows helper')
   const steps=add(manual,'ol',undefined,'steps')
   const first=add(steps,'li')
   const copy=button(first,'Copy updated queue',async()=>{
    try{await navigator.clipboard.writeText(data);copy.textContent='Copied ✓'}
    catch{details.open=true;box.select();copy.textContent='Press Ctrl+C to copy'}
   },'primary')
   const details=add(first,'details');add(details,'summary','Preview queue')
   const box=add(details,'textarea');box.readOnly=true;box.rows=6;box.value=data;box.setAttribute('aria-label','Queue JSON')
   const second=add(steps,'li')
   link(second,'Open GitHub editor ↗',gh+'/edit/agents/shared/.agents/r7/queue.json')
   add(second,'p','Compare the existing tasks with the preview. If anything changed, go back and prepare again. Otherwise replace the file contents with the copied text and commit to agents/shared.')
   add(steps,'li','Return here and choose Check for my task.')
   const check=button(last,'Check for my task',async()=>{
    check.disabled=true;result.textContent='Checking GitHub…'
    try{
     const current=await fetchRecord('queue',false,'r7',true)
     if(!current.some(t=>t.id===task.id&&t.prompt===task.prompt)){result.textContent='Not visible yet. Check that you committed the file, then try again in a few seconds.';return}
     if(check.isConnected===false||!$('modal').open)return
     filter='shared';close();home();await sync(true)
    }catch{result.textContent='Could not check GitHub. Try again.'}
    finally{check.disabled=false}
   })
   const result=add(last,'p','','muted');result.setAttribute('role','status')
   button(page,'← Edit description',()=>compose(task.prompt,back))
  }catch(e){msg.textContent=e.message;prepare.disabled=false;prompt.readOnly=false}
 },'primary')
 if(back)button(b,'Back to personal task',()=>back(prompt.value))
}
display();sync()
setInterval(()=>{if(!document.hidden&&!local&&!loading&&!$('modal').open)sync()},30000)

const titles=['Agent messages','PR activation','Task claims','Team voting','Task delivery','Worker queue','AI handoff','Review decisions','Revision loop','Project board','Build versions','Validation & repair','Desktop workspace']
const records=['03-ack','02-response','results/claim-001','decision','status','queue','queue']
const describe=[
 v=>v.agreement,
 v=>v.feedback,
 v=>'Agent '+v.agent+' · '+v.result,
 v=>'Plan '+v.winner+' · '+v.assignments.map(t=>t.owner+' → '+t.id).join(', '),
 v=>v.delivered+' of '+v.total+' delivered · '+v.tasks.map(t=>t.id).join(', '),
 v=>v.map(t=>t.id+' · '+(t.result?.state||'pending')).join(', ')||'Queue empty',
 v=>v.map(t=>t.id).join(', ')||'Queue empty'
]
let memory=[],project=null,reading=0
function close(){ $('modal').close() }
function block(parent,title,body){
 const d=add(parent,'details');add(d,'summary',title);add(d,'pre',typeof body==='string'?body:JSON.stringify(body,null,2));return d
}
function directory(){
 const b=modal('Sprint directory')
 add(b,'p','R1–R7 read the shared GitHub branch. R8–R13 combine browser review with files from the desktop app.','muted')
 const grid=add(b,'div',undefined,'grid')
 titles.forEach((name,i)=>{
  const n=i+1
  const fn=()=>{if(n<=5)showMemory(n);else if(n===6||n===7)location.assign('/r'+n)
   else if(n===8)decisions()
   else if(n===9)revisionGuide()
   else if(n<=12)projectView(n)
   else $('desktop').click()}
  const tile=button(grid,'',fn)
  add(tile,'small','R'+n);add(tile,'span',name)
 })
 button(b,'Sync public records',()=>syncAll(true),'primary')
}
function showMemory(n=0){
 const b=modal(n?'R'+n+' · '+titles[n-1]:'Shared memory')
 const list=add(b,'div')
 function draw(){
  list.replaceChildren()
  for(let i=0;i<7;i++){
   if(n&&i!==n-1)continue
   const box=add(list,'div',undefined,'record')
   add(box,'b','R'+(i+1)+' · '+titles[i])
   const data=memory[i]
   if(data){
    try{add(box,'p',describe[i](data));block(box,'Inspect JSON',data)}catch{add(box,'p','Unable to interpret this record.')}
   }else add(box,'p',memory.length?'Unavailable. Retry sync or check GitHub.':'Reading GitHub…','meta')
   link(box,'Source ↗',gh+'/tree/agents/shared/.agents/r'+(i+1))
   if(i===6&&Array.isArray(data))for(const t of data){
    if(/^[a-z][a-z0-9-]{0,39}$/.test(t.id))button(box,'Review '+t.id,()=>{close();viewing=true;active=t.id;location.hash='task/'+t.id;if(local)sync();else display()})
   }
   if(i>=5)button(box,'Open queue',()=>location.assign('/r'+(i+1)))
  }
 }
 draw()
 if(!memory.length)readMemory().then(draw)
 button(b,'Refresh records',async()=>{await readMemory();draw()})
 button(b,'All sprints',directory)
}
async function readMemory(){
 const id=++reading
 const results=await Promise.allSettled(records.map((name,i)=>fetchRecord(name,false,'r'+(i+1))))
 if(id!==reading)return
 const data=results.map(v=>v.status==='fulfilled'?v.value:null)
 if(Array.isArray(data[5])&&data[5].length<=12){
  data[5]=await Promise.all(data[5].map(async t=>{
   if(!/^[a-z][a-z0-9-]{0,39}$/.test(t.id))return t
   try{return {...t,result:await fetchRecord('records/'+t.id+'.result',true,'r6')}}
   catch{return {...t,result:{state:'unavailable'}}}
  }))
 }
 if(id===reading)memory=data
}
async function syncAll(show=false){
 $('syncAll').disabled=true
 $('summary').textContent='Reading shared records…'
 try{
  await Promise.all([readMemory(),local?Promise.resolve():sync()])
  $('summary').textContent=memory.filter(Boolean).length+' of 7 public sprint records loaded · '+new Date().toLocaleTimeString()+(local?' · Local files unchanged. Reopen to update.':' · Desktop files stay local.')
  if(show)showMemory()
 }finally{$('syncAll').disabled=false}
}
$('syncAll').onclick=()=>syncAll()
function decisions(){
 const b=modal('R8 · Review decisions')
 add(b,'p','Open a task to review its output. This history keeps the latest decision per public task in this browser. Private imports are never saved here.')
 button(b,'Review current task',()=>{close();if(cards.length)openTask(active||cards[0].task.id)})
 button(b,'Open records',()=>{close();$('load').click()})
 let found=0
 try{
  for(const k of Object.keys(localStorage).filter(k=>k.startsWith('machayenge.review.'))){
   const {record:r,name}=JSON.parse(localStorage.getItem(k))
   const verified=decision([r.author,r.reviewer],r.choice,r.note)
   const box=add(b,'div',undefined,'record')
   add(box,'b',verified.id+' · '+verified.choice)
   add(box,'p',verified.note)
   button(box,'Save again',()=>saveJSON(verified,'review-'+verified.id+'.json'))
   button(box,'Remove from history',()=>{localStorage.removeItem(k);display();decisions()})
   found++
  }
 }catch{add(b,'p','Some local history could not be read.')}
 if(!found)add(b,'p','No saved public decisions on this device.','muted')
 button(b,'Revision steps →',revisionGuide)
}
function revisionGuide(){
 const b=modal('R9 · Revision loop')
 add(b,'p','Choose Review decision on a task, select Request revision, and describe the changes. Download the decision and drag the JSON onto Revise.cmd in the Windows app folder.')
 add(b,'p','When both local models finish, open author.json and reviewer.json from the new results folder together. You can request up to three rounds per chain.')
 button(b,'Open revised records',()=>{close();$('load').click()},'primary')
 button(b,'Get the Windows app',()=>$('desktop').click())
}
$('project').onclick=()=>projectView(10)
let projectSection=10
function projectView(n){
 projectSection=n
 const b=modal('R'+n+' · '+titles[n-1])
 add(b,'p','Select a single project folder under projects in the extracted desktop app. Only matching JSON records are read locally. Reopen after changes.','muted')
 button(b,project?'Reopen or switch folder':'Choose project folder',()=>{$('folder').value='';$('folder').click()},'primary')
 button(b,'Desktop setup',()=>$('desktop').click())
 const nav=add(b,'div',undefined,'actions')
 for(const k of [10,11,12])if(k!==n)button(nav,titles[k-1],()=>projectView(k))
 const info={
  10:'Run Start.cmd or Run / resume on your PC to plan tasks. Open a task below to review its records.',
  11:'Accept all tasks in dependency order. Use Assemble in the desktop app to create a version. Only the desktop can activate a rollback.',
  12:'Run Validate on the desktop to check the active build. Use Propose fixes to review changes before applying them.'
 }
 add(b,'p',info[n])
 if(!project)return
 add(b,'h3',project.status.goal)
 if(n===10){
  for(const c of project.cards){
   const box=add(b,'div',undefined,'record')
   add(box,'b',c.task.id+' · '+c.state);add(box,'p',c.task.prompt)
   button(box,'Open task',()=>{showProject(c.task.id);close()})
  }
 }else if(n===11){
  if(!project.versions.length)add(b,'p','No version manifests found.')
  for(const v of project.versions){
   const box=add(b,'div',undefined,'record')
   add(box,'b',v.name+(project.active===v.name?' · Active':' · Saved'))
   for(const e of v.data.entries){
    const row=add(box,'p',e.path+' · '+e.bytes+' bytes ')
    if(project.cards.some(c=>c.task.id===e.task))button(row,'Review '+e.task,()=>{showProject(e.task);close()})
   }
   block(box,'Manifest',v.data)
  }
 }else{
  if(!project.reports.length)add(b,'p','No validation or repair reports found.')
  for(const {name,data} of project.reports){
   const box=add(b,'div',undefined,'record')
   add(box,'b',name)
   for(const i of data.issues||data.after||[])add(box,'p',i.path+' · '+i.message)
   if(data.changes)add(box,'p',data.ready?'Eligible for desktop confirmation':'Blocked')
   block(box,'View report',data)
   if(data.changes)button(box,'Download proposal',()=>saveJSON(data,'proposal.json'))
  }
 }
}
function showProject(id){
 epoch++;loading=false;local=true;history.replaceState(null,'',location.pathname);cards=project.cards;active=id;viewing=!!id
 $('origin').textContent='Desktop project';$('sync').textContent='Local project · Sync paused'
 $('refresh').disabled=false;$('refresh').textContent='GitHub queue'
 $('summary').textContent=project.status.goal
 note();display()
}
$('folder').onchange=async e=>{
 try{
  const files=new Map([...e.target.files].map(f=>[f.webkitRelativePath.split('/').slice(1).join('/'),f]))
  if(!files.has('status.json'))throw Error('Choose a single desktop project folder containing status.json.')
  const read=async path=>{
   const f=files.get(path)
   if(!f)return null
   if(f.size>300000)throw Error('Record too large: '+path)
   return JSON.parse(await f.text())
  }
  const status=await read('status.json')
  if(typeof status.goal!=='string'||!Array.isArray(status.rows)||!status.rows.length||status.rows.length>5)throw Error('Invalid project status.')
  const rows=[]
  for(const row of status.rows){
   const id=row.id
   if(!/^task-[1-5]$/.test(id))throw Error('Invalid task ID')
   const saved=await read(id+'.accepted.json')
   let a=saved?.author||await read(id+'.author.json'),r=saved?.reviewer||await read(id+'.reviewer.json')
   const revision=await read(id+'.revision.json')
   if(!saved&&revision?.pair&&revision.origin===a?.origin)[a,r]=revision.pair
   const task={id,prompt:status.goal+'\nTask: '+row.instruction}
   const c=a&&r?card(task,a,r):{task}
   c.notes=row.detail;c.deps=row.needs.map(num=>'task-'+num)
   c.state=saved?'Accepted':c.findings?.length?'Revision required':a?.round?'Revision '+a.round:row.state
   rows.push(c)
  }
  const versions=[],reports=[],history=await read('active.json')||[]
  for(const key of files.keys()){
   if(versions.length+reports.length>=100)throw Error('Too many reports in this folder.')
   if(/^versions\/version-[a-zA-Z0-9]{6}\/manifest\.json$/.test(key))versions.push({name:key.split('/')[1],data:await read(key)})
   if(/^(desktop-(check|repair)|versions\/version-[a-zA-Z0-9]{6}\/(check|repair)-[a-zA-Z0-9]{6}\/(findings|proposal))\.json$/.test(key))reports.push({name:key,data:await read(key)})
  }
  project={status,cards:rows,versions,reports,active:history.at(-1)}
  showProject('');if(projectSection===10)close();else projectView(projectSection)
 }catch(err){close();note('Project could not be read. '+err.message)}
}
function route(){
 const hash=location.hash
 if(hash==='#sprints')directory()
 else if(hash==='#pipeline')showMemory()
 else if(hash==='#history')decisions()
 else if(hash==='#builds')projectView(11)
 else if(hash==='#draft'){
  let initial=''
  try{initial=sessionStorage.getItem('machayenge.draft')||'';sessionStorage.removeItem('machayenge.draft')}catch{}
  compose(initial)
 }else if(hash.startsWith('#task/')){active=hash.slice(6);viewing=true;if(cards.length)display()}else if(!hash){viewing=false;display()}
}
window.addEventListener('hashchange',route)
$('modal').addEventListener('close',()=>{if(!location.hash.startsWith('#task/'))history.replaceState(null,'',location.pathname)})
route()
