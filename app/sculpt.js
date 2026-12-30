/*
 * Spot's turntable. The same cubic outlines as the resting artwork form
 * the equators of closed solids. Sweep each rim around the depth axis,
 * then turn all five meshes (including the beret pin) about the body.
 * World-space lighting and a small depth buffer keep the far eye behind
 * the plush. No additional textures, GPU context or network requests.
 */
const plush=[
  50.86,107.02,
  43.06,99.92,39.86,93.77,40.94,84.33,
  42.47,71.1,51.87,66.28,60.81,61.72,
  65.64,48.83,79.5,40.76,92.98,43.23,
  100.35,43.98,105.04,45.44,110.42,49.69,
  122.68,46.97,135.4,45.56,145.93,55.02,
  155.29,63.42,153.99,75.99,153.05,83.29,
  158.24,90.19,163.46,95.44,163.01,106.76,
  162.15,120.8,150.94,125.42,139.33,130.01,
  135.72,131.31,134.55,146.15,119.61,150.86,
  105.76,155.15,96.97,148.65,86.63,142.51,
  75.25,144.56,64.27,145.21,56.60,136.29,
  50.72,129.95,48.44,123.26,50.86,107.02
]
const beret=[
  39.37,57.74,
  40.85,43.69,68.48,29.22,87.04,25.14,
  107.58,20.18,124.13,23.22,128.72,31.74,
  131.68,37.42,126.32,46.37,121.27,49.79,
  115.01,54.02,95.61,58.23,86.06,61.28,
  71.65,65.9,58.85,71.98,48.12,68.98,
  41.95,67.56,38.33,63.71,39.37,57.74
]
const wool=0, felt=1, pin=2, bead=3
const TAU=Math.PI*2
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v))
function rim(points,steps) {
  const out=[]
  for(let i=0;i<points.length-2;i+=6){
    for(let j=0;j<steps;j++){
      const t=j/steps,s=1-t
      for(let k=i;k<i+2;k++){
        out.push(points[k]*s*s*s+3*s*t*(points[k+2]*s+points[k+4]*t)+points[k+6]*t*t*t)
      }
    }
  }
  return out
}
function oval(rx,ry,count){
  const out=[]
  for(let i=0;i<count;i++)out.push(rx*Math.cos(TAU*i/count),ry*Math.sin(TAU*i/count))
  return out
}
function surface(kind,outline,ox,oy,radius,steps) {
  const ring=outline.length/2, count=ring*(steps+1)
  const vertices=new Float32Array(count*8), screen=new Float32Array(count*6)
  const faces=new Uint16Array(steps*ring*6)
  let v=0,f=0
  for(let j=0;j<=steps;j++){
    const phi=Math.PI*(j/steps-.5),depth=Math.sin(phi),scale=Math.cos(phi)
    for(let i=0;i<ring;i++){
      const edgeX=outline[i*2]-ox,edgeY=outline[i*2+1]-oy
      // The same soft curve runs down both sides of the profile.
      const length=Math.hypot(edgeX,edgeY)
      const ratio=kind===wool?1+(56/length-1)*.71*depth*depth:1
      const x=edgeX*scale*ratio
      let y=edgeY*scale*ratio
      let z=radius*depth
      if(kind===wool){
        const lobe=(length-55)*scale*scale
        const d=Math.abs(depth)
        z+=depth*(lobe*.75+3.4*Math.sin(y*.124+d*.55)*scale)
        // Reflect the cheek curve through the rim. Smoothly fade the
        // offset to zero at the join, preserving the width and eye contact.
        const t=Math.min(1,2.4*d)
        const blend=Math.sign(depth)*t*t*(3-2*t)
        z+=blend*scale*scale*(3.1*Math.sin(y*.096)-1.6*Math.cos(x*.10))
        z=.8*z+depth*d*(.72*Math.cos(.125*y))
      }else if(kind===felt){
        y+=5*depth*scale
      }
      vertices[v++]=x+ox
      vertices[v++]=y+oy
      vertices[v++]=z
      v+=5
      if(j){
        const a=((j-1)*ring+i), b=(j-1)*ring+(i+1)%ring
        // Reflect the triangle diagonals too, including the last row
        // at the tip where the profile is only a few pixels wide.
        if(kind===wool&&j<=steps/2){
          faces[f++]=a; faces[f++]=b; faces[f++]=a+ring
          faces[f++]=b; faces[f++]=b+ring; faces[f++]=a+ring
        }else{
          faces[f++]=a; faces[f++]=b; faces[f++]=b+ring
          faces[f++]=a; faces[f++]=b+ring; faces[f++]=a+ring
        }
      }
    }
  }
  for(let i=0;i<count;i++){
    const ix=i%ring,addr=i*8
    const a=ix?addr-8:addr+(ring-1)*8
    const b=ix<ring-1?addr+8:addr-(ring-1)*8
    const c=8*Math.max(i-ring,0), d=8*Math.min(i+ring,count-1)
    const V=vertices
    const ax=V[b]-V[a],ay=V[b+1]-V[a+1],az=V[b+2]-V[a+2]
    const bx=V[d]-V[c],by=V[d+1]-V[c+1],bz=V[d+2]-V[c+2]
    const nx=ay*bz-az*by,ny=az*bx-ax*bz,nz=ax*by-ay*bx
    const length=Math.hypot(nx,ny,nz)
    if(i<ring||i>=count-ring)V[addr+5]=i<ring?-1:1
    else {
      V[addr+3]=nx/length
      V[addr+4]=ny/length
      V[addr+5]=nz/length
    }
    // Attach a seamless patch of fine curls to the surface. Keeping these
    // coordinates in object space lets the pile move with the soft body.
    const x=V[addr]-ox,y=V[addr+1]-oy,z=V[addr+2]
    if(kind===wool){
      // A continuous, gently varying nap, even across the wrap at ±π.
      V[addr+6]=Math.atan2(x,z)*(6*128/TAU)+y*.12+5*Math.sin(x*.106+y*.08)+3.7*Math.cos(y*.16-z*.128)
      V[addr+7]=Math.atan2(y,Math.hypot(x,z))*142+3.7*Math.cos(x*.103-z*.052)+2.1*Math.sin(y*.087-z*.16)
    }
  }
  const lighting=kind===wool?plushNormals(vertices,ox,oy):null
  return {kind,vertices,screen,faces,lighting}
}
// A soft fabric diffuses light across the folds. Use a smooth ellipsoid
// for the broad highlight and recover a little contour detail near the
// seam. The real normals still drive contact, silhouette and fibers.
function plushNormals(v,ox,oy){
  const out=new Float32Array(v.length/8*3)
  for(let i=0,j=0;i<v.length;i+=8,j+=3){
    let x=(v[i]-ox)/(57*57),y=(v[i+1]-oy)/(54*54),z=v[i+2]/(44*44)
    const detail=.025+.16*Math.max(0,1-Math.abs(v[i+2])/34)**2
    const weight=(1-detail)/Math.hypot(x,y,z)
    x=x*weight+detail*v[i+3]
    y=y*weight+detail*v[i+4]
    z=z*weight+detail*v[i+5]
    const norm=1/Math.hypot(x,y,z)
    out[j]=x*norm;out[j+1]=y*norm;out[j+2]=z*norm
  }
  return out
}
function pile(){
  const patch=new Int8Array(128*128)
  let seed=37991
  const next=()=>((seed=seed*16807%2147483647)/2147483647)-.5
  for(let i=0;i<patch.length;i++){
    const k=(i-128+((seed&7)<2?0:1))&16383
    patch[i]=(next()+next()+next())*29+patch[k]*.63
  }
  // Prefilter once at mesh creation, matching the soft resting artwork.
  // Wrap each row independently to keep the nap seamless. Use the raw
  // seed field for the position and direction of individual edge fibers.
  const nap=patch.map((value,i)=>{
    const row=i&~127
    const vertical=patch[(i-128)&16383]+patch[(i+128)&16383]
    const horizontal=patch[row|((i-1)&127)]+patch[row|((i+1)&127)]
    return Math.round(.44*value+.055*(vertical+horizontal))
  })
  return {grain:patch,nap}
}

