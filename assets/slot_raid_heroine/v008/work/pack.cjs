// Compact the embedded copy only. 16-bit back references, with literal runs of up to 128 bytes.
function pack(buf){
 const map=new Int32Array(1<<20).fill(-1),out=Buffer.alloc(buf.length*2+4)
 out.writeUInt32LE(buf.length,0)
 let p=4,i=0,first=0
 function flush(){while(first<i){const n=Math.min(128,i-first);out[p++]=n-1;buf.copy(out,p,first,first+n);p+=n;first+=n}}
 while(i+4<buf.length){
 let k=Math.imul(buf.readUInt32LE(i),0x9e3779b1)>>>12,j=map[k];map[k]=i
 if(j>=0&&i-j<65536&&buf.readUInt32LE(j)===buf.readUInt32LE(i)){
 flush();let n=4
 while(n<131&&i+n<buf.length&&buf[i+n]===buf[j+n])n++
 out[p++]=128+n-4;out.writeUInt16LE(i-j,p);p+=2;i+=n;first=i
 }else i++
 }
 i=buf.length;flush();return out.subarray(0,p)
}
module.exports=pack
