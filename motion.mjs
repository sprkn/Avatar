// Poses are written as sparse keys; every channel then runs through its own
// damped spring, so parts start, overshoot and settle at different moments
// instead of moving as one block. Each clip is a loop.
import {Euler,Matrix4,Quaternion,Vector3} from 'three'
import {bones} from './rig.mjs'
import {eyeShapes,mouthShapes} from './features.mjs'
import * as clips from './clips.mjs'
export {clips}
export const fps=60
let duration,clip

const TAU=2*Math.PI
const wrap=t=>((t%duration)+duration)%duration
// Looping monotone cubic: no overshoot between keys, flat where a pose holds.
function track(keys){
  const k=[...keys].sort((a,b)=>a[0]-b[0]),n=k.length
  if(n===1)return()=>k[0][1]
  const at=i=>{const j=((i%n)+n)%n;return[k[j][0]+duration*Math.floor(i/n),k[j][1]]}
  const slope=i=>(at(i+1)[1]-at(i)[1])/(at(i+1)[0]-at(i)[0])
  const tangent=i=>{const a=slope(i-1),b=slope(i);return a*b<=0?0:2*a*b/(a+b)}
  return time=>{
    let t=wrap(time)
    if(t<k[0][0])t+=duration
    let i=n-1
    while(k[i][0]>t)i--
    const[t0,a]=at(i),[t1,b]=at(i+1),h=t1-t0,u=(t-t0)/h,v=1-u
    return a*(1+2*u)*v*v+tangent(i)*h*u*v*v+b*u*u*(3-2*u)-tangent(i+1)*h*u*u*v
  }
}
// frequency, damping, and how much of the spring's lag to give back (beats
// must land on the syllable, loose parts are allowed to be late).
const feel={
  hipX:[1.3,1,1],hipY:[2.6,.62,1],hipTurn:[1.3,.9,1],hipTilt:[1.4,.9,1],
  lean:[1.8,.75,1],turn:[1.7,.8,1],tilt:[1.6,.8,1],
  nod:[2.6,.68,1],look:[2.0,.78,1],cock:[1.9,.72,1],
  down:[2.5,.68,1],fwd:[2.4,.70,.9],in:[2.3,.64,.65],up:[2.3,.60,.65],paw:[2.0,.55,.4],
  open:[3.5,.9,1],long:[2.4,.8,1],flopL:[2.2,.5,.8],flopR:[2.2,.5,.8],stepL:[5,.9,1],stepR:[5,.9,1],joyL:[4.5,1,1],joyR:[4.5,1,1],laugh:[4,.9,1],smile:[2.5,1,1],squash:[3.2,.5,1],
  brow:[3.6,.8,1],angry:[3,.9,1],eyes:[5,.95,1],lid:[4,1,1],smirk:[3,1,1]
}
const bump=(t,before,after)=>{
  const u=t<0?-t/(before*1.7):t/(after*1.5)
  return u>=1?0:(1-u*u)**2*(1+.4*u*u)/(1)
}
const viseme=(t,shape)=>{
  let keep=1
  for(const[c,s,a,b,d]of clip.speech)if(s===shape)keep*=1-Math.min(.97,a*bump(wrap(t-c+duration/2)-duration/2,b,d))
  return 1-keep
}
const blink=t=>{
  let v=0
  for(const[c,open]of clip.blinks){
    const d=wrap(t-c+duration/2)-duration/2
    const u=d<0?1+d/.085:d<.03?1:1-(d-.03)/open
    if(u>0)v=Math.max(v,u*u*(3-2*u))
  }
  return v
}
// Slow drifts with whole periods per loop: nothing is ever frozen.
const drift=(t,seed,size)=>size*(.55*Math.sin(TAU*3*t/duration+seed)+.3*Math.sin(TAU*5*t/duration+seed*2.3)+.15*Math.sin(TAU*8*t/duration+seed*4.1))

