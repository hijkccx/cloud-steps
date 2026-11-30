import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from '../dist/vendor/three.module.js';
import {TIDE,activeEdges,nodePosition,gateStates} from '../dist/tide-state.js';
import {createSceneKit} from '../dist/scene-kit.js';
import {buildTide} from '../dist/tide-scene.js';
import {DECK_PROFILE} from '../dist/seam.js';
const scene=new THREE.Scene(),kit=createSceneKit(THREE,scene),tide=buildTide(kit),qa=tide.geometry;
const report={assertions:0,stableStates:0,pathSamples:0,riderSamples:0,liftFrames:0,bridgeFrames:0,prismFrames:0,projectionSections:0};
const check=(value,message)=>{report.assertions++;assert.ok(value,message);};
const vector=p=>new THREE.Vector3(p.x,p.y,p.z);
const visible=o=>{for(let p=o;p;p=p.parent)if(!p.visible)return false;return true;};
const allMeshes=[];qa.root.traverse(o=>{if(o.isMesh)allMeshes.push(o);});
const ray=new THREE.Raycaster(),down=new THREE.Vector3(0,-1,0);
let visibleMeshes=[],surfaceMeshes=[],cachedBounds=[];
function refresh(){
  scene.updateMatrixWorld(true);
  visibleMeshes=allMeshes.filter(visible);surfaceMeshes=qa.surfaces.filter(visible);
  cachedBounds=visibleMeshes.map(o=>({o,bounds:new THREE.Box3().setFromObject(o)}));
}
function supported(p,label){
  ray.set(p.clone().add(new THREE.Vector3(0,.025,0)),down);ray.far=.065;
  let hits=ray.intersectObjects(surfaceMeshes,false);
  if(!hits.length)for(const [x,z]of [[1e-5,0],[-1e-5,0],[0,1e-5],[0,-1e-5]]){
    ray.set(p.clone().add(new THREE.Vector3(x,.025,z)),down);hits.push(...ray.intersectObjects(surfaceMeshes,false));
  }
  check(hits.length>0,label+': physical surface under feet');
}
function clearBody(p,label,slope={x:0,z:0}){
  const bounds=new THREE.Box3(p.clone().add(new THREE.Vector3(-.25,.035,-.25)),p.clone().add(new THREE.Vector3(.25,1.02,.25)));
  const nearby=cachedBounds.filter(v=>v.bounds.intersectsBox(bounds)).map(v=>v.o);
  for(const [x,z]of [[0,0],[.24,0],[-.24,0],[0,.24],[0,-.24]]){
    ray.set(p.clone().add(new THREE.Vector3(x,1.02,z)),down);ray.far=.985;
    const floorAtSample=p.y+x*slope.x+z*slope.z;
    const hits=ray.intersectObjects(nearby,false).filter(hit=>!(hit.object.userData.floorStructure&&(hit.point.y<=floorAtSample+.025||hit.object.userData.rampStructure&&hit.point.y<=p.y+.25)));
    check(hits.length===0,label+': body ray '+x+','+z+' obstructed by '+(hits[0]?.object.name||hits[0]?.object.geometry.type)+' at '+hits[0]?.point.toArray());
  }
}
const defaults={tide:0,q:0,view:0,prism:'source',westLatched:false,eastLatched:false};
const optical=new Set(TIDE.illusions.map(s=>[s.a,s.b].sort().join('|')));
for(const tideLevel of [0,1,2])for(const q of [0,1])for(const westLatched of [false,true])for(const eastLatched of [false,true])for(const prism of ['west','east','crown']){
  const s={...defaults,tide:tideLevel,q,westLatched,eastLatched,prism};tide.update(s);refresh();report.stableStates++;
  for(const [a,b]of activeEdges(s)){
    if(optical.has([a,b].sort().join('|')))continue;
    const start=vector(nodePosition(a,s)),end=vector(nodePosition(b,s)),delta=end.clone().sub(start),len2=delta.x*delta.x+delta.z*delta.z;
    const slope=len2?{x:delta.y*delta.x/len2,z:delta.y*delta.z/len2}:{x:0,z:0};
    for(let i=0;i<=10;i++){
      const p=new THREE.Vector3().lerpVectors(start,end,i/10),label=a+'→'+b+' tide'+tideLevel+' q'+q+' t'+i+'/10';
      supported(p,label);clearBody(p,label,slope);report.pathSamples++;
    }
  }
  const actual=tide.inspect(),gates=gateStates(s);
  for(const gate of actual.gates)check(gate.open===!!gates[gate.id],'visible gate '+gate.id+' agrees with model');
  check(actual.foldVisible===eastLatched,'return fold visibility agrees with east latch');
}
function rect(o){
  o.geometry.computeBoundingBox();const bb=o.geometry.boundingBox,vertices=[];
  for(const [x,z]of [[bb.min.x,bb.min.z],[bb.max.x,bb.min.z],[bb.max.x,bb.max.z],[bb.min.x,bb.max.z]])vertices.push(new THREE.Vector3(x,0,z).applyMatrix4(o.matrixWorld));
  const b=new THREE.Box3().setFromObject(o);return{vertices,minY:b.min.y,maxY:b.max.y};
}
function overlap(a,b){
  if(Math.min(a.maxY,b.maxY)-Math.max(a.minY,b.minY)<1e-6)return false;
  for(const polygon of [a.vertices,b.vertices])for(let i=0;i<polygon.length;i++){
    const p=polygon[i],n=polygon[(i+1)%polygon.length],axis={x:n.z-p.z,z:p.x-n.x};
    const pa=a.vertices.map(v=>v.x*axis.x+v.z*axis.z),pb=b.vertices.map(v=>v.x*axis.x+v.z*axis.z);
    if(Math.min(Math.max(...pa),Math.max(...pb))-Math.max(Math.min(...pa),Math.min(...pb))<1e-6)return false;
  }return true;
}
for(const fromQ of [0,1])for(let i=0;i<=100;i++){
  const from={...defaults,q:fromQ,prism:'west',westLatched:true,eastLatched:true},to=1-fromQ,progress=i/100;
  tide.update(from,{kind:'bridge',from,to,progress});refresh();
  for(const moving of [qa.rotorDeck.skin,qa.rotorDeck.body])for(const fixed of qa.fixedSolids)if(visible(fixed)){
    check(!overlap(rect(moving),rect(fixed)),'bridge '+fromQ+'→'+to+' frame'+i+' clears fixed surface '+fixed.name);
  }
  const pose={...from,q:fromQ+(to-fromQ)*progress};
  for(const id of TIDE.rotor.nodes){const p=vector(nodePosition(id,pose));supported(p,id+' rotation'+i);clearBody(p,id+' rotation'+i);report.riderSamples++;}
  report.bridgeFrames++;
}
for(const [fromLevel,to]of [[0,1],[1,2],[2,1],[1,0]])for(let i=0;i<=100;i++){
  const from={...defaults,tide:fromLevel,prism:'west',westLatched:true,eastLatched:true},progress=i/100;
  tide.update(from,{kind:'tide',from,to,progress});refresh();const pose={...from,tide:fromLevel+(to-fromLevel)*progress},actual=tide.inspect();
  for(const [name,deck]of [['A',qa.liftDeckA],['B',qa.liftDeckB]]){
    const id='lift'+name,p=vector(nodePosition(id,pose)),info=actual[id];supported(p,id+' frame'+i);clearBody(p,id+' frame'+i);
    check(Math.abs(info.y-p.y)<1e-7,id+' actual height matches rider');
    check(Math.abs(info.surface.max[1]-p.y)<1e-7,id+' actual deck top matches feet');
    for(const moving of [deck.skin,deck.body])for(const fixed of qa.fixedSolids)if(visible(fixed))check(!overlap(rect(moving),rect(fixed)),id+' frame'+i+' clears fixed bank '+fixed.name);
    report.riderSamples++;
  }
  check(Math.abs(actual.liftA.y+actual.liftB.y-10)<1e-8,'counterweight heights sum to 10');report.liftFrames++;
}
for(const seam of TIDE.illusions){
  const s={...defaults,view:seam.view,eastLatched:true,westLatched:true,prism:'crown'};tide.update(s);refresh();
  const axis=TIDE.views[seam.view].axis,camera=new THREE.OrthographicCamera(-12,12,12,-12,.1,100);
  camera.position.set(axis.x*30,axis.y*30,axis.z*30);camera.lookAt(0,0,0);camera.updateMatrixWorld(true);
  const points=id=>{
    const faces=qa.joinFaces.filter(f=>f.id===id),output=[];
    for(const f of faces){
      check(f.object.material[f.face].visible===false,seam.id+' cap is hidden only in active view');
      f.object.geometry.computeBoundingBox();const b=f.object.geometry.boundingBox,x=f.face===0?b.max.x:b.min.x;
      for(const y of [b.min.y,b.max.y])for(const z of [b.min.z,b.max.z])output.push(new THREE.Vector3(x,y,z).applyMatrix4(f.object.matrixWorld).project(camera));
    }return output;
  };
  const a=points(seam.a),b=points(seam.b);check(a.length===8&&b.length===8,seam.id+' has complete skin/body cap vertices');
  for(const p of a)check(b.some(q=>Math.hypot(p.x-q.x,p.y-q.y)<1e-7),seam.id+' actual end cap projection is seamless');
  report.projectionSections++;
}
for(const socket of ['source','west','east','crown'])for(const direction of ['take','place']){
  if(socket==='source'&&direction==='place')continue;
  const op=TIDE.prismSockets[socket].node,node=TIDE.nodes[op];
  const from={...defaults,position:op,prism:direction==='take'?socket:'carried'},to=direction==='take'?'carried':socket;
  const handPoint={x:node.x+.33,y:node.y+.54,z:node.z+.08};
  for(let i=0;i<=50;i++){
    tide.update(from,{kind:'prism',from,to,progress:i/50,handPoint});refresh();
    const info=tide.inspect();check(info.prismVisible,'prism is visible while transferred');report.prismFrames++;
  }
  tide.update({...from,prism:to});check(tide.inspect().prismVisible===(to!=='carried'),'scene prism hides after traveller takes it');
}
report.passed=true;fs.mkdirSync(new URL('../qa/',import.meta.url),{recursive:true});fs.writeFileSync(new URL('../qa/tide-geometry-report.json',import.meta.url),JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));
