import * as T from './vendor/three.module.js';
import {AudioEngine} from './audio.js';
import {names,views,lower,upper,seams,initial,key,powered,goal,pairs,built,path,options,step,labels} from './clock-state.js';
import {axes,points,segments} from './clock-layout.js';
import {clockCity} from './clock-scene.js';

const $=id=>document.getElementById(id), host=$('scene');
const reduce=matchMedia('(prefers-reduced-motion: reduce)').matches;
const saveKey='cloudsteps-clock-v1';
const audio=new AudioEngine(),scene=new T.Scene(),camera=new T.OrthographicCamera(-12,12,10,-10,.1,150);
const renderer=new T.WebGLRenderer({antialias:true,alpha:true,powerPreference:'high-performance'});
renderer.setPixelRatio(Math.min(devicePixelRatio,1.65));
host.insertBefore(renderer.domElement,$('pins'));
const city=clockCity(scene), ray=new T.Raycaster();
const vec=p=>new T.Vector3(...p), mix=T.MathUtils.lerp;
let s=initial, history=[], log=[], pending=null, preview=false, zoom=1, hintIndex=0, noteTimer;
let frame=0, started=false, elapsed=0, last=performance.now(),w,h;
let audioOn=audio.settings.musicEnabled||audio.settings.sfxEnabled;
try{
  const saved=JSON.parse(localStorage.getItem(saveKey));
  if(saved?.log?.length && Array.isArray(saved.log)){
    for(const action of saved.log){
      const t=step(s,action);
      if(!t)throw Error('Bad save');
      history.push(s);log.push(action);s=t;
    }
    elapsed=Number(saved.time)||0;
  }
}catch{s=initial;history=[];log=[];}
function save(){
  try{localStorage.setItem(saveKey,JSON.stringify({log,time:Math.floor(elapsed)}));}
  catch{note('浏览器没有允许存档，本次仍可继续游玩。');}
}
function note(text,ms=4000){
  clearTimeout(noteTimer);
  $('note').textContent=text;$('note').hidden=!text;
  if(text&&ms)noteTimer=setTimeout(()=>$('note').hidden=true,ms);
}
const shown=()=>preview?{...s,era:1-s.era}:s;
const won=()=>s.at==='X';
const count=()=>log.filter(a=>!a.startsWith('go:')).length;
const stay=state=>({
  p:vec(points[state.at]),normal:vec(state.at==='M'?[0,-1,0]:[0,1,0]),
  q:new T.Quaternion().setFromEuler(new T.Euler(0,.28,state.at==='M'?Math.PI:0))
});
const petAt=state=>vec(points[state.kid]).add(vec([state.kid==='C'?-.67:.73,.012,.49]));
function treeSize(st){return st.tree===1?(st.era?1:.32):st.tree===2?.17:0;}
function resize(){
  w=host.clientWidth;h=host.clientHeight;
  renderer.setSize(w,h,false);
  layoutDirty=true;
}
let layoutDirty=true;
new ResizeObserver(resize).observe(host);resize();

