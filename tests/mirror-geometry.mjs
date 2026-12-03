import assert from 'node:assert/strict';
import * as THREE from '../dist/vendor/three.module.js';
import { createSceneKit } from '../dist/scene-kit.js';
import { buildMirrorScene } from '../dist/mirror-scene.js';
import { MIRROR, activeEdges, nodePosition, seamIsOpen } from '../dist/mirror-state.js';

const scene = new THREE.Scene();
const court = buildMirrorScene(createSceneKit(THREE, scene));
const { root, fixed, caps, slabs, rotor, ghost, beams } = court.geometry;
const vector = p => new THREE.Vector3(p.x, p.y, p.z);
const position = (id, state) => vector(nodePosition(id, state));
const key = (a, b) => [a, b].sort().join('|');
const optical = new Set(MIRROR.illusions.map(({ a, b }) => key(a, b)));
const up = new THREE.Vector3(0, 1, 0);
const down = up.clone().negate();
const ray = new THREE.Raycaster();
const solids = [];
root.traverse(object => { if (object.isMesh && !object.userData.nonSolid) solids.push(object); });
const shown = object => {
  for (let current = object; current; current = current.parent) if (!current.visible) return false;
  return true;
};
let checks = 0;
let contacts = 0;
let frames = 0;
const check = (condition, description) => { checks++; assert.ok(condition, description); };

function support(p, label) {
  // Nudge exact edge samples by less than a rendered pixel to absorb float rounding.
  const visible = court.walkableMeshes.filter(shown);
  for (const offset of [new THREE.Vector3(), new THREE.Vector3(1e-5, 0, 1e-5), new THREE.Vector3(-1e-5, 0, -1e-5)]) {
    ray.set(p.clone().addScaledVector(up, .035).add(offset), down);
    ray.far = .069;
    if (ray.intersectObjects(visible, false).length) {
      check(true, label);
      return;
    }
  }
  check(false, `No foot support: ${label} at ${p.toArray()}`);
}

function clearance(p, label) {
  const visible = solids.filter(shown);
  const offsets = [[0, 0], [.2, 0], [-.2, 0], [0, .2], [0, -.2]];
  for (const [dx, dz] of offsets) {
    ray.set(p.clone().add(new THREE.Vector3(dx, 1.06, dz)), down);
    // A rising floor can be slightly above the feet beneath a leading toe.
    ray.far = .96;
    const hit = ray.intersectObjects(visible, false)[0];
    check(!hit, `${label} inside ${hit?.object.name || hit?.object.geometry.type} at ${hit?.point.toArray()}`);
  }
}

function bounds(object) {
  if (!object.geometry.boundingBox) object.geometry.computeBoundingBox();
  const { min, max } = object.geometry.boundingBox;
  const corners = [];
  for (const x of [min.x, max.x]) for (const y of [min.y, max.y]) for (const z of [min.z, max.z]) {
    corners.push(new THREE.Vector3(x, y, z).applyMatrix4(object.matrixWorld));
  }
  const axes = [0, 1, 2].map(axis => new THREE.Vector3().setFromMatrixColumn(object.matrixWorld, axis).normalize());
  return { corners, axes, box: new THREE.Box3().setFromPoints(corners) };
}

function intersects(a, b) {
  const range = a.box.clone().intersect(b.box);
  if (range.isEmpty() || Math.min(...range.getSize(new THREE.Vector3()).toArray()) < 2e-7) return false;
  const axes = [...a.axes, ...b.axes, ...a.axes.flatMap(axis => b.axes.map(other => axis.clone().cross(other)))];
  return axes.every(axis => {
    if (axis.lengthSq() < 1e-10) return true;
    const first = a.corners.map(point => point.dot(axis));
    const second = b.corners.map(point => point.dot(axis));
    return Math.min(Math.max(...first), Math.max(...second)) - Math.max(Math.min(...first), Math.min(...second)) > 2e-7;
  });
}

const fixedBounds = fixed.filter(object => object.name.endsWith('-support')).map(object => ({ object, bounds: bounds(object) }));
function sweepClear(where) {
  const moving = [rotor.deck.body, ...[...slabs.values()].map(item => item.deck.body)].filter(shown);
  for (const [index, obj] of moving.entries()) {
    const box = bounds(obj);
    for (const other of fixedBounds) check(!intersects(box, other.bounds), `${obj.name} crosses ${other.object.name}: ${where}`);
    for (const other of moving.slice(0, index)) check(!intersects(box, bounds(other)), `${obj.name} crosses ${other.name}: ${where}`);
  }
}

