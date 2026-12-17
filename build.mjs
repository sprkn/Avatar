import {writeFileSync,mkdirSync} from 'node:fs'
import {surface} from './surface.mjs'
import {features} from './features.mjs'
import * as shape from './sculpt.mjs'
import {skin,bones} from './rig.mjs'
import {bake,clips} from './motion.mjs'

const head=surface(shape.head,[-.38,.38,-.35,.38,1.02,.36],.0046)
const scarf=surface(shape.scarf,[-.26,.23,-.35,.26,.46,.26],.00295)
const only=process.argv[2]
// 'talk' is the T-pose rig with facial blend shapes and the baked speech clip.
for(const name of ['tpose','crossed','talk']){
  if(only&&only!==name)continue
  const crossed=name==='crossed',live=name==='talk'
  const nodes=crossed?[]:bones.map(b=>({name:b.name,translation:b.local.toArray()}))
  if(!crossed)bones.forEach((b,i)=>{
    if(b.parent)(nodes[bones.findIndex(j=>j.name===b.parent)].children??=[]).push(i)
  })
  const doc={asset:{version:'2.0',generator:'Shiba surface nets'},scene:0,scenes:[{nodes:crossed?[]:[0]}],nodes,
    extensionsUsed:['KHR_materials_sheen'],
    materials:[{name:'Apricot',pbrMetallicRoughness:{roughnessFactor:1,metallicFactor:0},
      extensions:{KHR_materials_sheen:{sheenColorFactor:[1,.89,.50],sheenRoughnessFactor:.56}}},
      {name:'Details',pbrMetallicRoughness:{roughnessFactor:1,metallicFactor:0}}],
    meshes:[],accessors:[],bufferViews:[]}
  let size=0
  const chunks=[]
  function view(array){
    let pad=(-array.byteLength)&3
    chunks.push(Buffer.from(array.buffer),Buffer.alloc(pad))
    const i=doc.bufferViews.push({buffer:0,byteOffset:size,byteLength:array.byteLength})-1
    size+=array.byteLength+pad
    return i
  }
  function acc(data,n=1,opts={}){
    const typed=Array.isArray(data)?new Float32Array(data):data
    const a={componentType:typed instanceof Int16Array?5122:typed instanceof Uint8Array?5121:typed instanceof Uint16Array?5123:typed instanceof Uint32Array?5125:5126,
      type:({1:'SCALAR',3:'VEC3',4:'VEC4',16:'MAT4'})[n],count:typed.length/n}
    if(opts.normalized)a.normalized=true
    if(opts.bounds){
      const lo=Array(n).fill(Infinity),hi=Array(n).fill(-Infinity)
      for(let j=0;j<typed.length;j++){
        const v=typed[j],k=j%n
        if(!Number.isFinite(v))throw Error('Invalid vertex')
        lo[k]=Math.min(lo[k],v);hi[k]=Math.max(hi[k],v)
      }
      a.min=lo;a.max=hi
    }
    a.bufferView=view(typed)
    return doc.accessors.push(a)-1
  }
  if(!crossed)doc.skins=[{name:'Shiba',skeleton:0,joints:bones.map((_,i)=>i),inverseBindMatrices:acc(bones.flatMap(b=>b.inv.toArray()),16)}]
  const linear=v=>Math.round(255*(v/255>.04045?((v/255+.055)/1.055)**2.4:v/3294.6))
  function add(name,geo,color){
    const {p,f,normals}=geo,count=p.length/3
    if(name==='Body'){
      let base=Infinity
      for(let j=1;j<p.length;j+=3)base=Math.min(base,p[j])
      for(let j=1;j<p.length;j+=3)p[j]-=base
    }
    const rgb=[]
    for(let i=0;i<p.length;i+=3){
      let c=Array.isArray(color[0])?color[i/3]:typeof color==='function'?color(p[i],p[i+1],p[i+2]):color
      if(name.startsWith('Brow')){
        const t=(p[i+1]-.757)/.035
        c=shape.blend([255,206,153],[255,226,187],shape.sm(-1,1,t))
      }
      if(name==='Nose'){
        c=shape.blend([86,22,10],[133,50,26],shape.sm(.624,.66,p[i+1]+.004*normals[i+2]))
      }
      rgb.push(...c.map(linear),255)
    }
    const weights=!crossed&&skin(name,p)
    if(name==='Body'){
      // At the inner hook the nearest turn can change within one cell.
      // Soften the normals locally while preserving the actual crease.
      const sum=new Float32Array(rgb.length)
      for(let pass=0;pass<3;pass++){
        sum.fill(0)
        for(let j=0;j<f.length;j++){
          const a=f[j],b=f[j%3===2?j-2:j+1]
          if(p[3*a+2]>-.285)continue
          for(let k=0;k<3;k++)sum[a*4+k]+=normals[3*b+k]
          sum[4*a+3]++
        }
        for(let j=0,i=0;j<sum.length;j+=4,i+=3)if(sum[j+3]){
          const t=.75*shape.hookMask(p[i],p[i+1],p[i+2])
          if(!t)continue
          for(let k=0;k<3;k++)normals[i+k]=(1-t)*normals[i+k]+t*sum[j+k]/sum[j+3]
          const len=Math.hypot(normals[i],normals[i+1],normals[i+2])
          for(let k=0;k<3;k++)normals[i+k]/=len
        }
      }
      // Average the two banks' pigment at the narrow contact line. The
      // position and normal discontinuities there still describe the fold.
      for(let pass=0;pass<5;pass++){
        sum.fill(0)
        for(let j=0;j<f.length;j++){
          const a=f[j],b=f[j%3===2?j-2:j+1]
          if(p[3*a+2]>-.23)continue
          for(let k=0;k<3;k++)sum[a*4+k]+=rgb[b*4+k]
          sum[4*a+3]++
        }
        for(let j=0;j<sum.length;j+=4)if(sum[j+3]){
          for(let k=0;k<3;k++)rgb[j+k]=.32*rgb[j+k]+.68*sum[j+k]/sum[j+3]
        }
      }
    }
    const prim={attributes:{
      POSITION:acc(p,3,{bounds:true}),NORMAL:acc(normals,3),
      COLOR_0:acc(new Uint8Array(rgb.map(Math.round)),4,{normalized:true}),
    },material:name==='Body'||name==='Head'?0:1,indices:acc(count<65536?new Uint16Array(f):new Uint32Array(f))}
    // A single normalized byte tags the ear side of the dome seam, or
    // how far along a limb the fur lies. It follows the skin through posing.
    if(name==='Head'||name==='Body'){
      const rim=new Uint8Array(count)
      for(let i=0;i<count;i++){
        const [x,y,z]=[p[3*i],p[3*i+1],p[3*i+2]]
        if(name==='Head'){
          rim[i]=Math.round(255*shape.sm(.0001,.003,shape.dome(x,y,z)))
        }else{
          const paw=crossed?shape.sm(.296,.342,y)*shape.sm(.135,.188,z)*shape.sm(.17,.11,Math.abs(x))
            :shape.sm(.263,.359,Math.abs(x))*shape.sm(.246,.28,y)
          rim[i]=Math.round(255*(z<-.135?shape.tailTag(x,y,z):paw))
        }
      }
      prim.attributes._RIM=acc(rim,1,{normalized:true})
    }
    if(!crossed){
      prim.attributes.JOINTS_0=acc(new Uint8Array(weights.joints),4)
      prim.attributes.WEIGHTS_0=acc(new Uint8Array(weights.values),4,{normalized:true})
    }
    const mesh={name,primitives:[prim]}
    if(geo.targets){
      prim.targets=geo.targets.map(t=>({POSITION:acc(t.delta,3,{bounds:true})}))
      mesh.weights=geo.targets.map(()=>0)
      mesh.extras={targetNames:geo.targets.map(t=>t.name)}
    }
    const node=nodes.push({name,mesh:doc.meshes.push(mesh)-1,skin:crossed?undefined:0})-1
    doc.scenes[0].nodes.push(node)
    if(count>2000)console.log(name,count,'vertices')
  }
  add('Head',head,shape.faceColor)
  add('Body',surface(crossed?shape.crossedBody:shape.body,[-.44,-.02,-.54,.44,.47,.31],crossed?.0045:.0045),crossed?shape.crossedColor:shape.bodyColor)
  add('Scarf',scarf,shape.scarfColor)
  features(add,live)
  if(live)doc.animations=Object.values(clips).map(c=>bake(c,nodes,acc))
  doc.buffers=[{byteLength:size}]
  let json=JSON.stringify(doc)
  json+=' '.repeat((-json.length)&3)
  const header=(...nums)=>Buffer.from(new Uint32Array(nums).buffer)
  const length=28+json.length+size
  if(length>=(live?16e6:15e6))throw Error('GLB exceeds its size limit')
  mkdirSync('out',{recursive:true})
  writeFileSync('out/shiba-'+name+'.glb',Buffer.concat([header(0x46546c67,2,length,json.length,0x4e4f534a),Buffer.from(json),header(size,0x004e4942),...chunks]))
  console.log(name,length,'bytes')
}
