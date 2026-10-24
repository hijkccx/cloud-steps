import { LAYOUT } from './puzzle-layout.js';
import { DECK_PROFILE } from './seam.js';

// All walkable tops use the same coordinates as puzzle-layout.js. Decorative
// mechanisms sit beside those routes, and all rail supports stay below decks.
export function buildExpansion({THREE,scene,pickables,palette:p,material,mesh,box,cylinder,torus,sphere,roadSlab,addArch,dot}) {
  const group=new THREE.Group();group.name='echo-courtyard-expansion';scene.add(group);
  const fixedPlatforms={},supports=[],rails=[],actionAnchors={};
  const emissive=(color)=>new THREE.MeshStandardMaterial({color,emissive:color,emissiveIntensity:.08,roughness:.75});
  const gold=emissive(0xc8ae65),jade=emissive(0x6eaa9a),sunMat=emissive(0xf2cf79),moonMat=emissive(0x9bcbbb);
  const slab=(name,w,d,x,top,z,skin=p.pale,body=p.mint,parent=group)=>{
    const deck=roadSlab(w,d,x,top,z,skin,body,parent);if(name)fixedPlatforms[name]=deck;return deck;
  };
  const column=(x,z,top,r=.18)=>{
    const bottom=.45,height=top-DECK_PROFILE.total-bottom;
    const object=cylinder(r,r*1.22,height,x,bottom+height/2,z,p.ivory,group,24);
    supports.push(object);cylinder(r*1.65,r*1.35,.13,x,bottom-.035,z,p.mint,group,24);
    cylinder(r*1.45,r*1.35,.12,x,top-DECK_PROFILE.total-.06,z,p.pale,group,24);
  };
  const strip=(a,b,width,mat,y,parent=group)=>{
    const dx=b.x-a.x,dz=b.z-a.z;
    const object=mesh(new THREE.BoxGeometry(Math.hypot(dx,dz),.013,width),mat,parent);
    object.position.set((a.x+b.x)/2,y,(a.z+b.z)/2);object.rotation.y=-Math.atan2(dz,dx);return object;
  };
  const wire=(points,mat)=>{for(let i=1;i<points.length;i++)strip(points[i-1],points[i],.032,mat,3.615);};
  const sign=(text,x,y,z,color='#75877a',scale=1)=>{
    const canvas=document.createElement('canvas');canvas.width=256;canvas.height=96;
    const ctx=canvas.getContext('2d');ctx.fillStyle='rgba(246,240,221,.94)';ctx.fillRect(2,2,252,92);
    ctx.strokeStyle='rgba(156,151,120,.45)';ctx.lineWidth=3;ctx.strokeRect(3,3,250,90);
    ctx.fillStyle=color;ctx.font='500 47px "Microsoft YaHei",sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(text,128,49);
    const texture=new THREE.CanvasTexture(canvas);texture.colorSpace=THREE.SRGBColorSpace;
    const object=mesh(new THREE.PlaneGeometry(.82*scale,.3075*scale),new THREE.MeshBasicMaterial({map:texture,transparent:true,side:THREE.DoubleSide,depthWrite:false}),group);
    object.position.set(x,y,z);object.rotation.y=Math.PI/4;object.castShadow=false;return object;
  };
  const control=(kind,id,offset)=>{
    const n=LAYOUT.nodes[id],handle=new THREE.Group();group.add(handle);handle.position.set(n.x+offset.x,n.y,n.z+offset.z);
    cylinder(.14,.2,.12,0,.06,0,p.ivory,handle,16);
    cylinder(.04,.055,.43,0,.28,0,p.brass,handle,12);
    const wheel=torus(.17,.026,0,.52,0,p.brass,handle);wheel.rotation.x=Math.PI/2;
    box(.33,.027,.027,0,.52,0,p.brass,handle);
    const picker=mesh(new THREE.SphereGeometry(.30,12,8),new THREE.MeshBasicMaterial({transparent:true,opacity:0,depthWrite:false}),handle);
    picker.position.y=.43;picker.userData.action=kind;picker.castShadow=picker.receiveShadow=false;pickables.push(picker);
    actionAnchors[kind]=new THREE.Vector3(n.x,n.y+.96,n.z);
    return handle;
  };

  // The court extends the existing upper walk. Insets are flush with its top.
  slab('courtLink',2.15,1.12,5.625,3.6,-2);
  slab('courtyard',3.95,7.45,7.55,3.6,-1.425);
  slab('liftDock',1.3,.8,8,3.6,-4.95);
  slab('frontLink',3.0,1.15,9.5,3.6,1.8);
  slab('westDock',2.0,5.2,11,3.6,3.8);
  slab('islandDock',2.6,5.2,16.5,3.6,7.8);
  slab('eastDock',5.4,1.3,23.7,3.6,9.8);
  // Four separate plinths keep the moving spans clear of masonry.
  for(const [x,z] of [[6.0,-3.6],[6.0,1.5],[9.1,-3.6],[9.1,1.5],[10.7,1.7],[10.7,5.9],[16.5,5.7],[16.5,9.9],[22.4,9.8],[25.7,9.8]])column(x,z,3.6);
  for(const [x,z]of [[6.0,-3.6],[9.1,1.5],[10.7,5.9],[16.5,9.9],[25.7,9.8]]){
    const base=box(.9,.13,.95,x,.3,z,p.ivory,group);base.rotation.y=.08;
  }
  addArch(6.0,.65,-2.9,1.45,2.65,p.ivory,group,Math.PI/2);
  addArch(10.7,.65,3.2,1.45,2.65,p.ivory,group,Math.PI/2);
  addArch(16.5,.65,7.2,1.45,2.65,p.ivory,group,Math.PI/2);

  // Pressure plates and a rail-mounted weathered statue.
  const stone=new THREE.Group();group.add(stone);
  box(.59,.13,.59,0,.065,0,p.stone,stone);
  box(.43,.48,.36,0,.37,0,p.stone,stone).rotation.z=.035;
  const shoulders=sphere(.28,0,.64,0,0xb9bda8,stone,0);shoulders.scale.set(1,.77,.72);
  const head=sphere(.21,-.014,.89,0,p.ivory,stone,1);head.scale.set(.91,1.1,.95);
  box(.08,.025,.03,-.085,.91,.181,0x7e9386,stone);
  box(.07,.025,.03,.068,.91,.181,0x7e9386,stone);
  box(.035,.14,.035,.12,.38,.187,0xa6aa98,stone).rotation.z=.28;
  const aSlot=LAYOUT.stoneSlots[0],bSlot=LAYOUT.stoneSlots[2];
  for(const z of [-4.29,-3.91])strip({x:aSlot.x-.3,z},{x:bSlot.x+.3,z},.026,material(p.brass),3.615);
  const plates=LAYOUT.stoneSlots.map((s,i)=>{
    const plate=mesh(new THREE.BoxGeometry(.69,.025,.69),i===0?gold:i===2?jade:material(0xcac8b1),group);
    plate.position.set(s.x,3.602,s.z);return plate;
  });
  sign('A',aSlot.x,3.95,-4.58,'#a88c4e',.7);sign('B',bSlot.x,3.95,-4.58,'#5e9382',.7);
  wire([{x:aSlot.x,z:-4.1},{x:aSlot.x,z:-4.95},{x:7.55,z:-4.95},{x:7.55,z:-5.3}],gold);
  wire([{x:bSlot.x,z:-4.1},{x:9.27,z:-4.1},{x:9.27,z:1.4},{x:10.3,z:1.4},{x:10.3,z:3.35}],jade);
  control('statue','statueControl',{x:-.43,z:.02});

  // Lift: the platform's top is exactly 3.6 or 6.2. Rails lie outside its
  // 1.3 x 1.3 travel column; the upper dock starts at its right-hand edge.
  const lift=new THREE.Group();group.add(lift);lift.position.set(8,3.6,-6);
  const liftDeck=slab(null,1.3,1.3,0,0,0,p.pale,p.teal,lift);
  for(const x of [-.59,.59])box(.025,.006,1.2,x,.003,0,p.brass,lift);
  const liftHandle=control('lift','lift',{x:-.42,z:-.35});
  for(const x of [7.24,8.76]){
    box(.075,3.3,.075,x,4.86,-6.76,p.brass,group);
    cylinder(.125,.125,.07,x,6.51,-6.76,p.brass,group,16).rotation.x=Math.PI/2;
    box(.032,3.0,.032,x,4.92,-6.76,p.dark,group);
  }
  box(1.67,.1,.13,8,6.61,-6.76,p.ivory,group);
  slab('upperDock',4.3,1.3,10.8,6.2,-6);
  for(const x of [9.5,12.4])column(x,-6.1,6.2,.18);
  sign('升降台',7.1,4.35,-5.05,'#a58c58',.8);

  // A continuous, engraved stairway has the very same top profile as every
  // shortcut edge. Characters can therefore interpolate without floating.
  const shortcut=new THREE.Group();group.add(shortcut);
  const ramp=(a,b)=>{
    const width=.96,dx=b.x-a.x,dz=b.z-a.z,len=Math.hypot(dx,dz),side=new THREE.Vector3(-dz/len,0,dx/len).multiplyScalar(width/2);
    const top=[new THREE.Vector3(a.x,a.y,a.z).add(side),new THREE.Vector3(a.x,a.y,a.z).sub(side),new THREE.Vector3(b.x,b.y,b.z).sub(side),new THREE.Vector3(b.x,b.y,b.z).add(side)];
    const points=[...top,...top.map(v=>v.clone().add(new THREE.Vector3(0,-.20,0)))];
    const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(points.flatMap(v=>[v.x,v.y,v.z]),3));
    geo.setIndex([0,2,1,0,3,2,4,5,6,4,6,7,0,1,5,0,5,4,1,2,6,1,6,5,2,3,7,2,7,6,3,0,4,3,4,7]);geo.computeVertexNormals();
    mesh(geo,material(p.pale),shortcut);
    for(let i=1;i<6;i++){
      const t=i/6,v=new THREE.Vector3(a.x+(b.x-a.x)*t,a.y+(b.y-a.y)*t+.005,a.z+(b.z-a.z)*t);
      const line=mesh(new THREE.BoxGeometry(width,.007,.018),material(0xd6cdb5),shortcut);
      line.position.copy(v);line.rotation.y=Math.atan2(-dx,dz);
    }
  };
  for(const [ai,bi]of LAYOUT.shortcutEdges)ramp(LAYOUT.nodes[ai],LAYOUT.nodes[bi]);
  const stairNodes=['stairTop','stair1','stair2','stair3','stairFoot'];
  for(const id of stairNodes){const n=LAYOUT.nodes[id];cylinder(.085,.12,n.y-.55,n.x,(n.y-.55)/2+.35,n.z,p.ivory,shortcut,16);}
  // Front foot extends only toward the plaza; it cannot intrude into the
  // first slider's movement envelope at z >= 1.3.

  // Rail bridges stop flush at x=12/15.2 and x=17.8/21. Both banks expose the
  // complete three-position mechanism, with low rails and lane numerals.
  function slider(name,start,end,lanes,initialZ){
    const object=new THREE.Group();group.add(object);object.position.set((start+end)/2,3.6,initialZ);
    const deck=slab(null,end-start,1,0,0,0,p.mint,p.teal,object);
    for(const z of [-.465,.465])box(end-start-.06,.006,.025,0,.003,z,p.brass,object);
    for(let x=-1.2;x<=1.2;x+=.6)dot(x,0,0,.038,object,0xe7e0b8);
    // A low end gate makes a disconnected span readable even when another
    // platform happens to overlap it in the isometric projection. Its posts
    // sit beyond the final standing node, leaving that node fully accessible.
    const barrier=new THREE.Group();barrier.name=`${name}-end-gate`;object.add(barrier);
    barrier.position.x=(end-start)/2-.02;
    for(const z of [-.435,.435])box(.045,.28,.035,0,.14,z,p.brass,barrier);
    box(.04,.055,.9,0,.245,0,p.brass,barrier);
    box(.046,.032,.48,.003,.246,0,p.coral,barrier);
    for(const x of [start+.2,end-.2]){
      const rail=box(.065,.07,lanes[2]-lanes[0]+1.1,x,3.18,(lanes[0]+lanes[2])/2,p.brass,group);rails.push(rail);
      for(const z of [lanes[0]-.55,lanes[2]+.55]){
        const post=cylinder(.055,.08,2.5,x,1.87,z,p.ivory,group,12);supports.push(post);
        cylinder(.13,.13,.08,x,.6,z,p.mint,group,12);
      }
      for(const z of [-.35,.35]){
        const wheel=cylinder(.085,.085,.08,x-(start+end)/2,-.335,z,p.brass,object,12);wheel.rotation.z=Math.PI/2;
      }
    }
    for(let i=0;i<3;i++){
      dot(start-.17,3.6,lanes[i],.055,group,0xc2b383);
      // Subtle dock ticks remain visible even while the span is elsewhere.
      box(.18,.006,.035,start-.1,3.605,lanes[i]-.30,p.brass,group);
      sign(['I','II','III'][i],start-.52,3.89,lanes[i]+.31,'#8c9a85',.43);
    }
    return {name,object,deck,lanes,barrier};
  }
  const slide1=slider('slide1',12,15.2,LAYOUT.slide1Lanes,LAYOUT.slide1Lanes[0]);
  const slide2=slider('slide2',17.8,21,LAYOUT.slide2Lanes,LAYOUT.slide2Lanes[0]);
  control('slide1','westControl',{x:.05,z:.43});
  control('slide2','islandControl',{x:-.12,z:.43});
  sign('回廊 I',10.6,4.64,4.3,'#6b8d7b',.8);
  sign('回廊 II',16.1,4.64,8.35,'#6b8d7b',.8);

  function rune(id,color,isMoon){
    const n=LAYOUT.nodes[id],r=new THREE.Group();group.add(r);r.position.set(n.x,n.y,n.z);
    torus(.24,.018,0,.015,0,color,r);
    const glyph=isMoon?mesh(new THREE.TorusGeometry(.18,.048,8,32,Math.PI*1.56),moonMat,r):mesh(new THREE.OctahedronGeometry(.20,0),sunMat,r);
    glyph.position.y=.65;glyph.rotation.set(.12,.35,isMoon?.6:0);
    if(!isMoon)for(let i=0;i<8;i++){
      const a=i*Math.PI/4,pip=sphere(.028,Math.cos(a)*.29,.65+Math.sin(a)*.29,0,color,r,0);pip.castShadow=false;
    }
    const halo=mesh(new THREE.CircleGeometry(.20,32),new THREE.MeshBasicMaterial({color,transparent:true,opacity:.09,depthWrite:false}),r);halo.rotation.x=-Math.PI/2;halo.position.y=.012;halo.castShadow=false;
    return {group:r,glyph,halo};
  }
  const sun=rune('sun',0xe8c66c,false),moon=rune('moon',0x9bcbbb,true);
  sign('日之印',11.4,7.4,-6.35,'#b09655',.72);
  sign('月之印',22.45,4.7,9.25,'#739d92',.72);

  // The final gate has two separate rune sockets and physical sliding leaves.
  addArch(24,3.6,9.8,1.55,2.2,p.ivory,group,Math.PI/2);
  box(.44,.12,1.85,24.15,5.88,9.8,p.pale,group);
  const doorLeaves=[];
  for(const signValue of [-1,1]){
    const leaf=box(.10,1.63,.52,24.08,4.415,9.8+signValue*.26,p.stone,group);
    doorLeaves.push({leaf,signValue});
    box(.12,.03,.48,.07,.645,0,p.brass,leaf);
  }
  const socketMats=[emissive(0xc9b477),emissive(0x8bbbab)];
  socketMats.forEach((mat,i)=>{
    box(.14,.23,.27,24.17,5.72,9.8+(i?-.30:.30),p.brass,group);
    const slot=mesh(new THREE.OctahedronGeometry(.095,0),mat,group);slot.position.set(24.28,5.72,9.8+(i?-.30:.30));
  });
  const portalLight=mesh(new THREE.PlaneGeometry(1.12,1.7),new THREE.MeshBasicMaterial({color:0xf9edbb,transparent:true,opacity:.06,side:THREE.DoubleSide,depthWrite:false}),group);
  portalLight.position.set(24.20,4.48,9.8);portalLight.rotation.y=Math.PI/2;portalLight.castShadow=false;
  torus(.32,.018,25.2,3.61,9.8,p.brass,group);
  sphere(.15,24.15,6.15,9.8,p.brass,group,1).scale.set(.6,1,.6);

  let lastSnapshot=null;
  function value(snapshot,key,animation){
    const current=key==='statue'?snapshot.stoneSlot:key==='lift'?snapshot.liftLevel:snapshot[key];
    if(animation?.kind!==key)return current;
    const old=key==='statue'?animation.from.stoneSlot:key==='lift'?animation.from.liftLevel:animation.from[key];
    return old+(animation.to-old)*animation.progress;
  }
  function update(snapshot,animation=null,time=0){
    lastSnapshot=snapshot;
    const sv=value(snapshot,'statue',animation),left=Math.max(0,Math.min(1,Math.floor(sv))),f=sv-left;
    const a=LAYOUT.stoneSlots[left],b=LAYOUT.stoneSlots[left+1];
    stone.position.set(a.x+(b.x-a.x)*f,a.y,a.z+(b.z-a.z)*f);
    const liftY=3.6+2.6*value(snapshot,'lift',animation);lift.position.y=liftY;
    liftHandle.position.y=liftY;actionAnchors.lift.y=liftY+.96;
    for(const s of [slide1,slide2]){
      const v=value(snapshot,s.name,animation),i=Math.max(0,Math.min(1,Math.floor(v))),t=v-i;
      s.object.position.z=s.lanes[i]+(s.lanes[i+1]-s.lanes[i])*t;
      s.barrier.visible=snapshot[s.name]!==s.lanes.length-1||animation?.kind===s.name||snapshot.mechanism?.kind===s.name;
    }
    const activeA=snapshot.stoneSlot===0,activeB=snapshot.stoneSlot===2;
    gold.emissiveIntensity=activeA?.48:.015;jade.emissiveIntensity=activeB?.48:.015;
    plates[0].scale.y=activeA?.4:1;plates[2].scale.y=activeB?.4:1;
    const hasSun=!!snapshot.runes?.sun,hasMoon=!!snapshot.runes?.moon;
    sun.group.visible=!hasSun;moon.group.visible=!hasMoon;
    sun.glyph.rotation.y=time*.6;moon.glyph.rotation.y=-time*.35;
    shortcut.visible=!!snapshot.shortcut;
    socketMats[0].emissiveIntensity=hasSun?.8:.015;socketMats[1].emissiveIntensity=hasMoon?.8:.015;
    const open=hasSun&&hasMoon;
    for(const {leaf,signValue}of doorLeaves)leaf.position.z=9.8+signValue*(open?.93:.26);
    portalLight.material.opacity=open?.27+.06*Math.sin(time*1.5):.045;
  }
  const bounds=object=>{
    object.updateWorldMatrix(true,true);const b=new THREE.Box3().setFromObject(object);
    return {min:{x:b.min.x,y:b.min.y,z:b.min.z},max:{x:b.max.x,y:b.max.y,z:b.max.z}};
  };
  function inspect(){
    const platformBounds=Object.fromEntries(Object.entries(fixedPlatforms).map(([name,d])=>[name,bounds(d.skin)]));
    const s1=bounds(slide1.deck.skin),s2=bounds(slide2.deck.skin),lb=bounds(liftDeck.skin);
    return {platformBounds,slide1:{bounds:s1,z:slide1.object.position.z,blocked:slide1.barrier.visible},slide2:{bounds:s2,z:slide2.object.position.z,blocked:slide2.barrier.visible},
      sliderZ:[slide1.object.position.z,slide2.object.position.z],liftY:lb.max.y,liftBounds:lb,
      stonePosition:{x:stone.position.x,y:stone.position.y,z:stone.position.z},
      supportBounds:supports.map(bounds),railBounds:rails.map(bounds),shortcutVisible:shortcut.visible,
      gateOpen:!!lastSnapshot?.runes?.sun&&!!lastSnapshot?.runes?.moon};
  }
  update({stoneSlot:1,liftLevel:0,slide1:0,slide2:0,runes:{sun:false,moon:false},shortcut:false});
  return {update,actionAnchors,portalLight,inspect};
}
