import test from 'node:test';
import assert from 'node:assert/strict';
import { TOWER, TowerState, activeEdges, findPath, nodePosition, controlCandidates, stoneOnPressure } from '../dist/tower-state.js';

const walk = (game, to) => {
  const path = game.planMove(to);
  assert.ok(path, `${game.position} → ${to}: ${game.lastError}`);
  for (const next of path.slice(1)) assert.equal(game.arrive(next), true, next);
  return path;
};
const action = (game, kind, value) => {
  assert.equal(game.beginAction(kind, value), true, `${kind}(${value}): ${game.lastError}`);
  assert.equal(game.finishAction(), true);
};
const enter = () => {
  const game = new TowerState(); game.start(); action(game, 'entry', 1); walk(game, 'lowerW'); return game;
};
const loadUpperArm = game => {
  walk(game, 'lowerTip'); action(game, 'rings', 3); action(game, 'rings', 0);
  walk(game, 'lowerLiftDock'); action(game, 'stone', 'lift'); walk(game, 'lift');
  action(game, 'lift', 1); walk(game, 'upperE'); action(game, 'stone', 'arm');
};
const reachWestDoor = game => {
  loadUpperArm(game);
  walk(game, 'lift'); action(game, 'lift', 0); walk(game, 'lowerTip');
  action(game, 'rings', 1); walk(game, 'lowerN'); action(game, 'view', 1);
  walk(game, 'uwInner');
};

// This executable sequence is used by model tests only; no solution or writable
// state is shipped on the browser's diagnostic object.
export const demoSolution = Object.freeze([
  ['action', 'entry', 1], ['walk', 'lowerW'], ['walk', 'lowerTip'],
  ['action', 'rings', 3], ['action', 'rings', 0], ['walk', 'lowerLiftDock'],
  ['action', 'stone', 'lift'], ['walk', 'lift'], ['action', 'lift', 1],
  ['walk', 'upperE'], ['action', 'stone', 'arm'], ['walk', 'lift'],
  ['action', 'lift', 0], ['walk', 'lowerTip'], ['action', 'rings', 1],
  ['walk', 'lowerN'], ['action', 'view', 1], ['walk', 'uwInner'],
  ['action', 'latch', true], ['action', 'rings', 2], ['walk', 'upperTip'],
  ['action', 'rings', 3], ['walk', 'upperN'], ['action', 'view', 2],
  ['walk', 'crown1'], ['walk', 'goal'],
].map(step => Object.freeze(step)));

test('tower graph retains the entry, shares mesh coordinates and rejects unknown nodes', () => {
  assert.equal(TOWER.nodes.court.kind, 'court');
  assert.equal(TOWER.nodes.lowerE.x, 13.8);
  for (const edge of TOWER.edges) for (const id of edge) assert.ok(Object.hasOwn(TOWER.nodes, id));
  for (const id of ['__proto__', 'constructor', 'missing']) {
    assert.equal(nodePosition(id), null); assert.equal(findPath(id, 'goal'), null);
  }
  assert.equal(findPath('start', 'court'), null);
  assert.ok(findPath('start', 'court', { entryOrientation: 1 }));
});

test('three distinct view axes make exact registered cross-layer connections', () => {
  for (const seam of TOWER.illusions) {
    const a = nodePosition(seam.a, { entryOrientation: 1 }), b = nodePosition(seam.b, { entryOrientation: 1 });
    const axis = TOWER.views[seam.view].axis;
    const k = (b.y - a.y) / axis.y;
    for (const key of ['x', 'y', 'z']) assert.ok(Math.abs(b[key] - a[key] - k * axis[key]) < 1e-9, `${seam.id}.${key}`);
    for (let view = 0; view < 3; view++) {
      const edges = activeEdges({ entryOrientation: 1, view });
      assert.equal(edges.some(([u, v]) => u === seam.a && v === seam.b), view === seam.view);
    }
  }
  assert.equal(activeEdges({ q: 1.5 }).length, 0, 'An interpolated pose never creates walking topology');
});

