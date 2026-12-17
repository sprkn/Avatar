const {sqrt,abs,min,max,exp}=Math
export const sat=x=>min(1,max(x,0))
export const sm=(a,b,x)=>{let t=sat((x-a)/(b-a));return t*t*(3-2*t)}
const sq=x=>x*x, gauss=x=>exp(-x*x)
const union=(a,b,k)=>min(a,b)-sq(max(k-abs(a-b),0))/(4*k)
const oval=(x,y,z,a,b,c)=>(sqrt(sq(x/a)+sq(y/b)+sq(z/c))-1)*min(a,b,c)
export const blend=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*t)
export const orange=[255,159,64], cream=[255,221,174],deep=[251,140,50]
// Hermite interpolation of squared radii gives smooth horizontal tangents
// at the poles. Each section specifies height, radius and optionally d(r²)/dy.
function lathe(sections,scale){
  const h=sections.map(([y,r,m])=>[y,r*r,m]),last=h.length-1
  for(let i=0;i<=last;i++)if(h[i][2]==null){
    let a=h[max(i-1,0)],b=h[min(i+1,last)]
    h[i][2]=(b[1]-a[1])/(b[0]-a[0])
  }
  return (x,y,z)=>{
    let j=1
    while(j<last&&h[j][0]<y)j++
    const [lo,r,m]=h[j-1],[hi,s,l]=h[j],dy=hi-lo,t=(y-lo)/dy
    const q=t<0?r+m*(y-lo):t>1?s+l*(y-hi):
      r+(s-r)*t*t*(3-2*t)+dy*t*(1-t)*(m*(1-t)-l*t)
    return (x*x+z*z-q)/scale
  }
}
const skull=lathe([[.401,0,3.3],[.415,.19,1.83],[.44,.267,.92],[.48,.32,.51],[.575,.357,0],[.65,.337,-.328],[.72,.289,-.45],[.80,.226,-.50],[.861,.12,-.72],[.88,0,-.78]],.64)
const ear=lathe([[.571,0,.27],[.72,.141,.003],[.804,.135,-.051],[.89,.103,-.107],[.965,.06],[1,0,-.096]],.22)
function hollow(x,y,z){
  const u=x-.159-.14*(y-.82)
  return sq(u/.064)+sq((y-.795)/.131)
}
export function dome(x,y,z){
  const snout=.049*gauss(x/.055)*gauss((y-.631)/.046)+.015*gauss(x/.102)*gauss((y-.578)/.048)
  const cheek=.018*gauss((y-.525)/.085)-.016*gauss((y-.628)/.055)
  const brow=.014*gauss((y-.719)/.072)
  // Set back the whole facial plane uniformly through the eyes. The
  // small muzzle has its own falloff, independent of the temple curvature.
  const inset=(.026-.009*gauss((y-.78)/.086))*gauss((y-.681)/.119)-.014*gauss(x/.067)*gauss((y-.699)/.071)
  const plane=.017*(1-gauss(x/.135))*gauss((y-.674)/.064)-.021*(1-gauss(x/.15))*gauss((y-.764)/.057)
  const turn=.0036*sm(.086,.166,abs(x))*gauss((y-.664)/.06)
  return skull(x,y,(z+.009-sm(-.035,.189,z)*(cheek+brow+snout-inset+plane-turn))/.863)
}
export function head(x,y,z){
  const d=dome(x,y,z),u=abs(x)
  if(y<.44||z>.21||z<-.36)return d
  const t=y-.74
  // Ease the mirrored ear roots only on the rear, behind the skull apex.
  const crown=sm(-.024,-.098,z)*sm(.646,.755,y)
  const root=u+.029*sq(max(0,1-u/.058))*crown
  let a=ear(root-.148-.097*t,y,(z+.117-.15*t-.022*sm(.962,.754,y)*sm(-.136,-.012,z))/.925)
  if(z>-.08)a+=.041*sq(sat(1-hollow(u,y,z)/1.59))*sm(-.08,-.037,z)
  const outer=sm(.183,.27,u)*sm(.89,.748,y)
  // Ease the rear union in depth, so there is no change in blend
  // radius at any particular horizontal position on the dome.
  const back=sm(-.016,-.178,z)
  const front=.005+.034*outer+.029*sm(.811,.68,y)+.032*sm(.025,-.06,z)*sm(.886,.818,y)
  const k=front+( .123*sm(.952,.797,y)*sm(.481,.686,y)+.012-front)*back
  const joined=union(d,a,k+.016*crown*sm(.132,.016,u))
  if(u>=.058||z>=-.018||z<=-.235||y<=.68)return joined
  // Keep a single descending profile behind the apex. The ear roots would
  // otherwise crest a second time and occlude a strip of the dome.
  const depth=sq(z+.009)
  const bridge=y-.88+depth*(.72+15*depth)+x*x*(1.28-5.08*sm(-.03,-.11,z))
  const weight=sm(.058,.029,u)*sm(-.018,-.049,z)*sm(-.235,-.145,z)*sm(.68,.745,y)
  return joined+(1.24*bridge-joined)*weight
}
export function faceColor(x,y,z){
  const u=abs(x)
  let c=blend(orange,deep,.48*gauss((y-.74)/.12))
  if(y>.7&&z>-.073&&z<.079){
    c=blend(c,[255,198,144],sm(1.02,.78,hollow(u,y,z))*sm(-.061,-.043,z)*sm(.217,.192,u)*sm(.079,.055,z)*sm(-.0008,.002,dome(x,y,z)))
  }
  if(z>-.04&&y<.68){
    const top=.629+.03*gauss(x/.076)-.01*gauss((u-.109)/.053)-.006*sm(.176,.268,u)
    const edge=1-sq(max(0,.245-z)/.13)-sq(max(0,y-.52)/(top-.52))-sq(max(0,.52-y)/.155)
    const mask=sm(-.258,.258,edge)
    const peach=gauss((y-.515)/.072)*gauss(x/.205)
    const chin=sm(.524,.413,y)
    c=blend(c,[255,217-10*peach+12*chin,168-13*peach+17*chin],mask)
  }
  if(z>.08){
    const warmth=gauss((u-.113)/.07)*gauss((y-.667)/.046)
    c=blend(c,[240,122,40],.37*warmth*sm(.08,.19,z))
    const halo=gauss(x/.044)*gauss((y-.641)/.026)+.64*gauss(x/.048)*gauss((y-.583)/.018)
    c=blend(c,[255,246,209],.73*halo)
  }
  return c
}

