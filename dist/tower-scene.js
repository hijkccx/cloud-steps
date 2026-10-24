import * as LayoutModule from './tower-layout.js';
import { DECK_PROFILE } from './seam.js';

const LAYOUT=LayoutModule.TOWER_LAYOUT||LayoutModule.LAYOUT||LayoutModule.TOWER;

/** Production geometry for the three-storey optical tower. No game state is
 * changed here: each visible mechanism is a projection of a state snapshot. */
export function buildTower({THREE,scene,palette:p,material,mesh,box,cylinder,torus,sphere,roadSlab,addArch,dot}) {
  const root=new THREE.Group();root.name='folded-light-tower';scene.add(root);
  const surfaces=[],fixedSolids=[],supports=[],movingSolids=[],fixedPlatforms={},actionAnchors={},pathStrips=new Map(),joinFaces=[];
  const low=3.6,high=6.6,cx=10,cz=-2,width=DECK_PROFILE.width;
  const jade=new THREE.MeshStandardMaterial({color:0x78aa9b,emissive:0x78aa9b,emissiveIntensity:.12,roughness:.8});
  const gold=new THREE.MeshStandardMaterial({color:0xc6ad70,emissive:0xbda567,emissiveIntensity:.08,roughness:.7});
  const coral=new THREE.MeshStandardMaterial({color:0xc99987,emissive:0xc99987,emissiveIntensity:0,roughness:.8});
  const slab=(name,w,d,x,y,z,skin=p.pale,body=p.mint,parent=root)=>{
    const deck=roadSlab(w,d,x,y,z,skin,body,parent);deck.skin.userData.walkable=true;
    surfaces.push(deck.skin);if(name)fixedPlatforms[name]=deck;
    if(parent===root)fixedSolids.push(deck.skin,deck.body);else movingSolids.push(deck.skin,deck.body);
    return deck;
  };
  const strip=(a,b,w=.86,parent=root,topColor=p.pale)=>{
    const dx=b.x-a.x,dz=b.z-a.z,len=Math.hypot(dx,dz);
    if(len<.0001)return null;
    const group=new THREE.Group();parent.add(group);group.position.set((a.x+b.x)/2,a.y,(a.z+b.z)/2);group.rotation.y=-Math.atan2(dz,dx);
    const deck=slab(null,len,w,0,0,0,topColor,p.mint,group);
    if(parent===root)fixedSolids.push(deck.skin,deck.body);
    for(const z of [-(w-.025)/2,(w-.025)/2])box(len,.006,.022,0,.003,z,p.brass,group);
    return {group,deck};
  };
  const column=(x,z,top,bottom=-.35,r=.15)=>{
    const h=top-DECK_PROFILE.total-bottom;if(h<=0)return;
    const post=cylinder(r,r*1.15,h,x,bottom+h/2,z,p.ivory,root,24);supports.push(post);
    cylinder(r*1.7,r*1.4,.11,x,bottom+.03,z,p.mint,root,24);
    cylinder(r*1.5,r*1.3,.10,x,top-DECK_PROFILE.total-.05,z,p.pale,root,24);
  };
  const point=id=>{const n=LAYOUT.nodes[id];return n?{x:n.x,y:n.y,z:n.z}:null;};
  const segment=(a,b)=>{const na=point(a),nb=point(b);if(na&&nb){const result=strip(na,nb);pathStrips.set(`${a}|${b}`,result);return result;}};
  const brassLine=(a,b,y)=>{
    const dx=b.x-a.x,dz=b.z-a.z,o=box(Math.hypot(dx,dz),.018,.026,(a.x+b.x)/2,y,(a.z+b.z)/2,p.brass,root);
    o.rotation.y=-Math.atan2(dz,dx);return o;
  };
  const handle=(x,y,z,parent=root,scale=1)=>{
    const h=new THREE.Group();parent.add(h);h.position.set(x,y,z);h.scale.setScalar(scale);
    cylinder(.11,.16,.09,0,.045,0,p.ivory,h,16);cylinder(.035,.05,.35,0,.24,0,p.brass,h,12);
    const wheel=torus(.15,.024,0,.43,0,p.brass,h);wheel.rotation.x=Math.PI/2;
    box(.28,.024,.024,0,.43,0,p.brass,h);return h;
  };
  const observation=(id,number)=>{
    const n=point(id);if(!n)return;
    torus(.28,.010,n.x,n.y+.002,n.z,p.brass,root);
    torus(.19,.009,n.x,n.y+.002,n.z,p.brass,root);
    for(let i=0;i<number;i++)dot(n.x-.09*(number-1)/2+i*.09,n.y-.012,n.z,.025,root,p.teal);
  };

  // Each fixed landing starts at radius 3. Its standing point is farther out,
  // so the moving bridge has an unobstructed circular working area.
  const dockIds=[['lowerE',0,low],['lowerN',1,low],['lowerW',2,low],['lowerS',3,low],['upperE',0,high],['upperN',1,high],['upperW',2,high],['upperS',3,high]];
  for(const [id,d,y]of dockIds){
    const angle=d*Math.PI/2,x=cx+3.7*Math.cos(angle),z=cz-3.7*Math.sin(angle);
    const g=new THREE.Group();root.add(g);g.position.set(x,y,z);g.rotation.y=angle;
    const deck=slab(id,1.4,1.1,0,0,0,p.pale,p.mint,g);fixedSolids.push(deck.skin,deck.body);
    for(const side of [-.51,.51])box(1.36,.006,.024,0,.003,side,p.brass,g);
    observation(id,d%3+1);
  }

  // Layout-owned fixed paths; optical edges deliberately have no world-space
  // plank stretched through empty air. Their two cross-sections meet on screen.
  const staticEdges=LAYOUT.fixedEdges||[];
  for(const [a,b]of staticEdges){
    const na=LAYOUT.nodes[a],nb=LAYOUT.nodes[b];
    if(!na||!nb||na.region==='entry'||nb.region==='entry')continue;
    if(['bridge','ring','lift'].includes(na.kind)||['bridge','ring','lift'].includes(nb.kind))continue;
    if(Math.abs(na.y-nb.y)>.001)continue;
    segment(a,b);
  }
  // The old entry ends at court; this short fixed link joins the new tower.
  segment('court','lowerW');
  // Permanent landings around the lift. The travelling platform is separate.
  slab('lowerLiftDock',1.2,.9,15,low,-2.9);
  slab('upperLiftDock',1.2,.9,15,high,-2.9);
  // A separate side parking bay holds the stone, away from the walking line.
  slab('stoneBay',1.0,.8,15,low,-1.3,p.ivory,p.mint);
  slab('stoneLowerRail',.68,2.05,15.65,low,-2.325,p.pale,p.mint);
  brassLine({x:15.65,z:-1.3},{x:15.65,z:-3.35},low+.014);
  // A small overhead travelling hoist hands the stone to the side tray. Its
  // beam is above both the traveller and the stone, clear of the rotor below.
  box(4.65,.095,.10,13.925,9.24,-2.95,p.brass,root);
  column(16.2,-2.95,9.5,high,.10);
  const trolley=new THREE.Group();root.add(trolley);
  cylinder(.07,.07,.16,0,0,0,p.brass,trolley,12).rotation.z=Math.PI/2;
  const hoistCable=box(.022,.52,.022,0,-.34,0,p.brass,trolley);
  trolley.visible=false;

  // Tall open supports sit beside walking routes. Nothing rises through the
  // lower or upper rotor's swept volume.
  for(const [x,z,top]of [[5.4,-1.25,high],[10,-6.45,high],[10.8,1.8,high],[14.0,-.7,high],[16.3,-2.8,high],[14.6,-9.43,9.6],[15.25,-7.9,9.6]])column(x,z,top);
  for(const [x,z]of [[6.2,-2.68],[13.8,-2.7],[9.2,-5.8],[10.8,1.8]])column(x,z,low,-.4,.13);
  // An open colonnade provides scale while leaving the optical ports visible.
  addArch(5.4,.05,-2.0,1.25,2.95,p.ivory,root,Math.PI/2);
  addArch(15,.05,-2.8,1.3,2.95,p.ivory,root,Math.PI/2);
  addArch(14.6,6.9,-8.8,1.2,2.4,p.ivory,root,Math.PI/2);

  // Concentric bearings and exposed opposite-turn gears explain the linkage.
  const bearings=[];
  for(const y of [low,high]){
    cylinder(.62,.68,.22,cx,y-.11,cz,p.ivory,root,48);
    if(y===low)cylinder(.31,.37,3.15,cx,y-3.15/2-.26,cz,p.ivory,root,32);
    const bearing=new THREE.Group();root.add(bearing);bearing.position.set(cx,y-.32,cz);
    torus(.55,.035,0,0,0,p.brass,bearing);
    for(let i=0;i<16;i++){const a=i*Math.PI/8,o=box(.08,.09,.12,Math.cos(a)*.57,0,-Math.sin(a)*.57,p.brass,bearing);o.rotation.y=a;}
    bearings.push(bearing);
  }
  // Open cross-beams support the upper bearing above head height. A vertical
  // shaft through the lower hub would obstruct a person standing on that hub.
  box(8.9,.12,.15,cx,6.17,cz,p.ivory,root);
  box(.15,.12,8.9,cx,6.17,cz,p.ivory,root);
  const bridges=[];
  function arm(name,y,skin){
    const group=new THREE.Group();root.add(group);group.position.set(cx,y,cz);group.name=`${name}-carrier`;
    const body=new THREE.Group();group.add(body);body.name=`${name}-telescoping-nose`;
    const deck=slab(null,3,width,1.5,0,0,skin,p.teal,body);
    for(const z of [-(width-.025)/2,(width-.025)/2])box(3,.006,.025,1.5,.003,z,p.brass,body);
    for(let x=.8;x<=2.6;x+=.45)dot(x,0,0,.034,body,p.pale);
    for(const x of [.75,1.25,1.75,2.25,2.75])box(.025,.009,width-.08,x,.006,0,p.brass,body);
    cylinder(.15,.18,.13,.35,-.065,.65,p.ivory,group,16);
    const carriedHandle=handle(.35,0,.65,group,.72);
    const o={name,group,body,deck,handle:carriedHandle};bridges.push(o);return o;
  }
  const lower=arm('lower',low,p.mint),upper=arm('upper',high,p.pale);
  handle(5.72,low,-2.42);
  handle(4.75,high,-1.98);
  // The stone rides beside the upper walkway; it never occupies its centre.
  const tray=slab(null,.78,.78,1.6,0,-.95,p.ivory,p.teal,upper.group);
  box(.18,.14,.58,1.6,-.07,-.54,p.brass,upper.group);
  const trayPressure=mesh(new THREE.BoxGeometry(.66,.018,.66),gold,upper.group);trayPressure.position.set(1.6,.009,-.95);
  const receiver=mesh(new THREE.CylinderGeometry(.47,.47,.07,32),gold,root);receiver.position.set(10.95,6.295,-.4);
  cylinder(.11,.15,2.5,10.95,5.01,-.4,p.ivory,root,20);
  // An actual pin in the upper bearing locks its onboard handwheel until the
  // inside door latch has released the shared mechanical safety linkage.
  const pin=box(.12,.15,.32,cx+.49,high+.10,cz-.75,p.coral,root);
  const lockRing=torus(.12,.022,.35,.40,.65,p.brass,upper.group);lockRing.rotation.x=0;
  const lockBar=box(.24,.04,.04,.35,.39,.65,p.coral,upper.group);

  const lift=new THREE.Group();root.add(lift);lift.position.set(15,low,-4);lift.name='tower-lift';
  const liftDeck=slab(null,2.15,1.3,0,0,0,p.ivory,p.teal,lift);
  for(const x of [-1.02,1.02])box(.024,.008,1.22,x,.004,0,p.brass,lift);
  handle(-.83,0,-.3,lift,.68);
  const guides=[];
  for(const x of [14.06,15.94]){
    const guide=box(.065,3.8,.065,x,5.1,-4.84,p.brass,root);guides.push(guide);
    cylinder(.11,.11,.08,x,7.03,-4.84,p.brass,root,16).rotation.x=Math.PI/2;
    box(.025,3.6,.025,x,5.12,-4.84,p.dark,root);
  }
  box(2.0,.10,.12,15,7.08,-4.84,p.ivory,root);
  handle(15.51,low,-2.76,root,.75);handle(15.51,high,-2.76,root,.75);

  const stone=new THREE.Group();root.add(stone);stone.name='tower-stone';
  box(.56,.12,.56,0,.06,0,p.stone,stone);
  box(.39,.40,.34,0,.32,0,p.stone,stone);
  const shoulders=sphere(.245,0,.59,0,0xb9bda8,stone,1);shoulders.scale.set(1,.76,.82);
  const head=sphere(.19,-.012,.81,0,p.ivory,stone,1);head.scale.set(.9,1.1,.95);
  for(const x of [-.066,.066])box(.055,.019,.024,x,.83,.164,p.dark,stone);
  box(.27,.035,.034,0,.45,.19,p.brass,stone);

  // Distinct engraved ports explain which alignments are intentional. There
  // are no full-height posts at a seam, so travellers cannot walk through one.
  const portMarks=[];
  const seamSpecs=[['wPort','sPort',0],['nPort','uwPort',1],['unPort','crown',2]];
  for(const [edge,face,view]of [['lowerW|wPort',0,0],['sPort|sOuter',1,0],['lowerN|nPort',0,1],['uwPort|uwOuter',1,1],['upperN|unPort',0,2],['crown|crown1',1,2]]){
    const path=pathStrips.get(edge);if(!path)continue;
    for(const object of [path.deck.skin,path.deck.body]){
      const solid=object.material,open=solid.clone();open.visible=false;
      object.material=Array(6).fill(solid);joinFaces.push({object,face,view,solid,open});
    }
  }
  for(const [near,far,index]of seamSpecs)for(const id of [near,far]){
    const n=point(id);if(!n)continue;
    const g=new THREE.Group();root.add(g);g.position.set(n.x,n.y+.009,n.z);
    const m=index===0?gold:index===1?jade:coral;
    const alongZ=index===0;
    const line=mesh(new THREE.BoxGeometry(alongZ?.82:.025,.012,alongZ?.025:.82),m,g);
    for(let i=0;i<=index;i++){
      const glyph=mesh(new THREE.OctahedronGeometry(.045,0),m,g);
      glyph.scale.y=.18;glyph.position.set(alongZ?-.16+i*.15:0,-.004,alongZ?0:-.16+i*.15);
    }
    portMarks.push({object:g,index,material:m});
  }

  // A suspended portcullis avoids placing masonry in the corner of the narrow
  // west landing. Its lower edge rises entirely above the traveller's head.
  const outer=point('upperWOuter')||point('uwOuter')||{x:5.4,y:high,z:-2.8};
  const inner=point('upperWInner')||point('uwInner')||{x:5.4,y:high,z:-2};
  const gateX=(outer.x+inner.x)/2,gateZ=(outer.z+inner.z)/2;
  const gate=new THREE.Group();root.add(gate);gate.position.set(gateX,high,gateZ);gate.name='west-powered-door';
  for(const x of [-.36,-.18,0,.18,.36])box(.035,1.28,.07,x,.64,0,p.brass,gate);
  for(const y of [.13,.64,1.2])box(.88,.045,.08,0,y,0,p.brass,gate);
  const doorGem=sphere(.11,0,.84,0,p.teal,gate,1);doorGem.scale.z=.25;
  box(2.4,.14,.24,gateX,high+2.75,gateZ,p.ivory,root);
  for(const x of [gateX-1.12,gateX+1.12]){
    box(.09,2.75,.09,x,high+1.375,gateZ,p.ivory,root);
    cylinder(.095,.12,.10,x,high+.05,gateZ,p.mint,root,16);
  }
  const gateChains=[-.31,.31].map(x=>box(.018,1,.018,gateX+x,high+2.0,gateZ,p.brass,root));
  const latch=box(.32,.055,.075,inner.x-.28,high+.28,inner.z+.27,p.brass,root);
  box(.08,.4,.08,inner.x-.40,high+.20,inner.z+.34,p.ivory,root);
  // Lines run outside the travelled surface and show the common safety pin.
  brassLine({x:inner.x,z:inner.z+.42},{x:6.2,z:inner.z+.42},high+.008);

  // The final step is visibly absent until the inside latch unfolds it. The
  // mechanism shares the west-door linkage; there is no invisible win lock.
  const crown=point('crown1')||{x:14.6,y:9.6,z:-8.8};
  const crownGate=point('crownGate')||{x:15.6,y:9.6,z:-8.8};
  const goal=point('goal')||{x:14.6,y:9.6,z:-6.8};
  const crownPort=point('crown')||{x:13.8,y:9.6,z:-8.8};
  const finalBridge=new THREE.Group();root.add(finalBridge);finalBridge.name='unfolding-crown-walk';
  const finalPath=strip(crown,crownGate,.86,finalBridge,p.mint);
  const finalDeck=finalPath?.deck;
  slab('goalLanding',1.45,1.45,goal.x,goal.y,goal.z,p.pale,p.mint);
  addArch(goal.x,goal.y,goal.z,1.18,1.95,p.ivory,root,Math.PI/2);
  box(.32,.1,1.4,goal.x+.08,goal.y+2.0,goal.z,p.pale,root);
  const portalLight=mesh(new THREE.PlaneGeometry(.94,1.55),new THREE.MeshBasicMaterial({color:0xf9ecc0,transparent:true,opacity:.30,side:THREE.DoubleSide,depthWrite:false}),root);
  portalLight.position.set(goal.x+.05,goal.y+.84,goal.z);portalLight.rotation.y=Math.PI/2;portalLight.castShadow=false;
  torus(.25,.009,goal.x,goal.y+.002,goal.z,p.brass,root);
  const topOrb=sphere(.14,goal.x,goal.y+2.35,goal.z,p.brass,root,1);topOrb.scale.set(.7,1.2,.7);

  // Hanging foliage emphasizes depth without occupying any walking surface.
  for(const [x,y,z]of [[5.88,6.25,-2.9],[10.4,6.1,2.6],[14.5,9.2,-8.95]])for(let i=0;i<4;i++){
    const leaf=sphere(.075,x+Math.sin(i)*.035,y-i*.16,z,p.teal,root,0);leaf.scale.set(.65,1.3,.6);
  }

  const defaultState={q:2,view:0,liftLevel:0,stone:'base',latched:false};
  let latest=defaultState,lastMotion=null;
  const vector=n=>new THREE.Vector3(n.x,n.y,n.z);
  const stateValue=(s,key)=>s[key]??defaultState[key];
  const stonePoint=(s,q=stateValue(s,'q'),liftLevel=stateValue(s,'liftLevel'))=>{
    const location=stateValue(s,'stone');
    if(location==='lift')return new THREE.Vector3(15.65,low+3*liftLevel,-4.0);
    if(location==='arm'){
      const a=-q*Math.PI/2,x=1.6,z=-.95;
      return new THREE.Vector3(cx+x*Math.cos(a)+z*Math.sin(a),high,cz-x*Math.sin(a)+z*Math.cos(a));
    }
    return new THREE.Vector3(15,low,-1.3);
  };
  function interpolatedQ(s,motion){
    const q=stateValue(s,'q');if(motion?.kind!=='rings')return q;
    const from=stateValue(motion.from,'q'),to=Number(motion.to);
    let diff=((to-from+6)%4)-2;if(diff===-2)diff=2;
    return from+diff*motion.progress;
  }
  function update(s=defaultState,motion=null,time=0){
    latest=s;lastMotion=motion;
    const q=interpolatedQ(s,motion),t=motion?.progress??0;
    const shrink=motion?.kind==='rings'?.24*Math.sin(Math.PI*t):0;
    lower.group.rotation.y=q*Math.PI/2;upper.group.rotation.y=-q*Math.PI/2;
    lower.body.scale.x=upper.body.scale.x=(3-shrink)/3;
    bearings[0].rotation.y=q*Math.PI/2;bearings[1].rotation.y=-q*Math.PI/2;
    let level=stateValue(s,'liftLevel');
    if(motion?.kind==='lift')level=stateValue(motion.from,'liftLevel')+(Number(motion.to)-stateValue(motion.from,'liftLevel'))*t;
    lift.position.y=low+3*level;
    const stoneLocation=stateValue(s,'stone');
    if(motion?.kind==='stone'){
      const a=stonePoint(motion.from),b=stonePoint({...motion.from,stone:motion.to},q,level);
      // Transfers follow the brass rail, outside the traveller's centreline.
      let route;
      if(motion.to==='arm'||motion.from.stone==='arm'){
        const liftP=new THREE.Vector3(15.65,high,-4),armP=stonePoint({...s,stone:'arm'},0,1);
        const liftRaised=liftP.clone().add(new THREE.Vector3(0,1.1,0)),turn=new THREE.Vector3(15.65,high+1.1,-2.95),armRaised=armP.clone().add(new THREE.Vector3(0,1.1,0));
        route=motion.to==='arm'?[a,liftRaised,turn,armRaised,armP]:[a,armRaised,turn,liftRaised,liftP];
      }else route=[a,new THREE.Vector3(15.65,low,-1.3),b];
      const lengths=route.slice(1).map((v,i)=>v.distanceTo(route[i])),total=lengths.reduce((a,b)=>a+b,0);let d=t*total,index=0;
      while(index<lengths.length-1&&d>lengths[index])d-=lengths[index++];
      stone.position.lerpVectors(route[index],route[index+1],lengths[index]===0?1:d/lengths[index]);
    }else stone.position.copy(stonePoint(s,q,level));
    trolley.visible=motion?.kind==='stone'&&(motion.to==='arm'||motion.from.stone==='arm');
    trolley.position.set(stone.position.x,9.24,stone.position.z);
    const cableTop=9.21,cableBottom=stone.position.y+.94,cableLength=Math.max(.05,cableTop-cableBottom);
    hoistCable.scale.y=cableLength/.52;hoistCable.position.y=(cableTop+cableBottom)/2-9.24;
    const powered=stoneLocation==='arm'&&Math.abs(((q%4)+4)%4-1)<.001;
    const latched=!!s.latched,gateOpen=latched||powered;
    gate.position.y=high+(gateOpen?1.47:0);
    for(const chain of gateChains){const bottom=gate.position.y+1.20,top=high+2.68;chain.position.y=(bottom+top)/2;chain.scale.y=Math.max(.01,top-bottom);}
    if(motion?.kind==='latch'){
      latch.rotation.y=t*Math.PI/2;pin.position.z=cz-.75-.6*t;
    }else {latch.rotation.y=latched?Math.PI/2:0;pin.position.z=cz-.75-(latched?.6:0);}
    lockBar.visible=lockRing.visible=!latched;
    pin.visible=!latched;
    finalBridge.visible=latched;
    if(finalPath&&motion?.kind==='latch'){finalBridge.visible=true;finalPath.group.scale.x=Math.max(.01,t);}
    else if(finalPath)finalPath.group.scale.x=1;
    jade.emissiveIntensity=powered?.40:.08;gold.emissiveIntensity=powered?.32:.08;
    doorGem.material=gateOpen?jade:material(p.stone);
    portalLight.material.opacity=latched?.25+Math.sin(time*1.3)*.04:.055;
    for(const mark of portMarks)mark.object.visible=true;
    for(const face of joinFaces)face.object.material[face.face]=s.view===face.view?face.open:face.solid;
    actionAnchors.rings=new THREE.Vector3(5.72,low+.9,-2.42);
    actionAnchors.view=new THREE.Vector3(6.2,low+.8,-2);
    actionAnchors.lift=new THREE.Vector3(15,lift.position.y+.9,-4);
    actionAnchors.stone=stone.position.clone().add(new THREE.Vector3(0,.9,0));
    actionAnchors.latch=new THREE.Vector3(inner.x,high+.8,inner.z);
    root.updateWorldMatrix(true,true);
  }
  const b=o=>new THREE.Box3().setFromObject(o);
  const jsonBounds=o=>{const r=b(o);return{min:r.min.toArray(),max:r.max.toArray()};};
  function inspect(){
    root.updateWorldMatrix(true,true);
    return {
      q:interpolatedQ(latest,lastMotion),liftY:lift.position.y,stonePosition:stone.position.toArray(),stoneBounds:jsonBounds(stone),
      lower:{angle:lower.group.rotation.y,deck:jsonBounds(lower.body),surface:jsonBounds(lower.deck.skin),retraction:3*(1-lower.body.scale.x)},
      upper:{angle:upper.group.rotation.y,deck:jsonBounds(upper.body),surface:jsonBounds(upper.deck.skin),retraction:3*(1-upper.body.scale.x)},
      gateOpen:gate.position.y>high+.9,gateBounds:jsonBounds(gate),pinEngaged:pin.visible,finalWalkVisible:finalBridge.visible,
      liftBounds:jsonBounds(liftDeck.skin),platformBounds:Object.fromEntries(Object.entries(fixedPlatforms).map(([k,d])=>[k,jsonBounds(d.skin)])),
      supportBounds:supports.map(jsonBounds),guideBounds:guides.map(jsonBounds),
      // Mesh references are private to local geometry QA. JSON serialization
      // omits these non-enumerable properties; diagnostics expose bounds only.
    };
  }
  const qa={root,surfaces,fixedSolids,supports,movingSolids,bridges,lift,stone,gate,guides,finalBridge,finalDeck,receiver,stonePoint,pathStrips,joinFaces};
  update(defaultState);
  const result={update,actionAnchors,inspect,portalLight};
  Object.defineProperty(result,'geometry',{value:qa,enumerable:false});
  return result;
}
