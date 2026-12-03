import { createTraveller } from './scene-kit.js';
import { MIRROR, bridgePose, nodePosition, seamIsOpen, slabExtension } from './mirror-state.js';

const palette = {
  jade: 0xb5dbcc, mint: 0xa0ccc1, dark: 0x315553, band: 0x547b72,
  copper: 0xddab6d, brass: 0xa8845b, amber: 0xffce82, moon: 0x99eee2,
};
const edgeId = (a, b) => [a, b].sort().join('|');
const width = MIRROR.bridge.width;

export function buildMirrorScene(kit) {
  const { THREE, scene, material, mesh, box, cylinder, torus, roadSlab, addArch } = kit;
  const root = new THREE.Group();
  root.name = 'shadow-mirror-court';
  scene.add(root);
  const vector = ({ x, y, z }) => new THREE.Vector3(x, y, z);
  const point = id => vector(nodePosition(id));
  const up = new THREE.Vector3(0, 1, 0);
  const fixed = [];
  const walkable = [];
  const paths = new Map();
  const caps = [];

  function groupAt(position, parent = root) {
    const group = new THREE.Group();
    group.position.copy(position);
    parent.add(group);
    return group;
  }

  function orient(group, direction) {
    const tangent = direction.clone().normalize();
    const side = tangent.clone().cross(up).normalize();
    const normal = side.clone().cross(tangent).normalize();
    group.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(tangent, normal, side));
  }

  function slab(name, length, depth, parent, moving = false, color = palette.jade) {
    const deck = roadSlab(length, depth, 0, 0, 0, color, palette.dark, parent);
    deck.skin.name = name + '-surface';
    deck.body.name = name + '-support';
    walkable.push(deck.skin);
    if (!moving) fixed.push(deck.skin, deck.body);
    for (const side of [-1, 1]) {
      box(length, .008, .018, 0, -.002, side * (depth / 2 - .034), palette.copper, parent);
      box(length, .031, .012, 0, -.144, side * depth / 2, palette.band, parent);
    }
    return deck;
  }

  function bridgeStrip(a, b, name, { moving = false, color, parent = root } = {}) {
    const group = groupAt(a.clone().lerp(b, .5), parent);
    group.name = name;
    orient(group, b.clone().sub(a));
    const length = a.distanceTo(b);
    const deck = slab(name, length, width, group, moving, color);
    return { group, deck, length };
  }

  function glow(color, intensity = .6) {
    return material(color, { emissive: color, emissiveIntensity: intensity, roughness: .55 });
  }

  function lightMesh(geometry, color, parent, intensity = .6) {
    const light = mesh(geometry, glow(color, intensity), parent);
    light.castShadow = false;
    light.userData.nonSolid = true;
    return light;
  }

  function rail(a, b, radius, color, parent = root) {
    const segment = b.clone().sub(a);
    const strut = cylinder(radius, radius, segment.length(), 0, 0, 0, color, parent, 10);
    strut.position.copy(a).lerp(b, .5);
    strut.quaternion.setFromUnitVectors(up, segment.normalize());
    return strut;
  }

  const fixedEdges = MIRROR.fixedEdges;
  const junctions = new Set();
  const neighbors = new Map();
  for (const [a, b] of fixedEdges) {
    if (!neighbors.has(a)) neighbors.set(a, []);
    if (!neighbors.has(b)) neighbors.set(b, []);
    neighbors.get(a).push(b);
    neighbors.get(b).push(a);
  }
  for (const [id, adjacent] of neighbors) {
    const p = point(id);
    const directions = adjacent.map(node => point(node).sub(p).normalize());
    const turns = directions.some(direction => Math.abs(direction.dot(directions[0])) < .1);
    if (!turns || directions.some(direction => Math.abs(direction.y) > .001)) continue;
    junctions.add(id);
    const plate = groupAt(p);
    slab(id + '-corner', width, width, plate);
    const corner = torus(.323, .012, 0, .006, 0, palette.brass, plate);
    corner.castShadow = false;
  }
  const terminalExtension = { start: .54, centerDock: .2, highDock: .2, goalDock: .2, goal: .63 };
  for (const [a, b] of fixedEdges) {
    const from = point(a), to = point(b);
    const direction = to.clone().sub(from).normalize();
    from.addScaledVector(direction, (junctions.has(a) ? width / 2 : 0) - (terminalExtension[a] || 0));
    to.addScaledVector(direction, (terminalExtension[b] || 0) - (junctions.has(b) ? width / 2 : 0));
    const path = bridgeStrip(from, to, a + '-' + b);
    paths.set(edgeId(a, b), { ...path, a, b });
  }

  const slabs = new Map();
  const sunPose = { mirror: 1 };
  for (const spec of MIRROR.slabs) {
    const from = vector(nodePosition(spec.from, sunPose));
    const toId = spec.from === spec.a ? spec.b : spec.a;
    const to = vector(nodePosition(toId, sunPose));
    const path = bridgeStrip(from, to, spec.id, { moving: true, color: palette.mint });
    path.a = spec.from;
    path.b = toId;
    const dir = to.clone().sub(from).normalize();
    const grooves = Math.max(2, Math.floor(path.length / .26));
    for (let i = 0; i < grooves; i++) {
      box(.027, .008, width * .66, -path.length / 2 + path.length * (i + .5) / grooves, .004, 0, palette.brass, path.group);
    }
    slabs.set(spec.id, { ...path, from, dir, spec, extension: 0 });
    paths.set(edgeId(spec.a, spec.b), path);
  }

  const rotor = groupAt(vector(MIRROR.bridge.pivot));
  rotor.name = 'shared-mirror-bridge';
  const rotorDeck = slab('shared-mirror-bridge', MIRROR.bridge.halfLength * 2, width, rotor, true, palette.mint);
  const slidingDeckParts = rotor.children.slice();
  const rotunda = groupAt(vector(MIRROR.bridge.pivot));
  const shaft = cylinder(.23, .34, 1.72, 0, -1.11, 0, palette.band, rotunda, 24);
  shaft.name = 'mirror-axle';
  cylinder(.34, .35, .067, 0, -.264, 0, palette.copper, rotunda, 32);
  cylinder(.52, .57, .11, 0, -1.949, 0, palette.dark, rotunda, 24);
  torus(.4, .019, 0, -.326, 0, palette.brass, rotunda);
  const movingFace = groupAt(new THREE.Vector3(0, 1.42, .61), rotor);
  const lensBorder = box(.92, .78, .11, 0, 0, 0, palette.copper, movingFace);
  lensBorder.rotation.z = Math.PI / 4;
  const lens = box(.78, .65, .118, 0, 0, 0, palette.moon, movingFace);
  lens.material = material(0xa1cdc7, { roughness: .22, metalness: .45 });
  lens.rotation.z = Math.PI / 4;
  const lensPlate = lightMesh(new THREE.BoxGeometry(.64, .51, .129), palette.moon, movingFace, .31);
  lensPlate.rotation.z = Math.PI / 4;
  const mirrorArm = rail(new THREE.Vector3(0, -1.27, 0), new THREE.Vector3(0, -.46, .23), .035, palette.brass, movingFace);
  mirrorArm.userData.nonSolid = true;
  for (const x of [-1.55, -1.2, 1.2, 1.55]) {
    slidingDeckParts.push(box(.032, .006, width * .63, x, .003, 0, palette.copper, rotor));
  }
  const deckOffsets = slidingDeckParts.map(object => object.position.x);

  function capMaterial(object, index) {
    const filled = object.material;
    const hidden = filled.clone();
    hidden.visible = false;
    object.material = Array(6).fill(filled);
    return { object, index, filled, hidden };
  }

  for (const [index, seam] of MIRROR.illusions.entries()) {
    const color = [palette.moon, palette.amber, 0xffe4a1][index];
    for (const [end, bank] of [[seam.a, seam.aBank], [seam.b, seam.bBank]]) {
      const path = paths.get(edgeId(end, bank));
      if (!path) throw new Error('Missing mirror scene seam bank ' + end);
      const endSign = path.a === end ? -1 : 1;
      const lip = groupAt(new THREE.Vector3(path.length / 2 * endSign, .008, 0), path.group);
      const stamp = mesh(new THREE.TorusGeometry(.323, .017, 8, 36, Math.PI), material(palette.copper), lip);
      stamp.rotation.x = Math.PI / 2;
      stamp.rotation.z = endSign * Math.PI / 2;
      stamp.castShadow = false;
      for (let i = 0; i <= index; i++) {
        const strip = box(.046, .009, .52 - .07 * i, endSign * (-.38 - .068 * i), .002, 0, palette.copper, lip);
        strip.castShadow = false;
      }
      const lanterns = [-1, 1].map(side => {
        const lamp = lightMesh(new THREE.OctahedronGeometry(.076), color, lip, .7);
        lamp.position.set(endSign * -.135, .09, side * .387);
        return lamp;
      });
      const capIndex = endSign === 1 ? 0 : 1;
      caps.push({ end, seam, lanterns, surfaces: [capMaterial(path.deck.skin, capIndex), capMaterial(path.deck.body, capIndex)] });
    }
  }

  const pads = ['moonPad', 'sunPad'].map((id, i) => {
    const at = point(id);
    const plate = groupAt(at);
    const disk = cylinder(.345, .35, .013, 0, .006, 0, palette.band, plate, 48);
    disk.name = id + '-pressure-plate';
    disk.userData.nonSolid = true;
    const color = i ? palette.amber : palette.moon;
    const ring = torus(.268, .018, 0, .022, 0, palette.copper, plate);
    ring.castShadow = false;
    const center = lightMesh(new THREE.CircleGeometry(i ? .12 : .15, 32), color, plate, .4);
    center.rotation.x = -Math.PI / 2;
    center.position.y = .026;
    if (!i) {
      const crescent = cylinder(.129, .129, .002, -.057, .027, .015, palette.band, plate, 40);
      crescent.castShadow = false;
      crescent.userData.nonSolid = true;
    } else {
      for (let spoke = 0; spoke < 8; spoke++) {
        const angle = spoke * Math.PI / 4;
        const ray = box(.053, .006, .014, Math.cos(angle) * .181, .022, Math.sin(angle) * .181, palette.copper, plate);
        ray.rotation.y = -angle;
      }
    }
    const jewel = lightMesh(new THREE.OctahedronGeometry(.119), color, plate);
    jewel.position.set(i ? .41 : -.42, .15, i ? -.35 : .35);
    return { id, disk, color, jewel, center, ring };
  });

  const echoParts = createTraveller(kit);
  const ghost = echoParts.character;
  ghost.name = 'held-shadow';
  scene.remove(echoParts.contactShadow, echoParts.halo);
  echoParts.contactShadow.geometry.dispose();
  echoParts.halo.geometry.dispose();
  echoParts.contactShadow.material.dispose();
  echoParts.halo.material.dispose();
  root.add(ghost);
  const ghostMaterials = [];
  ghost.traverse(object => {
    if (!object.isMesh) return;
    object.material = new THREE.MeshBasicMaterial({ color: ghostMaterials.length % 3 ? 0x76e3d7 : 0x256b6b,
      transparent: true, opacity: .6, depthWrite: false });
    object.receiveShadow = false;
    object.userData.nonSolid = true;
    ghostMaterials.push(object.material);
  });
  ghost.scale.setScalar(.81);

  function wheel(id, offset, color) {
    const at = point(id).add(offset);
    const station = groupAt(at);
    cylinder(.078, .114, .54, 0, .15, 0, palette.band, station, 20);
    cylinder(.144, .159, .054, 0, -.135, 0, palette.copper, station, 20);
    const handle = torus(.203, .023, 0, .452, 0, palette.copper, station);
    const actuator = lightMesh(new THREE.OctahedronGeometry(.079), color, station);
    actuator.position.y = .454;
    const mark = box(.25, .022, .026, 0, .455, 0, palette.copper, station);
    return { handle, mark, actuator };
  }
  const controls = [wheel('centerWheel', new THREE.Vector3(0, 0, -.59), palette.moon),
    wheel('highWheel', new THREE.Vector3(-.59, 0, 0), palette.amber)];

  function pillar(id, foot, height, radius = .25) {
    const p = point(id);
    const column = groupAt(new THREE.Vector3(p.x, foot, p.z));
    const solid = cylinder(radius, radius * 1.12, height, 0, height / 2, 0, palette.band, column, 12);
    solid.name = id + '-column';
    cylinder(radius * 1.36, radius * 1.37, .08, 0, .048, 0, palette.dark, column, 12);
    cylinder(radius * 1.36, radius * 1.21, .12, 0, height - .032, 0, palette.copper, column, 12);
    for (const x of [-1, 1]) {
      box(.024, height * .81, .044, x * radius * 1.016, height * .49, 0, palette.brass, column);
    }
    return column;
  }

  // The architecture drops away from the deck ends. Every apparent crossing can be
  // inspected without surrounding columns hiding the interruption in either road.
  for (const [id, radius] of [['start', .24], ['moonPad', .29], ['centerWheel', .31], ['sunPad', .34],
    ['sunRampTop', .21], ['sunTurn', .24], ['highWheel', .29], ['exitNear', .19], ['goal', .31]]) {
    const p = point(id);
    const foot = id === 'exitNear' ? -.45 : -.62;
    pillar(id, foot, p.y - foot - .263, radius);
  }

  const entry = point('start');
  addArch(entry.x, entry.y, entry.z + .36, 1.35, 1.66, palette.jade, root);
  const finish = point('goal');
  box(1.41, .2, .83, finish.x, finish.y - .159, finish.z + .23, palette.band, root);
  const portalAt = finish.clone().add(new THREE.Vector3(0, 0, .19));
  addArch(portalAt.x, portalAt.y, portalAt.z, 1.36, 1.97, palette.jade, root);
  const portalFrame = addArch(portalAt.x, portalAt.y + .056, portalAt.z + .282, 1.157, 1.82, palette.copper, root);
  portalFrame.castShadow = false;
  const portalDisk = new THREE.Shape();
  portalDisk.moveTo(-.422, 0);
  portalDisk.lineTo(-.422, 1.188);
  portalDisk.absarc(0, 1.188, .422, Math.PI, 0, true);
  portalDisk.lineTo(.422, 0);
  portalDisk.closePath();
  const gateMaterial = new THREE.MeshBasicMaterial({ color: 0xffcc79, transparent: true,
    opacity: .08, depthWrite: false, side: THREE.DoubleSide });
  const gate = mesh(new THREE.ShapeGeometry(portalDisk, 30), gateMaterial, root);
  gate.position.copy(portalAt).add(new THREE.Vector3(0, .021, .088));
  gate.name = 'exit-light';
  gate.castShadow = false;
  gate.userData.nonSolid = true;

  const beamLens = groupAt(vector(MIRROR.bridge.pivot).add(new THREE.Vector3(0, 3.26, 0)));
  const beamCrystal = lightMesh(new THREE.OctahedronGeometry(.19), 0xffe9ae, beamLens, .7);
  const beamMaterial = new THREE.MeshBasicMaterial({ color: 0xffd98c, transparent: true,
    opacity: .51, depthWrite: false });
  const beams = Array.from({ length: 2 }, () => {
    const beam = mesh(new THREE.CylinderGeometry(.026, .014, 1, 10), beamMaterial, root);
    beam.castShadow = false;
    beam.userData.nonSolid = true;
    return beam;
  });
  function aimRay(ray, from, to) {
    const axis = to.clone().sub(from);
    ray.position.copy(from).lerp(to, .5);
    ray.scale.y = axis.length();
    ray.quaternion.setFromUnitVectors(up, axis.normalize());
  }

  // A shallow bronze-edged reflecting basin and a few inset water rings ground
  // the architecture while leaving its cantilevered routes visibly separated.
  const basin = groupAt(new THREE.Vector3(-1.16, -.72, -.49));
  const base = cylinder(6.8, 6.515, .19, 0, -.12, 0, palette.dark, basin, 8);
  base.rotation.y = Math.PI / 8;
  const rim = cylinder(6.76, 6.76, .036, 0, -.008, 0, palette.brass, basin, 8);
  rim.rotation.y = Math.PI / 8;
  const pool = cylinder(6.57, 6.57, .025, 0, .012, 0, 0x214e51, basin, 8);
  pool.rotation.y = Math.PI / 8;
  pool.material = material(0x346160, { metalness: .13, roughness: .32 });
  const ripples = [];
  for (const [x, z, band] of [[2.23, -2.7, .8], [-3.2, 2.7, 1.08], [3.12, 2.4, .68], [-2.2, -.6, .45]]) {
    for (const scale of [1, 1.24]) {
      const ring = torus(band * scale, .006, x, .03, z, palette.mint, basin);
      ring.material = new THREE.MeshBasicMaterial({ color: 0xa1c6b9, transparent: true, depthWrite: false, opacity: .23 });
      ring.castShadow = false;
      ripples.push(ring);
    }
  }
  for (const [x, z, scale] of [[-4.98, 2.6, .72], [-.64, -5.4, .5], [4.35, -2.25, .58], [2.06, 5.38, .65]]) {
    const islet = groupAt(new THREE.Vector3(x, .025, z), basin);
    const octagon = cylinder(.36, .39, .055, 0, .029, 0, palette.dark, islet, 8);
    octagon.receiveShadow = true;
    for (const [radius, height, dx, dz] of [[.11, .53, -.08, 0], [.07, .37, .09, .07]]) {
      const finial = mesh(new THREE.OctahedronGeometry(radius, 0), material(palette.copper), islet);
      finial.scale.y = height / radius / 2;
      finial.position.set(dx, height / 2, dz);
    }
    islet.scale.setScalar(scale);
  }

  let latestState, latestMotion, latestGhost, latestBridge, goalLit;
  function update(state = { mirror: 0, shadow: 0, view: 0 }, motion = null, time = 0) {
    latestState = state;
    latestMotion = motion;
    latestBridge = bridgePose(state, motion);
    rotor.rotation.y = -latestBridge.angle;
    const armScale = latestBridge.halfLength / MIRROR.bridge.halfLength;
    // The lens mount stays fixed to the axle. Only the telescoping deck and its
    // trim shorten during the pivot sweep.
    for (const [index, object] of slidingDeckParts.entries()) {
      object.scale.x = armScale;
      object.position.x = deckOffsets[index] * armScale;
    }
    for (const item of slabs.values()) {
      item.extension = slabExtension(item.spec, state, motion);
      item.group.visible = item.extension > .0001;
      item.group.scale.x = item.extension;
      item.group.position.copy(item.from).addScaledVector(item.dir, item.extension * item.length / 2);
    }

    let shadow = state.shadow;
    let opacity = .68;
    if (motion?.kind === 'shadow') {
      const t = motion.progress;
      shadow = t < .5 ? (motion.from?.shadow ?? state.shadow) : motion.to;
      opacity *= Math.abs(1 - t * 2);
    }
    const pad = pads[shadow - 1];
    latestGhost = pad?.id ?? null;
    ghost.visible = !!pad && opacity > .005;
    if (pad) {
      ghost.position.copy(point(pad.id)).add(new THREE.Vector3(0, .022, .238));
      ghost.rotation.y = pad.id === 'moonPad' ? -.4 : 1.25;
      for (const ghostMaterial of ghostMaterials) ghostMaterial.opacity = opacity;
    }
    for (const [i, pressure] of pads.entries()) {
      const active = i + 1 === shadow;
      pressure.center.scale.setScalar(active ? 1 : .76);
      pressure.jewel.scale.setScalar(active ? 1 + Math.sin(time * 2.6) * .08 : .52);
      pressure.disk.material = active ? glow(pressure.color, .14) : material(palette.band);
      pressure.ring.material = active ? glow(pressure.color, .42) : material(palette.copper);
      pressure.jewel.rotation.y = time * .78 + i;
    }
    for (const { mark, actuator } of controls) {
      mark.rotation.y = -latestBridge.angle;
      actuator.rotation.y = time * .42;
    }

    for (const { seam, lanterns, surfaces } of caps) {
      const aligned = !motion && seamIsOpen(seam, state);
      for (const cap of surfaces) cap.object.material[cap.index] = aligned ? cap.hidden : cap.filled;
      for (const lamp of lanterns) lamp.scale.setScalar(aligned ? 1.2 : .55);
    }
    goalLit = state.shadow === 2 && state.mirror === 2 &&
      motion?.kind !== 'mirror' && motion?.kind !== 'shadow';
    gateMaterial.opacity = goalLit ? .58 + Math.sin(time * 2.15) * .07 : .075;
    beamCrystal.rotation.y = time * .47;
    beamCrystal.scale.setScalar(goalLit ? 1.12 : .70);
    for (const beam of beams) beam.visible = goalLit;
    root.updateWorldMatrix(true, true);
    if (goalLit) {
      const reflection = movingFace.getWorldPosition(new THREE.Vector3());
      aimRay(beams[0], beamLens.position, reflection);
      aimRay(beams[1], reflection, portalAt.clone().add(new THREE.Vector3(0, 1.47, .28)));
    }
    for (const [i, ring] of ripples.entries()) {
      ring.material.opacity = .22 + Math.sin(time * .7 + i) * .07;
    }
    root.updateWorldMatrix(true, true);
  }

  function inspect() {
    return {
      shadow: { value: latestState.shadow, pad: latestGhost, visible: ghost.visible, position: ghost.position.clone() },
      bridge: { ...latestBridge, deckMatrix: rotorDeck.skin.matrixWorld.toArray() },
      slabs: Object.fromEntries([...slabs].map(([id, item]) => [id, {
        extension: item.extension, open: !latestMotion && item.extension > .999, deckMatrix: item.deck.skin.matrixWorld.toArray(),
      }])),
      seamCaps: caps.map(({ seam, end, surfaces }) => ({ id: seam.id, end, hidden: !surfaces[0].object.material[surfaces[0].index].visible })),
      goalLit,
    };
  }

  update();
  return { update, inspect, walkableMeshes: walkable,
    geometry: { root, fixed, paths, caps, slabs, rotor: { group: rotor, deck: rotorDeck }, ghost, beams, gate } };
}


