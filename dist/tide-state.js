import {TIDE,actionOptions} from './tide-layout.js';
export {TIDE,actionOptions} from './tide-layout.js';

const defaults=Object.freeze({tide:0,q:0,view:0,prism:'source',westLatched:false,eastLatched:false});
const hasNode=id=>Object.hasOwn(TIDE.nodes,id);
const index=(n,count)=>Number.isInteger(n)&&n>=0&&n<count;
const values=s=>({...defaults,...s});
const valid=s=>index(s.tide,3)&&index(s.q,2)&&index(s.view,3)&&['source','carried','west','east','crown'].includes(s.prism);
export const tidePowered=s=>s.prism==='west'||s.prism==='east';
export const bridgePowered=s=>s.prism==='west';
export function gateStates(snapshot={}){
 const s=values(snapshot);
 return {westGate:s.westLatched||(s.prism==='west'&&s.tide===2),eastGate:s.eastLatched||(s.prism==='east'&&s.tide===0),crownGate:s.prism==='crown'&&s.westLatched&&s.eastLatched,westLatched:!!s.westLatched,eastLatched:!!s.eastLatched};
}
export function nodePosition(id,snapshot={}){
 if(!hasNode(id))return null;
 const s=values(snapshot),n=TIDE.nodes[id];
 if(![s.tide,s.q].every(Number.isFinite))return null;
 if(n.kind==='lift')return{x:n.x,y:n.lift==='A'?2+3*s.tide:8-3*s.tide,z:n.z};
 if(n.kind==='bridge'){const a=s.q*Math.PI/2;return{x:4+Math.cos(a)*n.distance,y:5,z:-1.6-Math.sin(a)*n.distance};}
 return{x:n.x,y:n.y,z:n.z};
}
export function activeEdges(snapshot={}){
 const s=values(snapshot);if(!valid(s))return[];
 const edges=TIDE.fixedEdges.map(e=>[...e]),gates=gateStates(s);
 const docks=TIDE.rotor.dockIdsByQ[s.q];
 edges.push(['bridgeWest',docks[0]],['bridgeEast',docks[1]]);
 edges.push(['liftA',['aLow','aMid','aHigh'][s.tide]],['liftB',['bHigh','bMid','bLow'][s.tide]]);
 for(const e of TIDE.conditionalEdges)if(gates[e.when])edges.push([e.a,e.b]);
 for(const seam of TIDE.illusions)if(s.view===seam.view&&(!seam.requires||s[seam.requires]))edges.push([seam.a,seam.b]);
 return edges;
}
export function findPath(from,to,snapshot={}){
 if(!hasNode(from)||!hasNode(to)||!valid(values(snapshot)))return null;if(from===to)return[from];
 const neighbors=new Map(Object.keys(TIDE.nodes).map(id=>[id,[]]));
 for(const[a,b]of activeEdges(snapshot)){neighbors.get(a).push(b);neighbors.get(b).push(a);}
 const queue=[from],previous=new Map([[from,null]]);
 for(let i=0;i<queue.length;i++)for(const next of neighbors.get(queue[i])){
  if(previous.has(next))continue;previous.set(next,queue[i]);
  if(next===to){const route=[];for(let id=to;id!==null;id=previous.get(id))route.push(id);return route.reverse();}
  queue.push(next);
 }
 return null;
}
export function controlCandidates(kind,snapshot={}){
 const s=values(snapshot);
 if(kind==='prism')return s.prism==='carried'?['westSocket','eastSocket','crownSocket']:[TIDE.prismSockets[s.prism].node];
 return [...(TIDE.controlNodes[kind]||[])];
}