function shade(kind,x,y,z,nx,ny,nz){
  if(kind===wool){
    const diffuse=130-36*nx-18*ny+7*nz-.49*(y-95)
    const rim=(1-Math.abs(nz))**3
    const seam=(88-x)*.28+62-y
    const cap=clamp((seam+8)*1.18,0,31)*clamp(1-(x-86)**2/2450,0,1)
    return clamp(diffuse+33*rim-cap,70,200)
  }
  if(kind===bead){
    const key=Math.max(0,nz*.82-ny*.54-nx*.19)
    return 6+key**11*50+key**72*112+Math.max(0,nx*.42+ny*.85+nz*.31)**15*20
  }
  const refl=Math.max(0,nz*.924-ny*.334-nx*.185)
  return 22-ny*4+nx*2+9*(1-nz)+refl**12*(kind===pin?76:57)
}
// Cast onto the front mesh at the current gaze point. The bead sits
// tangent to the fabric, so it cannot float off the cheek at 90 degrees.
function contact(mesh,x,y){
  const {vertices:v,faces}=mesh
  for(let i=faces.length/2;i<faces.length;i+=3){
    const a=8*faces[i],b=8*faces[i+1],c=8*faces[i+2]
    const ax=v[a],ay=v[a+1]
    const dx=v[b]-ax,dy=v[b+1]-ay,ex=v[c]-ax,ey=v[c+1]-ay
    const area=dx*ey-dy*ex
    if(area<=0)continue
    const p=((x-ax)*ey-(y-ay)*ex)/area
    const q=((y-ay)*dx-(x-ax)*dy)/area
    if(p<-.0001||q<-.0001||p+q>1.0001)continue
    const sample=k=>v[a+k]*(1-p-q)+v[b+k]*p+v[c+k]*q
    return {z:sample(2),sx:-sample(3)/sample(5),sy:-sample(4)/sample(5)}
  }
  return {z:37,sx:0,sy:0}
}
function project(mesh,scale,angle,xShift,yShift,zShift,squeeze=1,roll=0,sx=0,sy=0){
  const {vertices:v,screen:s,kind,lighting}=mesh
  const sin=Math.sin(angle),cos=Math.cos(angle),c=Math.cos(roll),d=Math.sin(roll)
  for(let i=0,k=0;i<v.length;i+=8,k+=6){
    const x=v[i],y=v[i+1],z=v[i+2]+zShift+x*sx+y*squeeze*sy
    const X=(x-xShift)*c-(y-yShift)*d+xShift
    const Y=(x-xShift)*d+(y-yShift)*c+yShift
    const vx=(kind===bead?x+xShift:X)-101
    const vy=kind===bead?y*squeeze+yShift:Y
    const j=k/2
    const u=lighting?lighting[j]:kind===bead?x/4.32:v[i+3]
    const ny=lighting?lighting[j+1]:kind===bead?y/6.19:v[i+4]
    const w=lighting?lighting[j+2]:kind===bead?v[i+2]/2.2:v[i+5]
    const nx=u*cos+w*sin
    const nz=w*cos-u*sin
    s[k]=(80+vx*cos+z*sin)*scale-.5
    s[k+1]=vy*scale-.5
    s[k+2]=z*cos-vx*sin
    let light=shade(kind,x,y,z,nx,ny,nz)
    if(kind===wool&&z>24&&y<100){
      const X=Math.abs(x-100.75-xShift)-13.15,Y=y-81.5-yShift
      const fall=1-X*X/92-Y*Y/121
      if(fall>0)light-=fall*fall*(58+squeeze*43)
    }
    s[k+3]=light
    s[k+4]=v[i+6]
    s[k+5]=v[i+7]
  }
}

