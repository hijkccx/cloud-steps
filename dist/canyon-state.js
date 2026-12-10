const point = (x, y, z) => Object.freeze({ x, y, z });
const place = (x, y, z, kind = 'path') => Object.freeze({ x, y, z, face: 'floor', kind });
const freezeEdges = edges => Object.freeze(edges.map(edge => Object.freeze(edge)));
const when = conditions => Object.freeze(conditions);

const nodes = Object.freeze({
  start: place(-9, 1, 1, 'start'),
  mossTalk: place(-9, 1, -.8, 'moss'),
  entryBank: place(-6.8, 1, -.8, 'dock'),
  entryNear: place(-5.7, 1, -.8, 'port'),
  entryFar: place(-4.5, 2.2, .4, 'port'),
  courtBend: place(-2.9, 2.2, .4),
  rampFoot: place(-2.9, 2.2, -.8),
  rampTop: place(-2.9, 3.6, -3.2),
  upperBend: place(-2.9, 3.6, -4.3),
  hornTalk: place(-.9, 3.6, -4.3, 'horn'),
  bellWheel: place(1.35, 3.6, -4.3, 'bell'),
  finalBank: place(3.2, 3.6, -4.3),
  echoBank: place(4.85, 3.6, -4.3, 'dock'),
  echoNear: place(6.55, 3.6, -4.3, 'port'),
  echoFar: place(7.75, 4.8, -5.5, 'port'),
  echoCounter: place(9.15, 4.8, -5.5, 'counterweight'),
  echoBellWheel: place(9.15, 4.8, -3.4, 'echoBell'),
  echoReturnBank: place(9.15, 4.8, -1.9, 'dock'),
  returnNear: place(6.45, 4.8, -1.9, 'port'),
  returnFar: place(5.25, 3.6, -3.1, 'port'),
  returnBend: place(3.2, 3.6, -3.1),
  finalStem: place(3.2, 3.6, -2, 'dock'),
  finalNear: place(3.2, 3.6, .25, 'port'),
  finalFar: place(2.05, 4.75, 1.4, 'port'),
  exitStem: place(2.05, 4.75, 3.65, 'dock'),
  goal: place(2.05, 4.75, 5.4, 'goal'),
});

const fixedEdges = freezeEdges([
  ['start', 'mossTalk'], ['mossTalk', 'entryBank'],
  ['entryFar', 'courtBend'], ['courtBend', 'rampFoot'],
  ['rampFoot', 'rampTop'], ['rampTop', 'upperBend'],
  ['upperBend', 'hornTalk'], ['hornTalk', 'bellWheel'],
  ['bellWheel', 'finalBank'], ['finalBank', 'echoBank'], ['echoFar', 'echoCounter'],
  ['echoCounter', 'echoBellWheel'], ['echoBellWheel', 'echoReturnBank'],
  ['returnFar', 'returnBend'], ['finalBank', 'returnBend'], ['returnBend', 'finalStem'], ['exitStem', 'goal'],
]);

const slabs = Object.freeze([
  { id: 'entrySpan', a: 'entryBank', b: 'entryNear', from: 'entryBank', when: when({ moss: 1 }) },
  { id: 'hornSpan', a: 'finalStem', b: 'finalNear', from: 'finalStem', when: when({ horn: 2, counterweight: 1 }) },
  { id: 'mossSpan', a: 'exitStem', b: 'finalFar', from: 'exitStem', when: when({ moss: 2 }) },
  { id: 'echoSpan', a: 'echoBank', b: 'echoNear', from: 'echoBank', when: when({ moss: 3, horn: 1 }) },
  { id: 'counterweightSpan', a: 'echoReturnBank', b: 'returnNear', from: 'echoReturnBank', when: when({ moss: 2, counterweight: 1 }) },
].map(Object.freeze));

const views = Object.freeze([
  { id: 0, label: '斜看', axis: point(1, 1, -1) },
  { id: 1, label: '望谷', axis: point(1, 1, 1) },
  { id: 2, label: '看高台', axis: point(-1, 1, 1) },
].map(Object.freeze));

const illusions = Object.freeze([
  { id: 'entrySeam', a: 'entryNear', b: 'entryFar', aBank: 'entryBank', bBank: 'courtBend',
    direction: point(1, 0, 0), view: 1, label: '叶纹桥口', when: when({ moss: 1 }) },
  { id: 'echoSeam', a: 'echoNear', b: 'echoFar', aBank: 'echoBank', bBank: 'echoCounter',
    direction: point(1, 0, 0), view: 0, label: '回声桥口', when: when({ moss: 3, horn: 1 }) },
  { id: 'returnSeam', a: 'returnNear', b: 'returnFar', aBank: 'echoReturnBank', bBank: 'returnBend',
    direction: point(-1, 0, 0), view: 1, label: '配重桥口', when: when({ moss: 2, counterweight: 1 }) },
  { id: 'finalSeam', a: 'finalNear', b: 'finalFar', aBank: 'finalStem', bBank: 'exitStem',
    direction: point(0, 0, 1), view: 2, label: '钟纹桥口', when: when({ moss: 2, horn: 2, counterweight: 1 }) },
].map(Object.freeze));

