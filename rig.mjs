import {Vector3,Matrix4} from 'three'
import {sm,sleeve,trunk,tailWeight} from './sculpt.mjs'
export const bones=[]
function joint(name,parent,x,y,z){
  const prev=bones.find(b=>b.name===parent)
  const point=new Vector3(x,y,z)
  const local=point.clone().sub(prev?.point||new Vector3())
  const inv=new Matrix4().makeTranslation(-x,-y,-z)
  bones.push({name,parent,point,local,inv})
}
joint('hips',null,0,.14,0)
joint('spine','hips',0,.215,0)
joint('neck','spine',0,.376,0)
joint('head','neck',0,.43,0)
joint('tail','hips',0,.16,-.18)
for(let s of [1,-1]){
  const id=s>0?'L':'R'
  joint('ear'+id,'head',s*.154,.802,-.095)
  joint('leg'+id,'hips',s*.118,.144,-.01)
  joint('foot'+id,'leg'+id,s*.12,.05,-.01)
  joint('shoulder'+id,'spine',s*.089,.338,.028)
  joint('upperArm'+id,'shoulder'+id,s*.188,.338,.028)
  joint('lowerArm'+id,'upperArm'+id,s*.27,.338,.028)
  joint('paw'+id,'lowerArm'+id,s*.352,.338,.028)
}
function weights(name,x,y,z){
  const u=Math.abs(x), id=x>0?'L':'R'
  if(name==='Head'){
    const a=sm(.756,.925,y)*sm(.05,.122,u)*sm(.135,.005,z)
    return {head:1-a,['ear'+id]:a}
  }
  if(name!=='Body'){
    if(name==='Scarf'){
      const k=sm(.32,.42,y)*.58
      return {spine:1-k,neck:k}
    }
    return {head:1}
  }
  const tail=tailWeight(x,y,z)
  const leg=sm(.181,.045,y)*sm(.014,.088,u)
  const foot=sm(.085,.027,y)
  const spine=sm(.16,.31,y),neck=.58*sm(.343,.454,y)
  // Behind the rump the cone can be nearer than the trunk. Keep the
  // sleeve weights local to the shoulder so arm motion cannot pull the curl.
  const arm=sm(-.17,-.09,z)*sm(.14,.259,u)*sm(.058,-.063,sleeve(x,y,z)-trunk(x,y,z))
  const upper=sm(.147,.239,u),lower=sm(.216,.323,u),paw=sm(.315,.384,u)
  const core=(1-arm)*(1-tail)*(1-leg)
  return {hips:core*(1-spine),spine:core*spine*(1-neck),neck:core*neck,tail,
    ['leg'+id]:leg*(1-foot)*(1-tail),['foot'+id]:leg*foot*(1-tail),
    ['shoulder'+id]:arm*(1-upper),['upperArm'+id]:arm*upper*(1-lower),
    ['lowerArm'+id]:arm*lower*(1-paw),['paw'+id]:arm*paw}
}
export function skin(name,p){
  const joints=[],values=[]
  for(let i=0;i<p.length;i+=3){
    const w=weights(name,p[i],p[i+1],p[i+2])
    const sorted=Object.entries(w).filter(a=>a[1]>0).sort((a,b)=>b[1]-a[1]).slice(0,4)
    let total=sorted.reduce((a,b)=>a+b[1],0),sum=0,last=0
    for(let k=0;k<4;k++){
      const [n,v]=sorted[k]||['hips',0]
      sum+=v/total
      joints.push(bones.findIndex(b=>b.name===n))
      values.push(Math.round(sum*255)-last);last=Math.round(sum*255)
    }
  }
  return {joints,values}
}