test('executable complete solution uses linked rotations, stone transfer, two new views and the inner latch', () => {
  const game = new TowerState(); game.start();
  for (const [kind, a, b] of demoSolution) {
    if (kind === 'walk') walk(game, a); else action(game, a, b);
    if (game.position !== 'goal') assert.equal(game.won, false);
  }
  assert.equal(game.position, 'goal'); assert.equal(game.won, true);
  assert.equal(game.latched, true); assert.equal(game.stone, 'arm');
  assert.equal(game.actions, 13); assert.equal(game.rotations, 6); assert.equal(game.viewsChanged, 2);
});

test('bridge rider follows both counter-rotating arms including continuous intermediate poses', () => {
  const lower = nodePosition('lowerTip', { q: .5 }), upper = nodePosition('upperTip', { q: .5 });
  assert.ok(Math.abs(lower.x - upper.x) < 1e-9);
  assert.ok(Math.abs((lower.z + 2) + (upper.z + 2)) < 1e-9);
  assert.ok(Math.abs(Math.hypot(lower.x - 10, lower.z + 2) - 2.6) < 1e-9);
  for (let q = 0; q < 4; q++) {
    const edges = activeEdges({ q });
    assert.ok(edges.some(([a, b]) => a === 'lowerTip' && b === TOWER.ringDocks.lower[q]));
    assert.ok(edges.some(([a, b]) => a === 'upperTip' && b === TOWER.ringDocks.upper[q]));
  }
  const game = enter(); walk(game, 'lowerTip');
  const before = nodePosition(game.position, game); action(game, 'rings', 3);
  assert.equal(game.position, 'lowerTip');
  assert.notDeepEqual(nodePosition(game.position, game), before);
  assert.equal(game.canAction('view', 1), false, 'Cannot turn view while riding a bridge');
});

test('upper bridge insurance prevents the direct lift-to-crown and inside-latch shortcuts', () => {
  const game = enter(); loadUpperArm(game); walk(game, 'upperHub');
  assert.equal(game.beginAction('rings', 1), false); assert.match(game.lastError, /保险销/);
  assert.equal(game.beginAction('rings', 3), false); assert.match(game.lastError, /保险销/);
  assert.equal(game.planMove('uwInner'), null);
  assert.equal(game.planMove('goal'), null);
  assert.equal(controlCandidates('rings', game).includes('upperHub'), false);
});

test('power diverts to the west gate only when the loaded upper arm is at its receiver', () => {
  const game = enter(); loadUpperArm(game);
  assert.equal(game.snapshot().powered, false);
  walk(game, 'lift'); action(game, 'lift', 0); walk(game, 'lowerTip'); action(game, 'rings', 1);
  assert.equal(game.snapshot().powered, true); assert.equal(game.snapshot().gateOpen, true);
  assert.equal(stoneOnPressure(game), true);
  // Inspect the same production rule at the lift's control position.
  const liftControl = new TowerState(); Object.assign(liftControl, game.snapshot(), { position: 'lowerLiftDock' });
  assert.equal(liftControl.canAction('lift', 1), false); assert.match(liftControl.actionError('lift', 1), /动力/);
  action(game, 'rings', 2); assert.equal(game.snapshot().gateOpen, false);
  assert.equal(activeEdges(game).some(([a, b]) => a === 'uwOuter' && b === 'uwInner'), false);
  action(game, 'rings', 1); walk(game, 'lowerN'); action(game, 'view', 1);
  walk(game, 'uwInner'); action(game, 'latch', true);
  action(game, 'rings', 2);
  assert.equal(game.snapshot().powered, false); assert.equal(game.snapshot().gateOpen, true);
  assert.equal(game.snapshot().upperControlsUnlocked, true);
  assert.ok(findPath('crown1', 'goal', game));
});

