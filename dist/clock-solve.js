import {key,actions,step} from './clock-state.js';
// Dijkstra with buckets. Among equally short solutions prefer fewer walks.
export function solve(start){
  const buckets=[[]], seen=new Set();
  buckets[0].push({s:start,route:[]});
  for(let n=0;n<buckets.length;n++){
    if(!buckets[n])continue;
    for(const {s,route} of buckets[n]){
      if(seen.has(key(s)))continue;
      seen.add(key(s));
      if(s.at==='X')return route;
      for(const id of actions(s)){
        const t=step(s,id);
        if(!seen.has(key(t)))(buckets[n+(id.startsWith('go:')?1:1000)]??=[]).push({s:t,route:[...route,id]});
      }
    }
    buckets[n]=null;
  }
}
if(typeof self!=='undefined' && typeof document==='undefined'){
  self.onmessage=({data})=>self.postMessage({key:key(data),route:solve(data)});
}
