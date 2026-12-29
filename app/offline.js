export function setupOffline(isDesktop,change){
  let state=isDesktop?'offline':'warming'
  let started=false,registration,watch=0,fraction=0
  const waiters=new Set()
  const script=new URL('./sw.js',location.href).href
  function controlled(){
    return navigator.serviceWorker?.controller?.scriptURL===script
  }
  function wake(){
    for(const done of [...waiters])done()
  }
  function set(next){
    clearTimeout(watch)
    state=next
    change()
    if(state!=='warming')wake()
  }
  function query(){
    if(!registration?.active)return
    const channel=new MessageChannel()
    channel.port1.onmessage=({data})=>{
      channel.port1.close()
      if(data?.ready)set(registration.waiting?'update':'offline')
      else set(navigator.onLine?'cacheFail':'online')
    }
    registration.active.postMessage({cmd:'status'},[channel.port2])
  }
  function track(){
    const worker=registration.installing
    if(!worker)return
    worker.addEventListener('statechange',()=>{
      if(worker.state==='activated')query()
      if(worker.state==='installed'&&registration.waiting&&registration.active)set('update')
      if(worker.state==='redundant'&&!registration.active)set(navigator.onLine?'cacheFail':'online')
    })
  }
  async function register(){
    if(isDesktop)return
    if(!('serviceWorker' in navigator)){set('cacheFail');return}
    try{
      set('warming')
      watch=setTimeout(()=>set(navigator.onLine?'cacheFail':'online'),72000)
      registration=await navigator.serviceWorker.register('./sw.js',{scope:'./',updateViaCache:'none'})
      registration.onupdatefound=track
      track()
      if(registration.active)query()
      else if(!registration.installing&&!registration.waiting)set(navigator.onLine?'cacheFail':'online')
    }catch{
      set(navigator.onLine?'cacheFail':'online')
    }
  }
  async function retry(){
    if(isDesktop)return
    if(registration?.active){
      set('warming')
      const channel=new MessageChannel()
      channel.port1.onmessage=()=>{
        channel.port1.close();query()
      }
      watch=setTimeout(()=>set(navigator.onLine?'cacheFail':'online'),72000)
      registration.active.postMessage({cmd:'fill'},[channel.port2])
    }else register()
  }
  function start(){
    if(started||isDesktop)return
    started=true
    if(!('serviceWorker' in navigator)){set('cacheFail');return}
    navigator.serviceWorker.addEventListener('controllerchange',()=>{if(controlled())wake()})
    navigator.serviceWorker.addEventListener('message',e=>{
      if(e.source?.scriptURL!==script||e.data?.cmd!=='snipdew-download')return
      fraction=Math.max(fraction,Math.min(1,Number(e.data.progress)||0))
      for(const done of waiters)done.progress(fraction)
    })
    if(document.readyState==='complete')register()
    else window.addEventListener('load',register,{once:true})
    window.addEventListener('online',()=>{if(state==='online'||state==='cacheFail')retry()})
    window.addEventListener('pageshow',e=>{if(e.persisted)query()})
  }
  // On a cold install the service worker already downloads the language
  // model. Give it the first turn instead of fetching the same bytes twice.
  function join(signal,progress){
    if(isDesktop||state!=='warming'||controlled()||!navigator.onLine)return
    return new Promise(resolve=>{
      let timer
      function done(){
        clearTimeout(timer)
        signal.removeEventListener('abort',done)
        waiters.delete(done)
        resolve()
      }
      done.progress=value=>{
        progress(value)
        clearTimeout(timer)
        timer=setTimeout(done,12500)
      }
      waiters.add(done)
      done.progress(fraction)
      signal.addEventListener('abort',done,{once:true})
    })
  }
  return {start,retry,join,get state(){return state}}
}
