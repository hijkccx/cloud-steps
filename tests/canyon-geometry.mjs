import assert from 'node:assert/strict';
import * as THREE from '../dist/vendor/three.module.js';
import { CANYON, activeEdges, creaturePose, nodePosition, seamIsOpen } from '../dist/canyon-state.js';
import { createSceneKit } from '../dist/scene-kit.js';
import { buildCanyonScene } from '../dist/canyon-scene.js';

const canyon = buildCanyonScene(createSceneKit(THREE, new THREE.Scene()));
const { root, fixed, caps, slabs, creatureWalkable } = canyon.geometry;
const vector = ({ x, y, z }) => new THREE.Vector3(x, y, z);
const position = id => vector(nodePosition(id));
const up = new THREE.Vector3(0, 1, 0);
const down = up.clone().negate();
const ray = new THREE.Raycaster();
const optical = new Set(CANYON.illusions.map(({ a, b }) => edgeKey(a, b)));
const solids = [];
root.traverse(object => { if (object.isMesh && !object.userData.nonSolid) solids.push(object); });
const fixedObstacles = [...fixed.filter(object => object.name.endsWith('-support')),
  ...solids.filter(object => object.name === 'stone-pier')];
let checks = 0, travelerSamples = 0, creatureFootSamples = 0, motionFrames = 0;

function edgeKey(a, b) {
  return [a, b].sort().join('|');
}

function check(condition, description) {
  checks++;
  assert.ok(condition, description);
}

function shown(object) {
  for (let current = object; current; current = current.parent) {
    if (!current.visible) return false;
  }
  return true;
}

function support(point, visible, maxLift, label) {
  for (const nudge of [0, .000012, -.000012]) {
    ray.set(point.clone().add(new THREE.Vector3(nudge, .047, nudge)), down);
    ray.far = .069 + maxLift;
    const hit = ray.intersectObjects(visible, false)[0];
    if (hit && Math.abs(hit.point.y - point.y) < .023 + maxLift) {
      check(true, label);
      return;
    }
  }
  check(false, `Unsupported ${label} at ${point.toArray()}`);
}

function clearBody(point, visible, label) {
  for (const [x, z] of [[0, 0], [-.16, 0], [.16, 0], [0, -.16], [0, .16]]) {
    ray.set(point.clone().add(new THREE.Vector3(x, 1.02, z)), down);
    ray.far = .85;
    const hit = ray.intersectObjects(visible, false)[0];
    check(!hit, `${label} hits '${hit?.object.name || hit?.object.geometry.type}' at ${hit?.point.toArray()}`);
  }
}

function bounds(object) {
  if (!object.geometry.boundingBox) object.geometry.computeBoundingBox();
  const { min, max } = object.geometry.boundingBox;
  const corners = [];
  for (const x of [min.x, max.x]) for (const y of [min.y, max.y]) for (const z of [min.z, max.z]) {
    corners.push(new THREE.Vector3(x, y, z).applyMatrix4(object.matrixWorld));
  }
  const box = new THREE.Box3().setFromPoints(corners);
  const axes = [0, 1, 2].map(index => new THREE.Vector3().setFromMatrixColumn(object.matrixWorld, index).normalize());
  return { corners, box, axes };
}

function overlap(a, b) {
  const area = a.box.clone().intersect(b.box);
  if (area.isEmpty() || Math.min(...area.getSize(new THREE.Vector3()).toArray()) < 2e-7) return false;
  const axes = [...a.axes, ...b.axes, ...a.axes.flatMap(axis => b.axes.map(other => axis.clone().cross(other)))];
  return axes.every(axis => {
    if (axis.lengthSq() < 1e-10) return true;
    const first = a.corners.map(point => point.dot(axis));
    const second = b.corners.map(point => point.dot(axis));
    return Math.min(Math.max(...first), Math.max(...second)) - Math.max(Math.min(...first), Math.min(...second)) > 2e-7;
  });
}

const fixedBounds = fixedObstacles.map(object => ({ geometry: bounds(object), object }));
function sweepClear(label) {
  const moving = [...slabs.values()].map(item => item.deck.body).filter(shown);
  for (const [i, object] of moving.entries()) {
    const geometry = bounds(object);
    for (const fixed of fixedBounds) {
      check(!overlap(geometry, fixed.geometry), `${label}: ${object.name} overlaps ${fixed.object.name}`);
    }
    for (const other of moving.slice(0, i)) {
      check(!overlap(geometry, bounds(other)), `${label}: ${object.name} overlaps ${other.name}`);
    }
  }
}

const mossModes = CANYON.creatures.moss.stops.map((_, index) => index);
const hornModes = CANYON.creatures.horn.stops.map((_, index) => index);
const views = CANYON.views.map(item => item.id);
for (const moss of mossModes) for (const horn of hornModes) for (const view of views) for (const counterweight of [0, 1]) {
  const state = { moss, horn, view, counterweight };
  const label = `moss ${moss} / horn ${horn} / view ${view} / counterweight ${counterweight}`;
  canyon.update(state);
  const deck = canyon.walkableMeshes.filter(shown);
  const visible = solids.filter(shown);
  for (const [a, b] of activeEdges(state)) {
    if (optical.has(edgeKey(a, b))) continue;
    const from = position(a), to = position(b);
    const side = to.clone().sub(from).cross(up).normalize();
    const steps = Math.ceil(from.distanceTo(to) * 16);
    for (let i = 0; i <= steps; i++) {
      const current = from.clone().lerp(to, i / steps);
      for (const shoe of [-.085, .085]) {
        support(current.clone().addScaledVector(side, shoe), deck, 0, `${a} → ${b}, ${label}`);
        travelerSamples++;
      }
      if (i % 8 === 0 || i === steps) clearBody(current, visible, `${a} → ${b}, ${label}`);
    }
  }
  sweepClear(label);
  const scene = canyon.inspect();
  check(scene.gateLit === (moss === 2 && horn === 2 && counterweight === 1 && view === 2), 'goal lamp follows the final optical route');
  check(scene.counterweight.latched === Boolean(counterweight), 'the counterweight lamp and real position reflect its latch');
  for (const [id, creature] of Object.entries(scene.creatures)) {
    check(creature.stop === state[id], `${id} stops exactly at the rule-selected station`);
    for (const foot of creature.feet) {
      support(foot, creatureWalkable, 0, `${id} standing foot`);
      creatureFootSamples++;
    }
  }
}

