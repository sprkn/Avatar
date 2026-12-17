// Both renderers supply the same two RGBA8 buffers. The first carries sRGB
// and diffuse light. The second carries part, bind height (coil mix on
// the tail, taper on paws) and 16-bit depth. Ear and paw IDs 6 and 7
// retain their parent material while marking local changes in the glow.
const patch=id=>id===7?2:id
const parent=id=>id===6?1:patch(id)
export const light=[-.22,.7,.8],lightLength=Math.hypot(...light)
export const partID=name=>({Head:1,Body:2,Scarf:4}[name]||5)
const softMax=(a,b)=>Math.max(a,b)+Math.max(0,12-Math.abs(a-b))**2/48
const clamp=t=>Math.max(0,Math.min(1,t))
const ease=x=>{const t=clamp(x);return t*t*(3-2*t)}
export const stops=[
  // Inward distance, green and blue at the cheek, ear and lower jaw.
  [0,255,251,255,251,255,251],[.004,250,219,248,215,250,214],
  [.008,244,199,242,189,249,196],[.012,237,187,232,174,244,189],
  [.02,226,164,216,148,237,180],[.03,214,142,199,122,227,164],
  [.04,205,129,190,107,220,151],[.06,189,106,174,84,207,131],
  [.08,180,94,165,74,199,120],[.12,169,79,158,64,189,107],
  [.2,160,67,154,61,178,93],[.3,156,63,154,59,176,91]
]
const ramp=new Float32Array(18006)
for(let i=0,j=1;i<=3000;i++){
  const d=i/10000
  while(d>stops[j][0])j++
  const a=stops[j-1],b=stops[j],t=(d-a[0])/(b[0]-a[0])
  for(let k=1;k<=6;k++)ramp[6*i+k-1]=a[k]+t*(b[k]-a[k])
}

