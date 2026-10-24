import test from 'node:test';
import assert from 'node:assert/strict';
import { PUZZLE, PuzzleState, findPath, nodePosition } from '../dist/puzzle.js';
import { LAYOUT } from '../dist/puzzle-layout.js';

const walk = (game, target) => {
  const route = game.planMove(target);
  assert.ok(route, `No route ${game.position} → ${target}: ${game.lastError}`);
  for (const id of route.slice(1)) assert.equal(game.arrive(id), true, id);
  return route;
};
const action = (game, kind, value) => {
  assert.equal(game.beginAction(kind, value), true, game.lastError);
  assert.equal(game.finishAction(), true);
};
const enter = () => {
  const game = new PuzzleState(); game.start();
  assert.equal(game.beginRotation(), true); assert.equal(game.finishRotation(), true);
  walk(game, 'court');
  return game;
};
const power = (game, value) => { walk(game, LAYOUT.controlNodes.statue); action(game, 'statue', value); };
const takeSun = game => {
  power(game, 0); walk(game, 'lift'); action(game, 'lift', 1); walk(game, 'sun');
};
const takeMoon = game => {
  power(game, 2); walk(game, LAYOUT.controlNodes.slide1); action(game, 'slide1', 2);
  walk(game, LAYOUT.controlNodes.slide2); action(game, 'slide2', 2); walk(game, 'moon');
};

test('expanded graph preserves the entry and describes all mechanism positions', () => {
  assert.equal(PUZZLE.start, 'start'); assert.equal(PUZZLE.goal, 'goal');
  assert.equal(PUZZLE.nodes.court.kind, 'court');
  assert.equal(PUZZLE.nodes.goal.x, 25.2);
  for (const edge of PUZZLE.edges) for (const id of edge) assert.ok(Object.hasOwn(PUZZLE.nodes, id));
  assert.equal(findPath('start', 'court'), null);
  assert.ok(findPath('start', 'seam'));
  assert.ok(findPath('start', 'court', { orientation: 1 }));
  for (const id of ['__proto__', 'constructor', 'missing']) {
    assert.equal(nodePosition(id), null);
    assert.equal(findPath(id, 'court'), null);
  }
});

test('complete solution needs both branches, switches power and ends by walking into the gate', () => {
  const game = enter();
  assert.equal(game.planMove('goal'), null);
  assert.match(game.lastError, /日、月/);
  takeSun(game);
  assert.deepEqual(game.runes, { sun: true, moon: false });
  assert.equal(game.shortcut, true); assert.equal(game.won, false);
  takeMoon(game);
  assert.deepEqual(game.runes, { sun: true, moon: true });
  assert.equal(game.won, false, 'Picking up the second rune does not win');
  walk(game, 'gate'); assert.equal(game.won, false);
  walk(game, 'goal'); assert.equal(game.won, true);
  assert.equal(game.actionsCount, 5); assert.equal(game.rotations, 1);
  assert.equal(game.planMove('court'), null); assert.equal(game.beginAction('slide2', 0), false);
});

test('the moon-first route can return, change power and collect the sun without a deadlock', () => {
  const game = enter(); takeMoon(game);
  assert.equal(game.shortcut, false); assert.equal(game.planMove('goal'), null);
  takeSun(game);
  assert.deepEqual(game.runes, { sun: true, moon: true });
  walk(game, 'goal'); assert.equal(game.won, true);
});

test('unpowered mechanisms and remote controls explain rejection without changing the puzzle', () => {
  const game = enter(); walk(game, 'liftDock');
  assert.equal(game.beginAction('lift', 1), false); assert.match(game.lastError, /A 压力板/);
  walk(game, LAYOUT.controlNodes.slide1);
  assert.equal(game.beginAction('slide1', 2), false); assert.match(game.lastError, /B 压力板/);
  assert.equal(game.beginAction('statue', 0), false); assert.match(game.lastError, /把手/);
  assert.equal(game.beginAction('unknown', 0), false);
  assert.equal(game.beginAction('slide1', 3), false);
  assert.equal(game.actionsCount, 0); assert.equal(game.slide1, 0); assert.equal(game.stoneSlot, 1);
  assert.equal(game.beginRotation(), false); assert.match(game.lastError, /入口/);
});

test('mechanisms keep old topology until completion and lock movement, rotation and re-entry', () => {
  const game = enter(); power(game, 2); walk(game, LAYOUT.controlNodes.slide1);
  assert.equal(game.beginAction('slide1', 2), true);
  assert.deepEqual(game.mechanism, { kind: 'slide1', value: 2 });
  assert.equal(game.slide1, 0);
  assert.equal(findPath('westControl', 'islandControl', game), null);
  assert.equal(game.planMove('west0'), null);
  assert.equal(game.beginRotation(), false);
  assert.equal(game.beginAction('slide2', 1), false);
  assert.equal(game.arrive('island'), false);
  assert.equal(game.finishAction(), true); assert.equal(game.slide1, 2);
  assert.ok(findPath('westControl', 'islandControl', game));
  assert.equal(game.finishAction(), false);
  assert.equal(game.beginAction('slide1', 2), false); assert.match(game.lastError, /已经/);
  assert.equal(game.actionsCount, 2);
});

