const place = (x, y, z, face, kind = 'path') => Object.freeze({ x, y, z, face, kind });
const point = (x, y, z) => Object.freeze({ x, y, z });
const shuttle = Object.freeze({
  x: 4.85, y: 4.75, z: -.45, spacing: 1.55, length: 2.8, width: .92,
  docks: Object.freeze(['railEntry', 'foldDock', 'clutchDock']),
});
const clutchLink = Object.freeze({ id: 'clutchLink', a: 'foldDock', b: 'foldBank', face: 'roof' });

const nodes = Object.freeze({
  start: place(5.2, 0, -3, 'floor', 'start'),
  floorWheel: place(3.95, 0, -3, 'floor', 'tower'),
  floorLock: place(3.4, 0, -3, 'floor'),
  floorStep: place(2.3, 0, -3, 'floor'),
  lowFloorDock: place(1.55, 0, -3, 'floor', 'dock'),
  cabLow: place(.95, 0, -3, 'floor', 'cabin'),
  lowWallDock: place(0, 1.55, -3, 'wall', 'dock'),
  wallRise: place(0, 3, -3, 'wall'),
  wallInEdge: place(0, 3, -.46, 'wall'),
  panelWallIn: place(0, 3, 0, 'wall', 'panel'),
  panelWallOut: place(0, 3.9, 0, 'wall', 'panel'),
  wallOutEdge: place(0, 3.9, .46, 'wall'),
  wallWheel: place(0, 3.9, 1.4, 'wall', 'tower'),
  wallLock: place(0, 3.9, 1.9, 'wall'),
  wallStep: place(0, 3.9, 3, 'wall'),
  highWallDock: place(0, 4.45, 3, 'wall', 'dock'),
  cabHigh: place(0, 5.05, 3, 'wall', 'cabin'),
  highRoofDock: place(1.55, 6, 3, 'roof', 'dock'),
  roofWheel: place(2.4, 6, 3, 'roof', 'tower'),
  roofMirrorTurn: place(3.6, 6, 3, 'roof'),
  roofMirrorBank: place(3.6, 6, 1.6, 'roof'),
  roofMirrorNear: place(3.6, 6, .8, 'roof', 'port'),
  roofMirrorFar: place(4.85, 4.75, 2.05, 'roof', 'port'),
  railEntry: place(4.85, 4.75, .95, 'roof', 'dock'),
  shuttle: place(shuttle.x, shuttle.y, shuttle.z, 'roof', 'rail'),
  foldDock: place(6.4, 4.75, -1.85, 'roof', 'dock'),
  foldBank: place(6.4, 4.75, -2.65, 'roof'),
  foldWheel: place(6.4, 4.75, -3.5, 'roof', 'fold'),
  clutchDock: place(7.95, 4.75, .95, 'roof', 'dock'),
  clutchWheel: place(7.95, 4.75, 2.55, 'roof', 'clutch'),
  roofFinalTurn: place(2.4, 6, 0, 'roof'),
  roofFinalBank: place(.65, 6, 0, 'roof'),
  panelRoofIn: place(0, 6, 0, 'roof', 'panel'),
  panelRoofOut: place(-3.5, 6, 0, 'roof', 'panel'),
  finishNear: place(-3.9, 6, 0, 'roof', 'dock'),
  exitNear: place(-4.6, 6, 0, 'roof', 'port'),
  exitFar: place(-5.6, 5, 1, 'roof', 'port'),
  goal: place(-7.25, 5, 1, 'roof', 'goal'),
});

const freezeEdges = edges => Object.freeze(edges.map(edge => Object.freeze(edge)));
const fixedEdges = freezeEdges([
  ['start', 'floorWheel'], ['floorWheel', 'floorLock'], ['floorStep', 'lowFloorDock'],
  ['lowWallDock', 'wallRise'], ['wallRise', 'wallInEdge'],
  ['wallOutEdge', 'wallWheel'], ['wallWheel', 'wallLock'], ['wallStep', 'highWallDock'],
  ['highRoofDock', 'roofWheel'], ['roofWheel', 'roofMirrorTurn'], ['roofMirrorBank', 'roofMirrorNear'],
  ['roofMirrorFar', 'railEntry'], ['foldBank', 'foldWheel'], ['clutchDock', 'clutchWheel'],
  ['roofWheel', 'roofFinalTurn'],
  ['panelRoofOut', 'finishNear'], ['finishNear', 'exitNear'], ['exitFar', 'goal'],
]);

