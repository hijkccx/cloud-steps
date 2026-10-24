import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from '../dist/vendor/three.module.js';
import { TOWER,activeEdges,nodePosition } from '../dist/tower-state.js';
import { DECK_PROFILE } from '../dist/seam.js';
import { buildTower } from '../dist/tower-scene.js';

const scene=new THREE.Scene();
const palette={ivory:0xe8dcc6,pale:0xf4ebdb,mint:0x88ad9e,teal:0x60948b,coral:0xd3a08f,brass:0xb6a77f,stone:0xc7c6b3,dark:0x597a72};
const materials=new Map();
const material=color=>{if(!materials.has(color))materials.set(color,new THREE.MeshStandardMaterial({color}));return materials.get(color);};
const mesh=(geo,mat,parent=scene)=>{const object=new THREE.Mesh(geo,mat);parent.add(object);return object;};
// Match the production builders in main.js, including tessellation defaults.
const box=(w,h,d,x,y,z,color=palette.ivory,parent=scene)=>{const o=mesh(new THREE.BoxGeometry(w,h,d),material(color),parent);o.position.set(x,y,z);return o;};
const cylinder=(rt,rb,h,x,y,z,color,parent=scene,segments=40)=>{const o=mesh(new THREE.CylinderGeometry(rt,rb,h,segments),material(color),parent);o.position.set(x,y,z);return o;};
const torus=(r,t,x,y,z,color,parent=scene)=>{const o=mesh(new THREE.TorusGeometry(r,t,6,64),material(color),parent);o.rotation.x=Math.PI/2;o.position.set(x,y,z);return o;};
const sphere=(r,x,y,z,color,parent=scene,detail=2)=>{const o=mesh(new THREE.IcosahedronGeometry(r,detail),material(color),parent);o.position.set(x,y,z);return o;};
const roadSlab=(w,d,x,top,z,skin,body,parent)=>({
  skin:box(w,DECK_PROFILE.skin,d,x,top-DECK_PROFILE.skin/2,z,skin,parent),
  body:box(w,DECK_PROFILE.body,d,x,top-DECK_PROFILE.skin-DECK_PROFILE.body/2,z,body,parent),
});
const addArch=(x,y,z,w,h,color,parent=scene,yaw=0)=>{
  const r=w/2,spring=h-r,t=.17,shape=new THREE.Shape();
  shape.moveTo(-r,0);shape.lineTo(-r,spring);shape.absarc(0,spring,r,Math.PI,0,true);shape.lineTo(r,0);shape.lineTo(-r,0);
  const inner=new THREE.Path();inner.moveTo(-r+t,0);inner.lineTo(r-t,0);inner.lineTo(r-t,spring);inner.absarc(0,spring,r-t,0,Math.PI,false);inner.lineTo(-r+t,0);shape.holes.push(inner);
  const o=mesh(new THREE.ExtrudeGeometry(shape,{depth:.28,bevelEnabled:false,curveSegments:24}),material(color),parent);o.position.set(x,y,z);o.rotation.y=yaw;return o;
};
const dot=(x,y,z,r=.06,parent=scene,color=0xd7cbaa)=>cylinder(r,r,.012,x,y+.014,z,color,parent,16);
const tower=buildTower({THREE,scene,palette,material,mesh,box,cylinder,torus,sphere,roadSlab,addArch,dot});
const qa=tower.geometry,ray=new THREE.Raycaster(),down=new THREE.Vector3(0,-1,0);
const report={assertions:0,stableStates:0,pathSamples:0,riderSamples:0,rotationFrames:0,liftFrames:0,stoneFrames:0,portCrossSections:0};
const check=(condition,message)=>{report.assertions++;assert.ok(condition,message);};
const point=p=>new THREE.Vector3(p.x,p.y,p.z);
const visible=o=>{for(let p=o;p;p=p.parent)if(!p.visible)return false;return true;};
const allMeshes=[];qa.root.traverse(o=>{if(o.isMesh)allMeshes.push(o);});
const allVisible=()=>allMeshes.filter(o=>visible(o));
function supported(position,label){
  const hitsAt=(dx,dz)=>{ray.set(position.clone().add(new THREE.Vector3(dx,.025,dz)),down);ray.far=.055;return ray.intersectObjects(qa.surfaces.filter(visible),false);};
  let hits=hitsAt(0,0);
  if(!hits.length)for(const [x,z]of [[1e-5,0],[-1e-5,0],[0,1e-5],[0,-1e-5]])hits.push(...hitsAt(x,z));
  check(hits.length>0,`${label}: centre of feet meets real deck`);
}
function clearBody(position,label){
  const list=allVisible();
  for(const [x,z]of [[0,0],[.24,0],[-.24,0],[0,.24],[0,-.24]]){
    ray.set(position.clone().add(new THREE.Vector3(x,.99,z)),down);ray.far=.965;
    const hits=ray.intersectObjects(list,false);
    check(hits.length===0,`${label}: body ray (${x},${z}) intersects ${hits[0]?.object?.name||hits[0]?.object?.geometry?.type||'nothing'} at ${hits[0]?.point?.toArray()}`);
  }
}
const defaults={entryOrientation:1,q:2,view:0,liftLevel:0,stone:'base',latched:false};
for(const q of [0,1,2,3])for(const liftLevel of [0,1])for(const latched of [false,true]){
  const s={...defaults,q,liftLevel,latched,stone:q===1?'arm':'base'};tower.update(s);scene.updateMatrixWorld(true);report.stableStates++;
  const optical=new Set(TOWER.illusions.map(e=>[e.a,e.b].sort().join('|')));
  for(const [a,b]of activeEdges(s)){
    if(TOWER.nodes[a].region==='entry'||TOWER.nodes[b].region==='entry'||optical.has([a,b].sort().join('|')))continue;
    const p=point(nodePosition(a,s)),end=point(nodePosition(b,s));
    for(let i=0;i<=16;i++){
      const v=new THREE.Vector3().lerpVectors(p,end,i/16),label=`${a}→${b} q${q} lift${liftLevel} latch${latched} t${i}/16`;
      supported(v,label);clearBody(v,label);report.pathSamples++;
    }
  }
}

