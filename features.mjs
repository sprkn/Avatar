import {head,sm} from './sculpt.mjs'
import {Vector3} from 'three'

// Sample the front zero crossing, then drape a closed, shallow lens over it.
// A rolled perimeter lets even the fine strokes survive grazing views.
function project(x,y){
  let a=.08,b=.37
  for(let i=0;i<24;i++){
    const z=(a+b)/2
    if(head(x,y,z)<0)a=z
    else b=z
  }
  return b
}
function lens(outline,height,depth,base=0,button=false){
  const p=[],f=[],normals=[],disc=[],n=outline.length
  const lift=(x,y,z)=>typeof height==='function'?height(x,y)*z:z*height
  const ring=(r,fraction)=>{
    for(const [x,y] of outline){
      const [u,v]=depth(x*r,y*r)
      disc.push(x*r,y*r)
      const surface=project(u,v),z=fraction===null?-.0018:base+lift(u,v,fraction)
      const round=button?(.313-.34*(v-.64)-surface)*Math.min(1,Math.max(0,z/height)*2):0
      p.push(u,v,surface+z+round)
    }
  }
  const cap=z=>{const [x,y]=depth(0,0);disc.push(0,0);p.push(x,y,(button&&z>0?.313:project(x,y))+z)}
  cap(lift(...depth(0,0),1)+base)
  for(let j=1;j<=14;j++){
    const t=j*Math.PI/24
    ring(Math.sin(t),Math.cos(t))
  }
  ring(.8,null)
  cap(-.002)
  const end=p.length/3-1
  for(let i=0;i<n;i++){
    const a=i+1,b=(i+1)%n+1
    f.push(0,a,b)
    for(let k=0;k<14*n;k+=n)f.push(a+k,a+k+n,b+k,b+k,a+k+n,b+k+n)
    f.push(end,b+14*n,a+14*n)
  }
  const vs=Array.from({length:p.length/3},(_,i)=>new Vector3().fromArray(p,i*3))
  const ns=vs.map(()=>new Vector3())
  for(let i=0;i<f.length;i+=3){
    const [a,b,c]=f.slice(i,i+3)
    const norm=vs[b].clone().sub(vs[a]).cross(vs[c].clone().sub(vs[a]))
    for(const j of [a,b,c])ns[j].add(norm)
  }
  for(const v of ns)normals.push(...v.normalize().toArray())
  return {p,f,normals,disc}
}
function ellipse(rx,ry,flat=false){
  return Array.from({length:80},(_,i)=>{
    const a=i*Math.PI/40,x=Math.cos(a),y=Math.sin(a)
    return [x*rx,flat?(y>0?y*.002:y*ry*(1+.18*x*x)):y*ry]
  })
}
function line(w,r){
  let a=[]
  for(let s of [1,-1]){
    for(let j=0;j<16;j++){
      const t=(j/16-.5)*Math.PI
      a.push([s*(w/2-r+r*Math.cos(t)),s*r*Math.sin(t)])
    }
    for(let j=0;j<40;j++)a.push([s*(w/2-r)*(1-j/20),s*r])
  }
  return a
}
// Facial expressions. Each is a blend shape: the same lens, draped over the
// head in another place, so lids and lips slide along the skin.
export const eyeShapes=['blink','look','raise','angry','joy','open'],mouthShapes=['aa','oh','ee','smirk','laugh','smile']
const none={}
function eye(id,s,e){
  const {blink=0,look=0,raise=0,angry=0,joy=0,open:wide=0}=e,shut=Math.min(1,blink+joy)
  // Height of the lid line: a closed eye hangs in a soft downward arc.
  const lidY=x=>{
    const u=Math.min(1,Math.abs(s*x-.139)/.068)
    return .68+.009*raise-blink*(.019+.017*(1-u*u))-angry*.016*(1-(s*x-.071)/.136)+angry*.004+joy*(.026*(1-u*u)-.024)+wide*(.004+.018*(1-Math.min(1,Math.abs(s*x-.114)/.085)**2))
  }
  const open=1-.97*shut
  const eyeDepth=(x,y)=>(.024-.009*sm(.63,.678,y))*(1-.75*shut)
  const lidDepth=x=>.015+.007*sm(.12,.166,Math.abs(x))
  return {
    Eye:lens(ellipse(.035,.052,true),eyeDepth,(x,y)=>{
      const X=s*.112+x*(1+.05*raise-.1*shut+.08*wide)+.013*look
      return [X,lidY(X)-.001*(1-shut)+y*open*(1+.10*raise+.34*wide)]
    }),
    Lid:lens(line(.136,.0062),lidDepth,(x,y)=>[s*(.139-.008*joy-.012*wide)+x*(1-.12*joy-.18*wide),lidY(s*(.139-.008*joy-.012*wide)+x*(1-.12*joy-.18*wide))+y*(1+.25*blink+.45*joy)],.00045),
    Brow:lens(ellipse(.053,.0345),.012,(x,y)=>{
      const a=.21-.30*angry+.10*raise
      const k=s*a
      return [s*(.102-.006*angry)+x*.978-y*k,.757+.024*raise-.013*angry-.005*blink+.008*joy+y*.978*(1+.05*raise-.06*angry)+x*k*(1)]
    })
  }
}
const lips=e=>{
  // half width, drop of the corners, lift, opening, roundness of the jaw, skew
  const rest=[.0345,.0125,0,.0016,.9,0]
  const shape={aa:[.0455,.0065,.005,.066,.88,0],oh:[.0245,.0190,.006,.052,1,0],
    ee:[.0520,.0005,.002,.026,.85,0],smirk:[.0430,-.0075,-.004,.0016,.9,.011],
    laugh:[.0560,-.0060,.002,.086,.80,0],smile:[.0460,-.0110,-.006,.0016,.9,0]}
  const c=rest.slice()
  for(const [k,w] of Object.entries(e))shape[k].forEach((v,i)=>{c[i]+=w*(v-rest[i])})
  return c
}
function mouth(e){
  const [w,drop,lift,open,round,skew]=lips(e)
  const top=x=>{const u=Math.max(-1,Math.min(1,x/w));return .59+lift-drop*u*u+skew*u}
  return {
    Mouth:lens(line(.069,.0035),.0062,(x,y)=>{const X=x*w/.0345;return [X,top(X)+y]},.0004),
    MouthOpen:lens(ellipse(1,1),.0034,(x,y)=>{
      const s=Math.sqrt(Math.max(1e-6,1-x*x)),t=Math.max(-1,Math.min(1,y/s))
      return [w*.96*x,top(w*.96*x)-open*s**round*(1-t)/2]
    })
  }
}
function tongue(geo){
  const rgb=[],dark=[126,38,26],deep=[92,24,18],pink=[240,122,98]
  for(let i=0;i<geo.disc.length;i+=2){
    const x=geo.disc[i],y=geo.disc[i+1]
    const t=sm(1.06,.94,Math.hypot(x/.74,(y+.86)/.80))
    const lit=sm(-.2,-.9,y)
    rgb.push([0,1,2].map(k=>{
      const back=deep[k]+(dark[k]-deep[k])*sm(.9,-.2,y)
      return back+(pink[k]-14*(1-lit)-back)*t
    }))
  }
  return rgb
}
// With `live`, every part also carries its blend shapes.
export function features(add,live=false){
  const morph=(make,names,part)=>{
    const base=make(none)[part]
    if(live)base.targets=names.map(name=>{
      const {p}=make({[name]:1})[part]
      return {name,delta:p.map((v,i)=>v-base.p[i])}
    })
    return base
  }
  const dark=[90,30,16]
  for(const s of [1,-1]){
    const id=s>0?'L':'R',make=e=>eye(id,s,e)
    add('Eye'+id,morph(make,eyeShapes,'Eye'),dark)
    add('Lid'+id,morph(make,eyeShapes,'Lid'),dark)
    add('Brow'+id,morph(make,eyeShapes,'Brow'),[255,222,170])
  }
  add('Nose',lens(ellipse(.029,.0165),.021,(x,y)=>[x,.64+y],0,true),[103,34,17])
  if(live){
    const inside=morph(mouth,mouthShapes,'MouthOpen')
    add('MouthOpen',inside,tongue(inside))
    add('Mouth',morph(mouth,mouthShapes,'Mouth'),[110,37,17])
  }else add('Mouth',lens(line(.069,.0035),.005,(x,y)=>[x,.59+y-.046+Math.sqrt(.046**2-x*x)]),[110,37,17])
}