// Short fibers rooted on the actual triangles break up the silhouette.
// Sample a fixed pattern in each facet so the outline stays stable while
// it moves. The depth test also lets the beret cover fibers behind it.
function fluff(state,body,angle,scale){
  const {size,depth,pixels,grain}=state
  const {vertices:v,screen:s,faces}=body
  const cos=Math.cos(angle),sin=Math.sin(angle)
  for(let i=0;i<faces.length;i+=3){
    const a=faces[i],b=faces[i+1],c=faces[i+2]
    const k=8*a
    const nz=v[k+5]*cos-v[k+3]*sin
    if(Math.abs(nz)>.39)continue
    const nx=v[k+3]*cos+v[k+5]*sin,ny=v[k+4]
    const A=6*a,B=6*b,C=6*c
    const X=s[A],Y=s[A+1]
    const bx=s[B]-X,by=s[B+1]-Y
    const cx=s[C]-X,cy=s[C+1]-Y
    for(let n=0;n<6;n++){
      const index=(i*79+n*41)&16383
      // Fractional coordinates. The grain table is bounded well inside
      // int32, so truncation here avoids two floating-point remainders.
      let p=grain[index]*3.017+.5,q=grain[(index+7)&16383]*2.071+.5
      p=Math.abs(p-(p|0));q=Math.abs(q-(q|0))
      if(p+q>1){p=1-p;q=1-q}
      const l=.97+grain[(index+4)&16383]*.022
      const skew=grain[(index+5)&16383]*.043
      const light=s[A+3]+grain[(index+3)&16383]*.86
      const x=X+p*bx+q*cx,y=Y+p*by+q*cy
      const dx=(nx*l+skew*ny)*scale,dy=(ny*l-skew*nx)*scale
      for(let j=1;j<=3;j++){
        const pos=((x+dx*j/3+.5)|0)+((y+dy*j/3+.5)|0)*size
        // A grazing facet inside the silhouette must not draw a stripe
        // of high-contrast fibers across the smooth face.
        if(depth[pos]!==-1000)continue
        const h=pos*4
        pixels[h]=light*.66-31+Math.max(0,light-153)*.58
        pixels[h+1]=light
        pixels[h+2]=light*.94+79
        pixels[h+3]=Math.max(pixels[h+3],268-j*52)
      }
    }
  }
}

