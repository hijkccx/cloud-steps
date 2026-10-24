import * as THREE from './vendor/three.module.js';
import { TOWER as LEVEL, TowerState, nodePosition, activeEdges, findPath, controlCandidates } from './tower-state.js';
import { buildEntry } from './entry-scene.js';
import { buildTower } from './tower-scene.js';
import { AudioEngine } from './audio.js';
import { DECK_PROFILE, illusionOffset } from './seam.js';
const $=id=>document.getElementById(id),state=new TowerState(),audio=new AudioEngine(),host=$('scene');
const scene=new THREE.Scene(),pickables=[],floaters=[],nodePicks=new Map(),edgePicks=[],mechanismMarkers=new Map(),markerLeaders=new Map(),materials={};
const palette={ivory:0xe8dcc6,pale:0xf4ebdb,mint:0x88ad9e,teal:0x60948b,coral:0xd3a08f,brass:0xb6a77f,stone:0xc7c6b3,dark:0x597a72,blue:0xa6b5b3};
const reducedMotion=matchMedia('(prefers-reduced-motion: reduce)').matches;
const actorPosition=new THREE.Vector3(),actorOffset=new THREE.Vector3(),cameraTarget=new THREE.Vector3(-.4,1.9,.1);
let renderer,camera,character,contactShadow,halo,entry,tower,bridge;
let ready=false,movement=null,motion=null,pendingInteraction=null,selectedMechanism=null;
let clock=0,last=0,playSeconds=0,toastTimer,winTimer,winPending=false;
let cameraYaw=Math.PI/4,viewHeight=11.4,framing='entry',framingMotion=null,autoFollow=true,hintStage='',hintDepth=0;
const world=(id,s=state)=>{const p=nodePosition(id,s);return p?new THREE.Vector3(p.x,p.y,p.z):null;};
const smooth=t=>t*t*(3-2*t),qDelta=(from,to)=>((to-from+6)%4)-2;
const busy=()=>!!(state.moving||state.mechanism||motion||$('help-dialog').open||$('win-dialog').open);
function dot(x,y,z,radius=.06,parent=scene,color=0xd7cbaa){return cylinder(radius,radius,.012,x,y+.014,z,color,parent,16);}
function material(color, extra = {}) {
  const key = `${color}:${JSON.stringify(extra)}`;
  return materials[key] ||= new THREE.MeshStandardMaterial({ color, roughness: .91, metalness: 0, ...extra });
}
function mesh(geometry, mat, parent = scene) {
  const object = new THREE.Mesh(geometry, mat);
  object.castShadow = true; object.receiveShadow = true;
  parent.add(object); return object;
}
function box(w, h, d, x, y, z, color = palette.ivory, parent = scene) {
  const object = mesh(new THREE.BoxGeometry(w, h, d), material(color), parent);
  object.position.set(x, y, z); return object;
}
function roadSlab(w,d,x,top,z,skinColor,bodyColor,parent=scene){
  const {skin,body}=DECK_PROFILE;
  return {
    skin:box(w,skin,d,x,top-skin/2,z,skinColor,parent),
    body:box(w,body,d,x,top-skin-body/2,z,bodyColor,parent),
  };
}
function cylinder(rt, rb, h, x, y, z, color, parent = scene, segments = 40) {
  const object = mesh(new THREE.CylinderGeometry(rt, rb, h, segments), material(color), parent);
  object.position.set(x, y, z); return object;
}
function torus(radius, tube, x, y, z, color, parent = scene) {
  const object = mesh(new THREE.TorusGeometry(radius, tube, 6, 64), material(color), parent);
  object.rotation.x = Math.PI / 2; object.position.set(x, y, z); return object;
}
function sphere(radius, x, y, z, color, parent = scene, detail = 2) {
  const object = mesh(new THREE.IcosahedronGeometry(radius, detail), material(color), parent);
  object.position.set(x, y, z); return object;
}
function archGeometry(width = 1.3, height = 2.05, thickness = .17, depth = .28) {
  const r = width / 2, spring = height - r;
  const shape = new THREE.Shape();
  shape.moveTo(-r, 0); shape.lineTo(-r, spring);
  shape.absarc(0, spring, r, Math.PI, 0, true);
  shape.lineTo(r, 0); shape.lineTo(-r, 0);
  const inner = new THREE.Path();
  inner.moveTo(-r + thickness, 0); inner.lineTo(r - thickness, 0);
  inner.lineTo(r - thickness, spring);
  inner.absarc(0, spring, r - thickness, 0, Math.PI, false);
  inner.lineTo(-r + thickness, 0);
  shape.holes.push(inner);
  return new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 24 });
}
function addArch(x, y, z, width, height, color, parent = scene, yaw = 0) {
  const object = mesh(archGeometry(width, height), material(color), parent);
  object.position.set(x, y, z); object.rotation.y = yaw; return object;
}
function buildCharacter() {
  character=new THREE.Group();scene.add(character);
  const cloak=mesh(new THREE.ConeGeometry(.23,.46,9),material(0x6b9385),character);cloak.position.y=.36;
  const shoulder=sphere(.22,0,.57,0,0x75998b,character,2);shoulder.scale.y=.68;
  sphere(.215,0,.79,0,0x709789,character,2);
  const face=sphere(.155,0,.79,.125,0xf2d9bb,character,2);face.scale.set(1,1,.62);
  for(const x of [-.05,.05]){const eye=sphere(.012,x,.80,.225,0x58736a,character,1);eye.castShadow=false;}
  const scarf=box(.09,.24,.03,-.19,.5,.10,palette.coral,character);scarf.rotation.z=-.2;
  character.userData.legs=[];
  for(const x of [-.085,.085]){
    const leg=cylinder(.047,.055,.19,x,.11,0,0x466c63,character,10);character.userData.legs.push(leg);
  }
  cylinder(.025,.025,.22,.25,.44,.08,palette.brass,character,8);
  const lantern=sphere(.065,.25,.34,.08,0xefc98c,character,1);lantern.material=material(0xe7c38a,{emissive:0xf1bd69,emissiveIntensity:.35});
  // A continuous contact shadow avoids directional-shadow jumps while the
  // character changes depth along the optical connection.
  character.traverse(object=>{if(object.isMesh)object.castShadow=false;});
  actorPosition.copy(world(LEVEL.start));character.rotation.y=Math.PI/4;
  contactShadow=mesh(new THREE.CircleGeometry(.22,32),new THREE.MeshBasicMaterial({color:0x52695b,transparent:true,opacity:.12,depthWrite:false,side:THREE.DoubleSide}));
  contactShadow.rotation.x=-Math.PI/2;contactShadow.castShadow=false;contactShadow.renderOrder=1;
  updateActorPose();
  halo=mesh(new THREE.RingGeometry(.25,.29,48),new THREE.MeshBasicMaterial({color:0xa6b78a,transparent:true,opacity:.6,side:THREE.DoubleSide,depthWrite:false}));
  halo.rotation.x=-Math.PI/2;halo.position.copy(world(LEVEL.start));halo.position.y+=.025;
  halo.castShadow=false;
}