const towerLinks = Object.freeze([
  { id: 'floorLink', a: 'floorLock', b: 'floorStep', phase: 1, face: 'floor' },
  { id: 'wallLink', a: 'wallLock', b: 'wallStep', phase: 2, face: 'wall' },
  { id: 'mirrorLink', a: 'roofMirrorTurn', b: 'roofMirrorBank', phase: 2, face: 'roof' },
  { id: 'roofLink', a: 'roofFinalTurn', b: 'roofFinalBank', phase: 1, face: 'roof' },
].map(Object.freeze));

const cabins = Object.freeze({
  cabLow: Object.freeze({ pivot: point(.95, .95, -3), radius: .95, length: 1.2, width: .92, faces: Object.freeze(['floor', 'wall']), docks: Object.freeze(['lowFloorDock', 'lowWallDock']) }),
  cabHigh: Object.freeze({ pivot: point(.95, 5.05, 3), radius: .95, length: 1.2, width: .92, faces: Object.freeze(['wall', 'roof']), docks: Object.freeze(['highWallDock', 'highRoofDock']) }),
});
const panel = Object.freeze({ hinge: point(0, 6, 0), length: 3.5, width: .92 });
const panelEdges = Object.freeze([
  freezeEdges([['wallInEdge', 'panelWallIn'], ['panelWallIn', 'panelWallOut'], ['panelWallOut', 'wallOutEdge']]),
  freezeEdges([['roofFinalBank', 'panelRoofIn'], ['panelRoofIn', 'panelRoofOut']]),
]);

const views = Object.freeze([
  { id: 0, label: '斜上', axis: point(1, .82, 1) },
  { id: 1, label: '西侧', axis: point(-1, -1, 1) },
  { id: 2, label: '仰视', axis: point(1, -1, 1) },
].map(Object.freeze));
const illusions = Object.freeze([
  { id: 'roofSeam', a: 'roofMirrorNear', b: 'roofMirrorFar', aBank: 'roofMirrorBank', bBank: 'railEntry', view: 2, direction: point(0, 0, -1), label: '双纹星缝' },
  { id: 'exitSeam', a: 'exitNear', b: 'exitFar', aBank: 'finishNear', bBank: 'goal', view: 1, direction: point(-1, 0, 0), label: '三纹归门' },
].map(Object.freeze));

const controlNodes = Object.freeze({
  tower: Object.freeze(['floorWheel', 'wallWheel', 'roofWheel']),
  cabLow: Object.freeze(['cabLow']),
  cabHigh: Object.freeze(['cabHigh']),
  rail: Object.freeze(['shuttle']),
  clutch: Object.freeze(['clutchWheel']),
  panel: Object.freeze(['foldWheel']),
  view: Object.freeze(['start', 'floorWheel', 'lowFloorDock', 'lowWallDock', 'wallWheel', 'highWallDock', 'cabHigh', 'highRoofDock', 'roofWheel', 'foldWheel', 'finishNear']),
});
const describe = (label, icon, description, options) => Object.freeze({
  label, icon, description,
  options: Object.freeze(options.map(([value, title, detail]) => Object.freeze({ value, label: title, detail }))),
});
const actions = Object.freeze({
  tower: describe('中央转塔', '◎', '三面的连杆同步转动。先看自己站在哪一面，再决定转塔要接哪段路。', [
    [0, 'Ⅰ · 停泊', '收回各面的转塔廊板'],
    [1, 'Ⅱ · 环廊', '接地面转角舱和顶面终桥'],
    [2, 'Ⅲ · 天井', '接墙面转角舱和顶面双纹廊'],
  ]),
  cabLow: describe('地墙转角舱', '◒', '走上舱内平台再转动。舱会带旅人转动四分之一圈，让双脚换到新的支撑面。', [
    [0, '朝向地面', '转回入口地面'], [1, '朝向侧墙', '转到可行走的墙面'],
  ]),
  cabHigh: describe('墙顶转角舱', '◕', '走上舱内平台再转动。从墙面转到天花板后，可以选用仰视观察脚下道路。', [
    [0, '朝向侧墙', '转回墙面'], [1, '朝向天花板', '转到可倒悬行走的顶面'],
  ]),
  rail: describe('星轨滑舱', '⇆', '站在滑舱上换站，每次只能到相邻一站。停稳后，从对应的站台下去。', [
    [0, '西站', '通向双纹星缝'],
    [1, '中站', '短桥接通后可前往翻板台'],
    [2, '东站', '通向中站拨杆'],
  ]),
  clutch: describe('中站拨杆', '⌁', '东站的拨杆控制中站短桥的伸缩。接桥后可从中站步行前往翻板台。', [
    [0, '收回中站短桥', '断开滑舱和翻板台之间的路'],
    [1, '接上中站短桥', '从中站接通翻板台'],
  ]),
  panel: describe('翻面廊板', '◧', '在固定的翻板台操作同一块廊板。立起时可以贴墙登高，翻平时可以倒悬过桥。', [
    [0, '立回墙面', '恢复墙面登高走道'], [1, '翻成顶桥', '打开通向三纹归门的顶面步道'],
  ]),
  view: describe('观察方向', '◉', '带相同纹样的端口只有在对齐的观察方向才可穿过。改变观察方向不会改变人物的行走面。', [
    [0, '斜上', '观察地面和侧墙'], [1, '西侧', '查看西侧倒悬桥'], [2, '仰视', '查看东侧天井'],
  ]),
});

