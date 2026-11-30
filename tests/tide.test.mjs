import test from 'node:test';
import assert from 'node:assert/strict';
import {TIDE,TideState,nodePosition,activeEdges,findPath,controlCandidates,actionOptions,gateStates} from '../dist/tide-state.js';
import {demoSolution} from './tide-solution.mjs';

const walk=(s,to)=>{
 const path=s.planMove(to);assert.ok(path,s.position+' → '+to+': '+s.lastError);
 for(const id of path.slice(1))assert.equal(s.arrive(id),true);
 return path;
};
const action=(s,kind,value)=>{assert.equal(s.beginAction(kind,value),true,kind+' '+value+': '+s.lastError);assert.equal(s.finishAction(),true);};
const create=()=>{const s=new TideState();s.start();return s;};
const runUntil=(until)=>{const s=create();for(const step of demoSolution){if(step[0]==='walk')walk(s,step[1]);else action(s,step[1],step[2]);if(until(s,step))break;}return s;};

test('all possible edges reference real nodes and the start is not already connected to the goal',()=>{
 for(const[a,b]of TIDE.edges){assert.ok(Object.hasOwn(TIDE.nodes,a));assert.ok(Object.hasOwn(TIDE.nodes,b));}
 assert.equal(findPath(TIDE.start,TIDE.goal),null);
 for(const id of ['__proto__','constructor','missing']){assert.equal(nodePosition(id),null);assert.equal(findPath(TIDE.start,id),null);}
 assert.deepEqual(controlCandidates('unknown'),[]);
});
test('three registered seams translate full cross sections along the actual view axes',()=>{
 for(const seam of TIDE.illusions){
  const a=nodePosition(seam.a),b=nodePosition(seam.b),axis=TIDE.views[seam.view].axis,k=(b.y-a.y)/axis.y;
  for(const coord of ['x','y','z'])assert.ok(Math.abs(b[coord]-a[coord]-axis[coord]*k)<1e-10,seam.id+' '+coord);
  for(let view=0;view<3;view++){
   const edges=activeEdges({view,eastLatched:true});
   assert.equal(edges.some(([u,v])=>u===seam.a&&v===seam.b),view===seam.view);
  }
 }
});
test('the return port visibly depends on the inside east clasp, not just perspective',()=>{
 assert.equal(activeEdges({view:2}).some(([a,b])=>a==='returnMidPort'&&b==='returnTopPort'),false);
 assert.equal(activeEdges({view:2,eastLatched:true}).some(([a,b])=>a==='returnMidPort'&&b==='returnTopPort'),true);
 assert.equal(findPath('eastSocket','returnTopApproach',{view:2}),null);
});
test('the complete known solution uses every tide position, all three views and the same prism',()=>{
 const s=create(),tides=new Set([s.tide]),views=new Set([s.view]);
 for(const step of demoSolution){
  if(step[0]==='walk')walk(s,step[1]);else{action(s,step[1],step[2]);tides.add(s.tide);views.add(s.view);}
 }
 assert.equal(s.position,'goal');assert.equal(s.won,true);assert.equal(s.prism,'crown');
 assert.equal(s.actions,17);assert.equal(s.rotations,2);assert.equal(s.viewsChanged,3);
 assert.deepEqual([...tides].sort(),[0,1,2]);assert.deepEqual([...views].sort(),[0,1,2]);assert.equal(s.westLatched&&s.eastLatched,true);
});
test('both counterweight platforms share a conserved sum of heights, including fractional animation poses',()=>{
 for(let i=0;i<=200;i++){
  const tide=i/100,a=nodePosition('liftA',{tide}),b=nodePosition('liftB',{tide});
  assert.ok(Math.abs(a.y+b.y-10)<1e-10);assert.ok(Math.abs(a.y-(2+3*tide))<1e-10);
 }
 for(const tide of [0,1,2]){
  const edges=activeEdges({tide});
  assert.ok(edges.some(([a,b])=>a==='liftA'&&b===['aLow','aMid','aHigh'][tide]));
  assert.ok(edges.some(([a,b])=>a==='liftB'&&b===['bHigh','bMid','bLow'][tide]));
 }
 assert.deepEqual(activeEdges({tide:.5}),[]);
});
test('the whole two-ended bridge rotates its riders and has two genuinely distinct dock pairs',()=>{
 for(let i=0;i<=100;i++){
  const q=i/100,left=nodePosition('bridgeWest',{q}),right=nodePosition('bridgeEast',{q});
  assert.ok(Math.abs((left.x+right.x)/2-4)<1e-10);assert.ok(Math.abs((left.z+right.z)/2+1.6)<1e-10);
  assert.ok(Math.abs(Math.hypot(left.x-4,left.z+1.6)-2.6)<1e-10);assert.equal(left.y,5);
 }
 assert.ok(findPath('aMid','bMid',{q:0}));assert.equal(findPath('aMid','northDock',{q:0}),null);
 assert.ok(findPath('southDock','northDock',{q:1}));assert.equal(findPath('aMid','bMid',{q:1}),null);
});
test('prism insertion and retrieval require actual operator proximity and retain one unique object',()=>{
 const s=create();assert.equal(s.beginAction('prism','west'),false);
 action(s,'prism','carried');assert.equal(s.beginAction('prism','west'),false);
 walk(s,'westSocket');action(s,'prism','west');assert.equal(s.snapshot().prism,'west');
 assert.equal(s.beginAction('prism','east'),false);assert.deepEqual(controlCandidates('prism',s),['westSocket']);
 action(s,'prism','carried');assert.equal(s.prism,'carried');assert.ok(controlCandidates('prism',s).includes('eastSocket'));
});
test('power removal prevents further movement but preserves stopped mechanism positions',()=>{
 const s=runUntil((s,step)=>step[0]==='action'&&step[1]==='prism'&&step[2]==='carried'&&s.westLatched);
 assert.equal(s.q,0);assert.equal(s.tide,1);assert.equal(s.prism,'carried');
 walk(s,'aMid');assert.equal(s.beginAction('tide',2),false);assert.equal(s.beginAction('bridge',1),false);
 walk(s,'eastSocket');action(s,'prism','east');
 assert.equal(s.beginAction('bridge',1),false);
});
test('west gate requires high-tide water pressure before its inside clasp is set',()=>{
 assert.equal(gateStates({prism:'west',tide:0}).westGate,false);
 assert.equal(gateStates({prism:'west',tide:1}).westGate,false);
 assert.equal(gateStates({prism:'west',tide:2}).westGate,true);
 assert.equal(gateStates({prism:'carried',tide:0,westLatched:true}).westGate,true);
 const s=runUntil((s,step)=>step[0]==='walk'&&step[1]==='northDock');
 assert.equal(s.tide,1);action(s,'view',1);walk(s,'westGateOuter');assert.equal(s.planMove('westGateInner'),null);
 walk(s,'northDock');action(s,'tide',2);walk(s,'westGateInner');action(s,'westLatch',true);
});
test('east gate opens only with the prism and B at its high dock until manually latched',()=>{
 assert.equal(gateStates({prism:'east',tide:1}).eastGate,false);
 assert.equal(gateStates({prism:'east',tide:0}).eastGate,true);
 assert.equal(gateStates({prism:'carried',tide:2,eastLatched:true}).eastGate,true);
});
test('unpowered gates and a carried prism cannot grant an early win',()=>{
 const s=create();assert.equal(s.planMove('goal'),null);assert.equal(s.beginAction('westLatch',true),false);
 assert.equal(s.beginAction('eastLatch',true),false);assert.equal(gateStates({prism:'crown'}).crownGate,false);
 assert.equal(gateStates({prism:'crown',westLatched:true,eastLatched:true}).crownGate,true);
});
test('movement and action reserve a single transaction and only commit at the end',()=>{
 const s=create();assert.equal(s.planMove('westSocket')?.length,2);assert.equal(s.beginAction('view',1),false);
 assert.equal(s.arrive('goal'),false);assert.equal(s.arrive('westSocket'),true);assert.equal(s.moving,false);
 walk(s,'start');action(s,'prism','carried');walk(s,'westSocket');action(s,'prism','west');walk(s,'liftA');
 assert.equal(s.beginAction('tide',1),true);assert.equal(s.tide,0);assert.equal(s.planMove('aMid'),null);assert.equal(s.beginAction('view',1),false);
 assert.equal(s.finishAction(),true);assert.equal(s.tide,1);
});
test('view changes are allowed only on fixed observatories, never on travelling lifts or the bridge',()=>{
 const s=runUntil((s,step)=>step[0]==='walk'&&step[1]==='bridgeHub');
 assert.equal(s.canAction('view',1),false);assert.equal(s.canAction('bridge',1),true);
 action(s,'bridge',1);walk(s,'northDock');assert.equal(s.canAction('view',1),true);
});
test('undo restores whole walking and mechanism transactions, including carried prism and latch',()=>{
 const s=create();action(s,'prism','carried');walk(s,'westSocket');action(s,'prism','west');
 assert.equal(s.undo(),true);assert.equal(s.prism,'carried');assert.equal(s.position,'westSocket');
 assert.equal(s.undo(),true);assert.equal(s.position,'start');assert.equal(s.prism,'carried');
 assert.equal(s.undo(),true);assert.equal(s.prism,'source');assert.equal(s.snapshot().canUndo,false);
 const latch=runUntil((s,step)=>step[1]==='westLatch');assert.equal(latch.westLatched,true);latch.undo();assert.equal(latch.westLatched,false);
});
test('reset cancels reservations and history but retains a started game',()=>{
 const s=create();action(s,'prism','carried');s.planMove('westSocket');s.reset();
 assert.equal(s.started,true);assert.equal(s.position,'start');assert.equal(s.prism,'source');assert.equal(s.moving,false);assert.equal(s.snapshot().historyDepth,0);
});
test('snapshots and UI option inspection cannot mutate live reservations or internal history',()=>{
 const s=create();action(s,'prism','carried');walk(s,'westSocket');action(s,'prism','west');walk(s,'liftA');s.beginAction('tide',1);
 const snap=s.snapshot();snap.mechanism.value=2;snap.gates.westGate=true;snap.position='goal';assert.equal(s.finishAction(),true);assert.equal(s.tide,1);assert.equal(s.position,'liftA');
 assert.ok(actionOptions('prism',{prism:'carried',position:'eastSocket'}).some(o=>o.value==='east'));
});
test('all reachable stable states can still reach a win and cannot bypass either clasp or prism transfer',()=>{
 const fields=['position','tide','q','view','prism','westLatched','eastLatched'];
 const key=s=>fields.map(f=>String(s[f])).join('|');
 const first=create().snapshot(),queue=[first],seen=new Map([[key(first),0]]),reverse=[[]],forward=[[]],wins=[];
 const candidates=Object.entries(TIDE.actions).flatMap(([kind,info])=>(kind==='prism'?['carried','west','east','crown']:info.options.map(o=>o.value)).map(value=>({kind,value})));
 function enqueue(next,from,cost=0){
  const k=key(next);let id=seen.get(k);if(id===undefined){id=queue.length;seen.set(k,id);queue.push(next);reverse.push([]);forward.push([]);}
  reverse[id].push(from);forward[from].push([id,cost]);
 }
 for(let i=0;i<queue.length;i++){
  const current=queue[i];
  if(current.position==='goal'){assert.equal(current.prism,'crown');assert.equal(current.westLatched&&current.eastLatched,true);wins.push(i);continue;}
  if(current.position==='westGateInner')assert.notEqual(current.prism,'source');
  for(const[a,b]of activeEdges(current))if(a===current.position||b===current.position)enqueue({...current,position:a===current.position?b:a},i);
  const game=create();Object.assign(game,current,{moving:false,mechanism:null,won:false});
  for(const{kind,value}of candidates)if(game.canAction(kind,value)){
   const next={...current};
   if(kind==='tide')next.tide=value;
   if(kind==='bridge')next.q=value;
   if(kind==='view')next.view=value;
   if(kind==='prism')next.prism=value;
   if(kind==='westLatch')next.westLatched=true;
   if(kind==='eastLatch')next.eastLatched=true;
   enqueue(next,i,1);
  }
 }
 const canWin=new Set(wins),work=[...wins];
 for(let i=0;i<work.length;i++)for(const prev of reverse[work[i]])if(!canWin.has(prev)){canWin.add(prev);work.push(prev);}
 assert.ok(wins.length>0);assert.equal(canWin.size,queue.length,'There must be no soft deadlock after any legal stable action');
 const distance=Array(queue.length).fill(Infinity),pending=[0];distance[0]=0;
 for(let i=0;i<pending.length;i++)for(const[next,cost]of forward[pending[i]])if(distance[next]>distance[pending[i]]+cost){distance[next]=distance[pending[i]]+cost;pending.push(next);}
 const minimumActions=Math.min(...wins.map(id=>distance[id]));
 assert.equal(minimumActions,17,'The complete puzzle cannot be reduced to bypassing one of its mechanism stages');
 console.log('Tide audit: '+queue.length+' reachable stable states, '+wins.length+' winning states, zero deadlocks; minimum '+minimumActions+' mechanism actions.');
});