// The belly flares below the armpit. Its short convex underside runs
// in front of both haunches, which have a separate fore-aft profile.
const pear=lathe([
  [.06,0,1.27],[.075,.147,1.38],[.095,.205,.65],[.13,.235,.24],
  [.18,.251,0],[.22,.245,-.154],[.27,.215,-.307],[.31,.185,-.19],
  [.349,.18,.018],[.404,.177,-.098],[.452,0,-.96]
],.46)
const leg=lathe([
  [0,0,.98],[.005,.051,.26],[.018,.064,.061],[.06,.076,.034],
  [.095,.082,.024],[.145,.09,0],[.222,0,-.16]
],.16)
export function trunk(x,y,z){
  let d=pear(x,y,z/(.91+.1*sm(.23,.32,y)-.075*sm(.32,.398,y)))
  if(y<.23){
    const u=abs(x),rise=sm(.009,.065,y),haunch=sm(.01,.147,y)*sm(.207,.123,y)
    const depth=1.27-.093*rise+.50*haunch
    const l=leg(u-.122+.005*rise,y,(z+.007+.016*haunch)/depth)
    // Preserve a soft central fold while flowing into the outer thigh.
    const fold=sm(.158,.044,u)*sm(-.125,.071,z)
    d=union(d,l,(.063+.011*sm(.003,-.113,z)-.043*fold)*sm(.23,.101,y))
  }
  return d
}
// Envelope of spheres tapering linearly along the bind axis. The tangency
// point moves continuously onto the end cap, with no wrist constriction.
export function sleeve(x,y,z){
  const dx=abs(x)-.17, k=.032/.199
  const t=.199*sat((dx-k*.08)/(.199*(1-k*k)))
  return sqrt(sq(dx-t)+sq(y-.338)+sq(z-.028))-(.08-k*t)
}