// Two chamfer passes with diagonal neighbours. Distances to the background
// and to the foreground side of an occlusion are kept independent.
let outer,inner
function distances(m,w,h,scale,along,front){
  const n=w*h
  if(outer?.length!==n){outer=new Float32Array(n);inner=new Float32Array(n)}
  outer.fill(1e5);inner.fill(1e5)
  const forward=ease((front-.12)/.53),side=ease((front+.4)/.4)*(1-forward)
  const threshold=Math.max(.009,5/scale)*2048
  const steps=[-4,4,-4*w,4*w]
  for(let i=0;i<n;i++){
    const k=4*i,part=m[k]&7,id=parent(part)
    if(id<1||id>3)continue
    // For blended folds, grazing normals seed the *inner* field only.
    // Across a true occlusion the depth test below takes precedence.
    const z=m[k+2]*256+m[k+3],y=part===7?.34:m[k+1]/255
    const nz=(m[k]>>3)/31
    if(nz<.76){
      const strength=id===2?(.30+.70*ease((y-.14)/.095))*(1-ease((along-.76)/.22)*ease((y-.19)/.09)):id===3?.36:.26*ease((y-.71)/.06)
      if(strength>0)inner[i]=scale*(.001+.017*nz+.09*Math.max(0,nz-.52)-.011*Math.log(strength))
    }
    for(let a=0;a<4;a++){
      if((a===0&&i%w===0)||(a===1&&i%w===w-1))continue
      const j=k+steps[a]
      if(j<0||j>=m.length)continue
      const other=m[j]&7
      if(other===0)outer[i]=.5
      else if(other&&other!==5){
        if((part===1&&other===6)||(part===6&&other===1)){
          const strength=(part===1?forward:side*.62)*ease((y-.72)/.084)
          if(strength>0)inner[i]=Math.min(inner[i],.5-scale*.018*Math.log(strength))
        }
        const dz=m[j+2]*256+m[j+3]-z
        if(dz>threshold||other===4&&id===1){
          // Self-occlusion inside a coil gets a muted highlight. A tail
          // crossing the torso or head over cloth gets a brighter one.
          const roll=id===3&&other===3
          const amount=other===4&&id===1?1:ease((dz-threshold)/80)
          const penalty=(roll?.011:0)+.029*(1-amount)
          inner[i]=Math.min(inner[i],.5+scale*penalty)
        }
      }
    }
  }
  for(const dir of [1,-1]){
    const row=dir*w
    for(let i=dir===1?0:n-1;i>=0&&i<n;i+=dir){
      const part=patch(m[4*i]&7),id=parent(part)
      if(!id||id>3)continue
      const x=i%w,prev=i-dir,up=i-row
      if(!x||x===w-1||up<0||up>=n)continue
      outer[i]=Math.min(outer[i],outer[prev]+1,outer[up]+1,outer[up-1]+1.4142,outer[up+1]+1.4142)
      if(patch(m[4*prev]&7)===part)inner[i]=Math.min(inner[i],inner[prev]+1)
      if(patch(m[4*up]&7)===part)inner[i]=Math.min(inner[i],inner[up]+1)
      if(patch(m[4*(up-1)]&7)===part)inner[i]=Math.min(inner[i],inner[up-1]+1.4142)
      if(patch(m[4*(up+1)]&7)===part)inner[i]=Math.min(inner[i],inner[up+1]+1.4142)
    }
  }
}
// Sample the depth of neighbouring turns. A recessed point sees less
// light when the outer turn or the rounded tip rises above it.
function probes(scale){
  const samples=[]
  for(let ray=0;ray<16;ray++){
    const a=ray*Math.PI/8
    for(let r=.007;r<.05;r+=.006){
      samples.push(Math.round(Math.cos(a)*r*scale),Math.round(Math.sin(a)*r*scale),r*.9*2048,1-r*13)
    }
  }
  return new Float32Array(samples)
}
function shelter(m,i,w,h,samples){
  const k=4*i,z=m[k+2]*256+m[k+3],x=i%w,y=Math.floor(i/w)
  let sum=0
  const stride=samples.length/16
  for(let start=0;start<samples.length;start+=stride){
    let blocked=0
    for(let a=start;a<start+stride;a+=4){
      const u=x+samples[a],v=y+samples[a+1]
      if(u<0||u>=w||v<0||v>=h)break
      const j=4*(u+v*w)
      if((m[j]&7)!==3)break
      const depth=z-m[j+2]*256-m[j+3]
      blocked=Math.max(blocked,ease((depth-samples[a+2])/(.041*2048))*samples[a+3])
    }
    sum+=blocked
  }
  return ease(sum/6.67)
}
export function illuminate(rgb,m,w,h,scale,cx,ground,along,front){
  const samples=probes(scale)
  distances(m,w,h,scale,along,front)
  for(let i=0;i<w*h;i++){
    const k=4*i,part=m[k]&7,id=parent(part),y=m[k+1]/255,wrap=rgb[k+3]/255
    rgb[k+3]=255
    if(!id){
      const dy=(Math.floor(i/w)+.5-ground)/scale
      const glow=Math.abs(dy)<.07?.53*Math.exp(-23*((i%w+.5-cx)/scale)**2-20*(dy/.14)**2):0
      rgb[k]=255;rgb[k+1]=Math.round(255-94*glow);rgb[k+2]=Math.round(255-191*glow)
      continue
    }
    if(id===5)continue
    if(id===4){
      const t=ease((wrap-.41)*1.46+(rgb[k]-237)*.058)
      rgb[k]=Math.round(224+31*t);rgb[k+1]=Math.round(58+37*t);rgb[k+2]=Math.round(44+28*t)
      continue
    }
    const head=id===1,coil=id===3?ease(y):0
    const jaw=head?ease((.602-y)/.13):0,ear=head?ease((y-.6)/.13):0
    const small=head?ease((y-.882)/.091):part===7?y:id===2?ease((.135-y)/.076):0
    const width=1-.40*small
    const d=outer[i]/(scale*width)*(head?1+.18*jaw:1.9)
    const ix=6*Math.min(3000,Math.round(10000*d))
    let g=ramp[ix]*(1-ear-jaw)+ear*ramp[ix+2]+jaw*ramp[ix+4]
    let b=ramp[ix+1]*(1-ear-jaw)+ear*ramp[ix+3]+jaw*ramp[ix+5]
    const baseG=rgb[k+1],baseB=rgb[k+2],lit=(wrap-.8)*(head?3:21+42*coil)
    const keep=ease(d/.11)
    // Lift each channel by its remaining headroom. This keeps the soft
    // transition of the mask and the paw fades monotone along the rim.
    const contact=coil?coil*shelter(m,i,w,h,samples):0
    const coatG=baseG+lit-38*contact,coatB=baseB+lit-44*contact
    const glow=Math.exp(-d*(44-11*coil))
    const warmG=coatG+(255-coatG)*glow
    const warmB=coatB+(247-coatB)*glow
    // A smooth maximum preserves the mask without a contour inside its edge.
    g+=Math.min(0,coatG-157)*keep
    b+=Math.min(0,coatB-63)*keep
    g=warmG+(softMax(g,warmG)-warmG)*(1-coil)
    b=warmB+(softMax(b,warmB)-warmB)*(1-coil)
    let edge=inner[i]/scale
    if(edge<.05&&i>w&&i<w*h-w-1){
      let sum=2*edge,count=2
      for(let j=-1;j<=1;j++)for(let l=-1;l<=1;l++){
        const a=i+j*w+l
        if(patch(m[4*a]&7)===patch(part)){sum+=Math.min(edge+.009,inner[a]/scale);count++}
      }
      edge=sum/count
    }
    const crown=head?ease((y-.742)/.072)*ease((front+.4)/.4):0
    const overlap=(head?.56:.70+.2*coil)*Math.exp(-edge/(width*(head?.009+.009*crown:.012-.005*coil)))
    const r=254+(rgb[k]-254)*keep
    rgb[k]=Math.round(r+(255-r)*overlap)
    rgb[k+1]=Math.round(Math.min(255,g+Math.max(0,251-g)*overlap))
    rgb[k+2]=Math.round(Math.max(0,Math.min(255,b+Math.max(0,224-b)*overlap)))
  }
  return rgb
}
