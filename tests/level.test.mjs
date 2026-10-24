import test from 'node:test';
import assert from 'node:assert/strict';
import { LEVEL, GameState, findPath, nodePosition } from '../dist/level.js';

const rotate = game => {
  assert.equal(game.beginRotation(), true);
  assert.equal(game.finishRotation(), true);
};
const walk = (game, destination) => {
  const path = game.planMove(destination);
  assert.ok(path, `Expected a route from ${game.position} to ${destination}`);
  for (const node of path.slice(1)) assert.equal(game.arrive(node), true);
  return path;
};

test('only the 90 degree orientation connects the complete route', () => {
  assert.equal(findPath('start', 'goal', 0), null);
  assert.deepEqual(findPath('hub', 'seam', 0), ['hub', 'b1', 'b2', 'seam']);
  assert.equal(findPath('seam', 'landing', 0), null);
  const path = findPath('start', 'goal', 1);
  assert.deepEqual(path, Object.keys(LEVEL.nodes));
  assert.deepEqual(findPath('goal', 'start', 1), path.toReversed());
  assert.deepEqual(findPath('start', 'hub', 0), ['start', 's1', 's2', 's3', 'hub']);
  assert.deepEqual(findPath('landing', 'goal', 0), ['landing', 't1', 't2', 't3', 't4', 'goal']);
});

test('path requests reject unknown nodes and allow standing on a valid node', () => {
  assert.equal(findPath('unknown', 'goal', 1), null);
  assert.equal(findPath('start', 'toString', 1), null);
  assert.equal(findPath('__proto__', '__proto__', 1), null);
  assert.deepEqual(findPath('hub', 'hub'), ['hub']);
  assert.deepEqual(findPath('b1', 'b1'), ['b1']);
});

test('the approach climbs three shallow steps before reaching the bridge hub', () => {
  const approach = findPath('start', 'hub');
  assert.deepEqual(approach.map(id => LEVEL.nodes[id].y), [0.8, 1, 1.2, 1.4, 1.4]);
  for (let i = 1; i < approach.length; i++) {
    const rise = LEVEL.nodes[approach[i]].y - LEVEL.nodes[approach[i - 1]].y;
    assert.ok(rise >= 0 && rise <= 0.200000000000001);
  }
});

test('the puzzle waits for the start action and rejects an initially unreachable goal', () => {
  const game = new GameState();
  assert.equal(game.started, false);
  assert.equal(game.planMove('hub'), null);
  assert.equal(game.canRotate(), false);
  assert.equal(game.beginRotation(), false);
  assert.equal(game.arrive('goal'), false);
  game.start();
  assert.equal(game.planMove('goal'), null);
  assert.equal(game.won, false);
});

test('movement and rotation are mutually exclusive, and topology changes only when rotation ends', () => {
  const game = new GameState();
  game.start();
  assert.equal(game.beginRotation(), true);
  assert.equal(game.orientation, 0);
  assert.equal(game.beginRotation(), false);
  assert.equal(game.planMove('hub'), null);
  assert.equal(game.finishRotation(), true);
  assert.equal(game.orientation, 1);
  assert.equal(game.finishRotation(), false);
  assert.equal(game.rotations, 1);
  const path = game.planMove('hub');
  assert.ok(path);
  assert.equal(game.beginRotation(), false);
  assert.equal(game.planMove('s1'), null);
  for (const node of path.slice(1)) game.arrive(node);
  assert.equal(game.position, 'hub');
  assert.equal(game.canRotate(), true);
});

test('a character on the bridge cannot rotate it but can return to safe ground', () => {
  const game = new GameState();
  game.start();
  rotate(game);
  walk(game, 'b2');
  assert.equal(game.moving, false);
  assert.equal(game.canRotate(), false);
  assert.equal(game.beginRotation(), false);
  walk(game, 'hub');
  assert.equal(game.canRotate(), true);
  rotate(game);
  assert.equal(game.orientation, 0);
  assert.equal(game.planMove('goal'), null);
});

test('arrive accepts only the next node of the active planned route', () => {
  const game = new GameState();
  game.start();
  rotate(game);
  assert.equal(game.arrive('goal'), false);
  const path = game.planMove('goal');
  path[1] = 'goal';
  assert.equal(game.arrive('goal'), false, 'Changing the returned route cannot change the internal route');
  assert.equal(game.position, 'start');
  assert.equal(game.won, false);
  assert.equal(game.arrive('s1'), true);
  assert.equal(game.arrive('s1'), false);
  assert.equal(game.arrive('s3'), false);
  assert.equal(game.steps, 1);
  game.cancelMove();
  assert.equal(game.moving, false);
  assert.equal(game.arrive('s2'), false);
  walk(game, 'hub');
  assert.equal(game.position, 'hub');
});

