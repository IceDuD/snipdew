import { accepted, changeOrder, clean, collect, displayText, dropGroup, editGroup, format, labelForError, listLines, orderedRows, plainPages, preferences, regroup, renderTitle, replaceOrder, resumablePages, setGroup, sortPages, validPages } from './core.js'
import { resolveLanguage, translator } from './locale.js'
import { icon } from './icons.js'
import { createSpot } from './spot.js'
import { createSheets } from './sheets.js'
import { setupOffline } from './offline.js'
import { createLibrary } from './library.js'

const $=s=>document.querySelector(s)
const $$=s=>[...document.querySelectorAll(s)]
const isDesktop=location.hostname==='snipdew.example'
const mac=/Mac|iPad|iPhone/.test(navigator.platform)
const dark=matchMedia('(prefers-color-scheme: dark)')
const standAlone=matchMedia('(display-mode: standalone)')
const slot={prefs:'snipdew.prefs.1',draft:'snipdew.draft.1',library:'snipdew.lists.1',gaps:'snipdew.gaps.1'}
function read(name,session=false) {
  try{return JSON.parse((session?sessionStorage:localStorage).getItem(name))}catch{return null}
}
function store(name,value,session=false) {
  try{
    const storage=session?sessionStorage:localStorage
    if(value===null)storage.removeItem(name)
    else storage.setItem(name,JSON.stringify(value))
    return true
  }catch{return false}
}
const prefs=preferences(read(slot.prefs))
let unsavedPrefs=false
const library=createLibrary()
const spot=createSpot($('#spot'))
const offline=setupOffline(isDesktop,()=>sheets?.status())
let locale,t,serial=0,pages=[],order=[],current=null,stopAll=false,working=false,draftTimer=0
let demoBusy=false,installed=null,dragPage=null
let draftOwned=false,draftWarned=false
let lastCopy=''
let toastTimer,toastUndo=null,copiedTimer,undoDispose,translateToast,toastFrame=0
const id=()=>String(++serial)
const newRow=(text,data={})=>({id:id(),text,confidence:1,checked:false,...data})
const newPage=(file,rows=[])=>({id:id(),file,rows,status:file?'queued':'ready',thumbnail:'',error:null})
const byRow=key=>pages.flatMap(p=>p.rows).find(row=>row.id===key)
const byPage=key=>pages.find(p=>p.id===key)
const snapshot=()=>plainPages(pages,order)
const visible=(p=prefs)=>collect(pages,p,{order})
const membersOf=row=>editGroup(row,visible())
const inlineGroups=new WeakMap()
const title=n=>t(n===1?'titleOne':'title')
const total=n=>t(n===1?'one':'words',{n})
const pretty=(p=prefs,items=visible(p).entries)=>format(items,p,title(items.length))
const flagged=row=>!row.checked && row.confidence<.90
const flaggedItems=()=>visible().entries.filter(e=>flagged(e.row))
const hasIssue=()=>pages.filter(p=>p.status==='error'||p.status==='empty')
const gaps=()=>pages.reduce((sum,p)=>sum+(p.gaps||0),0)
const incomplete=()=>hasIssue().length>0||gaps()>0
const isExample=()=>pages.length>0&&pages.every(p=>p.sample)
const say=text=>{$('#live').textContent=text}
const sheetOpen=()=>$('#sheet').open

