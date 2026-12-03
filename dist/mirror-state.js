const point = (x, y, z) => Object.freeze({ x, y, z });
const place = (x, y, z, kind = 'path') => Object.freeze({ x, y, z, face: 'floor', kind });
const freezeEdges = edges => Object.freeze(edges.map(edge => Object.freeze(edge)));
const when = conditions => Object.freeze(conditions);

const bridge = Object.freeze({
  pivot: point(0, 2.6, 0), halfLength: 2.4, width: .96,
  angles: Object.freeze([-Math.PI / 4, 0, Math.PI / 2]),
  ends: Object.freeze(['bridgeA', 'bridgeB']),
});
const nodes = Object.freeze({
  start: place(-8.1, 1.4, .8, 'start'),
  moonPad: place(-8.1, 1.4, -1.2, 'shadow'),
  moonStem: place(-7.4, 1.4, -1.2),
  moonNear: place(-6, 1.4, -1.2, 'port'),
  entryFar: place(-4.8, 2.6, 0, 'port'),
  centerWheel: place(-3.65, 2.6, 0, 'mirror'),
  centerDock: place(-2.6, 2.6, 0, 'dock'),
  bridgeA: place(-2.4, 2.6, 0, 'bridge'),
  bridgeB: place(2.4, 2.6, 0, 'bridge'),
  sunDock: place(3.6, 2.6, 0, 'dock'),
  sunPad: place(4.9, 2.6, 0, 'shadow'),
  sunRampFoot: place(4.9, 2.6, 1.18),
  sunRampTop: place(4.9, 3.8, 4.4),
  sunTurn: place(4.9, 3.8, 5.4),
  sunStem: place(2.75, 3.8, 5.4),
  sunNear: place(.8, 3.8, 5.4, 'port'),
  highFar: place(2, 2.6, 4.2, 'port'),
  highWheel: place(0, 2.6, 4.2, 'mirror'),
  highDock: place(0, 2.6, 2.6, 'dock'),
  goalDock: place(0, 2.6, -2.6, 'dock'),
  exitNear: place(0, 2.6, -4, 'port'),
  exitFar: place(1.1, 3.7, -5.1, 'port'),
  goal: place(1.1, 3.7, -7.4, 'goal'),
});
const fixedEdges = freezeEdges([
  ['start', 'moonPad'], ['moonPad', 'moonStem'],
  ['entryFar', 'centerWheel'], ['centerWheel', 'centerDock'],
  ['sunDock', 'sunPad'], ['sunPad', 'sunRampFoot'], ['sunRampFoot', 'sunRampTop'],
  ['sunRampTop', 'sunTurn'], ['sunTurn', 'sunStem'],
  ['highFar', 'highWheel'], ['highWheel', 'highDock'],
  ['goalDock', 'exitNear'], ['exitFar', 'goal'],
]);
const bridgeRoutes = Object.freeze([
  freezeEdges([]),
  freezeEdges([['centerDock', 'bridgeA'], ['bridgeA', 'bridgeB']]),
  freezeEdges([['highDock', 'bridgeB'], ['bridgeA', 'bridgeB'], ['bridgeA', 'goalDock']]),
]);
const slabs = Object.freeze([
  { id: 'moonSlab', a: 'moonStem', b: 'moonNear', from: 'moonStem', when: when({ shadow: 1 }) },
  { id: 'sunApron', a: 'bridgeB', b: 'sunDock', from: 'sunDock', when: when({ shadow: 1, mirror: 1 }) },
  { id: 'highSlab', a: 'sunStem', b: 'sunNear', from: 'sunStem', when: when({ shadow: 2 }) },
].map(Object.freeze));
const views = Object.freeze([
  { id: 0, label: '斜照', axis: point(1, 1, -1) },
  { id: 1, label: '正看', axis: point(1, 1, 1) },
  { id: 2, label: '侧看', axis: point(-1, 1, 1) },
].map(Object.freeze));
const illusions = Object.freeze([
  { id: 'moonSeam', a: 'moonNear', b: 'entryFar', aBank: 'moonStem', bBank: 'centerWheel',
    direction: point(1, 0, 0), view: 1, label: '月纹接口', when: when({ shadow: 1 }) },
  { id: 'highSeam', a: 'sunNear', b: 'highFar', aBank: 'sunStem', bBank: 'highWheel',
    direction: point(-1, 0, 0), view: 2, label: '日纹接口', when: when({ shadow: 2 }) },
  { id: 'exitSeam', a: 'exitNear', b: 'exitFar', aBank: 'goalDock', bBank: 'goal',
    direction: point(0, 0, -1), view: 0, label: '镜纹归门', when: when({ shadow: 2, mirror: 2 }) },
].map(Object.freeze));