// Second-order response, integrated over three loops so the ends meet.
function respond(target,[f,z,lead]){
  const sub=8,dt=1/(fps*sub),n=duration*fps,w=TAU*f,ahead=lead*2*z/w
  const out=new Float64Array(n)
  let y=target(0),v=0
  for(let pass=0;pass<3;pass++)for(let i=0;i<n;i++){
    out[i]=y
    for(let k=0;k<sub;k++){
      v+=dt*(w*w*(target(i/fps+k*dt+ahead)-y)-2*z*w*v)
      y+=dt*v
    }
  }
  return out
}
// A hop: parabolic flight, with the feet a moment behind the body.
const hop=(t,lag=0)=>{
  let y=0
  for(const[start,air,height]of clip.hops||[]){
    const u=(wrap(t-lag-start+duration/2)-duration/2)/air
    if(u>0&&u<1)y+=height*4*u*(1-u)
  }
  return y
}
// Laughter: each "ha" is a quick push that dies away before the next.
const giggle=t=>{
  let v=0
  for(const[c,a]of clip.ha||[]){
    const d=wrap(t-c+duration/2)-duration/2
    v+=a*bump(d,.055,.085)
  }
  return v
}
// Anything a clip leaves out rests here: arms down, everything else still.
const blank={}
for(const name of 'hipX hipY hipTurn hipTilt lean turn tilt nod look cock browL browR angry eyes smirk squash joyL joyR laugh smile stepL stepR flopL flopR open Rlong Llong'.split(' '))blank[name]=[[0,0]]
for(const side of 'RL')Object.assign(blank,{[side+'down']:[[0,.95]],[side+'fwd']:[[0,.18]],[side+'in']:[[0,.12]],[side+'up']:[[0,.06]],[side+'paw']:[[0,0]]})
function simulate(){
  const c={},n=duration*fps
  const kind=name=>name.startsWith('brow')?'brow':/^[RL]/.test(name)?name.slice(1):name==='eyes'?'eyes':name
  for(const[name,list]of Object.entries({...blank,...clip.keys}))c[name]=respond(track(list),feel[kind(name)]||feel[name])
  const read=(a,t)=>{const x=wrap(t)*fps,i=Math.floor(x),u=x-i;return a[i%n]*(1-u)+a[(i+1)%n]*u}
  const rate=(a,t)=>(read(a,t+.02)-read(a,t-.02))/.04
  c.ha=respond(giggle,[7,.8,1])
  c.hop=Float64Array.from({length:n},(_,i)=>hop(i/fps))
  // Ears trail the skull like soft flaps, and prick up when it listens.
  const perk=track(clip.perk),twitch=side=>t=>clip.flicks[side].reduce((v,at)=>v+flick(t,at),0)
  for(const[side,s]of[['L',1],['R',-1]]){
    c['ear'+side]=respond(t=>s*.10*rate(c.look,t)-.10*rate(c.cock,t)-s*perk(t)+s*read(c['flop'+side],t)+twitch(side)(t),[2.7,.34,.2])
    c['earPitch'+side]=respond(t=>-.11*rate(c.nod,t)-.9*rate(c.hipY,t)-.16*rate(c.hop,t)-.05*read(c.ha,t),[2.9,.30,.2])
  }
  // The tail counter-swings, and gives two annoyed flicks during the huff.
  const temper=track(clip.temper)
  c.tailTurn=respond(t=>temper(t)*Math.sin(TAU*t*(clip.wag/duration))-.35*rate(c.hipTurn,t)-.12*rate(c.turn,t),clip.wagFeel)
  c.tailLift=respond(t=>-1.4*rate(c.hipY,t)-.10*rate(c.hop,t)+.4*(read(c.lean,t))+.02*Math.sin(TAU*t*(5/duration)),[2.3,.42,.4])
  return c
}
const flick=(t,c)=>{const d=wrap(t-c+duration/2)-duration/2;return Math.abs(d)<.2?.20*Math.sin(Math.PI*d/.2)*Math.cos(Math.PI*d/.4):0}