function deactivateToast() {
  clearTimeout(toastTimer)
  window.removeEventListener('scroll',placeNotice)
  cancelAnimationFrame(toastFrame)
  toastFrame=0
  undoDispose?.()
  undoDispose=toastUndo=translateToast=null
  $('#toast').hidden=true
}
function undo(){
  if(!toastUndo)return
  const fn=toastUndo
  undoDispose=null
  deactivateToast()
  fn()
  render()
}
function notify(key,{n,revert,release}={}) {
  deactivateToast()
  if(!pages.length&&prefs.minimal&&['badImage','badNetwork','saveFail','draftFail'].includes(key)){
    sheets.notice(t(key,{n}))
    return
  }
  const host=$('#toast')
  const message=document.createElement('span')
  host.replaceChildren(message)
  host.classList.toggle('reversible',!!revert)
  if(revert){
    toastUndo=revert
    undoDispose=release
    const b=document.createElement('button')
    b.onclick=undo
    b.innerHTML=icon('undo')+'<span></span>'
    host.append(b)
  }else{
    host.insertAdjacentHTML('beforeend',icon(['copied','saved'].includes(key)?'check':'warn'))
  }
  // Switching the interface language should preserve the original undo
  // action and its expiry, including while the settings dialog is open.
  translateToast=()=>{
    message.textContent=t(key,{n})
    if(revert){
      const b=host.lastElementChild
      b.lastElementChild.textContent=t('undo')
      b.setAttribute('aria-label',t('undo'))
    }
  }
  translateToast()
  host.style.removeProperty('bottom')
  host.hidden=false
  window.addEventListener('scroll',placeNotice,{passive:true})
  requestAnimationFrame(ensureFocusVisible)
  toastTimer=setTimeout(deactivateToast,revert?8000:3100)
}
function release(page) {
  if(page.thumbnail)URL.revokeObjectURL(page.thumbnail)
  page.thumbnail=''
}
const saved=library.records
function isSaved() {
  return pages.length>0&&library.has(snapshot())
}
// A second tab can be writing to the same library. Always read, modify
// and persist inside a single critical section if Web Locks is available.
async function withLibrary(action){
  try{
    if(navigator.locks?.request)return await navigator.locks.request('snipdew.lists.1',action)
    return await action()
  }catch{notify('saveFail');return false}
}
function save(quiet=false,rows=snapshot(),confirmed=false){
  if(!rows.length)return false
  if(!quiet&&!confirmed&&incomplete())return sheets.partial('save',()=>save(false,rows,true))
  return withLibrary(async()=>{
    const ok=await library.save(rows,{guard:()=>!quiet||(prefs.keep&&read(slot.prefs)?.keep===true)})
    if(!quiet)notify(ok?'saved':'saveFail')
    $('#save').classList.toggle('saved',ok&&isSaved())
    return ok
  })
}
function removeSaved(removed){
  return withLibrary(async()=>{
    if(!await library.remove(removed))return
    notify('deleted',{revert:()=>withLibrary(async()=>{
      await library.save(removed.rows,{time:removed.time})
      $('#save').classList.toggle('saved',isSaved())
    })})
    $('#save').classList.toggle('saved',isSaved())
  })
}
function discardDraft(){
  const prior=read(slot.draft,true)
  const missing=read(slot.gaps,true)
  if(!validPages(prior))return
  if(!store(slot.draft,null,true)){notify('saveFail');return}
  store(slot.gaps,null,true)
  draftOwned=false
  render()
  notify('deleted',{revert:()=>{
    if(!store(slot.draft,prior,true))notify('draftFail')
    else store(slot.gaps,missing,true)
  }})
}
function clearOwnDraft(){
  clearTimeout(draftTimer)
  if(draftOwned){
    store(slot.draft,null,true)
    store(slot.gaps,null,true)
  }
  draftOwned=false
}
function saveDraft() {
  clearTimeout(draftTimer)
  if(!pages.length||isExample())return
  const data=snapshot()
  if(data.length){
    const missing=gaps()+pages.filter(p=>p.file&&p.status!=='ready'&&!p.rows.length).length
    if(store(slot.draft,data,true)&&store(slot.gaps,missing||null,true)){
      draftOwned=true
      draftWarned=false
    }else if(!draftWarned){
      draftWarned=true
      notify('draftFail')
    }
  }else if(!working)clearOwnDraft()
}
// Do not silently replace a draft just because a file picker opened.
// Wait for the user's choice, then for the first readable line.
function leaveExample(){
  if(!isExample())return
  cancel(true)
  deactivateToast()
  pages.forEach(release)
  pages=[];order=[]
}
function offerDraft(proceed){
  if((pages.length&&!isExample())||draftOwned)return false
  const old=read(slot.draft,true)
  if(!validPages(old)){
    leaveExample()
    return false
  }
  sheets.resume(old,append=>{
    leaveExample()
    if(append)restoreDraft()
    proceed(append)
  })
  return true
}
function restoreDraft(){
  const data=read(slot.draft,true)
  if(!validPages(data))return
  draftOwned=true
  loadGroups(data)
  const missing=read(slot.gaps,true)
  if(Number.isSafeInteger(missing)&&missing>0&&pages.length){
    pages[0].gaps=missing
    render()
  }
}
function scheduleDraft() {
  clearTimeout(draftTimer)
  draftTimer=setTimeout(saveDraft,240)
}
function loadGroups(groups,append=false,checked=false){
  // A cancelled example may still be awaiting its worker's abort event.
  // Its pages have already been released, so a text draft can take over.
  if(!validPages(groups)||(working&&!(stopAll&&!pages.length)))return
  if(!checked&&offerDraft(join=>loadGroups(groups,join,true)))return
  const previous=pages,prior=order
  const texts=groups.map(g=>newPage(null,g.map(x=>newRow(x))))
  pages=append?[...pages,...texts]:texts
  if(!append)order=[]
  if(previous.length&&!append)notify('replace',{revert:()=>{pages=previous;order=prior},release:()=>previous.forEach(release)})
  else deactivateToast()
  render()
  if(!append)window.scrollTo(0,0)
}
function reset(){
  const previous=pages,prior=order
  cancel(true)
  pages=[]
  order=[]
  clearOwnDraft()
  render()
  window.scrollTo(0,0)
  notify('cleared',{revert:()=>{pages=previous;order=prior},release:()=>previous.forEach(release)})
}
function theme(){
  const mode=prefs.theme==='auto'?(dark.matches?'dark':'light'):prefs.theme
  const root=document.documentElement
  root.dataset.mode=mode
  // CSS owns both colors once loaded. Drop the pre-stylesheet paint overrides.
  root.style.removeProperty('background-color')
  root.style.removeProperty('color-scheme')
  const tint=$('#theme-color')
  if(tint)tint.content=getComputedStyle(root).getPropertyValue('--bg').trim()
  const control=$('#sheet [data-pref=theme]')
  if(control&&control.value!==prefs.theme)control.value=prefs.theme
}
function restoreTheme(){
  // A frozen Home Screen window can miss media changes and storage events.
  const stored=!unsavedPrefs&&read(slot.prefs)
  if(stored)prefs.theme=preferences(stored).theme
  theme()
}
function homeMode(){
  const root=document.documentElement
  const minimal=prefs.minimal&&root.hasAttribute('data-home')
  root.toggleAttribute('data-minimal',minimal)
  if(root.hasAttribute('data-home'))site.addEventListener('touchmove',anchorHome,{passive:false})
  else site.removeEventListener('touchmove',anchorHome)
  $('.after').hidden=minimal
  const choose=$('#choose'), glyph=minimal?'photoAdd':'add'
  if(choose.dataset.icon!==glyph){
    choose.dataset.icon=glyph
    choose.querySelector('.icon')?.remove()
    choose.insertAdjacentHTML('afterbegin',icon(glyph))
  }
  // Minimal home keeps names for assistive tech without hover callouts.
  for(const el of $$('#site [data-tip]')){
    if(minimal)el.removeAttribute('title')
    else el.title=t(el.dataset.tip)
  }
}
function localize(){
  locale=resolveLanguage(prefs.language,navigator.languages?.length?navigator.languages:[navigator.language])
  t=translator(locale)
  document.documentElement.lang=locale
  translateToast?.()
  document.documentElement.dataset.motion=prefs.motion?'on':'off'
  document.title=t('pageTitle')+(locale.startsWith('zh')?' · Snipdew':'')
  theme()
  spot.setStill(!prefs.motion)
  $('#cn-label').textContent=t('brand')
  document.querySelector('meta[name="apple-mobile-web-app-title"]').content=t('brand')
  $('#cn-label').hidden=!locale.startsWith('zh')
  $('#install').hidden=!isDesktop&&(standAlone.matches||!!navigator.standalone)
  $('#install').dataset.t=isDesktop?'phoneLink':'install'
  const [pre,hi,post]=t('hero').split('*')
  const em=document.createElement('em')
  em.textContent=hi
  const headline=document.createElement('span')
  headline.className='caption'
  headline.append(pre,em,post||'')
  $('#hero').replaceChildren(headline)
  $('#hero').setAttribute('aria-label',headline.textContent)
  for(const el of $$('[data-t]')){
    const text=t(el.dataset.t)
    if(el.matches('#choose,#paste,#install,#privacy,#resume button,#drop div')){
      const label=document.createElement('span')
      label.className='caption'
      label.textContent=text
      el.replaceChildren(label)
      el.setAttribute('aria-label',text)
    }else el.textContent=text
  }
  $('#demo').setAttribute('aria-label',t('demo'))
  for(const el of $$('[data-tip]')) {
    el.title=t(el.dataset.tip)
    el.setAttribute('aria-label',el.title)
  }
  for(const el of $$('[data-icon]')){
    if(!el.hasAttribute('data-t'))el.replaceChildren()
    el.insertAdjacentHTML('afterbegin',icon(el.dataset.icon))
  }
  $('#files').setAttribute('aria-label',t('choose'))
  $('#bar').setAttribute('aria-label',t('wait'))
  const kbd=document.createElement('kbd')
  kbd.textContent=mac?'⌘ V':'Ctrl V'
  $('#paste').append(kbd)
  homeMode()
}
function update(changes) {
  const latest=read(slot.prefs)
  Object.assign(prefs,preferences({...prefs,...latest,...changes}))
  unsavedPrefs=!store(slot.prefs,prefs)
  if(unsavedPrefs)notify('saveFail')
  localize()
  render()
}
function button(action,name,cls='round',label=t(action),size=19) {
  const b=document.createElement('button')
  b.type='button';b.className=cls;b.title=label;b.setAttribute('aria-label',label)
  b.dataset.act=action
  if(name)b.innerHTML=icon(name,size)
  return b
}
function thumbStrip(){
  const strip=$('#strip')
  const scroll=strip.scrollLeft
  const parts=[]
  let index=0
  for(const page of pages) {
    if(!page.file)continue
    index++
    const caption=t('shot',{n:index})+' · '+(page.error?t(page.error):page.status==='empty'?t('empty'):page.status==='queued'?t('queued'):page.status==='running'?t('wait'):total(page.rows.length))
    const b=button('page',page.thumbnail?null:'image','thumb',caption,21)
    b.dataset.page=page.id
    b.dataset.state=page.status
    b.draggable=!working
    if(page.thumbnail){
      const img=new Image()
      img.alt=''
      img.draggable=false
      img.src=page.thumbnail
      b.append(img)
    }
    const n=document.createElement('span')
    if(page.error||page.status==='empty'){n.innerHTML=icon('warn',15);n.className='issue'}
    else n.textContent=index
    b.append(n)
    parts.push(b)
  }
  strip.replaceChildren(...parts)
  strip.scrollLeft=scroll
}
function copyState(ok,n=0) {
  const copy=$('#copy')
  clearTimeout(copiedTimer)
  copy.classList.toggle('copied',ok)
  const label=ok?t('copied',{n}):t('copy')
  // Replacing a pressed button's children on input blur cancels the
  // pending click in WebKit. Leave the current control intact if possible.
  if(copy.textContent!==label){
    copy.innerHTML=icon(ok?'check':'copy')
    copy.append(label)
  }
  if(ok){
    say(label)
    copiedTimer=setTimeout(()=>copyState(false),2250)
  }
}
function metaButton(action,label,glyph,cls=''){
  const b=button(action,glyph,cls,label,15)
  b.append(label)
  return b
}
function summary(result=visible()) {
  const {entries,hidden}=result
  const n=entries.length
  const count=pages.filter(p=>p.file).length
  const pending=pages.filter(p=>p.status==='queued'||p.status==='running').length
  const check=entries.filter(e=>flagged(e.row)).length
  const meta=[]
  const heading=renderTitle(n,prefs,title(n))
  $('#list-title').textContent=working&&pending?t('busy',{i:count-pending+1,n:count}):heading||total(n)
  if(count){
    const span=document.createElement('span')
    span.textContent=t(count===1?'oneShot':'shots',{n:count})
    meta.push(span)
  }
  if(heading&&!heading.includes(String(n))&&n!==1)meta.push(Object.assign(document.createElement('span'),{textContent:total(n)}))
  if(hidden.length)meta.push(metaButton('format',t('merged',{n:hidden.length})))
  if(check)meta.push(metaButton('inspect',t('check',{n:check}),'warn','inspect'))
  if(isExample()&&!working)meta.push(metaButton('exitDemo',t('exitDemo'),'close'))
  $('#meta').replaceChildren(...meta)
  $('#copy').disabled=working||!n
  $('#save').disabled=working||!n
  $('#job').hidden=!working
  $('#format').disabled=working||!n
  const notice=$('#editor-notice')
  notice.hidden=true
  notice.replaceChildren()
  const issues=hasIssue()
  if(issues.length&&!working) {
    const page=issues[0]
    const message=issues.length>1||n?t('missing',{n:issues.length}):t(page.error||'empty')
    const b=button('page','warn','',message)
    b.append(message)
    b.insertAdjacentHTML('beforeend',icon('right',18))
    b.dataset.page=page.id
    notice.append(b)
    if(!isDesktop&&(n||issues.length>1)&&issues.some(p=>p.error==='badNetwork')){
      notice.append(Object.assign(document.createElement('p'),{textContent:t('badNetwork')}))
    }else if(!page.error&&!n)notice.append(Object.assign(document.createElement('p'),{textContent:t('noWords')}))
    if(resumablePages(pages).length){
      notice.append(metaButton('resumeScan',t('resumeScan'),'retry','restart'))
    }
    notice.hidden=false
  }else if(gaps()&&!working){
    const b=button('dismissGap','close','',t('close'))
    b.prepend(t('missingDraft',{n:gaps()}))
    notice.append(b)
    notice.hidden=false
  }
}
function newWord(entry) {
  const block=document.createElement('div')
  block.className='word'
  block.dataset.row=entry.row.id
  const num=document.createElement('span')
  num.className='ord'
  num.setAttribute('aria-hidden','true')
  const input=document.createElement('input')
  input.type='text';input.autocomplete='off'
  input.setAttribute('autocapitalize','off');input.setAttribute('autocorrect','off')
  input.setAttribute('enterkeyhint','next');input.spellcheck=false
  const edit=button('entry','more','round',t('edit'),19)
  block.append(num,input,edit)
  return block
}
function renderRows(result) {
  const rows=$('#rows')
  const active=document.activeElement
  // Finishing a scan can redraw the list in the middle of a keystroke.
  // Keep the focused field mounted while empty or temporarily duplicated.
  const pin=inlineGroups.get(active)?.members[0]
  if(pin&&!result.entries.some(entry=>entry.row===pin)){
    result=collect(pages,prefs,{order,pin})
  }
  const known=new Map([...rows.children].map(el=>[el.dataset.row,el]))
  let anchor=rows.firstElementChild
  for(const [i,entry] of result.entries.entries()) {
    const {row}=entry
    const block=known.get(row.id)??newWord(entry)
    known.delete(row.id)
    const [num,input,b]=block.children
    num.classList.toggle('num-off',!prefs.numbers)
    num.textContent=prefs.numbers?(i+1)+'.':''
    input.setAttribute('aria-label',t('entry',{n:i+1}))
    input.placeholder=t('wordPlaceholder')
    if(input!==active&&input.value!==entry.text)input.value=entry.text
    if(b.classList.contains('inspect')!==flagged(row)){
      b.classList.toggle('inspect',flagged(row))
      b.innerHTML=icon(flagged(row)?'warn':'more',19)
    }
    b.title=flagged(row)?t('low'):t('edit')
    b.setAttribute('aria-label',b.title+' · '+(i+1))
    if(anchor!==block)rows.insertBefore(block,anchor)
    anchor=block.nextElementSibling
  }
  for(const stale of known.values())stale.remove()
}
function render(){
  const editing=pages.length>0
  const changed=document.documentElement.hasAttribute('data-home')===editing
  document.documentElement.toggleAttribute('data-home',!editing)
  document.body.classList.toggle('editing',editing)
  $('#home').hidden=editing
  $('#editor').hidden=!editing
  $('#resume').hidden=editing||!validPages(read(slot.draft,true))
  spot.move(editing?$('#work-spot'):$('#home-spot'),editing)
  spot.setReading(working)
  if(changed){
    homeMode()
    $('#home').scrollTop=0
    window.scrollTo(0,0)
  }
  if(!editing){
    $('#rows').replaceChildren()
    $('#strip').replaceChildren()
    return
  }
  const result=visible()
  thumbStrip()
  summary(result)
  renderRows(result)
  $('#save').classList.toggle('saved',!working&&isSaved())
  copyState(false)
  scheduleDraft()
}
function progress(job,value) {
  if(!working||current!==job)return
  const images=pages.filter(p=>p.file)
  const done=images.filter(p=>!['queued','running'].includes(p.status)).length
  const n=Math.min(100,Math.round((done+value)/Math.max(images.length,1)*100))
  $('#bar span').style.width=n+'%'
  $('#bar').setAttribute('aria-valuenow',n)
}

