const escape=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
export function board(goal,rows,demo){
 const finished=rows.filter(t=>['reviewed','accepted'].includes(t.state)).length
 return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>Machayenge · Project board</title><style>
*{box-sizing:border-box}body{margin:auto;background:#f1f5f9;color:#142c40;font:16px/1.55 system-ui;max-width:1040px;padding:4vw}header,article{padding:24px;border-radius:16px;margin:16px 0;overflow-wrap:anywhere}header{background:#122f45;color:white}h1{font-size:clamp(22px,3vw,32px);letter-spacing:-.02em}article{background:white;border:1px solid #dce3ed}nav{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}strong{background:#fff1d5;color:#794507;border-radius:8px;padding:5px 10px}.done{background:#d8f6ed;color:#086351}small{font-size:14px;color:#54657b}header b{color:#96f0d8}a{font-weight:bold;color:#364bb3}progress{width:100%;height:14px;accent-color:#36bd98}details{margin-top:16px;white-space:pre-wrap}summary{cursor:pointer}h2{font-size:19px}</style>
<header><nav><b>Machayenge · R11</b>${demo?'Scripted demo':'Local project'}</nav><h1>${escape(goal)}</h1><progress value="${finished}" max="${rows.length}"></progress><p>${finished} of ${rows.length} tasks reviewed or accepted</p></header>
<p>Refresh this file to see progress. Reviewed proposals can inform later tasks. Only you can accept work. No generated code runs.</p>
${rows.map(t=>`<article><nav><b>${escape(t.id)}</b><strong class="${['reviewed','accepted'].includes(t.state)?'done':''}">${escape(t.state)}</strong></nav>
<h2>${escape(t.instruction)}</h2><small>Author · ${escape(t.author)} &nbsp; / &nbsp; Reviewer · ${escape(t.reviewer)}<br>Depends on · ${t.needs.map(n=>'task-'+n).join(', ')||'Independent'}</small>
${t.detail?'<details open><summary>Notes</summary>'+escape(t.detail)+'</details>':''}
${t.link?'<p><a href="'+escape(t.link)+'">Review draft →</a></p>':''}</article>`).join('')}
<footer>To resume after a human decision, drag the saved acceptance onto Accept.cmd in the R11 folder. Keep goal.txt unchanged. Once all tasks are accepted, run Assemble.cmd.</footer></html>`
}
