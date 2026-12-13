const fs=require('fs'),{PNG}=require('pngjs')
function sheet(name,ids,w=428,h=700){
const img=new PNG({width:w*ids.length,height:h})
for(const [k,id] of ids.entries()){
 const shot=PNG.sync.read(fs.readFileSync('evidence/'+id+'.png'))
 PNG.bitblt(shot,img,433-w/2,431-h/2,w,h,k*w,0)
}
fs.writeFileSync('evidence/'+name+'.png',PNG.sync.write(img))
}
sheet('shape',['shape-front','shape-side','shape-back','reach','hip-shape'],418)
sheet('live',['neutral','blink','glance','reply','rest'].map(t=>'live-'+t),424,458)
if(fs.existsSync('evidence/face-beam.png')){
sheet('faces',['soft','smile','beam','R'].map(n=>'face-'+n),480,490)
sheet('looks',[0,4,1,2,3].map(n=>'outfit-'+n))
sheet('movement',['Peace','Shoulder','Walk','Kick'].map(n=>'swim-'+n),500)
}