const controlNodes = Object.freeze({
  shadow: Object.freeze(['moonPad', 'sunPad']),
  mirror: Object.freeze(['centerWheel', 'highWheel']),
  view: Object.freeze(['start', 'moonPad', 'centerWheel', 'sunPad', 'highWheel']),
});
const describe = (label, icon, description, options) => Object.freeze({
  label, icon, description,
  options: Object.freeze(options.map(([value, label, detail]) => Object.freeze({ value, label, detail }))),
});
const actions = Object.freeze({
  shadow: describe('留影踏板', '◐', '站在踏板上留影。旅人离开后，影子仍会压住脚下的踏板。庭院里只保留一道影子。', [
    [1, '留影在月纹', '压住月纹踏板，伸出下层短桥'],
    [2, '留影在日纹', '影子移到日纹，月纹对应的桥将收回'],
  ]),
  mirror: describe('折光镜桥', '◩', '两处手轮控制同一座镜桥。看清桥端停在哪里，再沿接好的路走。', [
    [0, '回到停泊位', '两端都离开固定平台'],
    [1, '转向日纹台', '让庭院中央的路线朝向日纹踏板'],
    [2, '转向光门', '让高台接上通往镜纹归门的路线'],
  ]),
  view: describe('观察方向', '◉', '在观景台换方向，找到能够拼成整面铜纹的两个桥口。', [
    [0, '斜照', '观察庭院的南北廊道'],
    [1, '正看', '观察入口一侧的桥口'],
    [2, '侧看', '观察爬坡后的桥口'],
  ]),
});

export const MIRROR = Object.freeze({
  chapter: 4, title: '留影镜庭', start: 'start', goal: 'goal', width: bridge.width,
  nodes, fixedEdges, bridge, bridgeRoutes, slabs, views, illusions, controlNodes, actions,
  edges: freezeEdges([...fixedEdges, ...bridgeRoutes.flat(), ...slabs.map(({ a, b }) => [a, b]),
    ...illusions.map(({ a, b }) => [a, b])]),
  camera: Object.freeze({ target: point(-1.3, 2.15, -.75), height: 13.6, minWidth: 19, overviewHeight: 16.5 }),
});

const defaults = Object.freeze({ shadow: 0, mirror: 0, view: 0 });
const up = point(0, 1, 0);
const valid = state => Object.keys(defaults).every(kind =>
  Number.isInteger(state[kind]) && state[kind] >= 0 && state[kind] < 3);
const matches = (state, conditions) => Object.entries(conditions).every(([kind, value]) => state[kind] === value);
const clamp = value => Math.min(1, Math.max(0, value));
const ease = value => {
  const t = clamp(value);
  return t * t * (3 - 2 * t);
};

export function bridgePose(snapshot = defaults, motion = null) {
  const from = motion?.from ?? snapshot;
  const start = bridge.angles[from.mirror ?? 0];
  if (motion?.kind !== 'mirror') return { angle: start, halfLength: bridge.halfLength };
  const phase = motion.progress;
  const swing = ease((phase - .22) / .56);
  const folded = Math.min(ease(phase / .22), ease((1 - phase) / .22));
  return {
    angle: start + (bridge.angles[motion.to] - start) * swing,
    halfLength: bridge.halfLength - .14 * folded,
  };
}

