import { validPages } from './core.js'

const prefix='snipdew.list.2.'
const legacy='snipdew.lists.1'
const serial=rows=>JSON.stringify(rows)
const valid=record=>record&&validPages(record.rows)&&Number.isSafeInteger(record.time)&&record.time>=0&&record.time<=8.64e15
function parse(raw){
  try{return JSON.parse(raw)}catch{return null}
}
async function identity(rows){
  const data=new TextEncoder().encode(serial(rows))
  const bytes=new Uint8Array(await crypto.subtle.digest('SHA-256',data))
  return Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('')
}

// A different browser process may hold an old view of localStorage even
// while it owns the write lock. Each list has an independent, stable key.
// Saving list B can never overwrite list A, even with out-of-order events.
export function createLibrary(access=()=>localStorage){
  let index=null
  function invalidate(key=null){
    if(key!==null&&key!==legacy&&!key.startsWith(prefix))return false
    index=null
    return true
  }
  function scan(){
    const store=access(),byContent=new Map()
    const old=parse(store.getItem(legacy))
    if(Array.isArray(old)){
      old.forEach((record,i)=>{
        if(valid(record))byContent.set(serial(record.rows),{...record,id:'old-'+i})
      })
    }
    for(let i=0;i<store.length;i++){
      const key=store.key(i)
      if(!key?.startsWith(prefix))continue
      const id=key.slice(prefix.length)
      if(!/^[0-9a-f]{64}$/.test(id))continue
      const record=parse(store.getItem(key))
      if(!valid(record))continue
      byContent.set(serial(record.rows),{rows:record.rows,time:record.time,id})
    }
    const records=[...byContent.values()].sort((a,b)=>b.time-a.time||b.id.localeCompare(a.id))
    return {records,byContent}
  }
  function view(){
    try{return index??=scan()}catch{return {records:[],byContent:new Map()}}
  }
  // The early desktop preview stored a single array. Keep that copy until
  // every valid list has its own key, even when the storage quota is tight.
  async function migrate(){
    const store=access(),raw=store.getItem(legacy)
    const old=parse(raw)
    if(!Array.isArray(old)||!old.every(valid))return
    try{
      for(const {rows,time} of old){
        const key=prefix+await identity(rows)
        if(!valid(parse(store.getItem(key))))store.setItem(key,JSON.stringify({time,rows}))
      }
      if(store.getItem(legacy)===raw)store.removeItem(legacy)
    }finally{invalidate()}
  }
  async function save(rows,{time=null,guard=()=>true}={}){
    if(!validPages(rows))throw new Error('Cannot save an empty list')
    const key=prefix+await identity(rows)
    const store=access()
    if(!guard())return false
    if(time!==null&&valid(parse(store.getItem(key))))return true
    const when=time??Math.max(Date.now(),(view().records[0]?.time||0)+1)
    store.setItem(key,JSON.stringify({time:when,rows}))
    invalidate()
    return true
  }
  async function remove(record){
    const store=access()
    await migrate()
    const key=prefix+await identity(record.rows)
    const previous=parse(store.getItem(key))
    if(!valid(previous)||previous.time!==record.time)return false
    store.removeItem(key)
    invalidate()
    return true
  }
  return {
    save,remove,invalidate,migrate,
    records:()=>view().records,
    has:rows=>view().byContent.has(serial(rows)),
    current:record=>{
      const entry=view().byContent.get(serial(record.rows))
      return !!entry&&entry.time===record.time
    }
  }
}
