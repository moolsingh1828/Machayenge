import {readFileSync,writeFileSync} from 'node:fs'
import {page} from './page.mjs'
import {decision} from './check.mjs'
const pair=['author','reviewer'].map(role=>JSON.parse(readFileSync(new URL('example/count-blocked-001.'+role+'.json',import.meta.url))))
writeFileSync(new URL('Machayenge-R9.html',import.meta.url),page(pair))
writeFileSync(new URL('example/revision.json',import.meta.url),JSON.stringify(decision(pair,'request-revision','Preserve exact lowercase matching. Correct the review so uppercase BLOCKED counts as zero. Include empty and mixed input examples.'),null,2))
