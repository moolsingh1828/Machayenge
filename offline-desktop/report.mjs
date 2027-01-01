export const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
export function report({version,files,issues},proposal=null){
 const errors=issues.filter(i=>i.severity==='error')
 const list=items=>items.map(x=>`<article><b>${esc(x.path)} · ${esc(x.task)}</b><small>${esc(x.severity)} / ${esc(x.code)}</small><p>${esc(x.message)}</p></article>`).join('')||'<p>No findings from the supported checks.</p>'
 return `<!doctype html><html lang="en"><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none';style-src 'unsafe-inline';base-uri 'none'"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Machayenge · Offline validation</title><style>
body{background:#f2f5f9;color:#182b40;font:16px/1.6 system-ui;margin:auto;max-width:1000px;padding:4vw;overflow-wrap:anywhere}header,article,section{padding:20px 24px;margin:14px 0;border-radius:16px;background:white;border:1px solid #d6e0eb}header{background:#142f42;color:white}header b{color:#9bead4}h1,h2,p{margin:8px 0}small{display:block;color:#576a80}pre{background:#f3f6fb;padding:15px;white-space:pre-wrap;overflow-wrap:anywhere}summary{cursor:pointer}h1{font-size:clamp(23px,4vw,36px)}</style>
<header><b>Machayenge · R12 · ${esc(version)}</b><h1>${errors.length} error${errors.length===1?'':'s'} · ${issues.length-errors.length} notice${issues.length-errors.length===1?'':'s'}</h1>${files.length} intact files · Static analysis only</header>
<p>Checks cover file integrity, JSON, JavaScript syntax and exact relative static import paths. No generated code was run.</p>
${errors.some(x=>x.code==='integrity')?'<p>Integrity check failed. Syntax checks skipped. Preserve your edits and restore the original files or build a new version.</p>':''}
${list(issues)}
${proposal?`<h2>Repair proposal</h2><p>${proposal.ready?'Eligible for human approval':'Blocked · Do not apply'}</p>
${proposal.changes.map(c=>`<section><b>${esc(c.path)}</b><details open><summary>Original</summary><pre>${esc(files.find(f=>f.path===c.path).content)}</pre></details><b>Proposed</b><pre>${esc(c.content)}</pre><b>Reviewer · ${esc(c.verdict)}</b><p>${esc(c.feedback)}</p></section>`).join('')}
<h2>After proposed changes</h2>${list(proposal.after)}`:
 errors.length&&!errors.some(x=>x.code==='integrity')?'<p>Run Repair.cmd to request a proposal from your two local models.</p>':''}
</html>`
}
