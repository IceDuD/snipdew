// Angles are continuous radians, time in seconds, travel in CSS pixels.
// Pointer capture keeps the interaction going outside the original hit box.
export const lap=2*Math.PI
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n))
// Decay the last *input* sample, never the last rendered sample. A release
// between two display frames should coast equally on 60 and 120 Hz screens.
const speedAt=(g,t)=>(g.rate||0)*clamp(1-(t-g.time-.04)/.08,0,1)
export function createTurn(){
  let angle=0, velocity=0, gesture=null, coast=null, blend=0

  function reset(){
    angle=velocity=blend=0
    gesture=coast=null
  }
  function settle(destination,start,rate){
    const travel=destination-angle, d=Math.abs(travel), sign=Math.sign(travel)
    if(d<.001){reset();return}
    const speed=clamp(sign*rate,0,36)
    const duration=clamp(.12+d/(9.1+.254*speed),.15,1.54)
    const overshoot=sign*Math.min(.14,.081*d)
    const span=travel+overshoot
    coast={start,from:angle,destination,span,overshoot,duration,
      slope:clamp(speed*duration/Math.abs(span),0,2.28),blend}
  }
  function press(x,y,width,time){
    const caught=!!coast
    gesture={x,y,lastX:x,time,width:Math.max(width,40),base:angle,baseBlend:blend,
      rate:null,caught,drag:false,vertical:false,moved:false}
    coast=null
    velocity=0
  }
  function move(x,y,time){
    if(!gesture||gesture.vertical)return
    const g=gesture
    const dx=x-g.x,dy=y-g.y
    if(!g.drag){
      if(Math.hypot(dx,dy)>10)g.moved=true
      if(Math.abs(dy)>10&&Math.abs(dy)>Math.abs(dx)*1.15){g.vertical=true;return}
      if(Math.abs(dx)<=5||Math.abs(dx)<Math.abs(dy)*1.15)return
      g.drag=true
    }
    const gain=lap/(g.width*1.65)
    angle=g.base+gain*(dx-clamp(dx,-5,5))
    blend=clamp(g.baseBlend+Math.abs(angle-g.base)*5.5,0,1)
    if(x!==g.lastX){
      const dt=clamp(time-g.time,.004,.13)
      const v=clamp((x-g.lastX)*gain/dt,-37,37)
      const weight=g.rate===null?1:1-Math.exp(-dt*30)
      velocity=g.rate=v*weight+speedAt(g,time)*(1-weight)
      g.lastX=x
      g.time=time
    }
  }
  function release(time,cancelled=false){
    if(!gesture)return false
    const g=gesture
    gesture=null
    const moved=g.drag||g.caught||g.moved||cancelled
    if(!g.drag&&!g.caught)return moved
    const speed=speedAt(g,time)
    const travelled=angle-g.base
    const nearest=Math.round(angle/lap)*lap
    let dest=nearest
    // Deliberate swipes always finish facing the user. A quick flick can
    // carry through additional turns. If held still, don't add momentum.
    if(!cancelled&&g.drag){
      const fling=Math.abs(speed)>4.4&&Math.abs(travelled)>.14
      const committed=Math.abs(travelled)>(g.caught ? .24 : .43)&&Math.abs(angle-nearest)>.24
      if(fling||committed){
        const sign=Math.sign(fling?speed:travelled)
        const next=Math.floor(sign*angle/lap+.012)+1
        const projected=Math.round((sign*angle+Math.abs(speed)*.332)/lap)
        dest=sign*lap*Math.min(next+2,Math.max(next,projected))
      }
    }
    settle(dest,time,cancelled?0:speed)
    return moved
  }
  function nudge(sign,time){
    if(gesture)return
    const turns=Math.floor(angle*sign/lap+.25)+1
    settle(sign*turns*lap,time,Math.max(0,velocity*sign)*sign)
  }
  function step(time){
    if(gesture){
      velocity=speedAt(gesture,time)
      return
    }
    if(!coast)return
    const c=coast,elapsed=Math.max(0,time-c.start)
    if(elapsed<c.duration){
      const u=elapsed/c.duration,w=1-u
      // Cubic Hermite coast begins at release velocity and eases into
      // a small overshoot. The angle, too, is continuous on re-grab.
      const f=u*u*(3-2*u)+c.slope*u*w*w
      angle=c.from+c.span*f
      velocity=c.span/c.duration*w*(6*u+c.slope*(1-3*u))
      blend=clamp(c.blend+Math.abs(angle-c.from)*5.5,0,1)
    }else{
      const dt=elapsed-c.duration
      if(dt>=.24){reset();return}
      const attenuation=Math.exp(-14*dt)*c.overshoot
      const u=clamp((.24-dt)/.18,0,1)
      const fade=u*u*(3-2*u),slope=-6*u*(1-u)/.18
      const displacement=attenuation*(Math.cos(dt*21)+14/21*Math.sin(dt*21))
      angle=c.destination+fade*displacement
      velocity=slope*displacement-fade*attenuation*(21+14*14/21)*Math.sin(dt*21)
      blend=Math.min(1,c.blend+Math.abs(c.span)*5.5)*fade
    }
  }
  return {
    press,move,release,nudge,step,reset,
    get active(){return !!coast||!!gesture&&(gesture.drag||gesture.caught)},
    get angle(){return angle}, get velocity(){return velocity}, get blend(){return blend}
  }
}
