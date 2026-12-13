const {open}=require('./inspect.cjs'),{load,T}=require('./io.cjs'),fs=require('fs'),assert=require('assert'),hash=x=>require('crypto').createHash('sha256').update(x).digest('hex')
;(async()=>{
const m=await open(),a=await load('delivery/heroine.glb'),b=await load('../v003/delivery/heroine.glb'),g=a.g
let shapes=new Set(),maxWeights=0,weightError=0,count=0,minimum=999,maximum=-999
const parts={}
a.meshes.forEach((mesh,i)=>{
 let name=g.meshes[i].name
 parts[name]=mesh
 for(let k of Object.keys(mesh.morphs))shapes.add(k)
 for(let key of ['POSITION','TEXCOORD_0','JOINTS_0','WEIGHTS_0','ids'])if(mesh[key]&&!(name==='Gloves'&&['JOINTS_0','WEIGHTS_0'].includes(key))&&!(key==='POSITION'&&['Face','Iris','Lashes_Brows'].includes(name)))assert.deepStrictEqual(mesh[key],b.meshes[i][key])
 for(const k of Object.keys(b.meshes[i].morphs))if(!['Iris','Face','Lashes_Brows','Mouth','Tongue','Lid.R','Lid.L'].includes(name))assert.deepStrictEqual(mesh.morphs[k],b.meshes[i].morphs[k])
 count+=mesh.ids.length/3
 for(let j=0;j<mesh.POSITION.length;j+=3){
 let y=mesh.POSITION[j+1];minimum=Math.min(y,minimum);maximum=Math.max(y,maximum)
 let w=mesh.WEIGHTS_0.subarray(j/3*4,j/3*4+4)
 assert(w.every(Number.isFinite)&&w.every(v=>v>=0));maxWeights=Math.max(maxWeights,w.filter(v=>v>0).length);weightError=Math.max(weightError,Math.abs(1-w.reduce((s,v)=>s+v,0)))
 }
})
const rep={sha256:hash(fs.readFileSync('delivery/heroine.glb')),triangles:count,maxWeights,weightError,minimum,maximum,bones:g.skins[0].joints.length,shapes:[...shapes],textures:[b,a].map(d=>d.images.map(x=>[x.width,x.height])),uvAndTopologyPreserved:true,editedParts:["Face","Iris","Lashes_Brows","Mouth","Tongue","Lid.L","Lid.R","Gloves"],clips:{}}
const v=new T.Vector3()
function each(mesh,pose,fn){
 let p=mesh.POSITION
 for(let i=0;i<p.length;i+=3){
 let x=p[i],y=p[i+1],z=p[i+2],X=0,Y=0,Z=0
 for(let k=i/3*4;k<i/3*4+4;k++){
 const w=mesh.WEIGHTS_0[k];if(!w)continue
 const e=pose[mesh.JOINTS_0[k]].elements
 X+=w*(e[0]*x+e[4]*y+e[8]*z+e[12]);Y+=w*(e[1]*x+e[5]*y+e[9]*z+e[13]);Z+=w*(e[2]*x+e[6]*y+e[10]*z+e[14])
 }
 fn(X,Y,Z,i)
 }
}
for(let [ci,clip] of m.clips.entries()){
 let frames=[],fps=clip.duration===4?12:60
 for(let j=0;j<Math.round(fps*clip.duration);j++){
 const pose=m.pose(ci,j/fps)
 let low=99,rt=99,lt=99,cross=0,peak=0,minGap=99
 each(parts.Boots,pose,(x,y,z,i)=>{low=Math.min(low,y);if(parts.Boots.POSITION[i]>0)lt=Math.min(lt,y);else rt=Math.min(rt,y)})
 if(['Lounge','Prone'].includes(clip.name)){
  let f={low,lt,rt}
  for(const name of ['Curls','Skirt','Sleeves','Gloves','Legs','Bodice']){
   let min=Infinity
   each(parts[name],pose,(x,y,z)=>min=Math.min(min,y))
   f[name]=min
  }
  frames.push(f)
  continue
 }
 // 1cm broad-phase bins in the x/y projection, dorsal surface approximation
 let grid=new Map()
 for(let n of ['Bodice','Skirt','Neckline','Sleeves']){
 each(parts[n],pose,(x,y,z,i)=>{let k=Math.round(x*100)+200*Math.round(y*100);grid.set(k,Math.min(z,grid.get(k)??10))})
 }
 each(parts.Curls,pose,(x,y,z,i)=>{
 if(parts.Curls.POSITION[i+1]>1.33)return
 let k=Math.round(x*100)+200*Math.round(y*100),rear=grid.get(k);if(rear===undefined)return
 minGap=Math.min(minGap,rear-z)
 if(z>rear+.004){cross++;peak=Math.max(peak,z-rear)}
 })
 frames.push({low,lt,rt,cross,peak,minGap})
 }
 const range=k=>[Math.min(...frames.map(f=>f[k])),Math.max(...frames.map(f=>f[k]))].map(n=>Math.round(n*1000)/1000)
 let stats=Object.fromEntries(Object.keys(frames[0]).map(k=>[k,range(k)]))
 rep.clips[clip.name]={stats,fps,frames}
 console.log(clip.name,stats)
}
fs.writeFileSync('evidence/qa.json',JSON.stringify(rep,null,2))
console.log({...rep,clips:undefined})
})()
