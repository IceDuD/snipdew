import test from 'node:test'
import assert from 'node:assert/strict'
import { createTurn,lap } from '../app/turn.js'
import { sculpt } from '../app/sculpt.js'

const near=(a,b,tolerance=.0001)=>assert.ok(Math.abs(a-b)<tolerance,a+' and '+b)
const positions=(turn,start,fps=60)=>{
  const out=[]
  for(let frame=0;frame<fps*2+1;frame++){
    turn.step(start+frame/fps)
    const {angle,velocity,active,blend}=turn
    assert.ok(Number.isFinite(angle)&&Number.isFinite(velocity))
    assert.ok(blend>=0&&blend<=1)
    if(!active)break
    out.push(angle)
  }
  assert.equal(turn.active,false)
  assert.equal(turn.angle,0)
  assert.equal(turn.blend,0)
  return out
}

test('one drag controls yaw, independent of viewport, pointer position and direction',()=>{
  for(const sign of [1,-1])for(const width of [50,119,150,178,216]){
    const spin=createTurn()
    spin.press(70,80,width,0)
    for(const quarter of [1,2,3,4,5,3,0,-1]){
      spin.move(70+sign*(5*Math.sign(quarter)+width*1.65*quarter/4),80,.13)
      near(spin.angle,sign*quarter*lap/4)
      assert.ok(spin.active)
    }
    assert.equal(spin.release(.35),true)
    const angles=positions(spin,.35)
    near(angles[0],-sign*lap/4)
    near(angles.at(-1),-sign*lap,.002)
  }
})
test('taps, holds, vertical gestures and interrupted gestures do not start spins',()=>{
  const t=createTurn()
  for(const [dx,dy,consumed] of [[0,0,false],[3,4,false],[5,0,false],[-5,1,false],[1,75,true],[0,-36,true],[99,98,true]]){
    t.press(110,233,178,1)
    t.move(110+dx,233+dy,1.52)
    assert.equal(t.release(1.55),consumed)
    assert.equal(t.active,false)
    assert.equal(t.angle,0)
  }
  t.press(0,0,170,0)
  t.move(0,50,.02)
  t.move(80,50,.05)
  assert.ok(t.release(.06))
  assert.equal(t.active,false)
  t.press(0,0,150,1)
  t.move(44,2,1.05)
  assert.ok(t.release(1.06,true))
  const cancelled=positions(t,1.06)
  assert.ok(cancelled.every(x=>Math.abs(x)<1.1))
})
test('flicks coast in either direction, spring back and finish at the same pose at 30–144 Hz',()=>{
  for(const sign of [1,-1]){
    for(const fps of [30,60,90,120,144]){
      const spin=createTurn()
      spin.press(200,100,150,0)
      spin.move(200+sign*95,106,.065)
      assert.ok(spin.release(.066))
      const travel=positions(spin,.066,fps).map(x=>x*sign)
      assert.ok(travel.length>fps*.65)
      assert.ok(Math.max(...travel)>2*lap+.06)
      assert.ok(Math.max(...travel)<3*lap)
      near(travel.at(-1),2*lap,.002)
      assert.ok(travel.every(x=>x>0))
    }
  }
})
test('slow release and holding on a complete revolution add no extra lap',()=>{
  const spin=createTurn()
  spin.press(0,0,100,0)
  spin.move(87.5,0,.5)
  spin.step(.8)
  assert.equal(spin.velocity,0)
  spin.release(.9)
  near(positions(spin,.9).at(-1),lap,.002)
  spin.press(0,0,100,1)
  spin.move(170,0,1.56)
  spin.release(2)
  assert.equal(spin.active,false)
  assert.equal(spin.angle,0)
})
test('a short flick between display frames gives identical coast at all refresh rates',()=>{
  for(const fps of [24,30,60,90,120,144,165,240]){
    const spin=createTurn()
    spin.press(0,0,170,0)
    spin.move(17,0,.01)
    for(let i=1;i/fps<.1;i++)spin.step(i/fps)
    spin.release(.1)
    near(positions(spin,.1,fps).at(-1),lap,.002)
  }
})
test('catching the rebound retains its material and a finished turn accepts a new tap',()=>{
  const spin=createTurn()
  spin.nudge(1,0)
  spin.step(.99)
  const before=spin.blend
  assert.ok(before>0&&before<1)
  spin.press(10,20,170,.99)
  spin.move(15,20,1)
  near(spin.blend,before)
  spin.reset()
  spin.nudge(1,0)
  spin.step(1.09)
  assert.equal(spin.active,false)
  spin.press(10,20,170,1.09)
  assert.equal(spin.release(1.16),false)
})
test('the keyboard can start a turn and a finger can catch and reverse it',()=>{
  for(const sign of [1,-1]){
    const spin=createTurn()
    spin.nudge(sign,0)
    spin.step(.33)
    const held=spin.angle
    assert.ok(held*sign>1.8&&held*sign<3)
    spin.press(65,28,120,.33)
    spin.step(.44)
    near(spin.angle,held)
    spin.move(65-sign*40,28,.52)
    assert.ok((spin.angle-held)*sign<-1)
    spin.release(.65)
    near(positions(spin,.65).at(-1),0,.002)
    spin.nudge(-sign,3)
    near(positions(spin,3).at(-1),-sign*lap,.002)
  }
})