function setResult(page,data) {
  page.status=data.rows.length?'ready':'empty'
  page.error=null
  page.width=data.width
  page.height=data.height
  page.rows=data.rows.map(r=>newRow(r.text,r))
  if(data.thumbnail) {
    release(page)
    page.thumbnail=URL.createObjectURL(data.thumbnail)
  }
}
let engine=null,engineRetries=0
async function openReader(){
  // WebKit can retain a rejected module in a document's module map.
  // Use a fresh URL only after failure. The service worker still resolves
  // the retry against the same revision and verifies its contents.
  const suffix=engineRetries?'?retry='+engineRetries:''
  try{return await import('../ocr/index.js'+suffix)}
  catch{
    engineRetries++
    throw new DOMException('Reader could not load','NetworkError')
  }
}
async function readImage(page,opts) {
  const job={page,controller:new AbortController()}
  current=job
  progress(job,.02)
  let floor=0
  await offline.join(job.controller.signal,fraction=>{
    floor=Math.max(.03,fraction*.72)
    progress(job,floor)
    $('#list-title').textContent=t('preparing')+'…'
  })
  if(job.controller.signal.aborted)throw new DOMException('','AbortError')
  if(floor)summary()
  engine??=await openReader()
  return engine.recognize(page.file,{
    thumbnail:!page.thumbnail,
    signal:job.controller.signal,
    onProgress:value=>progress(job,floor+(1-floor)*value),
    ...opts
  })
}
async function queue() {
  if(working)return
  const firstBatch=!pages.some(page=>page.status==='ready'&&page.file)
  working=true
  stopAll=false
  let page
  while(!stopAll&&(page=pages.find(p=>p.status==='queued'))){
    page.status='running'
    page.error=null
    render()
    const node=$('#strip [data-state=running]')
    if(node){
      const strip=$('#strip')
      if(node.offsetLeft+node.offsetWidth>strip.offsetLeft+strip.clientWidth)
        strip.scrollLeft=node.offsetLeft-strip.offsetLeft-strip.clientWidth+node.offsetWidth+12
    }
    try{
      const result=await readImage(page)
      if(pages.includes(page)&&!stopAll)setResult(page,result)
    }catch(e){
      if(pages.includes(page)){
        page.error=labelForError(e)
        page.status='error'
        // A missing reader or broken model affects the whole queue. Stop
        // here instead of downloading it once per remaining screenshot.
        if(!stopAll&&(e?.name==='NetworkError'||e?.name==='DataError')){
          for(const rest of pages)if(rest.status==='queued'){
            rest.error=page.error
            rest.status='error'
          }
        }
      }
    }finally{current=null}
  }
  working=false
  render()
  if(firstBatch&&!stopAll)$('#strip').scrollLeft=0
  const n=visible().entries.length
  if(n&&!stopAll){spot.play('done');say(total(n))}
  if(pages.some(p=>p.status==='queued'))queue()
}
function cancel(silent=false) {
  if(!working)return
  stopAll=true
  for(const page of pages) {
    if(page.status==='queued'||page.status==='running'){
      page.error='stopped'
      page.status='error'
    }
  }
  current?.controller.abort()
  if(!silent)render()
}
function importImages(files,{sample=false,checked=false,typed=[]}={}) {
  const all=[...files],valid=all.filter(accepted)
  if(!valid.length){notify('badImage');return}
  const area=$('#sheet [data-text-entry]')
  if(area)typed=listLines(area.value,prefs)
  if(!sample&&!checked&&offerDraft(()=>importImages(all,{checked:true,typed})))return
  deactivateToast()
  if(all.length!==valid.length)notify('skipped',{n:all.length-valid.length})
  if(sheetOpen())sheets.close()
  const atTop=!pages.length
  if(typed.length)pages.push(newPage(null,typed.map(w=>newRow(w))))
  for(const file of valid)pages.push({...newPage(file),sample})
  if(!working)queue()
  else render()
  if(atTop)window.scrollTo(0,0)
}
function addTexts(text,checked=false) {
  const list=Array.isArray(text)?text:listLines(text,prefs)
  if(!list.length)return
  if(!checked&&offerDraft(()=>addTexts(list,true)))return
  deactivateToast()
  pages.push(newPage(null,list.map(w=>newRow(w))))
  render()
}
function movePage(page,delta) {
  if(working)return
  const index=pages.indexOf(page)
  if(changeOrder(pages,index,index+delta)){order=regroup(pages,order);render()}
}
function reorder(mode) {
  if(working)return
  const previous=pages,prior=order
  pages=sortPages(pages,mode)
  order=regroup(pages,order)
  render()
  notify('sorted',{revert:()=>{pages=previous;order=prior}})
}
function removePage(page) {
  if(working)return
  const i=pages.indexOf(page)
  if(i<0)return
  pages.splice(i,1)
  if(!pages.length)clearOwnDraft()
  render()
  notify('removed',{revert:()=>pages.splice(i,0,page),release:()=>release(page)})
}
async function reread(page,region,row) {
  if(!page?.file||working||!pages.includes(page))return
  const prior=order
  const previous={status:page.status,error:page.error,rows:page.rows}
  const linked=row?membersOf(row).slice(1).map(other=>({other,text:other.text,checked:other.checked})):[]
  working=true
  stopAll=false
  page.status='running'
  page.error=null
  render()
  let failure=null
  try{
    const res=await readImage(page,{region,mode:row?'line':region?'column':'auto'})
    if(!pages.includes(page)||stopAll)throw new DOMException('','AbortError')
    if(!res.rows.length)failure='empty'
    else if(row){
      const changed={...row,...res.rows[0],checked:false}
      page.rows=page.rows.map(r=>r===row?changed:r)
      setGroup(linked.map(item=>item.other),changed.text,false)
      page.status='ready'
    }else {
      setResult(page,res)
      order=replaceOrder(order,previous.rows,page.rows)
    }
  }catch(e){failure=labelForError(e)}
  if(failure)Object.assign(page,previous)
  current=null
  working=false
  render()
  if(pages.includes(page)){
    if(failure)notify(failure)
    else{
      notify('rereadSuccess',{revert:()=>{
        Object.assign(page,previous);order=prior
        for(const {other,text,checked} of linked)Object.assign(other,{text,checked})
      }})
      spot.play('done')
    }
  }
  if(pages.some(p=>p.status==='queued'))queue()
}
function removeRow(row,members=membersOf(row),before){
  if(!sourceFor(row))return
  if(before)for(const {member,text,checked} of before)Object.assign(member,{text,checked})
  const restore=dropGroup(pages,members)
  render()
  notify('removed',{revert:()=>restore(pages)})
}
function adjustRow(row,delta) {
  const result=visible(),rows=result.entries,index=rows.findIndex(e=>e.row===row)
  const a=rows[index],b=rows[index+delta]
  if(!a||!b||!delta)return
  const group=editGroup(row,result).map(r=>r.id),ids=new Set(group)
  order=orderedRows(pages,order).map(e=>e.row.id).filter(key=>!ids.has(key))
  const target=order.indexOf(b.row.id)
  order.splice(target+(delta>0?1:0),0,...group)
  render()
}
function sourceFor(row){
  return pages.find(p=>p.rows.includes(row))
}
function insertLines(row,words,replace) {
  const page=pages.find(p=>p.rows.includes(row))
  if(!page)return
  const i=page.rows.indexOf(row)
  const original=page.rows.slice(),prior=order
  const before=membersOf(row).map(member=>({member,text:member.text,checked:member.checked}))
  const next=words.map(s=>newRow(s))
  if(replace&&next.length){
    const field=$('#rows [data-row="'+row.id+'"] input')
    const group=inlineGroups.get(field)?.members||membersOf(row)
    inlineGroups.delete(field)
    setGroup(group,next[0].text)
    if(field)field.value=displayText(next[0].text,prefs)
    next[0]={...row,text:next[0].text,checked:true}
  }
  page.rows.splice(i+(replace?0:1),replace?1:0,...next)
  if(order.includes(row.id))order=replaceOrder(order,[row],replace?next:[row,...next])
  render()
  focusRow(next.at(-1)?.id)
  notify('inserted',{n:next.length,revert:()=>{
    page.rows=original;order=prior
    for(const {member,text,checked} of before)Object.assign(member,{text,checked})
  }})
}
function focusRow(key){
  const input=$('#rows [data-row="'+key+'"] input')
  if(input){
    input.focus()
    input.setSelectionRange(input.value.length,input.value.length)
    ensureFocusVisible()
  }
}
// At high zoom the dock scrolls with the page. Keep Undo clear of it
// without changing the user's scroll position or moving a pressed control.
function placeNotice(){
  if(!toastFrame)toastFrame=requestAnimationFrame(()=>{
    toastFrame=0
    noticeTop()
  })
}
function noticeTop(){
  const toast=$('#toast')
  if(toast.hidden)return Infinity
  if(toast.matches(':active'))return toast.getBoundingClientRect().top
  const anchor=$('#editor').hidden?$('#privacy'):$('.dock-inner')
  const bounds=anchor.getBoundingClientRect()
  const edge=bounds.height&&bounds.top>0?Math.min(innerHeight,bounds.top):innerHeight
  const highest=Math.max(4,innerHeight-toast.offsetHeight-4)
  const offset=Math.min(highest,Math.max(12,Math.ceil(innerHeight-edge+10)))
  toast.style.bottom=offset+'px'
  return innerHeight-offset-toast.offsetHeight
}
// On phones the software keyboard can cover the layout viewport while
// only the visual viewport changes. Keep focus above it and the dock.
function ensureFocusVisible(){
  const input=document.activeElement
  if(!input||input.closest('#toast'))return
  const v=window.visualViewport
  const top=v?.offsetTop||0
  const bottom=top+(v?.height||innerHeight)
  if(sheetOpen()){
    const gap=Math.max(0,Math.round(innerHeight-bottom))
    $('#sheet').style.setProperty('--keyboard',gap+'px')
    if(input.matches('#sheet input:not([type=checkbox]),#sheet textarea')){
      const area=$('#sheet .sheet-content')
      const scroller=area&&getComputedStyle(area).overflowY==='visible'?$('#sheet .sheet-body'):area
      const rect=scroller?.getBoundingClientRect()
      const line=input.getBoundingClientRect()
      if(rect&&line.height>=rect.height&&line.top>rect.top+6)
        scroller.scrollTop+=line.top-rect.top-6
      else if(rect&&line.bottom>rect.bottom-5&&line.height<rect.height)
        scroller.scrollTop+=line.bottom-rect.bottom+8
      else if(rect&&line.top<rect.top)scroller.scrollTop-=rect.top-line.top+6
    }
    return
  }
  const limit=noticeTop()
  if(!input.matches('#rows input, #editor button:focus-visible')||input.closest('.dock'))return
  const rect=input.getBoundingClientRect()
  const room=limit-top>rect.height+8?limit:Infinity
  const edge=Math.min(bottom,$('.dock-inner').getBoundingClientRect().top,room)
  const margin=Math.max(0,Math.min(15,(edge-top-rect.height)/2))
  if(rect.bottom>edge-margin)window.scrollBy(0,Math.ceil(rect.bottom-edge+margin))
  else if(rect.top<top+margin)window.scrollBy(0,Math.floor(rect.top-top-margin))
}
function editRow(row,text,checked=true,members=membersOf(row)){
  const cleaned=clean(text)
  if(!cleaned)return removeRow(row,members)
  if(cleaned===displayText(row.text,prefs)){
    row.checked=checked
  }else setGroup(members,cleaned,checked)
  render()
}
function syncInline(input,final=false){
  const row=byRow(input.closest('[data-row]')?.dataset.row)
  if(!row)return
  let captured=inlineGroups.get(input)
  if(final)inlineGroups.delete(input)
  if(!final){
    if(!captured){
      deactivateToast()
      const members=membersOf(row)
      captured={members,before:members.map(member=>({member,text:member.text,checked:member.checked}))}
      inlineGroups.set(input,captured)
    }
    setGroup(captured.members,input.value)
    const b=input.nextElementSibling
    if(b.classList.contains('inspect')) {
      b.classList.remove('inspect')
      b.title=t('edit');b.setAttribute('aria-label',t('edit'));b.innerHTML=icon('more',19)
    }
    $('#save').classList.remove('saved')
    summary()
    copyState(false)
    scheduleDraft()
  }else if(clean(input.value)){
    if(!captured)return
    input.value=displayText(row.text,prefs)
    setGroup(captured.members,clean(row.text))
    const result=visible()
    const shown=$('#rows').children
    if(shown.length!==result.entries.length||result.entries.some((e,i)=>e.row.id!==shown[i].dataset.row)){
      renderRows(result)
      scheduleDraft()
    }
  }else removeRow(row,captured?.members,captured?.before)
}
async function writeText(text){
  try{
    if(!navigator.clipboard?.writeText)throw new Error('No clipboard')
    await navigator.clipboard.writeText(text)
  }catch{
    const area=document.createElement('textarea')
    area.className='sr-only';area.value=text;area.readOnly=true
    document.body.append(area)
    let ok=false
    try{area.focus();area.select();area.setSelectionRange(0,text.length);ok=document.execCommand('copy')}catch{}
    area.remove()
    if(!ok){sheets.manual(text);return false}
  }
  return true
}
async function copySaved(entries){
  const text=pretty(prefs,entries)
  if(!text||!await writeText(text))return
  notify('copied',{n:entries.length})
  spot.play('copy')
}
async function copyList(partial=false) {
  const text=pretty(),n=visible().entries.length
  if(!text||working)return
  if(partial!==true&&incomplete())return sheets.partial('copy',()=>copyList(true))
  const copiedRows=snapshot(),keep=prefs.keep
  if(!await writeText(text))return
  lastCopy=text
  if(keep&&prefs.keep)await save(true,copiedRows)
  if(text!==pretty()||working)return
  copyState(true,n)
  spot.play('copy')
}
function download(confirmed=false){
  const text=pretty()
  if(!text)return
  if(!confirmed&&incomplete())return sheets.partial('download',()=>download(true))
  const date=new Date()
  const localDate=[date.getFullYear(),String(date.getMonth()+1).padStart(2,'0'),String(date.getDate()).padStart(2,'0')].join('-')
  const a=document.createElement('a')
  const url=URL.createObjectURL(new Blob([text],{type:'text/plain;charset=utf-8'}))
  a.href=url
  a.download='Snipdew-'+localDate+'-'+visible().entries.length+'.txt'
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(()=>URL.revokeObjectURL(url),30000)
}
async function paste(){
  if(navigator.clipboard?.read){
    try{
      const items=await navigator.clipboard.read()
      const images=[]
      let plain=''
      for(const item of items){
        const type=item.types.find(x=>/^image\/(png|jpeg|webp|bmp|avif|gif)$/i.test(x))
        if(type)images.push(new File([await item.getType(type)],'paste-'+(images.length+1)+'.'+type.split('/')[1],{type}))
        else if(item.types.includes('text/plain'))plain+=(await (await item.getType('text/plain')).text())+'\n'
      }
      if(images.length)return importImages(images)
      if(clean(plain))return sheets.addText(plain)
    }catch{}
  }
  sheets.addText('',true)
}
async function demo(){
  if(demoBusy||working)return
  demoBusy=true
  $('#demo').disabled=true
  $('#demo [data-t]').textContent=t('demoBusy')
  try{
    const images=await Promise.all(['dawn','dusk'].map(async name=>{
      const res=await fetch(new URL('./art/'+name+'.png',import.meta.url))
      if(!res.ok)throw new Error()
      return new File([await res.blob()],name+'.png',{type:'image/png'})
    }))
    if(!pages.length)importImages(images,{sample:true})
  }catch{notify('badNetwork')}
  finally{
    demoBusy=false
    $('#demo').disabled=false
    $('#demo [data-t]').textContent=t('demo')
  }
}