// Actual oriented production decks are compared with every fixed bank using
// the separating-axis theorem. An AABB-only test would overestimate diagonals.
function rect(o){
  o.geometry.computeBoundingBox();const bb=o.geometry.boundingBox,vertices=[];
  for(const [x,z]of [[bb.min.x,bb.min.z],[bb.max.x,bb.min.z],[bb.max.x,bb.max.z],[bb.min.x,bb.max.z]])vertices.push(new THREE.Vector3(x,0,z).applyMatrix4(o.matrixWorld));
  const bounds=new THREE.Box3().setFromObject(o);return{vertices,minY:bounds.min.y,maxY:bounds.max.y};
}
function overlap(a,b){
  if(Math.min(a.maxY,b.maxY)-Math.max(a.minY,b.minY)<1e-6)return false;
  for(const poly of [a.vertices,b.vertices])for(let i=0;i<poly.length;i++){
    const p=poly[i],next=poly[(i+1)%poly.length],axis={x:next.z-p.z,z:p.x-next.x};
    const project=vertices=>vertices.map(v=>v.x*axis.x+v.z*axis.z),pa=project(a.vertices),pb=project(b.vertices);
    if(Math.min(Math.max(...pa),Math.max(...pb))-Math.max(Math.min(...pa),Math.min(...pb))<1e-6)return false;
  }
  return true;
}
const deckMeshes=qa.bridges.flatMap(b=>[b.deck.skin,b.deck.body]);
for(const q of [0,1,2,3])for(const direction of [-1,1])for(let frame=0;frame<=100;frame++){
  const from={...defaults,q,stone:'arm',latched:true},to=(q+direction+4)%4;
  tower.update(from,{kind:'rings',from,to,progress:frame/100});scene.updateMatrixWorld(true);
  for(const moving of deckMeshes)for(const fixed of qa.fixedSolids)check(!overlap(rect(moving),rect(fixed)),`rotor q${q}→${to} frame${frame}: deck clears fixed bank`);
  for(const bridge of qa.bridges)for(const distance of [0,1.3,2.6]){
    const v=new THREE.Vector3(distance,0,0).applyMatrix4(bridge.group.matrixWorld);
    supported(v,`rider ${bridge.name} d${distance} frame${frame}`);clearBody(v,`rider ${bridge.name} d${distance} frame${frame}`);report.riderSamples++;
  }
  report.rotationFrames++;
}

