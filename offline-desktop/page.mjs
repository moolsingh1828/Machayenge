import {readFileSync} from 'node:fs'
const read=file=>readFileSync(new URL(file,import.meta.url),'utf8')
const safe=value=>JSON.stringify(value).replaceAll('<','\\u003c')
export function page(pair,prior=null){
  const values={CHECK:read('check.mjs').replace(/^export /gm,''),EXAMPLE:safe(pair),PRIOR:safe(prior)}
  return read('view.template').replace(/\/\*(CHECK|EXAMPLE|PRIOR)\*\//g,(_,key)=>values[key])
}
