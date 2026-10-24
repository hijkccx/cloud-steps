import { LEVEL as ENTRY, nodePosition as entryPosition } from './level.js';
import { LAYOUT } from './puzzle-layout.js';

const slideNodes = index => [0, 1, 2].map(i => `slide${index}_${i}`);
const extraEdges = [
  ['seam', 'landing'], ['liftDock', 'lift'], ['lift', 'upperDock'],
  ...LAYOUT.shortcutEdges,
  ...[0, 1, 2].map(i => [`west${i}`, 'slide1_0']),
  ['slide1_0', 'slide1_1'], ['slide1_1', 'slide1_2'], ['slide1_2', 'island'],
  ...['island', 'island1', 'island2'].map(id => [id, 'slide2_0']),
  ['slide2_0', 'slide2_1'], ['slide2_1', 'slide2_2'], ['slide2_2', 'moon'],
  ['gate', 'goal'],
];

/** Every possible road is listed here; activeEdges applies the mechanism state. */
export const PUZZLE = Object.freeze({
  nodes: LAYOUT.nodes,
  edges: Object.freeze([...LAYOUT.fixedEdges, ...extraEdges].map(edge => Object.freeze([...edge]))),
  start: 'start', goal: 'goal',
  bridgeNodeIds: ENTRY.bridgeNodeIds,
  bridgeAngles: ENTRY.bridgeAngles,
  illusionPair: ENTRY.illusionPair,
});

const hasNode = id => Object.hasOwn(PUZZLE.nodes, id);
const isBridge = id => PUZZLE.bridgeNodeIds.includes(id);
const defaults = Object.freeze({ orientation: 0, liftLevel: 0, slide1: 0, slide2: 0, shortcut: false });
const stateValues = state => ({ ...defaults, ...state });
const validIndex = (value, length) => Number.isInteger(value) && value >= 0 && value < length;
const validTopology = state => validIndex(state.orientation, 2) && validIndex(state.liftLevel, 2)
  && validIndex(state.slide1, 3) && validIndex(state.slide2, 3);

/** The walking graph and real meshes use identical dynamic coordinates. */
export function nodePosition(id, stateOrSnapshot = defaults) {
  const state = stateValues(stateOrSnapshot);
  if (!hasNode(id) || !validTopology(state)) return null;
  if (isBridge(id)) return entryPosition(id, state.orientation);
  const { x, y, z } = PUZZLE.nodes[id];
  if (id === 'lift') return { x, y: y + 2.6 * state.liftLevel, z };
  if (slideNodes(1).includes(id)) return { x, y, z: LAYOUT.slide1Lanes[state.slide1] };
  if (slideNodes(2).includes(id)) return { x, y, z: LAYOUT.slide2Lanes[state.slide2] };
  return { x, y, z };
}

function activeEdges(state) {
  const edges = [...LAYOUT.fixedEdges];
  if (state.orientation === 1) edges.push(['seam', 'landing']);
  edges.push(state.liftLevel === 0 ? ['liftDock', 'lift'] : ['lift', 'upperDock']);
  if (state.shortcut) edges.push(...LAYOUT.shortcutEdges);
  edges.push([`west${state.slide1}`, 'slide1_0'], ['slide1_0', 'slide1_1'], ['slide1_1', 'slide1_2']);
  if (state.slide1 === 2) edges.push(['slide1_2', 'island']);
  edges.push([['island', 'island1', 'island2'][state.slide2], 'slide2_0'], ['slide2_0', 'slide2_1'], ['slide2_1', 'slide2_2']);
  if (state.slide2 === 2) edges.push(['slide2_2', 'moon']);
  if (state.runes?.sun && state.runes?.moon) edges.push(['gate', 'goal']);
  return edges;
}

/** Inclusive route through currently joined roads, or null. No animation changes topology. */
export function findPath(from, to, stateOrSnapshot = defaults) {
  const state = stateValues(stateOrSnapshot);
  if (!hasNode(from) || !hasNode(to) || !validTopology(state)) return null;
  if (from === to) return [from];
  const adjacent = new Map(Object.keys(PUZZLE.nodes).map(id => [id, []]));
  for (const [a, b] of activeEdges(state)) {
    adjacent.get(a).push(b);
    adjacent.get(b).push(a);
  }
  const previous = new Map([[from, null]]), queue = [from];
  for (let index = 0; index < queue.length; index++) {
    for (const next of adjacent.get(queue[index])) {
      if (previous.has(next)) continue;
      previous.set(next, queue[index]);
      if (next === to) {
        const route = [];
        for (let id = to; id !== null; id = previous.get(id)) route.push(id);
        return route.reverse();
      }
      queue.push(next);
    }
  }
  return null;
}

export class PuzzleState {
  #pending = [];

  constructor() {
    this.started = false;
    this.reset();
  }

  start() { this.started = true; this.lastError = ''; return true; }

