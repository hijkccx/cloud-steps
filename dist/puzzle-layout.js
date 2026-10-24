import { LEVEL as ENTRY } from './level.js';

// Coordinates are shared by the navigation graph and the real 3D mechanisms.
const nodes=Object.fromEntries(Object.entries(ENTRY.nodes).map(([id,n])=>[id==='goal'?'court':id,{...n,region:'entry',kind:id==='goal'?'court':n.kind}]));
const add=(id,x,y,z,kind='path',region='garden',extra={})=>nodes[id]={x,y,z,kind,region,...extra};
add('court1',6,3.6,-2);add('plaza',8,3.6,-2,'plaza');
add('statueControl',6.4,3.6,-3.4,'control');
add('liftDock',8,3.6,-4.7,'dock');add('lift',8,3.6,-6,'lift');
add('upperDock',9.8,6.2,-6,'dock');add('sun',11.4,6.2,-6,'rune');
add('stairTop',12.4,6.2,-5.35,'shortcut');
add('stair1',12.4,5.55,-4.15,'shortcut');add('stair2',12.4,4.9,-2.95,'shortcut');
add('stair3',12.4,4.25,-1.75,'shortcut');add('stairFoot',12.4,3.6,-.55,'shortcut');
add('stairJoin',10.5,3.6,-.55,'shortcut');
add('courtFront',8,3.6,1.8);add('west0',11,3.6,1.8,'dock','gallery');
add('west1',11,3.6,3.8,'dock','gallery');add('west2',11,3.6,5.8,'dock','gallery');
add('westControl',10.2,3.6,3.8,'control','gallery');
for(const [i,x]of [[0,12.4],[1,13.6],[2,14.8]])add(`slide1_${i}`,x,3.6,1.8,'slide1','gallery');
add('island',16.5,3.6,5.8,'island','gallery');
add('island1',16.5,3.6,7.8,'dock','gallery');add('island2',16.5,3.6,9.8,'dock','gallery');
add('islandControl',15.7,3.6,7.8,'control','gallery');
for(const [i,x]of [[0,18.2],[1,19.4],[2,20.6]])add(`slide2_${i}`,x,3.6,5.8,'slide2','gallery');
add('moon',22.5,3.6,9.8,'rune','gallery');add('gate',24,3.6,9.8,'gate','gallery');
add('goal',25.2,3.6,9.8,'goal','gallery');

const fixedEdges=[
  ...ENTRY.edges.filter(([a,b])=>!(a==='seam'&&b==='landing')).map(e=>e.map(id=>id==='goal'?'court':id)),
  ['court','court1'],['court1','plaza'],['court1','statueControl'],['plaza','liftDock'],
  ['upperDock','sun'],['plaza','courtFront'],['courtFront','west0'],
  ['west0','west1'],['west1','west2'],['west1','westControl'],
  ['island','island1'],['island1','island2'],['island1','islandControl'],
  ['moon','gate'],
];
const shortcutEdges=[['sun','stairTop'],['stairTop','stair1'],['stair1','stair2'],['stair2','stair3'],['stair3','stairFoot'],['stairFoot','stairJoin'],['stairJoin','plaza']];
export const LAYOUT=Object.freeze({
  nodes:Object.freeze(Object.fromEntries(Object.entries(nodes).map(([id,n])=>[id,Object.freeze(n)]))),
  fixedEdges:Object.freeze(fixedEdges.map(Object.freeze)),shortcutEdges:Object.freeze(shortcutEdges.map(Object.freeze)),
  slide1Lanes:Object.freeze([1.8,3.8,5.8]),slide2Lanes:Object.freeze([5.8,7.8,9.8]),
  stoneSlots:Object.freeze([{x:6.6,y:3.6,z:-4.1},{x:7.25,y:3.6,z:-4.1},{x:9,y:3.6,z:-4.1}].map(Object.freeze)),
  regions:Object.freeze({
    entry:{label:'云桥',target:{x:-.4,y:1.9,z:.1},height:10.6},
    garden:{label:'升降庭院',target:{x:8.8,y:4.8,z:-3.2},height:11.8},
    gallery:{label:'双段回廊',target:{x:17.5,y:3.8,z:6.6},height:14.4},
    overview:{label:'全景',target:{x:9.5,y:3.7,z:2.4},height:26},
  }),
  controlNodes:Object.freeze({statue:'statueControl',slide1:'westControl',slide2:'islandControl'}),
});
