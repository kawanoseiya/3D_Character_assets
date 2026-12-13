const fs=require('fs'),path=require('path'),{pathToFileURL}=require('url')
module.exports=async function compare(browser){
 const latest=process.argv.includes('--latest')
 const results=latest?JSON.parse(fs.readFileSync('evidence/matched.json')):{}
 for(const version of latest?['v008']:['v006','v007','v008']){
  const p=await browser.newPage({viewport:{width:1220,height:850}})
  const errors=[],r=results[version]={errors}
  p.on('pageerror',e=>errors.push(e.message))
  await p.goto(pathToFileURL(path.resolve('../'+version+'/delivery/index.html')).href,{timeout:80000})
  await p.waitForFunction(()=>document.body.dataset.full,null,{timeout:45000})
  const click=async s=>p.locator(s).evaluate(b=>b.click())
  const seek=async t=>p.locator('#seek').evaluate((e,t)=>{e.value=t;e.dispatchEvent(new Event('input'))},t)
  const capture=async n=>{
    r[n]=await p.evaluate(async()=>{for(let j=0;j<3;j++)await new Promise(requestAnimationFrame);return window.report()})
    await p.screenshot({path:'evidence/'+version+'-'+n+'.png',clip:{x:233,y:284,width:420,height:362}})
  }
  r.ms=await p.evaluate(()=>+document.body.dataset.ready)
  await click('[data-clip=Idle]');await click('[data-view=portrait]');await click('[data-look="0"]')
  for(const side of ['R','L']){
    await click('[data-view=portrait]');await click('[data-face='+side+']')
    await seek(.05);await capture(side)
    await seek(.252);await capture(side+'-blink')
    await seek(.35)
    await p.mouse.move(447,400);await p.mouse.down();await p.mouse.move(side==='R'?513:381,400);await p.mouse.up()
    await capture(side+'-turn')
  }
  await click('[data-view=front]');await click('[data-face=smile]')
  for(const look of [0,1]){
    await click('[data-look="'+look+'"]');await click('[data-clip=Run]')
    r['run'+look]=await p.evaluate(async()=>{
     async function frames(n){let t=performance.now();for(let i=0;i<n;i++)await new Promise(requestAnimationFrame);return n*1000/(performance.now()-t)}
     await frames(30)
     const fps=await frames(180),z=window.report(),c=document.querySelector('canvas')
     return {fps,look:z.look,mode:z.faceMode,clip:z.clip,tri:z.tri,width:c.width,height:c.height,glError:z.glError}
    })
  }
  console.log(version,r.ms,r.run0,r.run1,errors)
  await p.close()
  fs.writeFileSync('evidence/matched.json',JSON.stringify(results,null,2))
 }
}
