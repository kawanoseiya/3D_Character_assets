const {load,render}=require('./io.cjs'),fs=require('fs'),assert=require('assert'),{PNG}=require('pngjs'),crypto=require('crypto')
const sha=b=>crypto.createHash('sha256').update(b).digest('hex')
;(async()=>{
const file=fs.readFileSync('delivery/heroine.glb'),html=fs.readFileSync('delivery/index.html','utf8')
const embedded=Buffer.from(require('./unpack.cjs')(Buffer.from(html.match(/id="asset"[^>]*>([^<]+)/)[1],'base64')))
const len=embedded.readUInt32LE(12),meta=JSON.parse(embedded.toString('utf8',20,20+len))
meta.images.forEach((img,i)=>{
 const tex=Buffer.from(html.split('id="tex'+i+'"')[1].split('base64,')[1].split('"')[0],'base64')
 const v=meta.bufferViews[img.bufferView]
 assert.equal(tex.length,v.byteLength);tex.copy(embedded,28+len+v.byteOffset)
})
assert(file.equals(embedded))
const {strictEqual}=assert
const now=await load('delivery/heroine.glb'),old=await load('../v003/delivery/heroine.glb')
const original=await require('./inspect.cjs').open()
const face=original.g.scene.getObjectByName('Face')
original.g.scene.traverse(o=>{if(o.morphTargetInfluences)assert(o.morphTargetInfluences.every(v=>v===0))})
original.pose(original.clips.findIndex(x=>x.name==='Idle'),1.2)
assert(face.morphTargetInfluences[0]>.9)
const digest=sha(file)
const surface=Buffer.from(require('./unpack.cjs')(Buffer.from(html.match(/id="body-data"[^>]*>([^<]+)/)[1],'base64')))
strictEqual(sha(surface),require('../evidence/foundation.json').sha256)
assert(fs.readFileSync('delivery/index.html').equals(fs.readFileSync('work/first.html')))
strictEqual(digest,sha(fs.readFileSync('work/repeat.glb')))
const prev=await load('../v007/delivery/heroine.glb')
assert.deepStrictEqual(now.g.animations,prev.g.animations)
for(const [i,mesh] of now.meshes.entries()){
 for(const key of ['POSITION','ids','JOINTS_0','WEIGHTS_0','TEXCOORD_0'])assert.deepStrictEqual(mesh[key],prev.meshes[i][key])
 for(const [key,delta] of Object.entries(mesh.morphs)){
   if(!/^(Blink|Joy)\./.test(key))assert.deepStrictEqual(delta,prev.meshes[i].morphs[key])
 }
}
for(let [i,im] of now.g.images.entries())assert(now.view(im.bufferView).equals(old.view(old.g.images[i].bufferView)))
let shots=['combo','rigid'].map(n=>PNG.sync.read(fs.readFileSync('evidence/'+n+'.png')))
let [a,b]=shots,body=0,legs=0
for(let y=0;y<a.height;y++)for(let x=0;x<800;x++){
 let j=4*(y*a.width+x)
 if(a.data.readUInt32LE(j)!==b.data.readUInt32LE(j)){if(y<420)body++;else legs++}
}
assert(body>0&&legs>0)
let clips=require('../evidence/stride.json')
for(let name of ['Walk','Run'])assert(clips[name].driftMM<1&&clips[name].loopMM<1)
const results={neutralPose:true,blink:true,digest,glbEmbedded:true,v007RestAndMotionPreserved:true,rebuild:true,bodyEmbedded:true,htmlRebuild:true,originalTextures:true,changedPixelsAbove420:body,changedPixelsBelow420:legs}
console.log(results);fs.writeFileSync('evidence/verify.json',JSON.stringify(results,null,2))
})()
