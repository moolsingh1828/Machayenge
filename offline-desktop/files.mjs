export const format={type:'object',additionalProperties:false,required:['files'],properties:{
 files:{type:'array',minItems:1,maxItems:4,items:{type:'object',required:['path','content'],additionalProperties:false,
 properties:{path:{type:'string',maxLength:100},content:{type:'string',minLength:1,maxLength:5000}}}}
}}
export const instructions=' Return only JSON with files, each containing path and complete content. Use unique relative paths like src/count.mjs. Use only js, mjs, jsx, ts, tsx, css, html, json, txt, md or py files. Do not duplicate upstream files. No installation scripts, credentials or executable commands.'
export function validatePath(path){
 if(typeof path!=='string'||path.length>100||!/[.](js|mjs|jsx|ts|tsx|css|html|json|txt|md|py)$/i.test(path))throw Error('Unsupported file name or extension')
 const parts=path.split('/')
 if(parts.length>6||parts.some(p=>!(/^[a-zA-Z0-9_][a-zA-Z0-9_.-]{0,59}$/).test(p)||p.endsWith('.')||
   /^(?:con|prn|aux|nul|com[0-9]|lpt[0-9]|node_modules|desktop|autorun|credentials|secrets|package|package-lock)(?:\.|$)/i.test(p)))
   throw Error('Unsafe or reserved path')
}
export function unpack(output){
 const obj=JSON.parse(output)
 if(!Array.isArray(obj?.files)||Object.keys(obj).length!==1||!obj.files.length||obj.files.length>4)throw Error('Expected one to four files')
 for(const entry of obj.files){
  validatePath(entry?.path)
  if(Object.keys(entry).length!==2||typeof entry.content!=='string'||!entry.content.trim()||entry.content.length>5000||
     entry.content.includes('\0')||!entry.content.isWellFormed())throw Error('Invalid content')
 }
 unique(obj.files)
 return obj.files
}
export function unique(files){
 const seen=new Map()
 for(const {path,task} of files){
  validatePath(path)
  const parts=path.split('/')
  for(let n=1;n<=parts.length;n++){
   const name=parts.slice(0,n).join('/'),key=name.toLowerCase(),file=n===parts.length
   const prior=seen.get(key)
   if(prior&&(prior.file||file||prior.name!==name))
     throw Error('Path conflict: '+prior.name+' ('+(prior.task||'same task')+') and '+name+' ('+(task||'same task')+')')
   seen.set(key,{file,name,task})
  }
 }
}
