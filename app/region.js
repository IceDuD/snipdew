/** Normalized crop geometry. Pointer coordinates always refer to the image. */
const clamp=(v,lo,hi)=>Math.min(hi,Math.max(lo,v))
export function dragBox(b,side,x,y,dx,dy,minW,minH) {
  if(side==='move'){
    const left=clamp(b.left+dx,0,1-(b.right-b.left))
    const top=clamp(b.top+dy,0,1-(b.bottom-b.top))
    return {left,top,right:left+(b.right-b.left),bottom:top+(b.bottom-b.top)}
  }
  if(side==='draw'){
    const a=clamp(x-dx,0,1),c=clamp(y-dy,0,1)
    const left=clamp(Math.min(a,x),0,1-minW),top=clamp(Math.min(c,y),0,1-minH)
    return {left,top,right:clamp(Math.max(a,x),left+minW,1),bottom:clamp(Math.max(c,y),top+minH,1)}
  }
  const next={...b}
  if(side.includes('w'))next.left=clamp(b.left+dx,0,b.right-minW)
  if(side.includes('e'))next.right=clamp(b.right+dx,b.left+minW,1)
  if(side.includes('n'))next.top=clamp(b.top+dy,0,b.bottom-minH)
  if(side.includes('s'))next.bottom=clamp(b.bottom+dy,b.top+minH,1)
  return next
}
export function sourceBox(b,width,height) {
  const x=Math.round(width*b.left),y=Math.round(height*b.top)
  return {x,y,width:Math.max(1,Math.round(width*b.right)-x),height:Math.max(1,Math.round(height*b.bottom)-y)}
}
export function selector(host,label) {
  let b={left:.03,top:.085,right:.71,bottom:.865}
  const frame=document.createElement('div')
  frame.className='frame'
  frame.tabIndex=0
  frame.setAttribute('role','group')
  frame.setAttribute('aria-label',label)
  for(const p of ['nw','ne','sw','se']){
    const button=document.createElement('button')
    button.type='button'
    button.className='handle '+p
    button.dataset.side=p
    button.setAttribute('aria-label',label+' '+({nw:'↖',ne:'↗',sw:'↙',se:'↘'})[p])
    frame.append(button)
  }
  host.append(frame)
  const update=()=>{
    frame.style.left=b.left*100+'%';frame.style.top=b.top*100+'%'
    frame.style.width=(b.right-b.left)*100+'%';frame.style.height=(b.bottom-b.top)*100+'%'
  }
  const point=(e,r)=>[(e.clientX-r.left)/r.width,(e.clientY-r.top)/r.height]
  let d=null
  // Keep fast selection gestures inside the photo. Otherwise a flick can
  // cancel the very next tap on the confirmation button on mobile Chrome.
  host.addEventListener('touchmove',e=>{
    if(d&&e.touches.length===1&&e.cancelable)e.preventDefault()
  },{passive:false})
  host.onpointerdown=e=>{
    if(d||!e.isPrimary||e.button!==0)return
    const rect=host.getBoundingClientRect()
    if(!rect.width||!rect.height)return
    const [x,y]=point(e,rect)
    d={side:e.target.dataset.side||(frame.contains(e.target)?'move':'draw'),initial:b,x,y,id:e.pointerId,rect}
    host.setPointerCapture(e.pointerId)
    e.preventDefault()
  }
  host.onpointermove=e=>{
    if(!d||d.id!==e.pointerId)return
    const [x,y]=point(e,d.rect),dx=x-d.x,dy=y-d.y
    if(d.side==='draw'&&Math.hypot(dx,dy)<.015)return
    b=dragBox(d.initial,d.side,x,y,dx,dy,Math.min(.2,24/d.rect.width),Math.min(.2,21/d.rect.height))
    update()
  }
  host.onpointerup=host.onpointercancel=host.onlostpointercapture=e=>{if(e.pointerId===d?.id)d=null}
  frame.onkeydown=e=>{
    const delta=e.shiftKey?.05:.01
    const arrow={ArrowLeft:[-delta,0],ArrowUp:[0,-delta],ArrowRight:[delta,0],ArrowDown:[0,delta]}[e.key]
    if(!arrow)return
    e.preventDefault()
    b=dragBox(b,e.target.dataset.side||'move',0,0,...arrow,.04,.04)
    update()
  }
  update()
  return (width,height)=>sourceBox(b,width,height)
}
export function showExcerpt(img,canvas,box){
  const {naturalWidth:w,naturalHeight:h}=img
  if(!w||!h||!box)return
  const x=Math.max(0,Math.floor(box.x-.7*box.height))
  const y=Math.max(0,Math.floor(box.y-.5*box.height))
  const width=Math.min(w-x,Math.ceil(box.x+box.width+box.height*.7)-x)
  const height=Math.min(h-y,Math.ceil(box.y+box.height*1.5)-y)
  if(width<1||height<1)return
  const scale=Math.min(178/height,1320/width,4.2)
  canvas.width=Math.round(width*scale)
  canvas.height=Math.round(height*scale)
  // WebKit's 9-argument drawImage can crop in pre-EXIF coordinates.
  const sx=canvas.width/width,sy=canvas.height/height
  canvas.getContext('2d').drawImage(img,-x*sx,-y*sy,w*sx,h*sy)
}
