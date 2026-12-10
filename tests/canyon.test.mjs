import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CANYON, CanyonState, activeEdges, creaturePose, findPath, nodePosition, seamIsOpen, slabExtension,
} from '../dist/canyon-state.js';

const initial = { moss: 0, horn: 0, view: 0 };
const fins = { moss: 2, horn: 1, view: 2 };
const [entry, horn, moss] = CANYON.slabs;
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

function walk(game, id) {
  const route = game.planMove(id);
  assert.ok(route, game.lastError);
  for (const waypoint of route.slice(1)) assert.equal(game.arrive(waypoint), true);
  assert.equal(game.position, id);
  return route;
}

function act(game, kind, value) {
  assert.ok(game.beginAction(kind, value), game.lastError);
  assert.ok(game.finishAction());
}

function enter() {
  const game = new CanyonState();
  game.start();
  return game;
}

function reachBell() {
  const game = enter();
  walk(game, 'mossTalk');
  act(game, 'moss', 1);
  act(game, 'view', 1);
  walk(game, 'hornTalk');
  act(game, 'horn', 1);
  walk(game, 'bellWheel');
  return game;
}

function connected(edges, a, b) {
  return edges.some(([u, v]) => a === u && b === v || a === v && b === u);
}

test('every seam joins complete road edges in exactly its own view', () => {
  for (const seam of CANYON.illusions) {
    const a = nodePosition(seam.a), b = nodePosition(seam.b);
    assert.ok(distance(a, b) > 1);
    const side = { x: seam.direction.z, y: 0, z: -seam.direction.x };
    for (const sign of [-1, 1]) {
      const lateral = sign * CANYON.width / 2;
      const p = { x: a.x + lateral * side.x, y: a.y, z: a.z + lateral * side.z };
      const q = { x: b.x + lateral * side.x, y: b.y, z: b.z + lateral * side.z };
      const delta = { x: q.x - p.x, y: q.y - p.y, z: q.z - p.z };
      for (const { id, axis } of CANYON.views) {
        const crossLength = Math.hypot(
          delta.y * axis.z - delta.z * axis.y, delta.z * axis.x - delta.x * axis.z,
          delta.x * axis.y - delta.y * axis.x,
        );
        const state = { ...initial, ...seam.when, view: id };
        assert.equal(crossLength < 1e-8, id === seam.view);
        assert.equal(seamIsOpen(seam, state), id === seam.view);
        assert.equal(connected(activeEdges(state), seam.a, seam.b), id === seam.view);
      }
    }
    for (const [key, value] of Object.entries(seam.when)) {
      const state = { ...initial, ...seam.when, view: seam.view, [key]: value === 1 ? 0 : 1 };
      assert.equal(seamIsOpen(seam, state), false);
    }
  }
});

test('companions and the double bell require their local conversation or control', () => {
  const game = new CanyonState();
  assert.equal(game.planMove('mossTalk'), null);
  assert.equal(game.beginAction('moss', 1), false);
  game.start();
  assert.equal(game.beginAction('moss', 1), false);
  assert.equal(game.planMove('hornTalk'), null);
  walk(game, 'mossTalk');
  assert.equal(game.beginAction('bell', 2), false);
  assert.equal(game.beginAction('horn', 1), false);
  act(game, 'moss', 1);
  assert.equal(game.beginAction('moss', 1), false);
  assert.equal(game.planMove('courtBend'), null);
  act(game, 'view', 1);
  walk(game, 'rampFoot');
  assert.equal(game.canAction('view', 2), false);
  walk(game, 'hornTalk');
  assert.equal(game.canAction('bell', 2), false);
  assert.equal(game.canAction('moss', 1), false);
  act(game, 'horn', 1);
  walk(game, 'bellWheel');
  act(game, 'bell', 2);
  assert.equal(game.moss, 2);
  assert.equal(game.bell, undefined);
  assert.equal(findPath(game.position, 'mossTalk', game), null);
  act(game, 'bell', 1);
  assert.ok(findPath(game.position, 'mossTalk', game));
});

