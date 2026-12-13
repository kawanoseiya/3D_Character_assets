const {load,render}=require('./io.cjs')
;(async()=>{const model=await load('delivery/heroine.glb')
for(const [i,n] of model.g.meshes.entries())if(!['Legs','Bodice','Gloves','Neckline','Choker','Boots','Bracelets','GarterHeart'].includes(n.name))model.meshes[i].ids=[]
render(model,300,640,[0,70,180].map(angle=>({angle,y:.744,h:1.53})),'work/layers.png')
})()
