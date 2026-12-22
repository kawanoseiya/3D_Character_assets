const assert=require('node:assert/strict')
const fs=require('node:fs')
const path=require('node:path')
const {Vector3}=require('../tools/node_modules/three')
const {footStep,knee,inspect,summarize}=require('../tools/gait-check.cjs')
const V=(x,y,z)=>new Vector3(x,y,z)
const near=(v,x)=>assert.ok(Math.abs(v-x)<1e-5,v+' vs '+x)

async function check(){
  near(knee(V(0,1,0),V(0,0,0),V(0,-1,0)),0)
  near(knee(V(0,1,0),V(0,0,0),V(0,0,1)),90)
  assert.throws(()=>knee(V(0,0,0),V(0,0,0),V(0,1,0)))
  // Pivot transfer from heel to toe: no persistent contact point, no speed claim.
  const sole=[0,1,2].map(zone=>({zone,now:V(0,zone*.01,zone*.1),last:V(0,0,0)}))
  const heel=footStep(sole,false,.1,0,.003)
  assert(heel.contact && heel.slideMMs===null)
  for(const p of sole)p.now.y=(2-p.zone)*.01
  const toe=footStep(sole,true,.1,0,.003)
  assert(toe.contact && toe.slideMMs===null)
  for(const p of sole)p.now.z-=.1
  near(footStep(sole,true,.1,1,.003).slideMMs,0)
  sole[2].now.x+=.015
  near(footStep(sole,true,.1,0,.003).slideMMs,150)
  assert.equal(footStep(sole,true,.1,null,.003).slideMMs,null)
  for(const p of sole)p.now.y=.02
  const air=footStep(sole,true,.1,0,.003)
  assert(!air.contact && air.slideMMs===null)
  sole[1].now.y=-.009
  near(footStep(sole,true,.1,0,.003).heightMM,-9)
  assert.throws(()=>footStep(sole.slice(0,2),true,.1,0,.003))
  const base=path.resolve(__dirname,'../assets/slot_raid_heroine/v008')
  const glb=fs.readFileSync(path.join(base,'delivery/heroine.glb'))
  const cfg=require('../docs/research/gait-v008.json')
  const result=await inspect(glb,cfg)
  assert.equal(result.sha256,JSON.parse(fs.readFileSync(path.join(base,'review.json'))).files['heroine.glb'])
  for(const [name,clip] of Object.entries(result.clips)){
    const walk=name==='Walk', rows=result.frames[name]
    assert.equal(rows.length,clip.intervals+1)
    assert.equal(Object.values(clip.phases).reduce((a,b)=>a+b),clip.intervals)
    near(rows.at(-1).time,clip.duration)
    for(const h of [1,3,5]){
      const samples=rows.slice(0,-1)
      const both=samples.filter(f=>Math.max(f.L.heightMM,f.R.heightMM)<=h)
      const air=samples.filter(f=>Math.min(f.L.heightMM,f.R.heightMM)>h)
      assert(walk?both.length>0 && !air.length:air.length>0 && !both.length)
    }
    for(const side of ['L','R']){
      assert(clip.phases[side]>0 && clip[side].slideIntervals>0)
      assert(clip[side].minHeightMM> -1)
      assert(clip[side].meanSlideMMs<20)
      assert(clip[side].maxKneeDeg>(walk?59:106))
    }
    assert.deepEqual(summarize(rows,clip.duration),clip)
  }
  // v008 Run has 131 evenly spaced keys. Check the same poses and the
  // intervening half steps separately; only the latter expose the dip.
  const run=result.frames.Run
  const dense=(await inspect(glb,{...cfg,hz:120,clips:{Run:cfg.clips.Run}})).frames.Run
  assert.equal(run.length,131)
  assert.equal(dense.length,2*run.length-1)
  for(const [i,row] of run.entries()){
    near(dense[2*i].time,row.time)
    if(i) near(dense[2*i-1].time,(run[i-1].time+row.time)/2)
    for(const side of ['L','R']) near(dense[2*i][side].heightMM,row[side].heightMM)
  }
  for(const side of ['L','R']){
    assert(Math.abs(result.clips.Run[side].minHeightMM)<0.001)
    const low=Math.min(...dense.map(row=>row[side].heightMM))
    assert(low < -0.6 && low > -0.65)
  }
  await assert.rejects(inspect(glb,{...cfg,mesh:'no-such-mesh'}))
  await assert.rejects(inspect(glb,{...cfg,clips:{unknown:0}}))
  await assert.rejects(inspect(glb,{...cfg,hz:0}))
  console.log('Gait checks passed including v008, contact transfer, flight, slide and penetration')
}
check().catch(e=>{console.error(e);process.exitCode=1})
