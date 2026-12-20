// Inspect the actual skinned sole of an embedded, Y-up GLB. Units are metres.
const fs = require('node:fs')
const {createHash} = require('node:crypto')
const T = require('three')
const {GLTFLoader} = require('three/examples/jsm/loaders/GLTFLoader.js')
const sides = ['L','R']
const vec = () => new T.Vector3()
const mm = x => x * 1000

function knee(hip, joint, ankle) {
  const a = joint.clone().sub(hip), b = ankle.clone().sub(joint)
  if (!a.lengthSq() || !b.lengthSq()) throw Error('脚の長さがゼロです')
  return T.MathUtils.radToDeg(a.angleTo(b))
}

// Measure horizontal speed on the SAME material point across two contact frames.
// Switching directly between the lowest vertices would count heel roll as sliding.
function footStep(points, previous, dt, speed, tolerance) {
  const minima = [Infinity, Infinity, Infinity]
  let contactCount = 0, total = 0
  for (const p of points) {
    const v = p.now, old = p.last
    if (![v.x,v.y,v.z].every(Number.isFinite)) throw Error('不正な頂点座標')
    minima[p.zone] = Math.min(minima[p.zone], v.y)
    if (previous && speed != null && old.y <= tolerance && v.y <= tolerance) {
      total += Math.hypot((v.x-old.x)/dt, (v.z-old.z)/dt + speed)
      contactCount++
    }
    old.copy(v)
  }
  if (!minima.every(Number.isFinite)) throw Error('靴底の区分に頂点がありません')
  const low = Math.min(...minima)
  return {heightMM:mm(low), zonesMM:minima.map(mm), contact:low<=tolerance,
    slideMMs:contactCount ? mm(total/contactCount) : null}
}

function rig(scene, settings) {
  const meshes = []
  scene.traverse(o => { if (o.isSkinnedMesh && (o.userData.name || o.name)===settings.mesh) meshes.push(o) })
  if (meshes.length !== 1) throw Error('対象の左右一体の足・靴メッシュを1つ指定してください')
  const mesh = meshes[0], names = mesh.skeleton.bones.map(b=>b.userData.name || b.name)
  const legs = {}
  const {position,skinIndex,skinWeight} = mesh.geometry.attributes
  if (!skinIndex || !skinWeight) throw Error('スキニング情報が必要です')
  for (const side of sides) {
    const ids = (settings.bones?.[side] || ['Thigh','Shin','Foot','Toe'].map(x=>x+'.'+side))
      .map(name=>names.indexOf(name)===names.lastIndexOf(name)?names.indexOf(name):-1)
    if (ids.length<3 || ids.some(i=>i<0) || new Set(ids).size!==ids.length)
      throw Error(side+' の大腿・下腿・足首・足先の骨名を確認してください')
    const bones = ids.map(i=>mesh.skeleton.bones[i])
    const candidates = []
    for (let i=0;i<position.count;i++) {
      let weight=0
      for(let j=0;j<skinIndex.itemSize;j++)
        if(ids.slice(2).includes(skinIndex.getComponent(i,j))) weight+=skinWeight.getComponent(i,j)
      if (weight > .5) {
        const v = mesh.getVertexPosition(i,vec()).applyMatrix4(mesh.matrixWorld)
        candidates.push({i,now:v,last:vec()})
      }
    }
    if(!candidates.length) throw Error('足に追従する頂点がありません '+side)
    const bottom=candidates.reduce((lo,p)=>Math.min(lo,p.now.y),Infinity)
    const points=candidates.filter(p=>p.now.y<=bottom+settings.bandMM/1000)
    const min=points.reduce((lo,p)=>Math.min(lo,p.now.z),Infinity)
    const max=points.reduce((hi,p)=>Math.max(hi,p.now.z),-Infinity)
    if(!(max>min)) throw Error('靴底の前後幅がありません')
    for(const p of points) {
      const z=(p.now.z-min)/(max-min)
      p.zone=z<.35?0:z<.8?1:2
    }
    legs[side]={points,bones}
  }
  if(legs.L.bones.some(b=>legs.R.bones.includes(b))) throw Error('左右の骨が重複しています')
  return {mesh,legs}
}

