import test from 'node:test'
import assert from 'node:assert/strict'
import {createSpot} from '../app/spot.js'

// Model separate rendering and media change phases. A browser may update
// the query just before a frame and deliver its change callback afterwards.
test('reducing motion mid-turn cancels the gesture and resuming accepts a new drag',async t=>{
  const media=new EventTarget(),doc=new EventTarget(),win=new EventTarget()
  const frames=new Map(),classes=new Set()
  let reduced=false,reads=0,id=0
  Object.defineProperty(media,'matches',{get(){reads++;return reduced}})
  const canvas=()=>({
    getContext:()=>new Proxy({
      createRadialGradient:()=>({addColorStop(){}}),
      createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)})
    },{get:(o,k)=>o[k]||(()=>{})})
  })
  doc.createElement=canvas
  doc.hidden=false
  const button=Object.assign(new EventTarget(),{
    closest:()=>null,
    querySelector:k=>k==='canvas'?canvas():{decode:async()=>{},complete:true,naturalWidth:55},
    getBoundingClientRect:()=>({x:0,y:0,width:180,height:180}),
    classList:{
      add:k=>classes.add(k),
      contains:k=>classes.has(k),
      remove:(...keys)=>keys.forEach(k=>classes.delete(k)),
      toggle:(k,on)=>on?classes.add(k):classes.delete(k)
    }
  })
  const globals={
    window:win,document:doc,matchMedia:()=>media,
    requestAnimationFrame:fn=>{frames.set(++id,fn);return id},
    cancelAnimationFrame:key=>frames.delete(key)
  }
  for(const [key,value] of Object.entries(globals)){
    const prior=Object.getOwnPropertyDescriptor(globalThis,key)
    Object.defineProperty(globalThis,key,{configurable:true,value})
    t.after(()=>{
      if(prior)Object.defineProperty(globalThis,key,prior)
      else delete globalThis[key]
    })
  }
  const spot=createSpot(button)
  await Promise.resolve()
  await Promise.resolve()
  const frame=()=>{
    const pending=[...frames.values()]
    frames.clear()
    pending.forEach(fn=>fn(performance.now()))
  }
  const dispatch=(target,type,x=90)=>target.dispatchEvent(Object.assign(new Event(type),{
    pointerType:'touch',pointerId:7,isPrimary:true,clientX:x,clientY:90,button:0
  }))
  const grab=()=>{
    dispatch(button,'pointerdown')
    dispatch(win,'pointermove',158)
    frame()
    assert(classes.has('turning'))
  }
  const change=()=>media.dispatchEvent(Object.assign(new Event('change'),{matches:reduced}))
  grab()
  reduced=true
  frame()
  assert.equal(reads,1,'rendering must not poll the observed query')
  change()
  dispatch(button,'pointerup',158)
  dispatch(button,'click',158)
  frame()
  assert(!classes.has('turning'))
  assert.equal(frames.size,0)
  reduced=false
  change()
  grab()
  doc.hidden=true
  doc.dispatchEvent(new Event('visibilitychange'))
  assert(!classes.has('turning'))
  assert.equal(frames.size,0)
  doc.hidden=false
  doc.dispatchEvent(new Event('visibilitychange'))
  grab()
  spot.setStill(true)
  frame()
  assert.equal(frames.size,0)
  assert(!classes.has('turning'))
})