export const STAR = Object.freeze({
  title: '倒悬星庭',
  chapter: 3,
  nodes,
  start: 'start',
  goal: 'goal',
  fixedEdges,
  edges: freezeEdges([
    ...fixedEdges.map(edge => [...edge]),
    ...towerLinks.map(({ a, b }) => [a, b]),
    ...Object.entries(cabins).flatMap(([id, cab]) => cab.docks.map(dock => [id, dock])),
    ...panelEdges.flat().map(edge => [...edge]),
    ...illusions.map(({ a, b }) => [a, b]),
    ...shuttle.docks.map(dock => ['shuttle', dock]),
    [clutchLink.a, clutchLink.b],
  ]),
  towerLinks,
  cabins,
  shuttle,
  clutchLink,
  panel,
  panelEdges,
  illusions,
  views,
  controlNodes,
  actions,
  camera: Object.freeze({ target: point(-.5, 3, .3), height: 13.6, minWidth: 17.25, overviewHeight: 17 }),
});

const defaults = Object.freeze({ tower: 0, cabLow: 0, cabHigh: 0, rail: 0, clutch: 0, panel: 0, view: 0 });
const faceNormals = Object.freeze({ floor: point(0, 1, 0), wall: point(1, 0, 0), roof: point(0, -1, 0) });
const hasNode = id => Object.hasOwn(nodes, id);
const option = (value, count) => Number.isInteger(value) && value >= 0 && value < count;
const values = snapshot => ({ ...defaults, ...snapshot });
const valid = state =>
  option(state.tower, 3) && option(state.cabLow, 2) && option(state.cabHigh, 2)
  && option(state.rail, shuttle.docks.length) && option(state.clutch, 2)
  && option(state.panel, 2) && option(state.view, 3);

export function nodePosition(id, snapshot = defaults) {
  if (!hasNode(id)) return null;
  if (id === 'shuttle') {
    const { x, y, z, spacing } = shuttle;
    return { x: x + spacing * (snapshot.rail ?? 0), y, z };
  }
  const cab = cabins[id];
  if (!cab) {
    const { x, y, z } = nodes[id];
    return { x, y, z };
  }
  const angle = (snapshot[id] ?? 0) * Math.PI / 2;
  const { x, y, z } = cab.pivot;
  const { radius } = cab;
  if (!Number.isFinite(angle)) return null;
  return id === 'cabLow'
    ? { x: x - radius * Math.sin(angle), y: y - radius * Math.cos(angle), z }
    : { x: x - radius * Math.cos(angle), y: y + radius * Math.sin(angle), z };
}

export function nodeUp(id, snapshot = defaults) {
  if (!hasNode(id)) return null;
  if (!Object.hasOwn(cabins, id)) return faceNormals[nodes[id].face];
  const angle = (snapshot[id] ?? 0) * Math.PI / 2;
  return id === 'cabLow' ? point(Math.sin(angle), Math.cos(angle), 0) : point(Math.cos(angle), -Math.sin(angle), 0);
}

export function nodeFace(id, snapshot = defaults) {
  if (!hasNode(id)) return null;
  const cab = cabins[id];
  return cab ? cab.faces[Math.round(snapshot[id] ?? 0)] : nodes[id].face;
}

export function animationPose(snapshot, motion) {
  if (!motion || (motion.kind !== 'rail' && !Object.hasOwn(cabins, motion.kind))) return snapshot;
  const from = motion.from ?? snapshot;
  const position = from[motion.kind] + (motion.to - from[motion.kind]) * motion.progress;
  return { ...snapshot, [motion.kind]: position };
}

export function activeEdges(snapshot = defaults) {
  const state = values(snapshot);
  if (!valid(state)) return [];
  const edges = fixedEdges.map(edge => [...edge]);
  for (const link of towerLinks) if (state.tower === link.phase) edges.push([link.a, link.b]);
  for (const [id, cabin] of Object.entries(cabins)) edges.push([id, cabin.docks[state[id]]]);
  for (const edge of panelEdges[state.panel]) edges.push([...edge]);
  for (const seam of illusions) if (state.view === seam.view) edges.push([seam.a, seam.b]);
  edges.push(['shuttle', shuttle.docks[state.rail]]);
  if (state.clutch === 1) edges.push([clutchLink.a, clutchLink.b]);
  return edges;
}

