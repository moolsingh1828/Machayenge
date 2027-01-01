const valid = (s,n) => typeof s==='string' && s.trim().length>0 && s.length<=n
export function inspect(records){
  if(!Array.isArray(records)||records.length!==2)throw Error('Select one author and one reviewer JSON file.')
  const a=records.find(x=>x?.role==='author'),r=records.find(x=>x?.role==='reviewer')
  for(const row of [a,r]){
    if(!row || !valid(row.task?.id,40)||!/^[a-z][a-z0-9-]*$/.test(row.task.id)
      || !valid(row.task.prompt,1200)||!valid(row.output,8000)||!valid(row.model,100)
      || !valid(row.runId,100))throw Error('Missing or invalid R7 record.')
  }
  if(a.task.id!==r.task.id||a.task.prompt!==r.task.prompt)throw Error('Task IDs or instructions differ.')
  if(r.source!==a.output)throw Error('The reviewer read a different draft. Request a new review.')
  const findings=[]
  const {prompt,id}=a.task
  const rule=prompt.match(/\bcounts?\s+(?:only\s+)?exact lowercase\s+['"`]([a-z]+)['"`]\s+strings\b/i)
  if(rule && rule[1]===rule[1].toLowerCase()){
    const target=rule[1]
    for(const row of [a,r]){
      if(/\.to(?:Locale)?LowerCase\s*\(|\.to(?:Locale)?UpperCase\s*\(|case[- ]insensitive/i.test(row.output))
        findings.push(row.role+' mentions case conversion. Check against the exact lowercase requirement.')
      const tests=/\b(\w+)\(\s*(\[[^\]\n]{0,500}\])\s*\)[` ]*\s*-?\s*Expected Output:\s*`?(\d+)\b/gi
      for(const [,fn,raw,value] of row.output.matchAll(tests)){
        if(!prompt.includes(fn+'(')||!/^\[\s*(?:(?:'[\w -]*'|"[\w -]*")(?:\s*,\s*(?:'[\w -]*'|"[\w -]*"))*)?\s*\]$/.test(raw))continue
        const expected=JSON.parse(raw.replaceAll("'",'"')).filter(s=>s===target).length
        if(expected!==Number(value))findings.push(row.role+' expects '+value+' for '+raw+'. Exact matches of "'+target+'" give '+expected+'.')
      }
    }
  }
  return {id,author:a,reviewer:r,findings,status:findings.length?'needs-revision':'human-review'}
}
export function decision(records,choice,note){
  const report=inspect(records)
  if(!['request-revision','accept-draft','reject-draft'].includes(choice)||!valid(note,1500))
    throw Error('Choose a decision and enter a brief reason.')
  if(choice==='accept-draft' && report.findings.length)throw Error('Resolve warnings with a fresh handoff before accepting.')
  return {version:1,choice,note:note.trim(),...report}
}
