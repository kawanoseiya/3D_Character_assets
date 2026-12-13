// Read a self-contained GLB and measure hand edges after skinning. No renderer required.
const fs = require('node:fs')
const {createHash} = require('node:crypto')
const T = require('three')
const {GLTFLoader} = require('three/examples/jsm/loaders/GLTFLoader.js')

function finger(name, aliases) {
  if (Object.hasOwn(aliases, name)) return aliases[name]
  let s = name.replace(/[._ -]/g, '').toLowerCase()
  const side = /^(left|right)/.test(s) ? s[0] : s.slice(-1)
  s = s.replace(/^(left|right)/, '').replace(/([123])([lr])$/, '$1')
  return /^(thumb|index|middle|ring|little)[123]$/.test(s) && /^[lr]$/.test(side)
    ? s + side.toUpperCase() : null
}

function edgesOf(mesh, aliases) {
  const g = mesh.geometry, {position, skinIndex, skinWeight} = g.attributes
  const names = mesh.skeleton.bones.map(b => finger(b.name, aliases))
  const points = new Map(), joints = new Map(), sides = new Map()
  for (let i=0; i<position.count; i++) {
    const used = new Set()
    for (let k=0;k<4;k++) {
      const j = skinIndex.getComponent(i,k), id = names[j]
      if (!id || skinWeight.getComponent(i,k) <= .001) continue
      const bone = mesh.skeleton.bones[j]
      joints.set(bone, id)
      used.add(id.slice(-1))
    }
    if (used.size) {
      points.set(i, new T.Vector3().fromBufferAttribute(position,i).applyMatrix4(mesh.matrixWorld))
      sides.set(i, used)
    }
  }
  const edges = new Map(), count = g.index?.count ?? position.count
  const at = i => g.index ? g.index.getX(i) : i
  for (let i=0;i<count;i++) {
    let a=at(i), b=at(i%3===2?i-2:i+1)
    if (!points.has(a) || !points.has(b)) continue
    if (a>b) [a,b]=[b,a]
    const length=points.get(a).distanceTo(points.get(b))
    if (length<1e-6) continue
    for (const side of new Set([...sides.get(a), ...sides.get(b)]))
      edges.set(side+'-'+a+'-'+b, {side,a,b,length})
  }
  return {mesh,points,joints,edges:[...edges.values()]}
}

async function inspect(bytes, aliases={}, hz=12) {
  const meta=JSON.parse(bytes.toString('utf8',20,20+bytes.readUInt32LE(12)))
  for (const res of [...meta.buffers,...(meta.images||[])])
    if (res.uri && !res.uri.startsWith('data:')) throw Error('外部参照を埋め込んだ GLB が必要です')
  for (const id of Object.values(aliases))
    if (!/^(thumb|index|middle|ring|little)[123][LR]$/.test(id)) throw Error('指名が不正です '+id)
  global.self=global
  global.createImageBitmap=async()=>({width:1,height:1,close(){}})
  const {scene,animations}=await new GLTFLoader().parseAsync(
    bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'')
  scene.updateMatrixWorld(true)
  const parts=[], ids=new Map(), sides=['L','R']
  scene.traverse(mesh=>{
    if (!mesh.isSkinnedMesh) return
    const obj=edgesOf(mesh,aliases)
    for(const [bone,id] of obj.joints) {
      if (ids.has(id) && ids.get(id)!==bone) throw Error('指の対応が重複しています '+id)
      ids.set(id,bone)
    }
    if(obj.edges.length) parts.push(obj)
  })
  if (!parts.length || !animations.length) throw Error('両手の指と試験動作を含むGLBが必要です。必要なら骨名対応表を指定してください')
  // Count actual, nonzero deformation data rather than trusting declared target names.
  const shapes=new Map()
  scene.traverse(mesh=>{
    if(!mesh.isMesh) return
    for(const [label,i] of Object.entries(mesh.morphTargetDictionary||{})) {
      const attr=mesh.geometry.morphAttributes.position?.[i]
      if(!attr || !attr.array.some(n=>Math.abs(n)>1e-8)) continue
      if(!shapes.has(label)) shapes.set(label,createHash('sha256'))
      shapes.get(label).update(mesh.name).update(attr.array)
    }
  })
  const morphs=Object.fromEntries([...shapes].map(([k,v])=>[k,v.digest('hex')]))
  const result={version:1,morphs,sha256:createHash('sha256').update(bytes).digest('hex'),
    hz,hands:{},clips:Object.create(null)}
  const mixer=new T.AnimationMixer(scene), moving=new Set(), first=new Map()
  for(const clip of animations) {
    if(!clip.name || result.clips[clip.name] || !(clip.duration>0)) throw Error('試験動作の名前・長さ・重複を確認してください')
    const intervals=Math.max(2,Math.ceil(clip.duration*hz))
    const entry=result.clips[clip.name]={samples:intervals+1,L:{ratio:0},R:{ratio:0}}
    mixer.stopAllAction()
    const action=mixer.clipAction(clip).reset().setLoop(T.LoopOnce,1).play()
    action.clampWhenFinished=true
    for(let k=0;k<=intervals;k++){
      const t=k*clip.duration/intervals
      action.time=t
      mixer.update(0)
      scene.updateMatrixWorld(true)
      for(const [id,bone] of ids) {
        if(!first.has(id)) first.set(id,bone.quaternion.clone())
        if(bone.quaternion.angleTo(first.get(id))>.01) moving.add(id)
      }
      for(const {mesh,points,edges} of parts) {
        mesh.skeleton.update()
        for(const [index,v] of points) mesh.getVertexPosition(index,v).applyMatrix4(mesh.matrixWorld)
        for(const {side,a,b,length} of edges) {
          const d=points.get(a).distanceTo(points.get(b)), ratio=d/length
          if(!Number.isFinite(ratio)) throw Error('座標に不正な値があります')
          if(ratio>entry[side].ratio) entry[side]={ratio,mesh:mesh.name,vertices:[a,b],time:t,
            rest_mm:length*1000,posed_mm:d*1000}
        }
      }
    }
  }
  for (const s of sides) result.hands[s]={
    weighted:[...ids.keys()].filter(id=>id.endsWith(s)).length,
    moving:[...moving].filter(id=>id.endsWith(s)).length,
    edges:parts.reduce((n,p)=>n+p.edges.filter(e=>e.side===s).length,0)}
  return result
}

module.exports={inspect,finger}
if(require.main===module) (async()=>{
  const [src,out,map]=process.argv.slice(2)
  if (!src || !out) throw Error('node tools/hand-check.cjs モデル.glb 出力.json [骨名対応.json]')
  const result=await inspect(fs.readFileSync(src),map?JSON.parse(fs.readFileSync(map)): {})
  fs.writeFileSync(out,JSON.stringify(result,null,2)+'\n',{flag:'wx'})
  console.log(result.hands)
  let fail=Object.values(result.hands).some(h=>h.weighted!==15||h.moving!==15||!h.edges)
  for(const [name,clip] of Object.entries(result.clips)){
    const peak=Math.max(clip.L.ratio,clip.R.ratio)
    console.log(name,peak.toFixed(3))
    if(peak>2) fail=true
  }
  if(fail) process.exitCode=1
})().catch(e=>{console.error(e.message);process.exitCode=3})
