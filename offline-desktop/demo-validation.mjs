import {writeFileSync} from 'node:fs'
import {lint} from './validate.mjs'
import {propose} from './repair.mjs'
import {report} from './report.mjs'
const files=[
 {path:'src/main.mjs',task:'task-1',content:'import { count } from "./counts.mjs";\nexport const total = count([1, 2]);'},
 {path:'src/count.mjs',task:'task-2',content:'export const count = items => items.length;'},
 {path:'config.json',task:'task-3',content:'{"limit": 3,}'}
]
const s={version:'Scripted example · Simulated AI replies',files,issues:lint(files),token:'demo'}
const p=await propose(s,'Correct the relative import and JSON syntax.',{async ready(){},async generate(m,sys,data){
 if(data.proposed)return JSON.stringify({verdict:'ready',feedback:'Scripted review. Check the corrected file against its intended behavior manually.'})
 return JSON.stringify({files:[{path:data.path,content:data.original.replace('./counts.mjs','./count.mjs').replace(',}','}')}]})
}})
writeFileSync(new URL('R12-example.html',import.meta.url),report(s,p))