test('the optional return seam is usable in both directions and disappears under the other views', () => {
  const game = enter();
  walk(game, 'upperS'); assert.equal(game.position, 'upperS');
  assert.equal(game.planMove('upperTip'), null, 'q2 upper arm points west, not south');
  action(game, 'view', 1); assert.equal(game.planMove('lowerW'), null);
  action(game, 'view', 0); walk(game, 'lowerW');
  assert.equal(game.position, 'lowerW');
});

test('lift can carry the traveller and stone together, be recalled empty, and cannot change view', () => {
  const game = enter(); walk(game, 'lowerTip'); action(game, 'rings', 3); action(game, 'rings', 0);
  walk(game, 'lowerLiftDock'); action(game, 'stone', 'lift'); walk(game, 'lift');
  action(game, 'lift', 1);
  assert.equal(game.position, 'lift'); assert.equal(game.stone, 'lift');
  assert.equal(nodePosition('lift', game).y, 6.6);
  assert.equal(nodePosition('lift', { liftLevel: .5 }).y, 5.1);
  assert.equal(game.canAction('view', 1), false);
  walk(game, 'upperLiftDock'); action(game, 'lift', 0);
  assert.equal(game.position, 'upperLiftDock'); assert.equal(game.planMove('lift'), null);
  action(game, 'lift', 1); walk(game, 'lift'); action(game, 'lift', 0); walk(game, 'lowerLiftDock');
  action(game, 'stone', 'base'); assert.equal(game.stone, 'base');
});

test('stone transfer requires the correct floor, east unloading alignment and an actual nearby control', () => {
  const game = enter();
  assert.equal(game.beginAction('stone', 'arm'), false); assert.match(game.lastError, /把手/);
  walk(game, 'lowerTip'); action(game, 'rings', 3); action(game, 'rings', 0);
  walk(game, 'lowerLiftDock');
  assert.equal(game.beginAction('stone', 'arm'), false); assert.match(game.lastError, /升降台转运/);
  action(game, 'stone', 'lift');
  assert.equal(game.beginAction('stone', 'arm'), false); assert.match(game.lastError, /上层/);
  action(game, 'lift', 1); assert.equal(game.planMove('lift'), null);
  action(game, 'lift', 0); walk(game, 'lift'); action(game, 'lift', 1); walk(game, 'upperE'); action(game, 'stone', 'arm');
  action(game, 'stone', 'lift'); assert.equal(game.stone, 'lift');
});

test('only one movement or mechanism transaction runs and topology commits at its end', () => {
  const game = enter(); walk(game, 'lowerTip');
  assert.equal(game.beginAction('rings', 3), true);
  assert.equal(game.q, 2); assert.ok(findPath('lowerTip', 'lowerW', game));
  assert.equal(game.planMove('lowerW'), null); assert.equal(game.beginAction('view', 1), false);
  assert.equal(game.arrive('lowerW'), false); assert.equal(game.undo(), false);
  assert.equal(game.finishAction(), true); assert.equal(game.q, 3);
  assert.equal(game.finishAction(), false);
  const path = game.planMove('lowerS'); assert.ok(path);
  assert.equal(game.beginAction('rings', 0), false); assert.equal(game.arrive('goal'), false);
  for (const id of path.slice(1)) game.arrive(id);
  assert.equal(game.canAction('rings', 0), false, 'Fixed south dock has no bridge control; board the bridge');
});

test('single-step undo restores one complete walk or mechanism and never a half-finished transaction', () => {
  const game = enter(); const before = game.snapshot();
  walk(game, 'lowerTip'); const onBridge = game.snapshot(); action(game, 'rings', 3);
  assert.equal(game.undo(), true); assert.equal(game.q, onBridge.q); assert.equal(game.position, 'lowerTip');
  assert.equal(game.undo(), true); assert.equal(game.position, before.position); assert.equal(game.steps, before.steps);
  walk(game, 'upperS'); const upper = game.snapshot(); action(game, 'view', 2);
  assert.equal(game.undo(), true); assert.equal(game.view, upper.view); assert.equal(game.position, 'upperS');
  const route = game.planMove('court'); assert.ok(route); assert.equal(game.undo(), false);
  assert.equal(game.arrive(route[1]), true); game.cancelMove();
  assert.equal(game.undo(), true); assert.equal(game.position, 'upperS');
});

