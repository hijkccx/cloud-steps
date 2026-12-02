import test from 'node:test';
import assert from 'node:assert/strict';
import {
  STAR, StarState, actionOptions, activeEdges, animationPose, controlCandidates,
  findPath, nodeFace, nodePosition, nodeUp,
} from '../dist/star-state.js';

const samePoint = (actual, expected) => {
  for (const key of ['x', 'y', 'z']) assert.ok(Math.abs(actual[key] - expected[key]) < 1e-10);
};

const keyFor = ({ position, tower, cabLow, cabHigh, rail, clutch, panel, view }) =>
  [position, tower, cabLow, cabHigh, rail, clutch, panel, view].join('|');
const initial = () => {
  const game = new StarState();
  game.start();
  return game;
};
const walk = (game, target) => {
  const route = game.planMove(target);
  assert.ok(route, game.lastError);
  for (const step of route.slice(1)) assert.equal(game.arrive(step), true);
  return route;
};
const operate = (game, kind, value) => {
  assert.equal(game.beginAction(kind, value), true, game.lastError);
  assert.equal(game.finishAction(), true);
};
const connected = (before, after, state) => activeEdges(state)
  .some(([a, b]) => (a === before && b === after) || (a === after && b === before));

test('registered optical seams have two parallel complete decks in exactly one viewing direction', () => {
  for (const seam of STAR.illusions) {
    const a = STAR.nodes[seam.a], b = STAR.nodes[seam.b];
    assert.equal(a.face, b.face);
    const axis = STAR.views[seam.view].axis;
    const translation = { x: b.x - a.x, y: b.y - a.y, z: b.z - a.z };
    const scale = translation.y / axis.y;
    samePoint(translation, { x: axis.x * scale, y: axis.y * scale, z: axis.z * scale });
    const before = STAR.nodes[seam.aBank], after = STAR.nodes[seam.bBank];
    for (const [from, to] of [[before, a], [b, after]]) {
      const distance = Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z);
      samePoint({ x: (to.x - from.x) / distance, y: (to.y - from.y) / distance, z: (to.z - from.z) / distance }, seam.direction);
    }
    for (const view of STAR.views) assert.equal(connected(seam.a, seam.b, { view: view.id }), view.id === seam.view);
  }
});

test('tower opens matching architecture on all faces without remote control', () => {
  const game = initial();
  assert.equal(game.beginAction('tower', 1), false);
  walk(game, 'floorWheel');
  for (const phase of [1, 2, 0]) {
    operate(game, 'tower', phase);
    for (const link of STAR.towerLinks) assert.equal(connected(link.a, link.b, game), link.phase === phase);
  }
  assert.deepEqual(controlCandidates('tower', game), ['floorWheel']);
  assert.deepEqual(controlCandidates('tower', { position: 'wallRise' }), ['wallWheel']);
  assert.deepEqual(controlCandidates('tower', { position: 'foldWheel' }), ['roofWheel']);
});

test('lower and upper cabs remain seated while changing both support and orientation', () => {
  const game = initial();
  walk(game, 'floorWheel');
  assert.equal(game.planMove('cabLow'), null);
  operate(game, 'tower', 1);
  walk(game, 'cabLow');
  for (const [id, before, after, poses] of [
    ['cabLow', 'floor', 'wall', [0, 1]],
    ['cabHigh', 'wall', 'roof', [0, 1]],
  ]) {
    const states = poses.map(value => ({ [id]: value }));
    assert.equal(nodeFace(id, states[0]), before);
    assert.equal(nodeFace(id, states[1]), after);
    samePoint(nodeUp(id, states[0]), nodeUp(STAR.cabins[id].docks[0]));
    samePoint(nodeUp(id, states[1]), nodeUp(STAR.cabins[id].docks[1]));
    const intermediate = animationPose(states[0], { kind: id, from: states[0], to: 1, progress: .5 });
    const seat = nodePosition(id, intermediate), up = nodeUp(id, intermediate);
    assert.ok(seat);
    const pivot = STAR.cabins[id].pivot;
    samePoint({ x: seat.x + .95 * up.x, y: seat.y + .95 * up.y, z: seat.z + .95 * up.z }, pivot);
  }
  assert.equal(game.beginAction('cabLow', 1), true);
  assert.equal(game.planMove('lowWallDock'), null);
  assert.equal(game.beginAction('view', 1), false);
  assert.equal(game.finishAction(), true);
  assert.equal(game.snapshot().face, 'wall');
  assert.equal(game.planMove('floorWheel'), null);
  assert.equal(game.undo(), true);
  assert.equal(game.snapshot().face, 'floor');
  assert.equal(game.position, 'cabLow');
});