const sheets=createSheets({
  t:(...args)=>t(...args),prefs,update,icon,pretty,saved,removeSaved,loadGroups,sourceFor,membersOf,copySaved,
  data:()=>({pages,working,locale,items:visible().entries,flagged:flaggedItems(),offline:offline.state,canInstall:!!installed,isDesktop,sample:isExample(),standalone:standAlone.matches||!!navigator.standalone}),
  install:async()=>{if(installed){const request=installed;installed=null;await request.prompt()}},
  save,download,reset,cancel,removePage,movePage,reorder,reread,editRow,adjustRow,removeRow,addTexts,copyList,render,retryCache:offline.retry,isCurrent:library.current,
  choose:()=>$('#files').click(),total,flagged,title
})

const actions={
  install:()=>sheets.install(),settings:()=>sheets.settings(),privacy:()=>sheets.privacy(),
  choose:()=>$('#files').click(),paste,demo,
  library:()=>sheets.library(),restore:restoreDraft,discard:discardDraft,
  copy:()=>copyList(),format:()=>sheets.format(),more:()=>sheets.more(),
  save:()=>save(),inspect:()=>sheets.entry(flaggedItems()[0]?.row,true),stop:()=>cancel(),
  addWord:()=>sheets.addText(),
  exitDemo:()=>{if(isExample()&&!working)reset()},
  dismissGap:()=>{for(const page of pages)delete page.gaps;render()},
  resumeScan:()=>{
    if(working)return
    const pending=resumablePages(pages)
    for(const page of pending){page.status='queued';page.error=null}
    if(pending.length)queue()
  },
  page:b=>sheets.page(byPage(b.dataset.page)),
  entry:b=>sheets.entry(byRow(b.closest('[data-row]').dataset.row))
}
$('#site').addEventListener('click',e=>{
  const target=e.target.closest('[data-act]')
  if(target&&!target.disabled)actions[target.dataset.act]?.(target)
})
// Standalone iOS can hand a drag on non-scrollable content to the root
// rubber band. Only intercept one-finger movement on the home surface.
// Sheets are siblings. Zooming and panning a magnified view stay native.
const site=$('#site'),home=$('#home')
function zoomState(){
  site.classList.toggle('zoomed',(window.visualViewport?.scale||1)>1.01)
}
zoomState()
window.visualViewport?.addEventListener('resize',zoomState,{passive:true})
function anchorHome(e){
  if(!e.cancelable||e.touches.length!==1||home.hidden||sheetOpen()||
     (window.visualViewport?.scale||1)>1.01)return
  if(home.contains(e.target)&&home.scrollHeight>home.clientHeight+1)return
  e.preventDefault()
}
$('#files').addEventListener('change',e=>{
  if(e.target.files?.length)importImages(e.target.files)
  e.target.value=''
})
$('#rows').addEventListener('input',e=>{
  if(e.target.matches('input'))syncInline(e.target)
})
$('#rows').addEventListener('focusout',e=>{
  if(e.target.matches('input'))syncInline(e.target,true)
})
$('#rows').addEventListener('keydown',e=>{
  if(!e.target.matches('input')||e.isComposing||e.ctrlKey||e.metaKey)return
  const row=byRow(e.target.closest('[data-row]').dataset.row)
  const moves={ArrowDown:1,ArrowUp:-1}
  if(e.altKey&&moves[e.key]){
    e.preventDefault()
    adjustRow(row,moves[e.key])
    focusRow(row.id)
    return
  }
  if(e.key==='Escape'){e.target.blur();return}
  if(e.key!=='Enter')return
  e.preventDefault()
  const list=visible().entries,i=list.findIndex(e=>e.row===row)
  if(e.shiftKey&&i>=0)sheets.addText('',false,row,words=>insertLines(row,words,false))
  else if(i>=0&&i+1<list.length)focusRow(list[i+1].row.id)
  else e.target.blur()
})
document.addEventListener('keydown',event=>{
  if(sheetOpen()||event.isComposing)return
  const mod=event.metaKey||event.ctrlKey
  if(!mod||event.altKey||event.shiftKey)return
  if(event.key==='Enter'&&pages.length){
    event.preventDefault()
    copyList()
  }else if(event.key.toLowerCase()==='o'){
    event.preventDefault()
    $('#files').click()
  }else if(event.key.toLowerCase()==='z'&&toastUndo&&!event.target.matches('textarea,input')){
    event.preventDefault()
    undo()
  }
})
document.addEventListener('paste',e=>{
  const files=[...(e.clipboardData?.files||[])]
  if(files.length&&(!sheetOpen()||$('#sheet [data-text-entry]'))){
    e.preventDefault();importImages(files);return
  }
  if(sheetOpen())return
  const plain=e.clipboardData?.getData('text/plain')
  if(!plain)return
  if(e.target.matches('input,textarea')){
    if(!e.target.closest('#rows')||!/[\r\n]/.test(plain.trim()))return
    const words=listLines(plain,prefs)
    if(words.length){
      e.preventDefault()
      const row=byRow(e.target.closest('[data-row]').dataset.row)
      const selected=e.target.selectionStart===0&&e.target.selectionEnd===e.target.value.length
      insertLines(row,words,selected)
    }
  }else{
    e.preventDefault()
    sheets.addText(plain)
  }
})
const dragFiles=e=>Array.from(e.dataTransfer?.types||[]).includes('Files')
let dragDepth=0
function hideDrop(){dragDepth=0;$('#drop').hidden=true}
window.addEventListener('dragenter',e=>{
  if(sheetOpen()||!dragFiles(e))return
  e.preventDefault()
  dragDepth++
  $('#drop').hidden=false
})
window.addEventListener('dragleave',()=>{if(--dragDepth<=0)hideDrop()})
window.addEventListener('dragover',e=>{
  if(!dragFiles(e))return
  e.preventDefault()
  e.dataTransfer.dropEffect=sheetOpen()?'none':'copy'
})
window.addEventListener('drop',e=>{
  hideDrop()
  if(dragFiles(e)){
    e.preventDefault()
    if(!sheetOpen())importImages(e.dataTransfer.files)
  }
})
window.addEventListener('blur',hideDrop)
$('#strip').addEventListener('dragstart',e=>{
  const page=byPage(e.target.closest('[data-page]')?.dataset.page)
  if(!page||working)return e.preventDefault()
  dragPage=page
  e.dataTransfer.effectAllowed='move'
  e.dataTransfer.setData('text/plain',page.id)
})
$('#strip').addEventListener('dragover',e=>{
  const target=e.target.closest('[data-page]')
  if(!dragPage||!target)return
  e.preventDefault()
  e.dataTransfer.dropEffect='move'
  target.classList.add('over')
})
$('#strip').addEventListener('dragleave',e=>e.target.closest('[data-page]')?.classList.remove('over'))
$('#strip').addEventListener('dragend',()=>{
  dragPage=null
  $$('.thumb.over').forEach(el=>el.classList.remove('over'))
})
$('#strip').addEventListener('drop',e=>{
  if(!dragPage||working)return
  e.preventDefault()
  const page=byPage(e.target.closest('[data-page]')?.dataset.page)
  const from=pages.indexOf(dragPage),to=pages.indexOf(page)
  dragPage=null
  if(changeOrder(pages,from,to)){
    const prior=order
    order=regroup(pages,order)
    render()
    notify('sorted',{revert:()=>{changeOrder(pages,to,from);order=prior}})
  }
})
window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();installed=e})
window.addEventListener('appinstalled',()=>{installed=null;$('#install').hidden=true})
window.addEventListener('pagehide',()=>{saveDraft();if(!working)engine?.dispose()})
document.addEventListener('visibilitychange',()=>{if(document.hidden)saveDraft();else restoreTheme()})
window.addEventListener('pageshow',restoreTheme)
$('#sheet').addEventListener('close',theme)
document.addEventListener('focusin',()=>requestAnimationFrame(ensureFocusVisible))
window.visualViewport?.addEventListener('resize',ensureFocusVisible,{passive:true})
window.addEventListener('resize',ensureFocusVisible,{passive:true})
window.addEventListener('storage',e=>{
  if(library.invalidate(e.key)){
    $('#save').classList.toggle('saved',isSaved())
    sheets.refreshLibrary()
  }
  if(e.key===slot.prefs||e.key===null){
    const stored=preferences(read(slot.prefs))
    prefs.theme=stored.theme
    theme()
    for(const key of ['keep','minimal']){
      prefs[key]=stored[key]
      const control=$('#sheet [data-pref='+key+']')
      if(control)control.checked=prefs[key]
    }
    homeMode()
  }
})
dark.addEventListener?.('change',theme)
standAlone.addEventListener?.('change',localize)
if(isDesktop){
  window.snipdewCloseGuard=()=>{
    const typing=$('#sheet[open] [data-text-entry]')
    const editing=$('#sheet[open] #word-input')
    if(typing?.value.trim()||(editing&&editing.value!==editing.defaultValue))return t('closeDraft')
    if(!pages.length||isExample())return ''
    if(working)return t('closeScan')
    const text=pretty()
    return text&&text!==lastCopy&&!isSaved()?t('closeDraft'):''
  }
}
localize()
render()
offline.start()
if(read(slot.library))withLibrary(library.migrate)
