import { TOWER } from './tower-layout.js';
export { TOWER } from './tower-layout.js';

const defaults = Object.freeze({ entryOrientation: 0, q: 2, view: 0, liftLevel: 0, stone: 'base', latched: false });
const hasNode = id => Object.hasOwn(TOWER.nodes, id);
const index = (value, count) => Number.isInteger(value) && value >= 0 && value < count;
const validState = s => index(s.entryOrientation, 2) && index(s.q, 4) && index(s.view, 3) && index(s.liftLevel, 2) && ['base', 'lift', 'arm'].includes(s.stone);
const values = snapshot => ({ ...defaults, ...snapshot });
export const stoneOnPressure = snapshot => snapshot.stone === 'arm' && snapshot.q === 1;
export const gateOpen = snapshot => !!snapshot.latched || stoneOnPressure(snapshot);

export function nodePosition(id, snapshot = defaults) {
  const s = values(snapshot);
  if (!hasNode(id) || ![s.entryOrientation, s.q, s.liftLevel].every(Number.isFinite)) return null;
  if (TOWER.bridgeNodeIds.includes(id)) {
    const angle = s.entryOrientation * Math.PI / 2, distance = TOWER.nodes[id].bridgeDistance;
    return { x: -1 + Math.cos(angle) * distance, y: 1.4, z: 1 - Math.sin(angle) * distance };
  }
  const node = TOWER.nodes[id];
  if (node.kind === 'ring') {
    const angle = (node.floor === 'lower' ? 1 : -1) * s.q * Math.PI / 2;
    return { x: 10 + Math.cos(angle) * node.distance, y: node.y, z: -2 - Math.sin(angle) * node.distance };
  }
  if (id === 'lift') return { x: node.x, y: 3.6 + s.liftLevel * 3, z: node.z };
  return { x: node.x, y: node.y, z: node.z };
}

export function activeEdges(snapshot = defaults) {
  const s = values(snapshot);
  if (!validState(s)) return [];
  const edges = TOWER.fixedEdges.map(edge => [...edge]);
  edges.push(['lowerTip', TOWER.ringDocks.lower[s.q]], ['upperTip', TOWER.ringDocks.upper[s.q]]);
  edges.push([s.liftLevel === 0 ? 'lowerLiftDock' : 'upperLiftDock', 'lift']);
  for (const seam of TOWER.illusions) {
    if (seam.view !== s.view || (seam.requires === 'entry' && s.entryOrientation !== 1)) continue;
    edges.push([seam.a, seam.b]);
  }
  if (gateOpen(s)) edges.push(['uwOuter', 'uwInner']);
  if (s.latched) edges.push(['crown1', 'crownGate']);
  return edges;
}

export function findPath(from, to, snapshot = defaults) {
  const s = values(snapshot);
  if (!hasNode(from) || !hasNode(to) || !validState(s)) return null;
  if (from === to) return [from];
  const adjacent = new Map(Object.keys(TOWER.nodes).map(id => [id, []]));
  for (const [a, b] of activeEdges(s)) { adjacent.get(a).push(b); adjacent.get(b).push(a); }
  const previous = new Map([[from, null]]), queue = [from];
  for (let cursor = 0; cursor < queue.length; cursor++) {
    for (const next of adjacent.get(queue[cursor])) {
      if (previous.has(next)) continue;
      previous.set(next, queue[cursor]);
      if (next === to) {
        const path = [];
        for (let id = next; id !== null; id = previous.get(id)) path.push(id);
        return path.reverse();
      }
      queue.push(next);
    }
  }
  return null;
}

export function controlCandidates(kind, snapshot = defaults) {
  const s = values(snapshot);
  let ids = [...(TOWER.controlNodes[kind] || [])];
  if (kind === 'rings' && !s.latched) ids = ids.filter(id => !TOWER.upperRingNodes.includes(id));
  if (kind === 'stone') ids = s.stone === 'base' || (s.stone === 'lift' && s.liftLevel === 0)
    ? ['lowerLiftDock', ...(s.liftLevel === 0 ? ['lift'] : [])]
    : ['upperE', 'upperLiftDock', ...(s.liftLevel === 1 ? ['lift'] : [])];
  return ids;
}

export class TowerState {
  #pending = [];
  #history = [];
  #transaction = null;

