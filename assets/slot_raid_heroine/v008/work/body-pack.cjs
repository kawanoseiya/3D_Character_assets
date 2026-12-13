const fs=require('fs')
const esbuild=require('esbuild')
module.exports=g=>{
 const src=esbuild.buildSync({entryPoints:['work/garment.js'],format:'cjs',write:false}).outputFiles[0].text
 const mod={};new Function('require','module',src)(require,mod)
 const {makeBody,height}=mod.exports
 const v=makeBody(g.skins[0].joints.map(i=>g.nodes[i]))
 if(!v.xyz.every(Number.isFinite)||v.xyz.length/3>65535)throw Error('invalid body')
 const attrs=[],blocks=[]
 let offset=0
 function attr(index,array,n,Ty,format,normalized=false){
   const buf=Buffer.from(Ty.from(array).buffer)
   attrs.push({index,offset,n,format,normalized});blocks.push(buf);offset+=buf.length
 }
 attr(0,v.xyz,3,Float32Array,'FLOAT')
 attr(1,v.norm.map(a=>Math.round(a*32767)),3,Int16Array,'SHORT',true)
 attr(3,v.J,4,Uint8Array,'UNSIGNED_BYTE')
 attr(4,v.weights.map(a=>Math.round(a*65535)),4,Uint16Array,'UNSIGNED_SHORT',true)
 attr(11,v.pattern,3,Float32Array,'FLOAT')
 v.shapes.forEach((d,k)=>attr(k<6?5+k:6+k,d,3,Float32Array,'FLOAT'))
 blocks.push(Buffer.from(Uint16Array.from([...v.triangles,...v.lining]).buffer))
 const meta={attrs,offset,total:v.triangles.length,lining:v.lining.length}
 const rows=[]
 const position=new Float32Array(blocks[0].buffer,blocks[0].byteOffset,v.xyz.length)
 for(const y of [4,78,265,425,481,570,667,720,770]){
   let nearest=Infinity,source
   for(let i=1;i<v.pattern.length;i+=3){
     const d=Math.abs(v.pattern[i]-y)
     if(v.pattern[i]>=0&&d<nearest){nearest=d;source=v.pattern[i]}
   }
   let lo=Infinity,hi=-Infinity,fitted,count=0
   for(let i=0;i<v.triangles.length;i+=3)for(let k=0;k<3;k++){
     const a=3*v.triangles[i+k],b=3*v.triangles[i+(k+1)%3]
     const ya=v.pattern[a+1],yb=v.pattern[b+1]
     if(ya<0||ya>source||yb<=source)continue
     const t=(source-ya)/(yb-ya)
     const x=position[a]+(position[b]-position[a])*t
     fitted=position[a+1]+(position[b+1]-position[a+1])*t
     lo=Math.min(lo,x);hi=Math.max(hi,x);count++
   }
   if(Math.abs(fitted-height(source))>.002||!count||hi-lo<.04)throw Error('invalid section '+y)
   rows.push({requested:y,source,fitted,width:hi-lo,count})
 }
 const raw=Buffer.concat(blocks)
 const packed=require('./pack.cjs')(raw)
 fs.writeFileSync('evidence/foundation.json',JSON.stringify({rows,vertices:v.xyz.length/3,triangles:v.triangles.length/3,lined:v.lining.length/3,sha256:require('crypto').createHash('sha256').update(raw).digest('hex')},null,2))
 return '<script id="body-info" type="application/json">'+JSON.stringify(meta)+'</script><script id="body-data" type="application/octet-stream">'+packed.toString('base64')+'</script>'
}
