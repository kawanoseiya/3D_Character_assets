const fs=require('fs'),png=require('pngjs').PNG,rep=require('../evidence/browser.json')
let diff={},read=n=>png.sync.read(fs.readFileSync('evidence/'+n+'.png'))
for(let n of ['noGem','teal']){
let a=read('full'),b=read(n),x=9999,y=9999,X=0,Y=0,num=0
for(let j=0;j<850;j++)for(let i=0;i<800;i++){let k=(j*a.width+i)*4
if(a.data.readUInt32LE(k)===b.data.readUInt32LE(k))continue;num++;x=Math.min(x,i);y=Math.min(y,j);X=Math.max(i,X);Y=Math.max(j,Y)}
diff[n]={x,y,X,Y,num}
}
console.log(diff);fs.writeFileSync('evidence/charm.json',JSON.stringify(diff,null,2))
console.log(Object.keys(rep).filter(k=>rep[k].glError!==undefined).map(k=>[k,rep[k].glError]))
