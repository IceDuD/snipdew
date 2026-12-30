/** Platform-independent list operations. Image data lives in memory only. */
export const defaultPrefs = Object.freeze({
  theme:'auto', language:'auto', minimal:false, motion:true, merge:true, dots:true,
  numbers:true, heading:true, custom:'', keep:false
})

export function preferences(raw) {
  const value={...defaultPrefs}
  for(const [k,v] of Object.entries(value)) {
    if(typeof raw?.[k]===typeof v) value[k]=raw[k]
  }
  if(!['auto','light','dark'].includes(value.theme)) value.theme='auto'
  value.custom=clean(value.custom).slice(0,100)
  return value
}
export function clean(text) {
  return String(text??'').normalize('NFC')
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u200b\ufeff]/g,'')
    .replace(/\s+/g,' ').trim()
}
export function listLines(text,pref) {
  const raw=String(text).trim().replace(/\r\n?/g,'\n')
  const lines=raw.split(/[\n\u2028\u2029]+/).map(clean).filter(Boolean)
  const custom=pref?.custom&&pref.heading&&lines.length>1&&/^[^\n]+\n\s*\n/.test(raw)
    &&lines[0]===renderTitle(lines.length-1,pref,'')
  if (custom||/^(?:今日\s*\d+\s*[词詞]|Today[’']s\s+(?:word|\d+\s+(?:words?|entries))|今日の\s*\d+\s*語|오늘의\s*단어\s*\d+\s*개|(?:\d+\s+palabras|Palabra) de hoy|(?:\d+\s+palavras|Palavra) de hoje)[:：]?$/iu.test(lines[0])) lines.shift()
  return lines.map(s=>s.replace(/^(?:\d{1,5}(?:[.．](?!\d)|[、)\]])\s*|[-*•]\s+)/u,'')
    .replace(/(?:\s*&(?:#x0*20|#0*32|nbsp);)+$/iu,'').trim()).filter(Boolean)
}
export function displayText(text,pref) {
  const plain=clean(text)
  return pref.dots?plain.replace(/\b(sth|sb)(?=\s|$|[,;!?])/gi,'$1.'):plain
}
export function keyOf(text) {
  return text.toLocaleLowerCase('en').replace(/[’‘ʼ]/g,"'").replace(/[‐‑]/g,'-')
}
// Ordering the output must never move a row away from its original pixels.
// A custom order is optional. Later imports naturally follow existing IDs.
export function orderedRows(pages,order=[]) {
  const entries=pages.flatMap(page=>page.rows.map(row=>({page,row})))
  if(!order.length)return entries
  const position=new Map(order.map((id,index)=>[id,index]))
  return entries.sort((a,b)=>(position.get(a.row.id)??Infinity)-(position.get(b.row.id)??Infinity))
}
export function regroup(pages,order) {
  if(!order.length)return []
  const groups=new Map(pages.map(p=>[p,[]]))
  for(const {page,row} of orderedRows(pages,order))groups.get(page).push(row.id)
  return [...groups.values()].flat()
}
export function replaceOrder(order,oldRows,newRows) {
  if(!order.length)return []
  const old=new Set(oldRows.map(r=>r.id)),insert=newRows.map(r=>r.id)
  const result=[]
  let written=false
  for(const id of order){
    if(old.has(id)){
      if(!written)result.push(...insert)
      written=true
    }else result.push(id)
  }
  return result
}
export function collect(pages,pref,{includeBlanks=false,order=[],pin=null}={}) {
  const entries=[],hidden=[],seen=new Map()
  for(const {page,row} of orderedRows(pages,order)) {
    const text=displayText(row.text,pref)
    if(!text&&!includeBlanks&&row!==pin)continue
    const key=keyOf(text)
    const entry={page,row,text}
    if(pref.merge&&key&&seen.has(key)&&row!==pin) {
      hidden.push({...entry,first:seen.get(key)})
      continue
    }
    entries.push(entry)
    if(key)seen.set(key,entry)
  }
  return {entries,hidden}
}
// Take this snapshot before the first keystroke. A temporary collision
// while typing must not enlist an unrelated word in a correction.
export function editGroup(row,collection) {
  return [row,...collection.hidden.filter(e=>e.first.row===row).map(e=>e.row)]
}
export function setGroup(members,text,checked=true){
  for(const member of members){
    member.text=text
    member.checked=checked
  }
}
export function dropGroup(pages,members){
  const targets=new Set(members),undo=[]
  for(const page of pages){
    for(let i=page.rows.length-1;i>=0;i--){
      const entry=page.rows[i]
      if(!targets.has(entry))continue
      page.rows.splice(i,1)
      undo.push({page,entry,i})
    }
  }
  return current=>{
    for(const {page,entry,i} of undo.reverse()){
      if(current.includes(page)&&!page.rows.includes(entry))page.rows.splice(i,0,entry)
    }
  }
}
export function renderTitle(count,pref,fallback) {
  if(!pref.heading)return ''
  return (pref.custom||fallback).replaceAll('{n}',String(count)).trim()
}
export function format(entries,pref,fallback) {
  const items=entries.map(entry=>entry.text).filter(Boolean)
  if(!items.length)return ''
  const top=renderTitle(items.length,pref,fallback)
  const rows=items.map((t,i)=>pref.numbers?(i+1)+'. '+t:t)
  return (top?top+'\n\n':'')+rows.join('\n')
}
export function plainPages(pages,order=[]) {
  // Retain hidden entries so disabling duplicate folding is reversible.
  if(order.length)pages=[{rows:orderedRows(pages,order).map(e=>e.row)}]
  return pages.map(page=>page.rows.map(row=>clean(row.text)).filter(Boolean)).filter(rows=>rows.length)
}
export function validPages(data) {
  return Array.isArray(data)&&data.length>0&&data.every(page=>
    Array.isArray(page)&&page.length>0&&page.every(text=>typeof text==='string'&&!!clean(text)))
}
export function labelForError(error) {
  if(error?.name==='EncodingError')return 'badImage'
  if(error?.name==='NotSupportedError')return 'unsupported'
  if(error?.name==='NetworkError'||error?.name==='TypeError')return 'badNetwork'
  if(error?.name==='TimeoutError')return 'timeout'
  if(error?.name==='AbortError')return 'stopped'
  return 'failed'
}
// Keep completed pages (including corrections) and unreadable inputs out of
// a retry. Only work that still has the original image can be resumed.
export function resumablePages(pages) {
  return pages.filter(p=>p.file&&p.status==='error'&&!p.rows.length&&
    ['stopped','badNetwork','timeout','failed'].includes(p.error))
}
export function sortPages(pages,order) {
  if(order==='reverse')return [...pages].reverse()
  const byName=new Intl.Collator('en',{numeric:true,sensitivity:'base'})
  return [...pages].sort((a,b)=>{
    if(!a.file||!b.file)return Number(!a.file)-Number(!b.file)
    if(order==='date')return (a.file.lastModified||0)-(b.file.lastModified||0)
    return byName.compare(a.file.name,b.file.name)
  })
}
export function accepted(file) {
  if(!file||!file.size)return false
  if (/^image\/(?:jpeg|pjpeg|png|webp|bmp|avif|gif|heic|heif|tiff|x-png|jpg)$/i.test(file.type)) return true
  return (!file.type||file.type==='application/octet-stream') && /\.(?:jpe?g|png|webp|bmp|avif|gif|hei[cf]|tiff?)$/i.test(file.name||'')
}
export function changeOrder(list,from,to) {
  if(from<0||to<0||from>=list.length||to>=list.length||from===to)return false
  list.splice(to,0,...list.splice(from,1))
  return true
}
