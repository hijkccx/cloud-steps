import { STAR, nodePosition, nodeUp } from './star-state.js';
import { DECK_PROFILE } from './seam.js';

const colors = {
  floor: 0xa6a8d9,
  wall: 0x9d99cd,
  roof: 0xbab1e4,
  stone: 0x494464,
  frames: 0x746c9d,
  brass: 0xd4ad73,
  panel: 0xc3a7d5,
  mechanism: 0xcbb7e2,
  glow: 0xffd998,
  shuttle: 0xa6bfd7,
  activeStation: 0xffd493,
};
const width = DECK_PROFILE.width;
const edgeKey = (a, b) => [a, b].sort().join('|');

/**
 * Physical surfaces for chapter three. Walkable decks use the same coordinates
 * as navigation, but scene groups retain their actual mesh transforms during
 * animation so their contacts can be measured independently.
 */
export function buildStar(kit) {
  const { THREE, scene, material, mesh, box, cylinder, torus, roadSlab, addArch } = kit;
  const root = new THREE.Group();
  root.name = 'inverted-star-court';
  scene.add(root);

  const paths = new Map();
  const cabins = {};
  const links = new Map();
  const seamCaps = [];
  const walkable = [];
  const fixed = [];
  const moving = [];
  const ornaments = [];
  const consoleLights = [];
  const vectors = {
    x: new THREE.Vector3(1, 0, 0),
    y: new THREE.Vector3(0, 1, 0),
    z: new THREE.Vector3(0, 0, 1),
  };
  const vector = value => Array.isArray(value)
    ? new THREE.Vector3(...value)
    : new THREE.Vector3(value.x, value.y, value.z);
  const position = (id, state) => vector(nodePosition(id, state));
  const upAt = (id, state) => vector(nodeUp(id, state));

  function faceColor(node) {
    if (node?.face === 'wall') return colors.wall;
    if (node?.face === 'roof' || node?.face === 'ceiling') return colors.roof;
    return colors.floor;
  }

  function orient(group, along, up) {
    const right = along.clone().normalize();
    const sideways = right.clone().cross(up).normalize();
    const normal = sideways.clone().cross(right).normalize();
    group.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(right, normal, sideways));
  }

  function slab(name, length, w, parent, color, isMoving = false) {
    const deck = roadSlab(length, w, 0, 0, 0, color, colors.stone, parent);
    deck.skin.name = name + '-surface';
    deck.body.name = name + '-body';
    deck.skin.userData.walkable = true;
    walkable.push(deck.skin);
    (isMoving ? moving : fixed).push(deck.skin, deck.body);
    for (const z of [-w / 2 + .018, w / 2 - .018]) {
      box(length, .004, .026, 0, -.001, z, colors.brass, parent);
    }
    return deck;
  }

  function strip(a, b, up, name, options = {}) {
    const tangent = b.clone().sub(a);
    const length = tangent.length();
    if (length < 1e-8) return null;
    const group = new THREE.Group();
    group.name = name;
    (options.parent || root).add(group);
    group.position.copy(a).lerp(b, .5);
    orient(group, tangent, up);
    const deck = slab(name, length, options.width ?? width, group, options.color ?? colors.floor, options.moving);
    const item = { group, deck, a: a.clone(), b: b.clone(), length, up: up.clone() };
    if (options.register) paths.set(options.register, item);
    return item;
  }

  function patch(center, up, along, name, color, size = width) {
    const group = new THREE.Group();
    group.name = name;
    root.add(group);
    group.position.copy(center);
    orient(group, along, up);
    slab(name, size, size, group, color);
    return group;
  }

  function beam(a, b, section, color, name = 'frame beam') {
    const d = b.clone().sub(a);
    const beamMesh = box(d.length(), section, section, 0, 0, 0, color, root);
    beamMesh.name = name;
    beamMesh.position.copy(a).lerp(b, .5);
    beamMesh.quaternion.setFromUnitVectors(vectors.x, d.normalize());
    ornaments.push(beamMesh);
    return beamMesh;
  }

  function roundSymbol(parent, p, up, along, color, size = .20) {
    const group = new THREE.Group();
    parent.add(group);
    group.position.copy(p);
    orient(group, along, up);
    const ring = torus(size, .012, 0, .003, 0, color, group);
    ring.castShadow = false;
    const dot = mesh(new THREE.OctahedronGeometry(size * .50, 0), material(color), group);
    dot.scale.y = .07;
    dot.position.y = .005;
    dot.castShadow = false;
    return group;
  }

  function removeCap(path, atA, seam) {
    const index = atA ? 1 : 0;
    const id = atA ? path.startId : path.endId;
    for (const object of [path.deck.skin, path.deck.body]) {
      const visibleMaterial = object.material;
      const hiddenMaterial = visibleMaterial.clone();
      hiddenMaterial.visible = false;
      object.material = Array(6).fill(visibleMaterial);
      seamCaps.push({ object, index, id, seam, visibleMaterial, hiddenMaterial });
    }
  }

  const seamIds = new Set(STAR.illusions.flatMap(seam => [seam.a, seam.b]));
  const sideAttachments = new Set(['wallInEdge', 'wallOutEdge']);
  const fixedEdges = STAR.fixedEdges.map(edge => Array.isArray(edge) ? edge : [edge.a, edge.b]);
  const fixedAdjacency = new Map();
  for (const [a, b] of fixedEdges) {
    if (!fixedAdjacency.has(a)) fixedAdjacency.set(a, []);
    if (!fixedAdjacency.has(b)) fixedAdjacency.set(b, []);
    fixedAdjacency.get(a).push(b);
    fixedAdjacency.get(b).push(a);
  }
  const structureAdjacency = new Map([...fixedAdjacency].map(([id, neighbors]) => [id, [...neighbors]]));
  for (const { a, b } of STAR.towerLinks) {
    if (!structureAdjacency.has(a)) structureAdjacency.set(a, []);
    if (!structureAdjacency.has(b)) structureAdjacency.set(b, []);
    structureAdjacency.get(a).push(b);
    structureAdjacency.get(b).push(a);
  }

  // Interior L and T junctions are one plate instead of overlapping decks.
  // Connectors and optical banks keep their exact terminal cross-sections.
  const junctions = new Map();
  for (const [id, neighbors] of structureAdjacency) {
    if (neighbors.length < 2 || seamIds.has(id) || sideAttachments.has(id)) continue;
    const p = position(id);
    const directions = neighbors.map(other => position(other).sub(p).normalize());
    if (directions.every(direction => Math.abs(direction.dot(directions[0])) > .999)) continue;
    if (neighbors.some(other => position(other).distanceTo(p) <= width / 2)) continue;
    const up = upAt(id);
    junctions.set(id, patch(p, up, directions[0], id + '-turn', faceColor(STAR.nodes[id])));
  }

  for (const [a, b] of fixedEdges) {
    const from = position(a);
    const to = position(b);
    const direction = to.clone().sub(from).normalize();
    if (junctions.has(a)) from.addScaledVector(direction, width / 2);
    if (junctions.has(b)) to.addScaledVector(direction, -width / 2);
    if (a === STAR.start || a === STAR.goal || STAR.nodes[a].kind === 'fold') from.addScaledVector(direction, -.45);
    if (b === STAR.start || b === STAR.goal || STAR.nodes[b].kind === 'fold') to.addScaledVector(direction, .45);
    const path = strip(from, to, upAt(a), a + '-' + b, {
      register: edgeKey(a, b),
      color: faceColor(STAR.nodes[a]),
    });
    if (!path) continue;
    path.startId = a;
    path.endId = b;
  }

  for (const seam of STAR.illusions) {
    for (const [id, bank] of [[seam.a, seam.aBank], [seam.b, seam.bBank]]) {
      const path = paths.get(edgeKey(id, bank));
      if (!path) throw new Error('Missing optical bank for ' + id);
      removeCap(path, path.startId === id, seam);
      const p = position(id).lerp(position(bank), .25);
      const group = roundSymbol(root, p, upAt(id), position(bank).sub(position(id)), 0xd4b7ff, .15);
      for (const x of seam.id === 'exitSeam' ? [-.17, 0, .17] : [-.17, .17]) {
        box(.038, .005, .29, x, .003, 0, colors.brass, group);
      }
      const light = mesh(new THREE.OctahedronGeometry(.07, 0), new THREE.MeshStandardMaterial({
        color: 0xffdda4,
        emissive: 0xf4bc70,
        emissiveIntensity: 1.2,
        roughness: .4,
      }), group);
      light.position.set(0, .076, .43);
      light.castShadow = false;
      consoleLights.push({ object: light, seam });
    }
  }

  for (const rule of STAR.towerLinks) {
    const start = position(rule.a);
    const end = position(rule.b);
    const toEnd = end.clone().sub(start).normalize();
    if (junctions.has(rule.a)) start.addScaledVector(toEnd, width / 2);
    if (junctions.has(rule.b)) end.addScaledVector(toEnd, -width / 2);
    const tangent = end.clone().sub(start);
    const carrier = new THREE.Group();
    root.add(carrier);
    carrier.name = 'tower-' + rule.id;
    carrier.position.copy(start);
    orient(carrier, tangent, upAt(rule.a));
    const length = tangent.length();
    const slabGroup = new THREE.Group();
    carrier.add(slabGroup);
    slabGroup.position.x = length / 2;
    const deck = slab('tower-' + rule.id, length, width, slabGroup, colors.mechanism, true);
    const marks = [];
    for (let step = .17; step < length - .12; step += .31) {
      const mark = box(.11, .006, .43, step - length / 2, .002, 0, colors.brass, slabGroup);
      marks.push(mark);
    }
    links.set(rule.id, { carrier, slabGroup, deck, length, rule, marks, extension: 1 });
  }

  for (const [id, design] of Object.entries(STAR.cabins)) {
    const pivot = vector(design.pivot);
    const zero = { [id]: 0 };
    const rotor = new THREE.Group();
    rotor.name = id + '-pivot';
    rotor.position.copy(pivot);
    root.add(rotor);

    const baseFoot = position(id, zero).sub(pivot);
    const baseUp = upAt(id, zero);
    const deckGroup = new THREE.Group();
    deckGroup.position.copy(baseFoot);
    orient(deckGroup, baseUp.clone().cross(vectors.z), baseUp);
    rotor.add(deckGroup);
    const deck = slab(id, design.length, design.width, deckGroup, colors.mechanism, true);
    roundSymbol(deckGroup, new THREE.Vector3(), vectors.y, vectors.x, colors.brass, .23);
    for (const z of [-.62, .62]) {
      const dx = baseFoot.x * .5;
      const dy = baseFoot.y * .5;
      const arm = box(design.radius + .15, .07, .077, dx, dy, z, colors.brass, rotor);
      arm.name = id + '-radial-arm';
      arm.rotation.z = Math.atan2(baseFoot.y, baseFoot.x);
      const pivotBearing = cylinder(.25, .25, .12, pivot.x, pivot.y, pivot.z + z, colors.frames, root, 24);
      pivotBearing.rotation.x = Math.PI / 2;
      const dial = torus(.184, .023, pivot.x, pivot.y, pivot.z + z * 1.1, colors.brass, root);
      dial.rotation.x = 0;
      dial.rotation.z = .22;
    }

    cabins[id] = { rotor, deckGroup, deck, pivot, baseFoot, design };
  }

  const shuttleDesign = STAR.shuttle;
  const shuttleGroup = new THREE.Group();
  shuttleGroup.name = 'star-rail-shuttle';
  const shuttleUp = upAt('shuttle');
  orient(shuttleGroup, vectors.z, shuttleUp);
  root.add(shuttleGroup);
  const shuttleDeck = slab(
    'star-rail-shuttle', shuttleDesign.length, shuttleDesign.width, shuttleGroup, colors.shuttle, true,
  );
  roundSymbol(shuttleGroup, new THREE.Vector3(), vectors.y, vectors.x, colors.brass, .24);
  for (const x of [-1.15, 1.15]) {
    box(.045, .004, .61, x, .002, 0, colors.stone, shuttleGroup);
  }

  // The running rails sit behind the underside deck, leaving clear headroom.
  // Compact runner blocks move with the deck under both rails.
  for (const railOffset of [-.82, .82]) {
    const z = shuttleDesign.z + railOffset;
    const y = shuttleDesign.y + DECK_PROFILE.total + .09;
    const x0 = shuttleDesign.x - .58;
    const x1 = shuttleDesign.x + 2 * shuttleDesign.spacing + .58;
    beam(new THREE.Vector3(x0, y, z), new THREE.Vector3(x1, y, z), .066, colors.brass, 'star-rail');
    for (const x of [x0, x1]) {
      box(.15, .15, .15, x, y, z, colors.frames, root);
    }
    box(.16, .095, shuttleDesign.width * .68, railOffset, -DECK_PROFILE.total - .037, 0, colors.stone, shuttleGroup);
  }

  const stationLamps = [];
  const stationOn = material(colors.activeStation, { emissive: 0xffb56a, emissiveIntensity: .75 });
  const stationOff = material(0x706c98);
  shuttleDesign.docks.forEach((dock, index) => {
    const end = position(dock);
    const direction = end.z > shuttleDesign.z ? 1 : -1;
    for (let notch = 0; notch <= index; notch++) {
      const x = end.x + (notch - index / 2) * .16;
      box(.054, .007, .13, x, end.y - .003, end.z + direction * .13, colors.brass, root);
    }
    const lamp = mesh(new THREE.OctahedronGeometry(.105, 0), stationOff, root);
    lamp.name = 'star-station-lamp-' + (index + 1);
    lamp.position.set(end.x + .59, end.y + .022, end.z + direction * .13);
    lamp.castShadow = false;
    stationLamps.push(lamp);
  });

  const middleDock = position(STAR.clutchLink.a);
  const middleBank = position(STAR.clutchLink.b);
  const curb = middleDock.clone().lerp(middleBank, .20 / middleDock.distanceTo(middleBank));
  strip(middleDock, curb, shuttleUp, 'middle-station-landing', { color: colors.roof });
  const clutchBridge = strip(middleBank, curb, shuttleUp, 'middle-station-bridge', {
    color: colors.shuttle, moving: true,
  });
  const clutchAnchor = middleBank.clone();
  const clutchDirection = curb.clone().sub(middleBank).normalize();
  // Run the visual linkage outside the carriage envelope, behind the deck.
  const selector = position('clutchWheel');
  const shaftY = shuttleDesign.y + DECK_PROFILE.total + .22;
  const outsideX = selector.x + .61;
  const shaftEndZ = middleBank.z + .34;
  const shaft = beam(
    new THREE.Vector3(outsideX, shaftY, selector.z),
    new THREE.Vector3(outsideX, shaftY, shaftEndZ),
    .042, colors.brass, 'middle-station-linkage',
  );
  const drive = beam(
    new THREE.Vector3(outsideX, shaftY, shaftEndZ),
    new THREE.Vector3(middleBank.x, shaftY, shaftEndZ),
    .042, colors.brass, 'middle-station-drive',
  );

  const panelDesign = STAR.panel;
  const panelPivot = vector(panelDesign.hinge ?? panelDesign.pivot);
  const panelRotor = new THREE.Group();
  panelRotor.name = 'flip-gallery-hinge';
  panelRotor.position.copy(panelPivot);
  root.add(panelRotor);
  const panelLocal = new THREE.Group();
  panelLocal.position.x = panelDesign.length / 2;
  panelRotor.add(panelLocal);
  const panelDeck = slab('flip-gallery', panelDesign.length, panelDesign.width, panelLocal, colors.panel, true);
  let roofCoupler = null;
  if (!paths.has(edgeKey('roofFinalBank', 'panelRoofIn'))) {
    const bank = position('roofFinalBank');
    const hinge = position('panelRoofIn');
    const seat = bank.clone().lerp(hinge, .20 / bank.distanceTo(hinge));
    strip(bank, seat, upAt('roofFinalBank'), 'flip-gallery-hinge-bank', { color: colors.roof });
    roofCoupler = strip(seat, hinge, upAt('roofFinalBank'), 'flip-gallery-coupler', {
      color: colors.mechanism, moving: true,
    });
  }
  for (let x = -panelDesign.length / 2 + .27; x <= panelDesign.length / 2 - .15; x += .43) {
    box(.047, .005, .63, x, .001, 0, colors.brass, panelLocal);
  }
  for (const z of [-.58, .58]) {
    const spindle = cylinder(.14, .20, .14, panelPivot.x, panelPivot.y, panelPivot.z + z, colors.brass, root, 24);
    spindle.rotation.x = Math.PI / 2;
  }

  // Mount the controls beside the ribbon, with the control's upright axis
  // matching the same local gravity as the nearby traveller.
  function lever(id, kind) {
    const p = position(id);
    const up = upAt(id);
    const adjacent = fixedAdjacency.get(id)?.[0];
    const tangent = adjacent ? position(adjacent).sub(p) : new THREE.Vector3(0, 0, 1);
    const sideways = tangent.clone().normalize().cross(up).normalize();
    const group = new THREE.Group();
    group.name = kind + '-control-' + id;
    root.add(group);
    group.position.copy(p).addScaledVector(sideways, .69);
    orient(group, tangent, up);
    box(.37, .26, .37, 0, -.13, 0, colors.stone, group);
    cylinder(.14, .20, .12, 0, .06, 0, colors.frames, group, 16);
    cylinder(.032, .042, .37, 0, .23, 0, colors.brass, group, 16);
    const wheel = torus(.11, .018, 0, .43, 0, colors.brass, group);
    wheel.rotation.x = .93;
    const spark = mesh(new THREE.OctahedronGeometry(.065, 0), material(colors.glow, {
      emissive: colors.glow,
      emissiveIntensity: .65,
    }), group);
    spark.position.set(.01, .47, 0);
    spark.castShadow = false;
    ornaments.push(...group.children);
  }

  for (const id of STAR.controlNodes?.tower ?? []) lever(id, 'tower');
  for (const id of STAR.controlNodes?.panel ?? []) lever(id, 'panel');
  for (const id of STAR.controlNodes?.clutch ?? []) lever(id, 'clutch');
  for (const id of STAR.controlNodes?.view ?? []) {
    const adjacent = fixedAdjacency.get(id)?.[0];
    if (!adjacent) continue;
    const p = position(id);
    const up = upAt(id);
    const heading = position(adjacent).sub(p);
    const inboard = p.clone().addScaledVector(heading.normalize(), .24);
    roundSymbol(root, inboard, up, heading, colors.brass, .17);
  }

  // Open lattice ribs sit beyond the outer decks and leave the three usable
  // faces and the underside of the ceiling visible from below.
  for (const z of [-4.6, 4.6]) {
    beam(new THREE.Vector3(-.66, -.63, z), new THREE.Vector3(-.66, 6.62, z), .16, colors.frames, 'corner-pillar');
    beam(new THREE.Vector3(-.66, -.63, z), new THREE.Vector3(5.7, -.63, z), .16, colors.frames);
    beam(new THREE.Vector3(-.66, 6.62, z), new THREE.Vector3(5.7, 6.62, z), .16, colors.frames);
    for (const y of [-.63, 6.62]) {
      const cap = mesh(new THREE.OctahedronGeometry(.20, 0), material(colors.brass), root);
      cap.position.set(-.66, y, z);
      cap.name = 'corner-cap';
    }
  }
  for (const x of [-.66, 5.7]) {
    beam(new THREE.Vector3(x, -.64, -4.6), new THREE.Vector3(x, -.64, 4.6), .13, colors.frames);
    beam(new THREE.Vector3(x, 6.62, -4.6), new THREE.Vector3(x, 6.62, 4.6), .13, colors.frames);
  }
  // Finials end above the ceiling surfaces and under the floor surfaces.
  for (const [x, y, z] of [[-.66, 6.95, 4.6], [-.66, 6.95, -4.6], [5.7, 6.95, -4.6]]) {
    const star = mesh(new THREE.OctahedronGeometry(.27, 0), material(colors.glow, {
      emissive: 0xc8944a,
      emissiveIntensity: .28,
    }), root);
    star.position.set(x, y, z);
    star.scale.set(.72, 1.5, .72);
  }
  for (const [x, y, z] of [[.95, .95, -3], [.95, 5.05, 3]]) {
    // A second layer of thin support outside the paths suggests a common drive
    // rather than a solid wall behind the silhouette.
    const mount = new THREE.Vector3(-.66, y, z + (z > 0 ? 1 : -1));
    beam(mount, new THREE.Vector3(x, y, mount.z), .066, colors.brass, 'cabin-spindle-support');
  }

  const mainTower = new THREE.Group();
  mainTower.name = 'celestial-transfer-tower';
  mainTower.position.set(2.74, 2.65, -.22);
  root.add(mainTower);
  const towerRings = [];
  for (const y of [-1.35, 0, 1.35]) {
    const ring = torus(.53, .042, 0, y, 0, colors.brass, mainTower);
    const label = mesh(new THREE.OctahedronGeometry(.28, 0), material(colors.panel, {
      emissive: 0xa57bd4,
      emissiveIntensity: .32,
    }), mainTower);
    label.scale.set(.86, 1.38, .86);
    label.position.y = y;
    towerRings.push({ ring, label, y });
  }
  for (const corner of [[-.58, -.56], [-.58, .56], [.58, -.56], [.58, .56]]) {
    const post = box(.055, 3.48, .055, corner[0], 0, corner[1], colors.frames, mainTower);
    post.name = 'transfer-tower-post';
  }
  cylinder(.44, .59, .16, 0, -1.68, 0, colors.stone, mainTower, 24);
  cylinder(.54, .44, .16, 0, 1.68, 0, colors.stone, mainTower, 24);

  const stars = [];
  for (let index = 0; index < 88; index++) {
    // Deterministic decor limited to the outside of the playable cube.
    const a = index * 2.39996323;
    const r = 7.2 + (index % 13) * .23;
    stars.push(1.6 + Math.cos(a) * r, -.8 + ((index * 19) % 81) / 8, Math.sin(a) * r);
  }
  const skyGeometry = new THREE.BufferGeometry();
  skyGeometry.setAttribute('position', new THREE.Float32BufferAttribute(stars, 3));
  const sky = new THREE.Points(skyGeometry, new THREE.PointsMaterial({
    color: 0xb6a9dc,
    size: .046,
    transparent: true,
    opacity: .7,
    depthWrite: false,
  }));
  sky.name = 'exterior-starfield';
  root.add(sky);

  const goalId = STAR.goal;
  const goal = position(goalId);
  const goalUp = upAt(goalId);
  const goalAdjacent = fixedAdjacency.get(goalId)?.[0] ?? STAR.illusions.find(s => s.bBank === goalId)?.b;
  const goalTravel = goalAdjacent ? goal.clone().sub(position(goalAdjacent)).normalize() : new THREE.Vector3(-1, 0, 0);
  const goalFrame = new THREE.Group();
  goalFrame.position.copy(goal).addScaledVector(goalTravel, -.12);
  const goalRight = goalUp.clone().cross(goalTravel).normalize();
  goalFrame.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(goalRight, goalUp, goalTravel));
  root.add(goalFrame);
  const arch = addArch(0, 0, -.12, 1.48, 1.85, colors.frames, goalFrame);
  arch.name = 'underside-goal-arch';
  const fill = mesh(new THREE.PlaneGeometry(.79, 1.28), new THREE.MeshBasicMaterial({
    color: colors.glow,
    transparent: true,
    opacity: .17,
    side: THREE.DoubleSide,
    depthWrite: false,
  }), goalFrame);
  fill.position.y = .80;
  fill.castShadow = false;
  fill.userData.nonSolid = true;
  for (const x of [-.65, .65]) {
    box(.16, .07, .39, x, .05, 0, colors.brass, goalFrame);
    const rim = box(.06, 1.04, .042, x, .65, -.135, colors.brass, goalFrame);
    rim.castShadow = false;
  }
  roundSymbol(root, goal, goalUp, goalTravel, colors.glow, .25);

  let latestState = {};
  let latestMotion = null;
  let railStop = 0;
  let clutchExtension = 0;

  function value(state, motion, key) {
    const start = Number(state[key] ?? 0);
    if (motion?.kind !== key) return start;
    const from = Number(motion.from?.[key] ?? start);
    return from + (Number(motion.to) - from) * motion.progress;
  }

  function update(state = {}, motion = null, seconds = 0) {
    latestState = state;
    latestMotion = motion;
    for (const [id, item] of Object.entries(cabins)) {
      item.rotor.rotation.z = -value(state, motion, id) * Math.PI / 2;
    }
    railStop = value(state, motion, 'rail');
    shuttleGroup.position.copy(position('shuttle', { ...state, rail: railStop }));
    stationLamps.forEach((lamp, index) => {
      lamp.material = Math.abs(railStop - index) < .001 ? stationOn : stationOff;
    });

    clutchExtension = .18 + .82 * value(state, motion, 'clutch');
    clutchBridge.group.scale.x = clutchExtension;
    clutchBridge.group.position.copy(clutchAnchor).addScaledVector(clutchDirection, clutchBridge.length * clutchExtension / 2);
    shaft.material = drive.material = clutchExtension > .99 ? stationOn : material(colors.brass);

    const panelAngle = value(state, motion, 'panel') * Math.PI / 2;
    panelRotor.rotation.z = -Math.PI / 2 - panelAngle;
    // The body is finite thickness. Shorten only enough to clear the receiving
    // ceiling bank during the last moments of the swing, then restore contact.
    const sin = Math.sin(panelAngle);
    const maximumLength = sin > 1e-6
      ? (panelDesign.length - DECK_PROFILE.total * Math.cos(panelAngle)) / sin
      : panelDesign.length;
    const shownLength = Math.min(panelDesign.length, maximumLength);
    panelLocal.scale.x = shownLength / panelDesign.length;
    panelLocal.position.x = shownLength / 2;
    if (roofCoupler) roofCoupler.group.visible = panelAngle > Math.PI / 2 - 1e-7;

    const towerPhase = Number(state.tower ?? 0);
    for (const item of links.values()) {
      let extension = towerPhase === item.rule.phase ? 1 : .20;
      if (motion?.kind === 'tower') {
        const from = Number(motion.from?.tower ?? towerPhase) === item.rule.phase ? 1 : .20;
        const to = Number(motion.to) === item.rule.phase ? 1 : .20;
        // Retract outgoing links first. Extend arriving links in the second
        // half, when the model still keeps the traveller stationary.
        const t = from > to
          ? Math.min(1, motion.progress * 2)
          : Math.max(0, motion.progress * 2 - 1);
        extension = from + (to - from) * t;
      }
      item.extension = extension;
      item.slabGroup.scale.x = extension;
      item.slabGroup.position.x = item.length * extension / 2;
    }
    for (const cap of seamCaps) {
      const joined = motion?.kind !== 'view' && Number(state.view ?? 0) === cap.seam.view;
      cap.object.material[cap.index] = joined ? cap.hiddenMaterial : cap.visibleMaterial;
    }
    for (const glow of consoleLights) {
      const joined = motion?.kind !== 'view' && Number(state.view ?? 0) === glow.seam.view;
      glow.object.scale.setScalar(joined ? 1 : .50);
    }
    for (let index = 0; index < towerRings.length; index++) {
      const { ring, label } = towerRings[index];
      ring.rotation.x = Math.PI / 2 + Math.sin(seconds * .7 + index) * .22;
      ring.rotation.y = index * .57 + seconds * .17;
      label.rotation.y = seconds * .35 + index * .5;
      label.scale.setScalar(index === towerPhase ? 1.30 : .82);
    }
    sky.material.opacity = .65 + Math.sin(seconds * .21) * .1;
    fill.material.opacity = (state.panel === 1 && state.tower === 1) ? .31 + Math.sin(seconds * 2) * .045 : .085;
    root.updateWorldMatrix(true, true);
  }

  function inspect() {
    root.updateWorldMatrix(true, true);
    const localSurface = new THREE.Vector3(0, 0, 0);
    return {
      cabins: Object.fromEntries(Object.entries(cabins).map(([id, item]) => [id, {
        angle: item.rotor.rotation.z,
        position: item.deckGroup.localToWorld(localSurface.clone()),
        up: vectors.y.clone().transformDirection(item.deckGroup.matrixWorld),
        deckMatrix: item.deck.skin.matrixWorld.toArray(),
      }])),
      panel: { angle: panelRotor.rotation.z, deckMatrix: panelDeck.skin.matrixWorld.toArray() },
      shuttle: {
        rail: railStop,
        position: shuttleGroup.localToWorld(localSurface.clone()),
        up: vectors.y.clone().transformDirection(shuttleGroup.matrixWorld),
        deckMatrix: shuttleDeck.skin.matrixWorld.toArray(),
      },
      clutchLink: {
        extension: clutchExtension,
        open: latestMotion?.kind !== 'clutch' && clutchExtension > .999,
        deckMatrix: clutchBridge.deck.skin.matrixWorld.toArray(),
      },
      links: Object.fromEntries([...links].map(([id, item]) => [id, {
        extension: item.extension,
        open: !latestMotion && item.extension > .999,
      }])),
      seamCaps: seamCaps.map(cap => ({ id: cap.id, hidden: !cap.object.material[cap.index].visible })),
      goalLit: latestState.panel === 1 && latestState.tower === 1,
    };
  }

  const result = { update, inspect, portalLight: fill };
  Object.defineProperty(result, 'geometry', {
    value: {
      root, walkable, fixed, moving, paths, seamCaps, cabins, links,
      panel: { rotor: panelRotor, deck: panelDeck, local: panelLocal },
      shuttle: { group: shuttleGroup, deck: shuttleDeck },
      clutchBridge,
      ornaments,
    },
    enumerable: false,
  });
  update();
  return result;
}