const creature = (name, width, coords, indices) => {
  const path = Object.freeze(coords.map(xyz => point(...xyz)));
  return Object.freeze({
    name, width, path, stopIndices: Object.freeze(indices),
    stops: Object.freeze(indices.map(index => path[index])),
  });
};
const creatures = Object.freeze({
  moss: creature('苔团', .84, [
    [-10.05, 1, -.32], [-10.05, 1, 2.12], [-6.9, 1, 2.12], [-6.15, 1, 2.12],
    [-6.15, 1, 5.85], [-2.5, 2.8, 5.85], [1, 4.75, 5.85],
  ], [0, 2, 6, 4]),
  horn: creature('岩角', .95, [[-.9, 3.6, -5.6], [1.45, 3.6, -5.6], [3.35, 3.6, -5.6]], [0, 1, 2]),
});

const controlNodes = Object.freeze({
  moss: Object.freeze(['mossTalk']),
  horn: Object.freeze(['hornTalk']),
  bell: Object.freeze(['bellWheel']),
  echoBell: Object.freeze(['echoBellWheel']),
  counterweight: Object.freeze(['echoCounter']),
  view: Object.freeze(['start', 'mossTalk', 'courtBend', 'hornTalk', 'bellWheel', 'echoCounter', 'echoBellWheel']),
});
const describe = (label, icon, description, options) => Object.freeze({
  label, icon, description,
  options: Object.freeze(options.map(([value, label, detail]) => Object.freeze({ value, label, detail }))),
});
const actions = Object.freeze({
  moss: describe('苔团', '♣', '青苔怪熟悉峡谷的碎石小径。它愿意用自己的重量帮你搭桥。', [
    [1, '请去压低处踏板', '苔团走到下层踏板，伸出谷口的短桥'],
  ]),
  horn: describe('岩角', '◇', '岩角可以压住一处重踏板，分别给回声桥和终桥承重。', [
    [1, '请去回声承重台', '回声桥还需要苔团在回声踏板协力'],
    [2, '请去终桥承重台', '与已扣住的配重一起撑起近侧终桥'],
    [0, '请岩角回来', '岩角回到石台旁，离开承重踏板'],
  ]),
  bell: describe('谷钟', '♪', '谷钟可以召回苔团，也可以呼唤它走向回声踏板。', [
    [1, '敲低音', '唤苔团回到低处踏板'],
    [3, '敲回声音', '让苔团踩上回声踏板，与岩角合力撑起回声桥'],
  ]),
  echoBell: describe('塔钟', '♫', '塔钟的高音能传到峡谷高处。苔团一旦离开回声踏板，来时的桥就会收回。', [
    [3, '敲回声音', '唤苔团回到回声踏板，恢复来时短桥'],
    [2, '敲高音', '让苔团踩上高处踏板，为回程桥和远侧终桥承重'],
  ]),
  counterweight: describe('回程配重', '↧', '苔团踩住回声踏板时，拉索是松的。先扣住配重，再让苔团走上高处踏板拉出回程桥。', [
    [1, '扣住配重', '松开回程桥的拉索，让高处踏板带动桥面'],
    [0, '松开配重', '收回配重拉索'],
  ]),
  view: describe('观察方向', '◉', '在固定观景点找能完整对齐的一对带纹路的桥口。', [
    [0, '斜看', '观察通往回声塔的桥口'],
    [1, '望谷', '观察叶纹桥口和回程的配重桥口'],
    [2, '看高台', '观察高处的钟纹桥口'],
  ]),
});

export const CANYON = Object.freeze({
  chapter: 5, title: '鸣石峡谷', start: 'start', goal: 'goal', width: 1,
  nodes, fixedEdges, slabs, creatures, views, illusions, controlNodes, actions,
  edges: freezeEdges([...fixedEdges,
    ...slabs.map(({ a, b }) => [a, b]), ...illusions.map(({ a, b }) => [a, b]),
  ]),
  camera: Object.freeze({ target: point(-.45, 2.8, .1), height: 14, minWidth: 23, overviewHeight: 17 }),
});

const defaults = Object.freeze({ moss: 0, horn: 0, view: 0, counterweight: 0 });
export const actionField = kind => kind === 'bell' || kind === 'echoBell' ? 'moss' : kind;
const up = point(0, 1, 0);
const inRange = (value, max) => Number.isInteger(value) && value >= 0 && value <= max;
const valid = state => inRange(state.moss, 3) && inRange(state.horn, 2) &&
  inRange(state.view, views.length - 1) && inRange(state.counterweight, 1);
const matches = (state, conditions) => Object.entries(conditions).every(([key, value]) => state[key] === value);
const clamp = value => Math.min(1, Math.max(0, value));

function ease(value) {
  const t = clamp(value);
  return t * t * (3 - 2 * t);
}

