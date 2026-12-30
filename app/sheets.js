import { names } from './locale.js'
import { collect,listLines } from './core.js'
import { selector,showExcerpt } from './region.js'

const esc=value=>String(value??'').replace(/[&"'<>]/g,c=>({'&':'&amp;','"':'&quot;',"'":'&#39;','<':'&lt;','>':'&gt;'}[c]))
const repo='https://github.com/IceDuD/snipdew'
const version='1.1.0'
export function createSheets(api) {
  const {t,prefs,icon,data}=api
  const dialog=document.getElementById('sheet')
  const body=dialog.querySelector('.sheet-body')
  const $=selector=>body.querySelector(selector)
  let actions={},cleanup=null,stage=0,returnPage=null
  const item=(id,glyph,text=t(id),extra='')=>'<button type="button" class="sitem '+extra+'" data-do="'+id+'">'+icon(glyph,20)+'<span>'+esc(text)+'</span>'+icon('right',16)+'</button>'
  const btn=(id,label=t(id),type='primary',glyph=null,attrs='')=>'<button type="button" class="btn '+type+'" data-do="'+id+'" '+attrs+'>'+(glyph?icon(glyph,20):'')+esc(label)+'</button>'
  const round=(id,glyph,label=t(id),extra='')=>'<button type="button" class="round'+(extra?' '+extra:'')+'" data-do="'+id+'" title="'+esc(label)+'" aria-label="'+esc(label)+'">'+icon(glyph,20)+'</button>'
  const link=(href,label,glyph='open')=>'<a class="sitem" href="'+href+'" target="_blank" rel="noopener noreferrer">'+icon(glyph,20)+'<span>'+esc(label)+'</span>'+icon('open',17)+'</a>'
  const toggle=(id,desc='')=>'<label class="option"><span>'+esc(t(id))+(desc?'<small>'+esc(t(desc))+'</small>':'')+'</span><input class="switch" type="checkbox" role="switch" data-pref="'+id+'" '+(prefs[id]?'checked':'')+'></label>'
  const select=(id,options)=>'<label class="option"><span>'+esc(t(id))+'</span><select data-pref="'+id+'">'+Object.entries(options).map(([v,label])=>'<option value="'+v+'" '+(v===prefs[id]?'selected':'')+'>'+esc(label)+'</option>').join('')+'</select></label>'
  const note=(id,kind='note')=>'<p class="'+kind+'">'+esc(t(id))+'</p>'
  function release(){
    cleanup?.();cleanup=null
    stage++
  }
  function close() {
    release()
    if(dialog.open)dialog.close()
    // Reordering an image rebuilds the strip. Restore keyboard focus to the
    // same page even if its original button was removed during the dialog.
    if(returnPage){
      const thumb=document.querySelector('#strip [data-page="'+returnPage+'"]')
      if(thumb&&document.activeElement!==thumb)thumb.focus()
      returnPage=null
    }
    dialog.style.removeProperty('--keyboard')
    body.replaceChildren()
    actions={}
  }
  function show(title,content,buttons,callbacks={},options={}){
    const wasOpen=dialog.open
    if(!wasOpen&&document.activeElement?.matches('#strip button:focus-visible')){
      returnPage=document.activeElement.dataset.page
    }
    release()
    actions={close,cancel:close,...callbacks}
    dialog.classList.toggle('wide',!!options.wide)
    body.innerHTML='<div class="sheet-head">'+(callbacks.back?round('back','back'):'')+
      '<h2 id="sheet-name" tabindex="-1">'+esc(title)+'</h2>'+round('close','close')+'</div>'+
      '<div class="sheet-content">'+content+'</div><div class="sheet-actions">'+(buttons||'')+'</div>'
    if(!wasOpen)dialog.showModal()
    for(const pre of body.querySelectorAll('pre'))pre.tabIndex=0
    $('#sheet-name').focus({preventScroll:true})
    body.scrollTop=0
    $('.sheet-content').scrollTop=0
    $('.sheet-content').oninput=null
  }
  dialog.addEventListener('cancel',e=>{e.preventDefault();close()})
  let outside=false
  dialog.addEventListener('pointerdown',e=>{outside=e.target===dialog})
  dialog.addEventListener('click',e=>{
    if(outside&&e.target===dialog){close();return}
    const el=e.target.closest('[data-do]')
    if(el&&!el.disabled&&Object.hasOwn(actions,el.dataset.do))actions[el.dataset.do](el)
  })
  function statusMarkup(){return '<div class="status" data-offline></div>'}
  function status(){
    const el=$('[data-offline]')
    if(!el)return
    const {offline}=data()
    el.innerHTML='<span>'+icon(offline==='offline'?'check':'info',18)+esc(t(offline))+'</span>'+
      (['online','cacheFail'].includes(offline)?'<button data-do="cache">'+esc(t('retry'))+'</button>':'')
  }
  function privacy(){
    show(t('cache'),note('privateNote','')+statusMarkup()+(!data().isDesktop?note('cacheHint'):'')+'<hr>'+item('help','info')+item('about','book'),'',{cache:api.retryCache,help:()=>help(privacy),about:()=>about(privacy)})
    status()
  }
  function notice(text){
    if(!dialog.open){
      show(t('notice'),'<p role="alert">'+esc(text)+'</p>',btn('close'))
      return
    }
    // Keep the user's unsubmitted input or settings when reporting errors.
    const message=$('[data-notice]')||document.createElement('p')
    message.dataset.notice=''
    message.className='hint error'
    message.setAttribute('role','alert')
    message.textContent=text
    $('.sheet-content').prepend(message)
    message.scrollIntoView({block:'nearest'})
  }
  function settings(){
    show(t('settings'),
      select('language',{auto:t('auto'),...names})+
      select('theme',{auto:t('auto'),light:t('light'),dark:t('dark')})+
      toggle('minimal','minimalHint')+toggle('motion')+toggle('keep','saveNote')+'<hr>'+
      item('help','info')+(!data().isDesktop&&!data().standalone?item('install','mobile'):'')+
      item('about','book')+statusMarkup()+
      '<p class="version">Snipdew · '+version+'</p>',
      '',{help:()=>help(settings),install:()=>install(settings),about:()=>about(settings),cache:api.retryCache})
    status()
    $('.sheet-content').onchange=e=>{
      const key=e.target.dataset.pref
      if(!key)return
      api.update({[key]:e.target.type==='checkbox'?e.target.checked:e.target.value})
      if(key==='language'){settings();$('[data-pref=language]').focus()}
    }
  }
  function help(back){
    show(t('help'),'<ol class="steps">'+[1,2,3].map(n=>'<li>'+esc(t('help'+n))+'</li>').join('')+'</ol><hr>'+note('privateNote','')+note('saveNote'),
      '',{back})
  }
  function install(back) {
    const {canInstall,isDesktop}=data()
    const phone=matchMedia('(pointer: coarse)').matches
    show(t('phone'),(phone&&!isDesktop?'':'<img src="./app/art/phone.png" class="qr" alt="'+esc(t('scanQR'))+'">'+note('scanQR','center'))+
      '<h3>iPhone · iPad</h3>'+note('ios','')+'<h3>Android</h3>'+note('android','')+
      (!isDesktop?statusMarkup()+note('cacheHint')+'<hr>'+link(repo+'/releases',t('getWindows'),'download'):''),
      canInstall?btn('install'):'',{back,cache:api.retryCache,install:()=>{close();api.install()}})
    status()
  }
  async function license(name,file,back) {
    show(name,'<pre class="code">…</pre>','',{back})
    const now=stage
    try{
      const res=await fetch(file)
      if(!res.ok)throw new Error()
      const text=await res.text()
      if(now===stage)$('pre').textContent=text
    }catch{if(now===stage)$('pre').textContent=t('badNetwork')}
  }
  function about(back) {
    const again=()=>about(back)
    show('Snipdew · '+version,note('author','')+note('privateNote')+'<hr>'+link(repo,'GitHub')+
      item('ocr','book','Tesseract · Notices')+item('apache','book','Apache License 2.0')+
      item('font','book','Plus Jakarta Sans · OFL 1.1'),
      '',{back,ocr:()=>license('Tesseract','./ocr/vendor/NOTICE.txt',again),
        apache:()=>license('Apache License 2.0','./ocr/vendor/Apache-2.0.txt',again),
        font:()=>license('SIL Open Font License 1.1','./app/fonts/OFL.txt',again)})
  }
  function format(){
    const draft={...prefs}
    const changes={}
    show(t('format'),
      '<pre class="preview"></pre>'+toggle('heading')+
      '<div id="custom-wrap"><input class="field" type="text" maxlength="100" data-pref="custom" aria-label="'+esc(t('custom'))+'" placeholder="'+esc(t('title'))+'" value="'+esc(prefs.custom)+'">'+note('customHint')+'</div>'+
      toggle('numbers')+toggle('merge','mergeHint')+toggle('dots'),
      btn('cancel',t('cancel'),'secondary')+btn('apply'),
      {apply:()=>{api.update(changes);close()}})
    function preview(){
      $('.preview').textContent=api.pretty(draft)
      $('#custom-wrap').hidden=!draft.heading
    }
    $('.sheet-content').oninput=e=>{
      const key=e.target.dataset.pref
      if(!key)return
      draft[key]=e.target.type==='checkbox'?e.target.checked:e.target.value
      changes[key]=draft[key]
      preview()
    }
    preview()
  }
  function manual(text) {
    show(t('copy'),note('copyManually','')+'<textarea class="field" rows="9" readonly aria-label="'+esc(t('preview'))+'"></textarea>',
      btn('selectAll')+btn('apply',t('apply'),'secondary'),{selectAll,apply:close})
    $('textarea').value=text
    function selectAll(){$('textarea').focus();$('textarea').select();$('textarea').setSelectionRange(0,text.length)}
    selectAll()
  }
  function partial(kind,proceed) {
    show(t(kind),note(kind==='copy'?'partial':'partialSave',''),btn('cancel',t('cancel'),'secondary')+btn(kind,t(kind),'primary',kind==='save'?'book':kind),{
      [kind]:()=>{close();proceed()}
    })
  }
  function resume(groups,proceed){
    const words=collect([{rows:groups.flat().map(text=>({text}))}],prefs).entries
    const label=t('restore')+' · '+api.total(words.length)
    show(label,'<pre class="preview">'+esc(words.slice(0,4).map(e=>e.text).join('\n')+(words.length>4?'\n…':''))+'</pre>'+
      note('resumeNote','')+item('join','add')+item('fresh','text'),btn('cancel',t('cancel'),'secondary'),{
        join:()=>{close();proceed(true)},fresh:()=>{close();proceed(false)}
    })
  }
  function addText(text='',fallback=false,origin=null,insert=null){
    const initial=listLines(text,prefs).join('\n')
    show(t('addText'),
      note(fallback?'pasteHelp':'textHelp','')+'<textarea class="field" rows="7" data-text-entry aria-label="'+esc(t('addText'))+'" placeholder="serendipity&#10;take a break" autocorrect="off" autocapitalize="off" spellcheck="false"></textarea>',
      btn('choose',t('choose'),'secondary','image')+btn('apply',t('apply'),'primary','check'),{
        choose:api.choose,apply:()=>{
          const words=listLines($('textarea').value,prefs)
          if(words.length){close();if(insert)insert(words);else api.addTexts(words)}
        }
      })
    const input=$('textarea')
    input.value=initial
    function check(){$('[data-do=apply]').disabled=!listLines(input.value,prefs).length}
    input.oninput=check
    check()
    if(!initial)input.focus({preventScroll:true})
  }
  function more() {
    const {pages,items,working}=data()
    const enough=pages.filter(p=>p.file).length>1
    show(t('more'),item('choose','image')+item('addText','text')+
      (enough&&!working?item('sort','sort'):'')+
      (items.length&&!working?'<hr>'+item('preview','eye')+item('save','book')+item('download','download'):'')+
      '<hr>'+item('clear','trash',t('clear'),'red'),
      '',{choose:api.choose,addText:()=>addText(),sort,preview,save:()=>{close();api.save()},download:()=>{close();api.download()},clear:()=>{
        show(t('clear'),note('clearInfo',''),btn('cancel',t('cancel'),'secondary')+btn('clearAction',t('clearAction'),'danger'),{back:more,clearAction:()=>{close();api.reset()}})
      }})
  }
  function preview(){
    show(t('preview'),'<pre class="preview" id="long-preview"></pre>',btn('download',t('download'),'secondary','download')+btn('copy',t('copy'),'primary','copy'),{
      back:more,download:()=>{close();api.download()},copy:()=>{close();api.copyList()}
    })
    $('.preview').textContent=api.pretty()
  }
  function sort(){
    show(t('sort'),item('reverse','sort')+item('byName','row')+item('date','history',t('byDate')),'',{
      back:more,...Object.fromEntries(['reverse','byName','date'].map(mode=>[mode,()=>{close();api.reorder(mode)}]))
    })
  }
  function library(){
    const list=api.saved()
    const {locale}=data()
    const clock=new Intl.DateTimeFormat(locale,{month:'short',day:'numeric',year:'numeric',hour:'2-digit',minute:'2-digit'})
    const parts=[],events={}
    for(const [i,d] of list.entries()){
      const entries=collect([{rows:d.rows.flat().map(text=>({text}))}],prefs).entries
      const values=entries.map(e=>e.text)
      const label=clock.format(d.time)+' · '+api.total(values.length)
      parts.push('<div class="saved-list"><button class="sitem" data-do="open'+i+'"><span><b>'+esc(label)+'</b><small>'+esc(values.slice(0,6).join(' · '))+'</small></span></button>'+
        round('copy'+i,'copy',t('copy')+' · '+label,'quick')+
        round('delete'+i,'trash',t('delete')+' · '+label)+'</div>')
      events['copy'+i]=()=>{
        if(!api.isCurrent(d)){library();return}
        close()
        api.copySaved(entries)
      }
      events['delete'+i]=()=>{close();api.removeSaved(d)}
      events['open'+i]=()=>{
        if(!api.isCurrent(d)){library();return}
        const {pages,working}=data()
        if(working)return
        if(!pages.length||data().sample){close();api.loadGroups(d.rows);return}
        show(label,'<pre class="preview" data-record="'+d.id+'">'+esc(values.join('\n'))+'</pre>',btn('replace',t('replace'),'secondary')+btn('append'),{
          back:library,replace:()=>{close();api.loadGroups(d.rows)},append:()=>{close();api.loadGroups(d.rows,true)}
        })
      }
    }
    show(t('library'),(list.length?parts.join(''):'<h3>'+esc(t('libraryEmpty'))+'</h3>'+note('libraryHint',''))+note('saveNote'),'',events)
    $('.sheet-content').dataset.library=''
  }
  function refreshLibrary(){
    if(!dialog.open)return
    const record=$('[data-record]')
    if(record&&!api.saved().some(item=>item.id===record.dataset.record))return library()
    const content=$('[data-library]')
    if(content){
      const y=content.scrollTop
      library()
      $('.sheet-content').scrollTop=y
    }
  }

  function page(source,cropping=false){
    const {pages,working}=data()
    if(!source?.file||!pages.includes(source))return
    const i=pages.indexOf(source),n=pages.filter(p=>p.file).indexOf(source)+1
    let box
    const caption=t('shot',{n})+' · '+api.total(source.rows.length)
    const prompt=source.error||source.status==='empty'?note(source.error||'noWords','hint error'):''
    const controls='<div class="small-buttons">'+
      btn('previous',t('previous'),'mild compact','left',i===0?'disabled':'')+
      btn('next',t('next'),'mild compact','right',i===pages.length-1?'disabled':'')+
      round('reread','retry')+round('remove','trash')+'</div>'
    const words=source.rows.map((r,i)=>'<button data-do="word" data-index="'+i+'" class="'+(api.flagged(r)?'marked':'')+'">'+esc(r.text)+'</button>').join('')
    const choice=cropping?btn('back',t('cancel'),'secondary')+btn('cropRead',t('cropRead'),'primary','scan','disabled'):
      working?btn('close'):btn('crop',t('crop'),'secondary','crop')+btn('apply')
    show(caption,'<div class="photo'+(cropping?' cropping':'')+'"><div class="picture"><img alt="'+esc(caption)+'"></div></div>'+
      (cropping?note('cropHelp','')+note('rereadNote'):
        prompt+(!working?controls:'')+(words?'<div class="result-list">'+words+'</div>':'')),
      choice,{
        back:cropping?()=>page(source):null,apply:close,
        previous:()=>{api.movePage(source,-1);page(source)},
        next:()=>{api.movePage(source,1);page(source)},
        remove:()=>{close();api.removePage(source)},
        word:el=>entry(source.rows[Number(el.dataset.index)],false,()=>page(source)),
        reread:()=>{
          if(!source.rows.length){close();api.reread(source);return}
          show(t('reread'),note('rereadNote',''),btn('back',t('cancel'),'secondary')+btn('confirm'),{
            back:()=>page(source),confirm:()=>{close();api.reread(source)}
          })
        },
        crop:()=>page(source,true),
        cropRead:()=>{
          const image=$('.picture img')
          if(!box||!image.naturalWidth)return
          const selection=box(image.naturalWidth,image.naturalHeight)
          close()
          api.reread(source,selection)
        }
      },{wide:true})
    const url=URL.createObjectURL(source.file)
    const img=$('.picture img'),token=stage
    cleanup=()=>{img.onload=null;img.onerror=null;URL.revokeObjectURL(url)}
    img.onload=()=>{
      if(token!==stage||!cropping)return
      box=selector($('.picture'),t('cropEdge'))
      $('[data-do=cropRead]').disabled=false
    }
    img.onerror=()=>{
      if(token!==stage)return
      $('.photo').textContent=t('badImage')
      if($('[data-do=crop]'))$('[data-do=crop]').disabled=true
    }
    img.src=url
  }
  function entry(row,review=false,back) {
    if(!row)return
    const {items}=data()
    const index=items.findIndex(entry=>entry.row===row)
    let destination=index
    const source=api.sourceFor(row)
    const members=api.membersOf(row)
    const excerpt=!!(source?.file&&row.box)
    const marked=api.flagged(row)
    const caption=index>=0?t('entry',{n:index+1}):t('edit')
    const title=review?t('review')+' · '+caption:caption
    const actions='<div class="small-buttons">'+
      btn('up',t('up'),'mild compact','up',index<=0?'disabled':'')+
      btn('down',t('down'),'mild compact','down',index<0||index===items.length-1?'disabled':'')+
      (excerpt?round('reread','retry'):'')+round('remove','trash')+'</div>'
    const header=excerpt?'<button class="source" data-do="source" aria-label="'+esc(t('review'))+'" aria-expanded="false"><canvas></canvas><span class="picture" hidden><i></i></span></button>':''
    function expand(button){
      const picture=button.querySelector('.picture')
      picture.hidden=!picture.hidden
      button.querySelector('canvas').hidden=!picture.hidden
      button.setAttribute('aria-expanded',String(!picture.hidden))
    }
    function apply(){
      const text=$('#word-input').value
      close()
      if(destination!==index&&text.trim())api.adjustRow(row,destination-index)
      api.editRow(row,text,true,members)
      if(review&&data().flagged.length)entry(data().flagged[0].row,true)
    }
    function adjust(delta) {
      destination=Math.max(0,Math.min(items.length-1,destination+delta))
      const current=t('entry',{n:destination+1})
      $('#sheet-name').textContent=review?t('review')+' · '+current:current
      $('[data-do=up]').disabled=destination<=0
      $('[data-do=down]').disabled=destination>=items.length-1
    }
    const caution=row.box?.height<=10?'smallText':'low'
    show(title,header+(marked?note(caution,''):'')+(members.length>1?'<p class="note">'+esc(t('linked',{n:members.length}))+'</p>':'')+
      '<input class="field" type="text" id="word-input" aria-label="'+esc(t('edit'))+'" value="'+esc(row.text)+'" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false">'+
      actions,btn('cancel',t('cancel'),'secondary')+btn('confirm',t('confirm'),'primary','check'),{
        back,source:expand,up:()=>adjust(-1),down:()=>adjust(1),
        remove:()=>{close();api.removeRow(row)},confirm:apply,
        reread:()=>{close();api.reread(source,row.box,row)}
      })
    $('#word-input').onkeydown=e=>{
      if(!e.isComposing&&e.key==='Enter'){e.preventDefault();e.stopPropagation();apply()}
    }
    if(excerpt){
      const img=new Image(),url=URL.createObjectURL(source.file),token=stage
      cleanup=()=>{img.onload=img.onerror=null;URL.revokeObjectURL(url)}
      img.alt=''
      $('.source .picture').prepend(img)
      img.onload=()=>{
        if(token!==stage)return
        showExcerpt(img,$('canvas'),row.box)
        const {x,y,width,height}=row.box
        const sx=100/img.naturalWidth,sy=100/img.naturalHeight
        const marker=$('.source i')
        Object.assign(marker.style,{left:x*sx+'%',top:y*sy+'%',width:width*sx+'%',height:height*sy+'%'})
      }
      img.onerror=()=>{if(token===stage)$('.source').hidden=true}
      img.src=url
    }
  }
  return {library,refreshLibrary,settings,help,install,privacy,notice,format,manual,more,addText,entry,page,status,close,partial,resume}
}