function setupScene(){
  try{renderer=new THREE.WebGLRenderer({alpha:true,antialias:true,powerPreference:'low-power'});}
  catch{$('loading').hidden=true;$('webgl-error').hidden=false;$('start-button').disabled=true;return;}
  renderer.setPixelRatio(Math.min(devicePixelRatio,1.5));renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;renderer.shadowMap.autoUpdate=false;
  renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.08;
  host.appendChild(renderer.domElement);camera=new THREE.OrthographicCamera(-9,9,7,-7,.1,130);
  scene.add(new THREE.HemisphereLight(0xfff7e7,0xc2d6cf,2.2));
  const sun=new THREE.DirectionalLight(0xfff0d6,2.6);sun.position.set(-3,19,9);sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);
  Object.assign(sun.shadow.camera,{left:-25,right:25,top:22,bottom:-22,far:75});sun.target.position.set(8,3,-2);scene.add(sun.target);sun.shadow.normalBias=.035;sun.shadow.bias=-.00015;scene.add(sun);
  const ctx={THREE,scene,pickables,floaters,palette,material,mesh,box,cylinder,torus,sphere,roadSlab,addArch,dot};
  entry=buildEntry(ctx);bridge=entry.bridge;tower=buildTower(ctx);buildPickers();buildCharacter();createMarkers();
  new ResizeObserver(resize).observe(host);applyCamera();renderer.shadowMap.needsUpdate=true;
  renderer.domElement.addEventListener('webglcontextlost',e=>{e.preventDefault();$('webgl-error').hidden=false;});
  host.addEventListener('pointerdown',pointerDown);host.addEventListener('pointermove',e=>{if(ready)host.style.cursor=state.started&&pick(e)?'pointer':'default';});
  host.addEventListener('pointerleave',()=>host.style.cursor='default');
  host.addEventListener('wheel',e=>{if(!state.started)return;e.preventDefault();if(state.mechanism?.kind==='view')return;framingMotion=null;viewHeight=THREE.MathUtils.clamp(viewHeight*Math.exp(e.deltaY*.001),7,29);resize();},{passive:false});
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
function setFraming(name,instant=false){
  const c=name==='entry'?{target:new THREE.Vector3(-.4,1.9,.1),height:11.4}:name==='overview'?{target:new THREE.Vector3(5.6,4.2,-2.4),height:22}:name==='crown'?{target:new THREE.Vector3(13.2,8.6,-7),height:12.5}:{target:new THREE.Vector3(10.4,5.1,-2.6),height:15.8};
  framing=name;if(instant){cameraTarget.copy(c.target);viewHeight=c.height;framingMotion=null;applyCamera();}else framingMotion={from:cameraTarget.clone(),to:c.target,heightFrom:viewHeight,heightTo:c.height,elapsed:0};
}
function focusRegion(){if(!autoFollow)return;const region=LEVEL.nodes[state.position].region,next=region==='entry'?'entry':region==='crown'?'crown':'tower';if(next!==framing)setFraming(next);}
function projectedPoint(point){const p=point.clone().project(camera),r=host.getBoundingClientRect();return{x:r.left+(p.x+1)*r.width/2,y:r.top+(1-p.y)*r.height/2};}
function screenPosition(id){return projectedPoint(world(id));}
function illusionActive(seam){return state.view===seam.view&&state.mechanism?.kind!=='view'&&(seam.id!=='entry'||state.entryOrientation===1);}
function visualOffset(p){
  if(state.mechanism?.kind==='view')return new THREE.Vector3();
  if(state.view===0&&state.entryOrientation===1&&state.mechanism?.kind!=='entry'){const s=illusionOffset(p,LEVEL.nodes.seam,LEVEL.nodes.landing,true);if(s.factor>0)return new THREE.Vector3(s.x,s.y,s.z);}
  for(const s of LEVEL.illusions){if(s.id==='entry'||!illusionActive(s))continue;const a=world(s.a),b=world(s.b);if(Math.abs(p.y-a.y)>.08)continue;const d=p.distanceTo(a);if(d<.60)return b.sub(a).multiplyScalar(smooth(1-d/.60));}
  return new THREE.Vector3();
}
function updateActorPose(){if(!character)return;actorOffset.copy(visualOffset(actorPosition));character.position.copy(actorPosition).add(actorOffset);contactShadow.position.copy(character.position);contactShadow.position.y+=.008;}
const raycaster=new THREE.Raycaster(),pointer=new THREE.Vector2();
function pick(e){
  const r=host.getBoundingClientRect();pointer.set((e.clientX-r.left)/r.width*2-1,1-(e.clientY-r.top)/r.height*2);raycaster.setFromCamera(pointer,camera);
  const hits=raycaster.intersectObjects(pickables.filter(p=>p.userData.enabled!==false),false);
  for(const h of hits){const d=h.object.userData;if(d.action)return{action:d.action==='rotate'?'entry':d.action};if(d.nodeId)return{nodeId:resolveSeamTarget(d.nodeId)};
    if(d.edge){const[a,b]=d.edge,pa=screenPosition(a),pb=screenPosition(b);return{nodeId:resolveSeamTarget(Math.hypot(pa.x-e.clientX,pa.y-e.clientY)<Math.hypot(pb.x-e.clientX,pb.y-e.clientY)?a:b)};}}
  let best=null,distance=17;for(const id of Object.keys(LEVEL.nodes)){const p=screenPosition(id),d=Math.hypot(p.x-e.clientX,p.y-e.clientY);if(d<distance){best={nodeId:resolveSeamTarget(id)};distance=d;}}return best;
}
function resolveSeamTarget(id){
  for(const s of LEVEL.illusions){if(!illusionActive(s)||id!==s.a&&id!==s.b)continue;
    if(state.position===s.a)return s.b;if(state.position===s.b)return s.a;
    const a=findPath(state.position,s.a,state),b=findPath(state.position,s.b,state);if(a&&b)return a.length<=b.length?s.a:s.b;}return id;
}
function pointerDown(e){
  if(!ready||e.button>0)return;if(!state.started){toast('点击「走进折影之塔」，开始探索。');return;}if(busy()){toast('等旅人和机关停稳，再出发。');return;}
  const t=pick(e);if(!t)return;if(t.action==='entry'){operate('entry',1-state.entryOrientation);return;}if(t.action){requestMechanism(t.action);return;}moveTo(t.nodeId);
}
function toast(text){clearTimeout(toastTimer);$('toast').textContent=text;$('toast').classList.add('visible');toastTimer=setTimeout(()=>$('toast').classList.remove('visible'),3600);}
const names={rings:'双层旋桥',lift:'载人升降台',stone:'石像转运',latch:'西侧门闩',view:'观景盘',entry:'入口云桥'};
function controlChoice(kind){
  if(kind==='rings'&&LEVEL.upperRingNodes.includes(state.position))return{id:state.position,path:[state.position]};
  return controlCandidates(kind,state).map(id=>({id,path:findPath(state.position,id,state)})).filter(c=>c.path).sort((a,b)=>a.path.length-b.path.length)[0]||null;
}
function createMarkers(){
  for(const kind of ['rings','lift','stone','latch']){
    const line=document.createElement('span');line.hidden=true;line.setAttribute('aria-hidden','true');line.style.cssText='position:absolute;height:0;border-top:1px dashed #8ba18b88;transform-origin:0 0;pointer-events:none;';$('mechanism-markers').append(line);markerLeaders.set(kind,line);
    const b=document.createElement('button');b.className='mechanism-marker';b.dataset.kind=kind;b.hidden=true;
    const s=document.createElement('span');s.className='marker-symbol';s.textContent={rings:'↻',lift:'↕',stone:'◇',latch:'⊣'}[kind];
    const label=document.createElement('span');label.className='marker-label';label.textContent=names[kind];b.append(s,label);b.setAttribute('aria-label','走近并操作'+names[kind]);b.addEventListener('click',()=>requestMechanism(kind));$('mechanism-markers').append(b);mechanismMarkers.set(kind,b);}
}
function markerAnchor(kind){
  let id=controlChoice(kind)?.id||{rings:'lowerW',lift:'lowerLiftDock',stone:'lowerLiftDock',latch:'uwInner'}[kind];if(kind==='latch')id='uwInner';
  const p=world(id);p.y+=kind==='rings'?.45:.36;return p;
}
function updateMarkers(){
  const r=host.getBoundingClientRect(),placed=[];
  const nodes=Object.keys(LEVEL.nodes).map(screenPosition).filter(p=>p.x>=r.left&&p.x<=r.right&&p.y>=r.top&&p.y<=r.bottom);
  const panel=$('mechanism-panel').hidden?null:$('mechanism-panel').getBoundingClientRect();
  for(const[kind,b]of mechanismMarkers){
    const anchor=projectedPoint(markerAnchor(kind)),line=markerLeaders.get(kind),halfW=55,halfH=18;
    const hide=!state.started||LEVEL.nodes[state.position].region==='entry'||state.won||!!motion||!!framingMotion||(kind==='latch'&&(state.latched||!findPath(state.position,'uwInner',state)))||anchor.x<r.left+8||anchor.x>r.right-8||anchor.y<r.top+8||anchor.y>r.bottom-8;
    b.hidden=line.hidden=hide;if(hide)continue;
    const preferred={x:kind==='rings'||kind==='lift'?-65:65,y:-45},offsets=[preferred];
    for(const radius of [64,96,128,164,208])for(let i=0;i<12;i++){const a=i*Math.PI/6;offsets.push({x:Math.cos(a)*radius,y:Math.sin(a)*radius});}
    let best=null;
    for(const offset of offsets){
      const x=anchor.x+offset.x,y=anchor.y+offset.y;
      if(x-halfW<r.left+5||x+halfW>r.right-5||y-halfH<r.top+5||y+halfH>r.bottom-5)continue;
      if(panel&&x+halfW>panel.left-5&&x-halfW<panel.right+5&&y+halfH>panel.top-5&&y-halfH<panel.bottom+5)continue;
      const covered=nodes.filter(p=>Math.abs(p.x-x)<halfW+9&&Math.abs(p.y-y)<halfH+10).length;
      const overlaps=placed.filter(p=>Math.abs(p.x-x)<halfW*2+9&&Math.abs(p.y-y)<halfH*2+9).length;
      const score=covered*1e6+overlaps*2e6+Math.hypot(offset.x-preferred.x,offset.y-preferred.y)+.25*Math.hypot(offset.x,offset.y);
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
  if(!selectedMechanism)return;const kind=selectedMechanism;$('mechanism-title').textContent=names[kind];
  const texts={rings:LEVEL.upperRingNodes.includes(state.position)&&!state.latched?'上桥的保险销仍扣着，控制链通向西侧门内。下桥的把手可以带动两层旋桥。':'两层桥反向转动一档。桥面能够载人；留意上桥石像托盘和西门接收器的位置。',
    lift:state.snapshot().powered?'动力正流向西门，升降台暂时停机。':'可在站台召回平台。旅人需要先走上平台，才能随它换层；石像使用独立侧座。',
    stone:'石像由下层泊位经升降台运到上桥托盘。托盘在东侧Ⅰ档装卸，转到南侧接收器时，动力会转给西门。',
    latch:'从门内扣住铜闩，让西门保持开启，同时解开上桥保险、展开塔顶踏板。',view:'站在固定观景盘上转动观察方向。同纹金边的接口在视线中相接时，道路才能跨越高差。',entry:'转动入口云桥，让金边桥头与对岸相接。'};
  $('mechanism-description').textContent=texts[kind];
  const options=kind==='rings'?[[(state.q+3)%4,'逆转一档','下桥逆转 · 上桥顺转'],[(state.q+1)%4,'顺转一档','下桥顺转 · 上桥逆转']]
    :kind==='lift'?[[0,'停靠下层','可以空载召回'],[1,'停靠上层','先走上平台，才能随行']]
    :kind==='stone'?(state.stone==='base'?[['lift','装上升降台','移入独立侧座']]:state.stone==='arm'?[['lift','收回升降台','上桥需回到东侧Ⅰ档']]:[['arm','送上旋桥托盘','东侧上层装卸'],['base','放回下层泊位','下层站台装卸']])
    :kind==='latch'?[[true,state.latched?'铜闩已扣住':'扣住门闩','固定西门 · 解除上桥保险']]
    :kind==='view'?[[0,'Ⅰ · 东南','回声接口'],[1,'Ⅱ · 西南','折影接口'],[2,'Ⅲ · 东北','登顶接口']]:[[1-state.entryOrientation,'转动云桥','90°']];
  const container=$('mechanism-options');container.replaceChildren();
  for(const[value,label,detail]of options){const b=document.createElement('button');b.className='mechanism-option';b.dataset.mechanism=kind;b.dataset.value=String(value);
    const strong=document.createElement('strong');strong.textContent=label;const small=document.createElement('small'),error=state.actionError(kind,value);small.textContent=error||detail;b.disabled=!!error||!!motion;b.append(strong,small);b.addEventListener('click',()=>operate(kind,value));container.append(b);}
}
function operate(kind,value){
  if(motion||$('help-dialog').open)return;const from=state.snapshot();if(!state.beginAction(kind,value)){toast(state.lastError);audio.play('deny');return;}
  motion={kind,from,to:value,elapsed:0,progress:0,duration:reducedMotion?.28:kind==='view'?1.25:kind==='stone'?2:kind==='lift'?2.2:kind==='latch'?.9:1.2};
  if(kind==='view'){const a=LEVEL.views[value].axis,yaw=Math.atan2(a.x,a.z);motion.yawFrom=cameraYaw;motion.yawTo=cameraYaw+Math.atan2(Math.sin(yaw-cameraYaw),Math.cos(yaw-cameraYaw));}
  halo.visible=false;audio.play('rotate');updateUI();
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
  const s=state.snapshot(),inEntry=LEVEL.nodes[s.position].region==='entry';
  $('rotate-button').hidden=!inEntry;$('entry-rotate-hint').hidden=!inEntry;$('rotate-button').disabled=!state.canAction('entry',1-s.entryOrientation)||!!motion;
  $('rotate-label').textContent=s.entryOrientation?'转回庭院':'转向对岸';
  $('view-status').textContent=['Ⅰ · 东南','Ⅱ · 西南','Ⅲ · 东北'][s.view];$('ring-status').textContent=['Ⅰ · 东 / 东','Ⅱ · 北 / 南','Ⅲ · 西 / 西','Ⅳ · 南 / 北'][s.q];
  $('stone-status').textContent=s.powered?'南侧接收器':{base:'下层泊位',lift:s.liftLevel?'升降台 · 上层':'升降台 · 下层',arm:'上桥托盘'}[s.stone];
  $('gate-status').textContent=s.latched?'已闩住 · 保险解除':s.powered?'供能开启':'尚未开启';$('gate-status').closest('.journal-row').classList.toggle('complete',s.latched);
  $('undo-button').disabled=!s.canUndo||!!motion;
  document.querySelectorAll('[data-view]').forEach(b=>{const v=Number(b.dataset.view);b.classList.toggle('active',v===s.view);b.setAttribute('aria-pressed',String(v===s.view));b.disabled=!state.canAction('view',v)||!!motion;});
  $('overview-button').setAttribute('aria-pressed',String(framing==='overview'));$('camera-follow').setAttribute('aria-pressed',String(autoFollow));
  $('connection-status').classList.toggle('connected',inEntry?s.entryOrientation===1&&s.view===0:s.gateOpen);
  $('connection-text').textContent=s.mechanism?'机关正在移动…':inEntry?(s.entryOrientation===1&&s.view===0?'金边相接 · 云桥通向塔楼':'转动云桥，观察金边桥头'):s.latched?'西门已固定 · 上桥保险解除':s.powered?'石像接通西门 · 升降台停机':'双桥反向联动 · 观察接口纹样';
  $('instruction').textContent=s.won?'你让远近折成了同一条归路。':s.mechanism?.kind==='view'?'目光正在转动。等视角停稳，再寻找道路。':s.mechanism?'机关正在移动，请等它停稳。':s.moving?'旅人正在沿道路前行。':s.position==='lift'?'旅人已登上升降台，可以随平台换层。':LEVEL.nodes[s.position].kind==='ring'?'桥面可以载人转动；桥上不能切换观察方向。':LEVEL.controlNodes.view.includes(s.position)?'已到观景盘，可以转动观察方向。':'点击道路探索；走近把手，再改变机关。';
  const stage=getHintStage(),objectives={entry:['进入折影之塔','桥头的金边能够在目光中相接。'],stone:['探索石像的去处','升降台、旋桥侧座和门上的铜线似乎彼此相连。'],gate:['寻找西门的另一侧','观察不同方向下，带相同纹样的金边接口。'],crown:['找到通往塔顶的道路','上桥保险已解除。先前看不见的道路，也许藏在另一个方向。'],won:['折影之塔已完成','你走过同一座建筑的三个侧面，让高低相逢。']};
  $('objective-title').textContent=objectives[stage][0];$('objective-detail').textContent=objectives[stage][1];
  if(hintStage!==stage){hintStage=stage;hintDepth=0;$('hint-text').hidden=true;}
  for(const face of entry.joinFaces)face.object.material[face.index]=s.entryOrientation===1&&s.view===0?face.open:face.solid;
  bridge.rotation.y=s.entryOrientation*Math.PI/2;tower.update(s,null,clock);updatePickers();renderPanel();focusRegion();renderer.shadowMap.needsUpdate=true;
  dispatchEvent(new CustomEvent('cloudsteps:state',{detail:s}));
}
function getHintStage(){return state.won?'won':LEVEL.nodes[state.position].region==='entry'?'entry':!state.latched?(state.stone==='arm'?'gate':'stone'):'crown';}
function showHint(){
  const hints={entry:['桥头与高处入口的金边，可以在东南方向重合。','桥只能在固定平台操作，转向对岸后观察桥头。','点击「转向对岸」，停稳后沿桥走进塔楼。'],
    stone:['西门上方的铜线连向上桥南侧接收器。','石像可以经过升降台转运；上桥东侧有装卸托盘。','把双桥转到Ⅰ档，在下层把石像装入升降台，升到上层，再从东侧送上上桥托盘。随后回下层操作旋桥。'],
    gate:['开门和抵达门内，可能需要两条不同的道路。','双桥Ⅱ档让石像接通西门。下层北台的接口，在西南方向能与门外通道相接。','从下桥骑到北台，切换Ⅱ·西南，沿带双线纹样的桥头进入西门，在内侧扣住铜闩。'],
    crown:['塔顶接口的纹样，与上层北台相同。','门闩解除了上桥保险。Ⅲ档接西台，Ⅳ档接北台。','从门内把旋桥转到Ⅲ档，走上上桥，再转Ⅳ档到北台；切换Ⅲ·东北，沿金边道路登顶。'],won:['可以撤销最后一步，重新看看塔顶的道路。']};
  const list=hints[getHintStage()],d=Math.min(hintDepth++,list.length-1);$('hint-text').textContent=(d+1)+' / '+list.length+' · '+list[d];$('hint-text').hidden=false;
}
function animate(dt){
  if(state.started&&!state.won)playSeconds+=dt;
  if(framingMotion){const m=framingMotion;m.elapsed+=dt;const t=Math.min(1,m.elapsed/.65),e=smooth(t);cameraTarget.lerpVectors(m.from,m.to,e);viewHeight=THREE.MathUtils.lerp(m.heightFrom,m.heightTo,e);applyCamera();if(t===1)framingMotion=null;}
  if(motion){const m=motion;m.elapsed+=dt;const t=Math.min(1,m.elapsed/m.duration),e=smooth(t);m.progress=e;const pose={...m.from};
    if(m.kind==='rings')pose.q=m.from.q+qDelta(m.from.q,m.to)*e;
    if(m.kind==='lift')pose.liftLevel=THREE.MathUtils.lerp(m.from.liftLevel,m.to,e);
    if(m.kind==='entry'){pose.entryOrientation=THREE.MathUtils.lerp(m.from.entryOrientation,m.to,e);bridge.rotation.y=pose.entryOrientation*Math.PI/2;}
    if(m.kind==='view'){cameraYaw=THREE.MathUtils.lerp(m.yawFrom,m.yawTo,e);applyCamera();}
    tower.update(state.snapshot(),{kind:m.kind,from:m.from,to:m.to,progress:e},clock);
    if(['rings','lift'].includes(m.kind))actorPosition.copy(world(state.position,pose));renderer.shadowMap.needsUpdate=true;
    if(t===1){const was=state.latched;state.finishAction();motion=null;actorPosition.copy(world(state.position));updateUI();audio.play('connect');if(!was&&state.latched)toast('西门已经闩住。上桥保险销收回了，塔顶踏板也已展开。');}
  }else tower.update(state.snapshot(),null,clock);
  if(movement?.segment){movement.elapsed+=dt;const s=movement.segment,t=Math.min(1,movement.elapsed/s.duration);actorPosition.lerpVectors(s.from,s.to,t);character.userData.legs.forEach((l,i)=>l.rotation.x=Math.sin(clock*13+i*Math.PI)*.35);
    if(t===1){state.arrive(s.id);movement.queue.shift();audio.play('step');if(state.won){movement=null;updateUI();showWin();}else advanceSegment();}}
  for(const f of floaters){f.object.position.y=f.base+Math.sin(clock*.36+f.phase)*(f.petal?.18:.045);if(f.petal)f.object.rotation.y+=dt*.08;}
}
function frame(now){requestAnimationFrame(frame);const dt=last?Math.min((now-last)/1000,.06):.016;last=now;if(!document.hidden){clock+=dt;if(!$('help-dialog').open)animate(dt);updateActorPose();renderer.render(scene,camera);updateMarkers();}}
function showWin(){character.userData.legs.forEach(l=>l.rotation.x=0);audio.play('win');document.body.classList.add('won');$('win-steps').textContent=state.steps;$('win-rotations').textContent=state.rotations;$('win-actions').textContent=state.actions;$('win-time').textContent=Math.floor(playSeconds/60)+':'+String(Math.floor(playSeconds%60)).padStart(2,'0');winPending=true;clearTimeout(winTimer);winTimer=setTimeout(openWin,700);}
function openWin(){if(winPending&&state.won&&!$('help-dialog').open&&!$('win-dialog').open){winPending=false;$('win-dialog').showModal();}}
function reset(){clearTimeout(winTimer);winPending=false;movement=null;motion=null;pendingInteraction=null;selectedMechanism=null;state.reset();playSeconds=0;hintDepth=0;$('hint-text').hidden=true;$('mechanism-panel').hidden=true;autoFollow=true;cameraYaw=Math.PI/4;setFraming('entry',true);actorPosition.copy(world(LEVEL.start));character.rotation.y=Math.PI/4;character.userData.legs.forEach(l=>l.rotation.x=0);halo.visible=false;if($('win-dialog').open)$('win-dialog').close();document.body.classList.remove('won');updateUI();updateActorPose();toast('塔楼回到了最初的模样。');}
function undo(){if(motion||$('help-dialog').open)return;if(!state.undo()){toast(state.lastError);return;}clearTimeout(winTimer);winPending=false;movement=null;pendingInteraction=null;$('mechanism-panel').hidden=true;if($('win-dialog').open)$('win-dialog').close();document.body.classList.toggle('won',state.won);const a=LEVEL.views[state.view].axis;cameraYaw=Math.atan2(a.x,a.z);actorPosition.copy(world(state.position));character.userData.legs.forEach(l=>l.rotation.x=0);halo.visible=false;updateUI();applyCamera();updateActorPose();audio.play('tap');toast('已撤销上一步。');}
function closeAudio(){$('audio-panel').hidden=true;$('audio-button').setAttribute('aria-expanded','false');$('audio-button').classList.remove('active');}
function syncAudioUI(){const s=audio.settings;$('music-toggle').checked=s.musicEnabled;$('sfx-toggle').checked=s.sfxEnabled;$('volume').value=Math.round(s.volume*100);$('volume-value').textContent=Math.round(s.volume*100)+'%';}
$('start-button').addEventListener('click',()=>{if(!ready)return;state.start();document.body.classList.add('playing');audio.start();audio.play('tap');host.focus();updateUI();});
$('reset-button').addEventListener('click',()=>{if(ready)reset();});$('replay-button').addEventListener('click',reset);$('rotate-button').addEventListener('click',()=>operate('entry',1-state.entryOrientation));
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
  if(e.code==='KeyZ'){e.preventDefault();undo();}if(e.code==='KeyR'){e.preventDefault();operate('entry',1-state.entryOrientation);}
  if(e.code==='KeyQ'||e.code==='KeyE'){e.preventDefault();operate('view',(state.view+(e.code==='KeyE'?1:2))%3);}
  if(e.code==='Digit0'){e.preventDefault();autoFollow=false;setFraming('overview');updateUI();}if(e.code==='KeyF'){e.preventDefault();autoFollow=true;focusRegion();updateUI();}
});
document.addEventListener('visibilitychange',()=>{last=0;if(document.hidden)audio.suspend();else if(state.started)audio.resume();});window.addEventListener('pagehide',()=>audio.suspend());window.addEventListener('pageshow',()=>{if(state.started&&!document.hidden)audio.resume();});
syncAudioUI();setupScene();
Object.defineProperty(window,'cloudSteps',{value:Object.freeze({
  snapshot:()=>state.snapshot(),projectNode:id=>Object.hasOwn(LEVEL.nodes,id)&&ready?screenPosition(id):null,
  projectAction:kind=>{const b=mechanismMarkers.get(kind);if(!ready||!b||b.hidden)return null;const r=b.getBoundingClientRect();return{x:r.left+r.width/2,y:r.top+r.height/2};},
  controls:kind=>controlCandidates(kind,state).map(id=>({id,point:screenPosition(id),reachable:!!findPath(state.position,id,state)})),
  get ready(){return ready;},get sound(){return{...audio.settings};},get actorPose(){return ready?{logical:actorPosition.clone(),visual:character.position.clone(),depthOffset:actorOffset.clone()}:null;},
  get mechanisms(){return ready?tower.inspect():null;},get cameraInfo(){return{view:state.view,settled:!framingMotion&&!motion,autoFollow,height:viewHeight,framing,axis:camera.position.clone().sub(cameraTarget).normalize()};},
  get renderInfo(){return renderer?{calls:renderer.info.render.calls,triangles:renderer.info.render.triangles,webgl:renderer.capabilities.isWebGL2,camera:'OrthographicCamera',seams:LEVEL.illusions.map(s=>{const a=screenPosition(s.a),b=screenPosition(s.b);return{id:s.id,active:illusionActive(s),pixels:Math.hypot(a.x-b.x,a.y-b.y)};})}:null;}
}),writable:false});
