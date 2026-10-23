import test from 'node:test';
import assert from 'node:assert/strict';
import { LEVEL } from '../dist/level.js';
import { DECK_PROFILE, illusionOffset } from '../dist/seam.js';

const near = LEVEL.nodes.seam;
const far = LEVEL.nodes.landing;
const epsilon = 1e-11;
const right = { x: 1 / Math.sqrt(2), y: 0, z: -1 / Math.sqrt(2) };
const up = { x: -1 / Math.sqrt(6), y: 2 / Math.sqrt(6), z: -1 / Math.sqrt(6) };
const dot = (point, axis) => point.x * axis.x + point.y * axis.y + point.z * axis.z;
const close = (actual, expected, message) => assert.ok(Math.abs(actual - expected) < epsilon, `${message}: ${actual} vs ${expected}`);
const approach = distance => ({ x: near.x, y: near.y, z: near.z + distance });
const translated = (point, offset) => ({ x: point.x + offset.x, y: point.y + offset.y, z: point.z + offset.z });
const zero = { x: 0, y: 0, z: 0, factor: 0 };

test('the shared deck profile keeps the skin and supporting body flush', () => {
  assert.equal(Object.isFrozen(DECK_PROFILE), true);
  assert.equal(DECK_PROFILE.width, .86);
  assert.equal(DECK_PROFILE.trimWidth, .025);
  close(DECK_PROFILE.skin + DECK_PROFILE.body, DECK_PROFILE.total, 'Total deck thickness');
  close(-DECK_PROFILE.skin - DECK_PROFILE.body, -DECK_PROFILE.total, 'Bottom face');
  assert.ok(DECK_PROFILE.trimWidth * 2 < DECK_PROFILE.width);
});

test('depth adjustment preserves the screen projection of every character vertex', () => {
  // Feet, cloak corners, head and lantern bound the actual visible character.
  const vertices = [
    { x: -.14, y: .015, z: -.06 },
    { x: .14, y: .015, z: .06 },
    { x: -.23, y: .13, z: -.23 },
    { x: .23, y: .57, z: .23 },
    { x: -.215, y: .79, z: 0 },
    { x: 0, y: 1.005, z: 0 },
    { x: .315, y: .34, z: .08 },
  ];
  for (const distance of [2, 1.65, 1.5, 1.4, 1.15, .8, .25, 0]) {
    const logical = approach(distance);
    const offset = illusionOffset(logical, near, far);
    for (const vertex of vertices) {
      const original = translated(logical, vertex);
      const visible = translated(original, offset);
      close(dot(visible, right), dot(original, right), `Horizontal projection at ${distance}`);
      close(dot(visible, up), dot(original, up), `Vertical projection at ${distance}`);
    }
  }
});

test('forward and reverse seam handoffs keep the rendered character in the same place', () => {
  const visibleNear = translated(near, illusionOffset(near, near, far));
  const visibleFar = translated(far, illusionOffset(far, near, far));
  for (const axis of ['x', 'y', 'z']) {
    close(visibleNear[axis], far[axis], `Forward handoff ${axis}`);
    close(visibleFar[axis], visibleNear[axis], `Reverse handoff ${axis}`);
  }
  assert.equal(illusionOffset(near, near, far).factor, 1);
  assert.deepEqual(illusionOffset(far, near, far), zero);
});

test('only the connected bridge approach receives the depth adjustment', () => {
  for (const orientation of [0, 2, 3]) {
    assert.deepEqual(illusionOffset(approach(.5), near, far, orientation === 1), zero);
  }
  for (const id of ['start', 's1', 's2', 's3', 'hub', 'landing', 't1', 't2', 't3', 't4', 'goal']) {
    assert.deepEqual(illusionOffset(LEVEL.nodes[id], near, far), zero, id);
  }
  for (const position of [
    { x: near.x + .061, y: near.y, z: near.z },
    { x: near.x, y: near.y + .081, z: near.z },
    { x: near.x, y: near.y, z: near.z - .001 },
  ]) {
    assert.deepEqual(illusionOffset(position, near, far), zero);
  }
});

test('the bridge approach fades smoothly and is fully adjusted before the seam', () => {
  assert.equal(illusionOffset(approach(1.65), near, far).factor, 0);
  close(illusionOffset(approach(1.4), near, far).factor, .5, 'Midpoint factor');
  assert.equal(illusionOffset(approach(1.15), near, far).factor, 1);
  assert.equal(illusionOffset(approach(0), near, far).factor, 1);

  let previous = 0;
  for (let index = 0; index <= 100; index++) {
    const factor = illusionOffset(approach(1.75 - index * .0175), near, far).factor;
    assert.ok(factor >= previous && factor <= 1, 'Offset grows monotonically toward the seam');
    previous = factor;
  }
  // Endpoint slopes tend to zero, avoiding a visible velocity change in depth.
  const delta = .00001;
  assert.ok(illusionOffset(approach(1.65 - delta), near, far).factor / delta < .001);
  assert.ok((1 - illusionOffset(approach(1.15 + delta), near, far).factor) / delta < .001);
});

test('walking bob leaves the bridge depth adjustment stable', () => {
  for (const distance of [.1, .9, 1.4]) {
    const position = approach(distance);
    const expected = illusionOffset(position, near, far);
    for (const bob of [-.018, 0, .018]) {
      assert.deepEqual(illusionOffset({ ...position, y: position.y + bob }, near, far), expected);
    }
  }
});
