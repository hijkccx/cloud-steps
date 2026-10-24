import { DECK_PROFILE } from './seam.js';
export function buildEntry(ctx) {
  const {THREE,scene,pickables,floaters,palette,material,mesh,box,cylinder,torus,sphere,roadSlab,addArch,dot}=ctx;
  let bridge;const bridgeObstacles=[],bridgeDecks=[],joinFaces=[];const seamEnds={};
  function joiningFace(object,index){const solid=object.material,open=solid.clone();open.visible=false;object.material=Array(6).fill(solid);joinFaces.push({object,index,solid,open});}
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
  // This arch is now the entrance to the expanded central courtyard.
  addArch(4.5,3.6,-2,1.3,2.0,palette.ivory,scene,Math.PI/2);
  box(.45,.12,1.47,4.62,5.66,-2,palette.pale);
  const roof = sphere(.20,4.61,5.94,-2,palette.brass,scene,1);roof.scale.set(.45,1,.45);
  cylinder(.34,.39,.06,4.5,3.635,-2,0xc5c399);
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
  return {bridge,bridgeObstacles,bridgeDecks,joinFaces,seamEnds};
}

