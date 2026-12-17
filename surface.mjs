// Surface nets. Each active cell owns a vertex at the mean of its edge
// crossings. Connect the four incident cells around each bipolar grid edge.
export function surface(field, bounds, step){
  const [x0,y0,z0,x1,y1,z1]=bounds
  const [nx,ny,nz]=[x1-x0,y1-y0,z1-z0].map(d=>1+Math.ceil(d/step))
  const n=nx*ny, strides=[1,nx,n], d=new Float32Array(2*n), cells=new Uint32Array(2*n)
  const p=[], f=[], corners=[0,1,nx,nx+1,n,n+1,n+nx,n+nx+1]
  const table=Array.from({length:256},(_,mask)=>{
    const edges=[]
    for(let a=0;a<8;a++)for(let k=0;k<3;k++){
      let b=a|(1<<k)
      if(((mask>>a)^(mask>>b))&1)edges.push([a,b,k])
    }
    return edges
  })
  for(let z=0;z<nz;z++){
    if(z){d.copyWithin(0,n);cells.copyWithin(0,n)}
    for(let y=0,i=n;y<ny;y++)for(let x=0;x<nx;x++,i++)
      d[i]=field(x0+x*step,y0+y*step,z0+z*step)
    if(!z)continue
    for(let y=0;y<ny-1;y++)for(let x=0;x<nx-1;x++){
      const i=x+y*nx
      let mask=0
      for(let a=0;a<8;a++)if(d[i+corners[a]]<0)mask|=1<<a
      if(mask===0||mask===255)continue
      const v=[0,0,0], edges=table[mask]
      for(const [a,b,k] of edges){
        const da=d[i+corners[a]],db=d[i+corners[b]]
        v[0]+=a&1;v[1]+=(a>>1)&1;v[2]+=a>>2
        v[k]+=da/(da-db)
      }
      const j=cells[i+n]=p.length/3
      p.push(x0+step*(x+v[0]/edges.length),y0+step*(y+v[1]/edges.length),z0+step*(z-1+v[2]/edges.length))
      for(let k=0;k<3;k++)if((mask^(mask>>(1<<k)))&1){
        let a=strides[(k+1)%3],b=strides[(k+2)%3]
        if(!(mask&1))[a,b]=[b,a]
        const h=i+n
        f.push(j,cells[h-a],cells[h-a-b],j,cells[h-a-b],cells[h-b])
      }
    }
  }
  separate(p,f)
  const normals=[], sum=new Float64Array(p.length), count=new Uint8Array(p.length/3)
  const e=.00008
  for(let pass=0;pass<4;pass++){
    if(pass<3){
      sum.fill(0);count.fill(0)
      for(let i=0;i<f.length;i++){
        const a=f[i], b=f[i%3===2?i-2:i+1]
        count[a]++
        for(let k=0;k<3;k++)sum[3*a+k]+=p[3*b+k]
      }
      for(let i=0;i<p.length;i++)p[i]=.4*p[i]+.6*sum[i]/count[Math.floor(i/3)]
    }
    for(let i=0;i<p.length;i+=3){
      const x=p[i],y=p[i+1],z=p[i+2]
      const a=field(x+e,y,z)-field(x-e,y,z),b=field(x,y+e,z)-field(x,y-e,z),c=field(x,y,z+e)-field(x,y,z-e)
      const r=Math.sqrt(a*a+b*b+c*c)
      if(pass===3)normals.push(a/r,b/r,c/r)
      else{
        const t=2*e*field(x,y,z)/(r*r)
        p[i]-=a*t;p[i+1]-=b*t;p[i+2]-=c*t
      }
    }
  }
  return {p,f,normals}
}

// Where two sheets meet inside one cell, surface nets joins them along an
// edge shared by four faces. Give each sheet its own copy of the vertices:
// faces around a vertex stay together only if linked by ordinary edges.
function separate(p,f){
  const n=p.length/3,edges=new Map()
  const key=(a,b)=>Math.min(a,b)+Math.max(a,b)*n
  const next=i=>i%3===2?i-2:i+1
  for(let i=0;i<f.length;i++){
    const k=key(f[i],f[next(i)])
    if(edges.has(k))edges.get(k).push((i/3)|0);else edges.set(k,[(i/3)|0])
  }
  const bad=new Set()
  for(const [k,faces] of edges)if(faces.length>2){bad.add(k%n);bad.add(Math.floor(k/n))}
  if(!bad.size)return
  const fans=new Map([...bad].map(v=>[v,[]]))
  for(let i=0;i<f.length;i++)fans.get(f[i])?.push((i/3)|0)
  const original=f.slice()
  for(const [v,faces] of fans){
    const left=new Set(faces)
    let first=true
    while(left.size){
      const stack=[left.values().next().value],group=[]
      left.delete(stack[0])
      while(stack.length){
        const t=stack.pop();group.push(t)
        for(let j=3*t;j<3*t+3;j++){
          const a=original[j],b=original[next(j)]
          if(a!==v&&b!==v)continue
          const linked=edges.get(key(a,b))
          if(linked.length===2)for(const o of linked)if(left.delete(o))stack.push(o)
        }
      }
      if(!first){
        const copy=p.length/3
        p.push(p[3*v],p[3*v+1],p[3*v+2])
        for(const t of group)for(let j=3*t;j<3*t+3;j++)if(original[j]===v)f[j]=copy
      }
      first=false
    }
  }
}
