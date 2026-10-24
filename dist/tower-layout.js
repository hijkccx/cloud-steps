import { LEVEL as ENTRY } from './level.js';

const nodes = Object.fromEntries(Object.entries(ENTRY.nodes).map(([id, value]) => [
  id === 'goal' ? 'court' : id,
  { ...value, kind: id === 'goal' ? 'court' : value.kind, region: 'entry' },
]));
const add = (id, x, y, z, kind = 'path', region = 'tower', extra = {}) => {
  nodes[id] = { x, y, z, kind, region, ...extra };
};
for (const [floor, y] of [['lower', 3.6], ['upper', 6.6]]) {
  add(`${floor}Hub`, 10, y, -2, 'ring', 'tower', { floor, distance: 0 });
  add(`${floor}Mid`, 11.3, y, -2, 'ring', 'tower', { floor, distance: 1.3 });
  add(`${floor}Tip`, 12.6, y, -2, 'ring', 'tower', { floor, distance: 2.6 });
  for (const [name, x, z] of [['E', 13.8, -2], ['N', 10, -5.8], ['W', 6.2, -2], ['S', 10, 1.8]]) {
    add(`${floor}${name}`, x, y, z, 'observatory');
  }
}

// Every illusion translates exactly along one of the three camera axes. Its
// two roads continue in the same world direction, rather than overlapping.
add('wPort', 6.2, 3.6, -1.2, 'port');
add('sPort', 9.2, 6.6, 1.8, 'port');
add('sOuter', 9.2, 6.6, 2.6);
add('sCorner', 10, 6.6, 2.6);
add('nPort', 9.2, 3.6, -5.8, 'port');
add('uwPort', 6.2, 6.6, -2.8, 'port');
add('uwOuter', 5.4, 6.6, -2.8, 'gate');
add('uwInner', 5.4, 6.6, -2, 'latch');
add('unPort', 10.8, 6.6, -5.8, 'port');
add('crown', 13.8, 9.6, -8.8, 'port', 'crown');
add('crown1', 14.6, 9.6, -8.8, 'observatory', 'crown');
add('crownGate', 15.6, 9.6, -8.8, 'gate', 'crown');
add('goal', 16.6, 9.6, -8.8, 'goal', 'crown');

for (const [floor, y] of [['lower', 3.6], ['upper', 6.6]]) {
  add(`${floor}LiftCorner`, 15, y, -2);
  add(`${floor}LiftDock`, 15, y, -3.15, 'liftDock');
}
add('lift', 15, 3.6, -4, 'lift');

const fixedEdges = [
  ...ENTRY.edges.filter(([a, b]) => !(a === 'seam' && b === 'landing')).map(edge => edge.map(id => id === 'goal' ? 'court' : id)),
  ['court', 'lowerW'], ['lowerW', 'wPort'],
  ['sPort', 'sOuter'], ['sOuter', 'sCorner'], ['sCorner', 'upperS'],
  ['lowerN', 'nPort'], ['uwPort', 'uwOuter'], ['uwInner', 'upperW'],
  ['upperN', 'unPort'], ['crown', 'crown1'], ['crownGate', 'goal'],
  ['lowerE', 'lowerLiftCorner'], ['lowerLiftCorner', 'lowerLiftDock'],
  ['upperE', 'upperLiftCorner'], ['upperLiftCorner', 'upperLiftDock'],
  ['lowerHub', 'lowerMid'], ['lowerMid', 'lowerTip'],
  ['upperHub', 'upperMid'], ['upperMid', 'upperTip'],
];
const illusions = [
  { id: 'entry', a: 'seam', b: 'landing', view: 0, direction: { x: 0, y: 0, z: -1 }, requires: 'entry', label: '云桥' },
  { id: 'return', a: 'wPort', b: 'sPort', view: 0, direction: { x: 0, y: 0, z: 1 }, label: '回声接口' },
  { id: 'west', a: 'nPort', b: 'uwPort', view: 1, direction: { x: -1, y: 0, z: 0 }, label: '折影接口' },
  { id: 'crown', a: 'unPort', b: 'crown', view: 2, direction: { x: 1, y: 0, z: 0 }, label: '登顶接口' },
];
const ringEdges = [0, 1, 2, 3].flatMap(q => [
  ['lowerTip', ['lowerE', 'lowerN', 'lowerW', 'lowerS'][q]],
  ['upperTip', ['upperE', 'upperS', 'upperW', 'upperN'][q]],
]);
const controlNodes = {
  entry: ['start', 's1', 's2', 's3', 'hub', 'landing', 't1', 't2', 't3', 't4', 'court'],
  rings: ['lowerW', 'lowerHub', 'lowerMid', 'lowerTip', 'uwInner', 'upperHub', 'upperMid', 'upperTip'],
  lift: ['lowerLiftDock', 'upperLiftDock', 'lift'],
  stone: ['lowerLiftDock', 'upperLiftDock', 'upperE', 'lift'],
  latch: ['uwInner'],
  view: ['start', 'court', 'lowerW', 'lowerN', 'lowerE', 'lowerS', 'upperW', 'upperN', 'upperE', 'upperS', 'lowerLiftDock', 'upperLiftDock', 'uwInner', 'crown1'],
};

const freezeList = list => Object.freeze(list.map(value => Object.freeze(Array.isArray(value) ? [...value] : { ...value })));
export const TOWER = Object.freeze({
  nodes: Object.freeze(Object.fromEntries(Object.entries(nodes).map(([id, node]) => [id, Object.freeze(node)]))),
  fixedEdges: freezeList(fixedEdges),
  edges: freezeList([...fixedEdges, ...ringEdges, ...illusions.map(({ a, b }) => [a, b]), ['uwOuter', 'uwInner'], ['lowerLiftDock', 'lift'], ['upperLiftDock', 'lift'], ['crown1', 'crownGate']]),
  illusions: Object.freeze(illusions.map(value => Object.freeze({ ...value, near: value.a, far: value.b, direction: Object.freeze(value.direction) }))),
  views: Object.freeze([
    Object.freeze({ id: 0, label: '晨光', axis: Object.freeze({ x: 1, y: 1, z: 1 }) }),
    Object.freeze({ id: 1, label: '折影', axis: Object.freeze({ x: -1, y: 1, z: 1 }) }),
    Object.freeze({ id: 2, label: '暮光', axis: Object.freeze({ x: 1, y: 1, z: -1 }) }),
  ]),
  controlNodes: Object.freeze(Object.fromEntries(Object.entries(controlNodes).map(([kind, ids]) => [kind, Object.freeze(ids)]))),
  start: 'start', goal: 'goal',
  bridgeNodeIds: ENTRY.bridgeNodeIds,
  bridgeAngles: ENTRY.bridgeAngles,
  illusionPair: ENTRY.illusionPair,
  lowerRingNodes: Object.freeze(['lowerHub', 'lowerMid', 'lowerTip']),
  upperRingNodes: Object.freeze(['upperHub', 'upperMid', 'upperTip']),
  ringPivot: Object.freeze({ x: 10, z: -2 }),
  ringDocks: Object.freeze({ lower: Object.freeze(['lowerE', 'lowerN', 'lowerW', 'lowerS']), upper: Object.freeze(['upperE', 'upperS', 'upperW', 'upperN']) }),
  heights: Object.freeze({ lower: 3.6, upper: 6.6, crown: 9.6 }),
  stoneBase: Object.freeze({ x: 15, y: 3.6, z: -1.3 }),
  liftPosition: Object.freeze({ x: 15, y: 3.6, z: -4 }),
});

export const LAYOUT = TOWER;
export const TOWER_LAYOUT = TOWER;