test('one physical board alternates between the compulsory wall route and final roof bridge', () => {
  const upright = { panel: 0 }, folded = { panel: 1 };
  assert.ok(findPath('wallInEdge', 'wallOutEdge', upright)?.includes('panelWallIn'));
  assert.equal(findPath('wallInEdge', 'wallOutEdge', folded), null);
  assert.equal(findPath('roofFinalBank', 'panelRoofIn', upright), null);
  assert.equal(findPath('panelRoofIn', 'panelRoofOut', upright), null);
  assert.deepEqual(findPath('panelRoofIn', 'panelRoofOut', folded), ['panelRoofIn', 'panelRoofOut']);
  assert.equal(STAR.controlNodes.panel.includes('panelWallIn'), false);
  assert.equal(STAR.controlNodes.panel.includes('panelRoofOut'), false);
});

test('roof shuttle stops at one dock at a time and only its passenger can send it to the next station', () => {
  const { docks, x, y, z, spacing, length } = STAR.shuttle;
  for (const [rail, dock] of docks.entries()) {
    const stop = nodePosition('shuttle', { rail });
    const edgeZ = stop.z + (rail === 1 ? -1 : 1) * length / 2;
    samePoint(stop, { x: x + rail * spacing, y, z });
    samePoint(nodePosition(dock), { ...stop, z: edgeZ });
    assert.equal(nodeFace('shuttle', { rail }), 'roof');
    samePoint(nodeUp('shuttle', { rail }), nodeUp(dock));
    for (const other of docks) assert.equal(connected('shuttle', other, { rail }), other === dock);
  }

  const game = initial();
  assert.deepEqual(controlCandidates('rail', game), ['shuttle']);
  assert.deepEqual(controlCandidates('clutch', game), ['clutchWheel']);
  assert.equal(game.beginAction('rail', 1), false);
  assert.equal(game.beginAction('clutch', 1), false);
  Object.assign(game, { position: 'shuttle' });
  assert.equal(game.beginAction('rail', 2), false);
  assert.equal(game.beginAction('rail', 1), true);
  assert.equal(game.planMove('foldDock'), null);
  const half = animationPose(game.snapshot(), { kind: 'rail', to: 1, progress: .5 });
  samePoint(nodePosition('shuttle', half), { x: x + spacing / 2, y, z });
  assert.equal(game.finishAction(), true);
  assert.equal(game.position, 'shuttle');
  assert.equal(game.snapshot().rail, 1);
  assert.equal(game.undo(), true);
  assert.equal(game.snapshot().rail, 0);
});

test('the east lever opens and closes the physical route from the middle berth', () => {
  const game = initial();
  Object.assign(game, { position: 'shuttle', rail: 1 });
  assert.equal(game.planMove('foldWheel'), null);
  assert.deepEqual(walk(game, 'foldDock'), ['shuttle', 'foldDock']);
  assert.equal(game.beginAction('clutch', 1), false);
  walk(game, 'shuttle');
  operate(game, 'rail', 2);
  walk(game, 'clutchWheel');
  operate(game, 'clutch', 1);
  const { a, b } = STAR.clutchLink;
  assert.equal(connected(a, b, game), true);
  operate(game, 'clutch', 0);
  assert.equal(connected(a, b, game), false);
  assert.equal(game.undo(), true);
  assert.equal(game.snapshot().clutch, 1);
  walk(game, 'shuttle');
  operate(game, 'rail', 1);
  assert.deepEqual(walk(game, 'foldWheel'), ['shuttle', 'foldDock', 'foldBank', 'foldWheel']);
  assert.equal(game.reset().clutch, 0);
  assert.equal(game.snapshot().rail, 0);
});