test('a moving character cannot operate a mechanism', () => {
  const game = enter();
  const route = game.planMove('statueControl'); assert.ok(route);
  assert.equal(game.beginAction('statue', 0), false); assert.match(game.lastError, /人物走到/);
  assert.equal(game.beginRotation(), false);
  for (const id of route.slice(1)) game.arrive(id);
  action(game, 'statue', 0); assert.equal(game.stoneSlot, 0);
});

test('the lift carries its rider, docks only at its current floor and permits empty recall', () => {
  const game = enter(); power(game, 0); walk(game, 'lift');
  assert.deepEqual(nodePosition('lift', game), { x: 8, y: 3.6, z: -6 });
  assert.equal(game.beginAction('lift', 1), true);
  assert.equal(game.liftLevel, 0); assert.equal(game.position, 'lift');
  assert.equal(findPath('lift', 'upperDock', game), null);
  assert.equal(game.finishAction(), true);
  assert.equal(game.position, 'lift');
  assert.deepEqual(nodePosition('lift', game), { x: 8, y: 6.2, z: -6 });
  assert.equal(findPath('lift', 'liftDock', game), null);
  walk(game, 'upperDock');
  action(game, 'lift', 0);
  assert.equal(game.position, 'upperDock'); assert.equal(game.liftLevel, 0);
  assert.equal(game.planMove('lift'), null, 'Cannot walk across the empty shaft');
  action(game, 'lift', 1); walk(game, 'lift'); action(game, 'lift', 0); walk(game, 'liftDock');
  action(game, 'lift', 1); assert.equal(game.position, 'liftDock');
  assert.equal(game.planMove('lift'), null);
  action(game, 'lift', 0); walk(game, 'lift');
});

test('the sun permanently opens a return shortcut that works after lift power is removed', () => {
  const game = enter();
  assert.equal(findPath('sun', 'plaza', game), null);
  takeSun(game);
  const route = walk(game, 'plaza');
  assert.ok(route.includes('stairTop')); assert.ok(route.includes('stairFoot'));
  power(game, 2);
  assert.ok(findPath('sun', 'plaza', game));
  walk(game, 'sun'); walk(game, 'plaza');
  assert.equal(game.runes.sun, true); assert.equal(game.shortcut, true);
  assert.equal(game.liftLevel, 1);
});

test('slide lanes move coordinates and only their matching ends join fixed docks', () => {
  for (let lane = 0; lane < 3; lane++) {
    const state = { slide1: lane, slide2: lane };
    for (const index of [0, 1, 2]) {
      assert.equal(nodePosition(`slide1_${index}`, state).z, LAYOUT.slide1Lanes[lane]);
      assert.equal(nodePosition(`slide2_${index}`, state).z, LAYOUT.slide2Lanes[lane]);
    }
    assert.ok(findPath(`west${lane}`, 'slide1_2', state));
    assert.ok(findPath(['island', 'island1', 'island2'][lane], 'slide2_2', state));
    assert.equal(Boolean(findPath('slide1_2', 'island', state)), lane === 2);
    assert.equal(Boolean(findPath('slide2_2', 'moon', state)), lane === 2);
    assert.equal(nodePosition('lift', { ...state, liftLevel: 8 }), null);
  }
});

test('a character may enter a disconnected slide and return but cannot move the occupied deck', () => {
  const game = enter(); power(game, 2); walk(game, 'slide1_2');
  assert.equal(game.planMove('island'), null);
  assert.equal(game.beginAction('slide1', 2), false); assert.match(game.lastError, /脚下/);
  walk(game, 'westControl'); action(game, 'slide1', 2);
  walk(game, 'slide2_2'); assert.equal(game.planMove('moon'), null);
  assert.equal(game.beginAction('slide2', 2), false); assert.match(game.lastError, /脚下/);
  walk(game, 'islandControl'); action(game, 'slide2', 2); walk(game, 'moon');
});

test('the entry bridge follows its mesh in both poses and can only rotate from entry ground', () => {
  const game = new PuzzleState(); game.start(); walk(game, 'seam');
  assert.deepEqual(nodePosition('seam', game), { x: 2, y: 1.4, z: 1 });
  assert.equal(game.beginRotation(), false); assert.match(game.lastError, /离开云桥/);
  walk(game, 'hub'); game.beginRotation();
  assert.equal(game.planMove('court'), null); assert.equal(game.beginAction('statue', 0), false);
  assert.equal(game.orientation, 0); game.finishRotation();
  const p = nodePosition('seam', game);
  assert.ok(Math.abs(p.x + 1) < 1e-10); assert.equal(p.z, -2);
  walk(game, 'court'); assert.equal(game.canRotate(), true);
  walk(game, 'plaza'); assert.equal(game.canRotate(), false);
});