export class TideState{
 #pending=[];#history=[];#transaction=null;
 constructor(){this.started=false;this.reset();}
 start(){this.started=true;this.lastError='';return true;}
 reset(){Object.assign(this,{...defaults,position:TIDE.start,moving:false,mechanism:null,won:false,steps:0,actions:0,rotations:0,viewsChanged:0,lastError:''});this.#pending=[];this.#history=[];this.#transaction=null;return this.snapshot();}
 #idleError(){
  if(!this.started)return'请先走进潮汐回廊。';
  if(this.won)return'已经走进归门，可以撤销或重新开始。';
  if(this.moving)return'请等旅人站稳后再操作。';
  if(this.mechanism)return'机关正在移动，请稍候。';
  return'';
 }
 actionError(kind,value){
  const busy=this.#idleError();if(busy)return busy;
  if(!Object.hasOwn(TIDE.controlNodes,kind))return'没有这个机关。';
  if(!TIDE.controlNodes[kind].includes(this.position))return kind==='view'?'请先走到固定观景盘，再切换观察方向。':'请先走到对应的把手或插座旁。';
  if(kind==='view'){
   if(!index(value,3))return'请选择有效的观察方向。';
   if(value===this.view)return'已经朝向这个方向。';
  }
  if(kind==='tide'){
   if(!index(value,3))return'请选择低潮、平潮或高潮。';
   if(value===this.tide)return'两座潮台已经停在这一档。';
   if(!tidePowered(this))return'对重潮台没有动力。请把棱镜插入西槽或东槽。';
  }
  if(kind==='bridge'){
   if(!index(value,2))return'请选择东西向或南北向。';
   if(value===this.q)return'摆桥已经停在这个方向。';
   if(!bridgePowered(this))return'十字摆桥没有动力。只有西槽中的棱镜能带动它；取走前先留下归路。';
  }
  if(kind==='prism'){
   if(!['carried','west','east','crown'].includes(value))return'请选择棱镜的有效位置。';
   if(value===this.prism)return'棱镜已经在这个位置。';
   if(value==='carried'){
    if(this.prism==='carried')return'旅人已经带着棱镜。';
    if(this.position!==TIDE.prismSockets[this.prism].node)return'请先走到棱镜当前所在的泊位或插座。';
   }else{
    if(this.prism!=='carried')return'请先取回棱镜，带到这个插座。';
    if(this.position!==TIDE.prismSockets[value].node)return'请先走到'+{west:'西槽',east:'东槽',crown:'冠槽'}[value]+'旁，再插入棱镜。';
   }
  }
  if(kind==='westLatch'){
   if(value!==true)return'卡扣需要从西闸内扣住。';
   if(this.westLatched)return'西闸已经扣住，返回斜梯保持开启。';
  }
  if(kind==='eastLatch'){
   if(value!==true)return'卡扣需要从东闸内扣住。';
   if(this.eastLatched)return'东闸已经扣住，三纹回程短板保持展开。';
  }
  return'';
 }
 canAction(kind,value){return!this.actionError(kind,value);}
 #capture(){return{started:this.started,position:this.position,tide:this.tide,q:this.q,view:this.view,prism:this.prism,westLatched:this.westLatched,eastLatched:this.eastLatched,won:this.won,steps:this.steps,actions:this.actions,rotations:this.rotations,viewsChanged:this.viewsChanged};}
 #save(){if(this.#transaction){this.#history.push(this.#transaction);if(this.#history.length>256)this.#history.shift();}this.#transaction=null;}
 planMove(to){
  this.lastError=this.#idleError();if(this.lastError)return null;
  const path=findPath(this.position,to,this);
  if(!path){this.lastError=to===TIDE.goal?'归门尚未接通。需要固定两道闸门，把棱镜送进冠槽，并从东南方向连接日纹桥头。':'道路还未接通。观察潮台高度、摆桥方向、闸门供能和当前视角。';return null;}
  this.#pending=path.slice(1);this.moving=this.#pending.length>0;this.#transaction=this.moving?this.#capture():null;return path;
 }
 arrive(id){
  if(!this.started||this.won||!this.moving||this.mechanism||this.#pending[0]!==id)return false;
  this.position=id;this.steps++;this.#pending.shift();this.moving=this.#pending.length>0;
  if(id===TIDE.goal){this.won=true;this.moving=false;this.#pending=[];}
  if(!this.moving)this.#save();return true;
 }
 cancelMove(){if(this.#transaction&&this.position!==this.#transaction.position)this.#save();else this.#transaction=null;this.#pending=[];this.moving=false;}
 beginAction(kind,value){this.lastError=this.actionError(kind,value);if(this.lastError)return false;this.#transaction=this.#capture();this.mechanism={kind,value};return true;}
 finishAction(){
  if(!this.mechanism||this.moving)return false;
  const{kind,value}=this.mechanism;
  if(kind==='view'){this.view=value;this.viewsChanged++;}
  if(kind==='tide')this.tide=value;
  if(kind==='bridge'){this.q=value;this.rotations++;}
  if(kind==='prism')this.prism=value;
  if(kind==='westLatch')this.westLatched=true;
  if(kind==='eastLatch')this.eastLatched=true;
  this.actions++;this.mechanism=null;this.lastError='';this.#save();return true;
 }
 undo(){
  if(this.moving||this.mechanism){this.lastError='请等旅人或机关停稳，再撤销。';return false;}
  const previous=this.#history.pop();if(!previous){this.lastError='还没有可以撤销的一步。';return false;}
  Object.assign(this,previous,{moving:false,mechanism:null,lastError:''});this.#pending=[];this.#transaction=null;return true;
 }
 snapshot(){return{...this.#capture(),moving:this.moving,mechanism:this.mechanism?{...this.mechanism}:null,lastError:this.lastError,powered:tidePowered(this),tidePowered:tidePowered(this),bridgePowered:bridgePowered(this),gateOpen:gateStates(this).westGate&&gateStates(this).eastGate,gates:gateStates(this),canUndo:this.#history.length>0&&!this.moving&&!this.mechanism,historyDepth:this.#history.length};}
}
