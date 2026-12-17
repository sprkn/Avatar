import {readFileSync} from 'node:fs'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {Vector3} from 'three'
import assert from 'node:assert/strict'
import {armPaths} from './sculpt.mjs'
import * as clips from './clips.mjs'

// Measure the top generatrix of each exported cone by slicing its triangles
// just beyond the shoulder blend, through the start of the round end cap.
function taper(g){
  const p=g.attributes.position,f=g.index.array
  for(const sign of [-1,1]){
    const cuts=Array.from({length:32},(_,i)=>.256+i*.005)
    const heights=cuts.map(()=>0)
    for(let i=0;i<f.length;i++){
      const a=f[i],b=f[i%3===2?i-2:i+1]
      const x=sign*p.getX(a),end=sign*p.getX(b)
      if(end<x||end<cuts[0])continue
      for(let j=0;j<cuts.length;j++){
        if(x>cuts[j]||end<=cuts[j])continue
        const t=(cuts[j]-x)/(end-x)
        heights[j]=Math.max(heights[j],p.getY(a)*(1-t)+p.getY(b)*t-.338)
      }
    }
    assert(heights.every((r,i)=>r>0&&(!i||r<heights[i-1])))
    console.log('Bind radius at x =',sign*.266,heights[2],'and',sign*.366,heights[22])
    assert(Math.abs(heights[2]-.065)<.002&&Math.abs(heights[22]-.049)<.002)
  }
}
function projectedWidth(mesh){
  const p=mesh.geometry.attributes.position,a=34*Math.PI/180
  const x=Array.from({length:p.count},(_,i)=>Math.cos(a)*p.getX(i)+Math.sin(a)*p.getZ(i))
  return Math.max(...x)-Math.min(...x)
}
for(const path of armPaths)assert(path.every((p,i)=>!i||p[3]<path[i-1][3]))
for(const pose of ['tpose','crossed']){
  const rigged=pose==='tpose'
  const buf=readFileSync('out/shiba-'+pose+'.glb')
  assert(buf.length<15000000)
  const {scene,animations}=await new GLTFLoader().parseAsync(buf.buffer.slice(buf.byteOffset,buf.byteOffset+buf.byteLength),'')
  const names='Body Head EyeL EyeR LidL LidR BrowL BrowR Nose Mouth Scarf'.split(' ')
  assert.equal(animations.length,0)
  for(const name of names){
    const o=scene.getObjectByName(name)
    assert(o?.isMesh)
    assert.equal(!!o.isSkinnedMesh,rigged)
    assert(!o.morphTargetInfluences)
  }
  if(rigged)assert.equal(scene.getObjectByName('Body').skeleton.bones.length,19)
  console.log(pose,buf.length)
  if(rigged){
    const mesh=scene.getObjectByName('Body')
    taper(mesh.geometry)
    const tail=mesh.skeleton.bones.findIndex(b=>b.name==='tail')
    const {position,skinIndex,skinWeight}=mesh.geometry.attributes
    let coil=0,root=0
    for(let i=0;i<position.count;i++){
      let weight=0
      for(let k=0;k<4;k++)if(skinIndex.getComponent(i,k)===tail)weight+=skinWeight.getComponent(i,k)
      if(position.getZ(i)<-.28){
        assert(weight>.99,'A joint other than the tail pulls the outer coil')
        coil++
      }
      if(weight>0&&weight<1)root++
    }
    assert(coil>0&&root>0,'Expected a weighted curl and a blended tail root')
    console.log('Tail vertices beyond root',coil,'blended vertices',root)
  }
  const ratio=projectedWidth(scene.getObjectByName('EyeL'))/projectedWidth(scene.getObjectByName('EyeR'))
  assert(ratio>=.6)
  console.log('Projected far/near iris ratio',ratio)
  for(let t of rigged?[0,.35,-.35]:[0]){
    if(rigged)for(const [id,s] of [['L',1],['R',-1]]){
      scene.getObjectByName('upperArm'+id).rotation.z=t*s
      scene.getObjectByName('lowerArm'+id).rotation.y=-s*Math.abs(t)
    }
    scene.updateMatrixWorld(true)
    let lo=Infinity,hi=-Infinity
    for(const name of names){
      const o=scene.getObjectByName(name),g=o.geometry
      const {normal,skinWeight,position}=g.attributes
      let vec=new Vector3()
      for(let i=0;i<position.count;i++){
        assert(Math.abs(vec.fromBufferAttribute(normal,i).length()-1)<.0001)
        let total=rigged?0:1
        if(rigged)for(let k=0;k<4;k++)total+=skinWeight.getComponent(i,k)
        assert(Math.abs(total-1)<.0001)
        o.getVertexPosition(i,vec)
        assert(Number.isFinite(vec.lengthSq()))
        hi=Math.max(hi,vec.y);lo=Math.min(lo,vec.y)
      }
      if(t)continue
      const f=g.index.array,edges=new Map()
      for(let i=0;i<f.length;i++){
        const a=f[i],b=f[i%3===2?i-2:i+1]
        assert(a!==b&&a<position.count)
        const key=Math.min(a,b)+Math.max(a,b)*position.count
        edges.set(key,(edges.get(key)||0)+1)
      }
      assert([...edges.values()].every(n=>n===2),name+' contains nonmanifold edges')
      console.log(name,position.count,'vertices',f.length/3,'faces')
    }
    assert(Math.abs(lo)<1e-6&&Math.abs(hi-1)<.0001)
    console.log('Arm rotation (rad)',t,'Y bounds',lo,hi)
  }
}

// The talking rig: same skeleton, blend shapes on the face, a clip that loops.
{
  const buf=readFileSync('out/shiba-talk.glb')
  assert(buf.length<16000000)
  const {scene,animations}=await new GLTFLoader().parseAsync(buf.buffer.slice(buf.byteOffset,buf.byteOffset+buf.byteLength),'')
  assert.deepEqual(animations.map(c=>[c.name,Math.round(c.duration)]),Object.values(clips).map(c=>[c.name,Math.round(c.duration)]))
  for(const name of 'EyeL EyeR LidL LidR BrowL BrowR Mouth MouthOpen'.split(' '))
    assert.equal(scene.getObjectByName(name).morphTargetInfluences.length,name.startsWith('Mouth')?6:6)
  for(const clip of animations)for(const {name,values,times} of clip.tracks){
    const n=values.length/times.length
    assert(values.every(Number.isFinite),name)
    for(let k=0;k<n;k++)assert(Math.abs(values[k]-values[values.length-n+k])<1e-4,name+' does not loop')
  }
  for(const clip of animations)console.log(clip.name,clip.duration,'s,',clip.tracks.length,'tracks, loops')
}
