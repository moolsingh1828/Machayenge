import { readFileSync } from 'node:fs';
import { runQueue } from './queue.mjs';

const {GITHUB_REPOSITORY:repo,GITHUB_REF_NAME:branch,GITHUB_RUN_ID:run,GH_TOKEN:token} = process.env;
if (repo!=='moolsingh1828/Machayenge' || !['agents/shared','r6/worker-queue'].includes(branch)
    || !run || !token) throw Error('Invalid worker context');

async function request(key,body) {
  if (!/^[a-z][a-z0-9-]{0,39}\.(claim|result)$/.test(key)) throw Error('Invalid key');
  const url = 'https://api.github.com/repos/'+repo+'/contents/.agents/r6/records/'+key+'.json';
  return fetch(url+(body?'':'?ref='+encodeURIComponent(branch)),{
    method:body?'PUT':'GET',redirect:'error',signal:AbortSignal.timeout(15000),
    headers:{Authorization:'Bearer '+token,'Content-Type':'application/json',Accept:'application/vnd.github+json'},
    body:body && JSON.stringify(body)
  });
}
const store = {
  async read(key) {
    const response = await request(key);
    if (response.status===404) return null;
    if (!response.ok) throw Error('Read failed '+response.status);
    const file = await response.json();
    return JSON.parse(Buffer.from(file.content,'base64').toString('utf8'));
  },
  async create(key,value) {
    // Omitting sha requests file creation only. Never update an existing record.
    const content = Buffer.from(JSON.stringify(value,null,2)+'\n').toString('base64');
    const response = await request(key,{branch,content,message:'R6: record '+key+' by '+value.owner});
    if (response.status===201) return true;
    if ([409,422].includes(response.status)) {
      for (const ms of [200,500,1200]) {
        await new Promise(resolve=>setTimeout(resolve,ms));
        if (await this.read(key)) return false;
      }
    }
    throw Error('Create failed '+key+' '+response.status);
  }
};
const tasks = JSON.parse(readFileSync('.agents/r6/queue.json','utf8'));
for (const result of await runQueue(tasks,store,run)) console.log(JSON.stringify(result));
