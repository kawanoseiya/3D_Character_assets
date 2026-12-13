const fs=require('fs'), T=require('three'), jpeg=require('jpeg-js'), {PNG}=require('pngjs');
const src='source';
const types={5120:Int8Array,5122:Int16Array,5121:Uint8Array,5123:Uint16Array,5125:Uint32Array,5126:Float32Array};
async function load(file){
 const raw=fs.readFileSync(file),len=raw.readUInt32LE(12),g=JSON.parse(raw.subarray(20,20+len)),bin=raw.subarray(28+len);
 const {MeshoptDecoder}=require('three/examples/jsm/libs/meshopt_decoder.module.js')
 await MeshoptDecoder.ready
 const decoded=new Map()
 for(const [i,v] of g.bufferViews.entries()){
  const ext=v.extensions?.EXT_meshopt_compression
  if(!ext)continue
  const dest=Buffer.alloc(ext.count*ext.byteStride),start=ext.byteOffset||0
  MeshoptDecoder.decodeGltfBuffer(dest,ext.count,ext.byteStride,bin.subarray(start,start+ext.byteLength),ext.mode,ext.filter)
  decoded.set(i,dest)
 }
 function view(i){if(decoded.has(i))return decoded.get(i);const v=g.bufferViews[i],a=v.byteOffset||0;return bin.subarray(a,a+v.byteLength)}
 function arr(i,type,n,o=0){const b=view(i);return new types[type](b.buffer,b.byteOffset+o,n)}
 function read(i){const a=g.accessors[i],w={VEC2:2,VEC3:3,VEC4:4,SCALAR:1,MAT4:16}[a.type],n=a.count*w;
 let v=a.bufferView==null?new types[a.componentType](n):arr(a.bufferView,a.componentType,n,a.byteOffset);
 const viewDef=g.bufferViews[a.bufferView],stride=(viewDef?.byteStride||w*v.BYTES_PER_ELEMENT)/v.BYTES_PER_ELEMENT;
 if(stride!==w){
  const d=arr(a.bufferView,a.componentType,(a.count-1)*stride+w,a.byteOffset);
  v=new v.constructor(n);for(let j=0;j<n;j++)v[j]=d[Math.floor(j/w)*stride+j%w]
 }
 if(a.normalized)v=Float32Array.from(v,x=>x/({5120:127,5121:255,5122:32767,5123:65535}[a.componentType]))
 if(a.sparse){let s=a.sparse,ids=arr(s.indices.bufferView,s.indices.componentType,s.count),values=arr(s.values.bufferView,a.componentType,w*s.count);
 for(let k=0;k<ids.length;k++)v.set(values.subarray(k*w,(k+1)*w),ids[k]*w)}
 return v}
 const meshes=g.meshes.map(m=>{let p=m.primitives[0],a=Object.fromEntries(Object.entries(p.attributes).map(([k,i])=>[k,read(i)]));
 return {...a,ids:read(p.indices),morphs:Object.fromEntries((p.targets||[]).map((x,i)=>[m.extras.targetNames[i],read(x.POSITION)])),mat:p.material}});
 const images=g.images.map(im=>im.mimeType==='image/png'?PNG.sync.read(view(im.bufferView)):jpeg.decode(view(im.bufferView),{maxMemoryUsageInMB:1024}));
 return {g,bin,view,read,images,meshes}
}
function render(defaultModel,width,height,shots,file){
 const out=new PNG({width:width*shots.length,height});const bg=[239,229,220];
 for(let i=0;i<out.data.length;i+=4)out.data.set([...bg,255],i);
 shots.forEach(({model=defaultModel,angle=0,y=.50,z=0,x=0,h=1.06,pose,weights={}},s)=>{
 const depth=new Float32Array(width*height).fill(-100);
 const r=angle*Math.PI/180,cos=Math.cos(r),sin=Math.sin(r),scale=height/h;
 for(const m of model.meshes){
 const p=m.POSITION,uv=m.TEXCOORD_0||new Float32Array(p.length),n=m.NORMAL,colors=m.COLOR_0,I=m.ids,mat=model.g.materials[m.mat].pbrMetallicRoughness,tex=mat.baseColorTexture?model.images[model.g.textures[mat.baseColorTexture.index].source]:{width:1,height:1,data:mat.baseColorFactor.map(v=>255*v**.45)},verts=[];
 for(let i=0;i<p.length/3;i++){
 let a=new T.Vector3().fromArray(p,i*3),b=new T.Vector3().fromArray(n,i*3);
 for(const [name,w] of Object.entries(weights))if(m.morphs[name])a.addScaledVector(new T.Vector3().fromArray(m.morphs[name],3*i),w);
 if(pose){let mat=new T.Matrix4(),el=mat.elements;el.fill(0);
 for(let j=4*i;j<4*i+4;j++){const w=m.WEIGHTS_0[j];if(w){const e=pose[m.JOINTS_0[j]].elements;for(let l=0;l<16;l++)el[l]+=w*e[l]}}
 a.applyMatrix4(mat);b.transformDirection(mat)}
 a.sub(new T.Vector3(x,y,z));
 let l=Math.max(.05,.83+.22*(b.y*.55+b.x*(sin*.75-cos*.38)+b.z*(cos*.75+sin*.38)));
 verts.push([(a.x*cos-a.z*sin)*scale+width/2,height/2-a.y*scale,a.z*cos+a.x*sin,tex.width*uv[2*i],tex.height*uv[2*i+1],...[0,1,2].map(j=>l*Math.sqrt(colors?colors[3*i+j]:1))])}
 for(let t=0;t<I.length;t+=3){const a=verts[I[t]],b=verts[I[t+1]],c=verts[I[t+2]],dx=b[0]-a[0],dy=b[1]-a[1],ex=c[0]-a[0],ey=c[1]-a[1],det=dx*ey-dy*ex;
 if(Math.abs(det)<1e-8)continue;
 const x0=Math.max(0,Math.ceil(Math.min(a[0],b[0],c[0]))),x1=Math.min(width-1,Math.max(a[0],b[0],c[0])),y1=Math.min(height-1,Math.max(a[1],b[1],c[1]));
 for(let j=Math.max(0,Math.ceil(Math.min(a[1],b[1],c[1])));j<=y1;j++)for(let i=x0;i<=x1;i++){
 const k=(ey*(i-a[0])-ex*(j-a[1]))/det,l=(dx*(j-a[1])-dy*(i-a[0]))/det,f=1-k-l;if(Math.min(k,l,f)<-1e-7)continue;
 const v=q=>a[q]*f+b[q]*k+c[q]*l,d=v(2),idx=j*width+i;if(depth[idx]>d)continue;depth[idx]=d;
 const base=((Math.floor(v(4))%tex.height+tex.height)%tex.height*tex.width+(Math.floor(v(3))%tex.width+tex.width)%tex.width)*4;
 for(let q=0;q<3;q++)out.data[4*(j*out.width+s*width+i)+q]=Math.min(255,Math.max(0,tex.data[base+q]*v(q+5)));
 }}
 }
 });
 fs.writeFileSync(file,PNG.sync.write(out))
}
module.exports={T,load,render,src};