// Cubic B-spline in (x,y,z,r). A monotone radius profile makes a swept
// cone. Minimise squared distance minus squared radius along the curve,
// fitting a parabola at the closest sample for smooth sub-sample normals.
function spline(controls,steps){
  const extend=(a,b)=>a.map((v,i)=>2*v-b[i])
  const c=[extend(controls[0],controls[1]),...controls,extend(controls.at(-1),controls.at(-2))]
  const points=[]
  for(let j=0;j<c.length-3;j++)for(let i=0;i<steps;i++){
    const t=i/steps,b=[(1-t)**3,4-6*t*t+3*t**3,1+3*t+3*t*t-3*t**3,t**3]
    const p=c[j].map((_,k)=>b.reduce((v,w,h)=>v+w*c[j+h][k],0)/6)
    points.push(...p)
  }
  points.push(...controls.at(-1))
  return new Float64Array(points)
}
function sweep(controls,scale=.12){
  const data=spline(controls,14)
  function cost(x,y,z,i){
    return sq(x-data[i])+sq(y-data[i+1])+sq(z-data[i+2])-sq(data[i+3])
  }
  return (x,y,z)=>{
    let best=1,j=0
    for(let i=0;i<data.length;i+=4){
      const d=cost(x,y,z,i)
      if(d<best){best=d;j=i}
    }
    if(j>0&&j<data.length-4){
      const a=cost(x,y,z,j-4)-best,b=cost(x,y,z,j+4)-best
      best-=sq(a-b)/(8*(a+b+1e-15))
    }else{
      const step=j===0?4:-4
      const a=cost(x,y,z,j+step)-best,b=cost(x,y,z,j+2*step)-best
      if(b>4*a)best-=sq(b-4*a)/(8*(b-2*a))
    }
    return best/scale
  }
}
export const armPaths=[-1,1].map(s=>{
  const near=s<0
  return [
    [.177,.305,.016,.074],[.191,.286,.05,.071],[.186,.242,.103,.065],
    [.147,.283,.18,.063],[.092,.276,near?.218:.197,.06],
    [.028,near?.29:.296,near?.23:.187,.056],
    [-.045,.331,near?.225:.19,.048],[-.099,near?.344:.349,near?.192:.176,.041]
  ].map(([x,...rest])=>[s*x,...rest])
})
const folded=armPaths.map(controls=>sweep(controls))
const foldedArm=(x,y,z)=>union(folded[0](x,y,z),folded[1](x,y,z),.014)
// Local horizontal, elevation, axial lift and radius along the coil.
// Positive lift moves the returning tip toward both rear and right cameras.
const coil=spline([
  [.012,.160,-.150,.05],[.014,.140,-.090,.056],
  [-.006,.128,-.036,.063],[-.073,.149,-.019,.067],
  [-.094,.214,-.010,.070],[-.073,.274,-.012,.070],
  [.002,.291,-.005,.066],[.081,.272,.006,.064],
  [.096,.224,.012,.063],[.074,.179,.027,.054],
  [.028,.170,.041,.045],[-.012,.191,.042,.042],
  [-.004,.211,.044,.038],[.013,.215,.046,.034]
],9)
// The face of the curl is parallel to the back; lean follows its slope.
const lean=.12
const angle=10*Math.PI/180,cs=Math.cos(angle),sn=Math.sin(angle)
// How far the curl is tucked toward the back from its first position.
const tuck=.018
const tailX=-.002,tailZ=-.296
export function hookMask(x,y,z){
  const dx=x-tailX,dz=z-tailZ-lean*(y-.21)
  return sm(.052,.019,Math.hypot(dz*sn-dx*cs-.013,y-.215,-dx*sn-dz*cs-.078))
}
function tail(x,y,z,paint=false){
  if(abs(x)>.21||y<.024||y>.428||z>-.101)return paint?orange:.1
  const dx=x-tailX,dz=z-tailZ-lean*(y-.21)
  const h=dz*sn-dx*cs,n=-dx*sn-dz*cs
  // Find local minima of the tapered sweep, refining each between samples.
  // Only independent turns are blended, so the tube stays smooth lengthwise.
  let before=1,prev=1,best=1,next=1,index=0
  for(let i=0;i<=coil.length;i+=4){
    const cost=i===coil.length?1:sq(h-coil[i])+sq(y-coil[i+1])+sq(n-coil[i+2])-sq(coil[i+3])
    if(prev<before&&prev<=cost){
      const j=i-4
      const offset=j===0||i===coil.length?0:.5*(before-cost)/(before+cost-2*prev)
      const r=coil[j+3]
      const d=sqrt(max(0,prev+.25*(cost-before)*offset+r*r))-r
      if(d<best){if(abs(j-index)>20)next=best;best=d;index=j+4*offset}
      else if(abs(j-index)>20)next=min(next,d)
    }
    before=prev;prev=cost
  }
  if(!paint)return union(best,next,.011+.006*sm(-.32+tuck,-.26+tuck,z))
  const j=min(coil.length-8,4*Math.floor(index/4)),t=(index-j)/4
  const at=k=>coil[j+k]+t*(coil[j+4+k]-coil[j+k])
  const u=at(0),v=at(1)-.216
  const out=((h-u)*u+(y-.216-v)*v)/(at(3)*max(.028,sqrt(u*u+v*v)))
  const fur=sm(-.51,1.03,out)*sm(10,6.6,index/36)
  const tip=sm(8.4,11,index/36)
  const base=blend([255,143,40],[255,169,77],tip)
  const shade=blend(base,[255,235,178],fur)
  return blend(shade,[249,124,28],.67*sm(.029,.002,next)*(1-.88*tip))
}
export function tailWeight(x,y,z){
  if(z>-.135)return 0
  return sm(.016,-.024,tail(x,y,z)-trunk(x,y,z))*sm(-.176+tuck,-.262+tuck,z)
}
// 0 on the trunk, 1 on the free part of the tail: lets the glow treat the
// curl as its own part even where it rests against the back.
export function tailTag(x,y,z){
  return z>-.135?0:sm(.004,-.026,tail(x,y,z)-trunk(x,y,z))
}
// Only the root flows into the rump. The curl itself stays clear of the back.
const tailBlend=(y,z)=>.004+.022*sm(.222,.188,y)+.027*sm(-.283+tuck,-.194+tuck,z)*sm(.205,.15,y)
export function body(x,y,z){
  if(z<-.27)return tail(x,y,z)
  let d=trunk(x,y,z)
  if(y>.14)d=union(d,sleeve(x,y,z),.03+.016*sm(.265,.318,y))
  return z<-.13?union(d,tail(x,y,z),tailBlend(y,z)):d
}
export function crossedBody(x,y,z){
  if(z<-.27)return tail(x,y,z)
  let d=trunk(x,y,z)
  if(y>.13&&z>-.14)d=union(d,foldedArm(x,y,z),.012+(.018+.016*sm(.224,.292,y))*sm(.187,.056,z))
  return z<-.13?union(d,tail(x,y,z),tailBlend(y,z)):d
}
export function crossedColor(x,y,z){
  const base=bodyColor(x,y,z)
  if(y<.13||z<-.14)return base
  const a=folded[0](x,y,z),b=folded[1](x,y,z)
  const arm=sm(.018,-.018,min(a,b)-trunk(x,y,z))
  const tip=sm(.012,.087,x)*sm(.009,-.009,a-b)+sm(-.012,-.087,x)*sm(-.009,.009,a-b)
  const paw=tip*sm(.124,.179,z)*sm(.27,.358,y)
  const tint=blend(orange,[255,236,185],paw)
  const crease=gauss((a-b)/.025)*sm(.144,.214,z)
  return blend(base,blend(tint,[241,116,30],.45*crease),arm)
}
export function bodyColor(x,y,z){
  let c=blend(orange,[255,180,77],sm(.26,.065,y)*.45)
  if(z<-.135){
    const weight=max(tailWeight(x,y,z),tailTag(x,y,z)*sm(.17,.21,y))
    // Soft contact shade on the back, so the curl reads as a separate form.
    const near=sm(.062,.006,tail(x,y,z))*sm(.135,.2,y)
    c=blend(c,[238,112,28],.62*near)
    return weight?blend(c,tail(x,y,z,true),weight):c
  }
  c=blend(c,[255,235,176],sm(.095,-.006,y))
  const fold=gauss((y-.068)/.028)*sm(.184,.098,abs(x))*sm(.004,.076,z)
  c=blend(c,orange,.39*fold)
  c=blend(c,[255,227,158],.44*sm(.302,.435,abs(x))+.56*sm(.383,.419,abs(x)))
  if(z>.08){
    const b=sq(x/.14)+sq((y-.212)/.118)
    c=blend(c,cream,sm(1.075,.93,b)*sm(.08,.135,z))
  }
  const shade=.5*gauss((y-.36)/.057)*sm(.26,.14,abs(x))
  return blend(c,[241,114,28],.47*shade)
}

