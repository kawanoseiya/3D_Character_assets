const fs=require('fs'),{pathToFileURL}=require('url'),path=require('path')
const {chromium}=require(require.resolve('playwright',{paths:[process.env.HOME+'/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules',process.cwd()]}))
;(async()=>{
 const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-unsafe-swiftshader','--disable-background-networking']})
 try{
 if(process.argv.includes('--compare')){await require('./compare.cjs')(browser);return}
 const p=await browser.newPage({viewport:{width:1220,height:850}}),errors=[]
 p.on('pageerror',e=>{errors.push(e.message);console.log(e.message)})
 p.on('console',m=>{if(m.type()==='error'){errors.push(m.text());console.log(m.text().slice(0,250))}})
 await p.goto(pathToFileURL(path.resolve('delivery/index.html')).href,{timeout:80000})
 await p.waitForFunction(()=>document.body.dataset.full||document.querySelector('#loading')?.textContent.includes('失敗'),null,{timeout:32000})
 const results={fullMs:await p.evaluate(()=>+document.body.dataset.full),breakdown:await p.evaluate(()=>window.times),version:browser.version(),firstFrameMs:await p.evaluate(()=>+document.body.dataset.ready),errors}
 console.log(results);
 const click=s=>p.locator(s).evaluate(b=>b.click())
 async function shot(name){await p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(true)))));await p.screenshot({path:'evidence/'+name+'.png',timeout:45000});results[name]=await p.evaluate(()=>window.report())}
 const seek=t=>p.locator('#seek').evaluate((e,t)=>{e.value=t;e.dispatchEvent(new Event('input'))},t)
 if(!process.argv.includes('--timing')) await shot('opening')
 await click('[data-view=front]')
 if(process.argv.includes('--timing')){
  await click('[data-clip=Run]');await click('[data-face=smile]')
  results.fps=await p.evaluate(async()=>{const t=performance.now();for(let i=0;i<180;i++)await new Promise(r=>requestAnimationFrame(r));return 180000/(performance.now()-t)})
  results.check=await p.evaluate(()=>window.report())
  fs.writeFileSync('evidence/second.json',JSON.stringify(results,null,2))
  console.log(results.fps);return
 }
 await click('[data-clip=Idle]');await click('[data-view=portrait]');await seek(.05)
 for(const [n,t] of [['neutral',0],['blink',1.51],['glance',2.1],['reply',3.28],['rest',4.88]]){
  await seek(t/6);await shot('live-'+n)
 }
 await click('[data-view=front]');await click('[data-face=soft]');await seek(.05)
 for(const n of ['front','side','back']){
  await click('[data-view='+n+']')
  await shot('shape-'+n)
 }
 await click('[data-view=front]')
 await click('[data-clip=Stretch]');await seek(.21);await shot('reach')
 await click('[data-clip=Hip]');await click('[data-look="2"]');await seek(.32);await shot('hip-shape')
 await click('[data-clip=Idle]');await click('[data-view=portrait]');await seek(.05)
 if(process.argv.includes('--shape')){
  await click('[data-view=front]');await click('[data-look="0"]');await shot('dress')
  fs.writeFileSync('evidence/shape.json',JSON.stringify(results,null,2))
  if(errors.length)process.exitCode=1
  return
 }
 await click('[data-look="0"]')
 for(const n of ['soft','smile','beam','R']){await click('[data-face='+n+']');await shot('face-'+n)}
 await click('[data-face=soft]');await click('[data-view=front]')
 for(const k of [0,4,1,2,3,0]){
  await click('[data-look="'+k+'"]');await shot(k===0&&results['outfit-0']?'return':'outfit-'+k)
 }
 await click('[data-look="1"]')
 for(const n of ['Peace','Shoulder','Walk','Lounge','Kick']){
  await click('[data-clip='+n+']');await seek(n==='Kick'?.42:.17);await shot('swim-'+n)
 }
 await click('[data-look="0"]');await click('[data-face=auto]');await click('[data-clip=Chin]')
 if(process.argv.includes('--focus')){
  fs.writeFileSync('evidence/focus.json',JSON.stringify(results,null,2))
  if(errors.length)process.exitCode=1
  return
 }
 await click('[data-view=upper]');await seek(.13);await shot('chin')
 for(const name of ['Sweep','Peace','Frame','Invite','Stretch','Kiss','Wave','Shoulder','Relax','Heart','Cross','Runway']){
  await click('[data-clip='+name+']');await seek(name==='Kiss'?.49:.16);await shot(name.toLowerCase())
 }
 await click('[data-clip=Wave]');await seek(.16)
 await p.locator('#rightHand').selectOption('v');await p.locator('#leftHand').selectOption('fist');await shot('custom')
 await click('[data-view=front]')
 for(const name of ['Lounge','Prone']){await click('[data-clip='+name+']');await seek(.18);await shot(name.toLowerCase())}
 if(await p.locator('#leftHand').inputValue()!=='auto')throw Error('Hand reset')
 await click('[data-clip=Idle]');await click('#reset');await seek(0);await shot('full');await click('#compare');await p.evaluate(()=>document.querySelector('#ref').decode());await shot('compare');await click('#compare')
 await click('[data-face=glance]');await click('[data-clip=Hat]');await seek(.27);await shot('hat')
 await click('[data-clip=Hip]');await seek(.35);await shot('hip')
 await click('[data-clip=Turn]');await seek(.6);await shot('turn')
 await click('[data-clip=Walk]');await seek(.03);await shot('walk')
 await click('[data-view=portrait]');await click('[data-clip=Idle]');await seek(.33);await shot('glance')
 await click('[data-face=L]');await shot('wink')
 await click('[data-view=front]');await click('[data-clip=Run]');await click('[data-face=smile]')
 results.timing=await p.evaluate(async()=>{
 const gpu=document.querySelector('canvas').getContext('webgl2'),ext=gpu.getExtension('WEBGL_debug_renderer_info')
 const device=ext?gpu.getParameter(ext.UNMASKED_RENDERER_WEBGL):'unknown'
 let before=window.report(),samples=[],t=performance.now(),last=t
 for(let i=0;i<180;i++){await new Promise(r=>requestAnimationFrame(r));let t1=performance.now();samples.push(t1-last);last=t1}
 return {fps:180000/(performance.now()-t),samples,before,after:window.report(),device}})
 await seek(.25);await click('[data-gem=teal]');await shot('combo')
 await p.evaluate(()=>{document.querySelector('#chest').value=0;document.querySelector('#thigh').value=0})
 await shot('rigid')
 await p.evaluate(()=>{document.querySelector('#chest').value=1;document.querySelector('#thigh').value=1})
 await click('[data-clip=Kick]');await seek(.422);await click('[data-gem=off]');await click('#light');await shot('kick')
 await click('[data-clip=Stop]');await click('[data-view=side]');await seek(.18);await shot('brake');await seek(.97);await shot('settled')
 await click('[data-view=front]');await click('#light');await click('[data-clip=Idle]');await seek(0);await click('#reset')
 await shot('noGem');await click('[data-gem=teal]');await shot('teal')
 fs.writeFileSync(process.argv.includes('--repeat')?'evidence/repeat.json':'evidence/browser.json',JSON.stringify(results,null,2));console.log(results.firstFrameMs,results.timing.fps,results.timing.device,results.combo);if(errors.length)process.exitCode=1
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
