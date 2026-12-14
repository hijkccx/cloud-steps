// Stable states are landings. Camera turns are free of timers, but count as operations.
export const names = {A:'晨钟庭', B:'中钟楼', C:'暮钟庭', T:'树冠水闸', N:'斜塔石像', S:'南岸水车', M:'倒悬镜室', U:'钟楼上层', G:'西侧擒纵轮', X:'终时神殿'};
export const views = ['朝霞','正午','暮色'];
export const lower = ['晨钟','石像','暮钟','水车'];
export const upper = ['北空廊','擒纵轮','南空廊','神殿'];
export const seams = {T:1,N:2,S:2,M:1,G:2,X:0};
export const initial = {at:'A', era:0, view:1, turn:0, fruit:0, tree:0, flow:0, stop:0, kid:'A', follow:0, tilt:0, block:0, back:0, east:0, water:0, gaze:0, press:0, gear:0};
export const key = s => Object.keys(initial).map(k=>s[k]).join('');
export const powered = (s,id)=>({A:s.fruit,B:s.flow,C:s.east})[id];
export function goal(s){
  return s.era && s.fruit && s.flow && s.east && s.water && s.turn===3 && s.press && s.tree===2 && s.gear && s.gaze===1;
}
export const pairs = ['AB','BN','BC','BS','AT','CM','BU','UG','UX'];
export function built(s,edge){
  switch(edge){
    case 'AB': return !s.era && s.turn===0;
    case 'BN': return !s.era && s.turn===1;
    case 'BC': return s.era ? s.back || (s.press && s.turn===2) : s.east && s.turn===2;
    case 'BS': return s.turn===3;
    case 'AT': return s.era && s.tree===1;
    case 'CM': return s.era && s.tilt;
    case 'BU': return s.era && s.water;
    case 'UG': return s.era && s.turn===1;
    case 'UX': return goal(s);
  }
}
export function moves(s){
  const result=[];
  for(const edge of pairs){
    if(!edge.includes(s.at)||!built(s,edge)) continue;
    const dest=edge.replace(s.at,'');
    if(edge[1] in seams && s.view!==seams[edge[1]]) continue;
    if(s.follow && !'ABC'.includes(dest)) continue;
    result.push(dest);
  }
  return result;
}
export function path(s,to){
  const queue=[[s.at]], seen=new Set([s.at]);
  for(const route of queue){
    const at=route.at(-1);
    if(at===to)return route.slice(1);
    for(const id of moves({...s,at}))if(!seen.has(id)){
      seen.add(id);queue.push([...route,id]);
    }
  }
  return null;
}
export const labels={
  fruit:'给小砾一颗果实',plant:'种下钟树',prune:'修剪树根',flow:'引水入城',
  brake:'刹停齿轮',restart:'松开刹车',follow:'跟我走',wait:'留在这里',tilt:'推动石像',
  hold:'请岩守挡住齿轮',push:'请岩守推开巨石',lie:'请岩守俯身搭桥',east:'转镜点亮暮钟',water:'接合水车并鸣钟',bell:'敲响南岸铜钟',
  press:'请岩守压住重闸',wind:'上紧发条',mirror:'转镜引开时瞳',turn:'转动双桥 90°',
  future:'前往未来',past:'返回过去'
};
// An item with a reason can be inspected but cannot mutate the state.
export function options(s){
  const a={}, at=s.at, past=!s.era;
  function add(id,patch,reason=''){ a[id]={patch,reason}; }
  if(at==='X')return a;
  if(past && at==='A'){
    if(!s.fruit)add('fruit',{fruit:1});
    if(!s.tree)add('plant',{tree:1});
    if(s.tree===1)add('prune',{tree:2},!s.flow?'树冠上还有一道没开的水闸。':'');
  }
  if(past && 'ABC'.includes(at)){
    if(s.stop)add('restart',{stop:0},s.follow?'小砾还在跟着你。':'');
    else add('brake',{stop:1},!s.fruit?'先让晨钟响起来。':'');
    if(at===s.kid && s.fruit){
      if(s.follow)add('wait',{follow:0});
      else add('follow',{follow:1,back:0,press:0},!s.stop?'小砾怕响，先刹停齿轮。':'');
    }
  }
  if(at==='B'||at==='U'){
    add('turn',{turn:(s.turn+1)%4},!s.flow?'树冠的水闸还没开。':'');
    if(at==='B' && !past && s.kid==='B'){
      if(!s.stop&&!s.back)add('hold',{stop:1});
      if(!s.block)add('push',{block:1});
      else if(!s.back)add('lie',{back:1},!s.tilt?'先让过去的石像把东塔扶正。':'');
    }
  }
  if(!past && at==='C' && s.kid==='C' && !s.press)add('press',{press:1});
  if(at==='T'&&!s.flow)add('flow',{flow:1});
  if(at==='N'&&!s.tilt)add('tilt',{tilt:1});
  if(at==='M'){
    if(!s.east)add('east',{east:1,gaze:1});
    else if(s.gaze===2)add('mirror',{gaze:1});
  }
  if(at==='U' && s.turn===2 && s.gear && s.gaze===2)add('mirror',{gaze:1});
  if(at==='S'){
    if(!s.water)add('water',{water:1,gaze:s.east?2:0},!s.flow?'水渠里还没有水。':'');
    if(s.water && s.gaze===1)add('bell',{gaze:2});
  }
  if(at==='G'&&!s.gear)add('wind',{gear:1},s.tree!==2?'古树根缠住了轮轴。':!s.press?'东庭的重闸没有压实。':s.gaze!==2?'时瞳盯着西轮，南岸的钟声能引开它。':'');
  if('ABC'.includes(at))add(past?'future':'past',{era:1-s.era,follow:0},!powered(s,at)?({A:'小砾藏着晨钟的齿轮。',B:'需要树冠水闸供能。',C:'需要倒悬镜室的光。'})[at]:'');
  return a;
}
export function step(s,action){
  if(s.at==='X')return null;
  if(action.startsWith('go:')){
    const at=action.slice(3);
    if(moves(s).includes(at))return {...s,at,kid:s.follow?at:s.kid,turn:s.at==='B' && at==='U' && s.turn===3 && !s.gear ? 1 : s.turn};
  }else if(/^v[012]$/.test(action)){
    if(s.view!==+action[1])return {...s,view:+action[1]};
  }else{
    const o=options(s)[action];
    if(o?.patch&&!o.reason)return {...s,...o.patch};
  }
  return null;
}
export function actions(s){
  if(s.at==='X')return [];
  const o=options(s);
  return [...moves(s).map(d=>'go:'+d),...Object.keys(o).filter(k=>!o[k].reason),...[0,1,2].filter(v=>v!==s.view).map(v=>'v'+v)];
}




