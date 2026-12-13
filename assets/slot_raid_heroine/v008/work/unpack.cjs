module.exports=function unpack(b){
 const out=new Uint8Array(new DataView(b.buffer,b.byteOffset).getUint32(0,true))
 let i=4,p=0
 while(i<b.length){
 let n=b[i++]
 if(n<128){n++;for(let k=0;k<n;k++)out[p++]=b[i++]}
 else{n-=124;let j=p-(b[i++]|(b[i++]<<8));while(n--)out[p++]=out[j++]}
 }
 if(p!==out.length)throw Error('GLB length')
 return out
}