const q=(x,y,z)=>new Quaternion().setFromEuler(new Euler(x,y,z,'YXZ'))
export function pose(c,i){
  const t=i/fps,v=n=>c[n][i],b={}
  const breath=Math.sin(TAU*t*(clip.breaths/duration)-.6)
  const ha=v('ha'),mirth=v('laugh'),loud=Math.min(1,viseme(t,'aa')*.7+viseme(t,'oh')*.5+mirth*(.35+.5*ha))
  b.hips={p:[v('hipX')+drift(t,1,.0015),v('hipY')+.0012*breath+.007*ha+v('hop'),0],r:q(.12*v('lean'),v('hipTurn')+drift(t,2,.006),v('hipTilt'))}
  const puff=.013*breath+.010*ha,q1=v('squash')
  b.spine={r:q(.88*v('lean')-.012*breath-.022*ha,v('turn')+drift(t,3,.010),v('tilt')-.6*v('hipTilt')),s:[(1+puff)*(1-.5*q1),(1+.5*puff)*(1+q1),(1+1.5*puff)*(1-.5*q1)]}
  const un=b.spine.s.map(v=>1/v)
  const ease=.35
  b.neck={r:q(ease*v('nod')-.5*v('lean'),ease*v('look'),.15*v('cock')),s:un}
  // Cheeks stretch a touch with an open mouth, and squash on hard nods.
  const stretch=.016*loud+.45*q1-.028*Math.max(-1,Math.min(1,(c.nod[(i+2)%c.nod.length]-c.nod[(i-2+c.nod.length)%c.nod.length])*3))
  b.head={r:q((1-ease)*v('nod')+drift(t,4,.010)+.006*breath-.02*loud+.045*ha,(1-ease)*v('look')+drift(t,5,.016),(1-.15)*v('cock')+drift(t,6,.010)),
    s:[1-.45*stretch,1+stretch,1-.45*stretch]}
  for(const[side,s]of[['L',1],['R',-1]]){
    b['ear'+side]={r:q(v('earPitch'+side),0,v('ear'+side))}
    const a=n=>v(side+n),e=(n,k)=>drift(t,n+(s>0?0:3.7),k)
    const down=a('down')-.022*breath+e(7,.018)-.05*ha,fwd=a('fwd')+e(8,.022)
    b['shoulder'+side]={r:new Quaternion().setFromEuler(new Euler(0,-s*.28*fwd,-s*.33*down)),s:un}
    b['upperArm'+side]={r:new Quaternion().setFromEuler(new Euler(0,-s*.72*fwd,-s*.67*down)),s:[1+v(side+'long'),1,1]}
    b['lowerArm'+side]={r:new Quaternion().setFromEuler(new Euler(0,-s*(a('in')+e(9,.02)),s*(a('up')+e(10,.02)+.07*ha)))}
    b['paw'+side]={r:new Quaternion().setFromEuler(new Euler(0,-s*.15*a('in'),s*(a('paw')+e(11,.03))))}
  }
  const swing=clip.roll
  b.tail={r:q(v('tailLift'),(1-swing)*v('tailTurn'),(.35+.65*swing)*v('tailTurn'))}
  const shut=blink(t),R=Math.max(shut,track(clip.closedR)(t)),L=Math.max(shut,track(clip.closedL)(t))
  const upper=(side,lid)=>{
    const joy=Math.max(0,Math.min(1,v('joy'+side)));lid*=1-joy
    const raise=v('brow'+side)+.12*loud
    return{blink:lid,look:v('eyes')*(1-lid)*(1-joy)+drift(t,12,.05),raise:raise*(1-.5*lid),angry:v('angry')*(1-.45*lid),joy,open:v('open')*(1-lid)*(1-joy)}
  }
  const aa=viseme(t,'aa'),oh=viseme(t,'oh'),ee=viseme(t,'ee'),sum=Math.max(1,aa+oh+ee)
  const talkOpen=Math.min(1,aa+oh+ee),grin=Math.max(0,mirth)*(.60+.45*Math.min(1.1,ha))*(1-.8*talkOpen)
  return{bones:b,foot:{L:hop(t,.03)+v('stepL'),R:hop(t,.015)+v('stepR')},face:{L:upper('L',L),R:upper('R',R),mouth:{aa:aa/sum,oh:oh/sum,ee:ee/sum,smirk:v('smirk'),laugh:grin,smile:v('smile')*(1-Math.min(1,talkOpen+grin))}}}
}
// Plant the feet: undo what the hips did to each leg, half way at the knee.
function plant(b,lift){
  const bind=n=>bones.find(j=>j.name===n)
  const hips=new Matrix4().compose(bind('hips').local.clone().add(new Vector3(...b.hips.p)),b.hips.r,new Vector3(1,1,1))
  const inv=hips.clone().invert(),one=new Vector3(1,1,1)
  for(const side of['L','R']){
    const leg=bind('leg'+side),foot=bind('foot'+side)
    // A lifted foot swings back a little, like a kick.
    const up=new Vector3(0,lift[side],-.35*lift[side]),kick=new Quaternion().setFromEuler(new Euler(2*lift[side],0,0))
    const carried=leg.local.clone().applyMatrix4(hips)
    const at=leg.point.clone().add(up).lerp(carried,.5),turn=b.hips.r.clone().slerp(kick,.5)
    const world=new Matrix4().compose(at,turn,one)
    const local=inv.clone().multiply(world)
    const r=new Quaternion(),p=new Vector3(),s=new Vector3()
    local.decompose(p,r,s);b['leg'+side]={p:p.clone().sub(leg.local).toArray(),r:r.clone()}
    new Matrix4().compose(foot.point.clone().add(up),kick,one).premultiply(world.invert()).decompose(p,r,s)
    b['foot'+side]={p:p.clone().sub(foot.local).toArray(),r:r.clone()}
  }
}
export function frames(def){
  clip=def;duration=def.duration
  const c=simulate(),n=duration*fps
  return Array.from({length:n+1},(_,i)=>{const f=pose(c,i%n);plant(f.bones,f.foot);return f})
}
export function bake(def,nodes,acc){
  const all=frames(def),clip={name:def.name,samplers:[],channels:[]}
  const input=acc(all.map((_,i)=>i/fps),1,{bounds:true})
  const put=(node,path,data,size)=>{
    clip.channels.push({sampler:clip.samplers.push({input,output:acc(data,size,{normalized:data instanceof Int16Array}),interpolation:'LINEAR'})-1,target:{node,path}})
  }
  const find=name=>nodes.findIndex(n=>n.name===name)
  for(const bone of bones){
    if(!all[0].bones[bone.name])continue
    const list=all.map(f=>f.bones[bone.name]),node=find(bone.name)
    let last
    put(node,'rotation',Int16Array.from(list.flatMap(({r})=>{
      if(last&&last.dot(r)<0)r=new Quaternion(-r.x,-r.y,-r.z,-r.w)
      last=r
      return[r.x,r.y,r.z,r.w].map(v=>Math.round(32767*v))
    })),4)
    if(list[0].p)put(node,'translation',list.flatMap(({p})=>bone.local.toArray().map((v,k)=>v+p[k])),3)
    if(list[0].s)put(node,'scale',list.flatMap(({s})=>s),3)
  }
  for(const part of['Eye','Lid','Brow'])for(const side of['L','R'])
    put(find(part+side),'weights',all.flatMap(({face})=>eyeShapes.map(k=>face[side][k]||0)),1)
  for(const part of['Mouth','MouthOpen'])
    put(find(part),'weights',all.flatMap(({face})=>mouthShapes.map(k=>face.mouth[k]||0)),1)
  return clip
}