for (const mirror of [0, 1, 2]) for (const shadow of [0, 1, 2]) for (const view of [0, 1, 2]) {
  const state = { mirror, shadow, view };
  court.update(state);
  const name = JSON.stringify(state);
  for (const [a, b] of activeEdges(state)) {
    if (optical.has(key(a, b))) continue;
    const at = position(a, state), end = position(b, state);
    const lateral = end.clone().sub(at).cross(up).normalize();
    const count = Math.ceil(at.distanceTo(end) * 22);
    for (let i = 0; i <= count; i++) {
      const p = at.clone().lerp(end, i / count);
      support(p, `${a} to ${b} in ${name}`);
      if (i % 9 === 0 || i === count) {
        for (const shoe of [-.08, .08]) support(p.clone().addScaledVector(lateral, shoe), `${a} to ${b} shoe in ${name}`);
        clearance(p, `${a} to ${b} in ${name}`);
      }
      contacts++;
    }
  }
  sweepClear(name);
  check(ghost.visible === Boolean(shadow), 'a shadow only exists after leaving it');
  check(court.inspect().shadow.pad === ([null, 'moonPad', 'sunPad'][shadow]), 'the single shadow stands on the held plate');
  check(beams.every(beam => beam.visible === (shadow === 2 && mirror === 2)), 'light only reaches the gate in the final arrangement');
}

for (const shadow of [0, 1, 2]) for (const mirror of [0, 1, 2]) for (const to of [0, 1, 2]) {
  if (mirror === to) continue;
  const state = { mirror, shadow, view: 0 };
  for (let i = 0; i <= 80; i++) {
    court.update(state, { kind: 'mirror', from: state, to, progress: i / 80 });
    sweepClear(`mirror ${mirror} to ${to}, shadow ${shadow}, frame ${i}`);
    frames++;
  }
}

for (const [shadow, to] of [[0, 1], [1, 2]]) {
  const state = { mirror: 1, shadow, view: 2 };
  for (let i = 0; i <= 80; i++) {
    const progress = i / 80;
    court.update(state, { kind: 'shadow', from: state, to, progress });
    const mechanisms = court.inspect();
    check(mechanisms.slabs.moonSlab.extension * mechanisms.slabs.highSlab.extension < 1e-8, 'outgoing bridge closes before the arrival bridge opens');
    check(mechanisms.slabs.sunApron.extension * mechanisms.slabs.highSlab.extension < 1e-8, 'lower apron never remains while the upper route opens');
    if (progress === .5) check(!ghost.visible, 'the old shadow dissolves before the new one appears');
    if (progress < .5 && shadow) check(mechanisms.shadow.pad === 'moonPad', 'the outgoing shadow remains on the moon plate');
    if (progress > .5) check(mechanisms.shadow.pad === (to === 1 ? 'moonPad' : 'sunPad'), 'the visible shadow transfers foot position exactly once');
    sweepClear(`shadow ${shadow} to ${to}, frame ${i}`);
    frames++;
  }
}

function profile(cap) {
  return cap.surfaces.flatMap(surface => {
    const { object } = surface;
    if (!object.geometry.boundingBox) object.geometry.computeBoundingBox();
    const { min, max } = object.geometry.boundingBox;
    const x = surface.index === 0 ? max.x : min.x;
    return [min.y, max.y].flatMap(y => [min.z, max.z].map(z => new THREE.Vector3(x, y, z).applyMatrix4(object.matrixWorld)));
  });
}

for (const seam of MIRROR.illusions) {
  const state = { mirror: 1, shadow: 1, ...seam.when, view: seam.view };
  court.update(state);
  const [a, b] = caps.filter(cap => cap.seam.id === seam.id);
  const axis = vector(MIRROR.views[seam.view].axis).normalize();
  const assemble = p => p.clone().addScaledVector(axis, -p.dot(axis));
  const expected = profile(a).map(assemble);
  for (const point of profile(b).map(assemble)) {
    check(expected.some(other => other.distanceTo(point) < 2e-7), `${seam.id} should align the actual full-width deck profile`);
  }
  check(court.inspect().seamCaps.filter(cap => cap.id === seam.id).every(cap => cap.hidden), `${seam.id} hides the seam end walls when open`);
  for (const view of MIRROR.views.filter(view => view.id !== seam.view)) {
    court.update({ ...state, view: view.id });
    check(!seamIsOpen(seam, { ...state, view: view.id }), `${seam.id} should not connect from view ${view.id}`);
    check(court.inspect().seamCaps.filter(cap => cap.id === seam.id).every(cap => !cap.hidden), `${seam.id} retains end walls from other views`);
  }
}

console.log(JSON.stringify({ checks, pathSamples: contacts, movingFrames: frames, opticalSeams: MIRROR.illusions.length }));
