const {load,render}=require('./io.cjs')
;(async()=>{
 const m=await load(process.argv[2]||'delivery/heroine.glb')
 let shots=[]
 for(const [side,angle,f] of [['R',0,.55],['R',0,.85],['R',0,1],['L',0,1],['R',-37,1],['L',37,1],['R',0,0]]){
   shots.push({angle,weights:{['Blink.'+side]:f,['Joy.'+side]:f,Smile:.95,BrowUp:.22},y:1.533,h:.177,z:.092})
 }
 render(m,312,184,shots,process.argv[3]||'evidence/eyes.png')
 let lid=m.meshes[m.g.meshes.findIndex(a=>a.name==='Lid.R')];console.log(lid.POSITION.slice(0,24),lid.ids.slice(0,24))
})()