test('walking the complete connected route is the only win trigger', () => {
  const game = new GameState();
  game.start();
  rotate(game);
  const path = game.planMove('goal');
  for (const node of path.slice(1, -1)) {
    assert.equal(game.arrive(node), true);
    assert.equal(game.won, false);
  }
  assert.equal(game.position, 't4');
  assert.equal(game.arrive('goal'), true);
  assert.equal(game.won, true);
  assert.equal(game.moving, false);
  assert.equal(game.steps, path.length - 1);
  assert.equal(game.canRotate(), false);
  assert.equal(game.planMove('start'), null);
});

test('mechanical stops keep repeated rotations inside the clear quarter-circle', () => {
  const game = new GameState();
  game.start();
  for (let i = 1; i <= 8; i++) {
    rotate(game);
    assert.equal(game.orientation, i % 2);
    assert.equal(game.rotations, i);
  }
});

test('the disconnected bridge is walkable to its end and back, but never to the far island', () => {
  const game = new GameState(); game.start();
  walk(game, 'seam');
  assert.equal(game.position, 'seam');
  assert.equal(game.canRotate(), false);
  assert.equal(game.planMove('goal'), null);
  assert.equal(game.planMove('landing'), null);
  walk(game, 'hub');
  assert.equal(game.canRotate(), true);
  rotate(game); walk(game, 'landing');
  rotate(game);
  assert.equal(game.planMove('hub'), null, 'The far exit must close again');
  rotate(game); walk(game, 'hub');
  assert.equal(game.position, 'hub');
});

test('bridge walking coordinates follow both physical deck poses', () => {
  for (const orientation of [0, 1]) {
    const angle = LEVEL.bridgeAngles[orientation];
    for (const [index, id] of LEVEL.bridgeNodeIds.entries()) {
      const p = nodePosition(id, orientation), h = LEVEL.nodes.hub;
      const localX = (p.x-h.x)*Math.cos(angle)-(p.z-h.z)*Math.sin(angle);
      const localZ = (p.x-h.x)*Math.sin(angle)+(p.z-h.z)*Math.cos(angle);
      assert.ok(Math.abs(localX-(index+1)) < 1e-10);
      assert.ok(Math.abs(localZ) < 1e-10);
      assert.equal(p.y, h.y);
    }
  }
  assert.deepEqual(nodePosition('b2', 0), {x:1,y:1.4,z:1});
  assert.equal(nodePosition('b2', 2), null);
  assert.equal(findPath('hub', 'b1', 2), null);
});

test('restart clears a won or moving puzzle while retaining the started screen state', () => {
  const game = new GameState();
  game.start();
  rotate(game);
  walk(game, 'goal');
  game.reset();
  assert.deepEqual(game.snapshot(), {
    position: 'start', orientation: 0, moving: false, rotating: false,
    started: true, won: false, steps: 0, rotations: 0,
  });
  game.planMove('hub');
  game.arrive('s1');
  game.reset();
  assert.equal(game.arrive('s2'), false);
  assert.equal(game.position, 'start');
  game.beginRotation();
  game.reset();
  assert.equal(game.rotating, false);
  assert.equal(game.finishRotation(), false);
  assert.equal(new GameState().reset().started, false);
});

test('the illusion seam lies exactly along the orthographic viewing direction', () => {
  const [a, b] = LEVEL.illusionPair.map(id => LEVEL.nodes[id]);
  const delta = [b.x - a.x, b.y - a.y, b.z - a.z];
  assert.ok(Math.abs(delta[0] - 2.2) < 1e-12);
  assert.ok(Math.abs(delta[1] - delta[0]) < 1e-12);
  assert.ok(Math.abs(delta[2] - delta[0]) < 1e-12);
  const screenX = point => (point.x - point.z) / Math.sqrt(2);
  const screenY = point => (2 * point.y - point.x - point.z) / Math.sqrt(6);
  assert.ok(Math.abs(screenX(a) - screenX(b)) < 1e-12);
  assert.ok(Math.abs(screenY(a) - screenY(b)) < 1e-12);
  assert.notEqual(a.y, b.y, 'The connection changes real depth despite having an identical projection');
});
