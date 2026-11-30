import { TIDE } from './tide-layout.js';
import { DECK_PROFILE } from './seam.js';

/** Physical surfaces for chapter two. State and navigation remain in tide-state. */
export function buildTide({THREE,scene,palette,material,mesh,box,cylinder,torus,sphere,roadSlab,addArch,dot}){
  const p={...palette,pale:0xf3f0de,ivory:0xe5e3d1,mint:0x9ebfc0,teal:0x618e99,brass:0xb49b63,coral:0xc89781};
  const root=new THREE.Group();root.name='tide-cloister';scene.add(root);
  const surfaces=[],fixedSolids=[],movingSolids=[],supports=[],guides=[],pathStrips=new Map(),joinFaces=[],actionAnchors={};
  const waterParts=[],gateMeshes=[],observationMeshes=[],socketMeshes={};
  const cyan=new THREE.MeshStandardMaterial({color:0x85d5d3,emissive:0x4ea5aa,emissiveIntensity:.16,roughness:.65});
  const warm=new THREE.MeshStandardMaterial({color:0xe2c985,emissive:0xcfa451,emissiveIntensity:.12,roughness:.7});
  const violet=new THREE.MeshStandardMaterial({color:0xb3a5cf,emissive:0x9a87b5,emissiveIntensity:.12,roughness:.8});
  const low=2,mid=5,high=8,pivot={x:4,y:5,z:-1.6};
  const at=id=>{const n=TIDE.nodes[id];return n?new THREE.Vector3(n.x,n.y,n.z):null;};
  function slab(name,w,d,x,y,z,skin=p.pale,body=p.mint,parent=root,isFixed=parent===root){
    const deck=roadSlab(w,d,x,y,z,skin,body,parent);
    deck.skin.userData.walkable=true;deck.skin.userData.floorStructure=deck.body.userData.floorStructure=true;deck.skin.name=name?name+'-surface':'tide-surface';
    surfaces.push(deck.skin);(isFixed?fixedSolids:movingSolids).push(deck.skin,deck.body);return deck;
  }
  function strip(a,b,name,parent=root,color=p.pale,isFixed=parent===root){
    const delta=b.clone().sub(a),length=delta.length();if(length<1e-8)return null;
    const side=new THREE.Vector3(-delta.z,0,delta.x).normalize();
    const along=delta.clone().normalize(),up=side.clone().cross(along).normalize();
    const group=new THREE.Group();parent.add(group);group.position.copy(a).add(b).multiplyScalar(.5);
    group.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(along,up,side));
    const deck=slab(name,length,DECK_PROFILE.width,0,0,0,color,p.mint,group,isFixed);
    deck.skin.userData.rampStructure=deck.body.userData.rampStructure=Math.abs(delta.y)>1e-8;
    for(const z of [-.4175,.4175])box(length,.004,.025,0,-.001,z,p.brass,group);
    const result={group,deck,a:a.clone(),b:b.clone()};if(name)pathStrips.set(name,result);return result;
  }
  function handle(x,y,z,parent=root,scale=.8){
    const g=new THREE.Group();parent.add(g);g.position.set(x,y,z);g.scale.setScalar(scale);
    cylinder(.085,.12,.10,0,.05,0,p.ivory,g,16);cylinder(.028,.04,.32,0,.25,0,p.brass,g,12);
    const wheel=torus(.14,.022,0,.43,0,p.brass,g);wheel.rotation.x=Math.PI/2;
    box(.25,.02,.02,0,.43,0,p.brass,g);return g;
  }
  function column(x,z,top,r=.115,bottom=.35){
    const h=top-DECK_PROFILE.total-bottom;if(h<=0)return;
    const post=cylinder(r,r*1.17,h,x,bottom+h/2,z,p.ivory,root,24);supports.push(post);
    cylinder(r*1.55,r*1.3,.09,x,bottom+.025,z,p.mint,root,24);
    cylinder(r*1.45,r*1.25,.09,x,top-DECK_PROFILE.total-.05,z,p.pale,root,24);
  }
  function observation(id,index=0){
    const n=at(id);if(!n)return;
    const g=new THREE.Group();root.add(g);g.position.copy(n);
    torus(.27,.009,0,-.001,0,p.brass,g);torus(.18,.008,0,-.001,0,p.brass,g);
    for(let i=0;i<=index%3;i++)dot((i-index%3/2)*.075,-.018,0,.018,g,p.teal);
    observationMeshes.push(g);
  }

  // A shallow enclosed water mirror gives the machinery a quiet reflected base.
  slab('pool-rim',12.8,12.5,3.7,.16,-1.6,p.ivory,p.ivory,root,false);
  const water=mesh(new THREE.BoxGeometry(12.1,.035,11.8),new THREE.MeshPhysicalMaterial({
    color:0xa7cbd2,roughness:.24,metalness:.08,transparent:true,opacity:.78,clearcoat:.65,depthWrite:false,
  }),root);water.position.set(3.7,.195,-1.6);water.castShadow=false;water.receiveShadow=true;
  for(const [x,z,r]of [[.2,0,.95],[7.8,0,.95],[4,-1.6,1.4],[-.8,-5,.65],[8.8,-5,.8]]){
    const ring=torus(r,.012,x,.222,z,p.teal,root);ring.material=new THREE.MeshBasicMaterial({color:0x90b9c2,transparent:true,opacity:.30,depthWrite:false});waterParts.push(ring);
  }
  for(const z of [-7.65,4.45])box(12.5,.08,.065,3.7,.23,z,p.brass,root);

  // Both platforms share the same counterweight cable: their heights sum to 10.
  const liftA=new THREE.Group(),liftB=new THREE.Group();root.add(liftA,liftB);
  liftA.name='counterweight-lift-A';liftB.name='counterweight-lift-B';
  liftA.position.set(.2,low,0);liftB.position.set(7.8,high,0);
  const liftDeckA=slab('liftA',1.5,1.5,0,0,0,p.pale,p.teal,liftA,false);
  const liftDeckB=slab('liftB',1.5,1.5,0,0,0,p.pale,p.teal,liftB,false);
  for(const g of [liftA,liftB]){
    for(const x of [-.69,.69])box(.024,.004,1.35,x,-.001,0,p.brass,g);
    for(const z of [-.69,.69])box(1.35,.004,.024,0,-.001,z,p.brass,g);
    cylinder(.13,.16,.14,.82,-.07,.45,p.ivory,g,16);
    handle(.82,0,.45,g,.65);
  }
  for(const x of [.2,7.8]){
    // The guide rails are behind and outside the travelling platform, not in its shaft.
    for(const dx of [-.88,.88]){
      const rail=box(.055,7.4,.055,x+dx,5.1,.94,p.brass,root);guides.push(rail);
      const pulley=cylinder(.17,.17,.10,x+dx,9.0,.94,p.brass,root,24);pulley.rotation.z=Math.PI/2;
      torus(.115,.015,x+dx,9.0,.94,p.ivory,root).rotation.x=0;
    }
    box(2.12,.12,.14,x,9.27,.94,p.ivory,root);
    // Three stationary tongues stop exactly at the edge of the lift shaft.
    for(const y of [low,mid,high])slab(null,.86,.85,x,y,-1.175,p.pale,p.mint,root);
  }
  // A high thin line and paired wheels make the opposite motion visible.
  box(7.6,.06,.055,4,9.25,.94,p.brass,root);
  const cableA=box(.018,1,.018,.2,7,.94,p.dark,root),cableB=box(.018,1,.018,7.8,7,.94,p.dark,root);
  const dials=[];
  for(const x of [.2,7.8]){
    const g=new THREE.Group();root.add(g);g.position.set(x,9.14,.94);
    torus(.25,.025,0,0,0,p.brass,g).rotation.x=0;box(.035,.45,.035,0,0,0,p.brass,g);dials.push(g);
  }

  // A full six-unit bridge joins east/west or north/south landings. Each end
  // retracts during a turn, leaving fixed banks outside its circular envelope.
  const rotor=new THREE.Group();root.add(rotor);rotor.name='tide-turntable';rotor.position.set(pivot.x,pivot.y,pivot.z);
  const rotorBody=new THREE.Group();rotor.add(rotorBody);
  const rotorDeck=slab('rotor',6,DECK_PROFILE.width,0,0,0,p.mint,p.teal,rotorBody,false);
  for(const z of [-.4175,.4175])box(6,.004,.025,0,-.001,z,p.brass,rotorBody);
  for(let x=-2.6;x<=2.61;x+=.52)box(.03,.005,.7,x,-.001,0,p.brass,rotorBody);
  cylinder(.57,.64,.23,pivot.x,mid-.115,pivot.z,p.ivory,root,48);
  cylinder(.22,.29,4.3,pivot.x,2.58,pivot.z,p.ivory,root,32);
  torus(.52,.018,pivot.x,mid+.002,pivot.z,p.brass,root);
  handle(0,0,.69,rotor,.73);
  for(const [dx,dz]of [[3.8,0],[-3.8,0],[0,-3.8],[0,3.8]]){
    const angle=Math.atan2(-dz,dx),g=new THREE.Group();root.add(g);
    g.position.set(pivot.x+Math.cos(angle)*3.7,mid,pivot.z-Math.sin(angle)*3.7);g.rotation.y=angle;
    slab(null,1.4,1.1,0,0,0,p.pale,p.mint,g,true);
    for(const z of [-.51,.51])box(1.36,.004,.025,0,-.001,z,p.brass,g);
  }

  // Fixed galleries use the complete 3D segment basis, including the return
  // ramp. The top face follows exactly the same line as the traveller's feet.
  for(const [a,b]of TIDE.fixedEdges){
    const na=TIDE.nodes[a],nb=TIDE.nodes[b];
    if(na.kind==='bridge'||nb.kind==='bridge'||na.kind==='lift'||nb.kind==='lift')continue;
    strip(at(a),at(b),a+'|'+b);
  }
  // Every lift landing is a real stationary bank whose front stops at z=-.75.
  for(const side of ['a','b'])for(const suffix of ['Low','Mid','High']){
    const n=at(side+suffix);slab(side+suffix,1.1,1.1,n.x,n.y,n.z,p.pale,p.mint);
  }
  for(const [id,n]of Object.entries(TIDE.nodes)){
    if(n.kind==='observatory')observation(id,id==='northDock'?1:id.startsWith('return')?2:0);
  }
  // A socket stands beside its operator's road, with its own little support
  // ledge. The coloured light can be carried away, but its pedestal stays.
  for(const [id,n]of Object.entries(TIDE.prismSockets)){
    const control=at(n.node),center=new THREE.Vector3(n.x,n.y,n.z);
    strip(control,center,'socket-ledge-'+id,root,p.ivory);
    const g=new THREE.Group();root.add(g);g.position.copy(center);g.name=id+'-prism-socket';
    cylinder(.18,.22,.11,0,.055,0,p.ivory,g,24);
    cylinder(.11,.145,.29,0,.245,0,p.ivory,g,20);
    const cup=mesh(new THREE.CylinderGeometry(.18,.13,.10,6),id==='east'?violet:id==='crown'?warm:cyan,g);cup.position.y=.44;
    torus(.20,.018,0,.50,0,p.brass,g);
    socketMeshes[id]={group:g,cup,position:center};
  }
  // Dark copper traces visibly distinguish west mechanical supply from east
  // gate supply. Their glowing beads sit outside the walking centre line.
  const supplyLines=[];
  function supplyLine(a,b,channel){
    const delta=b.clone().sub(a),length=delta.length(),o=box(length,.016,.022,0,0,0,p.brass,root);
    o.position.copy(a).add(b).multiplyScalar(.5);o.quaternion.setFromUnitVectors(new THREE.Vector3(1,0,0),delta.normalize());
    const mat=new THREE.MeshStandardMaterial({color:channel==='west'?0x86bdbe:0xb7a5c8,emissive:channel==='west'?0x4a9fa5:0x9276a8,emissiveIntensity:.08,roughness:.85});
    o.material=mat;supplyLines.push({object:o,material:mat,channel});
  }
  supplyLine(new THREE.Vector3(-2,1.68,-.8),new THREE.Vector3(.2,1.68,-.8),'west');
  supplyLine(new THREE.Vector3(10.6,4.68,-.8),new THREE.Vector3(7.8,4.68,-.8),'east');

  function makeGate(edge){
    const a=at(edge.a),b=at(edge.b),center=a.clone().add(b).multiplyScalar(.5),delta=b.clone().sub(a);
    const g=new THREE.Group();root.add(g);g.position.copy(center);g.rotation.y=-Math.atan2(delta.z,delta.x);g.name=edge.when+'-frame';
    for(const z of [-.79,.79]){
      const post=box(.09,2.5,.09,0,1.25,z,p.ivory,g);supports.push(post);
      cylinder(.10,.13,.08,0,.04,z,p.mint,g,16);
    }
    box(.18,.12,1.72,0,2.51,0,p.ivory,g);
    const door=new THREE.Group();g.add(door);door.name=edge.when+'-door';
    for(const z of [-.34,-.17,0,.17,.34])box(.065,1.28,.032,0,.64,z,p.brass,door);
    for(const y of [.10,.65,1.24])box(.075,.04,.88,0,y,0,p.brass,door);
    const gem=mesh(new THREE.OctahedronGeometry(.09,0),edge.when==='eastGate'?violet:cyan,door);gem.scale.x=.25;gem.position.set(.06,.87,0);
    const chains=[-.29,.29].map(z=>box(.016,1,.016,0,1.9,z,p.brass,g));
    const item={id:edge.when,edge,group:g,door,chains,gem,open:false};gateMeshes.push(item);return item;
  }
  let foldPath;
  for(const edge of TIDE.conditionalEdges){
    const path=strip(at(edge.a),at(edge.b),edge.a+'|'+edge.b);
    if(edge.kind==='fold'){foldPath=path;path.group.visible=false;}
    else makeGate(edge);
  }
  const latchHandles={};
  for(const [id,kind]of [['westGateInner','westLatch'],['eastGateInner','eastLatch']]){
    const n=at(id),dx=kind==='eastLatch'?.7:.79,dz=kind==='eastLatch'?-.7:0;
    latchHandles[kind]=handle(n.x+dx,n.y,n.z+dz,root,.80);
    if(kind==='eastLatch')slab('east-latch-ledge',.7,.7,n.x+.55,n.y,n.z-.55,p.ivory,p.mint);
  }
  // The fixed north valve is beyond the rotor's swept circle. All other lift
  // controls sit on a separate side pad or ride on their travelling platform.
  const north=at('northDock');handle(north.x+.77,north.y,north.z,root,.78);
  slab('north-valve-ledge',.75,.65,north.x+.65,north.y,north.z,p.ivory,p.mint);

  // Thin columns are tested against every road below them before placement.
  // They sit beside routes, leaving the lift shafts and turntable disk open.
  const possibleSegments=TIDE.edges.filter(([a,b])=>!TIDE.illusions.some(s=>s.a===a&&s.b===b||s.a===b&&s.b===a))
    .filter(([a,b])=>!['bridge','lift'].includes(TIDE.nodes[a].kind)&&!['bridge','lift'].includes(TIDE.nodes[b].kind))
    .map(([a,b])=>[at(a),at(b)]);
  function supportClear(x,z,top){
    if(Math.hypot(x-pivot.x,z-pivot.z)<3.35&&top>4.0)return false;
    if([.2,7.8].some(cx=>Math.abs(x-cx)<1.05&&Math.abs(z)<1.05))return false;
    for(const [a,b]of possibleSegments){
      if(Math.min(a.y,b.y)>top-.5)continue;
      const dx=b.x-a.x,dz=b.z-a.z,l=dx*dx+dz*dz,t=l?Math.max(0,Math.min(1,((x-a.x)*dx+(z-a.z)*dz)/l)):0;
      if(Math.hypot(x-(a.x+dx*t),z-(a.z+dz*t))<.85)return false;
    }
    return true;
  }
  for(const id of ['aMid','bMid','aHigh','bHigh','northDock','westGateInner','rampHigh','eastSocket','upperCorner','upperTurn','returnTopApproach','crownSocket','crownLanding','goal']){
    const n=at(id);if(!n)continue;
    const candidates=[[.73,.73],[-.73,.73],[.73,-.73],[-.73,-.73],[.98,0],[-.98,0],[0,.98],[0,-.98]];
    const offset=candidates.find(([dx,dz])=>supportClear(n.x+dx,n.z+dz,n.y));if(!offset)continue;
    const [dx,dz]=offset;column(n.x+dx,n.z+dz,n.y);
    const a=n.clone();a.y-=.31;const b=new THREE.Vector3(n.x+dx,n.y-.31,n.z+dz),beam=b.clone().sub(a);
    const tie=box(beam.length()+.12,.10,.15,0,0,0,p.ivory,root);tie.position.copy(a).add(b).multiplyScalar(.5);tie.quaternion.setFromUnitVectors(new THREE.Vector3(1,0,0),beam.normalize());
  }
  // Open arches frame the silhouette from all three observation directions.
  addArch(-3.5,.30,-1.6,1.5,1.38,p.ivory,root,Math.PI/2);
  addArch(9.6,.30,-1.6,1.6,3.9,p.ivory,root,Math.PI/2);
  addArch(12.7,5.2,-8.2,1.4,2.45,p.ivory,root,Math.PI/2);
  for(const [x,y,z]of [[-2.45,4.6,-6.6],[10.68,7.55,-6.6],[16.98,10.55,-9.2]])for(let i=0;i<4;i++){
    const leaf=sphere(.065,x,y-i*.14,z+Math.sin(i)*.04,p.teal,root,0);leaf.scale.set(.7,1.4,.6);
  }

  // Matching registered end caps disappear only after the correct view has
  // settled. All six skin/body end sections still share the deck profile.
  for(const seam of TIDE.illusions){
    for(const id of [seam.a,seam.b]){
      for(const [name,path]of pathStrips){
        const [a,b]=name.split('|');if(a!==id&&b!==id)continue;
        const face=a===id?1:0;
        for(const object of [path.deck.skin,path.deck.body]){
          const solid=object.material,open=solid.clone();open.visible=false;object.material=Array(6).fill(solid);
          joinFaces.push({object,face,view:seam.view,requires:seam.requires,solid,open,id,seam:seam.id});
        }
      }
      const n=at(id),index=seam.view,g=new THREE.Group();root.add(g);g.position.copy(n);
      const mat=index===0?warm:index===1?cyan:violet;
      const line=mesh(new THREE.BoxGeometry(.82,.007,.024),mat,g);line.position.y=-.002;
      for(let i=0;i<=index;i++){const m=mesh(new THREE.OctahedronGeometry(.036,0),mat,g);m.scale.y=.08;m.position.set(-index*.065+i*.13,-.003,0);}
    }
  }
  const latestDefaults={tide:0,q:0,view:0,prism:'source',westLatched:false,eastLatched:false};
  let latest={...latestDefaults},lastMotion=null;
  const socketPoint=id=>{const n=TIDE.prismSockets[id]||TIDE.prismSockets.source;return new THREE.Vector3(n.x,n.y,n.z);};
  const prism=new THREE.Group();root.add(prism);prism.name='carried-light-prism';
  const prismCrystal=mesh(new THREE.OctahedronGeometry(.18,0),cyan,prism);prismCrystal.position.y=.75;
  const prismHalo=torus(.21,.01,0,.72,0,p.brass,prism);prismHalo.rotation.x=Math.PI/4;
  const portalLight=mesh(new THREE.PlaneGeometry(.95,1.5),new THREE.MeshBasicMaterial({color:0xd9f3eb,transparent:true,opacity:.17,side:THREE.DoubleSide,depthWrite:false}),root);
  const goal=at(TIDE.goal);portalLight.position.set(goal.x,goal.y+.83,goal.z);portalLight.castShadow=false;
  addArch(goal.x,goal.y,goal.z,1.2,1.95,p.ivory,root);
  slab('goal-landing',1.45,1.45,goal.x,goal.y,goal.z,p.pale,p.mint);
  box(1.45,.10,.36,goal.x,goal.y+2.0,goal.z+.13,p.pale,root);
  const pearl=sphere(.16,goal.x,goal.y+2.30,goal.z+.1,p.brass,root,1);pearl.scale.set(.7,1.2,.7);

  function mechanismValue(s,key,fallback){return s[key]??fallback;}
  function update(s=latestDefaults,motion=null,time=0){
    latest=s;lastMotion=motion;
    let tide=mechanismValue(s,'tide',0),q=mechanismValue(s,'q',0);
    if(motion?.kind==='tide')tide=(motion.from.tide??0)+(Number(motion.to)-(motion.from.tide??0))*motion.progress;
    if(motion?.kind==='rotor'||motion?.kind==='bridge')q=(motion.from.q??0)+(Number(motion.to)-(motion.from.q??0))*motion.progress;
    liftA.position.y=low+3*tide;liftB.position.y=high-3*tide;rotor.rotation.y=q*Math.PI/2;
    const retract=(motion?.kind==='rotor'||motion?.kind==='bridge')?.24*Math.sin(Math.PI*motion.progress):0;
    rotorBody.scale.x=(3-retract)/3;
    cableA.scale.y=9.1-liftA.position.y;cableA.position.y=(9.1+liftA.position.y)/2;
    cableB.scale.y=9.1-liftB.position.y;cableB.position.y=(9.1+liftB.position.y)/2;
    dials[0].rotation.z=tide*Math.PI*2;dials[1].rotation.z=-tide*Math.PI*2;
    const isCarried=s.prism==='carried';prism.visible=!isCarried;prism.position.copy(socketPoint(s.prism));prismCrystal.scale.setScalar(1);prismHalo.visible=true;
    if(motion?.kind==='prism'){
      const operator=TIDE.nodes[s.position],hand=motion.handPoint?new THREE.Vector3(motion.handPoint.x,motion.handPoint.y-.75,motion.handPoint.z):new THREE.Vector3(operator.x+.33,operator.y-.21,operator.z+.08);
      const a=motion.from.prism==='carried'?hand:socketPoint(motion.from.prism),b=motion.to==='carried'?hand:socketPoint(motion.to);
      prism.visible=true;prism.position.lerpVectors(a,b,motion.progress);
      prismCrystal.scale.setScalar(motion.from.prism==='carried'?.64+.36*motion.progress:1-.36*motion.progress);
      prismHalo.visible=motion.from.prism==='carried'?motion.progress>.4:motion.progress<.6;
    }
    for(const [id,socket]of Object.entries(socketMeshes))socket.cup.material=s.prism===id?cyan:material(id==='crown'?p.brass:p.stone||0xc4c9bd);
    const openAmount=when=>{
      if(when==='westLatched')return s.westLatched?1:0;
      if(when==='westGate')return s.westLatched?1:s.prism==='west'?Math.max(0,Math.min(1,(tide-1.75)/.25)):0;
      if(when==='eastGate')return s.eastLatched?1:s.prism==='east'?Math.max(0,Math.min(1,(.25-tide)/.25)):0;
      if(when==='crownGate')return s.westLatched&&s.eastLatched&&s.prism==='crown'?1:0;
      return 0;
    };
    for(const g of gateMeshes){
      const amount=openAmount(g.id);g.open=amount>.999;g.door.position.y=1.48*amount;
      for(const chain of g.chains){const h=2.45-(1.48*amount+1.28);chain.scale.y=Math.max(.01,h);chain.position.y=(2.45+(1.48*amount+1.28))/2;}
      g.gem.material=g.open?cyan:material(p.brass);
    }
    if(foldPath){
      const amount=motion?.kind==='eastLatch'?motion.progress:s.eastLatched?1:0;
      foldPath.group.visible=amount>0;foldPath.group.scale.x=Math.max(.001,amount);
    }
    for(const [kind,h]of Object.entries(latchHandles))h.rotation.y=(kind==='westLatch'?s.westLatched:s.eastLatched)?Math.PI/2:motion?.kind===kind?motion.progress*Math.PI/2:0;
    for(const f of joinFaces){const open=s.view===f.view&&(!f.requires||s[f.requires])&&motion?.kind!=='view';f.object.material[f.face]=open?f.open:f.solid;}
    for(const line of supplyLines)line.material.emissiveIntensity=s.prism===line.channel?.42:.035;
    portalLight.material.opacity=s.prism==='crown'&&s.westLatched&&s.eastLatched?.24+Math.sin(time*1.2)*.035:.05;
    actionAnchors.tide=new THREE.Vector3(.2,liftA.position.y+.7,0);
    actionAnchors.bridge=new THREE.Vector3(4,5.7,-1.6);
    actionAnchors.prism=prism.visible?prism.position.clone().add(new THREE.Vector3(0,.85,0)):socketPoint('west').add(new THREE.Vector3(0,.7,0));
    actionAnchors.westLatch=at('westGateInner').add(new THREE.Vector3(.79,.6,0));
    actionAnchors.eastLatch=at('eastGateInner').add(new THREE.Vector3(.7,.6,-.7));
    for(let i=0;i<waterParts.length;i++)waterParts[i].material.opacity=.24+Math.sin(time*.6+i)*.035;
    root.updateWorldMatrix(true,true);
  }
  const jsonBounds=o=>{const b=new THREE.Box3().setFromObject(o);return{min:b.min.toArray(),max:b.max.toArray()};};
  function inspect(){
    root.updateWorldMatrix(true,true);
    return{
      liftA:{y:liftA.position.y,surface:jsonBounds(liftDeckA.skin),bounds:jsonBounds(liftA)},
      liftB:{y:liftB.position.y,surface:jsonBounds(liftDeckB.skin),bounds:jsonBounds(liftB)},
      rotor:{angle:rotor.rotation.y,surface:jsonBounds(rotorDeck.skin),bounds:jsonBounds(rotorBody),retraction:3*(1-rotorBody.scale.x)},
      prismPosition:prism.position.toArray(),prismVisible:prism.visible,prismBounds:jsonBounds(prism),
      gates:gateMeshes.map(g=>({id:g.id,open:g.open,bounds:jsonBounds(g.door)})),foldVisible:!!foldPath?.group.visible,
      supportBounds:supports.map(jsonBounds),guideBounds:guides.map(jsonBounds),
    };
  }
  const result={update,inspect,actionAnchors,portalLight};
  Object.defineProperty(result,'geometry',{value:{root,surfaces,fixedSolids,movingSolids,supports,guides,liftA,liftB,liftDeckA,liftDeckB,rotor,rotorBody,rotorDeck,pathStrips,joinFaces,prism,socketMeshes,gateMeshes,foldPath},enumerable:false});
  update(latestDefaults);return result;
}
