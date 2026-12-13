const fs=require('fs'),assert=require('node:assert/strict'),{PNG}=require('pngjs')
const r=require('../evidence/browser.json'),base=r['outfit-0']
assert.deepEqual(r.errors,[])
for(const v of Object.values(r))if(v?.clip){
 assert.equal(v.glError,0)
 assert.equal(v.foundation,3*require('../evidence/foundation.json').triangles)
 assert(v.tri<=200000)
}
for(const k of ['outfit-0','outfit-1','outfit-2','outfit-3','outfit-4','return']){
 const sample=r[k]
 assert.equal(sample.look,k==='return'?0:+k.at(-1))
 for(const p of ['clip','at','morphs','hair','hem']) assert.deepEqual(sample[p],base[p])
}
const read=id=>PNG.sync.read(fs.readFileSync('evidence/'+id+'.png'))
const a=read('outfit-0'),b=read('return')
let changed=0
for(let y=85;y<780;y++)for(let x=56;x<805;x++){
 const i=4*(a.width*y+x)
 if(a.data.readUInt32LE(i)!==b.data.readUInt32LE(i))changed++
}
assert.equal(changed,0)
const live={}
for(const k of ['neutral','blink','glance','reply','rest']){
 const o=r['live-'+k]
 assert.equal(o.faceMode,'auto')
 live[k]=Object.fromEntries(o.morphs.map(([n,...w])=>[n,w]))
}
assert(live.neutral.Face[0]<.1&&live.blink.Face[0]>.9&&live.blink.Face[1]>.9)
assert(live.glance.Iris[2]>.2&&live.rest.Iris[3]>.2)
assert(live.reply.Face[2]>live.neutral.Face[2]&&live.reply.Mouth[0]>.4&&live.rest.Mouth[0]<.02)
assert(live.reply.Lashes_Brows[2]!==live.neutral.Lashes_Brows[2])
fs.writeFileSync('evidence/state.json',JSON.stringify({changed,looks:5,at:base.at,foundation:base.foundation,live},null,2))
console.log({changed,looks:5})
