const assert = require('node:assert/strict')
const {inspect, finger} = require('../tools/hand-check.cjs')
const {fit} = require('../tools/hand-fit.cjs')

// Two neighbouring digits share a narrow bridge. Their opposing rotations stretch it.
function fixture(){
  const g={asset:{version:'2.0'},scene:0,scenes:[{nodes:[0,3]}],accessors:[],bufferViews:[],
    nodes:[{name:'Hand.L',children:[1,2]},{name:'Index1.L'},{name:'Middle1.L'},
      {name:'Glove',mesh:0,skin:0}],skins:[{joints:[0,1,2]}]}
  let bin=Buffer.alloc(0)
  function add(rows,n,type,opts={}){
    const data=type===5121?new Uint8Array(rows):new Float32Array(rows)
    const view=g.bufferViews.push({buffer:0,byteOffset:bin.length,byteLength:data.byteLength})-1
    bin=Buffer.concat([bin,Buffer.from(data.buffer)])
    return g.accessors.push({type:n===1?'SCALAR':'VEC'+n,componentType:type,count:rows.length/n,
      bufferView:view,...opts})-1
  }
  const attributes={
    POSITION:add([0,.04,0,.003,.04,0,.003,.043,0],3,5126,{min:[0,.04,0],max:[.003,.043,0]}),
    JOINTS_0:add([1,0,0,0,2,0,0,0,2,0,0,0],4,5121),
    WEIGHTS_0:add([1,0,0,0,1,0,0,0,1,0,0,0],4,5126)}
  const delta=add([0,.001,0,0,0,0,0,0,0],3,5126,{min:[0,0,0],max:[0,.001,0]})
  const zero=add(Array(9).fill(0),3,5126,{min:[0,0,0],max:[0,0,0]})
  g.meshes=[{name:'Glove',extras:{targetNames:['A','B','C']},weights:[0,0,0],
    primitives:[{attributes,targets:[{POSITION:delta},{POSITION:delta},{POSITION:zero}]}]}]
  const input=add([0,1],1,5126,{min:[0],max:[1]})
  g.animations=[{name:'Split',samplers:[1,-1].map(s=>({input,
    output:add([0,0,0,1,0,0,s*.6,.8],4,5126)})),
    channels:[1,2].map(node=>({sampler:node-1,target:{node,path:'rotation'}}))}]
  g.buffers=[{byteLength:bin.length}]
  let json=JSON.stringify(g)
  json+=' '.repeat((4-json.length%4)%4)
  const header=Buffer.alloc(20),chunk=Buffer.alloc(8)
  header.write('glTF'); header.writeUInt32LE(2,4)
  header.writeUInt32LE(28+json.length+bin.length,8)
  header.writeUInt32LE(json.length,12); header.write('JSON',16)
  chunk.writeUInt32LE(bin.length);chunk.write('BIN',4)
  return Buffer.concat([header,Buffer.from(json),chunk,bin])
}
;(async()=>{
  assert.equal(finger('RightIndex3',{}),'index3R')
  assert.equal(finger('b1',{b1:'ring2L'}),'ring2L')
  const input=fixture(),old=Buffer.from(input)
  assert.throws(()=>fit(input,'Other'))
  const before=await inspect(input)
  assert.equal(before.hands.L.weighted,2)
  assert.equal(before.hands.L.moving,2)
  assert.equal(before.hands.R.moving,0)
  assert.equal(before.morphs.A,before.morphs.B)
  assert(!before.morphs.C)
  const after=await inspect(fit(input,'Glove').out)
  assert(before.clips.Split.L.ratio>2)
  assert(after.clips.Split.L.ratio<before.clips.Split.L.ratio)
  assert.deepEqual(input,old)
  assert.deepEqual(before.morphs,after.morphs)
  console.log('Hand deformation, source preservation and morph checks passed')
})().catch(e=>{console.error(e);process.exitCode=1})
