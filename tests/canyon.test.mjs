import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CANYON, CanyonState, actionField, activeEdges, creaturePose, findPath, nodePosition, seamIsOpen, slabExtension,
} from '../dist/canyon-state.js';

const initial = { moss: 0, horn: 0, view: 0, counterweight: 0 };
const finished = { moss: 2, horn: 2, view: 2, counterweight: 1 };
const [entry, horn, moss, echo, returnSpan] = CANYON.slabs;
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

function reachEcho() {
  const game = reachBell();
  act(game, 'bell', 3);
  act(game, 'view', 0);
  walk(game, 'echoCounter');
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

test('companions, bells and the counterweight each require their own local controls', () => {
  const game = new CanyonState();
  assert.equal(game.planMove('mossTalk'), null);
  assert.equal(game.beginAction('moss', 1), false);
  game.start();
  assert.equal(game.beginAction('moss', 1), false);
  assert.equal(game.planMove('hornTalk'), null);
  walk(game, 'mossTalk');
  assert.equal(game.beginAction('bell', 3), false);
  assert.equal(game.beginAction('horn', 1), false);
  act(game, 'moss', 1);
  assert.equal(game.beginAction('moss', 1), false);
  assert.equal(game.planMove('courtBend'), null);
  act(game, 'view', 1);
  walk(game, 'rampFoot');
  assert.equal(game.canAction('view', 2), false);
  walk(game, 'hornTalk');
  assert.equal(game.canAction('bell', 3), false);
  assert.equal(game.canAction('moss', 1), false);
  act(game, 'horn', 1);
  walk(game, 'bellWheel');
  assert.equal(game.canAction('bell', 2), false);
  assert.equal(game.canAction('echoBell', 2), false);
  assert.equal(game.canAction('counterweight', 1), false);
  act(game, 'bell', 3);
  assert.equal(game.moss, 3);
  assert.equal(game.bell, undefined);
  assert.equal(findPath(game.position, 'mossTalk', game), null);
  act(game, 'bell', 1);
  assert.ok(findPath(game.position, 'mossTalk', game));
});

test('both monsters remain on their walking paths and activate their own slabs on arrival', () => {
  const transitions = [
    { id: 'moss', from: 0, to: 1, kind: 'moss', extends: [entry] },
    { id: 'moss', from: 1, to: 3, kind: 'bell', extra: { horn: 1 }, retracts: [entry], extends: [echo] },
    { id: 'moss', from: 3, to: 1, kind: 'bell', extra: { horn: 1 }, retracts: [echo], extends: [entry] },
    { id: 'moss', from: 3, to: 2, kind: 'echoBell', extra: { horn: 1, counterweight: 1 }, retracts: [echo], extends: [moss, returnSpan] },
    { id: 'moss', from: 2, to: 3, kind: 'echoBell', extra: { horn: 1, counterweight: 1 }, retracts: [moss, returnSpan], extends: [echo] },
    { id: 'horn', from: 0, to: 1, kind: 'horn', extra: { moss: 3 }, extends: [echo] },
    { id: 'horn', from: 1, to: 2, kind: 'horn', extra: { moss: 2, counterweight: 1 }, extends: [horn] },
    { id: 'horn', from: 2, to: 0, kind: 'horn', extra: { counterweight: 1 }, retracts: [horn] },
  ];
  for (const transition of transitions) {
    const { id, from, to, kind, extra, retracts = [], extends: extending = [] } = transition;
    const state = { ...initial, ...extra, [id]: from };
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
        for (const slab of extending) assert.equal(slabExtension(slab, state, motion), 0);
      }
      if (progress >= .76) {
        assert.equal(pose.stop, to);
        assert.deepEqual(pose.position, stops[to]);
      }
      if (progress >= .24) for (const slab of retracts) assert.equal(slabExtension(slab, state, motion), 0);
      if (progress === 1) for (const slab of extending) assert.equal(slabExtension(slab, state, motion), 1);
    }
  }
});

test('reaching the echo tower requires both companions and alignment', () => {
  const game = reachBell();
  assert.equal(game.planMove('echoCounter'), null);
  act(game, 'bell', 3);
  assert.equal(game.planMove('echoCounter'), null);
  walk(game, 'hornTalk');
  act(game, 'horn', 2);
  act(game, 'view', 0);
  assert.equal(game.planMove('echoCounter'), null);
  act(game, 'horn', 1);
  assert.ok(walk(game, 'echoCounter').includes('echoNear'));
});