function summarize(rows, duration) {
  const phases = {L:0,R:0,both:0,air:0}
  // Samples represent [t, t+dt). Count the endpoint only for extrema and loop tests.
  for(const r of rows.slice(0,-1)) phases[r.phase]++
  const result={duration,intervals:rows.length-1,phases}
  for(const s of sides) {
    const data=rows.map(r=>r[s]), speeds=data.map(f=>f.slideMMs).filter(v=>v!=null)
    const low=data.reduce((a,b)=>a.heightMM<=b.heightMM?a:b)
    result[s]={minHeightMM:low.heightMM,lowestAt:rows[data.indexOf(low)].time,
      minKneeDeg:Math.min(...data.map(f=>f.kneeDeg)),maxKneeDeg:Math.max(...data.map(f=>f.kneeDeg)),
      slideIntervals:speeds.length,meanSlideMMs:speeds.length?speeds.reduce((a,b)=>a+b,0)/speeds.length:null}
  }
  return result
}

async function inspect(bytes, options) {
  const cfg={hz:60,groundMM:0,thresholdMM:3,bandMM:30,...options}
  if(!Number.isInteger(cfg.hz)||cfg.hz<1||cfg.hz>240||!(cfg.thresholdMM>=0)||!(cfg.bandMM>0)
    || ![cfg.thresholdMM,cfg.bandMM,cfg.groundMM].every(Number.isFinite) || !cfg.mesh || !cfg.clips || !Object.keys(cfg.clips).length)
    throw Error('検査設定を確認してください')
  const meta=JSON.parse(bytes.toString('utf8',20,20+bytes.readUInt32LE(12)))
  for(const r of [...meta.buffers,...(meta.images||[])])
    if (r.uri && !r.uri.startsWith('data:')) throw Error('埋め込みGLBが必要です')
  global.self=global
  global.createImageBitmap=async()=>({width:1,height:1,close(){}})
  const {scene,animations}=await new GLTFLoader().parseAsync(
    bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'')
  scene.updateMatrixWorld(true)
  const {mesh,legs}=rig(scene,cfg), mixer=new T.AnimationMixer(scene)
  const clips=Object.create(null), frames=Object.create(null)
  for(const [name,speed] of Object.entries(cfg.clips)) {
    const found=animations.filter(c=>c.name===name)
    if(found.length!==1 || !(found[0].duration>0) || !(speed===null||Number.isFinite(speed)))
      throw Error('動作名または前進速度が不正です '+name)
    const clip=found[0], n=Math.ceil(clip.duration*cfg.hz-1e-5), dt=clip.duration/n
    if(n<2||n>30000) throw Error('検査フレーム数が範囲外です')
    mixer.stopAllAction()
    const action=mixer.clipAction(clip).reset().setLoop(T.LoopOnce,1).play()
    action.clampWhenFinished=true
    const rows=frames[name]=[]
    for(let i=0;i<=n;i++) {
      const time=i*dt, row={time}
      action.time=time
      mixer.update(0)
      scene.updateMatrixWorld(true)
      mesh.skeleton.update()
      for(const s of sides) {
        const {bones,points}=legs[s]
        for(const p of points) {
          mesh.getVertexPosition(p.i,p.now).applyMatrix4(mesh.matrixWorld)
          p.now.y-=cfg.groundMM/1000
        }
        row[s]=footStep(points,i>0,dt,speed,cfg.thresholdMM/1000)
        row[s].kneeDeg=knee(...bones.slice(0,3).map(b=>b.getWorldPosition(vec())))
      }
      row.phase=row.L.contact?(row.R.contact?'both':'L'):(row.R.contact?'R':'air')
      rows.push(row)
    }
    clips[name]=summarize(rows,clip.duration)
  }
  return {sha256:createHash('sha256').update(bytes).digest('hex'),settings:cfg,clips,frames}
}
module.exports={inspect,footStep,summarize,knee}
if(require.main===module) (async()=>{
  const [src,config,out]=process.argv.slice(2)
  if(!out) throw Error('node tools/gait-check.cjs model.glb settings.json report.json')
  const result=await inspect(fs.readFileSync(src),JSON.parse(fs.readFileSync(config)))
  const encode=v=>JSON.stringify(v,(_,x)=>typeof x==='number'?+x.toFixed(5):x,2)
  fs.writeFileSync(out,encode(result)+'\n',{flag:'wx'})
  console.log(encode(result.clips))
})().catch(e=>{console.error(e.message);process.exitCode=3})