export function findPath(from, to, snapshot = defaults) {
  if (!hasNode(from) || !hasNode(to) || !valid(values(snapshot))) return null;
  const neighbors = new Map(Object.keys(nodes).map(id => [id, []]));
  for (const [a, b] of activeEdges(snapshot)) {
    neighbors.get(a).push(b);
    neighbors.get(b).push(a);
  }
  const queue = [from];
  const previous = new Map([[from, null]]);
  for (let index = 0; index < queue.length; index++) {
    const cursor = queue[index];
    if (cursor === to) {
      const route = [];
      for (let id = to; id !== null; id = previous.get(id)) route.push(id);
      return route.reverse();
    }
    for (const neighbor of neighbors.get(cursor)) {
      if (previous.has(neighbor)) continue;
      previous.set(neighbor, cursor);
      queue.push(neighbor);
    }
  }
  return null;
}

export function controlCandidates(kind, snapshot = defaults) {
  const ids = controlNodes[kind] ?? [];
  const face = snapshot.position ? nodeFace(snapshot.position, snapshot) : null;
  if (kind === 'tower' && face) return ids.filter(id => nodes[id].face === face);
  return [...ids];
}

export function actionOptions(kind) {
  return actions[kind]?.options ?? [];
}

export class StarState {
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
      position: STAR.start, moving: false, mechanism: null, won: false,
      steps: 0, actions: 0, rotations: 0, viewsChanged: 0, lastError: '',
    });
    this.#pending = [];
    this.#history = [];
    this.#transaction = null;
    return this.snapshot();
  }

  #idleError() {
    if (!this.started) return '请先走进倒悬星庭。';
    if (this.won) return '已抵达星门。你可以重玩或撤销最后一次行走。';
    if (this.moving || this.mechanism) return '请等旅人和机关停稳。';
    return '';
  }

  actionError(kind, value) {
    const busy = this.#idleError();
    if (busy) return busy;
    if (!Object.hasOwn(actions, kind)) return '没有这个机关。';
    if (!controlNodes[kind].includes(this.position)) {
      if (Object.hasOwn(cabins, kind)) return '请先站到转角舱内再转动。';
      if (kind === 'rail') return '请先走上滑舱，再选择停靠站。';
      if (kind === 'view') return '请先走到观景台或固定手轮旁。';
      return '请先走到对应的手轮旁。';
    }
    if (!actions[kind].options.some(item => item.value === value)) return '请选择有效的停靠位置。';
    if (this[kind] === value) return '已经停在这个位置。';
    if (kind === 'rail' && Math.abs(this.rail - value) > 1) return '滑舱每次只到相邻一站。';
    return '';
  }

  canAction(kind, value) {
    return !this.actionError(kind, value);
  }

  #capture() {
    return {
      started: this.started, position: this.position, tower: this.tower,
      cabLow: this.cabLow, cabHigh: this.cabHigh, panel: this.panel, view: this.view,
      rail: this.rail, clutch: this.clutch,
      won: this.won, steps: this.steps, actions: this.actions,
      rotations: this.rotations, viewsChanged: this.viewsChanged,
    };
  }

  #save() {
    if (this.#transaction) {
      this.#history.push(this.#transaction);
      if (this.#history.length > 256) this.#history.shift();
    }
    this.#transaction = null;
  }

  planMove(to) {
    this.lastError = this.#idleError();
    if (this.lastError) return null;
    const route = findPath(this.position, to, this);
    if (!route) {
      this.lastError = to === STAR.goal
        ? '还没有接通星门。观察转塔、廊板朝向和三纹接口。'
        : '道路还未接通。观察当前行走面、转塔档位与接口纹样。';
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
    if (id === STAR.goal) {
      this.won = true;
      this.moving = false;
      this.#pending = [];
    }
    if (!this.moving) this.#save();
    return true;
  }

  cancelMove() {
    if (this.#transaction && this.position !== this.#transaction.position) this.#save();
    else this.#transaction = null;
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
    if (kind === 'view') this.viewsChanged++;
    else if (kind !== 'rail') this.rotations++;
    this.actions++;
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
      ...this.#capture(),
      face: nodeFace(this.position, this),
      moving: this.moving,
      mechanism: this.mechanism ? { ...this.mechanism } : null,
      lastError: this.lastError,
      canUndo: this.#history.length > 0 && !this.moving && !this.mechanism,
      historyDepth: this.#history.length,
    };
  }
}
