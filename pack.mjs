// Packs viewer + three.js + the animated GLB into one file that opens by double click.
import {readFileSync as r,writeFileSync} from 'node:fs'
const t='node_modules/three/',b64=s=>Buffer.from(s).toString('base64')
const mods={
  'three-core':r(t+'build/three.core.js','utf8'),
  three:r(t+'build/three.module.js','utf8').replaceAll("'./three.core.js'","'three-core'"),
  orbit:r(t+'examples/jsm/controls/OrbitControls.js','utf8'),
  bgu:r(t+'examples/jsm/utils/BufferGeometryUtils.js','utf8'),
  sku:r(t+'examples/jsm/utils/SkeletonUtils.js','utf8'),
  gltf:r(t+'examples/jsm/loaders/GLTFLoader.js','utf8').replace("'../utils/BufferGeometryUtils.js'","'bgu'").replace("'../utils/SkeletonUtils.js'","'sku'"),
  lighting:r('lighting.mjs','utf8'),
  glow:r('glow-gpu.mjs','utf8')
}
const map=JSON.stringify({imports:Object.fromEntries(Object.entries(mods).map(([k,v])=>[k,'data:text/javascript;base64,'+b64(v)]))})
const glb=p=>`<script type="text/plain" id="glb-${p}">${r(`out/shiba-${p}.glb`).toString('base64')}</script>`
const swap=(s,a,b)=>{if(!s.includes(a))throw Error('viewer.html changed, not found: '+a);return s.replace(a,()=>b)}
let h=r('viewer.html','utf8')
h=h.replace(/<script type="importmap">[\s\S]*?<\/script>/,()=>`<script type="importmap">${map}</script>\n${glb('talk')}`)
h=swap(h,"'./lighting.mjs'","'lighting'")
h=swap(h,"'./glow-gpu.mjs'","'glow'")
h=swap(h,"'three/addons/controls/OrbitControls.js'","'orbit'")
h=swap(h,"'three/addons/loaders/GLTFLoader.js'","'gltf'")
h=swap(h,"new GLTFLoader().loadAsync('./out/shiba-'+pose+'.glb')","new GLTFLoader().parseAsync(Uint8Array.from(atob(document.getElementById('glb-'+pose).textContent),c=>c.charCodeAt(0)).buffer,'')")
writeFileSync('out/shiba-viewer.html',h)
