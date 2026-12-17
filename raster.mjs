// Offline, orthographic z-buffer fallback for machines without WebGL.
import {partID,light,lightLength,illuminate} from './lighting.mjs'
import {readFileSync,writeFileSync} from 'node:fs'
import {crc32,deflateSync,inflateSync} from 'node:zlib'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {Matrix4,Vector3} from 'three'
const root=new URL('./',import.meta.url)
const read=path=>readFileSync(new URL(path,root))
function png(w,h,rgb,path){
  const int=i=>{let b=Buffer.alloc(4);b.writeUInt32BE(i);return b}
  const chunk=(type,data)=>{
    const b=Buffer.concat([Buffer.from(type),data])
    return Buffer.concat([int(data.length),b,int(crc32(b))])
  }
  const raw=Buffer.alloc(h*(3*w+1))
  for(let i=0;i<h;i++)raw.set(rgb.subarray(i*w*3,(i+1)*w*3),i*(3*w+1)+1)
  const data=Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',Buffer.concat([int(w),int(h),Buffer.from([8,2,0,0,0])])),chunk('IDAT',deflateSync(raw)),chunk('IEND',Buffer.alloc(0))])
  writeFileSync(new URL(path,root),data)
}
function reference(view){
  let b=read('refs/'+view+'.png'),w=b.readUInt32BE(16),h=b.readUInt32BE(20),parts=[]
  for(let i=8;i<b.length;){
    const n=b.readUInt32BE(i)
    if(b.toString('ascii',i+4,i+8)==='IDAT')parts.push(b.subarray(i+8,i+8+n))
    i+=12+n
  }
  let buf=inflateSync(Buffer.concat(parts)),rgb=Buffer.alloc(w*h*3)
  for(let y=0,i=0,j=0;y<h;y++){
    let t=buf[i++]
    for(let x=0;x<3*w;x++,i++,j++){
      let a=x>=3?rgb[j-3]:0,c=x>=3&&y?rgb[j-w*3-3]:0,u=y?rgb[j-w*3]:0
      let p=Math.abs(u-c),q=Math.abs(a-c),r=Math.abs(a+u-2*c)
      rgb[j]=buf[i]+[0,a,u,(a+u)>>1,p<=q&&p<=r?a:q<=r?u:c][t]
    }
  }
  return {w,h,rgb}
}
async function poseMeshes(pose){
  const data=read('out/shiba-'+pose+'.glb')
  const {scene}=await new GLTFLoader().parseAsync(data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength),'')
  if(pose==='tpose'&&process.env.ARM_TEST){
    for(const [id,s] of [['L',1],['R',-1]]){
      scene.getObjectByName('upperArm'+id).rotation.z=.35
      scene.getObjectByName('lowerArm'+id).rotation.y=-s*.35
    }
  }
  scene.updateMatrixWorld(true)
  const meshes=[]
  scene.traverse(o=>{
    if(!o.isMesh||process.env.NO_SCARF&&o.name==='Scarf')return
    const g=o.geometry,{position,normal,color,skinIndex,skinWeight}=g.attributes
    const pos=[],norm=[],rgb=[]
    const bones=o.skeleton?.bones.map((b,i)=>b.matrixWorld.clone().multiply(o.skeleton.boneInverses[i]))
    const m=new Matrix4(),n=new Vector3(),v=new Vector3()
    for(let i=0;i<position.count;i++){
      o.getVertexPosition(i,v)
      pos.push(v.x,v.y,v.z)
      m.elements.fill(0)
      if(bones)for(let j=0;j<4;j++){
        const wt=skinWeight.getComponent(i,j)
        if(!wt)continue
        const b=bones[skinIndex.getComponent(i,j)].elements
        for(let k=0;k<16;k++)m.elements[k]+=wt*b[k]
      }
      n.fromBufferAttribute(normal,i)
      if(bones)n.transformDirection(m)
      norm.push(n.x,n.y,n.z)
      for(let k=0;k<3;k++)rgb.push(color.getComponent(i,k))
    }
    meshes.push({name:o.name,bind:pose==="tpose",f:g.index.array,pos,norm,rgb,rim:g.attributes._rim?.array})
  })
  return meshes
}
function draw(meshes,angle,width,height,scale,cy,ss=2,shift=0){
  const w=width*ss,h=height*ss,s=scale*ss,rgba=new Uint8ClampedArray(4*w*h),meta=new Uint8ClampedArray(4*w*h),depth=new Float32Array(w*h).fill(-10)
  const co=Math.cos(angle*Math.PI/180),si=Math.sin(angle*Math.PI/180)
  const gamma=x=>1.055*x**(1/2.4)-.055
  for(let {name,f,pos:p,norm:n,rgb:c,bind,rim} of meshes){
    const part=partID(name)
    const xy=new Float64Array(p.length),nv=new Float32Array(p.length)
    for(let i=0;i<p.length;i+=3){
      xy[i]=w/2+ss*shift+s*(co*p[i]+si*p[i+2])-.5
      xy[i+1]=cy*ss+s*(.5-p[i+1])-.5
      xy[i+2]=-si*p[i]+co*p[i+2]
      nv[i]=co*n[i]+si*n[i+2];nv[i+1]=n[i+1];nv[i+2]=-si*n[i]+co*n[i+2]
    }
    for(let i=0;i<f.length;i+=3){
      let a=3*f[i],b=3*f[i+1],d=3*f[i+2]
      const ax=xy[a],ay=xy[a+1],bx=xy[b],by=xy[b+1],dx=xy[d],dy=xy[d+1]
      const det=(bx-ax)*(dy-ay)-(dx-ax)*(by-ay)
      if(det>=0)continue
      const x0=Math.max(0,Math.ceil(Math.min(ax,bx,dx))),x1=Math.min(w-1,Math.max(ax,bx,dx))
      const y0=Math.max(0,Math.ceil(Math.min(ay,by,dy))),y1=Math.min(h-1,Math.max(ay,by,dy))
      for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){
        const u=((x-ax)*(dy-ay)-(y-ay)*(dx-ax))/det,v=((y-ay)*(bx-ax)-(x-ax)*(by-ay))/det,t=1-u-v
        if(u<0||v<0||t<0)continue
        const j=x+y*w,z=t*xy[a+2]+u*xy[b+2]+v*xy[d+2]
        if(depth[j]>=z)continue
        depth[j]=z
        let nx=t*nv[a]+u*nv[b]+v*nv[d],ny=t*nv[a+1]+u*nv[b+1]+v*nv[d+1],nz=t*nv[a+2]+u*nv[b+2]+v*nv[d+2]
        const len=Math.sqrt(nx*nx+ny*ny+nz*nz)||1
        const wrap=.5+.5*(light[0]*nx+light[1]*ny+light[2]*nz)/(len*lightLength)
        for(let l=0;l<3;l++)rgba[4*j+l]=255*gamma(t*c[a+l]+u*c[b+l]+v*c[d+l])
        rgba[4*j+3]=255*wrap
        const dist=Math.round(2048*(3-z))
        const zBind=t*p[a+2]+u*p[b+2]+v*p[d+2]
        const height=t*p[a+1]+u*p[b+1]+v*p[d+1]
        const region=rim?(t*rim[a/3]+u*rim[b/3]+v*rim[d/3])/255:0
        let id=part===2&&zBind<-.135&&region>.5?3:part
        if(id===1&&region>.5)id=6
        if(id===2&&height>.2&&region>0)id=7
        meta[4*j]=8*Math.round(31*Math.min(1,Math.max(0,nz/len)))+id
        meta[4*j+1]=255*(id===3?Math.max(0,Math.min(1,2*region-1)):id===7?region:height)
        meta[4*j+2]=dist>>8;meta[4*j+3]=dist&255
      }
    }
  }
  illuminate(rgba,meta,w,h,s,w/2+ss*shift,cy*ss+.502*s,meshes[0].bind?Math.abs(si):0,co)
  const buf=new Uint8ClampedArray(3*w*h)
  for(let i=0;i<w*h;i++){
    buf[3*i]=rgba[4*i];buf[3*i+1]=rgba[4*i+1];buf[3*i+2]=rgba[4*i+2]
  }
  if(ss===1)return buf
  const out=new Uint8ClampedArray(width*height*3)
  for(let y=0;y<height;y++)for(let x=0;x<width;x++)for(let l=0;l<3;l++){
    const j=3*(x*2+y*2*w)+l
    out[3*(x+y*width)+l]=(buf[j]+buf[j+3]+buf[j+w*3]+buf[j+w*3+3])/4
  }
  // Match the viewer's slight optical softening at the output resolution.
  const tmp=new Uint8ClampedArray(out.length)
  const sigma=width*.00082
  const a=Math.exp(-.5/(sigma*sigma)),b=a**4,c=1+2*(a+b)
  for(let pass=0;pass<2;pass++){
    const input=pass?tmp:out,output=pass?out:tmp,s=pass?width*3:3
    output.set(input)
    for(let i=2*s;i<input.length-2*s;i++)
      output[i]=(input[i]+a*(input[i-s]+input[i+s])+b*(input[i-2*s]+input[i+2*s]))/c
  }
  return out
}
const views=['front','threequarter','side','back']
// Sheet crops, the matched crossed sculpt, and the T-pose for each view.
if(process.argv.includes('--sheet')){
  const n=495,w=3*n,strip=Buffer.alloc(w*4*n*3,255)
  const posed=await poseMeshes('crossed'),bind=await poseMeshes('tpose')
  for(const [i,view] of views.entries()){
    const ref=reference(view),offset=Math.floor((n-ref.w/2)/2)
    const shift=i===2?34:0
    const a=draw(posed,[13,34,78,180][i],n,n,460,243,2,shift)
    const b=draw(bind,[0,34,90,180][i],n,n,460,243,2,shift)
    for(let y=0;y<n;y++){
      const k=(n*i+y)*w*3
      for(let j=0;j<Math.floor(ref.w/2)*3;j++){
        const p=y*ref.w*6+Math.floor(j/3)*6+j%3
        strip[k+offset*3+j]=(ref.rgb[p]+ref.rgb[p+3]+ref.rgb[p+ref.w*3]+ref.rgb[p+ref.w*3+3])/4
      }
      strip.set(a.subarray(y*n*3,(y+1)*n*3),k+n*3)
      strip.set(b.subarray(y*n*3,(y+1)*n*3),k+n*6)
    }
  }
  png(w,n*4,strip,'renders/both-poses.png')
  process.exit(0)
}
if(process.argv.includes('--review')){
  const n=500,strip=Buffer.alloc(n*n*8*3)
  for(let j=0;j<2;j++){
    const meshes=await poseMeshes(j?'crossed':'tpose')
    for(const [i,a] of (j?[13,34,78,180]:[0,34,90,180]).entries()){
      const img=draw(meshes,a,n,n,n/1.105,n/2,2,i===2?30:0)
      for(let y=0;y<n;y++)strip.set(img.subarray(y*n*3,(y+1)*n*3),3*n*(4*(j*n+y)+i))
    }
  }
  png(n*4,n*2,strip,process.env.ARM_TEST?'renders/rig-check.png':'renders/review.png')
  process.exit(0)
}
const quick=process.argv.includes('--quick')
const W=1780,H=990,compare=Buffer.alloc(W*H*4*3,255)
for(const pose of quick?['crossed']:['tpose','crossed']){
  const meshes=await poseMeshes(pose)
  for(let [i,view] of views.entries()){
    if(!quick)png(1200,1200,draw(meshes,[0,34,90,180][i],1200,1200,1200/1.105,600),'renders/'+pose+'-'+view+'.png')
    if(pose==='crossed'){
      const ref=reference(view)
      const model=draw(meshes,[13,34,78,180][i],890,H,920,486,quick?1:2,view==="side"?68:0)
      for(let y=0;y<H;y++){
        const j=(i*H+y)*W
        compare.set(ref.rgb.subarray(y*ref.w*3,(y+1)*ref.w*3),3*(j+Math.floor((890-ref.w)/2)))
        compare.set(model.subarray(y*890*3,(y+1)*890*3),3*(j+890))
      }
    }
  }
}
png(W,H*4,compare,'renders/compare.png')