test('a switched-off outbound bridge requires restoring it or preparing the alternate return', () => {
  const game = reachEcho();
  walk(game, 'echoBellWheel');
  act(game, 'echoBell', 2);
  assert.equal(game.planMove('hornTalk'), null);
  act(game, 'view', 1);
  assert.equal(game.planMove('hornTalk'), null);
  walk(game, 'echoCounter');
  assert.equal(game.canAction('counterweight', 1), false);
  assert.match(game.actionError('counterweight', 1), /拉索已经绷紧/);
  walk(game, 'echoBellWheel');
  act(game, 'echoBell', 3);
  act(game, 'view', 0);
  assert.ok(findPath(game.position, 'hornTalk', game)?.includes('echoNear'));
  walk(game, 'echoCounter');
  act(game, 'counterweight', 1);
  assert.equal(slabExtension(returnSpan, game.snapshot()), 0);
  walk(game, 'echoBellWheel');
  act(game, 'echoBell', 2);
  assert.equal(game.planMove('hornTalk'), null);
  act(game, 'view', 1);
  const home = walk(game, 'hornTalk');
  assert.ok(home.includes('returnNear') && home.includes('returnFar'));
  assert.ok(!home.includes('echoNear'));
});

test('the whole route requires preparing the return, reassigning rock support, and walking through the gate', () => {
  const game = reachEcho();
  act(game, 'counterweight', 1);
  walk(game, 'echoBellWheel');
  act(game, 'echoBell', 2);
  act(game, 'view', 1);
  walk(game, 'hornTalk');
  act(game, 'view', 2);
  assert.equal(game.planMove('goal'), null);
  act(game, 'horn', 2);
  act(game, 'view', 0);
  assert.equal(game.planMove('goal'), null);
  act(game, 'view', 2);
  assert.equal(game.won, false);
  assert.deepEqual(walk(game, 'goal').slice(-5), ['finalStem', 'finalNear', 'finalFar', 'exitStem', 'goal']);
  assert.equal(game.won, true);
});

test('walk, mechanism, bell rollback and replay remain transactional', () => {
  const game = reachBell();
  assert.ok(game.beginAction('bell', 3));
  assert.equal(game.moss, 1);
  assert.equal(game.planMove('hornTalk'), null);
  assert.equal(game.undo(), false);
  game.cancelMove();
  assert.ok(game.finishAction());
  assert.equal(game.moss, 3);
  assert.ok(game.undo());
  assert.equal(game.moss, 1);
  assert.equal(game.position, 'bellWheel');
  assert.equal(game.finishAction(), false);
  act(game, 'bell', 3);
  act(game, 'view', 0);
  walk(game, 'echoCounter');
  act(game, 'counterweight', 1);
  assert.ok(game.undo());
  assert.equal(game.counterweight, 0);
  assert.equal(game.position, 'echoCounter');
  assert.equal(game.won, false);
  game.reset();
  assert.equal(game.started, true);
  assert.equal(game.position, CANYON.start);
  assert.equal(game.moss, 0);
  assert.equal(game.horn, 0);
  assert.equal(game.counterweight, 0);
  assert.equal(game.snapshot().canUndo, false);
});

test('every reachable puzzle state preserves a win and the shortest route uses ten actions', () => {
  const key = state => [state.position, state.view, state.moss, state.horn, state.counterweight].join('.');
  const start = { position: CANYON.start, ...initial };
  const seen = new Map([[key(start), start]]);
  const queue = [start];
  const incoming = new Map();
  const outgoing = new Map();
  const wins = new Set();
  for (let cursor = 0; cursor < queue.length; cursor++) {
    const state = queue[cursor], from = key(state);
    if (state.position === CANYON.goal) {
      wins.add(from);
      for (const [field, value] of Object.entries(finished)) assert.equal(state[field], value);
      continue;
    }
    const game = Object.assign(enter(), state);
    const next = activeEdges(game).filter(edge => edge.includes(state.position)).map(edge => ({
      cost: 0, state: { ...state, position: edge[edge[0] === state.position ? 1 : 0] },
    }));
    for (const [kind, spec] of Object.entries(CANYON.actions)) {
      for (const { value } of spec.options) {
        if (game.canAction(kind, value)) next.push({ cost: 1, state: { ...state, [actionField(kind)]: value } });
      }
    }
    outgoing.set(from, next.map(edge => ({ cost: edge.cost, to: key(edge.state) })));
    for (const { state: successor } of next) {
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

  const layers = [new Set([key(start)])];
  const actionCounts = new Map([[key(start), 0]]);
  let minimum;
  for (let cost = 0; cost < layers.length && minimum === undefined; cost++) {
    for (const from of layers[cost]) {
      if (actionCounts.get(from) !== cost) continue;
      if (wins.has(from)) {
        minimum = cost;
        break;
      }
      for (const edge of outgoing.get(from)) {
        const nextCost = cost + edge.cost;
        if ((actionCounts.get(edge.to) ?? Infinity) <= nextCost) continue;
        actionCounts.set(edge.to, nextCost);
        (layers[nextCost] ??= new Set()).add(edge.to);
      }
    }
  }
  assert.equal(minimum, 10);
  console.log(`Canyon audit: ${seen.size} reachable stable states, every state can win, shortest route ${minimum} mechanism actions.`);
});
