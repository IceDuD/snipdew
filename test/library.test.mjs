import test from 'node:test'
import assert from 'node:assert/strict'
import {createLibrary} from '../app/library.js'

const alpha=[['morning','after all']],beta=[['night','night','moon']]
function memory(items=[]){
  const map=new Map(items)
  return {
    map,
    get length(){return map.size},
    key:index=>[...map.keys()][index]??null,
    getItem:key=>map.get(key)??null,
    setItem:(key,data)=>map.set(key,String(data)),
    removeItem:key=>map.delete(key)
  }
}

test('two tabs with stale copies and identical timestamps write to different keys',async()=>{
  const store=memory([['unrelated.source','untouched']])
  const a=createLibrary(()=>store),b=createLibrary(()=>store)
  assert.equal(a.records().length,0)
  assert.equal(b.records().length,0)
  const time=1700000000000
  await Promise.all([a.save(alpha,{time}),b.save(beta,{time})])
  a.invalidate()
  b.invalidate()
  assert.equal(a.records().length,2)
  assert.equal(a.has(alpha),true)
  assert.equal(a.has(beta),true)
  const first=b.records().find(item=>item.rows[0][0]==='morning')
  assert.equal(await a.remove(first),true)
  b.invalidate()
  assert.equal(b.records().length,1)
  assert.equal(b.has(beta),true)
  assert.equal(b.current(first),false)
  assert.equal(store.getItem('unrelated.source'),'untouched')
})

test('resaving, deleting and undoing respect the latest copy of the same list',async()=>{
  const store=memory()
  const library=createLibrary(()=>store)
  await library.save(alpha)
  const first=library.records()[0]
  await library.save(alpha)
  assert.equal(library.records().length,1)
  assert.equal(library.current(first),false)
  assert.equal(await library.remove(first),false)
  const second=library.records()[0]
  assert.equal(await library.remove(second),true)
  assert.equal(library.records().length,0)
  await library.save(alpha)
  const latest=library.records()[0]
  await library.save(first.rows,{time:first.time})
  assert.equal(library.records().length,1)
  assert.equal(library.current(latest),true)
  assert.equal([...store.map.keys()].length,1)
})

test('automatic storage can be cancelled during an asynchronous write',async()=>{
  const store=memory()
  const library=createLibrary(()=>store)
  let allow=true
  const writing=library.save(alpha,{guard:()=>allow})
  allow=false
  assert.equal(await writing,false)
  assert.equal(library.records().length,0)
  await assert.rejects(library.save([[]]),/empty/)
  assert.equal(store.length,0)
})

test('a failed migration leaves its source readable and retries without duplicates',async()=>{
  const old='snipdew.lists.1'
  const data=JSON.stringify([{time:1400,rows:alpha},{time:1200,rows:beta}])
  const store=memory([[old,data]])
  const library=createLibrary(()=>store)
  const original=store.setItem
  let writes=0
  store.setItem=(key,record)=>{
    if(++writes===2)throw new Error('full')
    original(key,record)
  }
  await assert.rejects(library.migrate(),/full/)
  assert.equal(store.getItem(old),data)
  assert.equal(store.length,2)
  assert.equal(library.records().length,2)
  await library.migrate()
  assert.equal(store.getItem(old),null)
  assert.equal(library.records().length,2)
  assert.deepEqual(library.records().map(item=>item.time),[1400,1200])
  assert.equal(store.length,2)
})

test('a missing storage backend cannot block OCR and malformed records are ignored',async()=>{
  const storage=createLibrary(()=>{throw new Error('unavailable')})
  assert.deepEqual(storage.records(),[])
  await assert.rejects(storage.save(beta),/unavailable/)
  const local=memory([['snipdew.list.2.'+'0'.repeat(64),'malformed'],['snipdew.list.2.untrusted','{}'],['snipdew.lists.1','null']])
  const library=createLibrary(()=>local)
  assert.equal(library.has(beta),false)
  await library.save(beta)
  assert.equal(library.has(beta),true)
  assert.equal(library.invalidate('other.app'),false)
  assert.equal(library.records().length,1)
})