  reset() {
    Object.assign(this, {
      position: PUZZLE.start, orientation: 0, moving: false, rotating: false,
      won: false, steps: 0, rotations: 0, stoneSlot: 1, liftLevel: 0,
      slide1: 0, slide2: 0, runes: { sun: false, moon: false },
      shortcut: false, mechanism: null, actionsCount: 0, lastError: '',
    });
    this.#pending = [];
    return this.snapshot();
  }

  #idleError() {
    if (!this.started) return '请先开始旅程。';
    if (this.won) return '已经抵达终点，可以重新开始。';
    if (this.moving) return '请等人物走到平台后再操作。';
    if (this.rotating || this.mechanism) return '机关正在移动，请稍候。';
    return '';
  }

  #rotationError() {
    const busy = this.#idleError();
    if (busy) return busy;
    if (isBridge(this.position)) return '请先离开云桥，再转动机关。';
    if (PUZZLE.nodes[this.position]?.region !== 'entry') return '云桥机关需要回到入口平台操作。';
    return '';
  }

  canRotate() { return !this.#rotationError(); }

  beginRotation() {
    this.lastError = this.#rotationError();
    if (this.lastError) return false;
    this.rotating = true;
    return true;
  }

  finishRotation() {
    if (!this.rotating || this.mechanism) return false;
    this.orientation = 1 - this.orientation;
    this.rotations++;
    this.rotating = false;
    this.lastError = '';
    return true;
  }

  planMove(target) {
    this.lastError = this.#idleError();
    if (this.lastError) return null;
    const route = findPath(this.position, target, this);
    if (!route) {
      this.lastError = target === 'goal' && !(this.runes.sun && this.runes.moon)
        ? '光门需要日、月两枚符文。' : '道路尚未接通，请调整机关。';
      return null;
    }
    this.#pending = route.slice(1);
    this.moving = this.#pending.length > 0;
    return route;
  }

  arrive(nodeId) {
    if (!this.started || this.won || !this.moving || this.rotating || this.mechanism || this.#pending[0] !== nodeId) return false;
    this.position = nodeId;
    this.steps++;
    this.#pending.shift();
    this.moving = this.#pending.length > 0;
    if (nodeId === 'sun') { this.runes.sun = true; this.shortcut = true; }
    if (nodeId === 'moon') this.runes.moon = true;
    if (nodeId === PUZZLE.goal && this.runes.sun && this.runes.moon) {
      this.won = true;
      this.moving = false;
      this.#pending = [];
    }
    return true;
  }

  cancelMove() { this.#pending = []; this.moving = false; }

  #actionError(kind, value) {
    const busy = this.#idleError();
    if (busy) return busy;
    if (!['statue', 'lift', 'slide1', 'slide2'].includes(kind)) return '没有这个机关。';
    if (!validIndex(value, kind === 'lift' ? 2 : 3)) return '请选择机关的有效停靠位置。';
    if ((kind === 'slide1' || kind === 'slide2') && slideNodes(Number(kind.at(-1))).includes(this.position)) {
      return '请先走到固定平台，再移动脚下的回廊。';
    }
    if (kind === 'lift') {
      if (!['lift', 'liftDock', 'upperDock'].includes(this.position)) return '请到升降台或上下层站台操作。';
      if (this.stoneSlot !== 0) return '升降台没有动力：请让石像压住 A 压力板。';
      if (this.liftLevel === value) return '升降台已经停在这一层。';
    } else {
      if (this.position !== LAYOUT.controlNodes[kind]) return '请先走到对应的机关把手旁。';
      if (kind !== 'statue' && this.stoneSlot !== 2) return '回廊没有动力：请让石像压住 B 压力板。';
      const current = kind === 'statue' ? this.stoneSlot : this[kind];
      if (current === value) return '机关已经停在这个位置。';
    }
    return '';
  }

  /** Reserves one mechanism; the renderer animates it before finishAction commits. */
  beginAction(kind, value) {
    this.lastError = this.#actionError(kind, value);
    if (this.lastError) return false;
    this.mechanism = { kind, value };
    return true;
  }

  finishAction() {
    if (!this.mechanism || this.rotating || this.moving) return false;
    const { kind, value } = this.mechanism;
    if (kind === 'statue') this.stoneSlot = value;
    if (kind === 'lift') this.liftLevel = value;
    if (kind === 'slide1' || kind === 'slide2') this[kind] = value;
    this.actionsCount++;
    this.mechanism = null;
    this.lastError = '';
    return true;
  }

  snapshot() {
    return {
      started: this.started, position: this.position, orientation: this.orientation,
      moving: this.moving, rotating: this.rotating, won: this.won,
      steps: this.steps, rotations: this.rotations, stoneSlot: this.stoneSlot,
      liftLevel: this.liftLevel, slide1: this.slide1, slide2: this.slide2,
      runes: { ...this.runes }, shortcut: this.shortcut,
      mechanism: this.mechanism ? { ...this.mechanism } : null,
      actionsCount: this.actionsCount, lastError: this.lastError,
    };
  }
}
