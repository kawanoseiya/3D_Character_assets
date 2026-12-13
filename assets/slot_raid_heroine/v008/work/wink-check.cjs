const fs=require('fs'),assert=require('assert/strict'),{PNG}=require('pngjs'),report=require('../evidence/matched.json')
const records={},sheet=new PNG({width:3*362,height:2*300})
for(const [i,n] of ['v006','v007','v008'].entries()){
 let r=report[n]
 assert.deepEqual(r.errors,[])
 records[n]={}
 for(const id of ['R','L','R-blink','L-blink','R-turn','L-turn']){
  const shot=r[id],side=id[0],m=Object.fromEntries(shot.morphs.map(([k,...v])=>[k,v]))
  const closed=m.Face[side==='R'?0:1],other=m.Face[side==='R'?1:0],gaze=Math.max(...m.Iris.slice(2))
  records[n][id]={closed,other,gaze,at:shot.at,mode:shot.faceMode}
  if(n==='v008'){
    assert(closed>.99&&other<.1)
    if(id.endsWith('turn'))assert(gaze>.15)
  }
 }
 for(const [j,id] of ['R-blink','L-blink'].entries()){
  const src=PNG.sync.read(fs.readFileSync('evidence/'+n+'-'+id+'.png'))
  PNG.bitblt(src,sheet,31,41,362,300,i*362,j*300)
 }
}
fs.writeFileSync('evidence/overlap.png',PNG.sync.write(sheet))
fs.writeFileSync('evidence/winks.json',JSON.stringify(records,null,2))
