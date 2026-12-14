import test from 'node:test';
import assert from 'node:assert/strict';
import {initial,key,actions,step,goal} from '../dist/clock-state.js';
import {solve} from '../dist/clock-solve.js';

test('every reachable position has an exit without undo, minimum 30 operations',()=>{
  const list=[], lookup=new Map(), pred=[], wins=[];
  function add(s){
    const k=key(s);
    if(!lookup.has(k)){lookup.set(k,list.length);list.push(s);pred.push([]);}
    return lookup.get(k);
  }
  add(initial);
  for(const [i,s] of list.entries()){
    if(s.at==='X'){assert.ok(goal(s));wins.push(i);}
    if(s.follow)assert.ok(s.stop&&!s.era&&s.kid===s.at);
    if(s.back)assert.ok(s.kid==='B'&&s.block);
    if(s.press)assert.equal(s.kid,'C');
    for(const a of actions(s)){
      const t=step(s,a);assert.ok(t,a);
      pred[add(t)].push([i,Number(!a.startsWith('go:'))]);
    }
  }
  const dist=Array(list.length).fill(Infinity);
  for(const i of wins)dist[i]=0;
  for(const i of wins)for(const [j,cost] of pred[i])if(dist[j]>dist[i]+cost){
    dist[j]=dist[i]+cost;wins.push(j);
  }
  console.log({states:list.length, dead:dist.filter(d=>!isFinite(d)).length, min:dist[0]});
  assert.ok(dist.every(Number.isFinite));
  assert.equal(dist[0],30);
});
test('hint route requires real travel, time, inverted gallery and a new way home',()=>{
  const route=solve(initial);
  assert.equal(route.filter(a=>!a.startsWith('go:')).length,30);
  let s=initial;
  for(const a of route){
    if(a==='press')assert.ok(!s.back&&s.kid==='C');
    s=step(s,a);assert.ok(s);
  }
  assert.equal(s.at,'X');
  assert.ok(goal(s));
  assert.equal(step(initial,'go:X'),null);
  assert.equal(step(initial,'future'),null);
  assert.equal(step(step(initial,'fruit'),'follow'),null);
});


test('early water and a late tree pruning can be recovered without restarting',()=>{
  let s=initial;
  const play=(...ids)=>{
    for(const id of ids){
      const t=step(s,id);assert.ok(t,id+' from '+s.at);
      s=t;
    }
  };
  play('fruit','plant','future','go:T','flow','go:A','past','brake','follow','go:B','wait');
  play('turn','turn','turn','v2','go:S','water','go:B','turn','turn','go:N','tilt','go:B');
  assert.equal(s.gaze,0);
  play('future','push','lie','go:C','v1','go:M','east','go:C','go:B');
  assert.equal(s.gaze,1);
  play('go:U','v2','go:G');
  assert.equal(step(s,'wind'),null);
  const recovery=solve(s);
  assert.ok(recovery.includes('bell')&&recovery.includes('prune'));
  play(...recovery);
  assert.equal(s.at,'X');
});
test('a different angle never lets the traveller jump off an isolated tower',()=>{
  let s=initial;
  for(const a of ['plant','fruit','future','go:T','v2'])s=step(s,a);
  assert.equal(step(s,'go:A'),null);
  assert.equal(step(s,'past'),null);
  assert.equal(step(step(s,'v1'),'go:A').at,'A');
});

