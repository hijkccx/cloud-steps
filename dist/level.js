/** The world uses a fixed orthographic camera looking along (1, 1, 1). */
const nodes = {
  start: { x: -5.5, y: 0.8, z: 1, kind: 'start' },
  s1: { x: -4.4, y: 1.0, z: 1, kind: 'path' },
  s2: { x: -3.3, y: 1.2, z: 1, kind: 'path' },
  s3: { x: -2.2, y: 1.4, z: 1, kind: 'path' },
  hub: { x: -1, y: 1.4, z: 1, kind: 'hub' },
  b1: { x: -1, y: 1.4, z: 0, kind: 'bridge', bridgeDistance: 1 },
  b2: { x: -1, y: 1.4, z: -1, kind: 'bridge', bridgeDistance: 2 },
  seam: { x: -1, y: 1.4, z: -2, kind: 'bridge', bridgeDistance: 3 },
  landing: { x: 1.2, y: 3.6, z: 0.2, kind: 'landing' },
  t1: { x: 1.2, y: 3.6, z: -0.9, kind: 'path' },
  t2: { x: 1.2, y: 3.6, z: -2, kind: 'path' },
  t3: { x: 2.3, y: 3.6, z: -2, kind: 'path' },
  t4: { x: 3.4, y: 3.6, z: -2, kind: 'path' },
  goal: { x: 4.5, y: 3.6, z: -2, kind: 'goal' },
};

const edges = [
  ['start', 's1'], ['s1', 's2'], ['s2', 's3'], ['s3', 'hub'],
  ['hub', 'b1'], ['b1', 'b2'], ['b2', 'seam'], ['seam', 'landing'],
  ['landing', 't1'], ['t1', 't2'], ['t2', 't3'],
  ['t3', 't4'], ['t4', 'goal'],
];

for (const node of Object.values(nodes)) Object.freeze(node);
for (const edge of edges) Object.freeze(edge);

export const LEVEL = Object.freeze({
  nodes: Object.freeze(nodes),
  edges: Object.freeze(edges),
  start: 'start',
  goal: 'goal',
  bridgeNodeIds: Object.freeze(['b1', 'b2', 'seam']),
  illusionPair: Object.freeze(['seam', 'landing']),
  // Mechanical stops keep the deck inside the clear eastern quarter-circle.
  bridgeAngles: Object.freeze([0, Math.PI / 2]),
});

const hasNode = id => Object.hasOwn(LEVEL.nodes, id);
const isBridge = id => LEVEL.bridgeNodeIds.includes(id);

/** Logical walking positions follow the very same pivot and angle as the mesh. */
export function nodePosition(id, orientation = 0) {
  if (!hasNode(id) || !Object.hasOwn(LEVEL.bridgeAngles, orientation)) return null;
  const node = LEVEL.nodes[id];
  if (!isBridge(id)) return { x: node.x, y: node.y, z: node.z };
  const angle = LEVEL.bridgeAngles[orientation], pivot = LEVEL.nodes.hub;
  return {
    x: pivot.x + Math.cos(angle) * node.bridgeDistance,
    y: pivot.y,
    z: pivot.z - Math.sin(angle) * node.bridgeDistance,
  };
}

/** Returns an inclusive node route, or null when the destination is unreachable. */
export function findPath(from, to, orientation = 0) {
  if (!hasNode(from) || !hasNode(to) || !Object.hasOwn(LEVEL.bridgeAngles, orientation)) return null;
  if (from === to) return [from];

  const neighbors = new Map(Object.keys(LEVEL.nodes).map(id => [id, []]));
  for (const [a, b] of LEVEL.edges) {
    // The hub and bridge stay joined in both poses. Only the far exit changes.
    if (orientation !== 1 && a === 'seam' && b === 'landing') continue;
    neighbors.get(a).push(b);
    neighbors.get(b).push(a);
  }

  const previous = new Map([[from, null]]);
  const queue = [from];
  for (let index = 0; index < queue.length; index++) {
    const current = queue[index];
    for (const next of neighbors.get(current)) {
      if (previous.has(next)) continue;
      previous.set(next, current);
      if (next === to) {
        const path = [];
        for (let node = to; node !== null; node = previous.get(node)) path.push(node);
        return path.reverse();
      }
      queue.push(next);
    }
  }
  return null;
}

export class GameState {
  #pending = [];

  constructor() {
    this.started = false;
    this.reset();
  }

  start() {
    this.started = true;
    return true;
  }

  /** A restart keeps an already started game open and restores its puzzle state. */
  reset() {
    this.position = LEVEL.start;
    this.orientation = 0;
    this.moving = false;
    this.rotating = false;
    this.won = false;
    this.steps = 0;
    this.rotations = 0;
    this.#pending = [];
    return this.snapshot();
  }

  canRotate() {
    return this.started && !this.won && !this.moving && !this.rotating && !isBridge(this.position);
  }

  beginRotation() {
    if (!this.canRotate()) return false;
    this.rotating = true;
    return true;
  }

  finishRotation() {
    if (!this.rotating) return false;
    this.orientation = 1 - this.orientation;
    this.rotations++;
    this.rotating = false;
    return true;
  }

  planMove(target) {
    if (!this.started || this.won || this.moving || this.rotating) return null;
    const path = findPath(this.position, target, this.orientation);
    if (!path) return null;
    this.#pending = path.slice(1);
    this.moving = this.#pending.length > 0;
    return path;
  }

  /** Every traversed edge counts as one step, including the visual illusion seam. */
  arrive(nodeId) {
    if (!this.started || this.won || !this.moving || this.rotating || this.#pending[0] !== nodeId) return false;
    this.position = nodeId;
    this.steps++;
    this.#pending.shift();
    this.moving = this.#pending.length > 0;
    if (nodeId === LEVEL.goal) {
      this.won = true;
      this.moving = false;
      this.#pending = [];
    }
    return true;
  }

  cancelMove() {
    this.#pending = [];
    this.moving = false;
  }

  snapshot() {
    return {
      position: this.position,
      orientation: this.orientation,
      moving: this.moving,
      rotating: this.rotating,
      started: this.started,
      won: this.won,
      steps: this.steps,
      rotations: this.rotations,
    };
  }
}
