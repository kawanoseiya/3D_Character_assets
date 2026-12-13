const fs=require('fs'),{PNG}=require('pngjs'),assert=require('assert')
const read=name=>PNG.sync.read(fs.readFileSync('evidence/'+name+'.png'))
const clips=require('../evidence/browser.json')
function sheet(path,rows,width,height){
 const out=new PNG({width:width*rows[0].length,height:height*rows.length})
 rows.forEach((row,j)=>row.forEach((name,i)=>{
  const src=read(name)
  PNG.bitblt(src,out,447-width/2,430-height/2,width,height,i*width,j*height,width,height)
 }))
 fs.writeFileSync('evidence/'+path+'.png',PNG.sync.write(out))
}
sheet('portraits',[['sweep','chin','frame','peace'],['stretch','relax','wave','invite'],['shoulder','cross','kiss','heart']],510,700)
sheet('stances',[['runway','hat','hip','turn']],480,700)
sheet('reclining',[['lounge','prone']],790,502)
sheet('fingers',[['wave','custom']],558,700)
let a=read('wave'),b=read('custom'),delta=[0,0]
for(let y=85;y<780;y++)for(let x=60;x<830;x++){
 let k=(y*a.width+x)*4
 if(a.data.readUInt32BE(k)!==b.data.readUInt32BE(k))delta[x>446?1:0]++
}
assert(delta.every(n=>n>0))
const qa=require('../evidence/qa.json'),list=Object.keys(qa.clips)
const tested=new Set(Object.values(clips).filter(v=>v?.clip&&v.glError===0).map(v=>v.clip))
assert(list.every(n=>tested.has(n)))
const result={changedPixels:delta,shown:[...tested],sameGLB:require('../evidence/verify.json').glbEmbedded,bytes:['heroine.glb','index.html'].map(name=>fs.statSync('delivery/'+name).size),fps:clips.timing.fps,ms:clips.firstFrameMs,triangles:qa.triangles}
console.log(result)
fs.writeFileSync('evidence/display.json',JSON.stringify(result,null,2))