export function slabExtension(slab, snapshot = defaults, motion = null) {
  const from = motion?.from ?? snapshot;
  const before = matches(from, slab.when);
  if (!motion) return Number(before);
  const after = matches({ ...from, [actionField(motion.kind)]: motion.to }, slab.when);
  if (before === after) return Number(before);
  return before ? 1 - ease(motion.progress / .24) : ease((motion.progress - .76) / .24);
}

export function creaturePose(id, snapshot = defaults, motion = null) {
  if (!Object.hasOwn(creatures, id)) return null;
  const { path, stops, stopIndices } = creatures[id];
  const from = motion?.from ?? snapshot;
  const current = from[id] ?? defaults[id];
  const rest = stop => ({
    position: { ...stops[stop] }, direction: { x: 0, y: 0, z: id === 'horn' ? 1 : -1 },
    walking: false, stop,
  });
  if (!motion || actionField(motion.kind) !== id || motion.to === current) return rest(current);
  if (motion.progress >= .76) return rest(motion.to);
  if (motion.progress <= 0) return rest(current);

  const start = stopIndices[current], end = stopIndices[motion.to];
  const forward = start < end;
  const waypoints = path.slice(Math.min(start, end), Math.max(start, end) + 1);
  if (!forward) waypoints.reverse();
  const lengths = waypoints.slice(1).map((b, index) => {
    const a = waypoints[index];
    return Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
  });
  let run = lengths.reduce((total, length) => total + length, 0) * ease(motion.progress / .76);
  let segment = 0;
  while (segment < lengths.length - 1 && run > lengths[segment]) run -= lengths[segment++];
  const a = waypoints[segment], b = waypoints[segment + 1];
  const { x, y, z } = a;
  const dx = b.x - x, dy = b.y - y, dz = b.z - z;
  const t = run / lengths[segment];
  const heading = Math.hypot(dx, dz);
  return {
    position: { x: x + dx * t, y: y + dy * t, z: z + dz * t },
    direction: { x: dx / heading, y: 0, z: dz / heading }, walking: true, stop: null,
  };
}

export function nodePosition(id) {
  if (!Object.hasOwn(nodes, id)) return null;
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

export class CanyonState {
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
      position: CANYON.start, moving: false, mechanism: null, won: false,
      steps: 0, actions: 0, viewsChanged: 0, lastError: '',
    });
    this.#pending = [];
    this.#history = [];
    this.#transaction = null;
    return this.snapshot();
  }

  #idleError() {
    if (!this.started) return '请先进入鸣石峡谷。';
    if (this.won) return '已经走出峡谷。可以重玩或撤销最后一次行走。';
    if (this.moving || this.mechanism) return '请等旅人、伙伴与桥面停稳。';
    return '';
  }

  actionError(kind, value) {
    const busy = this.#idleError();
    if (busy) return busy;
    if (!Object.hasOwn(actions, kind) || !actionOptions(kind).some(option => option.value === value)) return '请选择有效的操作。';
    if (!controlNodes[kind].includes(this.position)) {
      if (kind === 'view') return '请先走到固定观景点。';
      if (kind === 'bell' || kind === 'echoBell') return '请先走到要敲的钟旁。';
      if (kind === 'counterweight') return '请先走到回声塔的配重旁。';
      return '请先走到伙伴附近再开口。';
    }
    if ((kind === 'bell' || kind === 'echoBell') && this.moss === 0) return '还没与苔团约好钟声信号。';
    if (this[actionField(kind)] === value) {
      if (kind === 'view') return '正在这个观察方向。';
      if (kind === 'counterweight') return '配重已经就位。';
      return '伙伴已经在那个位置。';
    }
    if (kind === 'counterweight' && value === 1 && this.moss !== 3) {
      return '拉索已经绷紧。先用塔钟让苔团回到回声踏板。';
    }
    return '';
  }

  canAction(kind, value) {
    return !this.actionError(kind, value);
  }

  #capture() {
    return {
      started: this.started, position: this.position, moss: this.moss, horn: this.horn,
      view: this.view, counterweight: this.counterweight, won: this.won, steps: this.steps, actions: this.actions,
      viewsChanged: this.viewsChanged,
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
      this.lastError = to === CANYON.goal
        ? '出口还不通。看看两位伙伴的站位、配重和钟纹桥口。'
        : '道路还没接通。留意伸缩桥和桥口上的图案。';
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
    if (id === CANYON.goal) {
      this.won = true;
      this.moving = false;
      this.#pending = [];
    }
    if (!this.moving) this.#save();
    return true;
  }

  cancelMove() {
    if (!this.moving) return;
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
    this[actionField(kind)] = value;
    this.actions++;
    if (kind === 'view') this.viewsChanged++;
    this.mechanism = null;
    this.lastError = '';
    this.#save();
    return true;
  }

  undo() {
    if (this.moving || this.mechanism) {
      this.lastError = '请等旅人、伙伴与机关停稳，再撤销。';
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
