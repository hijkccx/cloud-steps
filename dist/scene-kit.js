import { DECK_PROFILE } from './seam.js';

export function createSceneKit(THREE,scene,customPalette={}){
const palette={ivory:0xe9e3d3,pale:0xf6f1e5,mint:0x92b6b4,teal:0x5a9095,coral:0xc99788,brass:0xb7a477,stone:0xc4c9bd,dark:0x537a7e,blue:0xa8c6cc,...customPalette};
const materials={};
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

function dot(x,y,z,radius=.06,parent=scene,color=0xd7cbaa){return cylinder(radius,radius,.012,x,y+.014,z,color,parent,16);}
return {THREE,scene,palette,material,mesh,box,cylinder,torus,sphere,roadSlab,addArch,dot};
}

export function createTraveller(kit){
const {THREE,scene,palette,material,mesh,box,cylinder,sphere}=kit;
const character=new THREE.Group();scene.add(character);
const cloak=mesh(new THREE.ConeGeometry(.23,.46,9),material(0x6b9385),character);cloak.position.y=.36;
const shoulder=sphere(.22,0,.57,0,0x75998b,character,2);shoulder.scale.y=.68;
sphere(.215,0,.79,0,0x709789,character,2);
const face=sphere(.155,0,.79,.125,0xf2d9bb,character,2);face.scale.set(1,1,.62);
for(const x of[-.05,.05])sphere(.012,x,.80,.225,0x58736a,character,1);
const scarf=box(.09,.24,.03,-.19,.5,.10,palette.coral,character);scarf.rotation.z=-.2;
character.userData.legs=[];
for(const x of[-.085,.085])character.userData.legs.push(cylinder(.047,.055,.19,x,.11,0,0x466c63,character,10));
cylinder(.025,.025,.22,.25,.44,.08,palette.brass,character,8);
sphere(.065,.25,.34,.08,0xefc98c,character,1).material=material(0xe7c38a,{emissive:0xf1bd69,emissiveIntensity:.35});
const prism=mesh(new THREE.OctahedronGeometry(.115),material(0x88d8df,{emissive:0x6fc9db,emissiveIntensity:.6}),character);prism.position.set(.33,.54,.08);prism.visible=false;
character.traverse(o=>{if(o.isMesh)o.castShadow=false;});
const contactShadow=mesh(new THREE.CircleGeometry(.22,32),new THREE.MeshBasicMaterial({color:0x456d70,transparent:true,opacity:.13,depthWrite:false,side:THREE.DoubleSide}));contactShadow.rotation.x=-Math.PI/2;contactShadow.castShadow=false;contactShadow.renderOrder=1;
const halo=mesh(new THREE.RingGeometry(.25,.29,48),new THREE.MeshBasicMaterial({color:0x92b8bb,transparent:true,opacity:.65,side:THREE.DoubleSide,depthWrite:false}));halo.rotation.x=-Math.PI/2;halo.castShadow=false;halo.visible=false;
return {character,contactShadow,halo,prism};
}
