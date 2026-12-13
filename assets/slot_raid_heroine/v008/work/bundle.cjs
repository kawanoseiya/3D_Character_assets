const fs=require('fs')
const js=require('esbuild').buildSync({entryPoints:['work/viewer.js'],minify:true,format:'iife',bundle:true,write:false,nodePaths:process.env.NODE_PATH.split(':')}).outputFiles[0].text
const buf=fs.readFileSync('delivery/heroine.glb'),len=buf.readUInt32LE(12),g=JSON.parse(buf.toString('utf8',20,20+len))
const foundation=require("./body-pack.cjs")(g)
const imgs=g.images.map((img,i)=>{
 const v=g.bufferViews[img.bufferView],p=28+len+v.byteOffset
 const text=buf.subarray(p,p+v.byteLength).toString('base64')
 buf.fill(0,p,p+v.byteLength)
 const mip=require('jpeg-js').decode(fs.readFileSync('work/mip'+i+'.jpg'),{formatAsRGBA:false})
 if(mip.width!==512||mip.height!==512||mip.data.length!==512*512*3)throw Error('Unexpected mip dimensions')
 return '<script id="mip'+i+'" type="application/octet-stream">'+mip.data.toString('base64')+'</script><img hidden id="tex'+i+'" alt="" data-src="data:'+img.mimeType+';base64,'+text+'">'
}).join('')
fs.writeFileSync('delivery/index.html',fs.readFileSync('work/viewer.html','utf8').replace('<body>',()=>'<body>'+imgs+foundation).replace('__REFERENCE__',()=>fs.readFileSync('source/reference.png').toString('base64')).replace('__GLB__',()=>require('./pack.cjs')(buf).toString('base64')).replace('__JS__',()=>js))