export function slabExtension(slab, snapshot = defaults, motion = null) {
  const from = motion?.from ?? snapshot;
  const before = matches(from, slab.when);
  if (!motion) return Number(before);
  const after = matches({ ...from, [motion.kind]: motion.to }, slab.when);
  if (before === after) return Number(before);
  const travel = motion.kind === 'mirror' ? .22 : .5;
  return before ? 1 - ease(motion.progress / travel) : ease((motion.progress - (1 - travel)) / travel);
}

export function animationPose(snapshot, motion) {
  if (motion?.kind !== 'mirror') return snapshot;
  const { angle, halfLength } = bridgePose(snapshot, motion);
  return { ...snapshot, bridgeAngle: angle, bridgeHalfLength: halfLength };
}

export function nodePosition(id, snapshot = defaults) {
  if (!Object.hasOwn(nodes, id)) return null;
  if (bridge.ends.includes(id)) {
    const angle = snapshot.bridgeAngle ?? bridge.angles[snapshot.mirror ?? 0];
    const offset = (id === bridge.ends[0] ? -1 : 1) * (snapshot.bridgeHalfLength ?? bridge.halfLength);
    const { x, y, z } = bridge.pivot;
    return { x: x + offset * Math.cos(angle), y, z: z + offset * Math.sin(angle) };
  }
  const { x, y, z } = nodes[id];
  return { x, y, z };
}

export const nodeFace = id => nodes[id]?.face ?? null;
export const nodeUp = id => Object.hasOwn(nodes, id) ? up : null;

export function seamIsOpen(seam, snapshot = defaults) {
  return snapshot.view === seam.view && matches(snapshot, seam.when);
}

export function activeEdges(snapshot = defaults) {
  const state = { ...defaults, ...snapshot };
  if (!valid(state)) return [];
  return [
    ...fixedEdges,
    ...bridgeRoutes[state.mirror],
    ...slabs.filter(slab => matches(state, slab.when)).map(({ a, b }) => [a, b]),
    ...illusions.filter(seam => seamIsOpen(seam, state)).map(({ a, b }) => [a, b]),
  ].map(edge => [...edge]);
}

export function findPath(from, to, snapshot = defaults) {
  if (!Object.hasOwn(nodes, from) || !Object.hasOwn(nodes, to) || !valid({ ...defaults, ...snapshot })) return null;
  const neighbors = new Map(Object.keys(nodes).map(id => [id, []]));
  for (const [a, b] of activeEdges(snapshot)) {
    neighbors.get(a).push(b);
    neighbors.get(b).push(a);
  }
  const queue = [from];
  const previous = new Map([[from, null]]);
  for (let cursor = 0; cursor < queue.length; cursor++) {
    const current = queue[cursor];
    if (current === to) {
      const route = [];
      for (let id = to; id !== null; id = previous.get(id)) route.push(id);
      return route.reverse();
    }
    for (const neighbor of neighbors.get(current)) {
      if (previous.has(neighbor)) continue;
      previous.set(neighbor, current);
      queue.push(neighbor);
    }
  }
  return null;
}

export const controlCandidates = kind => [...(controlNodes[kind] ?? [])];
export const actionOptions = kind => actions[kind]?.options ?? [];

export class MirrorState {
  #pending = [];
  #history = [];
  #transaction = null;

  constructor() {
    this.started = false;
    this.reset();
  }

  start() {
    this.started = true;
    this.lastError = '';
    return true;
  }

  reset() {
    Object.assign(this, defaults, {
      position: MIRROR.start, moving: false, mechanism: null, won: false,
      steps: 0, actions: 0, rotations: 0, viewsChanged: 0, lastError: '',
    });
    this.#pending = [];
    this.#history = [];
    this.#transaction = null;
    return this.snapshot();
  }