const scenarios = [
  { from: { moss: 0 }, kind: 'moss', id: 'moss', to: 1 },
  { from: { horn: 0 }, kind: 'horn', id: 'horn', to: 1 },
  { from: { moss: 3, horn: 1 }, kind: 'horn', id: 'horn', to: 2 },
  { from: { moss: 2, horn: 2, view: 2, counterweight: 1 }, kind: 'horn', id: 'horn', to: 0 },
  { from: { moss: 1, horn: 1 }, kind: 'bell', id: 'moss', to: 3 },
  { from: { moss: 3, horn: 1 }, kind: 'bell', id: 'moss', to: 1 },
  { from: { moss: 3, horn: 1, view: 0 }, kind: 'echoBell', id: 'moss', to: 2 },
  { from: { moss: 3, horn: 1, view: 0, counterweight: 1 }, kind: 'echoBell', id: 'moss', to: 2 },
  { from: { moss: 2, horn: 1, counterweight: 1 }, kind: 'echoBell', id: 'moss', to: 3 },
  { from: { moss: 3, horn: 1, view: 0 }, kind: 'counterweight', to: 1 },
  { from: { moss: 2, horn: 1, view: 0 }, kind: 'counterweight', to: 1 },
];
for (const { from, kind, id, to } of scenarios) {
  const state = { moss: 1, horn: 0, view: 1, counterweight: 0, ...from };
  for (let i = 0; i <= 86; i++) {
    const progress = i / 86;
    const motion = { kind, from: state, to, progress };
    canyon.update(state, motion, progress * 6);
    const inspection = canyon.inspect();
    if (id) {
      const sprite = inspection.creatures[id];
      const expected = creaturePose(id, state, motion);
      check(sprite.position.distanceTo(vector(expected.position)) < 1e-8, `${id} mesh follows its real route during ${kind}`);
      if (i > 0 && progress < .76) check(sprite.stop === null && sprite.moving, `${id} does not hold a pad while walking`);
      if (progress >= .76) check(sprite.stop === to && !sprite.moving, `${id} stands on the arrival pad before its bridge extends`);
      for (const foot of sprite.feet) {
        support(foot, creatureWalkable, .035, `${id} foot during ${kind} frame ${i}`);
        creatureFootSamples++;
      }
    } else {
      check(inspection.counterweight.position >= 0 && inspection.counterweight.position <= 1, 'counterweight follows its limit stops');
      if (i === 86) check(inspection.counterweight.latched, 'counterweight turns into its braced position');
    }
    if (kind === 'bell' || kind === 'echoBell') {
      const { entrySpan, echoSpan, mossSpan, counterweightSpan } = inspection.slabs;
      const extensions = [entrySpan.extension, echoSpan.extension, Math.max(mossSpan.extension, counterweightSpan.extension)];
      check(extensions.filter(extension => extension > 1e-8).length <= 1, 'one moss creature cannot support different stations');
      if (progress > .24 && progress < .76) check(extensions.every(extension => extension === 0), 'moss-controlled bridges retract while it walks between pads');
    }
    sweepClear(`${kind} to ${to}, frame ${i}`);
    motionFrames++;
  }
}

function endFace(cap) {
  return cap.surfaces.flatMap(({ object, index }) => {
    if (!object.geometry.boundingBox) object.geometry.computeBoundingBox();
    const { min, max } = object.geometry.boundingBox;
    const x = index === 0 ? max.x : min.x;
    return [min.y, max.y].flatMap(y => [min.z, max.z].map(z =>
      new THREE.Vector3(x, y, z).applyMatrix4(object.matrixWorld)));
  });
}

for (const seam of CANYON.illusions) {
  const state = { moss: 1, horn: 1, counterweight: 0, ...seam.when, view: seam.view };
  canyon.update(state);
  const ends = caps.filter(cap => cap.seam === seam);
  const viewAxis = vector(CANYON.views[seam.view].axis).normalize();
  const project = point => point.clone().addScaledVector(viewAxis, -point.dot(viewAxis));
  const reference = endFace(ends[0]).map(project);
  for (const point of endFace(ends[1]).map(project)) {
    check(reference.some(expected => expected.distanceTo(point) < 2e-7),
      `${seam.id}: matching screen projection for the full visible deck profile`);
  }
  check(canyon.inspect().seamCaps.filter(cap => cap.id === seam.id).every(cap => cap.hidden),
    `${seam.id} has no cap obstructing its connected walking surface`);
  for (const { id } of CANYON.views.filter(view => view.id !== seam.view)) {
    canyon.update({ ...state, view: id });
    check(!seamIsOpen(seam, { ...state, view: id }) &&
      canyon.inspect().seamCaps.filter(cap => cap.id === seam.id).every(cap => !cap.hidden),
    `${seam.id} keeps its visible caps from an unrelated direction`);
  }
}

console.log(JSON.stringify({ checks, travelerSamples, creatureFootSamples, motionFrames, opticalSeams: CANYON.illusions.length }));
