import assert from 'node:assert/strict';
import * as THREE from '../dist/vendor/three.module.js';
import { createSceneKit } from '../dist/scene-kit.js';
import { buildStar } from '../dist/star-scene.js';
import { STAR, activeEdges, animationPose, nodePosition, nodeUp } from '../dist/star-state.js';

const scene = new THREE.Scene();
const courtyard = buildStar(createSceneKit(THREE, scene));
const { walkable, fixed, cabins, panel, seamCaps, links, shuttle, clutchBridge } = courtyard.geometry;
const solids = [];
courtyard.geometry.root.traverse(object => {
  if (object.isMesh && !object.userData.nonSolid) solids.push(object);
});

const vec = p => new THREE.Vector3(p.x, p.y, p.z);
const position = (id, state) => vec(nodePosition(id, state));
const normal = (id, state) => vec(nodeUp(id, state));
const edgeKey = (a, b) => [a, b].sort().join('|');
const optical = new Set(STAR.illusions.map(({ a, b }) => edgeKey(a, b)));
const worldZ = new THREE.Vector3(0, 0, 1);
const ray = new THREE.Raycaster();
const defaults = { tower: 0, cabLow: 0, cabHigh: 0, panel: 0, view: 0, rail: 0, clutch: 0 };
const shown = object => {
  for (let current = object; current; current = current.parent) if (!current.visible) return false;
  return true;
};
let samples = 0;
let checks = 0;
let casingFrames = 0;

function check(condition, description) {
  checks++;
  assert.ok(condition, description);
}

function support(p, up, label, materials = walkable) {
  const tangent = worldZ.clone().cross(up).normalize();
  for (const [a, b] of [[0, 0], [1e-5, 0], [-1e-5, 0], [0, 1e-5], [0, -1e-5]]) {
    ray.set(p.clone().addScaledVector(up, .028).addScaledVector(tangent, a).addScaledVector(worldZ, b), up.clone().negate());
    ray.far = .07;
    if (ray.intersectObjects(materials.filter(shown), false).length) {
      check(true, label);
      return;
    }
  }
  check(false, 'no walking surface at ' + label + ' ' + p.toArray());
}

function bodyClear(p, up, label) {
  const axes = [worldZ, worldZ.clone().cross(up).normalize()];
  const offsets = [new THREE.Vector3()];
  for (const axis of axes) for (const sign of [-.211, .211]) offsets.push(axis.clone().multiplyScalar(sign));
  for (const offset of offsets) {
    ray.set(p.clone().addScaledVector(up, 1.02).add(offset), up.clone().negate());
    ray.far = .986;
    const hit = ray.intersectObjects(solids.filter(shown), false)[0];
    check(!hit, label + ' obstructed by ' + (hit?.object.name || hit?.object.geometry.type) + ' at ' + hit?.point.toArray());
  }
}

function corners(mesh) {
  mesh.geometry.computeBoundingBox();
  const { min, max } = mesh.geometry.boundingBox;
  const points = [];
  for (const x of [min.x, max.x]) for (const y of [min.y, max.y]) for (const z of [min.z, max.z]) {
    points.push(new THREE.Vector3(x, y, z).applyMatrix4(mesh.matrixWorld));
  }
  return points;
}

/** Separating-axis overlap of two actual oriented rectangular mesh volumes. */
function overlaps(a, b) {
  const aBounds = new THREE.Box3().setFromObject(a);
  const bBounds = new THREE.Box3().setFromObject(b);
  const intersection = aBounds.intersect(bBounds);
  if (intersection.isEmpty() || Math.min(...intersection.getSize(new THREE.Vector3()).toArray()) < 1e-7) return false;
  const axes = mesh => [0, 1, 2].map(i => new THREE.Vector3().setFromMatrixColumn(mesh.matrixWorld, i).normalize());
  const aa = axes(a);
  const bb = axes(b);
  const av = corners(a);
  const bv = corners(b);
  const separators = [...aa, ...bb, ...aa.flatMap(x => bb.map(y => x.clone().cross(y)))];
  for (const axis of separators) {
    if (axis.lengthSq() < 1e-10) continue;
    const left = av.map(p => p.dot(axis));
    const right = bv.map(p => p.dot(axis));
    const size = Math.min(Math.max(...left), Math.max(...right)) - Math.max(Math.min(...left), Math.min(...right));
    if (size < 1e-7) return false;
  }
  return true;
}

