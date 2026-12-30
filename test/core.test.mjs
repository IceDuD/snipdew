import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { accepted, changeOrder, clean, collect, defaultPrefs, displayText, format, listLines, orderedRows, plainPages, preferences, regroup, renderTitle, replaceOrder, sortPages, validPages } from '../app/core.js'
import { names, resolveLanguage, rows, translator } from '../app/locale.js'
import { dragBox, sourceBox } from '../app/region.js'
import { setGroup, dropGroup, editGroup, resumablePages } from '../app/core.js'

const makePages=(...groups)=>{
  let id=0
  return groups.map(words=>({rows:words.map(text=>({id:++id,text}))}))
}
const cn=translator('zh-Hans')
const p=defaultPrefs
test('older preferences keep the regular home until minimal mode is selected',()=>{
  const old={language:'zh-Hant',theme:'dark',motion:false,dots:false,custom:'ABC {n}'}
  assert.deepEqual(preferences(old),{...p,...old,minimal:false})
  assert.deepEqual(preferences({...old,minimal:true}),{...p,...old,minimal:true})
  for(const invalid of [null,1,'true','false',{}])assert.equal(preferences({minimal:invalid}).minimal,false)
})
test('resuming a batch preserves corrected rows and skips unsupported images',()=>{
  const job={file:{},status:'error',rows:[]}
  const inputs=[
    {...job,error:'stopped'}, {...job,error:'badImage'},
    {...job,error:'badNetwork',rows:[{text:'corrected'}]},
    {...job,error:'badNetwork'}, {...job,error:'timeout'},
    {...job,error:'failed'}, {...job,error:'unsupported'},
    {...job,error:'badNetwork',file:null}, {...job,status:'ready'}
  ]
  assert.deepEqual(resumablePages(inputs),[inputs[0],inputs[3],inputs[4],inputs[5]])
})
test('install identity and URL stay inside this project on a shared Pages origin',async()=>{
  const url=new URL('https://icedud.github.io/snipdew/')
  const file=new URL('../manifest.webmanifest',import.meta.url)
  const manifest=JSON.parse(await readFile(file,'utf8'))
  const start=new URL(manifest.start_url,url)
  assert.equal(start.href,url.href)
  assert.equal(new URL(manifest.scope,url).href,url.href)
  assert.equal(new URL(manifest.id,start.origin).href,url.href)
  assert.ok(manifest.icons.some(i=>i.sizes==='512x512'&&i.purpose==='maskable'))
})
test('builds the numbered clipboard format from the final number of visible entries',()=>{
  const pages=makePages(['  sunlight','in  the air','dusk'],['DUSK','catch up','focus on sth'])
  const result=collect(pages,p)
  assert.equal(result.hidden.length,1)
  assert.equal(result.hidden[0].first.page,pages[0])
  assert.equal(format(result.entries,p,cn('title')),'今日5词：\n\n1. sunlight\n2. in the air\n3. dusk\n4. catch up\n5. focus on sth.')
  assert.equal(collect(pages,{...p,merge:false}).entries.length,6)
  assert.equal(pages.at(-1).rows.at(-1).text,'focus on sth')
})
test('empty rows, unicode, apostrophes, and line-ending whitespace',()=>{
  const pages=makePages(['  ','it’s','ice‑blue','Cafe\u0301'],["It's",'Ice-blue','café','\ufeff'])
  const {entries,hidden}=collect(pages,p)
  assert.deepEqual(entries.map(r=>r.text),['it’s','ice‑blue','Café'])
  assert.equal(hidden.length,3)
  assert.equal(format([],p,cn('title')),'')
  assert.equal(clean(' \u200bnight\u0000  sky '),'night sky')
})
test('expands abbreviations only at word boundaries and only on request',()=>{
  assert.equal(displayText('give sb sth',p),'give sb. sth.')
  assert.equal(displayText('ask sb. for sth.',p),'ask sb. for sth.')
  assert.equal(displayText('sb + sth',{...p,dots:false}),'sb + sth')
  assert.equal(displayText('asthma',p),'asthma')
})
test('normalizes a pasted list once, without splitting phrases or reading HTML',()=>{
  const values=listLines('今日3词：\r\n\r\n1. glow&#x20;\r\n2. a bit of   \r\n3. 1.2 million')
  assert.deepEqual(values,['glow','a bit of','1.2 million'])
  assert.deepEqual(listLines('• a lot of\n10) fall asleep\n- stay awake'),['a lot of','fall asleep','stay awake'])
  assert.deepEqual(listLines('<i>plain text</i>'),['<i>plain text</i>'])
  const custom={...p,custom:'Today · {n} terms'}
  assert.deepEqual(listLines('Today · 2 terms\r\n\r\n1. hills\r\n2. lakes',custom),['hills','lakes'])
  assert.deepEqual(listLines('Today · 2 terms\nhills\nlakes',custom),['Today · 2 terms','hills','lakes'])
  assert.deepEqual(listLines('Today · 1 terms\n\nhills\nlakes',custom),['Today · 1 terms','hills','lakes'])
})
test('copy formats keep plain text and allow dynamic custom titles',()=>{
  const {entries}=collect(makePages(['light','shadow']),p)
  assert.equal(renderTitle(2,{...p,custom:'Day 6 · {n}'},''),'Day 6 · 2')
  assert.equal(format(entries,{...p,heading:false,numbers:false},''),'light\nshadow')
  assert.equal(format(entries,{...p,numbers:false,custom:'{n} new words'},''),'2 new words\n\nlight\nshadow')
})
test('a raw single-occurrence change can split or join a folded group',()=>{
  const pages=makePages(['east','west'],['east'])
  const first=pages[0].rows[0]
  assert.equal(collect(pages,p).entries.length,2)
  first.text='north'
  assert.equal(collect(pages,p).entries.length,3)
  first.text='west'
  assert.deepEqual(collect(pages,p).entries.map(e=>e.text),['west','east'])
})
test('a folded correction is stable through a temporary text collision',()=>{
  const pages=makePages(['east','west'],['East','East','south'])
  const first=pages[0].rows[0]
  const group=editGroup(first,collect(pages,p))
  assert.equal(group.length,3)
  setGroup(group,'west')
  setGroup(group,'north')
  const list=collect(pages,p)
  assert.deepEqual(list.entries.map(e=>e.text),['north','west','south'])
  assert.deepEqual(pages[1].rows.map(r=>r.text),['north','north','south'])
  const snapshot=plainPages(pages)
  const undo=dropGroup(pages,group)
  assert.deepEqual(plainPages(pages),[['west'],['south']])
  undo(pages)
  assert.deepEqual(plainPages(pages),snapshot)
  const separate=editGroup(first,collect(pages,{...p,merge:false}))
  assert.equal(separate.length,1)
  setGroup(separate,'ocean')
  assert.deepEqual(plainPages(pages),[['ocean','west'],['north','north','south']])
})
test('an active field stays visible through a partial word and a scan redraw',()=>{
  const pages=makePages(['a','another','end'],['A','other'])
  const pin=pages[0].rows[1]
  for(const text of ['a','']){
    pin.text=text
    assert.equal(collect(pages,p).entries.length,3)
    const view=collect(pages,p,{pin})
    assert.equal(view.entries.length,4)
    assert.equal(view.entries[1].row,pin)
    assert.equal(view.hidden.length,1)
  }
})
test('a cross-image move keeps source pixels associated and preserves the saved order',()=>{
  const pages=makePages(['east','west'],['north','south'])
  const order=orderedRows(pages).map(e=>e.row.id)
  assert.ok(changeOrder(order,1,2))
  const {entries}=collect(pages,p,{order})
  assert.equal(entries[2].page,pages[0])
  assert.equal(entries[2].row.text,'west')
  assert.deepEqual(plainPages(pages,order),[['east','north','west','south']])
  pages.reverse()
  assert.deepEqual(regroup(pages,order),[3,4,1,2])
  assert.deepEqual(replaceOrder(order,pages[1].rows,[{id:9}]),[9,3,4])
  assert.equal(changeOrder(order,1,5),false)
})
test('image sorting is numeric, non-mutating and stable, with manually typed groups last',()=>{
  const pages=[{file:{name:'page10.png',lastModified:3}},{file:{name:'page2.png',lastModified:6}},{file:null}]
  assert.deepEqual(sortPages(pages,'byName'),[pages[1],pages[0],pages[2]])
  assert.deepEqual(sortPages(pages,'date'),pages)
  assert.deepEqual(sortPages(pages,'reverse'),[pages[2],pages[1],pages[0]])
  assert.equal(pages[0].file.name,'page10.png')
})
test('stored drafts include text only and retain reversible duplicates',()=>{
  const pages=makePages(['first'],['first','next'])
  pages[0].file={name:'example.png'}
  const data=plainPages(pages)
  assert.deepEqual(data,[['first'],['first','next']])
  assert.ok(validPages(data))
  assert.equal(validPages([{image:'x'}]),false)
  assert.equal(validPages([['']]),false)
  assert.deepEqual(preferences({theme:'other',merge:22,ignored:true}),p)
})
test('file picker allows camera formats and rejects non-raster or empty input',()=>{
  assert.ok(accepted({type:'image/png',size:20}))
  assert.ok(accepted({type:'image/heic',size:13}))
  assert.ok(accepted({type:'',size:9,name:'vocab.JPEG'}))
  assert.equal(accepted({type:'image/svg+xml',size:4,name:'words.png'}),false)
  assert.equal(accepted({type:'image/png',size:0}),false)
})
test('localized headings, including singular forms, round trip',()=>{
  for(const locale of Object.keys(names)){
    const t=translator(locale)
    for(const words of [['light'],['light','shadow']]){
      const {entries}=collect(makePages(words),p)
      const result=format(entries,p,t(words.length===1?'titleOne':'title'))
      assert.deepEqual(listLines(result),words,locale)
    }
  }
})
test('locale selection and interpolation are complete',()=>{
  for(const [key,cells] of Object.entries(rows)){
    assert.equal(cells.length,Object.keys(names).length,key)
    for(const v of cells){
      assert.ok(v.trim(),key)
      assert.deepEqual(v.match(/\{\w+\}/g)?.sort(),cells[0].match(/\{\w+\}/g)?.sort(),key)
    }
  }
  assert.equal(resolveLanguage('auto',['zh-HK']),'zh-Hant')
  assert.equal(resolveLanguage('auto',['zh-SG']),'zh-Hans')
  assert.equal(resolveLanguage('auto',['de','pt-PT']),'pt-BR')
  assert.equal(resolveLanguage('ko',['ja-JP']),'ko')
})
test('crop handles, new selection and panning stay inside the displayed image',()=>{
  const box={left:.2,top:.1,right:.6,bottom:.7}
  for(const side of ['nw','ne','se','sw','move','draw']){
    for(const x of [-1,.1,.75,2])for(const y of [-2,.4,.9,1.8]){
      const b=dragBox(box,side,x,y,x-.25,y-.4,.08,.06)
      assert.ok(b.left>=-1e-7&&b.right<=1+1e-7)
      assert.ok(b.top>=-1e-7&&b.bottom<=1+1e-7)
      assert.ok(b.right-b.left>=.07999&&b.bottom-b.top>=.05999)
    }
  }
  assert.deepEqual(sourceBox(box,1400,800),{x:280,y:80,width:560,height:480})
})
