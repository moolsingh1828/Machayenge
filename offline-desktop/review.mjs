import {readFileSync} from 'node:fs'
import {inspect} from './check.mjs'
try {
  const files=process.argv.slice(2)
  if(files.length!==2)throw Error('Usage: node review.mjs author.json reviewer.json')
  const {id,status,findings}=inspect(files.map(file=>JSON.parse(readFileSync(file,'utf8'))))
  console.log(JSON.stringify({id,status,findings},null,2))
  if(findings.length)process.exitCode=2
} catch(e){console.error(e.message);process.exitCode=1}