function trip(edge,from){
  const parts=segments(edge,from),len=parts.reduce((n,v)=>n+v.length,0);
  function at(f){
    let d=Math.min(.9999999,Math.max(0,f))*len;
    for(const part of parts){
      if(part.jump)continue;
      if(d>part.length){d-=part.length;continue;}
      const {a,b}=part, t=d/part.length;
      const p=vec(a.p).lerp(vec(b.p),t),normal=vec(a.normal).lerp(vec(b.normal),t).normalize();
      const face=vec(b.p).sub(vec(a.p)).normalize();
      if(!face.lengthSq()){
        const sign=from===edge[0]?1:-1;
        face.set(0,normal.z*sign,-normal.y*sign);
      }
      const side=normal.clone().cross(face).normalize();
      const q=new T.Quaternion().setFromRotationMatrix(new T.Matrix4().makeBasis(side,normal,side.clone().cross(normal)));
      return {p,normal,q};
    }
  }
  return {at,len};
}
function act(id,queue=[]){
  if(pending||preview||won())return;
  const to=step(s,id);
  if(!to){note(options(s)[id]?.reason||'当前无法操作。');audio.play('deny');return;}
  note('');hintIndex=0;
  const walk=id.startsWith('go:');
  const edge=walk?pairs.find(p=>p.includes(s.at)&&p.includes(to.at)):null;
  const travel=walk?trip(edge,s.at):null;
  const ms=reduce?30:walk?travel.len*245:s.era!==to.era?1350:s.view!==to.view?640:id==='turn'?810:530;
  const sound=walk?'step':s.view!==to.view?'tap':s.era!==to.era?'bell-echo':
    ['turn','tilt','push','brake','wind','restart'].includes(id)?'rotate':['bell','water'].includes(id)?'bell-low':'connect';
  audio.play(sound);
  pending={id,to,travel,edge,start:performance.now(),ms,queue};
  $('pins').hidden=true;
}
const replies={
  fruit:'小砾轻轻吐出一枚齿轮。晨钟开始走动了。',
  plant:'幼苗已经扎根。预览未来，看看它会长到哪里。',
  flow:'水顺着石渠流向中钟楼。中钟亮了。',
  tilt:'石像转身，东塔在未来重新竖直。',
  hold:'岩守抵住轮齿，整座钟楼安静下来。',
  lie:'岩守低下头。顺着它的背走去暮钟庭。',
  east:'第三座钟亮了。过去的东桥也能接上暮钟庭了。',
  press:'重闸落下，东边的石桥在未来也能用了。',
  water:'水车带动了回旋梯。去未来的中钟楼看看。',
  wind:'西轮开始走动。楼上朝南的镜面现在可以借光了。',
  mirror:'时瞳移开视线，神殿的锁松动了。'
};
function finish(){
  const {id,to,queue}=pending;
  if(s.follow&&to.era)note('小砾会留在'+names[s.at]+'，等你回来。');
  if(s.turn!==to.turn&&id==='go:U')note('水车借力转了半圈，西侧的桥升起来了。');
  history.push(s);log.push(id);s=to;pending=null;
  save();ui();
  if(replies[id])note(replies[id]);
  if(won()){
    audio.play('win');
    $('score').textContent=count()+' 次机关操作　·　'+(log.length-count())+' 段路程　·　'+Math.floor(elapsed/60)+' 分 '+Math.floor(elapsed%60)+' 秒';
    $('win').showModal();
  }else if(queue.length)act('go:'+queue.shift(),queue);
}
function animate(now){
  const dt=Math.min(1,(now-last)/1000);last=now;
  if(started&&!won()&&!document.querySelector('dialog[open]')&&!document.hidden)elapsed+=dt;
  const a=shown(), b=pending?.to||a;
  const phase=pending?Math.max(0,Math.min(1,(now-pending.start)/pending.ms)):1;
  const f=phase*phase*(3-2*phase);
  const v=f<.5?a:b;
  const walk=!!pending?.travel, edge=pending?.edge;
  const pose=walk?pending.travel.at(phase):stay(a);
  if(walk)audio.play('step');
  const pet=petAt(a).lerp(petAt(b),Math.max(0,(phase-.08)/.92));
  if(walk&&a.follow){
    const startX=points[a.kid][0],endX=points[b.kid][0],sign=Math.sign(endX-startX);
    pet.x=mix(startX,endX,phase)+mix(petAt(a).x-startX,petAt(b).x-endX,phase);
    pet.z=.32+.17*Math.abs(phase*2-1);
    pet.x-=sign*Math.sin(phase*Math.PI)*.5;
  }
  const night=mix(a.era,b.era,f);
  const spin=a.turn+((b.turn-a.turn+4)%4)*(edge==='BU'?Math.min(1,f*1.5):f);
  const change=k=>mix(a[k],b[k],f);
  const fx={night,turn:spin,walk,edge,pose,pet,treeSize:mix(treeSize(a),treeSize(b),f),
    lie:mix(a.era*a.back,b.era*b.back,f),weight:mix(a.era*a.press,b.era*b.press,f),
    tilt:change('tilt'),push:change('block'),rise:mix(a.era*a.water,b.era*b.water,f)};
  city.update(v,reduce?0:now/1000,fx);
  if(pending||layoutDirty)document.documentElement.style.setProperty('--night',night);
  const axis=vec(axes[a.view]).lerp(vec(axes[b.view]),f).normalize();
  const center=vec([0,1.23,-.5]);
  if(zoom>1)center.lerp(pose.p,Math.min(1,(zoom-1)*1.5));
  camera.position.copy(center).addScaledVector(axis,45);
  camera.lookAt(center);
  const span=Math.max(23.4*h/w,20.6)/zoom;
  camera.top=span/2;camera.bottom=-span/2;
  camera.right=span*w/(2*h);camera.left=-camera.right;
  camera.updateProjectionMatrix();camera.updateMatrixWorld();
  renderer.autoClear=false;renderer.clear();
  camera.layers.set(0);renderer.render(scene,camera);
  renderer.clearDepth();camera.layers.set(1);renderer.render(scene,camera);camera.layers.set(0);
  if(layoutDirty&&!pending)layout();
  if(pending&&phase>=1)finish();
  frame++;requestAnimationFrame(animate);
}
function project(id){
  const p=vec(points[id]).project(camera);
  return {x:(p.x+1)*w/2,y:(1-p.y)*h/2};
}
const pins=Object.keys(names).map(id=>{
  const el=document.createElement('button');
  el.dataset.node=id;el.onclick=()=>go(id);$('pins').append(el);return el;
});
function layout(){
  layoutDirty=false;
  const placed=[], sites=Object.keys(points).map(project);
  const all=pins.slice().sort((a,b)=>b.className.length-a.className.length);
  for(const el of all){
    const id=el.dataset.node,p=project(id);
    const {x,y}=p;
    el.hidden=x<0||x>w||y<0||y>h||preview;
    if(el.hidden)continue;
    const W=el.offsetWidth,H=el.offsetHeight;
    const choices=[];
    for(const dy of [36,-52,68,-86,100,-120,0])for(const dx of [0,55,-55,105,-105]){
      const l=Math.min(w-W-2,Math.max(2,x+dx-W/2)),t=Math.min(h-H-2,Math.max(2,y+dy-H/2));
      const r=l+W,b=t+H;
      const cost=Math.hypot(l+W/2-x,t+H/2-y)+
        600*placed.filter(e=>l<e.r+5&&r>e.l-5&&t<e.b+5&&b>e.t-5).length+
        300*sites.filter(p=>l<p.x+17&&r>p.x-17&&t<p.y+9&&b>p.y-33).length;
      choices.push({l,t,r,b,cost});
    }
    const pos=choices.sort((a,b)=>a.cost-b.cost)[0];
    el.style.left=pos.l+'px';el.style.top=pos.t+'px';placed.push(pos);
  }
}
function story(st){
  if(preview)return '时间静止。你可以观察道路、树根和岩守的位置，回到现在才能行动。';
  const {at,era,kid}=st;
  if(at==='X')return '钟声越过云海。那个等了几百年的朋友，终于听见了你的脚步。';
  if(!era&&kid===at){
    if(!st.fruit)return '小砾　“你手里的果子真香……我用捡来的金齿轮跟你换，好吗？”';
    if(st.follow)return '小砾　“我跟着你。你去未来的时候，我就留在这座钟旁等你。”';
    if(st.stop && at==='C')return '小砾　“这里的石板好沉，我还太小了。等我长大，你会再回来吗？”';
    return st.stop?'小砾　“好安静。我们要去下一座钟楼吗？”':'小砾　“齿轮声好响呀！让它停一会儿，我就敢跟你走。”';
  }
  if(era&&kid===at){
    if(at==='B')return st.back?'岩守　“走吧，踩着我的背。东塔尽头还有一面倒过来的镜子。”':'岩守　“我记得你。那年你给我的果实，我还留着核呢。让我替你开路吧。”';
    if(at==='C')return st.press?'岩守　“门闸交给我。你听，南边的钟还在等水。”':'岩守　“小时候我踩不动这块石板。现在，总算轮到我了。”';
    return '岩守　“你还是从前的模样。还记得那棵树吗？它的枝头已经伸到水闸了。”';
  }
  return ({
    A:'晨钟的刻文写着，幼苗向上寻水，老根向下缠轮。',
    T:st.flow?'水声从树冠一直传到中钟楼。':'渠里落满了树叶。打开这道闸，能让中钟重新走动。',
    B:era?'两重桥朝相反方向走。下层借水，上层借光。':'转动一次，下桥换一座庭院，上桥反向走一格。',
    C:'暮钟上刻着一面倒悬的镜子。沿塔墙走到背面，路就在头顶。',
    N:'石像和东塔隔空相望。试着让石像转向东边。',
    S:st.water?'时瞳会追随钟声。西轮和神殿，只能让它盯住一个。':'让水车带起钟锤，回旋梯就会在未来升起。',
    U:st.turn===2?'南空廊的镜面能把守门的目光引向西轮。':'一层接水，一层通天。转动它们时，别忘了时瞳的视线。',
    M:'时瞳　“光从倒悬之处来。我会一直看着镜子照亮的地方。”',
    G:st.gear?'发条已绷紧。楼上南空廊的镜子也有了动力。':'齿轮旁刻着三道纹样。断根、重石，还有一只闭上的眼睛。'
  })[at];
}
function objective(st){
  if(won())return '第六关完成　·　六座城的钟声汇成了回响';
  if(preview)return '正在预览另一时代　·　退出预览后继续行走';
  if(goal(st))return '终时神殿已开　·　对齐最后一道金线，走进光门';
  const text=!st.fruit?'与小砾交换齿轮':!st.flow?'让水流进中钟楼':!st.tilt?'扶正未来的东塔':!st.east?'穿过东塔，点亮暮钟':!st.press?'为岩守找到新的落脚处':!st.water?'让南岸水车重新转动':!st.gear?'解开西侧擒纵轮':st.gaze===2?'引开守门的时瞳':'让上桥朝东、下桥朝南';
  return text+'　·　点击地名行走，靠近后操作';
}
function ui(){
  const st=shown(),future=st.era;
  layoutDirty=true;
  document.body.classList.toggle('night',!!future);
  $('pins').hidden=preview||won()||!!pending;
  $('era').textContent=future?'☽　未来':'☼　过去';
  $('preview').textContent=preview?'结束预览':future?'预览过去':'预览未来';
  $('preview').disabled=won();
  $('clocks').innerHTML=['A','B','C'].map((k,i)=>powered(st,k)?'<b>◆ '+['晨钟','中钟','暮钟'][i]+'</b>':'<span>◇ '+['晨钟','中钟','暮钟'][i]+'</span>').join('');
  $('journal').innerHTML='下桥 · '+lower[st.turn]+'　上桥 · '+upper[st.turn]+'<br>'+
    (future?'岩守':'小砾')+' · '+(st.follow&&!future?'跟随中':st.press&&future?'压闸中':st.back&&future?'背桥':names[st.kid])+
    '　时瞳 · '+['巡视','西轮','神殿'][st.gaze];
  $('place').textContent=preview?'时光预览':names[st.at];
  $('story').textContent=story(st);
  $('target').textContent=objective(st);
  $('options').replaceChildren();
  if(!preview)for(const [id,o] of Object.entries(options(s))){
    const btn=document.createElement('button');
    btn.textContent=labels[id];btn.dataset.act=id;
    btn.className=o.reason?'locked':'';
    btn.title=o.reason||labels[id];btn.onclick=()=>act(id);
    $('options').append(btn);
  }
  document.querySelector('.local').scrollTop=0;
  for(const pin of pins){
    const id=pin.dataset.node;
    pin.className=id===s.at?'here':path(s,id)?'near':'';
    pin.textContent=names[id];pin.title='前往'+names[id];
  }
  document.querySelectorAll('[data-view]').forEach(b=>{
    b.setAttribute('aria-pressed',String(+b.dataset.view===s.view));b.disabled=preview||won();
  });
  $('undo').disabled=!history.length||preview;
  $('hint').disabled=preview||won();
  $('sound').textContent=audioOn?'♫':'静音';
  $('sound').setAttribute('aria-label',audioOn?'关闭声音':'打开声音');
  audio.clockEra=s.era;
  window.dispatchEvent(new CustomEvent('cloudsteps:state',{detail:{won:won()}}));
}
function go(to){
  if(pending||preview||won()||!names[to])return;
  if(to===s.at){note(story(s));return;}
  const route=path(s,to);
  if(route){act('go:'+route.shift(),route);return;}
  const seam=seams[s.at]??seams[to];
  const issue=seam!==undefined&&seam!==s.view?'两道刻痕还没有对齐。换个方向观察。':
    s.follow&&!'ABC'.includes(to)?'小砾只能沿三座钟楼之间的平桥走。':
    to==='U'?'未来的回旋梯需要水车带动。':
    to==='X'?'查看玩法中的神殿条件。时瞳的视线也会锁住门。':'当前道路不通。观察双桥的朝向和两个时代的差别。';
  audio.play('deny');note(issue);
}
renderer.domElement.onclick=e=>{
  const rect=host.getBoundingClientRect();
  ray.setFromCamera({x:(e.clientX-rect.left)*2/w-1,y:1-(e.clientY-rect.top)*2/h},camera);
  const hit=ray.intersectObjects(city.taps,false).find(({object})=>{
    for(let o=object;o;o=o.parent)if(!o.visible)return false;return true;
  });
  if(!hit)return;
  let id=hit.object.userData.place;
  if(id==='beast')id=s.kid;
  if(id==='upper')id=['','UG','','UX'][s.turn]||'U';
  if(id==='lower')id=['AB','BN','BC','BS'][s.turn];
  if(id.length===2)id=id.includes(s.at)?id.replace(s.at,''):id[1];
  go(id);
};
function view(i){if(i!==s.view)act('v'+i);}
document.querySelectorAll('[data-view]').forEach(b=>b.onclick=()=>view(+b.dataset.view));
function togglePreview(){
  if(pending||won())return;
  preview=!preview;note('');ui();
}
$('preview').onclick=togglePreview;
function undo(){
  if(pending||preview||!history.length)return;
  s=history.pop();log.pop();note('');hintIndex=0;ui();save();
}
$('undo').onclick=undo;
function replay(){
  document.querySelector('dialog[open]')?.close();
  preview=false;zoom=1;s=initial;log=[];history=[];elapsed=0;hintIndex=0;note('');save();ui();
}
$('reset').onclick=()=>{if(!pending)$('restart').showModal();};
$('help').onclick=()=>{if(!pending)$('info').showModal();};
$('again').onclick=$('replay').onclick=replay;
document.querySelectorAll('[data-close]').forEach(b=>b.onclick=()=>b.closest('dialog').close());
$('sound').onclick=()=>{
  audioOn=!audioOn;audio.setMusicEnabled(audioOn);audio.setSfxEnabled(audioOn);audio.play('tap');ui();
};
function setZoom(v){zoom=Math.max(1,Math.min(2.25,v));layoutDirty=true;}
$('zoom').onclick=()=>setZoom(zoom>=2.2?1:zoom+.5);
$('overview').onclick=()=>setZoom(1);
host.onwheel=e=>{e.preventDefault();setZoom(zoom-Math.sign(e.deltaY)*.18);};
let holding=false;
window.addEventListener('keydown',e=>{
  if(document.querySelector('dialog[open]')||e.ctrlKey||e.metaKey||e.altKey||e.repeat)return;
  if(e.code==='Space'&&!e.target.matches('button:focus-visible')){
    e.preventDefault();if(!preview&&!pending&&!won()){togglePreview();holding=true;}
  }
  if(e.code==='KeyZ')undo();
  if(e.code==='KeyQ')view((s.view+2)%3);
  if(e.code==='KeyE')view((s.view+1)%3);
  if(e.code==='Escape'&&preview)togglePreview();
});
function release(){if(holding&&preview)togglePreview();holding=false;}
window.addEventListener('keyup',e=>{if(e.code==='Space')release();});
window.addEventListener('blur',release);
function start(){if(!started){started=true;audio.start();}}
window.addEventListener('pointerdown',start);
window.addEventListener('keydown',start);
document.addEventListener('visibilitychange',()=>{if(document.hidden)audio.suspend();else if(started)audio.resume();});
const clues={
  fruit:'小砾的嘴里有东西。',plant:'树冠的路，要从几百年前开始铺。',future:'有些路要等到未来才会出现。',
  past:'要改变已经发生的事，得回到过去。',flow:'沿着树枝，水声越来越近。',prune:'趁根须还没缠住西轮。',
  brake:'小砾在躲什么声音？',follow:'小时候的脚印能改变未来的落脚点。',wait:'有些路只能独自前往。',
  hold:'成年石兽也能让齿轮停下。',turn:'两座桥总是朝相反的方向转。',tilt:'北边的石像牵动着东塔。',push:'岩守的角可以撬开巨石。',
  lie:'未来的桥，也可以有呼吸。',east:'抬头，东塔的镜子在地板背面。',press:'这块石板，小时候可踩不动。',
  water:'南岸的钟锤靠什么摆动？',bell:'时瞳会循声转身。',wind:'西边的发条还没绷紧。',mirror:'镜面能改变时瞳盯着的地方。'
};
const worker=new Worker(new URL('./clock-solve.js',import.meta.url),{type:'module'});
let hintRoute=[];
worker.onmessage=e=>{if(key(s)===e.data.key&&!pending&&!preview){hintRoute=e.data.route;showHint();}};
function showHint(){
  const id=hintRoute[0],walk=id.startsWith('go:'),turn=id.startsWith('v');
  const action=walk?'走到'+names[id.slice(3)]:turn?'切换到「'+views[+id[1]]+'」视角':'在'+names[s.at]+'选择「'+labels[id]+'」';
  const next=hintRoute.find(x=>clues[x]);
  const clue=clues[next]||'神殿就在最上层，入口有一道金线。';
  const relation=walk?'下一处落脚点是'+names[id.slice(3)]+'。':turn?'留意断桥两侧的金线，换个视角能让它们重合。':
    '下一步就在'+names[s.at]+'，留意'+({turn:'上下桥的朝向',past:'时间钟',future:'时间钟',follow:'身旁的小砾',wait:'石兽停留的位置'}[id]||'左侧的互动选项')+'。';
  note('提示 '+(hintIndex+1)+' / 3　'+[clue,relation,action+'。'][hintIndex],9500);
  hintIndex=(hintIndex+1)%3;
}
$('hint').onclick=()=>{if(!pending){note('正在推演道路…');worker.postMessage(s);}};
window.cloudSteps={
  chapter:6,get ready(){return frame>0;},snapshot:()=>({...s,won:won(),moving:!!pending,preview,actions:count()}),
  projectNode:id=>{const r=host.getBoundingClientRect(),p=project(id);return{x:p.x+r.left,y:p.y+r.top};}
};
ui();animate(performance.now());