  #idleError() {
    if (!this.started) return '请先走进留影镜庭。';
    if (this.won) return '已抵达光门。你可以重玩或撤销最后一次行走。';
    if (this.moving || this.mechanism) return '请等旅人和机关停稳。';
    return '';
  }

  actionError(kind, value) {
    const busy = this.#idleError();
    if (busy) return busy;
    if (!Object.hasOwn(actions, kind)) return '没有这个机关。';
    if (!actionOptions(kind).some(option => option.value === value)) return '请选择有效的操作。';
    if (kind === 'shadow' && this.position !== controlNodes.shadow[value - 1]) return '请先亲自站上对应的踏板。';
    if (!controlNodes[kind].includes(this.position)) {
      return kind === 'view' ? '请先走到固定观景台。' : '请先走到固定手轮旁。';
    }
    if (this[kind] === value) {
      return kind === 'shadow' ? '影子已留在这块踏板上。' : '已经停在这个位置。';
    }
    return '';
  }

  canAction(kind, value) {
    return !this.actionError(kind, value);
  }

  #capture() {
    return {
      started: this.started, position: this.position, shadow: this.shadow, mirror: this.mirror,
      view: this.view, won: this.won, steps: this.steps, actions: this.actions,
      rotations: this.rotations, viewsChanged: this.viewsChanged,
    };
  }

  #save() {
    this.#history.push(this.#transaction);
    if (this.#history.length > 256) this.#history.shift();
    this.#transaction = null;
  }

  planMove(to) {
    this.lastError = this.#idleError();
    if (this.lastError) return null;
    const route = findPath(this.position, to, this);
    if (!route) {
      this.lastError = to === MIRROR.goal
        ? '光门的路线尚未接通。看看影子、镜桥和桥口铜纹。'
        : '道路还未接通。观察桥端停靠、踏板和桥口铜纹。';
      return null;
    }
    this.#pending = route.slice(1);
    this.moving = this.#pending.length > 0;
    this.#transaction = this.moving ? this.#capture() : null;
    return route;
  }

  arrive(id) {
    if (!this.started || !this.moving || this.mechanism || this.#pending[0] !== id) return false;
    this.position = id;
    this.steps++;
    this.#pending.shift();
    this.moving = this.#pending.length > 0;
    if (id === MIRROR.goal) {
      this.won = true;
      this.moving = false;
      this.#pending = [];
    }
    if (!this.moving) this.#save();
    return true;
  }

  cancelMove() {
    if (this.#transaction && this.position !== this.#transaction.position) this.#save();
    this.#transaction = null;
    this.#pending = [];
    this.moving = false;
  }

  beginAction(kind, value) {
    this.lastError = this.actionError(kind, value);
    if (this.lastError) return false;
    this.#transaction = this.#capture();
    this.mechanism = { kind, value };
    return true;
  }

  finishAction() {
    if (!this.mechanism || this.moving) return false;
    const { kind, value } = this.mechanism;
    this[kind] = value;
    this.actions++;
    if (kind === 'mirror') this.rotations++;
    if (kind === 'view') this.viewsChanged++;
    this.mechanism = null;
    this.lastError = '';
    this.#save();
    return true;
  }

  undo() {
    if (this.moving || this.mechanism) {
      this.lastError = '请等旅人和机关停稳，再撤销。';
      return false;
    }
    const previous = this.#history.pop();
    if (!previous) {
      this.lastError = '还没有可以撤销的一步。';
      return false;
    }
    Object.assign(this, previous, { moving: false, mechanism: null, lastError: '' });
    this.#pending = [];
    this.#transaction = null;
    return true;
  }

  snapshot() {
    return {
      ...this.#capture(), face: nodeFace(this.position), moving: this.moving,
      mechanism: this.mechanism ? { ...this.mechanism } : null,
      lastError: this.lastError, canUndo: this.#history.length > 0 && !this.moving && !this.mechanism,
      historyDepth: this.#history.length,
    };
  }
}