test('runes cannot be forged with arrive or by changing the returned route', () => {
  const game = enter();
  assert.equal(game.arrive('sun'), false); assert.equal(game.arrive('moon'), false);
  assert.equal(game.arrive('goal'), false);
  const route = game.planMove('plaza'); route[1] = 'sun';
  assert.equal(game.arrive('sun'), false);
  assert.deepEqual(game.runes, { sun: false, moon: false }); assert.equal(game.won, false);
  game.cancelMove(); assert.equal(game.arrive('court1'), false);
});

test('snapshots deeply copy rune and mechanism state', () => {
  const game = enter(); walk(game, 'statueControl'); game.beginAction('statue', 0);
  const snapshot = game.snapshot();
  snapshot.runes.sun = true; snapshot.mechanism.value = 2; snapshot.position = 'goal';
  assert.equal(game.runes.sun, false); assert.equal(game.mechanism.value, 0);
  assert.equal(game.position, 'statueControl');
  game.finishAction(); assert.equal(game.stoneSlot, 0);
});

test('restart clears in-flight mechanisms, rune progress and pending movement', () => {
  const game = enter(); takeSun(game); power(game, 2);
  walk(game, 'westControl'); game.beginAction('slide1', 2); game.reset();
  assert.equal(game.finishAction(), false); assert.equal(game.started, true);
  assert.equal(game.mechanism, null); assert.equal(game.position, 'start');
  assert.deepEqual(game.runes, { sun: false, moon: false }); assert.equal(game.shortcut, false);
  assert.equal(game.stoneSlot, 1); assert.equal(game.liftLevel, 0); assert.equal(game.slide1, 0);
  assert.equal(game.actionsCount, 0); assert.equal(game.steps, 0);
  game.planMove('hub'); game.reset(); assert.equal(game.arrive('s1'), false);
  game.beginRotation(); game.reset(); assert.equal(game.finishRotation(), false);
  assert.equal(new PuzzleState().reset().started, false);
});

test('all reachable stable puzzle states retain a route to a completed game', t => {
  // State-space search uses individual legal walking edges and finished mechanism
  // actions. Reverse reachability from wins detects traps beyond the main solution.
  const encode = s => [s.position, s.orientation, s.stoneSlot, s.liftLevel, s.slide1, s.slide2, +s.runes.sun, +s.runes.moon].join('|');
  const seed = new PuzzleState(); seed.start();
  const states = [seed.snapshot()], keys = new Map([[encode(states[0]), 0]]), predecessors = [[]], wins = [];
  const add = (snapshot, parent) => {
    const key = encode(snapshot);
    let index = keys.get(key);
    if (index === undefined) {
      index = states.length; keys.set(key, index); states.push(snapshot); predecessors.push([]);
    }
    predecessors[index].push(parent);
  };
  for (let index = 0; index < states.length; index++) {
    const snapshot = states[index];
    if (snapshot.won) { wins.push(index); continue; }
    const restore = () => Object.assign(new PuzzleState(), structuredClone(snapshot));
    for (const [a, b] of PUZZLE.edges) {
      const target = a === snapshot.position ? b : b === snapshot.position ? a : null;
      if (!target) continue;
      const game = restore(), route = game.planMove(target);
      if (!route || route.length !== 2) continue;
      if (game.arrive(target)) add(game.snapshot(), index);
    }
    const rotated = restore();
    if (rotated.beginRotation()) { rotated.finishRotation(); add(rotated.snapshot(), index); }
    for (const [kind, length] of [['statue', 3], ['lift', 2], ['slide1', 3], ['slide2', 3]]) {
      for (let value = 0; value < length; value++) {
        const game = restore();
        if (game.beginAction(kind, value)) { game.finishAction(); add(game.snapshot(), index); }
      }
    }
  }
  assert.ok(states.length > 1000, `Only explored ${states.length} states`);
  assert.ok(wins.length > 0);
  const canWin = new Set(wins), queue = [...wins];
  for (let index = 0; index < queue.length; index++) {
    for (const before of predecessors[queue[index]]) {
      if (!canWin.has(before)) { canWin.add(before); queue.push(before); }
    }
  }
  const traps = states.filter((_, i) => !canWin.has(i));
  assert.equal(traps.length, 0, `Deadlocked states: ${JSON.stringify(traps.slice(0, 3))}`);
  t.diagnostic(`Explored ${states.length} reachable stable states; all can reach one of ${wins.length} winning states.`);
});
