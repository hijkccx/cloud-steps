import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from '../dist/vendor/three.module.js';
import { DECK_PROFILE } from '../dist/seam.js';
import { LAYOUT } from '../dist/puzzle-layout.js';
import { PUZZLE, findPath, nodePosition } from '../dist/puzzle.js';
import { buildExpansion } from '../dist/expansion-scene.js';

// Exercise production BufferGeometry on the CPU. This test never starts a
// browser or requests network access; only the label canvas drawing is stubbed.
const previousDocument=globalThis.document;
globalThis.document={createElement:()=>({width:0,height:0,getContext:()=>({fillRect(){},strokeRect(){},fillText(){}})})};
const report={assertions:0,states:0,activeEdgeCases:0,pathSamples:0,deckJoints:0,liftFrames:0,statueFrames:0,staticStatueRouteSamples:0,guideMeshes:0};
const check=(condition,message)=>{report.assertions++;assert.ok(condition,message);};
const near=(a,b,tolerance=.00001)=>Math.abs(a-b)<=tolerance;
const point=n=>new THREE.Vector3(n.x,n.y,n.z);
const bounds=o=>{o.updateWorldMatrix(true,true);return new THREE.Box3().setFromObject(o);};
const sameBounds=(a,b)=>['min','max'].every(end=>['x','y','z'].every(axis=>near(a[end][axis],b[end][axis])));
const overlaps=(a,b)=>['x','y','z'].every(axis=>Math.min(a.max[axis],b.max[axis])-Math.max(a.min[axis],b.min[axis])>.00001);
const visible=o=>{for(let parent=o;parent;parent=parent.parent)if(!parent.visible)return false;return true;};
const physical=o=>o.isMesh&&visible(o)&&!(o.material.transparent&&o.material.opacity===0);
const physicalBounds=o=>{const b=new THREE.Box3();o.traverse(child=>{if(physical(child))b.union(bounds(child));});return b;};
const actorBounds=position=>new THREE.Box3(
  point(position).add(new THREE.Vector3(-.32,.015,-.32)),
  point(position).add(new THREE.Vector3(.32,1.01,.32)),
);

