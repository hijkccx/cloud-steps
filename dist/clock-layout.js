import {seams} from './clock-state.js';
export const axes=[[.82,.90,1],[.32,.82,1],[-.77,.94,1]];
export const H=4.6;
export const points={A:[-7,0,0],B:[0,0,0],C:[7,0,0],U:[0,H,0]};
const add=(p,d,r)=>p.map((n,i)=>n+d[i]*r);
const up=[0,1,0], down=[0,-1,0], wall=[0,0,1];
export const roads={};
const pin=(p,normal=up)=>({p,normal});
function split(id,start,d,near,offset,far,normal=up,prefix=[]){
  const a=add(start,d,near), b=add(a,axes[seams[id]],offset);
  points[id]=add(b,d,far);
  roads[({T:'A',N:'B',S:'B',M:'C',G:'U',X:'U'})[id]+id]=[
    ...prefix,pin(start,normal), pin(a,normal),{...pin(b,normal),jump:true},pin(points[id],normal)];
}
split('T',points.A,[0,0,-1],3.65,1.55,3.55);
split('N',points.B,[0,0,-1],4.4,-1.45,2.55);
split('S',points.B,[0,0,1],4.4,1.4,2.65);
split('M',[3.6,3.25,-7.3],wall,1.6,1.35,1.55,down,
  [pin(points.C),pin([7,0,-3]),pin([3.6,0,-3]),pin([3.6,0,-7.3]),pin([3.6,0,-7.3],wall),pin([3.6,3.25,-7.3],wall)]);
split('G',points.U,[-1,0,0],4.15,1.45,2.6);
split('X',points.U,[1,0,0],4.15,1.4,2.65);
roads.AB=[pin(points.A),pin(points.B)];
roads.BC=[pin(points.B),pin(points.C)];
export const spiral=Array.from({length:65},(_,i)=>{
  const a=i*Math.PI/32;
  return pin([i===64?0:1.39*Math.sin(a),H*i/64,1.39*Math.cos(a)]);
});
roads.BU=[pin(points.B),...spiral,pin(points.U)];
export function segments(edge,from){
  const line=roads[edge], list=[];
  for(let i=1;i<line.length;i++){
    const p=line[i-1],q=line[i], reverse=from===edge[1];
    const distance=Math.hypot(...p.p.map((x,j)=>q.p[j]-x));
    list.push({a:reverse?q:p,b:reverse?p:q,length:q.jump?0:distance||.52,jump:!!q.jump});
  }
  return from===edge[1]?list.reverse():list;
}

