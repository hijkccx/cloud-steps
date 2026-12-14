import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
import {initial,step} from '../dist/clock-state.js';
import {solve} from '../dist/clock-solve.js';
import {mkdirSync} from 'node:fs';
mkdirSync('qa',{recursive:true});
const origin=process.env.GAME_URL||'http://127.0.0.1:4173';
const b=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe',args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const errors=[];
try{
for(const width of [960,1440]){
  const p=await b.newPage({viewport:{width,height:width===960?640:900},reducedMotion:width===960?'reduce':'no-preference'});
  p.setDefaultTimeout(20000);
  p.on('pageerror',e=>errors.push(e.message));p.on('console',e=>{if(e.type()==='error')errors.push(e.text());});
  const click=selector=>p.locator(selector).click();
  const ready=()=>p.waitForFunction(()=>window.cloudSteps?.ready&&!window.cloudSteps.snapshot().moving);
  const snap=()=>p.evaluate(()=>window.cloudSteps.snapshot());
  const shot=id=>p.screenshot({path:'qa/clock-'+width+'-'+id+'.png'});
  await p.goto(origin+'/fifth.html');
  await p.waitForFunction(()=>window.cloudSteps?.ready);
  await click('#chapter-menu-button');await click('[data-chapter-link="6"]');
  await p.waitForURL('**/sixth.html');await ready();
  await shot('start');
  await click('#preview');assert.ok((await snap()).preview);
  await click('#preview');await click('[data-node="X"]');
  assert.equal((await snap()).at,'A');
  for(let i=1;i<=3;i++){
    await click('#hint');await p.waitForFunction(i=>document.querySelector('#note').textContent.startsWith('提示 '+i),i);
  }
  await click('[data-act="plant"]');await ready();await click('#undo');
  assert.equal((await snap()).tree,0);
  let s=initial;
  for(const a of solve(s)){
    const old=s;s=step(s,a);
    if(a==='go:T'){
      const pos=await p.evaluate(()=>window.cloudSteps.projectNode('T'));
      await p.mouse.click(pos.x,pos.y);
    }else await click(a.startsWith('go:')?'[data-node="'+s.at+'"]':a.startsWith('v')?'[data-view="'+s.view+'"]':'[data-act="'+a+'"]');
    await ready();
    const state=await snap();
    for(const [k,v] of Object.entries(s))assert.equal(state[k],v,width+' '+a+' '+k+' from '+old.at);
    if(a==='lie'||a==='go:M'||a==='go:U'||a==='go:G'||a==='go:X'||a==='go:T'||a==='press'||a==='go:S'||a==='wind')await shot(s.at+'-'+a.replace('go:',''));
    if(a==='lie'){
      await p.reload();await ready();assert.equal((await snap()).back,1);
      await click('#undo');assert.equal((await snap()).back,0);
      await click('[data-act="lie"]');await ready();
    }
  }
  assert.equal((await snap()).actions,30);
  assert.ok(await p.locator('#win').isVisible());
  assert.ok(await p.evaluate(()=>JSON.parse(localStorage.getItem('cloudsteps-progress-v1')).completed.includes(6)));
  await click('#replay');assert.equal((await snap()).actions,0);
  console.log(width,'passed',errors);await p.close();
}
assert.deepEqual(errors,[]);
}finally{await b.close();}
