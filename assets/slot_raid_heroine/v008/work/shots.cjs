const {open}=require('./inspect.cjs'),{load,render}=require('./io.cjs');
(async()=>{
const m=await open(),model=await load('delivery/heroine.glb')
const pose=(s,t)=>m.pose(m.clips.findIndex(c=>c.name==s),t)
const full=(angle,clip,t,weights)=>({angle,y:.90,h:1.92,pose:clip?pose(clip,t):null,weights})
render(model,384,640,[0,45,90,180,-45,-90].map(a=>full(a)),'evidence/views.png')
render(model,260,330,[['Idle',0],['Run',.20],['Run',.32],['Kick',.844],['Stop',.36]].map(([c,t])=>({pose:pose(c,t),x:-.05,y:.815,h:.47})), 'evidence/band.png')
const face=(weights={},angle=0)=>({angle,weights,h:.255,y:1.522,z:.09})
render(model,386,310,[face(),face({'Blink.R':1,Smile:1}),face({'Blink.L':1,'Blink.R':1,'Joy.L':1,'Joy.R':1,Smile:.95,JawOpen:.74,BrowUp:.22}),face({'Blink.R':.5,'Blink.L':.5,LookLeft:1,Smile:.5,JawOpen:.5}),face({LookRight:1,LookUp:.5,BrowUp:1},27)],'evidence/face.png')
render(model,430,620,[full(0,'Idle',1.25),full(-36,'Walk',0),full(90,'Run',.40),full(-38,'Kick',.72),full(-90,'Stop',.31)],'evidence/motion.png')
for(let [name,views] of Object.entries({
 poses:[full(0,'Hip',1),full(0,'Hat',1),full(0,'Turn',1),full(50,'Hat',1)],
 steps:[0,.12,.25,.38,.50,.68,.83].map(t=>full(90,'Walk',.98*t)),
 run:[0,.12,.25,.38,.50,.68,.83].map(t=>full(90,'Run',.72*t)),
 kickseq:[0,.25,.49,.71,.93,1.24,1.64].map(t=>full(90,'Kick',t))
}))render(model,396,520,views,'evidence/'+name+'.png')
})()
