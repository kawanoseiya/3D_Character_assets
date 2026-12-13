const {load,render,T}=require('./io.cjs')
const {GLTFLoader}=require('three/examples/jsm/loaders/GLTFLoader.js')
const {MeshoptDecoder}=require('three/examples/jsm/libs/meshopt_decoder.module.js')
const fs=require('fs'),assert=require('assert')
global.self=global; global.createImageBitmap=async()=>({width:1,height:1,close(){}})
async function open(path='delivery/heroine.glb'){const b=fs.readFileSync(path)
 const g=await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(b.buffer.slice(b.byteOffset,b.byteOffset+b.length),'')
 let skin;g.scene.traverse(o=>{if(o.isSkinnedMesh)skin=o})
 const mix=new T.AnimationMixer(g.scene),clips=g.animations
 function pose(i,t){
  mix.stopAllAction();const act=mix.clipAction(clips[i]).reset().play()
  act.time=t;mix.update(0);g.scene.updateMatrixWorld(true)
  const s=skin.skeleton;s.update()
  assert(s.boneMatrices.every(Number.isFinite))
  const mats=s.bones.map((bone,k)=>bone.matrixWorld.clone().multiply(s.boneInverses[k]).multiply(skin.bindMatrix))
  return mats
 }
 return {clips,pose,skin,g}
}
module.exports={open}
