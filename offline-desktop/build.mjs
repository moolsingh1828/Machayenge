import {readFileSync,writeFileSync} from 'node:fs'
const read=file=>readFileSync(new URL(file,import.meta.url),'utf8')
const data=['author','reviewer'].map(role=>JSON.parse(read('example/count-blocked-001.'+role+'.json')))
const html=read('view.template').replace('/*CHECK*/',()=>read('check.mjs').replace(/^export /gm,'')).replace('/*EXAMPLE*/',()=>JSON.stringify(data).replaceAll('<','\\u003c'))
writeFileSync(new URL('Machayenge-R8.html',import.meta.url),html)
