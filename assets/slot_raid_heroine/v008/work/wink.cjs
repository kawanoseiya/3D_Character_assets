const fs=require('fs'),{load}=require('./io.cjs'),{min,max,abs,sin,exp,PI}=Math
const curve=(a,b,t)=>{let q=max(0,min(1,(t-a)/(b-a)));return q*q*(3-2*q)}
;(async()=>{
 const {g,bin,meshes}=await load('../v007/delivery/heroine.glb')
let bytes=bin.length,blocks=[bin]
function add(v,type='VEC3',size=3){
 const a=new Float32Array(v)
 const view=g.bufferViews.push({buffer:0,byteOffset:bytes,byteLength:a.byteLength})-1
 blocks.push(Buffer.from(a.buffer));bytes+=a.byteLength
 const info={bufferView:view,componentType:5126,type,count:a.length/size}
 if(type==='VEC3'){
  info.min=[Infinity,Infinity,Infinity];info.max=info.min.map(()=>-Infinity)
  a.forEach((v,k)=>{info.min[k%3]=min(v,info.min[k%3]);info.max[k%3]=max(v,info.max[k%3])})
 }
 return g.accessors.push(info)-1
}

for(const [i,m] of g.meshes.entries()){
 const name=m.name, p=meshes[i].POSITION, morph=meshes[i].morphs
 if(!['Face','Lid.L','Lid.R','Lashes_Brows'].includes(name))continue
 for(let side of ['L','R']){
  const s=side==='L'?1:-1
  const blink=morph['Blink.'+side], joy=morph['Joy.'+side]
  if(!blink)continue
  for(let k=0;k<p.length;k+=3){
    const x=s*(p[k]-.0009), y=p[k+1],z=p[k+2]
    if(x<=0)continue
    const t=max(0,min(1,(x-.0117)/.0594)),u=t*2-1
    const hump=sin(PI*t),tail=curve(.81,1,t)
    const plain=1.529-.004*hump+.0009*u
    const up=.0125*hump-.0008*tail
    const zline=.1075-.003*t-.012*t*t+.0024*tail
    const rimDepth=zline+(side==="R"?.0048:.0024)*hump
    if(name.startsWith('Lid')){
      // Each radial sample is an upper/lower pair. Keep the two edges ordered.
      const edge=k%6===0?1:-1
      const half=.00335*hump**.66*(.72+.64*t)
      blink[k+1]=plain+edge*half*.8-y
      blink[k+2]=rimDepth-z
      joy[k+1]=up+edge*.2*half
      joy[k+2]=0
    }else if(name==='Lashes_Brows'&&Math.hypot(blink[k+1],blink[k+2])>.00002){
      const center=1.551+.009*u-.007*u*u
      const height=.21*(y-center)*(.94-.56*tail)
      const tip=curve(.81,1.13,(x-.0117)/.0594)
      blink[k+1]=plain+height+.004*tip-y
      blink[k+2]=rimDepth-.003+.16*(z-zline)-z
      joy[k+1]=up+.002*tip
      joy[k+2]=0
    }else if(name==='Face'){
      const cheek=exp(-(((x-.053)/.024)**2+((y-1.498)/.014)**2))*curve(.053,.092,z)
      const lid=curve(.056,.085,z)*curve(.004,.018,x)*curve(.086,.069,x)
      const shut=y+blink[k+1]
      const active=curve(.0002,.004,Math.hypot(blink[k+1],blink[k+2]))*lid
      // Preserve the curvature of the socket as the upper and lower lids meet.
      const rim=active*curve(.020,.003,abs(shut-1.525))
      blink[k+1]+=(plain-shut)*rim*.82
      blink[k+2]+=max(0,min(.006,zline-.004-z))*rim*curve(.079,.09,z)
      joy[k+1]=joy[k+1]*(1-rim)+rim*up+.0028*cheek*(1-rim)
      joy[k+2]=.0024*cheek
    }
  }
  for(let key of ['Blink.'+side,'Joy.'+side]){
    m.primitives[0].targets[m.extras.targetNames.indexOf(key)].POSITION=add(morph[key])
  }
 }
}
g.buffers[0].byteLength=bytes
let json=JSON.stringify(g),meta=Buffer.from(json+' '.repeat((4-Buffer.byteLength(json)%4)%4))
const glb=Buffer.concat([Buffer.alloc(20),meta,Buffer.alloc(8),...blocks])
;[0x46546c67,2,glb.length,meta.length,0x4e4f534a].forEach((x,i)=>glb.writeUInt32LE(x,4*i))
glb.writeUInt32LE(bytes,20+meta.length);glb.writeUInt32LE(0x004e4942,24+meta.length)
fs.writeFileSync('delivery/heroine.glb',glb)
})()
