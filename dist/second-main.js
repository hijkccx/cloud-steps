import * as THREE from './vendor/three.module.js';
import { TIDE as LEVEL, TideState, nodePosition, activeEdges, findPath, controlCandidates } from './tide-state.js';
import { actionOptions } from './tide-layout.js';
import { buildTide } from './tide-scene.js';
import { createSceneKit, createTraveller } from './scene-kit.js';
import { AudioEngine } from './audio.js';
const $=id=>document.getElementById(id),state=new TideState(),audio=new AudioEngine(),host=$('scene');
const scene=new THREE.Scene(),pickables=[],nodePicks=new Map(),edgePicks=[],mechanismMarkers=new Map(),markerLeaders=new Map();
const kit=createSceneKit(THREE,scene),{mesh}=kit;
const reducedMotion=matchMedia('(prefers-reduced-motion: reduce)').matches;
const actorPosition=new THREE.Vector3(),actorOffset=new THREE.Vector3(),cameraTarget=new THREE.Vector3();
let renderer,camera,character,contactShadow,halo,carriedPrism,environment;
let ready=false,movement=null,motion=null,pendingInteraction=null,selectedMechanism=null;
let clock=0,last=0,playSeconds=0,toastTimer,winTimer,winPending=false;
let cameraYaw=Math.PI/4,viewHeight=LEVEL.camera.height,framing='main',framingMotion=null,autoFollow=true,hintStage='',hintDepth=0;
const world=(id,s=state)=>{const p=nodePosition(id,s);return p?new THREE.Vector3(p.x,p.y,p.z):null;};
const smooth=t=>t*t*(3-2*t);
const busy=()=>!!(state.moving||state.mechanism||motion||$('help-dialog').open||$('win-dialog').open);
const names=Object.fromEntries(Object.entries(LEVEL.actions).map(([kind,spec])=>[kind,spec.label]));
function setupScene(){
  try{renderer=new THREE.WebGLRenderer({alpha:true,antialias:true,powerPreference:'low-power'});}
  catch{$('loading').hidden=true;$('webgl-error').hidden=false;$('start-button').disabled=true;return;}
  renderer.setPixelRatio(Math.min(devicePixelRatio,1.5));renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;renderer.shadowMap.autoUpdate=false;
  renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.05;
  host.appendChild(renderer.domElement);camera=new THREE.OrthographicCamera(-10,10,8,-8,.1,180);
  scene.add(new THREE.HemisphereLight(0xfff7e8,0xb9d4de,2.25));
  const sun=new THREE.DirectionalLight(0xffedd6,2.5);sun.position.set(-5,24,12);sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);
  Object.assign(sun.shadow.camera,{left:-26,right:26,top:25,bottom:-25,far:90});sun.target.position.set(5,4,-4);scene.add(sun.target);sun.shadow.normalBias=.035;sun.shadow.bias=-.00015;scene.add(sun);
  environment=buildTide(kit);buildPickers();
  const traveller=createTraveller(kit);({character,contactShadow,halo}=traveller);carriedPrism=traveller.prism;
  actorPosition.copy(world(LEVEL.start));character.rotation.y=Math.PI/4;
  createMarkers();setFraming('main',true);new ResizeObserver(resize).observe(host);renderer.shadowMap.needsUpdate=true;
  renderer.domElement.addEventListener('webglcontextlost',e=>{e.preventDefault();$('webgl-error').hidden=false;});
  host.addEventListener('pointerdown',pointerDown);host.addEventListener('pointermove',e=>{if(ready)host.style.cursor=state.started&&pick(e)?'pointer':'default';});
  host.addEventListener('pointerleave',()=>host.style.cursor='default');
  host.addEventListener('wheel',e=>{if(!state.started)return;e.preventDefault();if(state.mechanism?.kind==='view')return;framingMotion=null;viewHeight=THREE.MathUtils.clamp(viewHeight*Math.exp(e.deltaY*.001),7,32);resize();},{passive:false});
  ready=true;$('loading').hidden=true;updateUI();requestAnimationFrame(frame);
}
function buildPickers(){
  const mat=new THREE.MeshBasicMaterial({transparent:true,opacity:0,depthWrite:false});
  for(const id of Object.keys(LEVEL.nodes)){const p=mesh(new THREE.SphereGeometry(.24,10,8),mat);p.castShadow=p.receiveShadow=false;p.userData.nodeId=id;nodePicks.set(id,p);pickables.push(p);}
  const unique=new Set();
  for(const [a,b]of LEVEL.edges){
    if(LEVEL.illusions.some(s=>s.a===a&&s.b===b||s.a===b&&s.b===a))continue;
    const key=[a,b].sort().join('|');if(unique.has(key))continue;unique.add(key);
    const p=mesh(new THREE.BoxGeometry(1,.06,.86),mat);p.castShadow=p.receiveShadow=false;p.userData.edge=[a,b];edgePicks.push(p);pickables.push(p);
  }
}
function updatePickers(){
  const edges=new Set(activeEdges(state).map(e=>e.slice().sort().join('|')));
  for(const [id,p]of nodePicks){p.position.copy(world(id));p.position.y+=.045;}
  for(const p of edgePicks){const [a,b]=p.userData.edge;p.userData.enabled=edges.has([a,b].sort().join('|'));
    const start=world(a),end=world(b),delta=end.clone().sub(start);p.position.copy(start).add(end).multiplyScalar(.5);p.position.y+=.025;
    p.scale.x=delta.length();if(delta.lengthSq()>0)p.quaternion.setFromUnitVectors(new THREE.Vector3(1,0,0),delta.normalize());}
}
function resize(){
  if(!renderer)return;const {width,height}=host.getBoundingClientRect();if(!width||!height)return;renderer.setSize(width,height,false);
  const height2=Math.max(viewHeight,12/(width/height));camera.left=-height2*(width/height)/2;camera.right=-camera.left;camera.top=height2/2;camera.bottom=-camera.top;camera.updateProjectionMatrix();
}
function applyCamera(){camera.position.copy(cameraTarget).add(new THREE.Vector3(Math.sin(cameraYaw),1/Math.sqrt(2),Math.cos(cameraYaw)).multiplyScalar(34));camera.lookAt(cameraTarget);camera.updateMatrixWorld();resize();}
function framingSpec(name){
  const base=LEVEL.camera;
  if(name==='overview')return{target:base.target,height:base.overviewHeight||25};
  const region=LEVEL.regions?.[name];
  if(region)return{target:region.target,height:region.height};
  if(name==='west')return{target:{x:1,y:5.4,z:-3.2},height:15.6};
  if(name==='east')return{target:{x:9,y:5.7,z:-3.7},height:15.4};
  if(name==='upper')return{target:{x:10.8,y:7.1,z:-5},height:16.5};
  if(name==='crown')return{target:{x:14,y:8.5,z:-8},height:14.5};
  return{target:base.target,height:base.height};
}
function setFraming(name,instant=false){
  const s=framingSpec(name),target=new THREE.Vector3(s.target.x,s.target.y,s.target.z);framing=name;
  if(instant){cameraTarget.copy(target);viewHeight=s.height;framingMotion=null;applyCamera();}
  else framingMotion={from:cameraTarget.clone(),to:target,heightFrom:viewHeight,heightTo:s.height,elapsed:0};
}
function focusRegion(){if(!autoFollow)return;const region=LEVEL.nodes[state.position].region,next=region==='court'?'main':region;if(next!==framing)setFraming(next);}
function projectedPoint(point){const p=point.clone().project(camera),r=host.getBoundingClientRect();return{x:r.left+(p.x+1)*r.width/2,y:r.top+(1-p.y)*r.height/2};}
function screenPosition(id){return projectedPoint(world(id));}
function illusionActive(seam){
  return state.view===seam.view&&state.mechanism?.kind!=='view'&&(!seam.requires||!!state[seam.requires]);
}
function visualOffset(p){
  if(state.mechanism?.kind==='view')return new THREE.Vector3();
  for(const s of LEVEL.illusions){
    if(!illusionActive(s))continue;const a=world(s.a),b=world(s.b);
    if(Math.abs(p.y-a.y)>.08)continue;const d=p.distanceTo(a);
    if(d<.60)return b.sub(a).multiplyScalar(smooth(1-d/.60));
  }
  return new THREE.Vector3();
}
function updateActorPose(){
  if(!character)return;actorOffset.copy(visualOffset(actorPosition));character.position.copy(actorPosition).add(actorOffset);
  carriedPrism.visible=state.prism==='carried'&&motion?.kind!=='prism';carriedPrism.rotation.y=clock*.55;
  contactShadow.position.copy(character.position);contactShadow.position.y+=.008;
  let normal=new THREE.Vector3(0,1,0);
  if(movement?.segment){const d=movement.segment.to.clone().sub(movement.segment.from),h=d.x*d.x+d.z*d.z;if(h>.01&&Math.abs(d.y)>.01)normal.set(-d.x*d.y/h,1,-d.z*d.y/h).normalize();}
  contactShadow.quaternion.setFromUnitVectors(new THREE.Vector3(0,0,1),normal);
}
const raycaster=new THREE.Raycaster(),pointer=new THREE.Vector2();
function pick(e){
  const r=host.getBoundingClientRect();pointer.set((e.clientX-r.left)/r.width*2-1,1-(e.clientY-r.top)/r.height*2);raycaster.setFromCamera(pointer,camera);
  const hits=raycaster.intersectObjects(pickables.filter(p=>p.userData.enabled!==false),false);
  for(const h of hits){const d=h.object.userData;if(d.action)return{action:d.action};if(d.nodeId)return{nodeId:resolveSeamTarget(d.nodeId)};
    if(d.edge){const[a,b]=d.edge,pa=screenPosition(a),pb=screenPosition(b);return{nodeId:resolveSeamTarget(Math.hypot(pa.x-e.clientX,pa.y-e.clientY)<Math.hypot(pb.x-e.clientX,pb.y-e.clientY)?a:b)};}}
  let best=null,distance=17;for(const id of Object.keys(LEVEL.nodes)){const p=screenPosition(id),d=Math.hypot(p.x-e.clientX,p.y-e.clientY);if(d<distance){best={nodeId:resolveSeamTarget(id)};distance=d;}}return best;
}
function resolveSeamTarget(id){
  for(const s of LEVEL.illusions){if(!illusionActive(s)||id!==s.a&&id!==s.b)continue;
    if(state.position===s.a)return s.b;if(state.position===s.b)return s.a;
    const a=findPath(state.position,s.a,state),b=findPath(state.position,s.b,state);if(a&&b)return a.length<=b.length?s.a:s.b;}return id;
}
function pointerDown(e){
  if(!ready||e.button>0)return;if(!state.started){toast('点击「走进潮汐回廊」，开始第二段旅程。');return;}
  if(busy()){toast('请等旅人和机关停稳。');return;}
  const t=pick(e);if(!t)return;if(t.action){requestMechanism(t.action);return;}moveTo(t.nodeId);
}
function toast(text){clearTimeout(toastTimer);$('toast').textContent=text;$('toast').classList.add('visible');toastTimer=setTimeout(()=>$('toast').classList.remove('visible'),3600);}
function controlChoice(kind){return controlCandidates(kind,state).map(id=>({id,path:findPath(state.position,id,state)})).filter(c=>c.path).sort((a,b)=>a.path.length-b.path.length)[0]||null;}
function createMarkers(){
  for(const [kind,spec]of Object.entries(LEVEL.actions)){
    if(kind==='view')continue;
    const line=document.createElement('span');line.hidden=true;line.setAttribute('aria-hidden','true');line.style.cssText='position:absolute;height:0;border-top:1px dashed #779da588;transform-origin:0 0;pointer-events:none;';$('mechanism-markers').append(line);markerLeaders.set(kind,line);
    const b=document.createElement('button');b.className='mechanism-marker';b.dataset.kind=kind;b.hidden=true;
    const symbol=document.createElement('span');symbol.className='marker-symbol';symbol.textContent=spec.icon;
    const label=document.createElement('span');label.className='marker-label';label.textContent=spec.label;b.append(symbol,label);b.setAttribute('aria-label','走近并操作'+spec.label);
    b.addEventListener('click',()=>requestMechanism(kind));$('mechanism-markers').append(b);mechanismMarkers.set(kind,b);
  }
}
function markerAnchor(kind){const c=controlChoice(kind);if(!c)return null;const p=world(c.id);p.y+=.38;return p;}
function updateMarkers(){
  const r=host.getBoundingClientRect(),placed=[];
  const nodes=Object.keys(LEVEL.nodes).map(screenPosition).filter(p=>p.x>=r.left&&p.x<=r.right&&p.y>=r.top&&p.y<=r.bottom);
  const panel=$('mechanism-panel').hidden?null:$('mechanism-panel').getBoundingClientRect();
  for(const[kind,b]of mechanismMarkers){
    const anchor3=markerAnchor(kind),line=markerLeaders.get(kind),halfW=59,halfH=18;
    const anchor=anchor3?projectedPoint(anchor3):null;
    const hide=!anchor||!state.started||state.won||!!motion||!!framingMotion||kind==='westLatch'&&state.westLatched||kind==='eastLatch'&&state.eastLatched;
    b.hidden=line.hidden=hide;if(hide)continue;
    if(anchor.x<r.left+8||anchor.x>r.right-8||anchor.y<r.top+8||anchor.y>r.bottom-8){b.hidden=line.hidden=true;continue;}
    const left=kind==='tide'||kind==='bridge',preferred={x:left?-70:70,y:-48},offsets=[preferred];
    for(const radius of[64,96,128,164,208])for(let i=0;i<12;i++){const a=i*Math.PI/6;offsets.push({x:Math.cos(a)*radius,y:Math.sin(a)*radius});}
    let best=null;
    for(const o of offsets){
      const x=anchor.x+o.x,y=anchor.y+o.y;
      if(x-halfW<r.left+5||x+halfW>r.right-5||y-halfH<r.top+5||y+halfH>r.bottom-5)continue;
      if(panel&&x+halfW>panel.left-5&&x-halfW<panel.right+5&&y+halfH>panel.top-5&&y-halfH<panel.bottom+5)continue;
      const covered=nodes.filter(p=>Math.abs(p.x-x)<halfW+9&&Math.abs(p.y-y)<halfH+10).length;
      const overlap=placed.filter(p=>Math.abs(p.x-x)<halfW*2+9&&Math.abs(p.y-y)<halfH*2+9).length;
      const score=covered*1e6+overlap*2e6+Math.hypot(o.x-preferred.x,o.y-preferred.y)+.25*Math.hypot(o.x,o.y);
      if(!best||score<best.score)best={x,y,score};
    }
    if(!best){b.hidden=line.hidden=true;continue;}
    placed.push(best);b.disabled=busy();b.style.left=best.x+'px';b.style.top=best.y+'px';b.classList.toggle('active',selectedMechanism===kind&&!$('mechanism-panel').hidden);
    line.style.left=anchor.x+'px';line.style.top=anchor.y+'px';line.style.width=Math.hypot(best.x-anchor.x,best.y-anchor.y)+'px';line.style.transform='rotate('+Math.atan2(best.y-anchor.y,best.x-anchor.x)+'rad)';
  }
}
function requestMechanism(kind){
  if(!state.started||state.won||busy())return;const c=controlChoice(kind);if(!c){toast('现在到不了这处把手。先观察通往它的道路。');audio.play('deny');return;}
  selectedMechanism=kind;if(c.id===state.position){$('mechanism-panel').hidden=false;renderPanel();return;}pendingInteraction=kind;$('mechanism-panel').hidden=true;moveTo(c.id,true);
}
function renderPanel(){
  if(!selectedMechanism)return;const kind=selectedMechanism,spec=LEVEL.actions[kind];$('mechanism-title').textContent=spec.label;$('mechanism-description').textContent=spec.description;
  const container=$('mechanism-options');container.replaceChildren();
  for(const option of actionOptions(kind,state.snapshot())){
    const b=document.createElement('button');b.className='mechanism-option';b.dataset.mechanism=kind;b.dataset.value=String(option.value);
    const strong=document.createElement('strong');strong.textContent=option.label;const small=document.createElement('small'),error=state.actionError(kind,option.value);
    small.textContent=error||option.detail;b.disabled=!!error||!!motion;b.append(strong,small);b.addEventListener('click',()=>operate(kind,option.value));container.append(b);
  }
}
function operate(kind,value){
  if(motion||$('help-dialog').open)return;const from=state.snapshot();
  if(!state.beginAction(kind,value)){toast(state.lastError);audio.play('deny');return;}
  motion={kind,from,to:value,elapsed:0,progress:0,duration:reducedMotion?.32:kind==='view'?1.2:kind==='tide'?2.4:kind==='bridge'?1.35:kind==='prism'?.85:1.0};
  if(kind==='prism'){character.updateWorldMatrix(true,false);motion.handPoint=character.localToWorld(new THREE.Vector3(.33,.54,.08));}
  if(kind==='view'){const a=LEVEL.views[value].axis,yaw=Math.atan2(a.x,a.z);motion.yawFrom=cameraYaw;motion.yawTo=cameraYaw+Math.atan2(Math.sin(yaw-cameraYaw),Math.cos(yaw-cameraYaw));}
  halo.visible=false;audio.play(kind==='prism'?'tap':'rotate');updateUI();
}
function moveTo(target,internal=false){
  if(!target||busy()||state.won)return;if(!internal){pendingInteraction=null;$('mechanism-panel').hidden=true;}
  const path=state.planMove(target);if(!path){pendingInteraction=null;toast(state.lastError);audio.play('deny');return;}
  if(path.length===1){if(pendingInteraction){pendingInteraction=null;$('mechanism-panel').hidden=false;renderPanel();}return;}
  movement={queue:path.slice(1),segment:null,elapsed:0};halo.position.copy(world(target)).add(visualOffset(world(target)));halo.position.y+=.025;halo.visible=true;advanceSegment();updateUI();
}
function advanceSegment(){
  if(!movement)return;if(!movement.queue.length){movement=null;actorPosition.copy(world(state.position));character.userData.legs.forEach(l=>l.rotation.x=0);
    if(pendingInteraction){selectedMechanism=pendingInteraction;pendingInteraction=null;$('mechanism-panel').hidden=false;}updateUI();return;}
  const next=movement.queue[0],from=state.position;
  if(LEVEL.illusions.some(s=>s.a===from&&s.b===next||s.b===from&&s.a===next)){actorPosition.copy(world(next));state.arrive(next);movement.queue.shift();updateActorPose();advanceSegment();return;}
  const a=world(from),b=world(next);movement.segment={from:a,to:b,id:next,duration:Math.max(.24,a.distanceTo(b)/2.65)};movement.elapsed=0;
  const dx=b.x-a.x,dz=b.z-a.z;if(Math.abs(dx)+Math.abs(dz)>.001)character.rotation.y=Math.atan2(dx,dz);
}
function updateUI(){
  const s=state.snapshot();
  $('view-status').textContent=['Ⅰ · 东南','Ⅱ · 西南','Ⅲ · 东北'][s.view];
  $('tide-status').textContent=['低潮 · A下 / B上','平潮 · 双台居中','高潮 · A上 / B下'][s.tide];
  $('prism-status').textContent={source:'入口镜台',carried:'旅人携带',west:'西槽 · 摆桥供能',east:'东槽 · 东闸供能',crown:'冠槽 · 归门点亮'}[s.prism];
  $('bridge-status').textContent=s.q?'南北向':'东西向';
  $('gate-status').textContent=s.eastLatched?'双闸已固定':s.westLatched?'西闸已固定':'卡扣尚未扣住';
  $('gate-status').closest('.journal-row').classList.toggle('complete',s.westLatched&&s.eastLatched);
  $('undo-button').disabled=!s.canUndo||!!motion;
  document.querySelectorAll('[data-view]').forEach(b=>{const v=Number(b.dataset.view);b.classList.toggle('active',v===s.view);b.setAttribute('aria-pressed',String(v===s.view));b.disabled=!state.canAction('view',v)||!!motion;});
  $('overview-button').setAttribute('aria-pressed',String(framing==='overview'));$('camera-follow').setAttribute('aria-pressed',String(autoFollow));
  $('connection-status').classList.toggle('connected',s.prism==='crown'||s.westLatched&&s.eastLatched);
  $('connection-text').textContent=s.mechanism?'机关正在移动…':s.prism==='crown'?'冠槽已点亮 · 观察日纹桥头':s.eastLatched?'三纹回程已展开 · 棱镜可以再取回':s.westLatched?'西闸已固定 · 返回斜梯已打开':s.prism==='west'?'西槽供能 · 潮台与摆桥可操作':s.prism==='east'?'东槽供能 · 潮台与东闸可操作':'带上棱镜，观察它连接的线路';
  $('instruction').textContent=s.won?'潮汐归位，第二段旅程已经完成。':s.mechanism?.kind==='view'?'观察方向正在转动，请等它停稳。':s.mechanism?.kind==='tide'?'A 台与 B 台正在反向升降，旅人随台同行。':s.mechanism?'机关正在移动，请稍等。':s.moving?'旅人正在沿已接通的道路前行。':LEVEL.nodes[s.position].kind==='lift'?'已站上潮台。先确认棱镜供能，再选择潮位。':LEVEL.controlNodes.view.includes(s.position)?'已到观景盘，可以切换三个观察方向。':'走近机关再操作；留意棱镜移走后留下的道路。';
  const stage=getHintStage(),objectives={
    west:['给西槽送去光','一枚棱镜，两座对重潮台。观察西槽与摆桥之间的铜线。'],
    return:['把归路留在身后','西闸内的卡扣能留下回程，断能前也要选好摆桥方向。'],
    east:['带着光渡到东岸','同一枚棱镜可以转移。已经停稳的机关会保持位置。'],
    upper:['寻找东闸里的回程','潮台一升一降，先看清哪一座能把旅人送往上层。'],
    retrieve:['取回留在中层的棱镜','三纹短板已经展开。新的视角能把高处与中层连成路。'],
    crown:['让日纹归门亮起','把一路带来的棱镜送到冠槽，再寻找通往高处的接缝。'],
    won:['潮汐回廊已完成','你为光找到了去处，也为自己留下了归路。']
  };
  $('objective-title').textContent=objectives[stage][0];$('objective-detail').textContent=objectives[stage][1];
  if(hintStage!==stage){hintStage=stage;hintDepth=0;$('hint-text').hidden=true;}
  environment.update(s,null,clock);updatePickers();renderPanel();focusRegion();renderer.shadowMap.needsUpdate=true;
  dispatchEvent(new CustomEvent('cloudsteps:state',{detail:s}));
}
function getHintStage(){
  if(state.won)return'won';if(!state.westLatched)return'west';
  if(state.prism==='west')return'return';if(!state.eastLatched)return state.prism==='east'?'upper':'east';
  if(state.prism==='east')return'retrieve';return'crown';
}
function showHint(){
  const hints={
    west:['西槽的铜线连着摆桥和潮台，西闸的压力标记指向高潮。','先在平潮抵达北台，再用北台阀门升到高潮给西闸加压；双纹接口对应Ⅱ·西南。','拿起棱镜插入西槽，乘 A 台到平潮；上桥转成南北向，去北台调到高潮，再切换Ⅱ·西南，进入西闸扣住卡扣。'],
    return:['回去取光之前，先想想渡到东岸需要哪条桥，以及两座潮台该停在哪里。','西槽是摆桥唯一的动力。先回到平潮，把桥留在东西向，再取走棱镜。','从西闸回北台，调回平潮；上摆桥转成东西向，沿已打开的斜梯回西槽取棱镜，再沿斜梯和桥去东槽。'],
    east:['这次需要把光带走，平台停靠的位置仍会保留。','东槽就在 B 台中层站台的外侧，能够为潮台和东闸供能。','沿返回斜梯到 A 中层，跨东西向摆桥到 B 中层，再走到东槽插入棱镜。'],
    upper:['A 台升，B 台降；反过来也成立。','东闸位于 B 台的上层。先让旅人站上 B 台。','走上 B 台，选择低潮让它升至上层；进入已供能的东闸，扣住东闸卡扣，展开三纹回程短板。'],
    retrieve:['回程短板展开后，棱镜不必留在东槽。','三纹接口在Ⅲ·东北方向连接上层和东岸中层。','到三纹观景台切换Ⅲ·东北，沿接口回到东槽取走棱镜；再从相同接口返回上层。'],
    crown:['日纹桥头所需的光，也来自同一枚棱镜。','冠槽在上层回廊尽头，日纹桥头对应Ⅰ·东南方向。','带着棱镜回上层，走到冠槽插入；切换Ⅰ·东南，沿接通的金边道路走进光门。'],
    won:['可以从关卡菜单回看两段旅程，或撤销最后一步再观察归门。']
  };
  const list=hints[getHintStage()],d=Math.min(hintDepth++,list.length-1);$('hint-text').textContent=(d+1)+' / '+list.length+' · '+list[d];$('hint-text').hidden=false;
}
function animate(dt){
  if(state.started&&!state.won)playSeconds+=dt;
  if(framingMotion){const m=framingMotion;m.elapsed+=dt;const t=Math.min(1,m.elapsed/.65),e=smooth(t);cameraTarget.lerpVectors(m.from,m.to,e);viewHeight=THREE.MathUtils.lerp(m.heightFrom,m.heightTo,e);applyCamera();if(t===1)framingMotion=null;}
  if(motion){
    const m=motion;m.elapsed+=dt;const t=Math.min(1,m.elapsed/m.duration),e=smooth(t);m.progress=e;const pose={...m.from};
    const spec=LEVEL.actions[m.kind];
    if(spec?.interpolation==='linear')pose[spec.stateKey]=THREE.MathUtils.lerp(m.from[spec.stateKey],m.to,e);
    if(m.kind==='view'){cameraYaw=THREE.MathUtils.lerp(m.yawFrom,m.yawTo,e);applyCamera();}
    environment.update(state.snapshot(),{kind:m.kind,from:m.from,to:m.to,progress:e,handPoint:m.handPoint},clock);
    actorPosition.copy(world(state.position,pose));
    renderer.shadowMap.needsUpdate=true;
    if(t===1){state.finishAction();motion=null;actorPosition.copy(world(state.position));updateUI();audio.play('connect');
      if(m.kind==='westLatch')toast('西闸已固定，入口侧的返回斜梯打开了。');
      if(m.kind==='eastLatch')toast('东闸已固定，三纹回程短板展开了。');
    }
  }else environment.update(state.snapshot(),null,clock);
  if(movement?.segment){
    movement.elapsed+=dt;const s=movement.segment,t=Math.min(1,movement.elapsed/s.duration);actorPosition.lerpVectors(s.from,s.to,t);
    character.userData.legs.forEach((l,i)=>l.rotation.x=Math.sin(clock*13+i*Math.PI)*.35);
    if(t===1){state.arrive(s.id);movement.queue.shift();audio.play('step');if(state.won){movement=null;updateUI();showWin();}else advanceSegment();}
  }
}
function frame(now){requestAnimationFrame(frame);const dt=last?Math.min((now-last)/1000,.06):.016;last=now;if(!document.hidden){clock+=dt;if(!$('help-dialog').open)animate(dt);updateActorPose();renderer.render(scene,camera);updateMarkers();}}
function showWin(){character.userData.legs.forEach(l=>l.rotation.x=0);audio.play('win');document.body.classList.add('won');$('win-steps').textContent=state.steps;$('win-rotations').textContent=state.rotations;$('win-actions').textContent=state.actions;$('win-time').textContent=Math.floor(playSeconds/60)+':'+String(Math.floor(playSeconds%60)).padStart(2,'0');winPending=true;clearTimeout(winTimer);winTimer=setTimeout(openWin,700);}
function openWin(){if(winPending&&state.won&&!$('help-dialog').open&&!$('win-dialog').open){winPending=false;$('win-dialog').showModal();}}
function reset(){
  clearTimeout(winTimer);winPending=false;movement=null;motion=null;pendingInteraction=null;selectedMechanism=null;state.reset();playSeconds=0;hintDepth=0;
  $('hint-text').hidden=true;$('mechanism-panel').hidden=true;autoFollow=true;cameraYaw=Math.PI/4;setFraming('main',true);
  actorPosition.copy(world(LEVEL.start));character.rotation.y=Math.PI/4;character.userData.legs.forEach(l=>l.rotation.x=0);halo.visible=false;
  if($('win-dialog').open)$('win-dialog').close();document.body.classList.remove('won');updateUI();updateActorPose();toast('潮汐回廊回到了最初的模样。');
}
function undo(){
  if(motion||$('help-dialog').open)return;if(!state.undo()){toast(state.lastError);return;}
  clearTimeout(winTimer);winPending=false;movement=null;pendingInteraction=null;$('mechanism-panel').hidden=true;
  if($('win-dialog').open)$('win-dialog').close();document.body.classList.toggle('won',state.won);
  const a=LEVEL.views[state.view].axis;cameraYaw=Math.atan2(a.x,a.z);actorPosition.copy(world(state.position));character.userData.legs.forEach(l=>l.rotation.x=0);
  halo.visible=false;updateUI();applyCamera();updateActorPose();audio.play('tap');toast('已撤销上一步。');
}
function closeAudio(){$('audio-panel').hidden=true;$('audio-button').setAttribute('aria-expanded','false');$('audio-button').classList.remove('active');}
function syncAudioUI(){const s=audio.settings;$('music-toggle').checked=s.musicEnabled;$('sfx-toggle').checked=s.sfxEnabled;$('volume').value=Math.round(s.volume*100);$('volume-value').textContent=Math.round(s.volume*100)+'%';}
$('start-button').addEventListener('click',()=>{if(!ready)return;state.start();document.body.classList.add('playing');audio.start();audio.play('tap');host.focus();updateUI();});
$('reset-button').addEventListener('click',()=>{if(ready)reset();});$('replay-button').addEventListener('click',reset);
$('stay-button').addEventListener('click',()=>$('win-dialog').close());$('undo-button').addEventListener('click',undo);$('mechanism-close').addEventListener('click',()=>$('mechanism-panel').hidden=true);$('hint-button').addEventListener('click',showHint);
document.querySelectorAll('[data-view]').forEach(b=>b.addEventListener('click',()=>operate('view',Number(b.dataset.view))));
$('overview-button').addEventListener('click',()=>{autoFollow=false;setFraming('overview');updateUI();});$('camera-follow').addEventListener('click',()=>{autoFollow=true;focusRegion();updateUI();});
$('help-button').addEventListener('click',()=>{closeAudio();$('help-dialog').showModal();audio.play('tap');});$('help-dialog').addEventListener('close',openWin);
document.querySelectorAll('[data-close]').forEach(b=>b.addEventListener('click',()=>$(b.dataset.close).close()));
$('audio-button').addEventListener('click',()=>{const open=$('audio-panel').hidden;$('audio-panel').hidden=!open;$('audio-button').setAttribute('aria-expanded',String(open));$('audio-button').classList.toggle('active',open);syncAudioUI();});
$('audio-close').addEventListener('click',closeAudio);$('music-toggle').addEventListener('change',e=>{audio.setMusicEnabled(e.target.checked);if(state.started)audio.start();});$('sfx-toggle').addEventListener('change',e=>{audio.setSfxEnabled(e.target.checked);audio.play('tap');});$('volume').addEventListener('input',e=>{audio.setVolume(Number(e.target.value)/100);$('volume-value').textContent=e.target.value+'%';});
document.addEventListener('pointerdown',e=>{if(!$('audio-panel').hidden&&!$('audio-panel').contains(e.target)&&!$('audio-button').contains(e.target))closeAudio();});
document.addEventListener('keydown',e=>{
  if(e.key==='Escape'){closeAudio();$('mechanism-panel').hidden=true;return;}if(['INPUT','TEXTAREA','SELECT'].includes(document.activeElement?.tagName)||$('help-dialog').open||$('win-dialog').open||e.repeat)return;
  if(e.code==='KeyZ'){e.preventDefault();undo();}
  if(e.code==='KeyQ'||e.code==='KeyE'){e.preventDefault();operate('view',(state.view+(e.code==='KeyE'?1:2))%3);}
  if(e.code==='Digit0'){e.preventDefault();autoFollow=false;setFraming('overview');updateUI();}if(e.code==='KeyF'){e.preventDefault();autoFollow=true;focusRegion();updateUI();}
});
document.addEventListener('visibilitychange',()=>{last=0;if(document.hidden)audio.suspend();else if(state.started)audio.resume();});window.addEventListener('pagehide',()=>audio.suspend());window.addEventListener('pageshow',()=>{if(state.started&&!document.hidden)audio.resume();});
syncAudioUI();setupScene();
Object.defineProperty(window,'cloudSteps',{value:Object.freeze({
  chapter:2,snapshot:()=>state.snapshot(),projectNode:id=>Object.hasOwn(LEVEL.nodes,id)&&ready?screenPosition(id):null,
  projectAction:kind=>{const b=mechanismMarkers.get(kind);if(!ready||!b||b.hidden)return null;const r=b.getBoundingClientRect();return{x:r.left+r.width/2,y:r.top+r.height/2};},
  controls:kind=>controlCandidates(kind,state).map(id=>({id,point:screenPosition(id),reachable:!!findPath(state.position,id,state)})),
  get ready(){return ready;},get sound(){return{...audio.settings};},get actorPose(){return ready?{logical:actorPosition.clone(),visual:character.position.clone(),depthOffset:actorOffset.clone(),prism:{visible:carriedPrism.visible,position:carriedPrism.getWorldPosition(new THREE.Vector3())}}:null;},
  get mechanisms(){return ready?environment.inspect():null;},get cameraInfo(){return{view:state.view,settled:!framingMotion&&!motion,autoFollow,height:viewHeight,framing,axis:camera.position.clone().sub(cameraTarget).normalize()};},
  get renderInfo(){return renderer?{calls:renderer.info.render.calls,triangles:renderer.info.render.triangles,webgl:renderer.capabilities.isWebGL2,camera:'OrthographicCamera',seams:LEVEL.illusions.map(s=>{const a=screenPosition(s.a),b=screenPosition(s.b);return{id:s.id,active:illusionActive(s),pixels:Math.hypot(a.x-b.x,a.y-b.y)};})}:null;}
}),writable:false});
