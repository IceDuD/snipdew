/*
 * One articulated performer moves between its stage and the list. The cap,
 * face, soft volume and floor shadow each have their own pivot. Integration
 * runs at a fixed maximum step so slower devices land on the same beat.
 */
const clamp = (n, a, b) => Math.max(a, Math.min(b,n))
const gravity = 1470
// Limit an airborne push to the vertical distance still available. This
// leaves room for the independently sprung cap even during rapid taps.
const rise = 42
const spring = (x=0) => ({x,v:0})
function follow(s, target, k, drag, dt) {
  s.v += ((target-s.x)*k - drag*s.v)*dt
  s.x += s.v*dt
}
function texture(ctx, img, x, y, w, h) {
  if (img.complete && img.naturalWidth) ctx.drawImage(img,x,y,w,h)
}
function ellipse(ctx,x,y,rx,ry,c) {
  ctx.save()
  ctx.translate(x,y)
  ctx.scale(rx,ry)
  const grad=ctx.createRadialGradient(0,0,0,0,0,1)
  grad.addColorStop(0,c)
  grad.addColorStop(1,'transparent')
  ctx.fillStyle=grad
  ctx.fillRect(-1,-1,2,2)
  ctx.restore()
}
export function createSpot(button) {
  const canvas=button.querySelector('canvas')
  const ctx=canvas.getContext('2d')
  const plush=button.querySelector('[data-layer=body]')
  const cap=button.querySelector('[data-layer=cap]')
  const eyes=button.querySelector('[data-layer=eyes]')
  const reduce=matchMedia('(prefers-reduced-motion: reduce)')
  let off=false,reading=false,onStage=true,pressed=null
  let hideAfter=0
  let raf=0,idle=0,last=0,stamp=0,nextBlink=3.2,blinkAt=-3,dx=0,dy=0,tilt=0
  let y=0,vy=0,ready=-1,jump=0,floor=true,hops=0
  let celebration=-6,lookEnd=-1
  const squash=spring(), hat=spring(), lean=spring(), lookX=spring(),lookY=spring()
  const quiet=()=>reduce.matches||off

  function simulate(dt,t) {
    if(ready>0 && t>ready) {
      const speed=Math.min(jump,Math.sqrt(2*gravity*Math.max(0,rise+y)))
      vy=-speed; ready=-1; floor=false
      lean.v+=tilt
      hat.v-=speed*.24
    }
    if (!floor) {
      vy+=gravity*dt
      y+=vy*dt
      if(y>=0) {
        const speed=vy
        y=0
        squash.v+=Math.min(4.3,speed*.012)
        hat.v+=speed*.3
        if(speed>155) vy=-speed*.32
        else {
          floor=true
          vy=0
          if(hops>0){hops--;ready=t+.14;jump*=.78;tilt*=-1}
        }
      }
    }
    const compress=pressed&&floor ? .15 : ready>0 ? .13 : floor ? 0 : -.035
    follow(squash,compress,430,22,dt)
    follow(hat,pressed?1.9:floor?0:-3.7,212,13,dt)
    follow(lean,pressed?pressed.lean:ready>0?-.12:0,140,11.8,dt)
    if(t>lookEnd) {dx=0;dy=0}
    follow(lookX,dx,126,18,dt)
    follow(lookY,dy,115,19,dt)
    if(t>nextBlink) {
      blinkAt=t
      nextBlink=t+3.1+Math.random()*4.2
    }
  }

  function draw(t,still) {
    const small=button.classList.contains('small')
    const dpr=Math.min(3,window.devicePixelRatio||1)
    const width=Math.round((small?90:225)*dpr)
    if(canvas.width!==width || canvas.height!==width) canvas.width=canvas.height=width
    ctx.setTransform(width/224,0,0,width/224,0,0)
    ctx.clearRect(0,0,224,224)
    ctx.save()
    ctx.translate(11,49)
    const vibe=still?0:Math.sin(t*2.14)
    const working=!still && reading
    const bounce=working?Math.abs(Math.sin(t*5))*.78:0
    const move=still?0:y-bounce*9
    const scale=still?0:clamp(squash.x,-.11,.19)+.011*vibe-.055*bounce
    const angle=still?0:lean.x+.012*Math.sin(t*1.38)+ (working?.085*Math.sin(t*5):0)
    ctx.globalAlpha=clamp(.85+move*.011,.36,1)
    ellipse(ctx,101,158,56+move*.3,6,'rgba(52,75,161,.26)')
    ctx.globalAlpha=1
    ctx.translate(101,153+move)
    ctx.scale(1+scale*.79,1-scale)
    ctx.rotate(angle)
    ctx.translate(-101,-153)
    texture(ctx,plush,32,32,140,128)
    ctx.save()
    ctx.translate(85,58)
    ctx.rotate(-.27)
    ctx.globalAlpha=still?.85:clamp(.86+hat.x*.095,.32,1)
    ellipse(ctx,0,0,44,11,'rgba(6,41,90,.4)')
    ctx.restore()
    const gaze=still?0:lookX.x + (working?2.8*Math.sin(3.3*t):0)
    const pitch=still?0:lookY.x + (working?4:0)
    const b=(t-blinkAt)/.154
    const blink=still||b<0||b>1?1:1-.958*Math.pow(Math.sin(Math.PI*b),1.27)
    ctx.save()
    ctx.translate(100.8+gaze,80.4+pitch)
    ctx.scale(1,blink)
    ctx.translate(-100.8,-80.4)
    for(const x of [87.6,113.9])ellipse(ctx,x+.3,81.9,7.7,9,'rgba(2,32,65,.68)')
    texture(ctx,eyes,80,70,42,22)
    ctx.restore()
    ctx.translate(88+gaze*.27,51+(still?0:hat.x+pitch*.33))
    ctx.rotate(still?0:-angle*.5+.012*Math.sin(2.11*t)+hat.x*.014)
    texture(ctx,cap,-56,-39,104,64)
    ctx.restore()
    if(!still && t-celebration<1.22) {
      const colors=['#76b8ff','#a690fa','#ffb698','#6ed7c3','#ffc769']
      for(let i=0;i<11;i++){
        const a=(t-celebration-i%3*.044)*1.04
        if(a<0||a>1)continue
        const sign=i%2?-1:1
        const radius=i*13%27
        const cx=112+sign*(39+58*a+radius*.63*a)
        const cy=109-(165+(i*23%111))*a+213*a*a+Math.cos(i*2.72)*17
        ctx.save()
        ctx.translate(cx,cy)
        ctx.rotate(i+a*5*sign)
        ctx.globalAlpha=Math.sin(Math.PI*a)**.51
        ctx.fillStyle=colors[i%colors.length]
        if(i%3===0){ctx.beginPath();ctx.arc(0,0,2.65,0,Math.PI*2);ctx.fill()}
        else ctx.fillRect(-2,-4,4,8)
        ctx.restore()
      }
    }
  }
  function stop(){
    cancelAnimationFrame(raf)
    raf=0
    clearTimeout(idle)
    idle=0
  }
  function frame(now) {
    raf=0
    const t=now/1000
    if(document.hidden||!onStage)return
    const still=quiet()
    const dt=last?clamp(t-last,0,.062):.02
    last=t
    if(still){draw(0,true);return}
    for(let left=dt;left>0;left-=1/160)simulate(Math.min(left,1/160),t)
    draw(t,false)
    // Blink and interact at display rate. Rest, especially in the tiny
    // editor pose, costs no full-rate animation loop.
    const active=pressed||reading||t<stamp||!floor||ready>0||t-blinkAt<.29
    const interval=button.classList.contains('small')?840:64
    if(active) raf=requestAnimationFrame(frame)
    else idle=setTimeout(()=>{raf=requestAnimationFrame(frame)},Math.min(interval,(nextBlink-t)*1000))
  }
  function wake() {
    stop()
    if(!document.hidden&&onStage) raf=requestAnimationFrame(frame)
  }
  function settle(){
    clearTimeout(hideAfter)
    button.classList.remove('pop','fade')
  }
  function play(kind='tap',energy=0) {
    if(quiet())return
    const t=performance.now()/1000
    if(kind==='copy'&&button.parentElement?.getBoundingClientRect().bottom<28){
      settle()
      button.classList.add('pop')
      onStage=true
      hideAfter=setTimeout(()=>{
        button.classList.add('fade')
        hideAfter=setTimeout(settle,240)
      },1580)
    }
    if(kind==='done'||kind==='copy')celebration=t+.14
    jump=kind==='copy'?347:kind==='tap'?297+46*energy:kind==='done'?248:212
    if(kind==='tap' && !floor)jump=210
    tilt=(Math.random()>.5?1:-1)*(kind==='tap'?3.25:2.3)
    nextBlink=t+.04
    hops=kind==='copy'?1:0
    ready=t+(energy>.22 ? .046 : .127)
    stamp=t+1.84
    wake()
  }
  function gaze(e) {
    if(pressed&&e.pointerId===pressed.id){
      pressed.lean=clamp((e.clientX-pressed.center)/pressed.width*.4,-.18,.18)
    }
    if(quiet()||button.classList.contains('small')||e.pointerType==='touch')return
    const rect=button.getBoundingClientRect()
    dx=clamp((e.clientX-rect.left-rect.width/2)*.055,-5.9,5.9)
    dy=clamp((e.clientY-rect.top-rect.height/2)*.044,-3.15,4.15)
    lookEnd=performance.now()/1000+1.74
    stamp=lookEnd+.49
    wake()
  }
  function reset(){
    stop()
    pressed=null
    if(quiet())settle()
    if(!document.hidden) {last=0;wake()}
  }
  document.addEventListener('visibilitychange',reset)
  reduce.addEventListener?.('change',reset)
  let charge=0
  button.addEventListener('pointerdown',e=>{
    if(!e.isPrimary||e.button!==0||quiet())return
    const box=button.getBoundingClientRect()
    pressed={id:e.pointerId,center:box.x+box.width/2,width:box.width,start:performance.now(),lean:0}
    button.setPointerCapture(e.pointerId)
    wake()
  })
  button.addEventListener('pointerup',e=>{
    if(!pressed||pressed.id!==e.pointerId)return
    charge=clamp((performance.now()-pressed.start)/485,0,1)
    pressed=null
    wake()
  })
  button.addEventListener('lostpointercapture',()=>{pressed=null;wake()})
  button.addEventListener('click',()=>{play('tap',charge);charge=0})
  if('IntersectionObserver' in window){
    new IntersectionObserver(entries=>{
      onStage=entries[entries.length-1].isIntersecting
      if(onStage){last=0;wake()}
      else stop()
    }).observe(button)
  }
  window.addEventListener('pointermove',gaze,{passive:true})
  window.addEventListener('resize',wake,{passive:true})
  Promise.all([plush,cap,eyes].map(img=>img.decode())).then(()=>{
    button.classList.add('loaded')
    draw(0,true)
    wake()
  }).catch(()=>{button.classList.add('fallback')})
  return {
    play,
    setReading(on){ if(reading!==on){reading=on;wake()} },
    setStill(value){off=value;reset()},
    move(target,small){
      if(button.parentNode===target)return
      settle()
      target.append(button)
      button.classList.toggle('small',small)
      dx=dy=0
      wake()
    }
  }
}
