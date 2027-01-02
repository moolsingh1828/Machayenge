import {readdirSync,readFileSync} from 'node:fs'
import {join} from 'node:path'
import assert from 'node:assert/strict'
import {records} from './app.mjs'
const dirs=readdirSync('runs').filter(n=>n.startsWith('run-'))
assert.equal(dirs.length,1)
const read=name=>JSON.parse(readFileSync(join('runs',dirs[0],name+'.json')))
const {fields}=read('data'),metric=read('metric')
assert.equal(fields.length,3)
const key=type=>fields.find(f=>f.type===type).key
const category=fields.find(f=>f.type==='choice')
const option=name=>category.choices.find(x=>x.toLowerCase()===name)
const api=records({fields,metric})
const row=(amount,kind)=>({[key('number')]:amount,[key('date')]:'2026-01-02',[category.key]:option(kind)})
const rows=api.save(api.save([],-1,row('80.50','food')),-1,row('200','travel'))
assert.equal(api.view(rows).total,280.5)
assert.equal(api.view(rows,'travel').total,200)
assert.equal(api.view(api.save(rows,0,row('90','food'))).total,290)
assert.equal(api.view(api.remove(rows,1)).total,80.5)
console.log('Expense acceptance checks passed')
