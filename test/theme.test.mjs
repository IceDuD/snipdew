import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { preferences } from '../app/core.js'

const file=name=>readFileSync(new URL('../'+name,import.meta.url),'utf8').replace(/\r\n?/g,'\n')
const html=file('index.html')
const boot=html.match(/<script>([\s\S]*?)<\/script>/)[1]
const css=file('app/style.css')
const colors={dark:'#10121a',light:'#fafbff'}

test('only the early theme script is authorized, before styles or the manifest',()=>{
  const script=html.indexOf('<script>')
  const csp=html.match(/<meta http-equiv="Content-Security-Policy" content="([^"]+)"/)
  const hash=createHash('sha256').update(boot).digest('base64')
  assert.ok(csp.index<script)
  assert.ok(csp[1].split(';').find(x=>x.trim().startsWith('script-src ')).includes("'sha256-"+hash+"'"))
  assert.doesNotMatch(csp[1],/'unsafe-(?:inline|eval)'/)
  assert.equal(html.match(/<script>/g).length,1)
  assert.ok(script<html.indexOf('rel="stylesheet"')&&script<html.indexOf('rel="manifest"'))
  assert.doesNotMatch(html.slice(0,script),/name="theme-color"/)
  assert.doesNotMatch(html,/black-translucent/)
  assert.match(html,/viewport-fit=cover/)
})

test('the first frame agrees with saved preferences and the stylesheet',()=>{
  for(const [mode,color] of Object.entries(colors)){
    const block=css.split(mode==='dark'?':root[data-mode=dark]{':':root{')[1].split('}')[0]
    assert.ok(block.includes('color-scheme:'+mode+';')&&block.includes('--bg:'+color+';'))
  }
  const inputs=[null,'{}','{"theme":"auto"}','{"theme":"dark"}','{"theme":"light"}',
    '{"theme":77}','{"theme":"other"}','{"theme":',undefined]
  for(const systemDark of [true,false])for(const input of inputs){
    const root={dataset:{},style:{}}
    const head=[]
    const document={
      documentElement:root,createElement:name=>{assert.equal(name,'meta');return {}},
      head:{append:el=>head.push(el)}
    }
    const localStorage={getItem(key){
      if(input===undefined)throw Error('Storage unavailable')
      return key==='snipdew.prefs.1'?input:null
    }}
    const matchMedia=q=>{assert.equal(q,'(prefers-color-scheme: dark)');return {matches:systemDark}}
    runInNewContext(boot,{document,localStorage,matchMedia})
    let prefs
    try{prefs=JSON.parse(input)}catch{}
    const {theme}=preferences(prefs)
    const mode=theme==='auto'?(systemDark?'dark':'light'):theme
    assert.equal(root.dataset.mode,mode)
    assert.equal(root.style.colorScheme,mode)
    assert.equal(root.style.backgroundColor,colors[mode])
    assert.deepEqual(head,[{id:'theme-color',name:'theme-color',content:colors[mode]}])
  }
})