test('a caught turn obeys a short reversal even on a single move sample',()=>{
  for(const sign of [-1,1]){
    for(const count of [1,2,5,9]){
      const spin=createTurn()
      spin.nudge(sign,0)
      spin.step(.5)
      spin.press(0,0,216,.5)
      for(let i=1;i<=count;i++)spin.move(-sign*24*i/count,0,1.1+.04*i/count)
      spin.release(1.14)
      near(positions(spin,1.14).at(-1),0,.002)
    }
  }
})
test('holding a pose reuses the rendered surface without suppressing movement',()=>{
  let paints=0,draws=0
  const render=sculpt({getContext:()=>({
    createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),
    putImageData:()=>paints++
  })})
  const view={drawImage(){draws++}}
  for(const height of [0,.02,.04,.06,.08,.11])render(view,{angle:1,height})
  assert.equal(paints,2)
  assert.equal(draws,6)
  render(view,{angle:1,height:.11,scale:3})
  render(view,{angle:1.001,height:.11,scale:3})
  render(view,{angle:1.001,height:.11,scale:3,blink:.5})
  assert.equal(paints,5)
  assert.equal(draws,9)
})

// No graphics driver required. Inspect the actual depth-tested pixels sent
// to the offscreen plane, before the final jump or squash transform.
test('the face travels across a solid body, disappears on the back and returns',()=>{
  let image
  const render=sculpt({getContext:()=>({
    createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),
    putImageData:raw=>{image=raw.data}
  })})
  function view(degrees){
    render({drawImage(){}},{angle:degrees*Math.PI/180,scale:2})
    let eyes=0,center=0,body=0,hat=0,left=160,right=0,capX=0
    for(let y=0;y<320;y++)for(let x=0;x<320;x++){
      const i=4*(y*320+x)
      if(image[i+3]<160)continue
      if(image[i+2]-image[i]>60){
        body++
        left=Math.min(left,x/2)
        right=Math.max(right,x/2)
      }else if(image[i]<55){
        if(y>146&&y<178){eyes++;center+=x/2}
        if(y<122){hat++;capX+=x/2}
      }
    }
    assert.ok(body>22500&&body<45200)
    assert.ok(hat>4500)
    return {eyes,center:center/eyes,cap:capX/hat,width:right-left}
  }
  const front=view(0),left=view(-44),right=view(44),side=view(90),back=view(180)
  assert.ok(front.eyes>450&&front.eyes<700)
  near(front.center,80,1)
  // Eye travel follows the shallower depth of the face.
  near(front.center-left.center,23.5,2)
  near(right.center-front.center,23.5,2)
  // Both profiles should be about two thirds of the frontal width.
  // Protect the unchanged front, halfway poses and the full turn.
  assert.ok(front.width>120&&front.width<128)
  assert.ok(side.width>front.width*.61&&side.width<front.width*.7)
  near(view(-90).width,side.width,2)
  for(const direction of [-1,1]){
    const oblique=view(direction*60)
    assert.ok(oblique.width>side.width&&oblique.width<front.width)
    assert.ok(view(direction*80).width<front.width*.73)
  }
  assert.ok(side.eyes<front.eyes*.42)
  assert.equal(back.eyes,0)
  assert.ok(back.cap-front.cap>20)
  near(view(360).center,front.center,.1)
})

test('both side views have matching cheek and back curves without widening the body',()=>{
  let pixels
  const render=sculpt({getContext:()=>({
    createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),
    putImageData:raw=>{pixels=raw.data}
  })})
  for(const sign of [-1,1]){
    render({drawImage(){}},{angle:sign*lap/4,scale:3})
    let widest=0
    // Measure the solid fabric, ignoring wispy fibers, eyes and hat.
    for(let y=90*3;y<144*3;y++){
      let left=480,right=-1
      for(let x=0;x<480;x++){
        const i=(y*480+x)*4
        if(pixels[i+3]===255&&pixels[i+2]-pixels[i]>60){
          left=Math.min(left,x);right=x
        }
      }
      assert.ok(right>left)
      assert.ok(Math.abs(left+right-479)<=1)
      widest=Math.max(widest,right-left+1)
    }
    assert.ok(widest>=242&&widest<=246)
  }
})

test('the back keeps its broad highlight without radial seams or harsh grain',()=>{
  let pixels
  const render=sculpt({getContext:()=>({
    createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),
    putImageData:raw=>{pixels=raw.data}
  })})
  render({drawImage(){}},{angle:Math.PI,scale:3})
  const green=(x,y)=>pixels[((y|0)*480+(x|0))*4+1]
  // Average rays through the central fabric, clear of the hat and rim.
  const rays=Array.from({length:96},(_,i)=>{
    const a=i*lap/96
    let sum=0
    for(let r=45;r<93;r++)sum+=green(240+r*Math.cos(a),291+r*Math.sin(a))
    return sum/48
  })
  function amplitude(k){
    let re=0,im=0
    rays.forEach((value,i)=>{
      re+=value*Math.cos(k*i*lap/rays.length)
      im+=value*Math.sin(k*i*lap/rays.length)
    })
    return 2*Math.hypot(re,im)/rays.length
  }
  assert.ok(amplitude(1)>15)
  assert.ok(Math.hypot(amplitude(5),amplitude(6),amplitude(7))<1.5)
  let energy=0
  for(let y=275;y<329;y++)for(let x=185;x<300;x++){
    energy+=(green(x+1,y)-green(x,y))**2+(green(x,y+1)-green(x,y))**2
  }
  const grain=Math.sqrt(energy/(54*115*2))
  assert.ok(grain>4&&grain<8)
})