// The paired full-width cross-sections, not just endpoint centres, agree in
// screen space. The entry has its own pre-existing seam test.
for(const seam of TOWER.illusions.filter(s=>s.id!=='entry')){
  const axis=TOWER.views[seam.view].axis,camera=new THREE.OrthographicCamera(-10,10,10,-10,.1,100);
  camera.position.set(axis.x*30,axis.y*30,axis.z*30);camera.lookAt(0,0,0);camera.updateMatrixWorld(true);
  const a=point(TOWER.nodes[seam.a]),b=point(TOWER.nodes[seam.b]);
  const tangent=point(seam.direction),side=new THREE.Vector3(-tangent.z,0,tangent.x).multiplyScalar(DECK_PROFILE.width/2);
  for(const sideSign of [-1,1])for(const vertical of [0,-DECK_PROFILE.total]){
    const pa=a.clone().addScaledVector(side,sideSign);pa.y+=vertical;
    const pb=b.clone().addScaledVector(side,sideSign);pb.y+=vertical;
    pa.project(camera);pb.project(camera);
    check(Math.hypot(pa.x-pb.x,pa.y-pb.y)<1e-10,`${seam.id}: complete end section projection is flush`);report.portCrossSections++;
  }
}

const capEdges=[['lowerW|wPort','sPort|sOuter',0],['lowerN|nPort','uwPort|uwOuter',1],['upperN|unPort','crown|crown1',2]];
for(const [near,far,view]of capEdges){
  tower.update({...defaults,view});scene.updateMatrixWorld(true);
  const axis=TOWER.views[view].axis,camera=new THREE.OrthographicCamera(-10,10,10,-10,.1,100);camera.position.set(axis.x*30,axis.y*30,axis.z*30);camera.lookAt(0,0,0);camera.updateMatrixWorld(true);
  const end=(edge,which)=>{
    const deck=qa.pathStrips.get(edge).deck,result=[];
    for(const layer of ['skin','body']){
      const object=deck[layer];object.geometry.computeBoundingBox();const bb=object.geometry.boundingBox,x=which===0?bb.max.x:bb.min.x;
      const y=layer==='skin'?bb.max.y:bb.min.y;
      for(const z of [bb.min.z,bb.max.z])result.push(new THREE.Vector3(x,y,z).applyMatrix4(object.matrixWorld).project(camera));
      check(object.material[which].visible===false,`${edge}: optical cap face is actually removed in its active view`);
    }
    return result;
  };
  const a=end(near,0),b=end(far,1);
  for(let i=0;i<a.length;i++)check(Math.hypot(a[i].x-b[i].x,a[i].y-b[i].y)<1e-7,`${near}/${far}: actual production deck cross-section ${i} projects flush`);
}

for(let i=0;i<=100;i++){
  const from={...defaults,liftLevel:0,stone:'lift'},progress=i/100;
  tower.update(from,{kind:'lift',from,to:1,progress});scene.updateMatrixWorld(true);
  const info=tower.inspect(),v=new THREE.Vector3(15,3.6+3*progress,-4);
  check(Math.abs(info.liftY-v.y)<1e-8,'Lift diagnostics follow actual platform height');supported(v,`lift frame${i}`);clearBody(v,`lift frame${i}`);
  for(const object of qa.lift.children.filter(o=>o.isMesh&&o.userData.walkable))for(const fixed of qa.fixedSolids)check(!overlap(rect(object),rect(fixed)),`Lift frame${i}: moving deck clears both fixed landings`);
  const stoneBounds=new THREE.Box3().setFromObject(qa.stone),traveller=new THREE.Box3(v.clone().add(new THREE.Vector3(-.31,.015,-.31)),v.clone().add(new THREE.Vector3(.31,1,-.0+.31)));
  check(!stoneBounds.intersectsBox(traveller),'Stone and traveller have independent lift standing space');report.liftFrames++;
}

for(const [fromStone,toStone,level,operators]of [['base','lift',0,['lowerLiftDock','lift']],['lift','base',0,['lowerLiftDock','lift']],['lift','arm',1,['upperE','upperLiftDock','lift']],['arm','lift',1,['upperE','upperLiftDock','lift']]])for(let i=0;i<=100;i++){
  const from={...defaults,q:0,liftLevel:level,stone:fromStone};tower.update(from,{kind:'stone',from,to:toStone,progress:i/100});scene.updateMatrixWorld(true);
  const stoneBounds=new THREE.Box3().setFromObject(qa.stone);
  for(const id of operators){const v=point(nodePosition(id,from)),traveller=new THREE.Box3(v.clone().add(new THREE.Vector3(-.31,.015,-.31)),v.clone().add(new THREE.Vector3(.31,1,.31)));check(!stoneBounds.intersectsBox(traveller),`Stone ${fromStone}→${toStone} frame${i}: clears operator at${id}`);}
  report.stoneFrames++;
}
report.passed=true;
fs.mkdirSync(new URL('../qa/',import.meta.url),{recursive:true});
fs.writeFileSync(new URL('../qa/tower-geometry-report.json',import.meta.url),JSON.stringify(report,null,2));
console.log(JSON.stringify(report,null,2));