// The two leaf ends share an arched spine reflected across x=0.
const leaf=sweep([
  [.014,.375,0,.02],[.068,.366,-.043,.032],
  [.103,.342,-.064,.026],[.134,.31,-.084,.006]
],.047)
function ribbon(x,y,z){
  return leaf(abs(x),y,(z+.214)*1.6)
}
export function scarf(x,y,z){
  const r=sqrt(x*x+sq(z*1.065))+.023*sm(.156,.024,abs(z))
  const front=sm(-.04,.117,z)
  const mid=exp(-9.1*(sqrt(sq(x)+.00028)-.01673))
  const hem=.362+.033*sm(-.152,.014,z)-front*(.103*mid-.013)
  const roll=.393+.011*sm(-.17,.087,z)
  const t=sat((roll-y)/max(.001,roll-hem))
  const center=roll-t*(roll-hem)
  const radius=.191+.224*(roll-center)+.005*front
  const fold=sqrt(sq(r-radius)+sq(y-center))-(.019-.005*t)
  const band=sqrt(sq(r-.19)+sq(y-roll))-.022
  let d=union(band,fold,.014)
  if(z<-.145){
    d=union(d,ribbon(x,y,z),.009)
    d=union(d,oval(x,y-.393,z+.249,.036,.036,.036),.012)
  }
  return d
}
export function scarfColor(x,y,z){
  return blend([242,76,53],[211,34,26],.21*gauss((y-.388)/.028)+.15*sm(.17,.025,abs(x)))
}
