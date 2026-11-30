const nodes={};
const add=(id,x,y,z,kind='path',region='court',extra={})=>nodes[id]={x,y,z,kind,region,...extra};
add('start',-4,2,-1.6,'start');
add('westSocket',-2,2,-1.6,'socket');
for(const [name,x] of [['A',.2],['B',7.8]]) {
  add('lift'+name,x,name==='A'?2:8,0,'lift','court',{lift:name});
  for(const [floor,y] of [['Low',2],['Mid',5],['High',8]])add(name.toLowerCase()+floor,x,y,-1.6,'observatory',floor==='High'?'upper':'court',{lift:name,floor});
}
add('bridgeHub',4,5,-1.6,'bridge','court',{distance:0});
add('bridgeWest',1.4,5,-1.6,'bridge','court',{distance:-2.6});
add('bridgeEast',6.6,5,-1.6,'bridge','court',{distance:2.6});
add('northDock',4,5,-5.4,'observatory');
add('southDock',4,5,2.2,'observatory');
add('westPort',4,5,-6.2,'port');
add('westFarPort',1,8,-3.2,'port','west');
add('westGateOuter',1,8,-4.0,'gate','west');
add('westGateInner',1,8,-5.0,'latch','west');
add('rampLow',-2,2,-3.2,'gate');
add('rampMid',-2,3.5,-5.4,'ramp');
add('rampTop',-2,5,-7.17,'ramp');
add('rampHigh',-2,5,-7.6,'ramp');
add('rampCorner',.2,5,-7.6,'path');
add('eastSocket',10.6,5,-1.6,'socket','east');
add('returnMidCorner',11.4,5,-1.6,'path','east');
add('returnMidApproach',11.4,5,-3.6,'observatory','east');
add('returnMidPort',11.4,5,-4.4,'port','east');
add('eastGateOuter',7.8,8,-3.2,'gate','upper');
add('eastGateInner',7.8,8,-4.4,'latch','upper');
add('upperCorner',11,8,-4.4,'path','upper');
add('upperTurn',11,8,-8.2,'path','upper');
add('returnTopApproach',14.4,8,-8.2,'observatory','upper');
add('returnTopPort',14.4,8,-7.4,'port','upper');
add('crownSocket',14.4,8,-9.2,'socket','crown');
add('exitOuter',14.4,8,-10.2,'gate','crown');
add('exitPort',14.4,8,-11.2,'port','crown');
add('crownPort',17.4,11,-8.2,'port','crown');
add('crownLanding',17.4,11,-9.0,'observatory','crown');
add('goal',17.4,11,-10.2,'goal','crown');

