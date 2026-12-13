const {load,T,render}=require('./io.cjs'),{open}=require('./inspect.cjs')
;(async()=>{
 const m=await open(),model=await load('delivery/heroine.glb')
 const shots=[]
 for(const [c,angle] of [['Idle',0],['Idle',53],['Idle',90],['Shoulder',0],['Chin',60]]){
  const pose=m.pose(m.clips.findIndex(a=>a.name===c),.54)
  const pt=new T.Vector3(0,1.468,.036).applyMatrix4(pose[m.skin.skeleton.bones.findIndex(b=>b.name==='Head')])
  shots.push({pose,angle,x:pt.x,y:pt.y,z:pt.z,h:.405,weights:{Smile:.5,JawOpen:0}})
 }
 render(model,315,430,shots,'work/neck.png')
})()
