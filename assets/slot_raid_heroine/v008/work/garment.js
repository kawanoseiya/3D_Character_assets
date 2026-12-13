// Adapted from user project SlotRaid/wardrobe/suits.js and suit-material.js
import * as T from "three"
const {sin,cos,abs,PI,exp}=Math
const S=(a,b,x)=>T.MathUtils.smoothstep(x,a,b)
const bell=(x,r)=>exp(-((x/r)**2))
const mix=(a,b,t)=>a+(b-a)*t
const unit=1.8/(996+421*.22)
export const height=y=>unit*(y-4+421*.22*(.45*Math.max(0,Math.min(1,(y-124)/125))+.55*Math.max(0,Math.min(1,(y-285)/115))))

// One body is shared by all five looks. The two leg loops meet along the
// inseam and become the left and right halves of each torso cross section.
function shell(){
 const vertices=[],triangles=[],bones=[],weights=[]
 const steps=88, outer=66
 for(const side of [-1,1]){
  const d=side>0?0:6
  let last=null
  function row(sample){
   const start=vertices.length/3
   for(let i=0;i<steps;i++){
    const [x,y,z]=sample(i)
    const X=x*side
    vertices.push(X/1000,y/1000,z/1000)
    let a,b,q
    if(y<115){a=10+d;b=9+d;q=1-S(49,95,y)}
    else if(y<345){a=9+d;b=8+d;q=1-S(231,303,y)}
    else if(y<481){a=8+d;b=0;q=(1-S(380,483,y))*mix(1,S(0,42,x),S(382,425,y))}
    else if(y<574){a=1;b=0;q=S(481,568,y)}
    else if(y<700){a=2;b=1;q=S(574,647,y)}
    else{a=3;b=2;q=S(724,770,y)}
    bones.push(a,b,0,0);weights.push(q,1-q,0,0)
    if(last!==null && !(y>=462 && i>=outer)){
     const k=(i+1)%steps,u=last+i,v=last+k,m=start+i,n=start+k
     if(side>0)triangles.push(u,v,m,v,n,m)
     else triangles.push(v,u,m,n,v,m)
    }
   }
   last=start
  }
  // The foot rolls with the ankle rather than bending at the ball of the foot.
  const leg=[
   [75,4,22,1,2],[75,5,22,22,46],[75,9,22,24,48],
   [75,18,22,24,48],[75,24,22,23.5,46.5],[75,29,19,23,43],
   [75,34,13,21,36],[75,43,6,18,28],[75,53,2,16,21],
   [75,65,1,14,16],[74,76,0,14.3,16],[73,87,0,12.8,14.7],
   [72,100,0,12.6,14.5],[71.5,119,0,13.7,15.8],[71,137,-1,15.8,18.5],
   [70,153,-2,18.9,21.4],[69.3,170,-2,22.3,24.9],[68.7,187,-1.3,24.5,27.4],
   [67.9,200,0,25.3,28.2],[66.8,212,3,24.8,27.9],[64,230,9,22.7,25],
   [61,243,13,20.5,22.3],[59.5,254,16.5,20.2,21.6],[58.7,264,18,21.6,23.6],
   [58,273,19,22.6,24],[57.8,281,21,22.5,23.9],[57.5,292,23,23.8,26],
   [57,305,24,26.8,29],[56.4,320,25,30.3,33.5],[56.2,335,26,34.8,38.3],
   [54.5,352,27,38.2,42.7],[52,372,27,41.7,46.6],
   [50,390,26,44,49.7],[48.3,405,25,45.5,51.5],[47,417,24,45,51.8]
  ]
  const theta=i=>2*PI*i/steps-PI/4
  function around([cx,y,cz,rx,rz],i){
   const t=theta(i),f=cos(t)
   const foot=S(30,70,y)
   // Offset the medial calf, kneecap and inner quad independently.
   const lateral=sin(t)
   const inward=Math.max(0,-lateral),outward=Math.max(0,lateral)
   const calf=1.8*bell(y-193,27)*inward+1.4*bell(y-207,25)*outward
   const quad=2.6*bell(y-298,18)*inward+1.3*bell(y-361,38)*outward
   const patella=3.5*bell(y-267,11)*Math.max(f,0)**5
   const achilles=1.7*bell(y-110,18)*Math.max(-f,0)**4
   return [cx+(rx+calf+quad)*lateral*mix(.92+.12*f,1,foot),y,cz+rz*f+patella-achilles]
  }
  // Interpolate the measured sections, preserving the small changes at the knees.
  function interpolate(rows,index,t){
   const a=rows[index-1],b=rows[index],before=rows[index-2]||a,after=rows[index+1]||b
   return a.map((v,k)=>{
    const m0=(b[k]-before[k])/(b[1]-before[1])*(b[1]-a[1])
    const m1=(after[k]-v)/(after[1]-a[1])*(b[1]-a[1])
    return mix(v,b[k],t*t*(3-2*t))+t*(1-t)*((1-t)*m0-t*m1)
   })
  }
  row(i=>around(leg[0],i))
  for(let j=1;j<leg.length;j++){
   const n=Math.max(1,Math.ceil((leg[j][1]-leg[j-1][1])/5))
   for(let k=1;k<=n;k++){
    const ring=interpolate(leg,j,k/n)
    row(i=>around(ring,i))
   }
  }
  function junction(i){
   const angle=PI*i/outer
   const x=i<=outer?96*sin(angle):0
   const f=i<=outer?cos(angle):2*(i-outer)/(steps-outer)-1
   return [x,425+30*(x/96)**2+21*f*f,19+61*f-6*S(.2,.94,-f)]
  }
  for(let n=1;n<=6;n++)row(i=>{
   const t=n/6,A=around(leg.at(-1),i),B=junction(i)
   return B.map((v,k)=>mix(A[k],v,t))
  })
  const torso=[
   [462,96,18.8,61],[473,95.1,19,61],[485,92.1,20,60],[497,87,22,58],
   [511,79.4,25,54],[526,70,28,50],[543,60.4,29,45.5],[559,54.2,29,42.9],
   [571,52.1,28,42.5],[583,52.5,27,43.3],[597,55.4,25,45.8],[612,59.5,23,48],
   [627,62.5,22,49],[641,65,21,49.6],[654,66.7,21,50],[666,67,21,49],
   [678,67.5,21,48.5],[690,69,21,47],[701,72,21,46],[710,76,21,44.7],
   [718,75,21,42],[727,63,21,38],[735,47,22,32],[742,30,22,26],
   [748,21,22,21.8],[756,19.8,22,21],[766,19.5,21,20.5],[776,19.8,20,20],[784,18,19,17],[794,12,18,13],[800,1,18,1]
  ]
  const sections=torso.map(([y,w,c,r])=>[w,y,c,r])
  for(let r=0;r<sections.length;r++){
   const count=r===0?1:Math.ceil((sections[r][1]-sections[r-1][1])/2.5)
   for(let n=1;n<=count;n++){
    const [width,y,center,depth]=r?interpolate(sections,r,n/count):sections[0]
    row(i=>{
     const t=PI*Math.min(1,i/outer),f=cos(t)
     const fullness=bell(y-665,32)
     const x=(width+14*fullness*S(-.3,.4,f))*sin(t)
     // Smoothly blend the chest wall into a pair of fitted, rounded cups.
     const shell=center+depth*f
     const height=y-669
     const r2=((x-36)/40.5)**2+(height/(height>0?49:38))**2
     const h=1-r2
     const cap=62+57*Math.sqrt(.5*(h+Math.hypot(h,.13)))
     const blend=S(-.16,.39,f)*(1-S(.8,1.38,r2))
     const front=mix(shell,(shell+cap+Math.hypot(shell-cap,7))*.5,blend)
     const belly=(2.8*bell(y-528,29)-1.6*bell(y-541,4)*bell(x,2.4))*S(.64,1,f)
     const back=7.6*bell(y-459,39)*S(.1,.95,-f)
     return [x,y,front+belly-back]
    })
   }
  }

 }
 return {vertices,triangles,bones,weights}
}
export const pattern=`   float spot(float x,float r){return exp(-x*x/(r*r));}
   float edge(float x,float r){
    float a=clamp(fwidth(x)*.45,.25,1.4);
    return 1.-smoothstep(r-a,r+a,abs(x));
   }
   float lace(float h,float u){
    vec2 q=vec2(mod(u+5.,10.)-5.,h);
    float circle=length(q);
    return max(edge(circle-4.,.95),edge(circle,1.35));
   }
   vec3 design(vec3 p){
    float x=abs(p.x),y=p.y,z=p.z;
    float front=smoothstep(20.,65.,z);
    vec3 skin=vec3(1.,.644,.515);
    vec3 rose=vec3(.79,.24,.26);
    vec3 gold=vec3(1.,.57,.12),ivory=vec3(1.,.917,.802);
    vec3 teal=vec3(.008,.485,.51),deep=vec3(.008,.065,.125);
    vec3 berry=vec3(.32,.012,.072),blush=vec3(1.,.46,.54);
    float pink=.19*spot(y-271.,16.)*front+.15*spot(y-82.,10.);
    pink+=.135*spot(y-268.,13.)*smoothstep(14.,41.,z);
    pink+=.075*spot(y-391.,28.)*spot(x,28.);
    pink+=.09*spot(y-233.,10.)*(1.-front);
    pink+=.40*spot(y-541.,3.6)*spot(x,2.2)*front;
    pink+=.10*spot(y-647.,12.)+.13*spot(y-747.,14.);
    pink+=.095*spot(y-588.,40.)*smoothstep(30.,64.,x);
    pink+=.17*spot(y-727.+.22*x,2.9)*spot(x-33.,19.)*front;
    pink+=.13*spot(y-692.,13.)*spot(x,7.)*front;
    skin=mix(skin,rose,pink);
    skin*=1.-.092*spot(y-625.,11.)*front-.065*spot(y-439.,52.)*spot(x,14.);
    skin+=vec3(.033,.038,.036)*spot(y-722.+.11*x,3.1)*spot(x-35.,19.)*front;
    vec3 plum=vec3(.065,.009,.053),coral=vec3(1.,.062,.16);
    float thigh=spot(x-62.,12.)*spot(y-363.,43.)*smoothstep(42.,69.,z);
    float shin=spot(x-69.,8.)*spot(y-184.,49.)*smoothstep(11.,26.,z);
    skin+=vec3(.052,.066,.055)*(thigh+.65*shin);
    // Shade the contour beneath the chin and the turn of the collarbone.
    float shade=smoothstep(753.,782.,y);
    skin*=mix(vec3(1.),vec3(.65,.46,.45),shade);
    skin+=vec3(.022,.031,.025)*spot(y-733.+.18*x,3.4)*front;
    if(look==0||look==4){
     float border=y-292.;
     if(border<0.)return mix(vec3(.074,.007,.054),gold,edge(border+5.,2.6));
     if(p.x<0.&&abs(y-382.)<7.)return mix(vec3(.122,.008,.042),gold,edge(abs(y-382.)-5.,1.1));
     if(y>401.+.43*x)return mix(vec3(.085,.007,.047),gold,edge(y-405.-.43*x,1.5));
     return skin;
    }
    if(y<109.){
     vec3 band=lingerie?berry:(bikini?plum:deep);
     vec3 accent=lingerie?blush:(bikini?coral:teal);
     if(y<18.)return mix(band,gold,edge(y-14.,1.35));
     if(abs(y-79.)<6.)return mix(band,gold,edge(abs(y-79.)-4.5,1.));
     float strap=abs(z-45.-.47*(x-75.));
     if(strap<10.)return mix(accent,gold,edge(strap-8.5,1.3));
     if(abs(z-43.+.68*(x-75.))<5.)return band;
     if(z>60.&&y>19.)return mix(skin,rose,.32*edge(z-67.,1.5));
     return skin;
    }
    // The leg opening rises toward each outer hip.
    float cut=401.+.51*x+6.*smoothstep(52.,86.,x)-8.*(1.-front);
    if(lingerie)cut=406.+54.*smoothstep(5.,90.,x)-11.*(1.-front);
    if(bikini)cut=411.+60.*smoothstep(6.,90.,x)-14.*(1.-front);
    float hem=y-cut;
    if(hem<0.)return skin;
    if(bikini){
     // Curved halter neckline, contrast piping and sunburst embroidery.
     float band=478.+21.*smoothstep(0.,92.,x);
     float cupTop=664.+44.*smoothstep(1.,45.,x)-48.*smoothstep(45.,80.,x);
     float high=mix(652.,cupTop,front);
     float low=631.+front*(4.-6.*spot(x-36.,24.)+11.*spot(x,15.));
     float halter=abs(x-(46.-.56*(y-703.)));
     if(y>high){
      if(halter<5.2 && y<750.)return mix(plum,gold,edge(halter-4.1,.9));
      return skin;
     }
     if(y>band && y<low)return skin*(1.-.13*spot(y-low,5.)-.06*spot(y-band,3.));
     float trim=y<560.?min(hem,band-y):min(high-y,y-low);
     float light=spot(x-34.,23.)*spot(y-677.,22.)*front;
     vec3 cloth=mix(plum,vec3(.303,.017,.134),.46+.22*cos(y*.08)+light*.31);
     float u=x+.28*z;
     vec2 p2=mod(vec2(u+10.*floor(y/19.),y),vec2(20.,19.))-vec2(10.,9.5);
     float star=pow(abs(p2.x)*.24,.64)+pow(abs(p2.y)*.21,.64);
     cloth=mix(cloth,gold,(1.-smoothstep(.59,1.02,star))*.76);
     cloth=mix(cloth,coral,1.-smoothstep(5.4,6.7,trim));
     cloth=mix(cloth,gold,edge(trim-6.8,1.05));
     cloth=mix(cloth,ivory,edge(trim-1.,.85));
     return cloth;
    }
    float waist=489.+18.*smoothstep(0.,89.,x);
    float heart=687.+17.*sin(min(x/69.,1.)*3.14159)-15.*smoothstep(51.,77.,x);
    if(lingerie)heart=671.+33.*sin(1.57*min(1.,x/49.))-37.*smoothstep(54.,79.,x);
    float top=mix(654.,heart,front);
    float lower=628.+front*(8.-10.*spot(x-36.,22.)+6.*spot(x,8.));
    float distance=top-y;
    float strap=abs(x-(lingerie?50.-.032*(y-697.):54.-.53*(y-694.)));
    if(distance<0.){
     float w=lingerie?3.9:7.8;
     if(lingerie && abs(y-704.)<3.6 && strap<4.5)return gold;
     if(y<=(lingerie?739.:752.) && strap<w)
      return mix(lingerie?berry:(bikini?plum:deep),gold,edge(strap-w+1.,.85));
     return skin;
    }
    if(!lingerie){
     float axis=37.+.25*abs(y-570.)+.00046*(y-555.)*(y-555.);
     float side=x-axis;
     vec3 sea=mix(teal,vec3(.015,.68,.64),smoothstep(475.,690.,y));
     sea=mix(sea,deep,smoothstep(-1.,1.,side));
     sea=mix(sea,ivory,edge(side+4.,1.55));
     sea=mix(sea,gold,edge(side-1.,1.35));
     float border=min(distance,hem);
     sea=mix(sea,deep,1.-smoothstep(6.,7.,border));
     sea=mix(sea,gold,edge(border-5.,1.3));
     sea=mix(sea,ivory,edge(border-1.25,1.1));
     float belt=y-536.-.12*x;
     sea=mix(sea,deep,edge(belt,6.));
     sea=mix(sea,gold,edge(abs(belt)-5.3,.9));
     if(z>62.){
      float gem=abs(x)+abs(y-536.)*.87;
      sea=mix(sea,gold,1.-smoothstep(11.,12.,gem));
      sea=mix(sea,deep,1.-smoothstep(7.,8.,gem));
      sea=mix(sea,ivory,1.-smoothstep(3.,4.,gem));
     }
     return sea;
    }
    // Rose satin with a doubled scallop trim and a small repeating jacquard.
    if(y>waist && y<lower){
     return skin*(1.-.105*spot(y-lower,4.5)-.074*spot(y-waist,3.));
    }
    float border=y<560.?min(waist-y,hem):min(distance,y-lower);
    float u=x+.39*z;
    float cup=length(vec2((x-36.)/41.,(y-669.)/38.));
    float sheen=spot(x-36.,21.)*spot(y-679.,19.)*front;
    vec3 satin=mix(blush,vec3(.79,.081,.194),.46+.23*cos(y*.074));
    satin=mix(satin,ivory,sheen*.36);
    if(y>600. && front>.1){
     satin=mix(satin,berry,front*(.25*smoothstep(.45,1.,cup)+.21*spot(x,8.)));
     satin=mix(satin,berry,front*.53*edge(cup-.9,.033));
     satin=mix(satin,ivory,front*.42*edge(cup-.85,.015));
    }
    vec2 dotUV=vec2(u+7.*floor(y/14.),y);
    float pearl=length(mod(dotUV,vec2(14.))-vec2(7.));
    satin=mix(satin,ivory,.47*edge(pearl,1.1));
    satin=mix(satin,berry,1.-smoothstep(6.,8.,border));
    satin=mix(satin,ivory,.90*lace(border-6.,u));
    satin=mix(satin,ivory,edge(border-1.5,1.15));
    return satin;
   }
`
// Keep the original fabric coordinates. Match ankles, knees, pelvis, chest and neck to this rig.
export function makeBody(bones){
 const {vertices,triangles,bones:idx,weights}=shell()
 const names=['Hips','Spine','Chest','Neck','','','','','Thigh.L','Shin.L','Foot.L','','','','Thigh.R','Shin.R','Foot.R']
 const joint=n=>{const j=bones.findIndex(b=>b.name===n);if(j<0)throw Error('Unknown bone '+n);return j}
 const J=idx.map(n=>joint(names[n]))
 const xyz=[],pattern=[],shapes=Array.from({length:8},()=>[])
 const curve=(v,keys)=>{let j=1;while(j<keys.length-1&&keys[j][0]<v)j++
   const [lo,a]=keys[j-1],[hi,b]=keys[j];return mix(a,b,(v-lo)/(hi-lo))}
 for(let k=0;k<vertices.length;k+=3){
  let x=vertices[k]*1000,y=vertices[k+1]*1000,z=vertices[k+2]*1000,s=x<0?-1:1
  const Y=height(y),X=x*unit
  const Z=(z-curve(y,[[0,12],[78,23],[264,18],[410,22],[530,22],[690,18],[800,11]]))*unit
  xyz.push(X,Y,Z);pattern.push(x,y,z)
  const left=S(-.045,.045,X),r=S(.02,.105,Z)*S(1.105,1.214,Y)*(1-S(1.274,1.345,Y))*(.52+.48*S(0,.056,abs(X)))
  for(let i=0;i<6;i++){
    const a=i%3,g=r*(i<3?1-left:left)
    shapes[i].push(a===0?g*.009:0,a===1?g*.016:0,a===2?g*.013:0)
  }
  const v=S(.502,.616,Y)*(1-S(.74,.835,Y))
  for(let i=0;i<2;i++){
    const w=v*(i===0?1-left:left)
    shapes[6+i].push((X-s*.088)*.085*w,-.002*w,.006*w)
  }
 }
 // Rounded arms follow clavicle, upper arm and forearm. The existing hands and cuffs stay.
 for(const s of [-1,1]){
  const l=s<0?'.R':'.L'
  let last
  for(const [x,y,z,r,a,t,bl] of [[97,1339,0,9,0,0,0],[109,1334,0,25,0,1,.25],[125,1317,0,39,0,1,.6],[139,1294,-1,41,0,1,.87],[155,1269,-4,38,0,1,1],[172,1227,-8,33,1,2,0],[192,1185,-14,30,1,2,0],[212,1141,-18,27,1,2,.24],[223,1123,-20,27,1,2,.5],[234,1104,-16,27,1,2,.76],[248,1079,-10,29,1,2,1],[268,1044,-2,28,1,2,1],[287,1007,7,29,1,2,1],[308,966,17,25,1,2,1],[331,926,28,22,1,2,1],[336,916,29,21,1,2,1],[340,905,30,17,1,2,1]]){
   const start=xyz.length/3,N=32
   for(let i=0;i<N;i++){
    let q=i*2*PI/N,u=r*cos(q)
    xyz.push(s*(x+.92*u)*.001,(y+.396*u)*.001,(z+r*sin(q))*.001)
    pattern.push(0,-1,0)
    const n=['Shoulder','UpperArm','Forearm']
    J.push(joint(n[a]+l),joint(n[t]+l),0,0);weights.push(1-bl,bl,0,0)
    for(const d of shapes)d.push(0,0,0)
    if(last!==undefined){
      const j=(i+1)%N
      if(s>0)triangles.push(last+i,last+j,start+i,last+j,start+j,start+i)
      else triangles.push(last+j,last+i,start+i,start+j,last+j,start+i)
    }
   }
   last=start
  }
 }
 const geo=new T.BufferGeometry()
 geo.setAttribute('position',new T.Float32BufferAttribute(xyz,3));geo.setIndex(triangles);geo.computeVertexNormals()
 const norm=geo.attributes.normal.array
 for(let i=0;i<xyz.length;i+=3)if(abs(xyz[i])<.00001)norm[i]=0
 // Only draw triangles that can be visible under the original boots, dress and sleeves.
 const lining=[]
 for(let i=0;i<triangles.length;i+=3){
   const y=pattern[3*triangles[i]+1]
   if(y>=123&&y<=498)lining.push(...triangles.slice(i,i+3))
 }
 return {xyz,J,weights,pattern,triangles,norm,shapes,lining}
}
