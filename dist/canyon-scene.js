import { CANYON, creaturePose, nodePosition, seamIsOpen, slabExtension } from './canyon-state.js';
import { DECK_PROFILE } from './seam.js';

const colors = {
  sandstone: 0xf0d1a3, moving: 0xe8bb84, rim: 0xbc7459, body: 0x8b554d,
  dark: 0x623e4c, brass: 0xcb9068, gold: 0xffd08a, creatureTrail: 0x997268,
  moss: 0x71925c, fern: 0xa3b06e, lightMoss: 0xc7cd96, horn: 0xc3a2a1,
  hornShade: 0x846974, ink: 0x3d3d42, cream: 0xffe7c2, echo: 0xab7792, return: 0x779a82,
};
const edgeId = (a, b) => [a, b].sort().join('|');
const seamColors = { entrySeam: colors.rim, echoSeam: colors.echo, returnSeam: colors.return, finalSeam: colors.brass };

export function buildCanyonScene(kit) {
  const { THREE, scene, material, mesh, box, cylinder, torus, sphere, roadSlab, addArch } = kit;
  const root = new THREE.Group();
  root.name = 'resonant-stone-canyon';
  scene.add(root);
  const vector = ({ x, y, z }) => new THREE.Vector3(x, y, z);
  const point = id => vector(nodePosition(id));
  const up = new THREE.Vector3(0, 1, 0);
  const width = CANYON.width;
  const fixed = [];
  const walkableMeshes = [];
  const creatureWalkable = [];
  const paths = new Map();
  const slabs = new Map();
  const caps = [];
  const footRay = new THREE.Raycaster();
  const down = up.clone().negate();

  function groupAt(position, parent = root) {
    const group = new THREE.Group();
    group.position.copy(position);
    parent.add(group);
    return group;
  }

  function orient(group, direction) {
    const tangent = direction.clone().normalize();
    const side = tangent.clone().cross(up).normalize();
    const normal = side.clone().cross(tangent);
    group.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(tangent, normal, side));
  }

  function luminous(geometry, color, parent, intensity = .43) {
    const lamp = mesh(geometry, material(color, { emissive: color, emissiveIntensity: intensity }), parent);
    lamp.castShadow = false;
    lamp.userData.nonSolid = true;
    return lamp;
  }

  function deckAt(group, length, depth, name, trail = false, movable = false) {
    const color = trail ? colors.creatureTrail : movable ? colors.moving : colors.sandstone;
    const deck = roadSlab(length, depth, 0, 0, 0, color, colors.body, group);
    deck.skin.name = name + '-surface';
    deck.body.name = name + '-support';
    (trail ? creatureWalkable : walkableMeshes).push(deck.skin);
    if (!movable) fixed.push(deck.skin, deck.body);
    if (!trail) {
      for (const side of [-1, 1]) {
        box(length, .009, .024, 0, -.004, side * (depth / 2 - .027), colors.brass, group);
        box(length, .037, .012, 0, -.152, side * depth / 2, colors.rim, group);
      }
    }
    return deck;
  }

  function strip(from, to, name, depth, { trail = false, movable = false } = {}) {
    const offset = to.clone().sub(from);
    const length = offset.length();
    const group = groupAt(from.clone().lerp(to, .5));
    group.name = name;
    orient(group, offset);
    return { group, deck: deckAt(group, length, depth, name, trail, movable), length };
  }

  const neighbors = new Map();
  for (const [a, b] of [...CANYON.fixedEdges, ...CANYON.slabs.map(({ a, b }) => [a, b])]) {
    if (!neighbors.has(a)) neighbors.set(a, []);
    if (!neighbors.has(b)) neighbors.set(b, []);
    neighbors.get(a).push(b);
    neighbors.get(b).push(a);
  }
  const corners = new Set();
  for (const [id, adjacent] of neighbors) {
    if (adjacent.length < 2) continue;
    const at = point(id);
    const vectors = adjacent.map(other => point(other).sub(at).normalize());
    if (!vectors.some(v => Math.abs(v.dot(vectors[0])) < .08)) continue;
    if (vectors.some(v => Math.abs(v.y) > .01)) continue;
    corners.add(id);
    deckAt(groupAt(at), width, width, id + '-corner');
  }

  const extensions = { start: .48, goal: .52 };
  for (const [a, b] of CANYON.fixedEdges) {
    const from = point(a), to = point(b);
    const direction = to.clone().sub(from).normalize();
    from.addScaledVector(direction, (corners.has(a) ? width / 2 : 0) - (extensions[a] || 0));
    to.addScaledVector(direction, (extensions[b] || 0) - (corners.has(b) ? width / 2 : 0));
    paths.set(edgeId(a, b), { ...strip(from, to, a + '-' + b, width), a, b });
  }

  for (const spec of CANYON.slabs) {
    const a = spec.from;
    const b = a === spec.a ? spec.b : spec.a;
    const from = point(a), to = point(b);
    const direction = to.clone().sub(from).normalize();
    if (corners.has(a)) from.addScaledVector(direction, width / 2);
    if (corners.has(b)) to.addScaledVector(direction, -width / 2);
    const item = strip(from, to, spec.id, width, { movable: true });
    const color = { echoSpan: colors.echo, counterweightSpan: colors.return }[spec.id] ?? colors.brass;
    for (let step = .19; step < item.length - .13; step += .24) {
      box(.026, .012, width * .58, step - item.length / 2, .002, 0, color, item.group);
    }
    const slab = { ...item, spec, a, b, from, direction, extension: 0 };
    slabs.set(spec.id, slab);
    paths.set(edgeId(a, b), slab);
  }

  function hideableFace(object, index) {
    const hidden = object.material.clone();
    hidden.visible = false;
    object.material = Array(6).fill(object.material);
    return { object, index, material: object.material[index], hidden };
  }

  for (const seam of CANYON.illusions) {
    for (const [side, bank] of [[seam.a, seam.aBank], [seam.b, seam.bBank]]) {
      const path = paths.get(edgeId(side, bank));
      const atPositive = side === path.b;
      const index = atPositive ? 0 : 1;
      const surfaces = [path.deck.skin, path.deck.body].map(object => hideableFace(object, index));
      caps.push({ seam, side, surfaces });
      const color = seamColors[seam.id];
      const end = (atPositive ? 1 : -1) * (path.length / 2);
      const sign = atPositive ? -1 : 1;
      for (const row of [-1, 1]) {
        const rune = box(.24, .012, .032, end + sign * .115, .004, row * .23, color, path.group);
        rune.rotation.y = sign * row * .52;
      }
      box(.036, .012, .37, end + sign * .215, .006, 0, color, path.group);
      if (seam.id === 'echoSeam' || seam.id === 'returnSeam') {
        const crest = (seam.id === 'echoSeam' ? [-.13, 0, .13] : [-.13, .13]);
        for (const z of crest) {
          cylinder(.031, .031, .012, end + sign * .285, .004, z, color, path.group, 8).castShadow = false;
        }
      }
    }
  }
  const seamSlabs = new Map(CANYON.illusions.map(seam => [
    seam, [[seam.a, seam.aBank], [seam.b, seam.bBank]].map(([id, bank]) => paths.get(edgeId(id, bank))).filter(path => path.spec),
  ]));

  const creatureTracks = {};
  for (const [id, creature] of Object.entries(CANYON.creatures)) {
    const points = creature.path.map(vector);
    const size = creature.width;
    const patches = points.map((p, index) => {
      if (index === 0 || index === points.length - 1) return true;
      const before = points[index - 1].clone().sub(p).setY(0).normalize();
      const after = points[index + 1].clone().sub(p).setY(0).normalize();
      return Math.abs(before.dot(after)) < .15;
    });
    for (let i = 0; i < points.length; i++) {
      if (!patches[i]) continue;
      deckAt(groupAt(points[i]), size, size, id + '-trail-landing-' + i, true);
    }
    for (let i = 1; i < points.length; i++) {
      const start = points[i - 1], end = points[i];
      const horizontal = Math.abs(start.y - end.y) < .001;
      const direction = end.clone().sub(start).normalize();
      const from = start.clone().addScaledVector(direction, horizontal && patches[i - 1] ? size / 2 : 0);
      const to = end.clone().addScaledVector(direction, horizontal && patches[i] ? -size / 2 : 0);
      const trail = strip(from, to, id + '-track-' + i, size, { trail: true });
      for (let along = .3; along < trail.length - .14; along += .48) {
        const mark = cylinder(.034, .032, .009, along - trail.length / 2, .002, .06, colors.rim, trail.group, 8);
        mark.castShadow = false;
      }
    }
    creatureTracks[id] = points;
  }

  function pier(position, broad = .34) {
    const { x, y, z } = position;
    const base = -1.53;
    const top = y - DECK_PROFILE.total;
    const height = top - base;
    const stem = cylinder(broad, broad * 1.22, height, x, base + height / 2, z, colors.body, root, 7);
    stem.rotation.y = .25;
    stem.name = 'stone-pier';
    cylinder(broad * 1.27, broad * 1.36, .22, x, base + .11, z, colors.dark, root, 7);
    cylinder(broad * 1.24, broad * 1.13, .1, x, top - .05, z, colors.rim, root, 7);
  }

  for (const name of ['start', 'mossTalk', 'entryBank', 'entryFar', 'courtBend', 'upperBend',
    'bellWheel', 'finalBank', 'finalStem', 'exitStem', 'goal', 'echoBank', 'echoFar', 'echoCounter',
    'echoReturnBank', 'returnFar']) pier(point(name));
  for (const [id, track] of Object.entries(creatureTracks)) {
    const stops = CANYON.creatures[id].stopIndices;
    for (const index of stops) pier(track[index], .25);
    if (id === 'moss') pier(track[5], .22);
  }

  // Separate rock foundations keep the different routes legible above the canyon.
  const mesas = [
    { x: -8.16, z: .48, r: 2.24, h: 1.06, angle: .28, scale: [1.13, 1, .97] },
    { x: -.48, z: -3.6, r: 3.05, h: 1.34, angle: .2, scale: [1.39, 1, .91] },
    { x: 1.22, z: 4.26, r: 2.2, h: 1.19, angle: .45, scale: [.86, 1, 1.14] },
    { x: -3.76, z: .4, r: 1.39, h: .84, angle: .4, scale: [1.12, 1, .74] },
    { x: -2.5, z: 5.85, r: .63, h: .73, angle: .3, scale: [1.16, 1, .85] },
    { x: -6.15, z: 5.85, r: .67, h: .8, angle: .74, scale: [1.05, 1, .88] },
    { x: 8.9, z: -4.03, r: 1.95, h: 1.16, angle: .4, scale: [.82, 1, 1.33] },
    { x: 5.1, z: -3.68, r: 1.2, h: .97, angle: .28, scale: [1.23, 1, .87] },
  ];
  for (const mesa of mesas) {
    const { x, z, r, h, angle, scale } = mesa;
    const floor = -1.61;
    const cap = cylinder(r, r * .94, .15, x, floor, z, 0xc28a68, root, 9);
    cap.scale.set(...scale);
    cap.rotation.y = angle;
    for (const [i, height, shade] of [[0, h * .24, 0xb57559], [1, h * .36, 0x8f5c59], [2, h * .4, 0x644152]]) {
      const top = floor - .075 - h * [0, .24, .6][i];
      const layer = cylinder(r * (1 - i * .101), r * (.9 - i * .107), height, x, top - height / 2, z, shade, root, 9);
      layer.scale.set(...scale);
      layer.rotation.y = angle;
    }
  }

  for (const [i, data] of [[-6, 4, .33], [-4.5, 3.4, .39], [-.6, 2.4, .44], [.5, -.1, .38],
    [-5.3, -4.7, .27], [4.9, -.2, .44], [5.8, 4.1, .37], [3.7, 6.6, .29]].entries()) {
    const [x, z, size] = data;
    const stone = sphere(size, x, -2.94 - (i % 3) * .41, z, i % 2 ? 0xa56c62 : 0x784c5d, root, 0);
    stone.scale.y = 1.7;
    stone.rotation.set(i * .64, i * 2.1, i * .38);
  }

  const padLights = [];
  for (const [id, creature] of Object.entries(CANYON.creatures)) {
    for (const [index, pad] of creature.stops.entries()) {
      if (index === 0) continue;
      const spot = groupAt(vector(pad));
      const tone = ({ moss: [null, 0xd5df93, 0xe9df92, 0xd3a0d7], horn: [null, 0xd3a0d7, 0xffbf96] })[id][index];
      cylinder(.38, .39, .018, 0, .008, 0, colors.dark, spot, 12);
      const contour = torus(.317, .017, 0, .018, 0, colors.brass, spot);
      contour.castShadow = false;
      const signal = luminous(new THREE.RingGeometry(.238, .291, 24), tone, spot, .59);
      signal.position.y = .021;
      signal.rotation.x = -Math.PI / 2;
      for (const x of [-.093, .093]) {
        const step = box(.075, .014, .14, x, .026, 0, tone, spot);
        step.rotation.y = -.25 * Math.sign(x);
        step.castShadow = false;
      }
      if (tone === 0xd3a0d7) {
        for (const x of [-.21, 0, .21]) cylinder(.026, .026, .011, x, .02, -.205, tone, spot, 7);
      }
      padLights.push({ id, index, signal });
    }
  }

  function makeCreature(id) {
    const horn = id === 'horn';
    const group = groupAt(new THREE.Vector3());
    group.name = CANYON.creatures[id].name;
    const body = groupAt(new THREE.Vector3(), group);
    const dark = horn ? colors.hornShade : 0x517252;
    const feet = [-1, 1].flatMap(x => [-1, 1].map(z => {
      const object = sphere(horn ? .124 : .094, x * (horn ? .17 : .14), 0, z * .16, dark, group, 1);
      object.scale.set(1, .53, 1.05);
      object.userData.restHeight = (horn ? .124 : .094) * .53;
      return object;
    }));
    const torso = sphere(horn ? .41 : .329, 0, horn ? .333 : .288, 0,
      horn ? colors.horn : colors.moss, body, horn ? 0 : 1);
    torso.scale.set(horn ? .93 : 1.02, horn ? .75 : .83, 1.07);
    const face = sphere(horn ? .221 : .195, 0, horn ? .38 : .32, horn ? .283 : .236,
      horn ? 0xd0b1a8 : colors.lightMoss, body, 2);
    face.scale.set(1.19, .73, .61);
    const eyes = [];
    for (const x of [-.092, .092]) {
      const y = horn ? .428 : .369;
      const z = horn ? .402 : .339;
      sphere(.046, x, y, z, colors.cream, body, 2);
      const pupil = sphere(.024, x, y, z + .032, colors.ink, body, 2);
      eyes.push(pupil);
      if (horn) {
        const tip = mesh(new THREE.ConeGeometry(.094, .275, 7), material(0xe6c3a6), body);
        tip.position.set(x * 2.75, .655, .061);
        tip.rotation.z = -Math.sign(x) * .45;
        tip.rotation.x = -.26;
      } else {
        const sprout = sphere(.118, x * 1.65, .564, -.089, x > 0 ? colors.fern : 0xb5be79, body, 1);
        sprout.scale.set(.55, 1.4, .7);
        sprout.rotation.z = -Math.sign(x) * .505;
      }
    }
    if (horn) {
      const brow = sphere(.176, 0, .553, .05, 0xb2939b, body, 0);
      brow.scale.set(1.2, .6, .84);
    } else {
      const leaf = sphere(.087, .081, .492, -.216, colors.fern, body, 1);
      leaf.scale.set(.72, .48, 1.53);
    }
    const mouth = sphere(.034, 0, horn ? .332 : .277, horn ? .414 : .347, colors.ink, body, 2);
    mouth.scale.set(1.35, .22, .37);
    return { group, body, eyes, mouth, feet, pose: null };
  }

  const creatures = Object.fromEntries(Object.keys(CANYON.creatures).map(id => [id, makeCreature(id)]));
  const bellProfile = [
    [0, .44], [.10, .44], [.126, .389], [.17, .268], [.20, .151], [.271, .08],
    [.266, .035], [.219, .035], [.173, .132], [.115, .323], [.077, .41], [0, .42],
  ].map(([x, y]) => new THREE.Vector2(x, y));
  const bellShape = new THREE.LatheGeometry(bellProfile, 24);
  function makeBell(kind, node, offset, tint, bandTint) {
    const bell = groupAt(point(node).add(offset));
    cylinder(.23, .27, .98, 0, -.489, 0, colors.body, bell, 7);
    cylinder(.179, .225, .24, 0, .119, 0, colors.dark, bell, 14);
    const swivel = groupAt(new THREE.Vector3(0, .257, 0), bell);
    const dome = mesh(bellShape, material(tint, { roughness: .58, metalness: .16 }), swivel);
    dome.name = kind + '-dome';
    sphere(.042, 0, .048, 0, colors.cream, swivel, 1);
    const bands = Array.from({ length: 3 }, (_, index) => {
      const ring = luminous(new THREE.TorusGeometry(.32 + index * .09, .013, 6, 32), bandTint, bell, .39);
      ring.rotation.x = Math.PI / 2;
      ring.position.y = .53 + .088 * index;
      return ring;
    });
    return { kind, bell, swivel, bands };
  }
  const bells = [
    makeBell('bell', 'bellWheel', new THREE.Vector3(0, 0, .68), colors.brass, colors.gold),
    makeBell('echoBell', 'echoBellWheel', new THREE.Vector3(.915, 0, -.04), colors.echo, 0xffc8df),
  ];
  addArch(0, -.27, -.31, .69, 1.35, colors.rim, bells[1].bell);

  const anchor = groupAt(point('echoCounter').add(new THREE.Vector3(.93, 0, -.34)));
  box(.58, .10, .52, 0, .03, 0, colors.rim, anchor);
  box(.56, .51, .48, 0, -.25, 0, colors.dark, anchor);
  for (const z of [-.21, .21]) {
    box(.072, .89, .071, .11, .47, z, colors.rim, anchor);
  }
  box(.15, .091, .53, .11, .894, 0, colors.brass, anchor);
  const counterwheel = groupAt(new THREE.Vector3(.083, .65, .018), anchor);
  torus(.18, .026, 0, 0, 0, colors.brass, counterwheel).rotation.x = 0;
  for (const angle of [0, Math.PI / 3, Math.PI * 2 / 3]) {
    box(.035, .348, .034, 0, 0, 0, colors.brass, counterwheel).rotation.z = angle;
  }
  const weight = box(.24, .21, .29, -.027, .46, -.021, colors.dark, anchor);
  const latchLight = luminous(new THREE.OctahedronGeometry(.105), 0xaee1ab, anchor, .61);
  latchLight.position.set(.11, .958, 0);

  const portalAnchor = point(CANYON.goal);
  const portal = groupAt(portalAnchor);
  const gateWidth = width + .37;
  addArch(0, 0, -.17, gateWidth, 1.98, colors.brass, portal);
  addArch(0, 0, .03, gateWidth + .15, 2.13, colors.sandstone, portal);
  const gateGlow = mesh(new THREE.PlaneGeometry(gateWidth - .37, 1.38),
    new THREE.MeshBasicMaterial({ color: colors.gold, transparent: true, opacity: .33,
      depthWrite: false, side: THREE.DoubleSide }), portal);
  gateGlow.position.set(0, .72, -.049);
  gateGlow.castShadow = false;
  gateGlow.userData.nonSolid = true;
  const gateCrystals = [-.57, .57].map(x => {
    const stone = luminous(new THREE.OctahedronGeometry(.107), colors.gold, portal, .93);
    stone.position.set(x, 1.55, .22);
    return stone;
  });

  const creatureFacing = { moss: [1.97, .78, .69, 1.29], horn: [.17, .81, .49] };
  const finalSeam = CANYON.illusions.find(seam => seam.id === 'finalSeam');
  let latestState, latestMotion, counterweightPosition = 0, gateLit = false;

  function strideHeight(creature, foot) {
    const sample = creature.group.localToWorld(new THREE.Vector3(foot.position.x, .43, foot.position.z));
    footRay.set(sample, down);
    footRay.far = .86;
    const floor = footRay.intersectObjects(creatureWalkable, false)[0];
    return floor ? floor.point.y - creature.group.position.y : 0;
  }

  function idle(time = 0, talking = null) {
    for (const [id, creature] of Object.entries(creatures)) {
      const moving = creature.pose?.walking;
      const talk = talking === id && !moving;
      creature.group.rotation.y = creature.baseAngle + (talk ? .06 * Math.sin(time * 6) : 0);
      const gait = time * (id === 'horn' ? 12 : 16);
      creature.body.position.y = moving ? .035 * Math.abs(Math.sin(gait)) : .008 * Math.sin(time * 2.5);
      creature.mouth.scale.y = talk ? .27 + .66 * Math.abs(Math.sin(time * 8.6)) : .22;
      for (const [index, foot] of creature.feet.entries()) {
        const phase = index === 1 || index === 2 ? Math.PI : 0;
        const lift = moving ? .034 * Math.max(0, Math.sin(gait + phase)) : 0;
        foot.position.y = foot.userData.restHeight + lift + (moving ? strideHeight(creature, foot) : 0);
      }
      const blink = (time + (id === 'horn' ? 1.3 : 0)) % 4.3;
      for (const eye of creature.eyes) eye.scale.y = blink < .11 ? .12 : 1;
    }
    if (gateLit) gateGlow.material.opacity = .29 + .055 * Math.sin(time * 2.4);
  }

  function update(state = { moss: 0, horn: 0, view: 0, counterweight: 0 }, motion = null, time = 0, context = {}) {
    latestState = state;
    latestMotion = motion;
    for (const item of slabs.values()) {
      const extension = slabExtension(item.spec, state, motion);
      item.extension = extension;
      const size = Math.max(.0001, extension);
      item.group.visible = extension > .0001;
      item.group.scale.x = size;
      item.group.position.copy(item.from).addScaledVector(item.direction, item.length * size / 2);
    }
    const aligned = seam => motion?.kind !== 'view' && seamIsOpen(seam, state) &&
      seamSlabs.get(seam).every(slab => slab.extension > .999);
    for (const cap of caps) {
      const hidden = aligned(cap.seam);
      for (const surface of cap.surfaces) {
        surface.object.material[surface.index] = hidden ? surface.hidden : surface.material;
      }
    }
    for (const [id, creature] of Object.entries(creatures)) {
      const pose = creaturePose(id, state, motion);
      creature.pose = pose;
      creature.group.position.copy(vector(pose.position));
      creature.baseAngle = pose.walking
        ? Math.atan2(pose.direction.x, pose.direction.z)
        : creatureFacing[id][pose.stop ?? state[id]];
    }
    for (const pad of padLights) pad.signal.visible = creatures[pad.id].pose.stop === pad.index;
    for (const { kind, swivel, bands } of bells) {
      const ringing = motion?.kind === kind;
      swivel.rotation.z = ringing ? Math.sin(motion.progress * 22) * .22 * (1 - motion.progress) : 0;
      for (const [i, band] of bands.entries()) band.visible = ringing && motion.progress > i * .12 && motion.progress < .69 + i * .1;
    }
    counterweightPosition = state.counterweight ?? 0;
    if (motion?.kind === 'counterweight') {
      const t = motion.progress * motion.progress * (3 - 2 * motion.progress);
      counterweightPosition += (motion.to - counterweightPosition) * t;
    }
    weight.position.y = .54 - .32 * counterweightPosition;
    counterwheel.rotation.z = -counterweightPosition * Math.PI / 2;
    latchLight.visible = counterweightPosition > .96;
    gateLit = aligned(finalSeam);
    gateGlow.visible = gateLit;
    for (const gem of gateCrystals) gem.visible = gateLit;
    idle(time, context.talking);
    root.updateWorldMatrix(true, true);
  }

  function inspect() {
    return {
      creatures: Object.fromEntries(Object.entries(creatures).map(([id, creature]) => [id, {
        mode: latestState[id], position: creature.group.position.clone(),
        feet: creature.feet.map(foot => {
          const center = foot.position.clone();
          center.y -= foot.userData.restHeight;
          return creature.group.localToWorld(center);
        }),
        moving: creature.pose.walking, pad: creature.pose.stop || null, stop: creature.pose.stop,
      }])),
      slabs: Object.fromEntries([...slabs].map(([id, slab]) => [id, {
        extension: slab.extension, open: slab.extension > .999 && !latestMotion, deckMatrix: slab.deck.skin.matrixWorld.toArray(),
      }])),
      seamCaps: caps.map(({ seam, side, surfaces }) => ({ id: seam.id, side, hidden: !surfaces[0].object.material[surfaces[0].index].visible })),
      counterweight: { latched: counterweightPosition > .96, position: counterweightPosition },
      gateLit, goalLit: gateLit,
    };
  }

  update();
  return { update, idle, inspect, walkableMeshes, geometry: { root, fixed, paths, caps, slabs, creatures, creatureWalkable, portal } };
}
