import assert from 'node:assert/strict';
import * as T from '../dist/vendor/three.module.js';
import {clockCity} from '../dist/clock-scene.js';
import {initial,actions,key,step,pairs,seams,moves} from '../dist/clock-state.js';
import {axes,roads,points,segments} from '../dist/clock-layout.js';

const scene=new T.Scene(),city=clockCity(scene), ray=new T.Raycaster();
const v=a=>new T.Vector3(...a);
let samples=0,joins=0;
for(const [id,view] of Object.entries(seams)){
  const edge=pairs.find(e=>e.endsWith(id)),line=roads[edge],i=line.findIndex(p=>p.jump);
  const axis=v(axes[view]).normalize(),a=v(line[i-1].p),b=v(line[i].p);
  const side=a.clone().sub(v(line[i-2].p)).normalize().cross(v(line[i-1].normal));
  const side2=v(line[i+1].p).sub(b).normalize().cross(v(line[i].normal));
  for(const offset of [-.575,0,.575]){
    const diff=a.clone().addScaledVector(side,offset).sub(b.clone().addScaledVector(side2,offset));
    assert.ok(diff.projectOnPlane(axis).length()<1e-7,edge);
    for(const [k,other] of axes.entries())if(k!==view)assert.ok(a.clone().sub(b).projectOnPlane(v(other).normalize()).length()>.5);
  }
  joins++;
}
const states=[initial],seen=new Set([key(initial)]), tested=new Set();
const visible=o=>o.visible&&(!o.parent||visible(o.parent));
for(const s of states){
  for(const a of actions(s)){
    const t=step(s,a),k=key(t);if(!seen.has(k)){seen.add(k);states.push(t);}
  }
  for(const target of moves(s)){
    const edge=pairs.find(e=>e.includes(s.at)&&e.includes(target));
    const k=[edge,s.at,s.era,s.turn,s.back,s.press].join('/');
    if(tested.has(k))continue;tested.add(k);
    const normal=v([0,1,0]);
    city.update(s,0,{night:s.era,turn:s.turn,walk:true,edge,pose:{p:v(points[s.at]),normal,q:new T.Quaternion()},
      pet:v(points[s.kid]),treeSize:0,lie:s.back*s.era,weight:s.press*s.era,tilt:s.tilt,push:s.block,rise:s.era*s.water});
    const meshes=city.taps.filter(o=>visible(o)&&o.userData.place!=='beast');
    for(const part of segments(edge,s.at)){
      if(part.jump||v(part.a.p).equals(v(part.b.p)))continue;
      const count=Math.ceil(part.length*12);
      for(let i=0;i<=count;i++){
        const p=v(part.a.p).lerp(v(part.b.p),i/count),n=v(part.a.normal);
        ray.set(p.clone().addScaledVector(n,.05),n.negate());ray.far=.11;
        assert.ok(ray.intersectObjects(meshes,false).length,k+' missing surface '+p.toArray());samples++;
      }
    }
  }
}
console.log({joins,samples,crossings:tested.size});