// Convex and concave pieces use the same depth test. Draw an orthographic
// triangle as horizontal spans, stepping the material coordinates in X.
function raster(state,mesh){
  const {pixels,depth,size,nap}=state
  const {screen:s,faces,kind}=mesh
  for(let i=0;i<faces.length;i+=3){
    let a=faces[i]*6,b=faces[i+1]*6,c=faces[i+2]*6
    const ax=s[a],ay=s[a+1]
    const dx=s[b]-ax,dy=s[b+1]-ay,ex=s[c]-ax,ey=s[c+1]-ay
    const area=dx*ey-dy*ex
    if(area<=.0001)continue
    const z=s[a+2],l=s[a+3],u=s[a+4],v=s[a+5]
    const Z=s[b+2]-z,L=s[b+3]-l,V=s[b+5]-v
    const zz=s[c+2]-z,ll=s[c+3]-l,vv=s[c+5]-v
    let U=s[b+4]-u,uu=s[c+4]-u
    if(Math.abs(U)>384)U-=Math.sign(U)*768
    if(Math.abs(uu)>384)uu-=Math.sign(uu)*768
    const t=ey/area,h=-dy/area,r=-ex/area,q=dx/area
    const dz=Z*t+zz*h,dl=L*t+ll*h,du=U*t+uu*h,dv=V*t+vv*h
    if(s[b+1]<s[a+1]){const k=a;a=b;b=k}
    if(s[c+1]<s[b+1]){const k=c;c=b;b=k}
    if(s[b+1]<s[a+1]){const k=a;a=b;b=k}
    const low=s[a+1],mid=s[b+1],high=s[c+1]
    const y0=Math.max(0,Math.ceil(low)),y1=Math.min(size,Math.ceil(high))
    if(y0>=y1)continue
    const slope=(s[c]-s[a])/(high-low)
    const top=(s[b]-s[a])/(mid-low||1)
    const bottom=(s[c]-s[b])/(high-mid||1)
    for(let row=y0;row<y1;row++){
      const A=s[a]+slope*(row-low)
      const B=row<mid?s[a]+top*(row-low):s[b]+bottom*(row-mid)
      const x0=Math.max(0,Math.ceil(Math.min(A,B))),x1=Math.min(size,Math.ceil(Math.max(A,B)))
      if(x0>=x1)continue
      const p=(x0-ax)*t+(row-ay)*r,k=(x0-ax)*h+(row-ay)*q
      let D=z+Z*p+zz*k,light=l+L*p+ll*k,S=u+U*p+uu*k,T=v+V*p+vv*k
      for(let index=row*size+x0,end=row*size+x1;index<end;index++,D+=dz,light+=dl,S+=du,T+=dv){
        if(depth[index]>=D)continue
        depth[index]=D
        const j=index*4
        if(kind===wool){
          const X=Math.floor(S),Y=Math.floor(T),fx=S-X,fy=T-Y
          const a=X&127,b=(X+1)&127,c=(Y&127)<<7,d=((Y+1)&127)<<7
          const fleck=(nap[c+a]*(1-fx)+nap[c+b]*fx)*(1-fy)+(nap[d+a]*(1-fx)+nap[d+b]*fx)*fy
          pixels[j]=light*.66-31+Math.max(0,light-153)*.58+fleck
          pixels[j+1]=light+fleck
          pixels[j+2]=light*.94+79+fleck
        }else{
          pixels[j]=light
          pixels[j+1]=light+(kind===bead?5:2)
          pixels[j+2]=light+(kind===bead?9:4)
        }
        pixels[j+3]=255
      }
    }
  }
}

