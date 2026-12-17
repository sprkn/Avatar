import puppeteer from 'puppeteer'
import {createServer} from 'node:http'
import {readFile,writeFile,mkdir} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import {extname,resolve,sep} from 'node:path'
const root=fileURLToPath(new URL('.',import.meta.url))
const server=createServer(async(req,res)=>{
  try{
    const path=resolve(root,'.'+decodeURIComponent(new URL(req.url,'http://localhost').pathname))
    if(!path.startsWith(root)||path.includes(sep+'.'))throw Error()
    const data=await readFile(path)
    res.setHeader('Content-Type',({'.html':'text/html','.js':'application/javascript','.mjs':'application/javascript','.glb':'model/gltf-binary','.png':'image/png'})[extname(path)]||'application/octet-stream')
    res.end(data)
  }catch{res.writeHead(404);res.end()}
})
await mkdir(root+'renders',{recursive:true})
let browser
try{
  await new Promise((ok,fail)=>server.once('error',fail).listen(0,'127.0.0.1',ok))
  browser=await puppeteer.launch({headless:true,executablePath:process.env.CHROME_PATH||undefined,
    args:['--enable-unsafe-swiftshader','--use-angle=swiftshader','--disable-dev-shm-usage']})
  const page=await browser.newPage()
  page.on('pageerror',e=>console.error(e))
  page.on('console',m=>{if(m.type()==='error')console.error(m.text())})
  await page.setViewport({width:1200,height:1200})
  await page.goto('http://127.0.0.1:'+server.address().port+'/viewer.html?ui=0')
  await page.waitForFunction(()=>!!window.showShiba)
  const views=['front','threequarter','side','back']
  async function render(pose,view,angle){
    return page.evaluate(({pose,view,angle})=>{
      window.showShiba(pose,view,true,angle)
      const source=document.querySelector('canvas')
      const result=document.createElement('canvas')
      result.width=result.height=1200
      const ctx=result.getContext('2d')
      ctx.fillStyle='white';ctx.fillRect(0,0,1200,1200)
      ctx.filter=getComputedStyle(source).filter
      ctx.drawImage(source,0,0)
      return result.toDataURL().split(',')[1]
    },{pose,view,angle})
  }
  for(let pose of ['tpose','crossed'])for(let view of views){
    const png=await render(pose,view)
    await writeFile(root+'renders/'+pose+'-'+view+'.png',Buffer.from(png,'base64'))
  }
  // The illustrated front and side both show a little of the far ear.
  const pairs=[]
  for(const [i,view] of views.entries())pairs.push([view,await render('crossed',view,[13,34,78,180][i])])
  const compare=await page.evaluate(async pairs=>{
    const canvas=document.createElement('canvas')
    canvas.width=1780;canvas.height=3960
    const ctx=canvas.getContext('2d')
    ctx.fillStyle='white';ctx.fillRect(0,0,canvas.width,canvas.height)
    ctx.imageSmoothingQuality='high'
    for(let [i,[view,png]] of pairs.entries()){
      const ref=new Image(),model=new Image()
      ref.src='./refs/'+view+'.png';model.src='data:image/png;base64,'+png
      await Promise.all([ref.decode(),model.decode()])
      const y=i*990,sz=920*1.105
      ctx.drawImage(ref,(890-ref.width)/2,y)
      ctx.save()
      ctx.beginPath()
      ctx.rect(890,y,890,990)
      ctx.clip()
      ctx.drawImage(model,1335-sz/2+(view==='side'?68:0),y+486-sz/2,sz,sz)
      ctx.restore()
    }
    return canvas.toDataURL().split(',')[1]
  },pairs)
  await writeFile(root+'renders/compare.png',Buffer.from(compare,'base64'))
  console.log('Saved renders and comparison')
}catch(error){
  if(browser)throw error
  console.warn('Server or Chrome unavailable. Using the offline rasteriser.',error.message)
  await import('./raster.mjs')
}finally{await browser?.close();if(server.listening)server.close()}