const fixedEdges=[
 ['start','westSocket'],['westSocket','aLow'],
 ['bridgeWest','bridgeHub'],['bridgeHub','bridgeEast'],
 ['northDock','westPort'],['westFarPort','westGateOuter'],
 ['rampLow','rampMid'],['rampMid','rampTop'],['rampTop','rampHigh'],['rampHigh','rampCorner'],['rampCorner','aMid'],
 ['bMid','eastSocket'],['eastSocket','returnMidCorner'],['returnMidCorner','returnMidApproach'],['returnMidApproach','returnMidPort'],
 ['bHigh','eastGateOuter'],['eastGateInner','upperCorner'],['upperCorner','upperTurn'],['upperTurn','returnTopApproach'],
 ['returnTopApproach','crownSocket'],['crownSocket','exitOuter'],
 ['crownPort','crownLanding'],['crownLanding','goal'],
];
const illusions=[
 {id:'west',a:'westPort',b:'westFarPort',view:1,direction:{x:0,y:0,z:-1},label:'双纹西闸'},
 {id:'return',a:'returnMidPort',b:'returnTopPort',view:2,direction:{x:0,y:0,z:-1},requires:'eastLatched',label:'三纹回程'},
 {id:'crown',a:'exitPort',b:'crownPort',view:0,direction:{x:0,y:0,z:-1},label:'日纹归门'},
];
const conditionalEdges=[
 {a:'westGateOuter',b:'westGateInner',when:'westGate',kind:'gate'},
 {a:'westSocket',b:'rampLow',when:'westLatched',kind:'gate'},
 {a:'eastGateOuter',b:'eastGateInner',when:'eastGate',kind:'gate'},
 {a:'returnTopApproach',b:'returnTopPort',when:'eastLatched',kind:'fold'},
 {a:'exitOuter',b:'exitPort',when:'crownGate',kind:'gate'},
];
const controlNodes={
 prism:['start','westSocket','eastSocket','crownSocket'],
 tide:['liftA','liftB','aLow','aMid','aHigh','bLow','bMid','bHigh','northDock'],
 bridge:['aMid','bridgeWest','bridgeHub','bridgeEast','northDock','southDock','bMid'],
 westLatch:['westGateInner'],eastLatch:['eastGateInner'],
 view:['start','westSocket','aLow','aMid','aHigh','bLow','bMid','bHigh','northDock','southDock','westGateInner','eastSocket','returnMidApproach','eastGateInner','returnTopApproach','crownSocket','crownLanding'],
};
const actions={
 prism:{label:'棱镜转运',icon:'◇',description:'只有一枚棱镜。拿在手里可以搬运，插入插座后为对应机关供能。移走棱镜，已经停稳的平台仍保持原位。'},
 tide:{label:'对重潮台',icon:'↕',stateKey:'tide',interpolation:'linear',description:'两座台由同一根链条连接：A 台升高时，B 台下降。棱镜插在西槽或东槽时，潮台可以换层；西闸需要高潮水压，东闸需要 B 台处于最高位。',options:[{value:0,label:'低潮 · A下 / B上',detail:'A 台 2 · B 台 8 · 东闸高位'},{value:1,label:'平潮 · 双台居中',detail:'A 台 5 · B 台 5 · 可由东西桥换乘'},{value:2,label:'高潮 · A上 / B下',detail:'A 台 8 · B 台 2 · 西闸水压'}]},
 bridge:{label:'十字摆桥',icon:'↻',stateKey:'q',interpolation:'linear',description:'双端摆桥在东西、南北之间转动。只有西槽棱镜为摆桥供能；断能前想好把桥留在哪个方向。',options:[{value:0,label:'东西向',detail:'连接两座潮台的中层站台'},{value:1,label:'南北向',detail:'连接北侧折影桥头与南观景台'}]},
 westLatch:{label:'西闸卡扣',icon:'⊣',stateKey:'westLatched',description:'从西闸内扣住卡扣，让西闸保持开启，并打开通往入口的返回斜梯。',options:[{value:true,label:'扣住西闸卡扣',detail:'固定西闸 · 打开返回斜梯'}]},
 eastLatch:{label:'东闸卡扣',icon:'⊢',stateKey:'eastLatched',description:'从东闸内扣住卡扣，让东闸保持开启，并展开三纹回程短板。',options:[{value:true,label:'扣住东闸卡扣',detail:'固定东闸 · 展开跨层回程'}]},
 view:{label:'观景盘',icon:'◉',stateKey:'view',description:'在固定观景台切换真实观察方向。只有对应纹样的完整桥头，才会在指定视角形成跨层通路。',options:[{value:0,label:'Ⅰ · 东南',detail:'日纹归门'},{value:1,label:'Ⅱ · 西南',detail:'双纹西闸'},{value:2,label:'Ⅲ · 东北',detail:'三纹回程'}]},
};
const freezeEdges=e=>Object.freeze(e.map(x=>Object.freeze([...x])));
const dockEdges=[['bridgeWest','aMid'],['bridgeEast','bMid'],['bridgeWest','southDock'],['bridgeEast','northDock']];
const liftEdges=['aLow','aMid','aHigh'].map(n=>['liftA',n]).concat(['bLow','bMid','bHigh'].map(n=>['liftB',n]));
export const TIDE=Object.freeze({
 title:'潮汐回廊',chapter:2,start:'start',goal:'goal',
 nodes:Object.freeze(Object.fromEntries(Object.entries(nodes).map(([id,n])=>[id,Object.freeze(n)]))),
 fixedEdges:freezeEdges(fixedEdges),
 edges:freezeEdges([...fixedEdges,...dockEdges,...liftEdges,...conditionalEdges.map(e=>[e.a,e.b]),...illusions.map(e=>[e.a,e.b])]),
 illusions:Object.freeze(illusions.map(s=>Object.freeze({...s,near:s.a,far:s.b,direction:Object.freeze(s.direction)}))),
 conditionalEdges:Object.freeze(conditionalEdges.map(Object.freeze)),
 views:Object.freeze([{id:0,label:'东南',axis:Object.freeze({x:1,y:1,z:1})},{id:1,label:'西南',axis:Object.freeze({x:-1,y:1,z:1})},{id:2,label:'东北',axis:Object.freeze({x:1,y:1,z:-1})}].map(Object.freeze)),
 controlNodes:Object.freeze(Object.fromEntries(Object.entries(controlNodes).map(([k,v])=>[k,Object.freeze(v)]))),
 actions:Object.freeze(Object.fromEntries(Object.entries(actions).map(([k,v])=>[k,Object.freeze({...v,options:v.options?Object.freeze(v.options.map(Object.freeze)):undefined})]))),
 lifts:Object.freeze({A:Object.freeze({node:'liftA',x:.2,z:0}),B:Object.freeze({node:'liftB',x:7.8,z:0})}),
 rotor:Object.freeze({pivot:Object.freeze({x:4,y:5,z:-1.6}),length:3,nodes:Object.freeze(['bridgeWest','bridgeHub','bridgeEast']),dockIdsByQ:Object.freeze([Object.freeze(['aMid','bMid']),Object.freeze(['southDock','northDock'])])}),
 prismSockets:Object.freeze({source:Object.freeze({node:'start',x:-4,y:2,z:-.8}),west:Object.freeze({node:'westSocket',x:-2,y:2,z:-.8}),east:Object.freeze({node:'eastSocket',x:10.6,y:5,z:-.8}),crown:Object.freeze({node:'crownSocket',x:15.2,y:8,z:-9.2})}),
 camera:Object.freeze({target:Object.freeze({x:6,y:5.5,z:-3.4}),height:20,overviewHeight:25}),
});
export const LAYOUT=TIDE;
export function actionOptions(kind,snapshot={}) {
 if(kind!=='prism')return TIDE.actions[kind]?.options||[];
 const prism=snapshot.prism??'source',position=snapshot.position;
 if(prism!=='carried')return [{value:'carried',label:prism==='source'?'拿起棱镜':'取回棱镜',detail:'带着同一枚棱镜寻找下一处插座'}];
 const target=position==='westSocket'?'west':position==='eastSocket'?'east':position==='crownSocket'?'crown':null;
 return target?[{value:target,label:{west:'插入西槽',east:'插入东槽',crown:'插入冠槽'}[target],detail:{west:'供能十字摆桥与对重潮台',east:'供能东闸与对重潮台',crown:'点亮日纹归门'}[target]}]:[{value:'west',label:'前往西槽',detail:'需要先走到西槽旁，再插入棱镜'},{value:'east',label:'前往东槽',detail:'需要先走到东槽旁，再插入棱镜'},{value:'crown',label:'前往冠槽',detail:'需要先走到冠槽旁，再插入棱镜'}];
}