test('both monsters remain on their walking paths and activate their own slabs on arrival', () => {
  const transitions = [
    ['moss', 0, 1, 'moss', entry], ['moss', 1, 2, 'bell', moss],
    ['moss', 2, 1, 'bell', entry], ['horn', 0, 1, 'horn', horn], ['horn', 1, 0, 'horn', null],
  ];
  for (const [id, from, to, kind, extending] of transitions) {
    const state = { ...initial, [id]: from };
    const { path, stops } = CANYON.creatures[id];
    for (let frame = 0; frame <= 100; frame++) {
      const progress = frame / 100;
      const motion = { from: state, to, kind, progress };
      const pose = creaturePose(id, state, motion);
      assert.ok(path.slice(1).some((b, index) => {
        const a = path[index];
        return Math.abs(distance(a, pose.position) + distance(pose.position, b) - distance(a, b)) < 1e-8;
      }));
      assert.ok(Math.abs(Math.hypot(pose.direction.x, pose.direction.z) - 1) < 1e-8);
      if (pose.walking) {
        assert.equal(pose.stop, null);
        if (extending) assert.equal(slabExtension(extending, state, motion), 0);
      }
      if (progress >= .76) {
        assert.equal(pose.stop, to);
        assert.deepEqual(pose.position, stops[to]);
      }
      if (kind === 'bell' && progress >= .24) {
        assert.equal(slabExtension(to === 2 ? entry : moss, state, motion), 0);
        assert.equal(slabExtension(horn, { ...state, horn: 1 }, { ...motion, from: { ...state, horn: 1 } }), 1);
      }
    }
  }
});

test('both upper slabs and final alignment are required, and only arriving through the gate wins', () => {
  const game = reachBell();
  assert.equal(game.planMove('goal'), null);
  act(game, 'view', 2);
  assert.equal(game.planMove('goal'), null);
  act(game, 'bell', 2);
  walk(game, 'hornTalk');
  act(game, 'horn', 0);
  assert.equal(game.planMove('goal'), null);
  act(game, 'horn', 1);
  act(game, 'view', 0);
  assert.equal(game.planMove('goal'), null);
  act(game, 'view', 2);
  assert.equal(game.won, false);
  assert.deepEqual(walk(game, 'goal').slice(-5), ['finalStem', 'finalNear', 'finalFar', 'exitStem', 'goal']);
  assert.equal(game.won, true);
});

test('walk, mechanism, bell rollback and replay remain transactional', () => {
  const game = reachBell();
  assert.ok(game.beginAction('bell', 2));
  assert.equal(game.moss, 1);
  assert.equal(game.planMove('hornTalk'), null);
  assert.equal(game.undo(), false);
  game.cancelMove();
  assert.ok(game.finishAction());
  assert.equal(game.moss, 2);
  assert.ok(game.undo());
  assert.equal(game.moss, 1);
  assert.equal(game.position, 'bellWheel');
  assert.equal(game.finishAction(), false);
  act(game, 'bell', 2);
  act(game, 'view', 2);
  walk(game, 'goal');
  assert.ok(game.undo());
  assert.equal(game.position, 'bellWheel');
  assert.equal(game.won, false);
  game.reset();
  assert.equal(game.started, true);
  assert.equal(game.position, CANYON.start);
  assert.equal(game.moss, 0);
  assert.equal(game.horn, 0);
  assert.equal(game.snapshot().canUndo, false);
});

test('every reachable puzzle state preserves a way to win without undo or restart', () => {
  const key = state => [state.position, state.view, state.moss, state.horn].join('.');
  const start = { position: CANYON.start, ...initial };
  const seen = new Map([[key(start), start]]);
  const queue = [start];
  const incoming = new Map();
  const wins = new Set();
  for (let cursor = 0; cursor < queue.length; cursor++) {
    const state = queue[cursor], from = key(state);
    if (state.position === CANYON.goal) {
      wins.add(from);
      assert.deepEqual({ moss: state.moss, horn: state.horn, view: state.view }, fins);
      continue;
    }
    const game = Object.assign(enter(), state);
    const next = activeEdges(game).filter(edge => edge.includes(state.position)).map(edge => ({
      ...state, position: edge[edge[0] === state.position ? 1 : 0],
    }));
    for (const [kind, spec] of Object.entries(CANYON.actions)) {
      for (const { value } of spec.options) {
        if (game.canAction(kind, value)) next.push({ ...state, [kind === 'bell' ? 'moss' : kind]: value });
      }
    }
    for (const successor of next) {
      const to = key(successor);
      if (!seen.has(to)) {
        seen.set(to, successor);
        queue.push(successor);
      }
      if (!incoming.has(to)) incoming.set(to, []);
      incoming.get(to).push(from);
    }
  }
  assert.equal(wins.size, 1);
  const canWin = new Set(wins);
  for (const current of canWin) for (const from of incoming.get(current) ?? []) canWin.add(from);
  assert.equal(canWin.size, seen.size);
  console.log(`Canyon audit: ${seen.size} reachable stable states; every state can win.`);
});