export function sculpt(plane=document.createElement('canvas')){
  const body=surface(wool,rim(plush,7),101,97,50,32)
  const cap=surface(felt,rim(beret,9),84,45,32,24)
  const stem=surface(pin,oval(3.7,6.6,16).map((v,i)=>v+(i%2?22.8:87)),87,22.8,3.4,12)
  const eye=surface(bead,oval(4.32,6.19,28),0,0,2.2,20)
  const ctx=plane.getContext('2d')
  const state={size:0,...pile()}
  let last
  return function draw(target,{angle,tilt=0,height=0,gaze=0,pitch=0,blink=1,lag=0,scale=2}){
    const size=scale*160
    // Holding a pose keeps the page's canvas transforms (breathing and
    // bounce) alive. Redraw the solid on every yaw change, or once the
    // cap or face has drifted by a tenth of a model unit since painting.
    if(last&&angle===last.angle&&state.size===size&&
      66*Math.abs(tilt-last.tilt)+Math.abs(height-last.height)+85*Math.abs(lag-last.lag)<.1&&
      Math.abs(gaze-last.gaze)+Math.abs(pitch-last.pitch)+6*Math.abs(blink-last.blink)<.1){
      target.drawImage(plane,21,0,160,160)
      return
    }
    last={angle,tilt,height,gaze,pitch,blink,lag}
    if(state.size!==size){
      plane.width=plane.height=state.size=size
      state.image=ctx.createImageData(size,size)
      state.pixels=state.image.data
      state.depth=new Float32Array(size*size)
    }
    state.pixels.fill(0)
    state.depth.fill(-1000)
    project(body,scale,angle,gaze,pitch,0,blink)
    raster(state,body)
    fluff(state,body,angle,scale)
    for(const x of [87.6,113.9]){
      const eyeX=x+gaze,eyeY=80.4+pitch
      const hit=contact(body,eyeX,eyeY)
      project(eye,scale,angle,eyeX,eyeY,hit.z+.02,blink,0,hit.sx,hit.sy)
      raster(state,eye)
    }
    for(const part of [cap,stem]){
      project(part,scale,angle+lag,88,51,part===stem?4.2:7.6,1,tilt)
      const s=part.screen
      for(let k=1;k<s.length;k+=6)s[k]+=scale*height
      raster(state,part)
    }
    ctx.putImageData(state.image,0,0)
    target.drawImage(plane,21,0,160,160)
  }
}
