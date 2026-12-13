// Correct discontinuities between digits on a working copy, preserving the bind pose.
// The initial bone placement and individual digit weights must already exist.
const fs = require('node:fs')
const {finger} = require('./hand-check.cjs')

function fit(input, meshName, aliases={}, radius=8) {
  if(!Number.isInteger(radius)||radius<1||radius>40) throw Error('反復回数は1〜40回で指定してください')
  const out=Buffer.from(input)
  const length=out.readUInt32LE(12), offset=28+length
  const g=JSON.parse(out.toString('utf8',20,20+length))
  const nodes=g.nodes.filter(n=>n.mesh!=null && n.skin!=null && g.meshes[n.mesh].name===meshName)
  if(nodes.length!==1) throw Error('対象のスキン付きメッシュを一つに特定できません')
  const node=nodes[0], mesh=g.meshes[node.mesh], skin=g.skins[node.skin]
  const ids=skin.joints.map(i=>finger(g.nodes[i].name,aliases))
  const parent=new Map()
  g.nodes.forEach((n,i)=>{for (const j of n.children||[]) parent.set(j,i)})
  function palm(j) {
    while(ids[j]) j=skin.joints.indexOf(parent.get(skin.joints[j]))
    if(j<0) throw Error('指の親となる手の骨がありません')
    return j
  }
  function accessor(idx,type,types) {
    const a=g.accessors[idx],v=g.bufferViews[a.bufferView]
    if(a.type!==type||!types.includes(a.componentType)||a.sparse||v.buffer!==0||
       v.extensions || a.normalized || (type==='VEC4' && (a.min || a.max))) throw Error('非圧縮の標準的な頂点データが必要です')
    const ctor={5121:Uint8Array,5123:Uint16Array,5125:Uint32Array,5126:Float32Array}[a.componentType]
    const width=type==='SCALAR'?1:type==='VEC3'?3:4, stride=width*ctor.BYTES_PER_ELEMENT
    if(v.byteStride && v.byteStride!==stride) throw Error('インターリーブされたデータは非対応です')
    if((a.byteOffset||0)+a.count*stride>v.byteLength) throw Error('範囲外のアクセサです')
    return new ctor(out.buffer,out.byteOffset+offset+(v.byteOffset||0)+(a.byteOffset||0),a.count*width)
  }
  let changed=0
  for(const p of mesh.primitives) {
    const a=p.attributes
    if(a.JOINTS_1!=null || (p.mode??4)!==4 || p.extensions) throw Error('4ウェイトの三角形メッシュが必要です')
    for(const other of g.meshes) for(const q of other.primitives)
      if(q!==p && (q.attributes.JOINTS_0===a.JOINTS_0 || q.attributes.WEIGHTS_0===a.WEIGHTS_0))
        throw Error('別プリミティブと共有されたウェイトは編集できません')
    const joints=accessor(a.JOINTS_0,'VEC4',[5121,5123])
    const weights=accessor(a.WEIGHTS_0,'VEC4',[5126])
    const index=p.indices==null?null:accessor(p.indices,'SCALAR',[5121,5123,5125])
    const xyz=accessor(a.POSITION,'VEC3',[5126])
    const count=joints.length/4
    if(weights.length!==joints.length || xyz.length!==count*3) throw Error('アクセサの頂点数が一致しません')
    const graph=Array.from({length:count},()=>new Set())
    const active=new Set(),initial=[],weld=new Map()
    for(let i=0;i<count;i++) {
      const row=new Map()
      for(let k=i*4;k<i*4+4;k++) if(weights[k]>0) {
        row.set(joints[k],weights[k])
        if(ids[joints[k]]) active.add(i)
      }
      initial.push(row)
      const key=xyz.slice(i*3,i*3+3).join(',')
      if(!weld.has(key)) weld.set(key,[])
      weld.get(key).push(i)
    }
    for(let i=0;i<(index?index.length:count);i++) {
      const end=i%3===2?i-2:i+1, u=index?index[i]:i, v=index?index[end]:end
      graph[u].add(v); graph[v].add(u)
    }
    // UV splits can have several indices at the same position. Share the one-ring only
    // between copies influenced by the same hand, never across disconnected digits.
    const rings=new Map()
    for(const vs of weld.values()) for(const u of vs) {
      if(!active.has(u)) continue
      const owner=palm([...initial[u].keys()].find(j=>ids[j]))
      const ring=new Set()
      for(const v of vs) if(active.has(v) && palm([...initial[v].keys()].find(j=>ids[j]))===owner)
        for(const k of graph[v]) ring.add(k)
      const adj=[]
      for(const k of ring){
        const len=Math.hypot(...[0,1,2].map(j=>xyz[3*k+j]-xyz[3*u+j]))
        if(len>1e-7) adj.push([k,1/(len**1.25)])
      }
      const norm=adj.reduce((s,x)=>s+x[1],0)
      if(norm) rings.set(u,adj.map(([k,v])=>[k,v/norm]))
    }
    let current=initial
    for(let step=0;step<radius;step++){
      const next=current.slice()
      for(const [u,ring] of rings){
        const values=new Map()
        for(const [i,scale] of [[u,.5],...ring.map(([k,w])=>[k,w*.5])])
          for(const [j,w] of current[i]) values.set(j,(values.get(j)||0)+w*scale)
        next[u]=values
      }
      current=next
    }
    for(const u of rings.keys()){
      const values=current[u]
      const pairs=[...values].sort((a,b)=>b[1]-a[1]).slice(0,4)
      const sum=pairs.reduce((s,e)=>s+e[1],0)
      for(let k=0;k<4;k++) {
        joints[u*4+k]=pairs[k]?.[0]??0
        weights[u*4+k]=(pairs[k]?.[1]??0)/sum
      }
      changed++
    }
  }
  if(!changed) throw Error('指境界を検出できません。メッシュと骨名を確認してください')
  return {out,changed}
}
module.exports={fit}
if(require.main===module) try {
  const [src,mesh,dest,map,width]=process.argv.slice(2)
  if(!dest) throw Error('node tools/hand-fit.cjs 入力.glb メッシュ名 作業用.glb [骨名対応.json|-] [反復回数]')
  const {out,changed}=fit(fs.readFileSync(src),mesh,map&&map!=='-'?JSON.parse(fs.readFileSync(map)):{},Number(width||8))
  fs.writeFileSync(dest,out,{flag:'wx'})
  console.log('補正した頂点数',changed)
} catch(e) {console.error(e.message);process.exitCode=3}