test('complete solution changes surface twice and repurposes the wall to reach the actual exit', () => {
  const game = initial();
  walk(game, 'floorWheel'); operate(game, 'tower', 1);
  walk(game, 'cabLow'); operate(game, 'cabLow', 1);
  assert.ok(walk(game, 'wallWheel').includes('panelWallOut'));
  operate(game, 'tower', 2);
  walk(game, 'cabHigh'); operate(game, 'cabHigh', 1);
  walk(game, 'roofWheel');
  assert.equal(game.planMove('foldWheel'), null);
  operate(game, 'view', 2);
  assert.ok(walk(game, 'shuttle').includes('roofMirrorNear'));
  operate(game, 'rail', 1);
  assert.equal(game.planMove('foldWheel'), null);
  operate(game, 'rail', 2);
  walk(game, 'clutchWheel'); operate(game, 'clutch', 1);
  walk(game, 'shuttle'); operate(game, 'rail', 1);
  walk(game, 'foldWheel');
  operate(game, 'panel', 1);
  walk(game, 'shuttle'); operate(game, 'rail', 0);
  walk(game, 'roofWheel'); operate(game, 'tower', 1);
  assert.equal(game.planMove('goal'), null);
  operate(game, 'view', 1);
  assert.equal(game.won, false);
  assert.ok(walk(game, 'goal').includes('panelRoofOut'));
  assert.equal(game.position, STAR.goal);
  assert.equal(game.snapshot().face, 'roof');
  assert.equal(game.won, true);
  assert.equal(game.actions, 13);
  assert.equal(game.viewsChanged, 2);
  assert.equal(game.undo(), true);
  assert.equal(game.position, 'roofWheel');
  assert.equal(game.won, false);
});

test('every reachable stable state can still win without restarting and the puzzle requires 13 actions', () => {
  const start = initial().snapshot();
  const all = new Map([[keyFor(start), start]]);
  const outgoing = new Map();
  const incoming = new Map();
  const queue = [start], terminal = [];
  const actionCost = new Map();
  for (let cursor = 0; cursor < queue.length; cursor++) {
    const current = queue[cursor], source = keyFor(current);
    if (current.position === STAR.goal) {
      terminal.push(source);
      assert.equal(current.cabLow, 1);
      assert.equal(current.cabHigh, 1);
      assert.equal(current.tower, 1);
      assert.equal(current.panel, 1);
      assert.equal(current.view, 1);
      assert.equal(current.rail, 0);
      continue;
    }
    const states = [];
    for (const [a, b] of activeEdges(current)) {
      if (current.position === a) states.push([{ ...current, position: b }, 0]);
      if (current.position === b) states.push([{ ...current, position: a }, 0]);
    }
    const game = initial();
    Object.assign(game, current);
    for (const kind of Object.keys(STAR.actions)) {
      for (const { value } of actionOptions(kind)) {
        if (game.canAction(kind, value)) states.push([{ ...current, [kind]: value }, 1]);
      }
    }
    for (const [state, cost] of states) {
      const target = keyFor(state);
      if (!all.has(target)) {
        all.set(target, state);
        queue.push(state);
      }
      if (!outgoing.has(source)) outgoing.set(source, []);
      outgoing.get(source).push({ target, cost });
      if (!incoming.has(target)) incoming.set(target, []);
      incoming.get(target).push(source);
    }
  }
  assert.ok(terminal.length > 0, 'there must be an actual winning state');
  const reachableFromWinner = new Set(terminal), backwards = [...terminal];
  for (let cursor = 0; cursor < backwards.length; cursor++) {
    for (const prior of incoming.get(backwards[cursor]) ?? []) {
      if (reachableFromWinner.has(prior)) continue;
      reachableFromWinner.add(prior);
      backwards.push(prior);
    }
  }
  assert.equal(reachableFromWinner.size, all.size, [...all.keys()].filter(key => !reachableFromWinner.has(key)).join('\n'));
  const startKey = keyFor(start), pending = [startKey];
  actionCost.set(startKey, 0);
  for (let cursor = 0; cursor < pending.length; cursor++) {
    const from = pending[cursor];
    for (const { target, cost } of outgoing.get(from) ?? []) {
      const candidate = actionCost.get(from) + cost;
      if (candidate >= (actionCost.get(target) ?? Infinity)) continue;
      actionCost.set(target, candidate);
      pending.push(target);
    }
  }
  const minimum = Math.min(...terminal.map(key => actionCost.get(key)));
  assert.equal(minimum, 13);
  console.log('Star audit: ' + all.size + ' reachable stable states; no deadlocks; ' + minimum + ' required mechanism actions.');
});