test('snapshots and action inspection cannot modify live mechanism reservations or undo history', () => {
  const game = enter(); const beforeError = game.lastError;
  assert.equal(game.canAction('invalid', 0), false); assert.equal(game.lastError, beforeError);
  assert.equal(game.beginAction('rings', 3), true);
  const snapshot = game.snapshot(); snapshot.mechanism.value = 0; snapshot.q = 0; snapshot.historyDepth = 900;
  assert.equal(game.mechanism.value, 3); assert.equal(game.q, 2);
  assert.equal(game.finishAction(), true); assert.equal(game.q, 3);
  game.reset(); assert.equal(game.started, true); assert.equal(game.snapshot().canUndo, false);
  assert.equal(game.q, 2); assert.equal(game.entryOrientation, 0); assert.equal(game.stone, 'base');
});

test('every reachable stable state has a route to a win, with no unlatched crown or stone-free door bypass', () => {
  const keys = ['position', 'entryOrientation', 'q', 'view', 'liftLevel', 'stone', 'latched'];
  const key = s => keys.map(k => String(s[k])).join('|');
  const first = new TowerState(); first.start();
  const states = [first.snapshot()], indices = new Map([[key(states[0]), 0]]), incoming = [[]], winning = [];
  const model = new TowerState(); model.start();
  const options = [
    ...[0, 1].map(v => ['entry', v]), ...[0, 1, 2, 3].map(v => ['rings', v]),
    ...[0, 1, 2].map(v => ['view', v]), ...[0, 1].map(v => ['lift', v]),
    ...['base', 'lift', 'arm'].map(v => ['stone', v]), ['latch', true],
  ];
  const add = (next, from) => {
    const k = key(next); let i = indices.get(k);
    if (i === undefined) { i = states.length; indices.set(k, i); states.push(next); incoming.push([]); }
    incoming[i].push(from);
  };
  for (let cursor = 0; cursor < states.length; cursor++) {
    const s = states[cursor];
    if (s.position === 'goal') { assert.equal(s.latched, true, 'No route bypasses the unfolded crown deck'); winning.push(cursor); continue; }
    if (s.position === 'uwInner' && !s.latched) assert.equal(s.stone, 'arm', 'The gate cannot be entered before delivering the statue');
    for (const [a, b] of activeEdges(s)) {
      if (a === s.position) add({ ...s, position: b }, cursor);
      if (b === s.position) add({ ...s, position: a }, cursor);
    }
    Object.assign(model, s, { started: true, moving: false, mechanism: null, won: false });
    for (const [kind, value] of options) {
      if (!model.canAction(kind, value)) continue;
      const property = { entry: 'entryOrientation', rings: 'q', view: 'view', lift: 'liftLevel', stone: 'stone', latch: 'latched' }[kind];
      add({ ...s, [property]: value }, cursor);
    }
  }
  const reachableWin = new Set(winning), queue = [...winning];
  for (let cursor = 0; cursor < queue.length; cursor++) for (const previous of incoming[queue[cursor]]) {
    if (!reachableWin.has(previous)) { reachableWin.add(previous); queue.push(previous); }
  }
  assert.ok(states.length > 5000, `Expected substantial state coverage, got ${states.length}`);
  assert.ok(winning.length > 0);
  const deadlocked = states.filter((_, i) => !reachableWin.has(i));
  assert.equal(deadlocked.length, 0, JSON.stringify(deadlocked.slice(0, 3)));
  console.log(`Tower audit: ${states.length} reachable stable states, ${winning.length} winning states, zero deadlocks or latch bypasses.`);
});