  constructor() { this.started = false; this.reset(); }
  start() { this.started = true; this.lastError = ''; return true; }
  reset() {
    Object.assign(this, { ...defaults, position: TOWER.start, moving: false, mechanism: null, won: false, steps: 0, actions: 0, rotations: 0, viewsChanged: 0, lastError: '' });
    this.#pending = []; this.#history = []; this.#transaction = null;
    return this.snapshot();
  }
  #idleError() {
    if (!this.started) return '请先开始旅程。';
    if (this.won) return '已经抵达终点，可以撤销或重新开始。';
    if (this.moving) return '请等旅人站稳后再操作。';
    if (this.mechanism) return '机关正在移动，请稍候。';
    return '';
  }
  actionError(kind, value) {
    const busy = this.#idleError(); if (busy) return busy;
    if (!Object.hasOwn(TOWER.controlNodes, kind)) return '没有这个机关。';
    if (!TOWER.controlNodes[kind].includes(this.position)) return kind === 'view' ? '请先走到固定的观景台，再转动视角。' : '请先走到对应的把手旁。';
    if (kind === 'entry') {
      if (!index(value, 2)) return '请选择云桥的有效方向。';
      if (value === this.entryOrientation) return '云桥已经停在这个方向。';
    }
    if (kind === 'rings') {
      if (!index(value, 4)) return '请选择有效的旋桥档位。';
      if (value === this.q) return '旋桥已经停在这一档。';
      if (value !== (this.q + 1) % 4 && value !== (this.q + 3) % 4) return '双桥每次只能转动一档。';
      if (TOWER.upperRingNodes.includes(this.position) && !this.latched) return '上桥把手被保险销锁住了。西侧门内的门闩可以解除保险。';
    }
    if (kind === 'view') {
      if (!index(value, 3)) return '请选择有效的观察方向。';
      if (value === this.view) return '已经朝向这个方向。';
    }
    if (kind === 'lift') {
      if (!index(value, 2)) return '请选择上层或下层。';
      if (value === this.liftLevel) return '升降台已经停在这一层。';
      if (stoneOnPressure(this)) return '动力正在维持西侧的门。把石像转离接收器后，升降台才会恢复。';
    }
    if (kind === 'stone') {
      if (!['base', 'lift', 'arm'].includes(value)) return '请选择石像的有效停靠位。';
      if (value === this.stone) return '石像已经在这个位置。';
      const lower = ['lowerLiftDock', 'lift'].includes(this.position) && (this.position !== 'lift' || this.liftLevel === 0);
      const upper = ['upperE', 'upperLiftDock', 'lift'].includes(this.position) && (this.position !== 'lift' || this.liftLevel === 1);
      if ((this.stone === 'base' && value === 'lift') || (this.stone === 'lift' && value === 'base')) {
        if (!lower || this.liftLevel !== 0) return '请到下层站台，并让升降台停在下层。';
      } else if ((this.stone === 'lift' && value === 'arm') || (this.stone === 'arm' && value === 'lift')) {
        if (!upper || this.liftLevel !== 1) return '请到上层站台，并让升降台停在上层。';
        if (this.q !== 0) return '上桥的石像托盘需要先停在东侧装卸位（Ⅰ档）。';
      } else return '石像必须经过升降台转运。';
    }
    if (kind === 'latch') {
      if (value !== true) return '门闩只能从门内扣住。';
      if (this.latched) return '门闩已经扣住，上桥保险已解除。';
    }
    return '';
  }
  canAction(kind, value) { return !this.actionError(kind, value); }
  #capture() {
    return { started: this.started, position: this.position, entryOrientation: this.entryOrientation, q: this.q, view: this.view, liftLevel: this.liftLevel, stone: this.stone, latched: this.latched, won: this.won, steps: this.steps, actions: this.actions, rotations: this.rotations, viewsChanged: this.viewsChanged };
  }
  #saveTransaction() {
    if (this.#transaction) { this.#history.push(this.#transaction); if (this.#history.length > 256) this.#history.shift(); }
    this.#transaction = null;
  }
  planMove(to) {
    this.lastError = this.#idleError(); if (this.lastError) return null;
    const path = findPath(this.position, to, this);
    if (!path) { this.lastError = to === TOWER.goal && !this.latched ? '塔顶的收拢踏板连接着西侧门闩，需要先从门内扣住它。' : '这条道路尚未接通。观察桥的位置、接口纹样与当前视角。'; return null; }
    this.#pending = path.slice(1); this.moving = this.#pending.length > 0;
    this.#transaction = this.moving ? this.#capture() : null;
    return path;
  }
  arrive(id) {
    if (!this.started || this.won || !this.moving || this.mechanism || this.#pending[0] !== id) return false;
    this.position = id; this.steps++; this.#pending.shift(); this.moving = this.#pending.length > 0;
    if (id === TOWER.goal) { this.won = true; this.moving = false; this.#pending = []; }
    if (!this.moving) this.#saveTransaction();
    return true;
  }
  cancelMove() {
    if (this.#transaction && this.position !== this.#transaction.position) this.#saveTransaction(); else this.#transaction = null;
    this.#pending = []; this.moving = false;
  }
  beginAction(kind, value) {
    this.lastError = this.actionError(kind, value); if (this.lastError) return false;
    this.#transaction = this.#capture(); this.mechanism = { kind, value }; return true;
  }
  finishAction() {
    if (!this.mechanism || this.moving) return false;
    const { kind, value } = this.mechanism;
    if (kind === 'entry') { this.entryOrientation = value; this.rotations++; }
    if (kind === 'rings') { this.q = value; this.rotations++; }
    if (kind === 'view') { this.view = value; this.viewsChanged++; }
    if (kind === 'lift') this.liftLevel = value;
    if (kind === 'stone') this.stone = value;
    if (kind === 'latch') this.latched = true;
    this.actions++; this.mechanism = null; this.lastError = ''; this.#saveTransaction(); return true;
  }
  undo() {
    if (this.moving || this.mechanism) { this.lastError = '请等这次行走或机关运动结束，再撤销。'; return false; }
    const previous = this.#history.pop();
    if (!previous) { this.lastError = '还没有可以撤销的一步。'; return false; }
    Object.assign(this, previous, { moving: false, mechanism: null, lastError: '' }); this.#pending = []; this.#transaction = null;
    return true;
  }
  snapshot() {
    return { ...this.#capture(), moving: this.moving, mechanism: this.mechanism ? { ...this.mechanism } : null, lastError: this.lastError, powered: stoneOnPressure(this), gateOpen: gateOpen(this), upperControlsUnlocked: this.latched, canUndo: this.#history.length > 0 && !this.moving && !this.mechanism, historyDepth: this.#history.length };
  }
}
