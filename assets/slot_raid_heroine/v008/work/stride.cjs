const {open}=require('./inspect.cjs'),{T,load}=require('./io.cjs'),fs=require('fs')
const {Vector3:V,Quaternion:Q}=T
const keys=require('../../v006/evidence/keys.json').clips
const stats={}
;(async()=>{
 const m=await open(),{g}=await load('delivery/heroine.glb')
 for(let [i,c] of m.clips.entries()){
  let clip=keys[c.name],side=c.name==='Walk'?.60:.36,D=c.name==='Walk'?.98:.72,L=c.name==='Walk'?.976:1.85
  const b=m.skin.skeleton.bones,idx=name=>g.skins[0].joints.findIndex(j=>g.nodes[j].name===name)
  let dist=0,contact=0,height=0,min=180,max=0,kneeSpeed=0,deltaY=0,arm=0,last={},jointPeak=0
  const p=(n)=>b[idx(n)].getWorldPosition(new V())
  let start,finish
  let stride=['Walk','Run'].includes(c.name)
  for(let j=0;j<clip.frames.length;j++){
   const time=j*c.duration/(clip.frames.length-1),mat=m.pose(i,Math.min(c.duration-.000001,time))
   const points=b.map(x=>x.getWorldPosition(new V()))
   if(j===0)start=points
   finish=points
   const w=p('Hips')
   if(j){deltaY=Math.max(deltaY,Math.abs(w.y-last.y));jointPeak=Math.max(jointPeak,...points.map((v,k)=>v.distanceTo(last.pts[k])))}
   last.y=w.y;last.pts=points
   for(let [s,l] of [[-1,'.R'],[1,'.L']]){
    const f=p('Foot'+l),hip=p('Thigh'+l),knee=p('Shin'+l)
    let bend=knee.clone().sub(hip).angleTo(f.clone().sub(knee))*180/Math.PI
    if(j)kneeSpeed=Math.max(kneeSpeed,Math.abs(bend-last[l]))
    last[l]=bend;min=Math.min(min,bend);max=Math.max(max,bend)
    const phase=(time/D+(s===1?.5:0))%1,phi=phase>.9999?0:phase
    if(stride&&phi<side){
     const t=clip.frames[j].contact[l],pivot=t[1]<0?-.044:.172
     const base=new V(s*.12556,0,-.0438+pivot).applyMatrix4(mat[idx('Foot'+l)])
     let err=Math.hypot(base.x-(s*(c.name==='Walk'?.069:.074)+s*Math.sin(5*Math.PI/180)*pivot),base.z-(-.0438+(c.name==='Walk'?.244:.273)-phi*L+Math.cos(5*Math.PI/180)*pivot))
     dist=Math.max(dist,err);height=Math.max(height,Math.abs(base.y));contact++
     if(phi<.015&&p('Hand'+l).z<p('Hand'+(s===1?'.R':'.L')).z)arm++
    }
   }
  }
  const loop=['Kick','Stop'].includes(c.name)?null:Math.max(...finish.map((x,k)=>x.distanceTo(start[k])))
  stats[c.name]={contact,arm,driftMM:1000*dist,loopMM:loop===null?null:loop*1000,min,max,kneeDegPerKey:kneeSpeed,hipMM:deltaY*1000,jointMM:jointPeak*1000}
 }
 const out=JSON.stringify(stats,(k,v)=>typeof v==='number'?+v.toFixed(3):v,1)
 console.log(out);fs.writeFileSync('evidence/stride.json',out)
})()
