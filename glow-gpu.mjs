// GPU version of distances() + illuminate() from lighting.mjs, so the viewer
// keeps full resolution while the model is being rotated. lighting.mjs stays
// the reference (used by raster.mjs and as a fallback, ?cpu=1).
import * as THREE from 'three'
const CELL=4
const vertexShader='in vec3 position;void main(){gl_Position=vec4(position.xy,0.,1.);}'
const common=`
precision highp float;precision highp int;precision highp sampler2D;precision highp usampler2D;
uniform sampler2D maskMap;uniform float scale,along,front;
float ease(float x){x=clamp(x,0.,1.);return x*x*(3.-2.*x);}
ivec4 maskAt(ivec2 p){return ivec4(texelFetch(maskMap,p,0)*255.+.5);}
int parent(int id){return id==6?1:id==7?2:id;}
int patchOf(int id){return id==7?2:id;}
vec4 seedAt(usampler2D map,ivec2 c){vec4 s=vec4(texelFetch(map,c,0));s.z/=16.;return s;}
uvec4 pack(vec4 s){return uvec4(s.xy,clamp(s.z*16.+.5,0.,65535.),s.w);}
bool inside(ivec2 p,ivec2 s){return p.x>=0&&p.y>=0&&p.x<s.x&&p.y<s.y;}
`
// The distance field is flooded on a grid of CELLxCELL pixels. Passes cost
// memory traffic, not arithmetic, so each looks at 5x5 cells and the jump
// shrinks by four: half the passes of the usual 3x3 flood. Seeds are packed in
// 16-bit integers, half the size of floats. Cells carry the full-resolution position of their seed, so the
// distance measured from each pixel in the last pass stays exact.
// xy = seed pixel, z = distance already travelled, w = valid
const seedShader=common+`
layout(location=0) out uvec4 outerOut;layout(location=1) out uvec4 innerOut;
void main(){
  ivec2 size=textureSize(maskMap,0),cell=CELL*ivec2(gl_FragCoord.xy);
  vec4 outer=vec4(0.),inner=vec4(0.);
  float nearest=1e5,forward=ease((front-.12)/.53),side=ease((front+.4)/.4)*(1.-forward);
  float threshold=max(.009,5./scale)*2048.;
  ivec2 dirs[4]=ivec2[4](ivec2(-1,0),ivec2(1,0),ivec2(0,-1),ivec2(0,1));
  for(int c=0;c<CELL*CELL;c++){
    ivec2 p=cell+ivec2(c%CELL,c/CELL);if(!inside(p,size))continue;
    ivec4 m=maskAt(p);int part=m.r&7,id=parent(part);
    if(id<1||id>3)continue;
    float z=float(m.b*256+m.a),y=part==7?.34:float(m.g)/255.,nz=float(m.r>>3)/31.;
    float best=1e5;
    if(nz<.76){
      float s=id==2?(.30+.70*ease((y-.14)/.095))*(1.-ease((along-.76)/.22)*ease((y-.19)/.09)):id==3?.36:.26*ease((y-.71)/.06);
      if(s>0.)best=scale*(.001+.017*nz+.09*max(0.,nz-.52)-.011*log(s));
    }
    for(int a=0;a<4;a++){
      ivec2 q=p+dirs[a];if(!inside(q,size))continue;
      ivec4 o=maskAt(q);int other=o.r&7;
      if(other==0)outer=vec4(p,.5,1.);
      else if(other!=5){
        if((part==1&&other==6)||(part==6&&other==1)){
          float s=(part==1?forward:side*.62)*ease((y-.72)/.084);
          if(s>0.)best=min(best,.5-scale*.018*log(s));
        }
        float dz=float(o.b*256+o.a)-z;bool cloth=other==4&&id==1;
        if(dz>threshold||cloth){
          float amount=cloth?1.:ease((dz-threshold)/80.);
          best=min(best,.5+scale*((id==3&&other==3?.011:0.)+.029*(1.-amount)));
        }
      }
    }
    if(best<nearest){nearest=best;inner=vec4(p,best,float(patchOf(part)));}
  }
  outerOut=pack(outer);innerOut=pack(inner);
}`.replaceAll('CELL',CELL)
// inner.w carries the part of its seed, so no extra lookups are needed.
const floodShader=common+`
uniform usampler2D outerMap,innerMap;uniform int jump;
layout(location=0) out uvec4 outer;layout(location=1) out uvec4 inner;
void main(){
  ivec2 c=ivec2(gl_FragCoord.xy),size=textureSize(outerMap,0);
  vec2 p=float(CELL)*vec2(c)+float(CELL-1)*.5;
  uvec4 own=texelFetch(innerMap,c,0);
  int part=patchOf(maskAt(min(CELL*c+CELL/2,textureSize(maskMap,0)-1)).r&7);
  if(own.w>0u)part=int(own.w);
  float a=1e9,b=1e9;outer=uvec4(0u);inner=own;
  for(int y=-2;y<=2;y++)for(int x=-2;x<=2;x++){
    ivec2 q=c+jump*ivec2(x,y);if(!inside(q,size))continue;
    uvec4 s=texelFetch(outerMap,q,0);
    if(s.w>0u){vec2 v=vec2(s.xy)-p;float d=dot(v,v);if(d<a){a=d;outer=s;}}
    if(part>0&&jump<=REACH){
      s=texelFetch(innerMap,q,0);
      if(int(s.w)==part){float d=distance(vec2(s.xy),p)+float(s.z)/16.;if(d<b){b=d;inner=s;}}
    }
  }
}`.replaceAll('REACH','64').replaceAll('CELL',CELL)
const lightShader=stops=>common+`
uniform sampler2D colorMap;uniform usampler2D outerMap,innerMap;uniform vec2 foot;uniform float dark;
out vec4 result;
const float D[12]=float[12](${stops.map(s=>s[0].toFixed(4))});
const vec3 G[12]=vec3[12](${stops.map(s=>`vec3(${s[1]}.,${s[3]}.,${s[5]}.)`)});
const vec3 B[12]=vec3[12](${stops.map(s=>`vec3(${s[2]}.,${s[4]}.,${s[6]}.)`)});
float smax(float a,float b){float t=max(0.,12.-abs(a-b));return max(a,b)+t*t/48.;}
float travel(usampler2D map,ivec2 p){vec4 s=seedAt(map,p/CELL);return s.w>0.?distance(s.xy,vec2(p))+s.z:1e5;}
// Compare the seeds of the nearest cells. part 0 accepts any seed.
float reach(usampler2D map,ivec2 p,int part){
  float best=1e5;ivec2 c=p/CELL,size=textureSize(map,0),side=2*((p%CELL)*2/CELL)-1;
  for(int i=0;i<4;i++){
    ivec2 q=c+side*ivec2(i&1,i>>1);if(!inside(q,size))continue;
    vec4 s=seedAt(map,q);
    if(part==0?s.w>0.:int(s.w)==part)best=min(best,distance(s.xy,vec2(p))+s.z);
  }
  return best;
}
float shelter(ivec2 p,float z,ivec2 size){
  float sum=0.;
  for(int ray=0;ray<16;ray++){
    float a=float(ray)*.39269908,blocked=0.;
    for(int n=0;n<8;n++){
      float r=.007+.006*float(n);
      ivec2 q=p+ivec2(floor(vec2(cos(a),sin(a))*r*scale+.5));
      if(!inside(q,size))break;
      ivec4 m=maskAt(q);if((m.r&7)!=3)break;
      blocked=max(blocked,ease((z-float(m.b*256+m.a)-r*1843.2)/83.968)*(1.-r*13.));
    }
    sum+=blocked;
  }
  return ease(sum/6.67);
}
void main(){
  ivec2 p=ivec2(gl_FragCoord.xy),size=textureSize(maskMap,0);
  ivec4 m=maskAt(p);int part=m.r&7,id=parent(part);
  vec4 c=texelFetch(colorMap,p,0);vec3 rgb=c.rgb*255.;float wrap=c.a,y=float(m.g)/255.;
  if(id==0){
    float dy=(gl_FragCoord.y-foot.y)/scale,dx=(gl_FragCoord.x-foot.x)/scale;
    float glow=abs(dy)<.07?.53*exp(-23.*dx*dx-20.*(dy/.14)*(dy/.14)):0.;
    if(dark>.5){
      // On black the light leaves the body: warm halo plus lit ground.
      float far=travel(outerMap,p)/scale;
      float halo=.50*exp(-far/.011)+.20*exp(-far/.05);
      vec3 light=vec3(1.,.66,.27)*halo+vec3(1.,.50,.16)*glow*.75;
      light+=(fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453)-.5)/255.;
      result=vec4(clamp(light,0.,1.),1.);return;
    }
    result=vec4(1.,1.-glow*94./255.,1.-glow*191./255.,1.);return;
  }
  if(id==5){result=vec4(c.rgb,1.);return;}
  if(id==4){
    float t=ease((wrap-.41)*1.46+(rgb.r-237.)*.058);
    result=vec4((vec3(224.,58.,44.)+vec3(31.,37.,28.)*t)/255.,1.);return;
  }
  bool head=id==1;float coil=id==3?ease(y):0.;
  float jaw=head?ease((.602-y)/.13):0.,ear=head?ease((y-.6)/.13):0.;
  float small=head?ease((y-.882)/.091):part==7?y:id==2?ease((.135-y)/.076):0.;
  float width=1.-.40*small;
  float d=reach(outerMap,p,0)/(scale*width)*(head?1.+.18*jaw:1.9);
  // The sheet fades to paper white; on black that would read as an outline.
  d+=dark*.013*exp(-d/.012);
  vec3 gs=G[11],bs=B[11];
  for(int j=1;j<12;j++)if(d<=D[j]){float t=clamp((d-D[j-1])/(D[j]-D[j-1]),0.,1.);gs=mix(G[j-1],G[j],t);bs=mix(B[j-1],B[j],t);break;}
  vec3 region=vec3(1.-ear-jaw,ear,jaw);
  float g=dot(gs,region),b=dot(bs,region);
  float lit=(wrap-.8)*(head?3.:21.+42.*coil),keep=ease(d/.11);
  float contact=coil>0.?coil*shelter(p,float(m.b*256+m.a),size):0.;
  float coatG=rgb.g+lit-38.*contact,coatB=rgb.b+lit-44.*contact;
  float glow=exp(-d*(44.-11.*coil));
  float warmG=coatG+(255.-coatG)*glow,warmB=coatB+(247.-coatB)*glow;
  g+=min(0.,coatG-157.)*keep;b+=min(0.,coatB-63.)*keep;
  g=mix(warmG,smax(g,warmG),1.-coil);b=mix(warmB,smax(b,warmB),1.-coil);
  float edge=reach(innerMap,p,patchOf(part))/scale;
  if(edge<.05){
    float sum=2.*edge,count=2.;
    for(int j=-1;j<=1;j++)for(int l=-1;l<=1;l++){
      ivec2 q=p+ivec2(l,j);if(!inside(q,size))continue;
      vec4 s=seedAt(innerMap,q/CELL);
      if(int(s.w)==patchOf(part)){sum+=min(edge+.009,(distance(s.xy,vec2(q))+s.z)/scale);count+=1.;}
    }
    edge=sum/count;
  }
  float crown=head?ease((y-.742)/.072)*ease((front+.4)/.4):0.;
  float overlap=(head?.56:.70+.2*coil)*exp(-edge/(width*(head?.009+.009*crown:.012-.005*coil)));
  float r=254.+(rgb.r-254.)*keep;
  result=vec4(vec3(r+(255.-r)*overlap,g+max(0.,251.-g)*overlap,b+max(0.,224.-b)*overlap)/255.,1.);
}`.replaceAll('CELL',CELL)
export function createGlow(renderer,stops){
  const scene=new THREE.Scene(),camera=new THREE.Camera()
  const quad=new THREE.Mesh(new THREE.PlaneGeometry(2,2));quad.frustumCulled=false;scene.add(quad)
  const shared={maskMap:{value:null},scale:{value:1},along:{value:0},front:{value:0}}
  const pass=(fragmentShader,uniforms={})=>new THREE.RawShaderMaterial({glslVersion:THREE.GLSL3,
    vertexShader,fragmentShader,uniforms:{...shared,...uniforms},depthTest:false,depthWrite:false,blending:THREE.NoBlending})
  const maps=()=>({outerMap:{value:null},innerMap:{value:null}})
  const seed=pass(seedShader),flood=pass(floodShader,{...maps(),jump:{value:1}})
  const lit=pass(lightShader(stops),{...maps(),colorMap:{value:null},foot:{value:new THREE.Vector2()},dark:{value:0}})
  const field=()=>new THREE.WebGLRenderTarget(1,1,{count:2,type:THREE.UnsignedShortType,
    format:THREE.RGBAIntegerFormat,internalFormat:'RGBA16UI',depthBuffer:false,
    minFilter:THREE.NearestFilter,magFilter:THREE.NearestFilter})
  let a=field(),b=field()
  const output=new THREE.WebGLRenderTarget(1,1,{depthBuffer:false,minFilter:THREE.LinearFilter,magFilter:THREE.LinearFilter})
  const run=(material,target)=>{quad.material=material;renderer.setRenderTarget(target);renderer.render(scene,camera)}
  return (source,w,h,scale,cx,ground,along,front,dark)=>{
    if(output.width!==w||output.height!==h){
      output.setSize(w,h)
      for(const t of [a,b])t.setSize(Math.ceil(w/CELL),Math.ceil(h/CELL))
    }
    shared.maskMap.value=source.textures[1]
    shared.scale.value=scale;shared.along.value=along;shared.front.value=front
    // Every pass covers its whole target, so nothing needs clearing.
    const clear=renderer.autoClear;renderer.autoClear=false
    run(seed,a)
    // The ramp is constant beyond .3 body heights, so larger jumps are wasted.
    const jumps=[1]
    for(let j=1,far=2;far<.32*scale/CELL;far+=2*j)jumps.push(j*=4)
    for(const jump of jumps.reverse()){
      flood.uniforms.outerMap.value=a.textures[0];flood.uniforms.innerMap.value=a.textures[1]
      flood.uniforms.jump.value=jump
      run(flood,b);[a,b]=[b,a]
    }
    lit.uniforms.outerMap.value=a.textures[0];lit.uniforms.innerMap.value=a.textures[1]
    lit.uniforms.colorMap.value=source.textures[0];lit.uniforms.foot.value.set(cx,ground);lit.uniforms.dark.value=dark?1:0
    run(lit,output)
    renderer.autoClear=clear
    renderer.setRenderTarget(null)
    return output.texture
  }
}