for (const tower of [0, 1, 2]) for (const cabLow of [0, 1]) for (const cabHigh of [0, 1]) for (const folded of [0, 1]) {
  const state = { ...defaults, tower, cabLow, cabHigh, panel: folded };
  courtyard.update(state);
  for (const [a, b] of activeEdges(state)) {
    if (optical.has(edgeKey(a, b))) continue;
    const from = position(a, state);
    const to = position(b, state);
    const up = normal(a, state);
    check(up.distanceTo(normal(b, state)) < 1e-7, a + ' and ' + b + ' share a walking plane orientation');
    for (let i = 0; i <= 12; i++) {
      const label = a + ' → ' + b + ', phase ' + tower + ', fold ' + folded + ', point ' + i;
      const p = from.clone().lerp(to, i / 12);
      support(p, up, label);
      bodyClear(p, up, label);
      samples++;
    }
  }

  const visible = courtyard.inspect();
  for (const rule of STAR.towerLinks) {
    const item = links.get(rule.id);
    const extension = visible.links[rule.id].extension;
    check(visible.links[rule.id].open === (tower === rule.phase), rule.id + ' rendered bridge agrees with active phase');
    const physicsMesh = item.deck.skin;
    physicsMesh.geometry.computeBoundingBox();
    const actualLength = physicsMesh.geometry.boundingBox.max.x * 2 * new THREE.Vector3().setFromMatrixColumn(physicsMesh.matrixWorld, 0).length();
    check(Math.abs(actualLength - item.length * extension) < 1e-6, rule.id + ' actual deck length agrees with extension');
    if (tower !== rule.phase) {
      const endpoint = physicsMesh.localToWorld(new THREE.Vector3(physicsMesh.geometry.boundingBox.max.x, 0, 0));
      check(endpoint.distanceTo(position(rule.b, state)) > .25, rule.id + ' leaves a real disconnected gap');
    }
  }
}

for (const id of Object.keys(cabins)) for (const fromValue of [0, 1]) {
  const state = { ...defaults, [id]: fromValue };
  const rig = cabins[id];
  for (let frame = 0; frame <= 60; frame++) {
    const motion = { kind: id, from: state, to: 1 - fromValue, progress: frame / 60 };
    courtyard.update(state, motion);
    const animated = animationPose(state, motion);
    const p = position(id, animated);
    const up = normal(id, animated);
    const actual = courtyard.inspect().cabins[id];
    check(p.distanceTo(actual.position) < 1e-8 && up.distanceTo(actual.up) < 1e-8, id + ' actor and real pad agree at frame ' + frame);
    support(p, up, id + ', turn frame ' + frame, [rig.deck.skin]);
    bodyClear(p, up, id + ', turn frame ' + frame);
    for (const slab of [rig.deck.skin, rig.deck.body]) for (const bank of fixed) {
      check(!overlaps(slab, bank), id + ' casing intersects ' + bank.name + ' at frame ' + frame);
    }
    casingFrames++;
  }
}

for (const initialPanel of [0, 1]) {
  const state = { ...defaults, panel: initialPanel };
  for (let frame = 0; frame <= 60; frame++) {
    courtyard.update(state, { kind: 'panel', from: state, to: 1 - initialPanel, progress: frame / 60 });
    for (const slab of [panel.deck.skin, panel.deck.body]) for (const bank of fixed) {
      check(!overlaps(slab, bank), 'panel swing intersects ' + bank.name + ' at frame ' + frame);
    }
    casingFrames++;
  }
}