try {
  const scene=new THREE.Scene(),pickables=[],surfaces=[],slabs=[],allMeshes=[];
  const palette={ivory:0xe8dcc6,pale:0xf4ebdb,mint:0x88ad9e,teal:0x60948b,coral:0xd3a08f,brass:0xb6a77f,stone:0xc7c6b3,dark:0x597a72,blue:0xa6b5b3};
  // Reuse the game's actual mesh builders without evaluating its DOM setup or
  // WebGL renderer. Changes to deck construction are consequently tested too.
  const source=fs.readFileSync(new URL('../dist/main.js',import.meta.url),'utf8');
  const from=source.indexOf('function material('),to=source.indexOf('function addNodePicker(');
  const dotFrom=source.indexOf('function dot('),dotTo=source.indexOf('function buildGarden(');
  check(from>=0&&to>from&&dotFrom>=0&&dotTo>dotFrom,'Production mesh-builder sections are present');
  const helpers=source.slice(from,to)+source.slice(dotFrom,dotTo);
  const api=Function('THREE','scene','DECK_PROFILE','palette',`const materials={};${helpers};return{material,mesh,box,cylinder,torus,sphere,roadSlab,addArch,dot};`)(THREE,scene,DECK_PROFILE,palette);
  const roadSlab=(...args)=>{const deck=api.roadSlab(...args);surfaces.push(deck.skin);slabs.push(deck);return deck;};
  const createMesh=(...args)=>{
    const object=api.mesh(...args);
    // Production shortcut ramps are indexed eight-vertex top/bottom prisms.
    if(object.geometry.type==='BufferGeometry'&&object.geometry.attributes.position.count===8)surfaces.push(object);
    return object;
  };
  const expansion=buildExpansion({THREE,scene,pickables,palette,...api,roadSlab,mesh:createMesh});
  scene.traverse(o=>{if(o.isMesh)allMeshes.push(o);});
  const base={orientation:1,stoneSlot:0,liftLevel:0,slide1:0,slide2:0,shortcut:true,runes:{sun:true,moon:true}};
  const ray=new THREE.Raycaster(),down=new THREE.Vector3(0,-1,0);
  const findSlab=expected=>slabs.find(deck=>sameBounds(bounds(deck.skin),expected));
  const deckBounds=deck=>bounds(deck.skin).union(bounds(deck.body));
  const verifyJoint=(moving,fixed,side,label)=>{
    const a=deckBounds(moving),b=deckBounds(fixed),otherSide=side==='min'?'max':'min';
    check(near(a[side].x,b[otherSide].x),`${label}: flush end faces`);
    check(near(a.max.y,b.max.y),`${label}: equal walking height`);
    check(near(a.min.y,b.min.y),`${label}: equal deck thickness`);
    check(a.min.z>=b.min.z-.00001&&a.max.z<=b.max.z+.00001,`${label}: complete bridge width supported by bank`);
    report.deckJoints++;
  };

  for(const liftLevel of [0,1])for(let slide1=0;slide1<LAYOUT.slide1Lanes.length;slide1++)for(let slide2=0;slide2<LAYOUT.slide2Lanes.length;slide2++){
    const state={...base,liftLevel,slide1,slide2};expansion.update(state);scene.updateMatrixWorld(true);report.states++;
    const actual=expansion.inspect(),fixed=actual.platformBounds;
    const first=findSlab(actual.slide1.bounds),second=findSlab(actual.slide2.bounds);
    check(!!first&&!!second,'Slider diagnostics identify actual production deck meshes');
    for(const [name,deck]of [['first',first],['second',second]]){
      const b=deckBounds(deck);
      check(near(b.max.y-b.min.y,DECK_PROFILE.total),`${name}: shared deck cross-section`);
      check(near(b.max.z-b.min.z,1),`${name}: one-unit walkable width`);
    }
    verifyJoint(first,findSlab(fixed.westDock),'min','First bridge / west dock');
    if(slide1===LAYOUT.slide1Lanes.length-1)verifyJoint(first,findSlab(fixed.islandDock),'max','First bridge / island');
    verifyJoint(second,findSlab(fixed.islandDock),'min','Second bridge / island');
    if(slide2===LAYOUT.slide2Lanes.length-1)verifyJoint(second,findSlab(fixed.eastDock),'max','Second bridge / east dock');

    for(const [a,b]of PUZZLE.edges){
      // The entry's pre-existing optical bridge is covered by seam tests. This
      // scene builder owns the garden/gallery and the complete return shortcut.
      if(LAYOUT.nodes[a].region==='entry'||LAYOUT.nodes[b].region==='entry'||findPath(a,b,state)?.length!==2)continue;
      const start=point(nodePosition(a,state)),end=point(nodePosition(b,state));report.activeEdgeCases++;
      const walkable=surfaces.filter(visible);
      for(let i=0;i<=40;i++){
        const t=i/40,p=new THREE.Vector3().lerpVectors(start,end,t),label=`${a} → ${b}, state ${report.states}, t=${t}`;
        ray.set(p.clone().add(new THREE.Vector3(0,.03,0)),down);ray.far=.06;
        const hits=ray.intersectObjects(walkable,false);
        // Float32 vertex rounding at an exact graph endpoint can be < 1e-6.
        // This 0.00001-unit cross distinguishes rounding from a genuine gap.
        if(!hits.length)for(const [x,z]of [[.00001,0],[-.00001,0],[0,.00001],[0,-.00001]]){
          ray.set(p.clone().add(new THREE.Vector3(x,.03,z)),down);hits.push(...ray.intersectObjects(walkable,false));
        }
        check(hits.length>0,`${label}: feet meet a real walkable mesh`);
        ray.set(p.clone().add(new THREE.Vector3(0,1.01,0)),down);ray.far=.98;
        check(ray.intersectObjects(walkable,false).length===0,`${label}: no floor intersects the character above its feet`);
        report.pathSamples++;
      }
    }
  }

  expansion.update({...base,stoneSlot:1});scene.updateMatrixWorld(true);
  const root=scene.getObjectByName('echo-courtyard-expansion'),liftNode=LAYOUT.nodes.lift;
  const lift=slabs.find(deck=>near(deck.skin.parent.position.x,liftNode.x)&&near(deck.skin.parent.position.z,liftNode.z))?.skin.parent;
  const liftHandle=pickables.find(p=>p.userData.action==='lift')?.parent;
  const stone=root.children.find(o=>o.isGroup&&o.position.distanceTo(point(LAYOUT.stoneSlots[1]))<.00001);
  const upper=findSlab(expansion.inspect().platformBounds.upperDock),upperBounds=deckBounds(upper);
  check(!!lift&&!!liftHandle&&!!stone,'Actual lift, lift handle and statue groups are located');
  // Select the entire guide frame by its neighbourhood behind the lift, rather
  // than assuming the old guide coordinates or a particular rail mesh shape.
  const guides=allMeshes.filter(o=>physical(o)&&o.parent===root&&Math.abs(o.position.x-liftNode.x)<1&&o.position.z<liftNode.z-.4&&o.position.z>liftNode.z-1);
  check(guides.length>=2,'The lift has a real guide frame');report.guideMeshes=guides.length;
  for(const guide of guides)check(!overlaps(bounds(guide),upperBounds),'Guide frame remains outside the upper-floor volume');
  for(let i=0;i<=100;i++){
    expansion.update(base,{kind:'lift',from:base,to:1,progress:i/100});scene.updateMatrixWorld(true);
    check(!overlaps(physicalBounds(lift),upperBounds),`Lift travel ${i}%: platform clears upper floor`);
    check(!overlaps(physicalBounds(liftHandle),upperBounds),`Lift travel ${i}%: handle clears upper floor`);
    report.liftFrames++;
  }
  const controlActor=actorBounds(LAYOUT.nodes.statueControl);
  for(let i=0;i<=100;i++){
    expansion.update(base,{kind:'statue',from:base,to:LAYOUT.stoneSlots.length-1,progress:i/100});scene.updateMatrixWorld(true);
    check(!overlaps(physicalBounds(stone),controlActor),`Statue travel ${i}%: no collision with the operator`);report.statueFrames++;
  }
  const routeStart=point(LAYOUT.nodes.plaza),routeEnd=point(LAYOUT.nodes.liftDock);
  for(let slot=0;slot<LAYOUT.stoneSlots.length;slot++){
    expansion.update({...base,stoneSlot:slot});scene.updateMatrixWorld(true);const stoneBounds=physicalBounds(stone);
    for(let i=0;i<=100;i++){
      const p=new THREE.Vector3().lerpVectors(routeStart,routeEnd,i/100);
      check(!overlaps(stoneBounds,actorBounds(p)),`Statue slot ${slot}: courtyard/lift route is clear at ${i}%`);report.staticStatueRouteSamples++;
    }
  }
  report.passed=true;
  const qa=new URL('../qa/',import.meta.url);fs.mkdirSync(qa,{recursive:true});
  fs.writeFileSync(new URL('geometry-report.json',qa),JSON.stringify(report,null,2));
  console.log(JSON.stringify(report,null,2));
} finally {
  if(previousDocument===undefined)delete globalThis.document;else globalThis.document=previousDocument;
}
