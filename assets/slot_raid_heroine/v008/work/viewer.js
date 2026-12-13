import {load} from './render.js'
const $=s=>document.querySelector(s),box=$('#scene'),stage=$('#stage'),seek=$('#seek')
async function start(){
const times=window.times={html:performance.now()}
const txt=$('#asset').textContent
const zip=Uint8Array.fromBase64?Uint8Array.fromBase64(txt):Uint8Array.from(atob(txt),s=>s.charCodeAt(0))
const buf=require('./unpack.cjs')(zip).buffer
times.decode=performance.now()
const gltf=await load(buf,box,times),cam=gltf.camera
const targets=gltf.items.filter(o=>o.morphTargetDictionary&&!o.motion),gems=gltf.items.filter(o=>o.name.startsWith('Charm'))
let angle=0,h=1.96,y=.9,playing=true,action={time:0},clip
const controls={}
for(let [n,title] of Object.entries({'Blink.R':'右まぶた','Blink.L':'左まぶた',BrowUp:'眉',Smile:'笑み',JawOpen:'口の開き',x:'視線　左右',y:'視線　上下'})){
 let el=document.createElement('label')
 el.innerHTML='<span>'+title+'</span><input id="'+n+'" type="range" min="'+(n.length===1?-1:0)+'" max="1" step=".01" value="0">'
 $('#sliders').appendChild(el);controls[n]=el.lastChild
}
let emotion=0,opening=0,look=1,faceMode='auto',fade=1,clock=0
const ease=x=>{let v=Math.max(0,Math.min(1,x));return v*v*(3-2*v)}
function update(){
 const portrait=!['Walk','Run','Kick','Stop'].includes(clip.name)
 const t=clock%8.4,auto=faceMode==='auto'||faceMode==='glance'
 const pulse=(a,b,c,d,t)=>ease((t-a)/(b-a))*ease((d-t)/(d-c))
 const winkPreset=faceMode==="R"||faceMode==="L"
 const blink=winkPreset?0:Math.max(...[1.51,4.21,4.54,7.49].map(a=>pulse(a-.082,a,a+.018,a+.158,t)))
 const glance=pulse(1.39,1.54,2.38,2.76,t)-.72*pulse(4.18,4.32,5.42,5.75,t)
 const response=pulse(2.58,3.17,3.48,4.12,t)+.57*pulse(5.7,6.3,6.8,7.34,t)
 const breath=Math.sin(t*Math.PI/2.1), wink=clip.name==='Peace'?pulse(.41,.54,.78,.98,action.time):0
 const half=faceMode==='glance'?.22:portrait?.018+.075*response:.012
 const turn=clip.name==='Turn'?.20:clip.name==='Hat'?-.17:0
 const gx=Math.min(.78,Math.max(-.78,1.22*Math.sin(angle-turn)))+glance*.37
 const v={x:Math.min(1,Math.max(-1,gx)),y:.07*breath-.16*Math.abs(glance),
  Smile:portrait?.18+.57*response+.055*breath:.12,
  JawOpen:portrait?.52*pulse(2.9,3.21,3.45,3.98,t):0,
  BrowUp:.14+.16*pulse(2.4,2.77,3.11,3.86,t)+.11*pulse(5.4,5.97,6.27,6.82,t),
  'Blink.L':half+(1-half)*blink,'Blink.R':Math.max(wink,half+(1-half)*blink)}
 if(!auto)for(let k of Object.keys(controls))v[k]=+controls[k].value
 if(!auto && faceMode!=='manual' && faceMode!=='beam'){
  v.x=Math.max(-.9,Math.min(.9,gx));v.y+=.056*breath
  v.BrowUp+=.05*breath
  for(const side of ['R','L'])v['Blink.'+side]=Math.max(v['Blink.'+side],blink)
 }
 if(faceMode==='beam'){v.JawOpen*=.94+.06*breath;v.Smile*=.96+.04*breath}
 for(const side of ['L','R']){
  const closed=side===faceMode||faceMode==='beam'
  v['Joy.'+side]=v['Blink.'+side]*(closed?1:auto&&side==='R'?wink:0)

 }
 if(auto&&wink>0)v['Blink.L']=half+(v['Blink.L']-half)*(1-ease(wink/.35))
 if(v['Blink.R']>.96&&v['Blink.L']>.96){v.x=0;v.y=0}
 emotion=v.Smile;opening=v.JawOpen
 for(let o of targets)for(let [k,i] of Object.entries(o.morphTargetDictionary)){
  const val=v[k]??Math.max(0,({LookLeft:1,LookRight:-1,LookUp:1,LookDown:-1})[k]*(/Up|Down/.test(k)?v.y:v.x))
  o.morphTargetInfluences[i]=val||0
 }
}
function group(name,fn){
 const els=[...document.querySelectorAll('[data-'+name+']')]
 for(const el of els)el.onclick=()=>{for(const a of els)a.classList.toggle('on',a===el);fn(el.dataset[name])}
}
let scale=.8
function resize(){
 let w=box.clientWidth,H=box.clientHeight
 const W=Math.round(w*scale),height=Math.round(H*scale)
 if(gltf.canvas.width!==W)gltf.canvas.width=W
 if(gltf.canvas.height!==height)gltf.canvas.height=height
}
new ResizeObserver(resize).observe(box)
function play(v){playing=v;$('#play').textContent=v?'停止':'再生'}
const hands={'.R':$('#rightHand'),'.L':$('#leftHand')}
for(const el of Object.values(hands))for(const [key,title] of Object.entries({auto:'自動',soft:'自然',open:'開く',point:'人差し指',v:'ピース',fist:'握る',arc:'軽く曲げる',fold:'指を揃える'}))el.add(new Option(title,key))
const floor=n=>n==='Lounge'||n==='Prone'
let view='front',x=0,elevation=0
function camera(preset){
 view=preset
 const n=clip.name,low=floor(n),detail=view==='portrait',upper=view==='upper',tall=n==='Stretch'
 angle=({side:Math.PI/2,back:Math.PI})[view]??(n==='Prone'?-.63:0)
 elevation=low?(n==='Prone'?1.24:.46):0
 x=low&&(detail||upper)?(detail?-.50:-.34):0
 y=low?(detail?.488:upper?.39:.37):detail?1.545:upper?(tall?1.335:1.25):tall?.98:.9
 h=low?(detail?.72:upper?.94:1.16):detail?.575:upper?(tall?1.51:1.24):tall?2.16:1.96
}
function change(n){
 if(clip&&!floor(clip.name)&&!floor(n)){gltf.freeze();fade=0}else fade=1
 for(const el of Object.values(hands))el.value='auto'
 clock=0
 clip=gltf.animations.find(c=>c.name===n)
 camera(view);action.time=0;seek.value=0;play(true)
}
group('clip',change)
seek.oninput=()=>{play(false);fade=1;clock=+seek.value*clip.duration;action.time=+seek.value*(clip.duration-.0001)}
$('#play').onclick=()=>{if(action.time===clip.duration)action.time=0;play(!playing)}
group('view',camera)
function clear(){for(const el of Object.values(controls))el.value=0}
$('#reset').onclick=()=>{faceMode='manual';clear();document.querySelectorAll('[data-face]').forEach(a=>a.classList.remove('on'))}
for(let ctl of Object.values(controls))ctl.oninput=()=>{faceMode='manual';document.querySelectorAll('[data-face]').forEach(a=>a.classList.remove('on'))}
group('face',n=>{
 clear();faceMode=n
 if(n==='glance'||n==='auto')return
 if(n==='surprise'){controls.JawOpen.value=.86;controls.BrowUp.value=1;controls.y.value=.36;return}
 controls.Smile.value=n==='soft'?.68:.95;controls.BrowUp.value=n==='soft'?.15:.22
 if(n==='beam'){controls['Blink.L'].value=1;controls['Blink.R'].value=1;controls.JawOpen.value=.74}
 if(n==='soft'||n==='smile')controls['Blink.L'].value=controls['Blink.R'].value=n==='soft'?.035:.09
 if(n==='smile')controls.JawOpen.value=.62
 if(n==='R'||n==='L')controls['Blink.'+n].value=1
})
group('look',n=>{
 look=+n;$('#gemOptions').hidden=look>0&&look<4
})
group('gem',n=>{for(const o of gems){o.visible=n!=='off';if(o.name==='CharmRuby')o.material.color.setHex(n==='teal'?0x12d7bd:0xd1234a)}})
$('#compare').onclick=e=>{if(!$('#ref').src)$('#ref').src=$('#ref').dataset.src;$('#ref').hidden=!$('#ref').hidden;e.target.classList.toggle('on',!$('#ref').hidden);resize()}
$('#light').onclick=e=>stage.classList.toggle('dark',e.target.classList.toggle('on'))
let last
box.onpointerdown=e=>{box.setPointerCapture(e.pointerId);last=e.clientX}
box.onpointermove=e=>{if(box.hasPointerCapture(e.pointerId)){angle-=(e.clientX-last)*.009;last=e.clientX}}
box.addEventListener('wheel',e=>{e.preventDefault();h=Math.min(2.65,Math.max(.32,h*Math.exp(e.deltaY*.001)))},{passive:false})
$('[data-clip=Idle]').click()
$('[data-view=front]').click()
$('[data-face=auto]').click()
$('[data-look="1"]').click()
resize()
let now=performance.now()
function tick(t){
 if(playing){
 const dt=Math.min(.1,Math.max(0,t-now)/1000)*(+$('#rate').value)
 clock+=dt;fade=Math.min(1,fade+dt/.29);action.time+=dt
 if(action.time>=clip.duration&&clip.name==='Stop'){action.time=clip.duration;play(false)}
 else action.time%=clip.duration
 seek.value=action.time/clip.duration}
 const nextScale=playing&&h>1.65?.8:1
 if(scale!==nextScale){scale=nextScale;resize()}
 now=t;update()
 let ratio=box.clientWidth/box.clientHeight,low=floor(clip.name),H=Math.max(h,(low?(view==='portrait'?.72:view==='upper'?1.14:2.04):view==='portrait'?.48:view==='upper'?1.03:1.19)/ratio)
 cam.left=-H*ratio/2;cam.right=-cam.left;cam.top=H/2;cam.bottom=-cam.top
 cam.position.set(x+4*Math.sin(angle),y+elevation,4*Math.cos(angle));cam.lookAt(x,y,0);cam.updateProjectionMatrix()
 box.classList.toggle('close',h<1.7);box.classList.toggle('floor',low&&h>=1.16&&H<1.5)
 gltf.draw(clip,action.time,stage.classList.contains('dark'),ease(fade),{look,joy:emotion,jaw:opening,hands:{'.L':hands['.L'].value,'.R':hands['.R'].value},chest:+$('#chest').value,thigh:+$('#thigh').value})
 requestAnimationFrame(tick)
}
times.setup=performance.now()
tick(now)
times.draw=performance.now()
document.querySelector('.badge').textContent='3D　/　精細化中'
requestAnimationFrame(async()=>{
 await gltf.mipmaps()
 requestAnimationFrame(()=>{
 document.querySelector('.badge').textContent='3D　/　V008'
 document.body.dataset.full=performance.now()
 })
})
$('#loading').hidden=true;document.body.dataset.ready=performance.now()
window.report=()=>({look,faceMode,clip:clip.name,fade,at:action.time,scale,...gltf.report(),visible:gems.map(o=>o.visible),morphs:targets.map(o=>[o.name,...o.morphTargetInfluences])})
}
start().catch(e=>{$('#loading').textContent='読み込みに失敗しました。';console.error(e);throw e})