const railDocks = STAR.shuttle.docks;
const clutchEdge = edgeKey(STAR.clutchLink.a, STAR.clutchLink.b);
for (let rail = 0; rail < railDocks.length; rail++) for (const clutch of [0, 1]) {
  const state = { ...defaults, rail, clutch };
  courtyard.update(state);
  const active = activeEdges(state);
  const geometry = courtyard.inspect();
  check(geometry.clutchLink.open === Boolean(clutch), 'the clutch opens and closes the middle bridge');
  check(geometry.shuttle.rail === rail, 'the stopped shuttle matches its selected rail stop');
  for (const edge of active) {
    const [a, b] = edge;
    if (!edge.includes('shuttle') && edgeKey(a, b) !== clutchEdge) continue;
    const from = position(a, state);
    const to = position(b, state);
    const up = normal(a, state);
    for (let sample = 0; sample <= 16; sample++) {
      const foot = from.clone().lerp(to, sample / 16);
      const label = a + ' → ' + b + ', rail ' + rail + ', clutch ' + clutch + ', point ' + sample;
      support(foot, up, label);
      bodyClear(foot, up, label);
      samples++;
    }
  }
  const gap = position(STAR.clutchLink.a, state).lerp(position(STAR.clutchLink.b, state), .52);
  const up = normal(STAR.clutchLink.a, state);
  ray.set(gap.clone().addScaledVector(up, .028), up.clone().negate());
  ray.far = .07;
  const middle = ray.intersectObjects(walkable.filter(shown), false)[0];
  check(clutch ? middle?.object === clutchBridge.deck.skin : !middle, 'the real middle berth leaves a gap until engaged');
}

for (const [from, to] of [[0, 1], [1, 0], [1, 2], [2, 1]]) for (const clutch of [0, 1]) {
  const state = { ...defaults, rail: from, clutch };
  for (let frame = 0; frame <= 30; frame++) {
    const motion = { kind: 'rail', from: state, to, progress: frame / 30 };
    courtyard.update(state, motion);
    const animated = animationPose(state, motion);
    const p = position('shuttle', animated);
    const up = normal('shuttle', animated);
    const actual = courtyard.inspect().shuttle;
    const label = 'shuttle ' + from + ' → ' + to + ', frame ' + frame + ', clutch ' + clutch;
    check(p.distanceTo(actual.position) < 1e-8 && up.distanceTo(actual.up) < 1e-8, label + ' actor and deck stay aligned');
    support(p, up, label, [shuttle.deck.skin]);
    bodyClear(p, up, label);
    for (const slab of [shuttle.deck.skin, shuttle.deck.body]) {
      for (const bank of [...fixed, clutchBridge.deck.skin, clutchBridge.deck.body]) {
        check(!overlaps(slab, bank), label + ' intersects ' + bank.name);
      }
    }
    casingFrames++;
  }
}

for (const seam of STAR.illusions) {
  const axis = vec(STAR.views[seam.view].axis);
  const camera = new THREE.OrthographicCamera(-10, 10, 10, -10, .1, 100);
  camera.position.copy(axis.multiplyScalar(20));
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld(true);
  courtyard.update({ ...defaults, view: seam.view });
  const projected = id => seamCaps.filter(cap => cap.id === id).flatMap(cap => {
    check(cap.object.material[cap.index].visible === false, id + ' seam hides its connected end cap');
    cap.object.geometry.computeBoundingBox();
    const { min, max } = cap.object.geometry.boundingBox;
    const x = cap.index === 0 ? max.x : min.x;
    return [min.y, max.y].flatMap(y => [min.z, max.z].map(z => new THREE.Vector3(x, y, z).applyMatrix4(cap.object.matrixWorld).project(camera)));
  });
  const near = projected(seam.a);
  const far = projected(seam.b);
  check(near.length === 8 && far.length === 8, seam.id + ' has two complete caps');
  for (const p of near) check(far.some(q => Math.hypot(q.x - p.x, q.y - p.y) < 1e-7), seam.id + ' physical cap projection flush on both sides');
  courtyard.update({ ...defaults, view: (seam.view + 1) % STAR.views.length });
  check(seamCaps.filter(cap => cap.seam === seam).every(cap => cap.object.material[cap.index].visible), seam.id + ' wrong view retains solid end caps');
}

console.log(JSON.stringify({ checks, pathSamples: samples, movingFrames: casingFrames, opticalSeams: STAR.illusions.length }));
