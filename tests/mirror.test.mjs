import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MIRROR, MirrorState, actionOptions, activeEdges, animationPose, bridgePose, controlCandidates,
  findPath, nodePosition, nodeUp, seamIsOpen, slabExtension,
} from '../dist/mirror-state.js';

const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} differs from ${expected}`);
const samePoint = (actual, expected) => {
  for (const axis of ['x', 'y', 'z']) near(actual[axis], expected[axis]);
};
const difference = (from, to) => ({ x: to.x - from.x, y: to.y - from.y, z: to.z - from.z });
const stretch = (p, scale) => ({ x: p.x * scale, y: p.y * scale, z: p.z * scale });
const unit = p => stretch(p, 1 / Math.hypot(p.x, p.y, p.z));
const initial = () => {
  const game = new MirrorState();
  game.start();
  return game;
};
const walk = (game, destination) => {
  const route = game.planMove(destination);
  assert.ok(route, game.lastError);
  for (const to of route.slice(1)) assert.equal(game.arrive(to), true);
  return route;
};
const operate = (game, kind, value) => {
  assert.equal(game.beginAction(kind, value), true, game.lastError);
  assert.equal(game.finishAction(), true);
};
const joined = (a, b, snapshot) => activeEdges(snapshot)
  .some(([from, to]) => (from === a && to === b) || (from === b && to === a));

test('each optical connection preserves the full transverse width along only its registered view axis', () => {
  for (const seam of MIRROR.illusions) {
    const [a, b, from, to] = [seam.a, seam.b, seam.aBank, seam.bBank].map(id => nodePosition(id));
    const translation = difference(a, b);
    const axis = MIRROR.views[seam.view].axis;
    samePoint(translation, stretch(axis, translation.y / axis.y));
    samePoint(unit(difference(from, a)), seam.direction);
    samePoint(unit(difference(b, to)), seam.direction);
    samePoint(nodeUp(seam.a), nodeUp(seam.b));

    for (const view of MIRROR.views) {
      const conditions = { ...seam.when, view: view.id };
      assert.equal(seamIsOpen(seam, conditions), view.id === seam.view);
      assert.equal(joined(seam.a, seam.b, conditions), view.id === seam.view);
      if (view.id !== seam.view) {
        const camera = unit(view.axis);
        const dot = camera.x * translation.x + camera.y * translation.y + camera.z * translation.z;
        assert.ok(Math.hypot(translation.x - camera.x * dot, translation.y - camera.y * dot, translation.z - camera.z * dot) > .9);
      }
    }
    for (const condition of Object.keys(seam.when)) {
      assert.equal(joined(seam.a, seam.b, { ...seam.when, view: seam.view, [condition]: 0 }), false);
    }
  }
});

test('one mirror deck reaches disjoint landings and contracts clear of them before swinging', () => {
  const { bridge } = MIRROR;
  const [left, right] = bridge.ends;
  const phase = mirror => ({ mirror, shadow: 1 });
  samePoint(nodePosition(left, phase(1)), { x: -2.4, y: 2.6, z: 0 });
  samePoint(nodePosition(right, phase(1)), { x: 2.4, y: 2.6, z: 0 });
  samePoint(nodePosition(right, phase(2)), { x: 0, y: 2.6, z: 2.4 });
  samePoint(nodePosition(left, phase(2)), { x: 0, y: 2.6, z: -2.4 });
  assert.equal(findPath('centerWheel', 'sunPad', phase(0)), null);
  assert.deepEqual(findPath('centerWheel', 'sunPad', phase(1)), ['centerWheel', 'centerDock', left, right, 'sunDock', 'sunPad']);
  assert.deepEqual(findPath('highWheel', 'exitNear', phase(2)), ['highWheel', 'highDock', right, left, 'goalDock', 'exitNear']);
  assert.equal(findPath('highWheel', 'exitNear', phase(1)), null);
  for (const from of [0, 1, 2]) {
    for (const to of [0, 1, 2].filter(value => value !== from)) {
      for (let frame = 0; frame <= 100; frame++) {
        const snapshot = phase(from);
        const motion = { kind: 'mirror', from: snapshot, to, progress: frame / 100 };
        const pose = bridgePose(snapshot, motion);
        if (frame > 22 && frame < 78) {
          assert.ok(Math.hypot(pose.halfLength, bridge.width / 2) < bridge.halfLength);
        }
        if (frame === 0 || frame === 100) near(pose.angle, bridge.angles[frame === 0 ? from : to]);
        if (frame <= 22) near(pose.angle, bridge.angles[from]);
        if (frame >= 78) near(pose.angle, bridge.angles[to]);
        const moving = animationPose(snapshot, motion);
        const a = nodePosition(left, moving), b = nodePosition(right, moving);
        near(Math.hypot(b.x - a.x, b.z - a.z), pose.halfLength * 2);
      }
    }
  }
});

test('controls are local and a shadow handoff retracts both old slabs before extending the new one', () => {
  const game = initial();
  const [moonSlab, sunApron, highSlab] = MIRROR.slabs;
  assert.deepEqual(controlCandidates('shadow'), ['moonPad', 'sunPad']);
  assert.equal(game.beginAction('shadow', 1), false);
  assert.equal(game.beginAction('mirror', 1), false);
  walk(game, 'moonPad');
  assert.equal(game.beginAction('shadow', 2), false);
  operate(game, 'shadow', 1);
  assert.equal(game.planMove('centerWheel'), null);
  operate(game, 'view', 1);
  walk(game, 'centerWheel');
  operate(game, 'mirror', 1);
  walk(game, 'sunPad');
  const sun = game.snapshot();
  assert.equal(sun.shadow, 1);
  assert.equal(game.beginAction('shadow', 1), false);
  assert.equal(game.beginAction('shadow', 2), true);
  assert.equal(game.planMove('sunRampTop'), null);
  assert.equal(game.undo(), false);
  for (let i = 0; i <= 20; i++) {
    const motion = { kind: 'shadow', to: 2, progress: i / 20, from: sun };
    const slabStates = MIRROR.slabs.map(slab => slabExtension(slab, sun, motion));
    assert.ok(slabStates.every(value => value >= 0 && value <= 1));
    assert.equal(slabStates[0], slabStates[1]);
    assert.equal(slabStates[0] * slabStates[2], 0);
  }
  assert.equal(game.shadow, 1);
  assert.deepEqual(MIRROR.slabs.map(slab => slabExtension(slab, game.snapshot())), [1, 1, 0]);
  assert.equal(game.finishAction(), true);
  assert.deepEqual(MIRROR.slabs.map(slab => slabExtension(slab, game.snapshot())), [0, 0, 1]);
  assert.equal(joined(moonSlab.a, moonSlab.b, game), false);
  assert.equal(joined(sunApron.a, sunApron.b, game), false);
  assert.equal(joined(highSlab.a, highSlab.b, game), true);
  assert.equal(game.planMove('centerWheel'), null);
  assert.equal(game.undo(), true);
  assert.equal(game.position, 'sunPad');
  assert.equal(game.shadow, 1);
  assert.deepEqual(MIRROR.slabs.map(slab => slabExtension(slab, game.snapshot())), [1, 1, 0]);
});

test('reaching the light door requires all three view seams, the handoff, and walking the mirror twice', () => {
  const game = new MirrorState();
  assert.equal(game.planMove('moonPad'), null);
  game.start();
  assert.equal(game.planMove('goal'), null);
  walk(game, 'moonPad');
  operate(game, 'shadow', 1);
  operate(game, 'view', 1);
  assert.ok(walk(game, 'centerWheel').includes('moonNear'));
  operate(game, 'mirror', 1);
  assert.ok(walk(game, 'sunPad').includes('bridgeB'));
  assert.equal(game.planMove('highWheel'), null);
  operate(game, 'shadow', 2);
  assert.equal(game.planMove('highWheel'), null);
  operate(game, 'view', 2);
  assert.ok(walk(game, 'highWheel').includes('sunNear'));
  operate(game, 'mirror', 2);
  assert.equal(game.planMove('goal'), null);
  operate(game, 'view', 0);
  assert.equal(game.won, false);
  assert.ok(walk(game, 'goal').includes('bridgeA'));
  assert.equal(game.won, true);
  assert.equal(game.actions, 7);
  assert.equal(game.rotations, 2);
  assert.equal(game.viewsChanged, 3);
  assert.equal(game.undo(), true);
  assert.equal(game.won, false);
  assert.equal(game.position, 'highWheel');
  assert.equal(game.reset().started, true);
  assert.equal(game.snapshot().canUndo, false);
  assert.deepEqual([game.position, game.shadow, game.mirror, game.view], ['start', 0, 0, 0]);
});

test('movement, rotation and undo commit at whole transaction boundaries', () => {
  const game = initial();
  const route = game.planMove('moonStem');
  assert.deepEqual(route, ['start', 'moonPad', 'moonStem']);
  assert.equal(game.beginAction('view', 1), false);
  assert.equal(game.arrive('moonStem'), false);
  assert.equal(game.arrive('moonPad'), true);
  assert.equal(game.undo(), false);
  game.cancelMove();
  assert.equal(game.snapshot().steps, 1);
  assert.equal(game.undo(), true);
  assert.equal(game.position, 'start');
  assert.equal(game.snapshot().steps, 0);
  walk(game, 'moonPad');
  assert.equal(game.beginAction('shadow', 1), true);
  const inspected = game.snapshot();
  inspected.mechanism.value = 2;
  assert.equal(game.finishAction(), true);
  assert.equal(game.shadow, 1);
  assert.equal(game.reset().mechanism, null);
  assert.equal(game.undo(), false);
});

test('every reachable stable state has a non-undo winning continuation and none bypass the handoff', () => {
  const keyOf = ({ position, shadow, mirror, view }) => [position, shadow, mirror, view].join('|');
  const first = initial().snapshot();
  const states = new Map([[keyOf(first), first]]);
  const successors = new Map(), parents = new Map(), terminals = [];
  const queue = [first];
  for (let index = 0; index < queue.length; index++) {
    const current = queue[index], key = keyOf(current);
    if (current.position === MIRROR.goal) {
      assert.deepEqual([current.shadow, current.mirror, current.view], [2, 2, 0]);
      terminals.push(key);
      continue;
    }
    const candidates = [];
    for (const [a, b] of activeEdges(current)) {
      if (current.position === a) candidates.push([{ ...current, position: b }, 0]);
      if (current.position === b) candidates.push([{ ...current, position: a }, 0]);
    }
    const game = initial();
    Object.assign(game, current);
    for (const kind of Object.keys(MIRROR.actions)) {
      for (const { value } of actionOptions(kind)) {
        if (game.canAction(kind, value)) candidates.push([{ ...current, [kind]: value }, 1]);
      }
    }
    const edges = [];
    for (const [next, cost] of candidates) {
      const target = keyOf(next);
      if (!states.has(target)) {
        states.set(target, next);
        queue.push(next);
      }
      if (!parents.has(target)) parents.set(target, []);
      parents.get(target).push(key);
      edges.push({ target, cost });
    }
    successors.set(key, edges);
  }
  assert.equal(terminals.length, 1);
  const backwards = [...terminals], recoverable = new Set(backwards);
  for (let index = 0; index < backwards.length; index++) {
    for (const parent of parents.get(backwards[index]) ?? []) {
      if (recoverable.has(parent)) continue;
      recoverable.add(parent);
      backwards.push(parent);
    }
  }
  assert.equal(recoverable.size, states.size, [...states.keys()].filter(key => !recoverable.has(key)).join('\n'));
  const pending = [keyOf(first)], best = new Map([[pending[0], 0]]);
  for (let index = 0; index < pending.length; index++) {
    const source = pending[index];
    for (const { target, cost } of successors.get(source) ?? []) {
      const candidate = best.get(source) + cost;
      if (candidate >= (best.get(target) ?? Infinity)) continue;
      best.set(target, candidate);
      pending.push(target);
    }
  }
  const minimum = best.get(terminals[0]);
  assert.equal(minimum, 7);
  console.log(`Mirror audit: ${states.size} reachable stable states, no dead ends, ${minimum} required mechanism actions.`);
});
