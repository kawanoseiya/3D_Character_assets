import {Vector3 as Vec} from 'three'
import {pattern,height} from './garment.js'
// Compact, motion edition GLB reader. Assumes the Blender export schema checked during packaging.
import {Matrix4,Vector3,Quaternion,Color,OrthographicCamera} from 'three'
export async function load(buf,box,times){
 const len=new DataView(buf).getUint32(12,true),g=JSON.parse(new TextDecoder().decode(new Uint8Array(buf,20,len)))
 const raw=(i,typ=Uint8Array)=>{const b=g.bufferViews[i];return new typ(buf,28+len+(b.byteOffset||0),b.byteLength/typ.BYTES_PER_ELEMENT)}
 const typed={5121:Uint8Array,5123:Uint16Array,5126:Float32Array},width={SCALAR:1,VEC2:2,VEC3:3,VEC4:4,MAT4:16}
 const data=g.accessors.map(a=>{
  const type=typed[a.componentType],n=width[a.type]
  const v=a.bufferView!=null?raw(a.bufferView,type):new type(n*a.count)
  if(a.sparse){const s=a.sparse,k=raw(s.indices.bufferView,typed[s.indices.componentType]),u=raw(s.values.bufferView,type);for(let i=0;i<k.length;i++)for(let j=0;j<n;j++)v[k[i]*n+j]=u[i*n+j]}
  return v
 })
 const nodes=g.nodes.map(n=>({name:n.name,translation:new Vector3(...n.translation||[0,0,0]),rotation:new Quaternion(...n.rotation||[0,0,0,1]),scale:new Vector3(...n.scale||[1,1,1]),world:new Matrix4()}))
 g.nodes.forEach((n,i)=>{for(let c of n.children||[])nodes[c].parent=nodes[i]})
 const skin=g.skins[0],bones=skin.joints.map(i=>nodes[i]),bind=bones.map((_,i)=>new Matrix4().fromArray(data[skin.inverseBindMatrices],16*i))
 const mats=new Float32Array(16*bones.length),mat=new Matrix4()
 for(let a of g.animations){
  a.duration=a.samplers.reduce((m,s)=>Math.max(m,data[s.input].at(-1)),0)
  let cache
  Object.defineProperty(a,'tracks',{get(){return cache??=a.channels.map(c=>{
   const s=a.samplers[c.sampler],t=data[s.input],v=data[s.output],n=v.length/t.length,obj=nodes[c.target.node][c.target.path]

   if(c.target.path==='weights'){
    const mesh=g.nodes[c.target.node].mesh
    return time=>{
     const o=items[mesh];if(!o.motion)return;const at=time/t[t.length-1]*(t.length-1),j=Math.max(0,Math.min(t.length-2,Math.floor(at))),d=at-j
     for(let k=0;k<n;k++)o.morphTargetInfluences[k]=v[n*j+k]*(1-d)+v[n*(j+1)+k]*d
    }
   }
   const other=obj.clone()
   return time=>{
    let i=Math.min(t.length-1,Math.max(0,Math.floor(time/t.at(-1)*(t.length-1))))
    while(i>0&&time<t[i])i--
    while(i<t.length-1&&time>=t[i+1])i++
    obj.fromArray(v,n*i)
    if(s.interpolation!=='STEP'&&i<t.length-1){
     other.fromArray(v,n*(i+1));let f=(time-t[i])/(t[i+1]-t[i])
     if(n===4)obj.slerp(other,f);else obj.lerp(other,f)
    }
   }
  })}})
 }
 times.gltf=performance.now()
 const canvas=document.createElement('canvas'),gl=canvas.getContext('webgl2',{antialias:true,alpha:true,powerPreference:'high-performance'})
 box.appendChild(canvas);times.context=performance.now()
 const prog=gl.createProgram()
 function shader(type,code){
  let s=gl.createShader(type);gl.shaderSource(s,'#version 300 es\n'+code);gl.compileShader(s)
  if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));gl.attachShader(prog,s)
 }
 shader(gl.VERTEX_SHADER,`precision highp float;precision highp int;
 layout(location=0) in vec3 pos;layout(location=1) in vec3 norm;
 layout(location=2) in vec2 tex;layout(location=3) in vec4 joint;layout(location=4) in vec4 wt;
 layout(location=5) in vec3 d0;layout(location=6) in vec3 d1;layout(location=7) in vec3 d2;
 layout(location=8) in vec3 d3;layout(location=9) in vec3 d4;layout(location=10) in vec3 d5;
 layout(location=11) in vec3 printPos;out vec3 printP;out vec3 rest;
 layout(location=12) in vec3 d6;layout(location=13) in vec3 d7;
 uniform vec2 legs;
 uniform vec3 w0;uniform vec3 w1;
 uniform int kind;uniform float joy,jaw;uniform mat4 vp;uniform mat4 joints[63];uniform vec4 rotations[63];
 vec3 rotateQ(vec4 q,vec3 v){return v+2.*cross(q.xyz,cross(q.xyz,v)+q.w*v);}
 vec4 product(vec4 a,vec4 b){return vec4(a.w*b.xyz+b.w*a.xyz+cross(a.xyz,b.xyz),a.w*b.w-dot(a.xyz,b.xyz));}
 out vec2 uv;out vec3 normal;
 void main(){mat4 m=joints[int(joint.x)]*wt.x+joints[int(joint.y)]*wt.y+joints[int(joint.z)]*wt.z+joints[int(joint.w)]*wt.w;vec3 pt=pos;
 if(kind==2){
   // Shape the soft tissue continuously into the cheek and jaw at the original depth.
   float face=smoothstep(.053,.095,pos.z);
   vec2 q=(vec2(abs(pos.x),pos.y)-vec2(.05,1.497))/vec2(.036,.022);
   float cheek=exp(-dot(q,q))*face;
   float chin=(1.-smoothstep(1.435,1.475,pos.y))*smoothstep(.014,.075,pos.z);
   pt.y+=.0028*joy*cheek-.005*jaw*chin;
   pt.z+=.0022*joy*cheek-.0016*jaw*chin;
   vec2 lip=vec2(pos.x/.024,(pos.y-1.474)/.008);
   pt.y+=(.0012-.0036*smoothstep(.1,.9,abs(lip.x)))*exp(-dot(lip,lip))*(1.-joy)*(1.-jaw)*face;
   pt.y+=joy*pos.x*.034*face*(1.-smoothstep(.008,.031,abs(pos.y-1.474)));
 }
 pt+=d6*legs.x+d7*legs.y+d0*w0.x+d1*w0.y+d2*w0.z+d3*w1.x+d4*w1.y+d5*w1.z;
 uv=tex;printP=printPos;rest=pos;
 if(kind==7){
   // The open eye tracks independently. Keep the iris round until occluded.
   float shut=pos.x<0.?w0.x:w0.y;
   vec3 gaze=d2*w0.z+d3*w1.x+d4*w1.y+d5*w1.z;
   pt-=smoothstep(.16,.87,shut)*gaze;
   vec3 close=d0*w0.x+d1*w0.y;
   pt.y-=(1.-shut)*.70*close.y;
   pt.z-=(1.-shut)*.48*close.z;
 }
 if(kind==1){
   int a=int(joint.x), b=int(joint.y);
   vec4 qa=rotations[a],qb=rotations[b];
   if(dot(qa,qb)<0.)qb=-qb;
   vec4 q=qa*wt.x+qb*wt.y;
   float len=max(.001,length(q));q/=len;
   vec4 shift=(product(vec4(joints[a][3].xyz,0.),qa)*wt.x+product(vec4(joints[b][3].xyz,0.),qb)*wt.y)/len;
   gl_Position=vp*vec4(rotateQ(q,pt)+product(shift,vec4(-q.xyz,q.w)).xyz,1.);
   normal=rotateQ(q,norm);
 }else{gl_Position=vp*m*vec4(pt,1.);normal=mat3(m)*norm;} }`)
 shader(gl.FRAGMENT_SHADER,`precision highp float;precision highp int;
 in vec3 printP;in vec3 rest;uniform int kind;uniform int look;
 uniform bool lingerie,bikini;uniform float joy;
 ${pattern}
 uniform sampler2D atlas;uniform vec4 color;uniform vec3 dir;uniform vec2 level;
 in vec2 uv;in vec3 normal;out vec4 frag;
 void main(){vec3 base=color.a<0.5?texture(atlas,uv).rgb:color.rgb;
 if(kind==5 && rest.y>.937)discard;
 if(kind==1)base=pow(max(printP.y<0.?vec3(1.,.644,.515):design(printP),vec3(0.)),vec3(.4545));
 if(kind==2){
   float side=1.-smoothstep(.045,.098,rest.z);
   float chin=1.-smoothstep(1.418,1.482,rest.y);
   base*=1.-.046*side;
   base*=vec3(1.025,.987,.98);
   // Return softly to skin across the lower rim of each eye socket.
   float dx=(rest.x-(rest.x>0.?.043:-.041))/.030;
   float rim=1.519+.009*min(1.,dx*dx);
   float lower=(1.-smoothstep(rim-.006,rim+.002,rest.y))*smoothstep(1.499,1.511,rest.y);
   float orbit=(1.-smoothstep(.92,1.19,abs(dx)))*smoothstep(.057,.079,rest.z);
   float sclera=smoothstep(.77,.945,min(base.g,base.b));
   base=mix(base,vec3(1.,.814,.766),orbit*lower*sclera);
   base=mix(base,vec3(.99,.765,.68),chin*.40*smoothstep(.035,.07,rest.z));
 }
 if(kind==7){
   vec2 eye=vec2((rest.x-(rest.x>0.?.043:-.041))/.017,(rest.y-1.532)/.018);
   float dark=1.-smoothstep(.15,.62,length(eye));
   base*=1.-.22*dark;
   base+=vec3(.13,.07,.12)*exp(-6.*dot(eye-vec2(.11,-.54),eye-vec2(.11,-.54)));
   float shine=1.-smoothstep(.128,.19,length(eye-vec2(-.35,.28)));
   shine+=.76*(1.-smoothstep(.046,.095,length(eye-vec2(.44,-.32))));
   base=mix(base,vec3(1.,.98,1.),shine);
 }
 if(kind==6 || (kind==1&&printP.y>732.)){
   float soft=smoothstep(1.342,1.435,rest.y);
   base*=mix(vec3(1.),vec3(.83,.68,.67),soft*.68);
 }
 if(kind==2 && rest.z>.065){
   float blush=exp(-pow(abs(abs(rest.x)-.056)/.026,2.)-pow(abs(rest.y-1.5)/.014,2.));
   base=mix(base,vec3(1.,.36,.45),blush*(.045+.134*joy));
 }
 if(kind==3&&look==4)base=mix(base,vec3(1.,.79,.38)*dot(base,vec3(.48,.34,.18))*1.36,.78);
 if(kind==4&&look==4&&base.r>base.g*1.35){
   vec2 q=rest.xy*35.;q+=.24*sin(q.yx*vec2(1.7,2.1));vec2 v=floor(q);vec2 h=fract(q)-.5;
   float rnd=fract(sin(dot(v,vec2(121.,17.1)))*43758.);
   float d=length(h*vec2(1.,1.35))+.065*cos(atan(h.y,h.x)*3.+rnd*7.);
   base=mix(vec3(.88,.52,.32),vec3(.19,.073,.1),smoothstep(.15,.23,d)*(1.-smoothstep(.32,.38,d)))*(.68+.48*base.r);
 }
 float k=max(0.,dot(normalize(normal),dir));if(kind==2)k=mix(k,.56,.34*(1.-smoothstep(1.42,1.483,rest.y)));
 frag=vec4(base*sqrt(level.x+level.y*k),1.);}`)
 gl.linkProgram(prog);if(!gl.getProgramParameter(prog,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(prog))
 gl.useProgram(prog);gl.enable(gl.DEPTH_TEST)
 const u=Object.fromEntries(['vp','rotations[0]','jaw','look','kind','legs','lingerie','bikini','joy','w0','w1','joints[0]','color','dir','level'].map(n=>[n,gl.getUniformLocation(prog,n)]))
 times.shader=performance.now()
 const tex=[]
 for(let im of g.images){
  const src=document.querySelector('#mip'+tex.length).textContent
  const bitmap=Uint8Array.fromBase64?Uint8Array.fromBase64(src):Uint8Array.from(atob(src),x=>x.charCodeAt(0))
  let t=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,t);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGB,512,512,0,gl.RGB,gl.UNSIGNED_BYTE,bitmap)
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);tex.push(t)
 }
 times.texture=performance.now()
 function upload(type,v){let b=gl.createBuffer();gl.bindBuffer(type,b);gl.bufferData(type,v,gl.STATIC_DRAW);return b}
 // One static vertex store and one element store. Shape deltas update only their position subranges.
 const idx=new Uint16Array(g.meshes.reduce((n,m)=>n+data[m.primitives[0].indices].length,0))
 let offset=0
 const vertices=upload(gl.ARRAY_BUFFER,new Uint8Array(buf))
 for(let m of g.meshes){let v=data[m.primitives[0].indices];idx.set(v,offset);offset+=v.length}
 const elements=upload(gl.ELEMENT_ARRAY_BUFFER,idx);offset=0
 const items=g.meshes.map(m=>{
  const p=m.primitives[0],a=p.attributes,b=g.materials[p.material].pbrMetallicRoughness,vao=gl.createVertexArray()
  gl.bindVertexArray(vao)
  const pos=data[a.POSITION]
  let vertex
  for(const [j,k] of ['POSITION','NORMAL','TEXCOORD_0','JOINTS_0','WEIGHTS_0'].entries()){
   if(a[k]==null)continue
   let d=g.accessors[a[k]],v=vertices
   gl.enableVertexAttribArray(j);gl.vertexAttribPointer(j,width[d.type],d.componentType,false,0,data[a[k]].byteOffset)
   if(j===0)vertex=v
  }
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,elements)
  const o={offset,name:m.name,visible:true,vao,vertex,pos,count:data[p.indices].length,material:{color:new Color(...(b.baseColorFactor||[1,1,1]).slice(0,3))},map:b.baseColorTexture?tex[g.textures[b.baseColorTexture.index].source]:null}
  offset+=o.count*2
  if(p.targets){o.delta=p.targets.map(t=>data[t.POSITION]);o.tmp=pos.slice();o.morphTargetDictionary=Object.fromEntries(m.extras.targetNames.map((k,i)=>[k,i]));o.morphTargetInfluences=o.delta.map(()=>0);o.last=o.delta.map(()=>0)}
  if(o.delta){
   if(o.delta.length>6)throw Error('shape count')
   o.delta.forEach((v,i)=>{
    if(v.buffer===buf)gl.bindBuffer(gl.ARRAY_BUFFER,vertices)
    else upload(gl.ARRAY_BUFFER,v)
    gl.enableVertexAttribArray(5+i);gl.vertexAttribPointer(5+i,3,gl.FLOAT,false,0,v.buffer===buf?v.byteOffset:0)
   })
   gl.bindBuffer(gl.ARRAY_BUFFER,vertices)
   const k=m.extras.targetNames[0]
   o.motion=k.startsWith('Breath')?'chest':k.startsWith('Flex')?'thigh':null
  }
  return o
 })
 const info=JSON.parse(document.getElementById('body-info').textContent)
 const text=document.getElementById('body-data').textContent
 const dataBytes=Uint8Array.fromBase64?Uint8Array.fromBase64(text):Uint8Array.from(atob(text),c=>c.charCodeAt(0))
 const surface=require('./unpack.cjs')(dataBytes).buffer
 const vao=gl.createVertexArray()
 gl.bindVertexArray(vao)
 upload(gl.ARRAY_BUFFER,new Uint8Array(surface,0,info.offset))
 for(const {index,n,format,normalized,offset} of info.attrs){
  gl.enableVertexAttribArray(index)
  gl.vertexAttribPointer(index,n,gl[format],normalized,0,offset)
 }
 upload(gl.ELEMENT_ARRAY_BUFFER,new Uint16Array(surface,info.offset))
 const swim={name:'Foundation',vao,total:info.total,lining:info.lining,count:info.total,visible:true,material:{color:new Color(1,1,1)},motion:'chest',morphTargetInfluences:items.find(o=>o.name==='Bodice').morphTargetInfluences}
 items.push(swim)
 times.buffers=performance.now()
 const camera=new OrthographicCamera(-1,1,1,-1,.01,12)
 let stats={tri:0,calls:0}
 async function mipmaps(){
  for(let i=0;i<tex.length;i++){
   const image=document.querySelector('#tex'+i)
   image.src=image.dataset.src
   await image.decode()
   gl.bindTexture(gl.TEXTURE_2D,tex[i])
   gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,image)
  }
  for(const t of tex){
   gl.bindTexture(gl.TEXTURE_2D,t);gl.generateMipmap(gl.TEXTURE_2D)
   gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR)
  }
 }
 // The legacy leg had a higher knee. Move the pivot on the common surface while
 // preserving both hip and ankle targets and the bend plane from the animated GLB.
 const legs=['.L','.R'].map(side=>{
  const ids=['Thigh','Shin','Foot'].map(n=>bones.findIndex(b=>b.name===n+side))
  const [a,k,b]=ids.map(id=>new Vec().setFromMatrixPosition(bind[id].clone().invert()))
  const knee=new Vec(side==='.L'?.097:-.097,height(265),0)
  return {ids,a,knee,b,r:a.distanceTo(knee),s:b.distanceTo(knee)}
 })
 const bodyMatrices=new Float32Array(mats.length)
 const rotations=new Float32Array(4*bones.length)
 function fitLegs(){
  bodyMatrices.set(mats)
  for(const {ids,a,knee,b,r,s} of legs){
   const [A,K,B]=ids.map(id=>new Vec().setFromMatrixPosition(bones[id].world))
   const axis=B.clone().sub(A),d=axis.length();axis.normalize()
   const dir=K.clone().sub(A)
   dir.addScaledVector(axis,-axis.dot(dir)).normalize()
   const h=(r*r-s*s+d*d)/(2*d)
   const N=A.clone().addScaledVector(axis,h).addScaledVector(dir,Math.sqrt(Math.max(0,r*r-h*h)))
   for(const [id,start,end,from,to] of [[ids[0],a,knee,A,N],[ids[1],knee,b,N,B]]){
    const q=new Quaternion().setFromRotationMatrix(new Matrix4().fromArray(mats,id*16))
    const residual=new Quaternion().setFromUnitVectors(end.clone().sub(start).applyQuaternion(q).normalize(),to.clone().sub(from).normalize())
    q.premultiply(residual).normalize()
    const matrix=new Matrix4().makeRotationFromQuaternion(q)
    matrix.setPosition(from.clone().sub(start.clone().applyQuaternion(q))).toArray(bodyMatrices,id*16)
   }
  }
  const tmp=new Matrix4(),q=new Quaternion()
  for(let i=0;i<bones.length;i++)q.setFromRotationMatrix(tmp.fromArray(bodyMatrices,i*16)).normalize().toArray(rotations,i*4)
 }
 let frozen=null
 function freeze(){
  frozen={bones:bones.map(b=>[b.translation.clone(),b.rotation.clone()]),shapes:items.map(o=>o.morphTargetInfluences?.slice())}
 }
 function draw(clip,t,dark,alpha,gain){
  for(let f of clip.tracks)f(t)
  for(const b of bones){
   const values=require('./hands.json')[gain.hands[b.name.slice(-2)]]?.[b.name]
   if(values)b.rotation.fromArray(values)
  }
  if(frozen&&alpha<1){
   for(let [i,b] of bones.entries()){
    b.translation.lerp(frozen.bones[i][0],1-alpha)
    b.rotation.slerp(frozen.bones[i][1],1-alpha)
   }
   items.forEach((o,i)=>{if(o.motion&&o!==swim)o.morphTargetInfluences=o.morphTargetInfluences.map((v,j)=>v*alpha+frozen.shapes[i][j]*(1-alpha))})
  }else frozen=null
  for(let [i,b] of bones.entries()){
   b.world.compose(b.translation,b.rotation,b.scale);if(b.parent)b.world.premultiply(b.parent.world)
   mat.multiplyMatrices(b.world,bind[i]).toArray(mats,16*i)
  }
  camera.updateMatrixWorld()
  gl.viewport(0,0,canvas.width,canvas.height);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT)
  gl.uniformMatrix4fv(u.vp,false,mat.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse).elements)
  gl.uniformMatrix4fv(u['joints[0]'],false,mats);gl.uniform3fv(u.dir,dark?[.87,.46,.17]:[-.35,.52,.76]);gl.uniform2fv(u.level,dark?[.44,.83]:[.78,.34])
  stats={tri:0,calls:0}
  const summer=gain.look>0&&gain.look<4
  swim.count=summer?swim.total:swim.lining
  swim.offset=summer?0:2*swim.total
  gl.uniform1i(u.look,gain.look);gl.uniform1i(u.bikini,gain.look===2);gl.uniform1i(u.lingerie,gain.look===3);gl.uniform1f(u.joy,gain.joy);gl.uniform1f(u.jaw,gain.jaw)
  for(let o of items){
   if(!o.visible)continue
   if(o.name==='Legs')continue
   if(summer && !['Beret','Curls','Face','Fringe','Gloves','Iris','Jewelry','Lashes_Brows','Lid.L','Lid.R','Mouth','Tongue','Bracelets','Foundation'].includes(o.name))continue
   if(o===swim) o.morphTargetInfluences=items.find(t=>t.name==='Bodice').morphTargetInfluences
   gl.uniform1i(u.kind,o===swim?1:summer&&o.name==='Gloves'?5:o.name==='Face'?2:o.name==='Iris'?7:o.name==='Neckline'?6:['Curls','Fringe'].includes(o.name)?3:['Skirt','Beret','Bodice','Sleeves'].includes(o.name)?4:0)
   const leg=items.find(t=>t.name==='Legs').morphTargetInfluences
   gl.uniform2f(u.legs,o===swim?leg[0]*gain.thigh:0,o===swim?leg[1]*gain.thigh:0)
   if(o===swim){
    fitLegs()
    gl.uniformMatrix4fv(u['joints[0]'],false,bodyMatrices)
    gl.uniform4fv(u['rotations[0]'],rotations)
   }
   const w=o.morphTargetInfluences||[],scale=o.motion?gain[o.motion]:1
   gl.uniform3f(u.w0,(w[0]||0)*scale,(w[1]||0)*scale,(w[2]||0)*scale)
   gl.uniform3f(u.w1,(w[3]||0)*scale,(w[4]||0)*scale,(w[5]||0)*scale)
   gl.bindVertexArray(o.vao);gl.bindTexture(gl.TEXTURE_2D,o.map||tex[0])
   let c=o.material.color;gl.uniform4f(u.color,c.r**.45,c.g**.45,c.b**.45,o.map?0:1)
   gl.drawElements(gl.TRIANGLES,o.count,gl.UNSIGNED_SHORT,o.offset||0)
   stats.tri+=o.count/3;stats.calls++
  }
 }
 return {freeze,mipmaps,items,canvas,camera,animations:g.animations,draw,report:()=>({...stats,foundation:swim?.total,bodyTriangles:swim?.count/3,glError:gl.getError(),hair:nodes.find(n=>n.name==='Curl1.R').rotation.toArray(),hem:nodes.find(n=>n.name==='HemFront.R').rotation.toArray()})}
}
