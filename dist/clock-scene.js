import * as T from './vendor/three.module.js';
import {createSceneKit,createTraveller} from './scene-kit.js';
import {built,powered,seams,goal} from './clock-state.js';
import {points,roads,H,spiral} from './clock-layout.js';

const V=a=>new T.Vector3(...a), PI=Math.PI;
const stone=0xfff1ce, sand=0xe1b577, deep=0x315b64, sea=0x478e87, mint=0x94d6b2,
  gold=0xe6a53e, light=0xffed93, coral=0xd46448, ink=0x243545, wood=0x916258;
const mixes=[[stone,0xcddafa],[sand,0x8581b3],[deep,0x323060],[sea,0x5957a1],[mint,0x81c6e5],
  [gold,0xffad61],[wood,0x615390],[coral,0xe777ac],[0xb4cf74,0x9a77c9],[0x679e68,0x5568b5]];

export function clockCity(scene){
  const kit=createSceneKit(T,scene);
  const {mesh,material,box,cylinder:cyl,sphere,torus,addArch}=kit;
  const group=(p=[0,0,0],parent=scene)=>{
    const g=new T.Group();g.position.set(...p);parent.add(g);return g;
  };
  const glow=material(light,{emissive:0xffaa38,emissiveIntensity:.85});
  function gem(x,y,z,r,parent){
    const o=mesh(new T.OctahedronGeometry(r),glow,parent);o.position.set(x,y,z);o.scale.y=1.55;return o;
  }
  function gear(x,y,z,r,parent,vertical=false){
    const g=group([x,y,z],parent);
    if(vertical)g.rotation.x=PI/2;
    torus(r,.13*r,0,0,0,gold,g);
    cyl(.23*r,.23*r,.24*r,0,0,0,sand,g,12);
    for(let i=0;i<12;i++){
      const a=i*PI/6;
      box(.2*r,.19*r,.24*r,Math.sin(a)*r*1.15,0,Math.cos(a)*r*1.15,gold,g).rotation.y=a;
      if(i<3)box(.1*r,.12*r,2*r,0,0,0,gold,g).rotation.y=a;
    }
    return g;
  }
  const hands=[];
  function dial(x,y,z,r,parent){
    const d=group([x,y,z],parent);d.rotation.x=PI/2;
    cyl(r,r,.11,0,0,0,deep,d);
    torus(r,.05,0,.065,0,gold,d);
    for(let i=0;i<12;i++){
      const a=i*PI/6;
      box(.04,.04,i%3?.1:.19,Math.sin(a)*r*.78,.07,Math.cos(a)*r*.78,stone,d).rotation.y=a;
    }
    const h=group([0,.11,0],d);
    box(.05,.04,r*.83,0,0,-r*.32,light,h);
    box(r*.52,.04,.065,-r*.26,0,0,gold,h).rotation.y=-.44;
    cyl(.08,.08,.06,0,.04,0,gold,h);hands.push(h);
  }
  function dome(x,y,z,r,parent){
    const d=group([x,y,z],parent);
    cyl(r,r,.16,0,0,0,gold,d);
    mesh(new T.SphereGeometry(r,24,12,0,2*PI,0,PI/2),material(sea),d);
    for(let i=0;i<4;i++){
      const rib=mesh(new T.TorusGeometry(r,.018,5,24,PI),material(gold),d);
      rib.rotation.y=i*PI/4;
    }
    cyl(.016,.08,.6,0,r+.21,0,gold,d);gem(0,r+.5,0,.09,d);
    return d;
  }
  const decks=[], taps=[];
  function pick(o,tag){o.userData.place=tag;taps.push(o);return o;}
  function pad(id,r,depth){
    const g=group(points[id]);
    if(id==='M')g.rotation.x=PI;
    pick(cyl(r,r,.19,0,-.095,0,stone,g,32),id);
    cyl(r*.99,r*.89,.24,0,-.31,0,gold,g);
    cyl(r*.88,r*.84,.22,0,-.54,0,sea,g);
    torus(r*.82,.022,0,.006,0,sand,g);
    if(depth){
      const shaft=group([0,-.65,0],g);
      cyl(.78*r,.64*r,depth,0,-depth/2,0,stone,shaft,12);
      for(let i=0;i<8;i++){
        const a=i*PI/4;
        const panel=group([Math.sin(a)*r*.71,-depth*.47,Math.cos(a)*r*.71],shaft);
        panel.rotation.y=a;
        box(.32*r,depth*.81,.15,0,0,0,sea,panel);
        box(.045,depth*.68,.16,0,.02,.01,gold,panel);
      }
      cyl(.75*r,.76*r,.18,0,-depth,0,gold,shaft,12);
      cyl(.76*r,.22,1.15,0,-depth-.65,0,deep,shaft,12);
      gem(0,-depth-1.5,0,.24,shaft);
    }
    return g;
  }
  const bases={}, beacons={}, towers={};
  for(const id of Object.keys(points)){
    const big='ABC'.includes(id);
    const r=id==='B'?1.57:big?1.46:id==='U'?1.26:id==='M'?.94:1.16;
    const g=bases[id]=pad(id,r,big?3.65:'GMU'.includes(id)?0:2.1);
    if(big){
      const t=towers[id]=group([id==='A'?-1.04:id==='C'?.86:-.95,.01,-.91],g);
      cyl(.39,.46,1.46,0,.73,0,stone,t,10);
      dial(0,1.02,.37,.37,t);
      dome(0,1.48,0,.51,t);
      beacons[id]=gem(0,2.64,0,.18,t);
      pick(t.children[0],id);
      if(id!=='B')dial(0,-1.85,1.05,.68,g);
    }
    if('TSG'.includes(id)){
      const h=group([-.56,0,-.28],g);
      cyl(.08,.18,.74,0,.37,0,deep,h);
      torus(.27,.055,0,.76,0,gold,h).rotation.x=PI*.32;
      gem(0,.78,0,.12,h);
    }
  }
  const spire=group([3.6,-.44,-7.98]);
  box(2,4.45,1,0,1.94,0,stone,spire);
  for(const x of [-.85,.85])box(.22,4.6,1.24,x,1.95,0,sea,spire);
  box(2.32,.26,1.45,0,4.16,0,gold,spire);
  dial(0,4.96,.3,.82,spire);dome(0,5.65,0,.73,spire);
  const statue=group([-.55,0,-.33],bases.N);
  cyl(.28,.42,.93,0,.465,0,sea,statue,8);
  sphere(.34,0,1.16,0,deep,statue,1);torus(.5,.045,0,1.18,0,gold,statue).rotation.x=PI/2;
  gem(.32,1.05,.25,.12,statue);
  const mirror=group([.56,.61,0],bases.M);
  torus(.5,.066,0,0,0,gold,mirror).rotation.x=PI/2;
  cyl(.46,.46,.08,0,0,0,mint,mirror,24).rotation.x=PI/2;
  const gate=bases.X;
  addArch(.18,0,0,1.8,2.3,stone,gate,PI/2);
  addArch(.11,0,0,1.65,2.18,gold,gate,PI/2);
  const prize=gem(.27,1,0,.29,gate);
  gem(.27,2.62,0,.18,gate);
  const wheel=gear(1,-.96,.24,1.14,bases.S,true);
  const escapement=gear(0,-.75,0,1.27,bases.G);
  const bell=group([.45,.08,.28],bases.S);
  cyl(.17,.28,.39,0,.58,0,gold,bell);torus(.3,.03,0,.4,0,gold,bell);
  addArch(0,0,0,1,1.1,sea,bell);
  const water=group([.55,-.4,.28],bases.S);
  for(let i=0;i<5;i++)box(.1,3+i*.26,.08,.14*i,-1.82,0,i%2?mint:0x82dced,water);
  const eye=group([0,5.8,-3.25]);
  const iris=sphere(.45,0,0,0,stone,eye);
  sphere(.27,0,0,.37,ink,eye);gem(0,0,.63,.12,eye);
  torus(.78,.058,0,0,0,gold,eye).rotation.x=PI/2;
  torus(.9,.027,0,0,0,sand,eye).rotation.x=PI*.22;
  for(const d of [-1,1])for(let j=0;j<3;j++)
    box(.79-j*.14,.135,.15,d*(1.02-j*.12),.22-j*.17,0,j===1?gold:stone,eye).rotation.z=d*.28;
  const gazeLine=mesh(new T.CylinderGeometry(.012,.028,1,6),new T.MeshBasicMaterial({color:0xffb754,opacity:.48,transparent:true,depthWrite:false}));
  const bridgeGroups={}, guides=[];
  const up=new T.Vector3(0,1,0);
  function slab(a,b,normal,edge,parent,color=stone,w=1.15,rails=true){
    const dir=b.clone().sub(a), len=dir.length();
    const g=group(a.clone().lerp(b,.5).toArray(),parent);
    dir.normalize();
    g.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(dir,normal,dir.clone().cross(normal)));
    const surface=pick(box(len+.0001,.14,w,0,-.07,0,color,g),edge);
    decks.push(surface);
    box(len,.18,w*.95,0,-.23,0,deep,g);
    if(rails){
      for(const side of [-1,1])box(len,.024,.038,0,.006,side*(w*.5-.085),gold,g);
      for(let i=.32;i<len;i+=.54)cyl(.044,.044,.013,i-len*.5,.012,0,sand,g,8);
    }
    return g;
  }
  const arms=[0,H].map((y,i)=>{
    const pivot=group([0,y,0]);
    const arm=group([0,0,0],pivot);
    slab(new T.Vector3(-1,0,0),new T.Vector3(i?-4.15:-4.4,0,0),up,i?'upper':'lower',arm,mint);
    const end=group([i?-4.15:-4.4,0,0],arm);
    for(const z of [-.45,.45])gem(.08,.07,z,.065,end);
    return {pivot,arm};
  });
  const relay=group([-3.73,.42,0],arms[1].arm);
  torus(.37,.051,0,0,0,gold,relay).rotation.x=PI/2;
  cyl(.32,.32,.07,0,0,0,mint,relay).rotation.x=PI/2;
  const branch=group(), roots=group();
  for(const [edge,line] of Object.entries(roads)){
    if(edge==='BU')continue;
    const parent=bridgeGroups[edge]=group();
    for(let i=1;i<line.length;i++){
      const a=line[i-1],b=line[i],p=V(a.p),q=V(b.p),n=V(a.normal);
      if(b.jump){
        for(const pt of [p,q]){
          const g=group(pt.toArray(),parent);
          const bar=box(.99,.022,.065,0,.018*n.y,0,gold,g);
          if(edge.startsWith('U'))bar.rotation.y=PI/2;
          if(pt===p&&['BN','BS','UG','UX'].includes(edge))bar.userData.arm=true;
          guides.push([edge,bar]);
        }
        continue;
      }
      if(p.equals(q))continue;
      if(edge==='AB')q.x=-4.4;
      if(edge==='BC')p.x=4.4;
      if(['BN','BS','UG','UX'].includes(edge)&&i===1)continue;
      const d=q.clone().sub(p).normalize();
      if(i===1 && edge!=='BC')p.addScaledVector(d,1.15);
      if(i===line.length-1&&edge!=='AB')q.addScaledVector(d,-.78);
      const color=edge==='AT'?wood:edge==='CM'?mint:stone;
      if(n.y)p.y=q.y=p.y-.008*n.y;
      slab(p,q,n,edge,parent,color);
    }
  }
  const stairs=group();
  for(let i=1;i<spiral.length;i++){
    const a=V(spiral[i-1].p), b=V(spiral[i].p);
    const d=b.clone().sub(a).normalize();
    const g=slab(a,b,d.clone().cross(up).cross(d).normalize(),'BU',stairs,i%4?sand:gold,.84,false);
    g.scale.x=1.49;
  }
  const center=group([0,0,-.68]);
  cyl(.39,.42,H-.7,0,H/2,0,deep,center);
  const middle=gear(0,2.2,0,.38,center);
  const axle=gear(0,H-.62,0,1.24);
  const baseGear=gear(0,-.61,0,1.53);
  const pine=(p,r,parent)=>{
    const g=group(p,parent);
    cyl(.075,.1,.66,0,.33,0,wood,g,8);
    for(let i=0;i<3;i++)cyl(.015,.37-i*.07,.82,0,.85+i*.28,0,i===1?0xb4cf74:0x679e68,g,8);
    g.scale.setScalar(r);
  };
  const tree=group([-.96,0,.12],bases.A);
  cyl(.12,.27,2.4,0,1.2,0,wood,tree,8);
  for(let i=0;i<8;i++){
    const a=2.4*i, r=i===7?0:.75;
    sphere(i===7?1.05:.7,Math.cos(a)*r,i===7?3:2+i*.1,Math.sin(a)*r,i%2?0x679e68:0xb4cf74,tree,1);
  }
  for(let i=0;i<4;i++){
    const o=box(.2,.2,2.6,-7.25+.15*i,2.92,.4,wood,roots);
    o.rotation.x=.6+i*.16;o.rotation.z=i*.33;
  }
  for(let i=0;i<6;i++)sphere(.22,-7.59,-.08,-1.33-i*.43,i%2?mint:0x679e68,branch,1);
  const rubble=group([3.76,0,0]);
  sphere(.73,0,.39,0,wood,rubble,1);
  sphere(.34,.49,.28,.22,sand,rubble,1);
  const ruins=[];
  for(const [id,x,z] of [['A',.43,.98],['C',-.56,.84],['N',.65,0],['S',-.46,.64],['T',.49,-.5]]){
    pine([x,0,z],.55,bases[id]);
    const ruin=group([x,0,z],bases[id]);
    for(let i=0;i<3;i++)box(.24,.29+i*.19,.22,.22*i,.13+i*.09,-.1,sand,ruin).rotation.z=i*.16;
    ruins.push([ruin,bases[id].children.at(-2)]);
  }
  const broken=group();
  for(const x of [-5.7,-5.13,-2.1]){
    box(.52,.31,1.08,x,-.38,0,stone,broken).rotation.z=x*.52;
  }
  const plate=cyl(.48,.51,.15,8.06,.056,.27,gold);
  function beast(big){
    const g=group(),head=group([0,.59,.37],g);
    const body=sphere(.49,0,.44,-.07,sea,g,1);
    body.scale.set(1,.84,1.18);
    sphere(.43,0,0,0,mint,head,2);
    sphere(.29,0,-.04,.22,stone,head,2).scale.z=.64;
    const eyes=[],feet=[];
    for(const side of [-1,1]){
      eyes.push(sphere(.048,.113*side,0,.39,ink,head,1));
      cyl(.012,.115,.31,.26*side,.39,0,gold,head,7).rotation.z=-side*.42;
      for(const z of [-.28,.2])feet.push(cyl(.11,.15,.32,side*.23,.17,z,deep,g,8));
    }
    if(big){
      for(let i=0;i<3;i++)pine([.19,.68,-.37+i*.21],.26+i*.06,g);
      torus(.44,.042,0,.24,-.02,gold,g);
    }else gem(0,.5,0,.113,head);
    g.traverse(o=>{if(o.isMesh)pick(o,'beast');});
    return {g,eyes,head,feet,body};
  }
  const baby=beast(false),adult=beast(true);
  const shell=group([0,0,0]);
  slab(new T.Vector3(1.23,0,0),new T.Vector3(4.4,0,0),up,'BC',shell,sea,1.2);
  for(let i=0;i<5;i++){
    sphere(.64,1.64+i*.57,-.58,0,i%2?sea:deep,shell,1).scale.y=.81;
    box(.09,.026,1.02,1.48+i*.61,.012,0,mint,shell);
  }
  const {character,halo,contactShadow}=createTraveller(kit);
  // Keep the traveller legible in front of the colonnade at optical joins.
  character.traverse(o=>{if(o.isMesh){
    o.material=o.material.clone();o.material.depthTest=true;
    o.layers.set(1);
  }});
  character.scale.setScalar(1.14);
  // Fine architectural inlay and trailing vines break up the repeated towers.
  for(const id of ['A','B','C','N','T','S','X']){
    const g=bases[id],r=id==='B'?1.57:'AC'.includes(id)?1.46:1.16;
    for(const sign of [-1,1]){
      for(let i=0;i<(id==='A'||id==='C'?6:3);i++){
        const a=sign*(.82+.07*Math.sin(i*4));
        sphere(.112-i*.006,Math.sin(a)*r*.84,-.4-i*.205,Math.cos(a)*r*.84,i%2?mint:0x679e68,g,0).scale.y=1.45;
      }
    }
    torus(r*.75,.032,0,-1.05,0,sand,g);
  }
  const dust=new T.BufferGeometry(), verts=[];
  for(let i=0;i<420;i++)verts.push(Math.sin(i*392.2)*16,Math.cos(i*31.3)*10,Math.sin(i*9.3)*14);
  dust.setAttribute('position',new T.Float32BufferAttribute(verts,3));
  const motes=new T.Points(dust,new T.PointsMaterial({color:0xffefb5,size:.055,transparent:true,opacity:.78,depthWrite:false}));
  scene.add(motes);
  for(let i=0;i<36;i++){
    const g=group([Math.sin(i*6.6)*14,-4-Math.cos(i*4.4)*3,Math.cos(i*6.6)*11]);
    sphere(.18+(i%5)*.062,0,0,0,i%3?stone:sand,g,0);
  }
  const paints=mixes.map(([from,to])=>[material(from),new T.Color(from),new T.Color(to)]);
  const sun=new T.DirectionalLight(0xffedc2,1.65);
  sun.position.set(-6,13,7);scene.add(sun);
  const sky=new T.HemisphereLight(0xfff7e3,0xd5bdc3,1.88);scene.add(sky);
  const fill=new T.DirectionalLight(0xaeeafa,.84);
  fill.position.set(4,4,-7);scene.add(fill);
  for(const l of [sun,sky,fill])l.layers.enable(1);
  const dusk=new T.Color(0xa2bdff),day=new T.Color(0xffedc2);
  let oldEra=-1;
  function update(s,t,fx){
    const {night,turn,walk,pose,pet,treeSize,lie,weight,tilt,push,rise}=fx;
    if(night!==oldEra){
      for(const [m,a,b] of paints)m.color.copy(a).lerp(b,night);
      sun.color.copy(day).lerp(dusk,night);
      sky.intensity=1.61-.15*night;oldEra=night;
    }
    for(const [g,p] of ruins){g.visible=s.era===1;p.visible=!s.era;}
    for(const [id,g] of Object.entries(beacons))g.material=powered(s,id)?glow:material(ink);
    hands.forEach((g,i)=>g.rotation.y=-t*(i+1)*.06-night*PI);
    prize.material=goal(s)?glow:material(deep);
    prize.rotation.y=t;prize.position.y=1+.1*Math.sin(t*2);
    spire.rotation.z=(1-tilt)*-.31;
    statue.rotation.y=tilt*PI*.5;
    mirror.rotation.y=s.gaze*PI*.33;
    wheel.rotation.y=s.water?t*.72:0;water.visible=!!s.water;
    bell.rotation.z=s.water?.14*Math.sin(t*2):0;
    escapement.rotation.y=s.gear?t*.6:0;
    for(const [edge,g] of Object.entries(bridgeGroups)){
      g.visible=edge==='AB'?!s.era:edge==='BC'?!!(s.era?s.back||s.press:s.east):edge==='CM'?!!s.era:edge==='AT'?!!built(s,edge):true;
    }
    for(const [edge,o] of guides){
      o.visible=!o.userData.arm||!!built(s,edge);
      o.material=built(s,edge)&&s.view===seams[edge[1]]?glow:material(coral);
    }
    const angle=turn*PI/2;
    arms[0].pivot.rotation.y=-angle;
    arms[1].pivot.rotation.y=angle-PI/2;
    relay.visible=!!s.gear&&s.turn===2;
    relay.rotation.y=s.gaze===1?1.33:.5;
    const shrink=1-.32*Math.abs(Math.sin(angle*2));
    for(const {arm} of arms)arm.scale.x=shrink;
    arms[0].arm.visible=!(s.era&&s.back&&Math.abs(Math.cos(angle)+1)<.18);
    stairs.visible=rise>.05;
    stairs.scale.y=Math.max(.02,rise);
    center.visible=!rise;
    towers.B.scale.setScalar(Math.max(.001,1-rise));
    towers.B.visible=rise<.98;
    axle.visible=!s.water||!s.era;
    middle.rotation.y=baseGear.rotation.y=angle+(s.stop?0:t*.23);
    broken.visible=!!s.era && s.turn!==0;
    tree.visible=treeSize>.015;tree.scale.setScalar(treeSize);
    roots.visible=s.tree===1&&!!s.era;branch.visible=!!built(s,'AT');
    rubble.visible=!!s.era&&push<.99;
    rubble.position.set(3.76,-.6-push*5.8,push*1.26);
    shell.visible=lie>.01;
    shell.scale.y=Math.max(.03,lie);
    shell.position.y=-1.7*(1-lie);
    plate.position.y=.056-weight*.13;
    for(const [i,o] of [baby,adult].entries()){
      const big=i===1;
      o.g.visible=big?night>.01:night<.99;
      if(!o.g.visible)continue;
      const size=big?night*(1.38+lie*.31):.83*(1-night);
      o.g.scale.setScalar(size);
      o.g.position.copy(pet);
      if(big){
        o.g.rotation.y=-.43;
        if(s.kid==='B')o.g.position.lerp(new T.Vector3(1.68,-1.46,.48),lie);
        if(s.kid==='C')o.g.position.lerp(new T.Vector3(8.06,-.04,.27),weight);
      }
      const blink=Math.sin(t*1.73)>.986;
      o.eyes.forEach(e=>e.scale.y=blink?.08:1);
      o.body.scale.y=.84+.035*Math.sin(t*2.7);
      o.head.rotation.y=Math.sin(t*1.6)*.26;
      o.head.position.y=.59+.026*Math.cos(t*2.7);
      o.feet.forEach((f,j)=>f.position.y=.17+(!big&&walk&&s.follow?.09*Math.sin(t*17+j*PI):0));
    }
    eye.position.y=5.8+.14*Math.sin(t*1.8);
    const aimed=V(points[s.gaze===2?'X':s.gaze===1?'G':Math.sin(t*.65)>0?'X':'G']);
    eye.lookAt(aimed);iris.scale.y=Math.cos(t*2)>.99?.15:1;
    gazeLine.position.lerpVectors(eye.position,aimed,.5);
    gazeLine.scale.y=aimed.distanceTo(eye.position);
    gazeLine.quaternion.setFromUnitVectors(up,aimed.sub(eye.position).normalize());
    motes.rotation.y=t*.009;motes.position.y=Math.sin(t*.4)*.32;
    character.position.copy(pose.p);
    character.quaternion.copy(pose.q);
    character.userData.legs.forEach((leg,i)=>leg.position.y=.11+(walk?.09*Math.max(0,Math.sin(t*17+i*PI)):0));
    contactShadow.position.copy(pose.p).addScaledVector(pose.normal,.023);
    contactShadow.quaternion.setFromUnitVectors(new T.Vector3(0,0,1),pose.normal);
    halo.visible=true;halo.material.color.setHex(0xffad47);
    halo.position.copy(contactShadow.position);halo.quaternion.copy(contactShadow.quaternion);
    halo.scale.setScalar(1.39+.14*Math.cos(t*3));
    scene.updateMatrixWorld();
  }
  return {update,taps,decks,bases,arms,character};
}



