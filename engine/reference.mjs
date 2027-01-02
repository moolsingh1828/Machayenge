// Known operations have external expectations that model output cannot change.
const checks=[
 [/^(trim|trimspaces|trimtext|trimwhitespace|stripwhitespace)$/,'Remove whitespace at both ends only. Preserve case and internal spaces.',s=>s.trim()],
 [/^(upper|uppercase|uppercasetext|touppercase|convertuppercase|converttouppercase)$/,'Convert all letters to uppercase only.',s=>s.toUpperCase()],
 [/^(lower|lowercase|lowercasetext|tolowercase|convertlowercase|converttolowercase)$/,'Convert all letters to lowercase only.',s=>s.toLowerCase()],
 [/^(characterlength|charcount|charactercount|textlength|length)$/,'Return the string length including whitespace.',s=>String(s.length)],
 [/^(reverse|reversetext|reversestring)$/,'Reverse the characters preserving spaces.',s=>s.split('').reverse().join('')]
]
export function reference(task){
 const name=task.label.toLowerCase().replace(/[^a-z]/g,'')
 const match=checks.find(([pattern])=>pattern.test(name))
 if(!match)return null
 const [,description,fn]=match
 return {description,cases:['  Mix Ed  ','aB2',''].map(input=>({input,expected:fn(input)}))}
}
