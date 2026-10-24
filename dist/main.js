import * as THREE from './vendor/three.module.js';
import { LEVEL, GameState, findPath, nodePosition } from './level.js';
import { AudioEngine } from './audio.js';
import { DECK_PROFILE, illusionOffset } from './seam.js';

const $ = id => document.getElementById(id);
const state = new GameState();
const audio = new AudioEngine();
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const host = $('scene');
const scene = new THREE.Scene();
const pickables = [];
const floaters = [];
const bridgePicks = [];
const bridgeObstacles = [];
const bridgeDecks = [];
const routeMarkers = new Map();
const actorPosition = new THREE.Vector3();
const actorOffset = new THREE.Vector3();
const seamEnds = { bridge: null, landing: null };
const joinFaces = [];
let renderer, camera, character, bridge, halo, portalLight, contactShadow;
let movement = null, rotation = null, clock = 0, last = 0;
let toastTimer, winTimer, winPending = false, ready = false, hoverNode = null;
const materials = {};
const palette = { ivory: 0xe8dcc6, pale: 0xf4ebdb, mint: 0x88ad9e, teal: 0x60948b, coral: 0xd3a08f, brass: 0xb6a77f, stone: 0xc7c6b3, dark: 0x597a72, blue: 0xa6b5b3 };
const world = id => { const p=nodePosition(id,state.orientation);return new THREE.Vector3(p.x,p.y,p.z); };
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
function joiningFace(object,index){
  const solid=object.material,open=solid.clone();open.visible=false;
  object.material=Array(6).fill(solid);joinFaces.push({object,index,solid,open});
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
function addNodePicker(id) {
  const node = LEVEL.nodes[id];
  const onBridge=LEVEL.bridgeNodeIds.includes(id);
  const picker = mesh(new THREE.SphereGeometry(id === 'goal' ? .67 : .45, 10, 8), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }),onBridge?bridge:scene);
  if(onBridge)picker.position.set(node.bridgeDistance,.08,0);
  else picker.position.set(node.x, node.y + .08, node.z);
  picker.userData.nodeId = id; picker.castShadow = picker.receiveShadow = false;
  pickables.push(picker);
  if (LEVEL.bridgeNodeIds.includes(id)) bridgePicks.push(picker);
}
function addRoadPickers(){
  for(const [a,b] of LEVEL.edges){
    if(LEVEL.illusionPair.includes(a)&&LEVEL.illusionPair.includes(b))continue;
    const onBridge=[a,b].some(id=>LEVEL.bridgeNodeIds.includes(id));
    const start=onBridge?new THREE.Vector3(LEVEL.nodes[a].bridgeDistance||0,0,0):world(a);
    const end=onBridge?new THREE.Vector3(LEVEL.nodes[b].bridgeDistance||0,0,0):world(b),delta=end.clone().sub(start);
    const picker=mesh(new THREE.BoxGeometry(delta.length(),.10,.86),new THREE.MeshBasicMaterial({transparent:true,opacity:0,depthWrite:false}),onBridge?bridge:scene);
    picker.position.copy(start).add(end).multiplyScalar(.5);picker.position.y+=.035;
    picker.quaternion.setFromUnitVectors(new THREE.Vector3(1,0,0),delta.normalize());
    picker.userData.edge=[a,b];picker.castShadow=picker.receiveShadow=false;pickables.push(picker);
    if([a,b].some(id=>LEVEL.bridgeNodeIds.includes(id)))bridgePicks.push(picker);
  }
}
function dot(x, y, z, radius = .06, parent = scene, color = 0xd7cbaa) {
  return cylinder(radius, radius, .012, x, y + .014, z, color, parent, 16);
}
function buildGarden() {
  // A quiet terraced garden; each little riser is modelled in 3D.
  box(2.0, .38, 2.25, -5.35, .61, 1.22, palette.ivory);
  box(2.14, .12, 2.38, -5.35, .30, 1.22, palette.pale);
  box(1.73, 1.75, 1.80, -5.35, -.46, 1.22, palette.mint);
  box(1.87, .12, 1.95, -5.35, -1.34, 1.22, palette.ivory);
  cylinder(.70, .25, .8, -5.35, -1.80, 1.22, palette.stone, scene, 4).rotation.y = Math.PI / 4;
  // The approach ends at the rim, outside the bridge's swept sector.
  for (let i = 0; i < 17; i++) {
    const x = -5.5 + i * (4.5 / 20);
    const y = Math.min(1.4, .8 + i * (4.5 / 20) * (.6 / 3.3));
    bridgeObstacles.push({name:`stair-${i}`,object:box(.25, .22, 1.05, x, y - .11, 1, i % 3 === 0 ? palette.pale : palette.ivory)});
    bridgeObstacles.push({name:`stair-wall-${i}`,object:box(.25, 1.25, .70, x, y - .80, 1, palette.ivory)});
  }
  // Small colonnade and doorway, seen from the fixed camera.
  addArch(-5.8, .80, .43, 1.15, 1.65, palette.ivory);
  box(1.3, .12, .55, -5.8, 2.48, .55, palette.pale);
  for (const x of [-5.92, -5.0]) {
    addArch(x, -.90, 2.125, .64, 1.12, palette.pale);
    const shade = mesh(new THREE.PlaneGeometry(.38, .70), material(0x6e9687));
    shade.position.set(x, -.38, 2.126);
  }
  // A pink cloud tree with a crooked branching trunk.
  const tree = new THREE.Group(); scene.add(tree); tree.position.set(-5.55, .81, 1.95);
  const trunk = cylinder(.055, .095, 1.25, 0, .6, 0, 0x9e8a73, tree, 7); trunk.rotation.z = -.14;
  const twig1 = cylinder(.025, .045, .64, -.18, 1.02, .02, 0x9e8a73, tree, 6); twig1.rotation.z = .7;
  const twig2 = cylinder(.02, .042, .6, .15, 1.04, 0, 0x9e8a73, tree, 6); twig2.rotation.z = -.55;
  [[-.35,1.48,.05,.48], [.13,1.62,0,.54], [.40,1.40,.12,.39], [-.05,1.33,.24,.44],[-.2,1.75,-.13,.35]].forEach(([x,y,z,r],i) => sphere(r,x,y,z,[0xd3a69a,0xe2b8a9,0xe6c2ad][i%3],tree,1));
  cylinder(.18, .23, .12, 0, .04, 0, palette.stone, tree, 7);
  // A stone in the garden and small grass-like inlays.
  sphere(.18, -4.98, .86, 1.94, palette.stone).scale.set(1.3,.7,1);
  for(let i=0;i<5;i++) box(.025,.13+i%2*.06,.04,-6+.07*i,.87,1.15,palette.teal);

  // Stable hub with a bridge rotating around its centre.
  cylinder(.79,.79,.23,-1,1.275,1,palette.ivory);
  cylinder(.87,.76,.10,-1,1.12,1,palette.teal);
  cylinder(.29,.39,1.65,-1,.25,1,palette.ivory);
  cylinder(.46,.31,.18,-1,-.62,1,palette.mint);
  torus(.68,.022,-1,1.414,1,palette.brass);
  for(const angle of [-.80,Math.PI/2+.80]){
    const stop=box(.11,.08,.13,-1+.74*Math.cos(angle),1.43,1-.74*Math.sin(angle),palette.brass);
    stop.rotation.y=angle;
    bridgeObstacles.push({name:`mechanical-stop-${angle}`,object:stop});
  }
  bridge = new THREE.Group(); bridge.position.set(-1,1.4,1); scene.add(bridge);
  const {width,trimWidth}=DECK_PROFILE;
  const bridgeBody=roadSlab(2.76,width,1.38,0,0,palette.mint,palette.teal,bridge);
  seamEnds.bridge=roadSlab(.24,width,2.88,0,0,palette.pale,palette.teal,bridge);
  bridgeDecks.push(...Object.values(bridgeBody),...Object.values(seamEnds.bridge));
  for(const z of [-(width-trimWidth)/2,(width-trimWidth)/2])box(3,.004,trimWidth,1.5,0,z,palette.brass,bridge);
  for(let i=1;i<=6;i++) dot(i*.46,0,0,.035,bridge,0xdfdcc0);
  // The turning handle is separate from the walkable hub.
  const handle = new THREE.Group(); handle.position.set(-1,1.4,1.77); scene.add(handle);
  cylinder(.055,.08,.42,0,.2,0,palette.brass,handle,12);
  const wheel = torus(.23,.035,0,.45,0,palette.brass,handle); wheel.rotation.x = Math.PI / 2;
  box(.47,.035,.035,0,.45,0,palette.brass,handle);
  const handlePick = mesh(new THREE.SphereGeometry(.30,12,8), new THREE.MeshBasicMaterial({transparent:true,opacity:0,depthWrite:false}),handle);
  handlePick.position.y = .30; handlePick.castShadow=false;handlePick.userData.action='rotate';pickables.push(handlePick);

  // Match the complete end sections, not just their centre points. The front
  // edge is exactly landing.z; the narrow entry widens only after the seam.
  seamEnds.landing=roadSlab(width,.85,1.2,3.6,-.225,palette.pale,palette.teal);
  // Joined decks have no exposed end walls across the walking surface.
  // BoxGeometry face slots: +x=0 (bridge tip), +z=4 (landing entrance).
  for(const layer of ['skin','body']){joiningFace(seamEnds.bridge[layer],0);joiningFace(seamEnds.landing[layer],4);}
  for(const x of [1.2-(width-trimWidth)/2,1.2+(width-trimWidth)/2])box(trimWidth,.004,.85,x,3.6,-.225,palette.brass);
  roadSlab(1.12,1.91,1.2,3.6,-1.605,palette.pale,palette.mint);
  roadSlab(4.35,1.12,2.98,3.6,-2,palette.pale,palette.mint);
  // Slim tall supports and arch details preserve an airy silhouette.
  // Both supports sit beyond the complete swept deck, including its corners.
  for (const z of [-1.60,-2.25]) {
    bridgeObstacles.push({name:`entry-column-${z}`,object:cylinder(.16,.21,3.66,1.2,1.51,z,palette.ivory)});
    cylinder(.27,.23,.13,1.2,3.275,z,palette.pale);
    cylinder(.24,.29,.12,1.2,-.34,z,palette.mint);
  }
  for (const x of [2.35,4.50]) {
    bridgeObstacles.push({name:`far-column-${x}`,object:cylinder(.20,.25,3.68,x,1.50,-2,palette.ivory)});
    cylinder(.30,.27,.13,x,3.275,-2,palette.pale);
    cylinder(.29,.34,.16,x,-.42,-2,palette.mint);
  }
  bridgeObstacles.push({name:'far-arch',object:addArch(3.43,.15,-2.02,2.0,2.87,palette.ivory)});
  box(4.7,.15,1.5,3.0,-.54,-2,palette.ivory);
  box(1.5,.15,3.45,1.2,-.54,-.82,palette.ivory);
  cylinder(.45,.12,.65,4.5,-.92,-2,palette.stone,scene,4).rotation.y=Math.PI/4;
  // Decorative side wall, mouldings and a hanging green sprig.
  for (let i=0;i<4;i++) {
    const leaf = sphere(.09,1.76,3.2-i*.20,-1.35+Math.sin(i)*.09,palette.teal,scene,0);
    leaf.scale.set(.6,1.3,.7);
  }
  box(.11,.38,.11,2.2,3.8,-2.45,palette.ivory);
  sphere(.13,2.2,4.07,-2.45,palette.mint,scene,1);
  // A small lantern at the projection seam makes the crossing legible.
  dot(1.2,3.6,.2,.12,scene,0xc4ba8c);
  // Luminous archway at the destination.
  addArch(4.5,3.6,-2,1.3,2.0,palette.ivory,scene,Math.PI/2);
  box(.45,.12,1.47,4.62,5.66,-2,palette.pale);
  const glowGeo = new THREE.PlaneGeometry(.92,1.40);
  portalLight = mesh(glowGeo,new THREE.MeshBasicMaterial({color:0xf5efb4,transparent:true,opacity:.46,side:THREE.DoubleSide,depthWrite:false}));
  portalLight.rotation.y=Math.PI/2;portalLight.position.set(4.63,4.32,-2);
  portalLight.castShadow=false;
  const roof = sphere(.20,4.61,5.94,-2,palette.brass,scene,1);roof.scale.set(.45,1,.45);
  cylinder(.34,.39,.06,4.5,3.635,-2,0xc5c399);
  const goalPick = mesh(new THREE.BoxGeometry(.8,1.8,1.2),new THREE.MeshBasicMaterial({transparent:true,opacity:0,depthWrite:false}));
  goalPick.position.set(4.5,4.4,-2);goalPick.castShadow=false;goalPick.userData.nodeId='goal';pickables.push(goalPick);
  // Route inlays: subdued dots, rather than a screen full of UI arrows.
  for (const [id,node] of Object.entries(LEVEL.nodes)) {
    addNodePicker(id);
    if(LEVEL.bridgeNodeIds.includes(id)||id==='landing'||id==='goal')continue;
    routeMarkers.set(id,dot(node.x,node.y,node.z,.047));
  }
  addRoadPickers();
  // Floating stones and petal motes are independent of puzzle geometry.
  [[-3,-1.2,2.7,.25],[.1,-2.3,1.2,.36],[2.9,-1.5,-.7,.26],[-6.5,-.4,-.8,.16],[5.7,1.2,-3.3,.21],[-.4,3.6,-3.6,.12]].forEach(([x,y,z,r],i)=>{
    const stone=sphere(r,x,y,z,i%2?palette.stone:palette.ivory,scene,0);stone.rotation.set(.3,i,.6);floaters.push({object:stone,base:y,phase:i});
  });
  const petalMat = new THREE.MeshBasicMaterial({color:0xf1c6ad,transparent:true,opacity:.50,side:THREE.DoubleSide,depthWrite:false});
  for(let i=0;i<15;i++){
    const mote=mesh(new THREE.PlaneGeometry(.045,.075),petalMat);mote.castShadow=false;mote.position.set(-6+(i*1.31)%12, .1+(i*.63)%5, -3+(i*.97)%6);mote.rotation.set(i,.7*i,i*.4);
    floaters.push({object:mote,base:mote.position.y,phase:i*.8,petal:true});
  }
  // Transparent shadow catcher lets the sky remain visible.
  const floor=mesh(new THREE.PlaneGeometry(200,200),new THREE.ShadowMaterial({opacity:.065}));floor.rotation.x=-Math.PI/2;floor.position.y=-2.3;floor.castShadow=false;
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

function setupScene() {
  try { renderer=new THREE.WebGLRenderer({alpha:true,antialias:true,powerPreference:'low-power'}); }
  catch { $('loading').hidden=true;$('webgl-error').hidden=false;$('start-button').disabled=true;return; }
  renderer.setPixelRatio(Math.min(devicePixelRatio,innerWidth<700?1.5:1.8));
  renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;
  renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.06;
  host.appendChild(renderer.domElement);
  camera=new THREE.OrthographicCamera(-8,8,6,-6,.1,100);
  const target=new THREE.Vector3(-.4,1.9,.10);
  camera.position.copy(target).add(new THREE.Vector3(18,18,18));camera.lookAt(target);
  scene.add(new THREE.HemisphereLight(0xfff7e7,0xc2d6cf,2.2));
  const sun=new THREE.DirectionalLight(0xfff0d6,2.7);sun.position.set(-3,12,7);sun.castShadow=true;
  sun.shadow.mapSize.set(1024,1024);sun.shadow.camera.left=-11;sun.shadow.camera.right=11;sun.shadow.camera.top=9;sun.shadow.camera.bottom=-9;sun.shadow.normalBias=.035;sun.shadow.bias=-.00015;sun.shadow.radius=3;scene.add(sun);
  buildGarden();buildCharacter();
  const observer=new ResizeObserver(resize);observer.observe(host);resize();
  renderer.domElement.addEventListener('webglcontextlost',event=>{event.preventDefault();$('webgl-error').hidden=false;$('webgl-error').textContent='3D 画面已暂停，请重新打开游戏。';});
  host.addEventListener('pointerdown',pointerDown);host.addEventListener('pointermove',pointerMove);
  host.addEventListener('pointerleave',()=>{hoverNode=null;host.style.cursor='default';});
  ready=true;$('loading').hidden=true;updateUI();requestAnimationFrame(frame);
}
function resize(){
  if(!renderer)return;
  const {width,height}=host.getBoundingClientRect();if(width<1||height<1)return;
  renderer.setSize(width,height,false);
  const aspect=width/height;
  const viewHeight=Math.max(8.6,13.4/aspect);
  camera.left=-viewHeight*aspect/2;camera.right=viewHeight*aspect/2;camera.top=viewHeight/2;camera.bottom=-viewHeight/2;camera.updateProjectionMatrix();
}
function screenPosition(id){
  const p=world(id);if(id==='goal')p.y+=.5;p.project(camera);
  const r=host.getBoundingClientRect();return{x:r.left+(p.x+1)*r.width/2,y:r.top+(1-p.y)*r.height/2};
}
function updateActorPose(){
  if(!character)return;
  const shift=illusionOffset(actorPosition,LEVEL.nodes.seam,LEVEL.nodes.landing,state.orientation===1&&!state.rotating);
  actorOffset.set(shift.x,shift.y,shift.z);
  character.position.copy(actorPosition).add(actorOffset);
  contactShadow.position.copy(character.position);contactShadow.position.y+=.008;
}
function projectedPoint(point){
  const p=point.clone().project(camera),r=host.getBoundingClientRect();return{x:r.left+(p.x+1)*r.width/2,y:r.top+(1-p.y)*r.height/2};
}
function endFace(mesh,axis){
  mesh.geometry.computeBoundingBox();const b=mesh.geometry.boundingBox,lateral=axis==='x'?'z':'x',points=[];
  for(const y of [b.min.y,b.max.y])for(const side of [b.min[lateral],b.max[lateral]]){
    const p=new THREE.Vector3();p[axis]=b.max[axis];p.y=y;p[lateral]=side;points.push(p.applyMatrix4(mesh.matrixWorld));
  }
  return points;
}
function seamBoundaryError(){
  if(state.orientation!==1||state.rotating)return null;
  scene.updateMatrixWorld(true);let error=0;
  for(const layer of ['skin','body']){
    const a=endFace(seamEnds.bridge[layer],'x'),b=endFace(seamEnds.landing[layer],'z');
    for(let i=0;i<a.length;i++){const p=projectedPoint(a[i]),q=projectedPoint(b[i]);error=Math.max(error,Math.hypot(p.x-q.x,p.y-q.y));}
  }
  return error;
}
function bridgeGeometry(){
  scene.updateMatrixWorld(true);
  const bounds=new THREE.Box3();
  for(const deck of bridgeDecks){
    deck.geometry.computeBoundingBox();
    bounds.union(deck.geometry.boundingBox.clone().applyMatrix4(deck.matrix));
  }
  const {min,max}=bounds;
  const corners=[[min.x,min.z],[max.x,min.z],[max.x,max.z],[min.x,max.z]].map(([x,z])=>bridge.localToWorld(new THREE.Vector3(x,max.y,z)));
  return {
    angle:bridge.rotation.y,corners,top:bridge.position.y+max.y,bottom:bridge.position.y+min.y,
    localActor:bridge.worldToLocal(actorPosition.clone()),
    picks:bridgePicks.filter(p=>p.userData.nodeId).map(p=>({id:p.userData.nodeId,point:p.getWorldPosition(new THREE.Vector3())})),
    obstacles:bridgeObstacles.map(({name,object})=>{const b=new THREE.Box3().setFromObject(object);return{name,min:b.min,max:b.max};}),
  };
}
function junctionTarget(id){
  if(!LEVEL.illusionPair.includes(id)||state.orientation!==1)return id;
  if(state.position==='seam')return'landing';
  if(state.position==='landing')return'seam';
  const near=findPath(state.position,'seam',state.orientation),far=findPath(state.position,'landing',state.orientation);
  return near&&far&&near.length<far.length?'seam':'landing';
}
const raycaster=new THREE.Raycaster();
const pointer=new THREE.Vector2();
function pick(event){
  const rect=host.getBoundingClientRect();pointer.set((event.clientX-rect.left)/rect.width*2-1,1-(event.clientY-rect.top)/rect.height*2);
  raycaster.setFromCamera(pointer,camera);
  const objects=pickables.filter(p=>!bridgePicks.includes(p)||!state.rotating);
  const hits=raycaster.intersectObjects(objects,false);
  if(hits.length){
    const hit=hits[0],data=hit.object.userData;
    if(data.edge){const [a,b]=data.edge;return{nodeId:junctionTarget(hit.point.distanceTo(world(a))<hit.point.distanceTo(world(b))?a:b)};}
    return data.nodeId?{nodeId:junctionTarget(data.nodeId)}:data;
  }
  // Forgiving touch target around visible road nodes, using the same projection.
  let nearest=null,dist=event.pointerType==='touch'?30:19;
  for(const id of Object.keys(LEVEL.nodes)){
    if(LEVEL.bridgeNodeIds.includes(id)&&state.rotating)continue;
    const point=screenPosition(id),d=Math.hypot(point.x-event.clientX,point.y-event.clientY);
    if(d<dist){dist=d;nearest={nodeId:junctionTarget(id)};}
  }
  return nearest;
}
function pointerDown(event){
  if(!ready||event.button>0)return;
  if(!state.started){toast('点击「踏入云端」，开始这一段旅程。');return;}
  const target=pick(event);if(!target)return;
  if(target.action==='rotate'){rotate();return;}
  if(target.nodeId)moveTo(target.nodeId);
}
function pointerMove(event){
  if(!ready||event.pointerType==='touch')return;
  const target=pick(event);hoverNode=target?.nodeId||null;
  host.style.cursor=target&&state.started&&!state.won?'pointer':'default';
}
function toast(message){
  clearTimeout(toastTimer);$('toast').textContent=message;$('toast').classList.add('visible');
  toastTimer=setTimeout(()=>$('toast').classList.remove('visible'),3000);
}
function updateUI(){
  $('rotate-button').disabled=!ready||!state.canRotate();
  const connected=state.orientation===1&&!state.rotating;
  for(const face of joinFaces)face.object.material[face.index]=connected?face.open:face.solid;
  $('connection-status').classList.toggle('connected',connected);
  $('connection-text').textContent=state.rotating?'云桥正在转动…':connected?'视线相交 · 道路已连通':'桥面可行走 · 对岸尚未接通';
  $('rotate-label').textContent=connected?'转回庭院':'转向对岸';
  $('rotate-button').setAttribute('aria-label',connected?'将云桥转回庭院90度':'将云桥转向对岸90度');
  if(state.won)$('instruction').textContent='愿下一次转身，也能遇见一条新路。';
  else if(state.rotating)$('instruction').textContent='让云桥，慢慢转向另一种可能。';
  else if(state.moving)$('instruction').textContent='跟着小旅人，走过眼前的路。';
  else if(LEVEL.bridgeNodeIds.includes(state.position))$('instruction').textContent=connected?'先走到桥两端的平台，再转动机关。':'前方未接通。点击圆台返回，再转动云桥。';
  else if(connected)$('instruction').textContent='路已相连。点击对岸的光门，继续前行。';
  else if(state.started)$('instruction').textContent='转动云桥，让桥的尽头与对岸相接。';
  else $('instruction').textContent='慢一点，让视线发现另一条路。';
  for(const p of bridgePicks)p.visible=!state.rotating;
  dispatchEvent(new CustomEvent('cloudsteps:state',{detail:state.snapshot()}));
}
function rotate(){
  if(!state.beginRotation()){
    if(!state.started)return;
    toast(state.moving?'小旅人正在行走，请稍等。':LEVEL.bridgeNodeIds.includes(state.position)?'先走到桥两端的平台，再转动机关。':'现在无法转动云桥。');audio.play('deny');return;
  }
  halo.visible=false;
  rotation={from:bridge.rotation.y,to:LEVEL.bridgeAngles[1-state.orientation],elapsed:0,duration:reducedMotion?.20:1.1};
  audio.play('rotate');updateUI();
}
function moveTo(target){
  if(state.won)return;
  if(state.moving||state.rotating){toast(state.rotating?'等云桥停稳，再出发。':'小旅人正在行走，请稍等。');return;}
  const path=state.planMove(target);
  if(!path){
    audio.play('deny');toast('这里还无法到达。试着转动云桥，让道路相连。');
    const marker=routeMarkers.get(target);if(marker){marker.userData.flashUntil=clock+.6;}
    return;
  }
  if(path.length===1){audio.play('tap');return;}
  movement={queue:path.slice(1),fromId:state.position,elapsed:0,segment:null};
  halo.position.copy(world(target));
  const targetShift=illusionOffset(halo.position,LEVEL.nodes.seam,LEVEL.nodes.landing,state.orientation===1);
  halo.position.add(new THREE.Vector3(targetShift.x,targetShift.y,targetShift.z));halo.position.y+=.025;halo.visible=true;
  advanceSegment();updateUI();
}
function advanceSegment(){
  if(!movement)return;
  if(!movement.queue.length){movement=null;updateUI();return;}
  const next=movement.queue[0],from=state.position;
  const illusion=LEVEL.illusionPair.includes(from)&&LEVEL.illusionPair.includes(next);
  if(illusion){
    actorPosition.copy(world(next));state.arrive(next);movement.queue.shift();
    // Translation along the camera axis keeps every vertex in the same screen
    // position. No visible flight through the physical gap is drawn.
    advanceSegment();return;
  }
  const a=world(from),b=world(next);
  movement.segment={from:a,to:b,id:next,duration:Math.max(.18,a.distanceTo(b)/2.35)};movement.elapsed=0;
  const dx=b.x-a.x,dz=b.z-a.z;
  if(Math.abs(dx)+Math.abs(dz)>.001)character.rotation.y=Math.atan2(dx,dz);
}
function showWin(){
  audio.play('win');document.body.classList.add('won');updateUI();
  $('win-steps').textContent=state.steps;$('win-rotations').textContent=state.rotations;
  winPending=true;
  clearTimeout(winTimer);winTimer=setTimeout(openWinWhenReady,850);
}
function openWinWhenReady(){
  if(winPending&&state.won&&!$('help-dialog').open&&!$('win-dialog').open){winPending=false;$('win-dialog').showModal();}
}
function reset(){
  clearTimeout(winTimer);winPending=false;movement=null;rotation=null;state.reset();
  if(bridge)bridge.rotation.y=0;
  if(character){actorPosition.copy(world(LEVEL.start));updateActorPose();character.rotation.y=Math.PI/4;character.userData.legs.forEach(leg=>leg.rotation.x=0);}
  if(halo){halo.position.copy(world(LEVEL.start));halo.position.y+=.025;halo.visible=true;}
  if($('win-dialog').open)$('win-dialog').close();document.body.classList.remove('won');
  audio.play('tap');updateUI();toast('庭院已回到初见时的模样。');
}
function animate(dt){
  if(rotation){
    rotation.elapsed+=dt;const t=Math.min(1,rotation.elapsed/rotation.duration),e=t*t*(3-2*t);
    bridge.rotation.y=THREE.MathUtils.lerp(rotation.from,rotation.to,e);
    if(t===1){bridge.rotation.y=rotation.to;rotation=null;state.finishRotation();if(state.orientation===1){audio.play('connect');toast('远方与脚下，在此刻相连。');}updateUI();}
  }
  if(movement?.segment){
    movement.elapsed+=dt;const seg=movement.segment,t=Math.min(1,movement.elapsed/seg.duration);
    actorPosition.lerpVectors(seg.from,seg.to,t);
    const stride=Math.sin(clock*17);character.userData.legs[0].rotation.x=stride*.30;character.userData.legs[1].rotation.x=-stride*.30;
    if(t>=1){
      actorPosition.copy(seg.to);state.arrive(seg.id);movement.queue.shift();audio.play('step');
      character.userData.legs.forEach(leg=>leg.rotation.x=0);
      if(state.won){movement=null;halo.visible=false;showWin();}else{advanceSegment();updateUI();}
    }
  }
  if(halo?.visible){halo.material.opacity=.38+(reducedMotion?0:Math.sin(clock*2)*.18);}
  if(portalLight)portalLight.material.opacity=.40+(reducedMotion?0:Math.sin(clock*1.4)*.10)+(state.won?.1:0);
  if(!reducedMotion)for(const f of floaters){f.object.position.y=f.base+Math.sin(clock*.7+f.phase)*(f.petal?.16:.065);if(f.petal)f.object.rotation.z=clock*.3+f.phase;}
  for(const [id,mark] of routeMarkers){
    const flash=mark.userData.flashUntil>clock;
    const highlighted=hoverNode===id&&state.started&&!state.moving&&!!findPath(state.position,id,state.orientation);
    mark.scale.setScalar(flash?1.8:highlighted?1.5:1);
  }
}
function frame(time){
  const dt=Math.min(.05,last?(time-last)/1000:0);last=time;
  if(!document.hidden){clock+=dt;if(!$('help-dialog').open)animate(dt);updateActorPose();renderer.render(scene,camera);}
  requestAnimationFrame(frame);
}

function syncAudioUI(){
  const settings=audio.settings;$('music-toggle').checked=settings.musicEnabled;$('sfx-toggle').checked=settings.sfxEnabled;
  $('volume').value=Math.round(settings.volume*100);$('volume-value').textContent=`${$('volume').value}%`;
}
function closeAudio(){ $('audio-panel').hidden=true;$('audio-button').setAttribute('aria-expanded','false');$('audio-button').classList.remove('active'); }
$('start-button').addEventListener('click',()=>{
  if(!ready)return;
  state.start();document.body.classList.add('playing');$('intro').inert=true;
  // Start AudioContext in the gesture callback, before any asynchronous work.
  audio.start().then(ok=>{if(ok)audio.play('tap');else toast('声音暂时不可用，你仍然可以继续探索。');});
  updateUI();setTimeout(()=>{resize();host.focus({preventScroll:true});},50);
});
$('rotate-button').addEventListener('click',rotate);
$('reset-button').addEventListener('click',()=>{if(ready)reset();});
$('replay-button').addEventListener('click',reset);
$('stay-button').addEventListener('click',()=>$('win-dialog').close());
$('help-button').addEventListener('click',()=>{closeAudio();$('help-dialog').showModal();audio.play('tap');});
$('help-dialog').addEventListener('close',openWinWhenReady);
document.querySelectorAll('[data-close]').forEach(button=>button.addEventListener('click',()=>$(button.dataset.close).close()));
$('audio-button').addEventListener('click',()=>{const open=$('audio-panel').hidden;$('audio-panel').hidden=!open;$('audio-button').setAttribute('aria-expanded',String(open));$('audio-button').classList.toggle('active',open);syncAudioUI();});
$('audio-close').addEventListener('click',closeAudio);
$('music-toggle').addEventListener('change',event=>{audio.setMusicEnabled(event.target.checked);if(state.started)audio.start();});
$('sfx-toggle').addEventListener('change',event=>{audio.setSfxEnabled(event.target.checked);audio.play('tap');});
$('volume').addEventListener('input',event=>{audio.setVolume(Number(event.target.value)/100);$('volume-value').textContent=`${event.target.value}%`;});
document.addEventListener('pointerdown',event=>{if(!$('audio-panel').hidden&&!$('audio-panel').contains(event.target)&&!$('audio-button').contains(event.target))closeAudio();});
document.addEventListener('keydown',event=>{
  const form=['INPUT','TEXTAREA','SELECT'].includes(document.activeElement?.tagName);
  if(event.key==='Escape'){closeAudio();return;}
  if(event.code==='KeyR'&&!event.repeat&&!form&&!$('help-dialog').open&&!$('win-dialog').open){event.preventDefault();rotate();}
});
document.addEventListener('visibilitychange',()=>{last=0;if(document.hidden)audio.suspend();else if(state.started)audio.resume();});
window.addEventListener('pagehide',()=>audio.suspend());
window.addEventListener('pageshow',()=>{if(state.started&&!document.hidden)audio.resume();});
syncAudioUI();setupScene();
// Read-only diagnostics for verifying the actual scene and browser interactions.
Object.defineProperty(window,'cloudSteps',{value:Object.freeze({
  snapshot:()=>state.snapshot(),
  projectNode:id=>Object.hasOwn(LEVEL.nodes,id)&&ready?screenPosition(id):null,
  get ready(){return ready;},
  get sound(){return {...audio.settings};},
  get actorPose(){return ready?{logical:actorPosition.clone(),visual:character.position.clone(),depthOffset:actorOffset.clone()}:null;},
  get bridgeGeometry(){return ready?bridgeGeometry():null;},
  get renderInfo(){return renderer?{calls:renderer.info.render.calls,triangles:renderer.info.render.triangles,webgl:renderer.capabilities.isWebGL2,camera:'OrthographicCamera',seamBoundaryPixels:ready?seamBoundaryError():null,projectionSeamPixels:ready?(()=>{const a=screenPosition('seam'),b=screenPosition('landing');return Math.hypot(a.x-b.x,a.y-b.y);})():null}:null;}
}),writable:false});
