import { chromium } from 'playwright-core';
import { mkdirSync, writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const qa=new URL('../qa/',import.meta.url);mkdirSync(qa,{recursive:true});
const result={checks:[],errors:[],screenshots:[]};
const check=(name,condition)=>{assert.ok(condition,name);result.checks.push(name);console.log('PASS '+name);};
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',headless:true,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const url='http://127.0.0.1:4173/';
function observe(page){page.on('pageerror',e=>result.errors.push(e.message));page.on('console',msg=>{if(msg.type()==='error')result.errors.push(msg.text());});}
const snapshot=page=>page.evaluate(()=>window.cloudSteps.snapshot());
async function waitState(page,func){await page.waitForFunction(func,null,{timeout:30000});}
async function nodePoint(page,id){return page.evaluate(id=>window.cloudSteps.projectNode(id),id);}
async function clickNode(page,id,touch=false){const p=await nodePoint(page,id);if(touch)await page.touchscreen.tap(p.x,p.y);else await page.mouse.click(p.x,p.y);}
async function screenshot(page,name){const path='qa/'+name+'.png';await page.screenshot({path,fullPage:true});result.screenshots.push(path);}
try{
  const desktop=await browser.newContext({viewport:{width:1440,height:960},deviceScaleFactor:1});
  await desktop.addInitScript(()=>{
    const Native=window.AudioContext||window.webkitAudioContext;window.__qaAudio=[];
    if(!Native)return;
    class MeasuredAudioContext extends Native{
      constructor(...args){
        super(...args);window.__qaAudio.push(this);
        const analyser=this.createAnalyser();analyser.fftSize=512;window.__qaAnalyser=analyser;
        const silent=this.createGain();silent.gain.value=0;analyser.connect(silent);silent.connect(this.destination);
        const create=this.createDynamicsCompressor.bind(this),destination=this.destination;
        this.createDynamicsCompressor=()=>{const node=create(),connect=node.connect.bind(node);node.connect=(target,...rest)=>{const value=connect(target,...rest);if(target===destination)connect(analyser);return value;};return node;};
      }
    }
    window.AudioContext=MeasuredAudioContext;
  });
  const page=await desktop.newPage();observe(page);
  await page.goto(url,{waitUntil:'networkidle'});await waitState(page,()=>window.cloudSteps?.ready);
  check('真实WebGL场景与正交相机',await page.evaluate(()=>window.cloudSteps.renderInfo.webgl&&window.cloudSteps.renderInfo.camera==='OrthographicCamera'));
  check('初始桥头与对岸确实分离',await page.evaluate(()=>window.cloudSteps.renderInfo.projectionSeamPixels>1));
  await screenshot(page,'desktop-intro');
  await page.click('#start-button');await page.waitForTimeout(1400);
  check('开始按钮进入可玩状态',(await snapshot(page)).started);
  await screenshot(page,'desktop-playing');
  await clickNode(page,'goal');await page.waitForTimeout(150);
  check('初始点击终点无法移动或通关',(await snapshot(page)).position==='start'&&!(await snapshot(page)).won);
  check('不可达道路提供提示',(await page.locator('#toast').innerText()).includes('无法到达'));
  await page.keyboard.press('r');await waitState(page,()=>window.cloudSteps.snapshot().rotating);
  await clickNode(page,'goal');
  check('旋转期间禁止移动',!(await snapshot(page)).moving);
  await waitState(page,()=>window.cloudSteps.snapshot().orientation===1&&!window.cloudSteps.snapshot().rotating);
  check('键盘R完成90度旋转',(await snapshot(page)).rotations===1);
  check('接通后错觉端面误差小于0.001像素',await page.evaluate(()=>window.cloudSteps.renderInfo.seamBoundaryPixels<.001));
  await screenshot(page,'desktop-connected');
  const sound=await page.evaluate(async()=>{
    const data=new Float32Array(window.__qaAnalyser.fftSize);let peak=0;
    for(let i=0;i<6;i++){window.__qaAnalyser.getFloatTimeDomainData(data);peak=Math.max(peak,...data.map(Math.abs));await new Promise(resolve=>setTimeout(resolve,80));}
    return{contexts:window.__qaAudio.length,state:window.__qaAudio[0]?.state,peak};
  });result.audio=sound;
  check('用户点击后音频上下文运行且生成非零波形',sound.contexts===1&&sound.state==='running'&&sound.peak>.000001);
  await clickNode(page,'b1');await waitState(page,()=>!window.cloudSteps.snapshot().moving);
  check('点击道路能实际走到桥上',(await snapshot(page)).position==='b1');
  check('桥上旋转按钮锁定',await page.locator('#rotate-button').isDisabled());
  await page.keyboard.press('r');await page.waitForTimeout(120);
  check('桥上键盘也不能旋转',(await snapshot(page)).orientation===1&&!(await snapshot(page)).rotating);
  await clickNode(page,'hub');await waitState(page,()=>!window.cloudSteps.snapshot().moving);
  check('可以从桥上退回平台',(await snapshot(page)).position==='hub');
  await clickNode(page,'goal');await waitState(page,()=>window.cloudSteps.snapshot().moving);
  check('行走期间旋转按钮锁定',await page.locator('#rotate-button').isDisabled());
  await page.click('#help-button');
  const paused=await snapshot(page);await page.waitForTimeout(700);
  check('阅读帮助时暂停角色移动',(await snapshot(page)).position===paused.position);
  await page.locator('#help-dialog .primary-button').click();
  await waitState(page,()=>window.cloudSteps.snapshot().won);
  await page.locator('#win-dialog').waitFor({state:'visible'});
  check('真实点击行走触发通关与统计',(await snapshot(page)).position==='goal'&&Number(await page.locator('#win-steps').innerText())>0);
  check('没有叠加帮助弹窗',!(await page.locator('#help-dialog').evaluate(e=>e.open)));
  await screenshot(page,'desktop-win');
  await page.click('#replay-button');
  const reset=await snapshot(page);
  check('重玩恢复起点机关与统计',reset.position==='start'&&reset.orientation===0&&reset.steps===0&&reset.rotations===0&&!reset.won&&reset.started);
  await page.click('#rotate-button');await waitState(page,()=>window.cloudSteps.snapshot().rotating);
  await page.click('#reset-button');await page.waitForTimeout(1100);
  check('旋转途中重置没有残留动画',(await snapshot(page)).orientation===0&&!(await snapshot(page)).rotating);
  await page.click('#audio-button');await page.locator('#music-toggle').uncheck();await page.locator('#sfx-toggle').uncheck();
  await page.locator('#volume').fill('35');await page.locator('#volume').dispatchEvent('input');
  check('音乐音效与音量控件实际生效',await page.evaluate(()=>!window.cloudSteps.sound.musicEnabled&&!window.cloudSteps.sound.sfxEnabled&&window.cloudSteps.sound.volume===.35));
  await page.reload({waitUntil:'networkidle'});await waitState(page,()=>window.cloudSteps?.ready);
  check('声音设置刷新后保留',await page.evaluate(()=>!window.cloudSteps.sound.musicEnabled&&!window.cloudSteps.sound.sfxEnabled&&window.cloudSteps.sound.volume===.35));
  await desktop.close();

  const mobile=await browser.newContext({viewport:{width:390,height:844},deviceScaleFactor:1,isMobile:true,hasTouch:true});
  const phone=await mobile.newPage();observe(phone);await phone.goto(url,{waitUntil:'networkidle'});await waitState(phone,()=>window.cloudSteps?.ready);
  await screenshot(phone,'mobile-intro');
  await phone.tap('#start-button');await phone.waitForTimeout(1400);await phone.tap('#rotate-button');
  await waitState(phone,()=>window.cloudSteps.snapshot().orientation===1&&!window.cloudSteps.snapshot().rotating);
  check('手机触摸可旋转机关',(await snapshot(phone)).rotations===1);
  await screenshot(phone,'mobile-playing');
  await clickNode(phone,'goal',true);await waitState(phone,()=>window.cloudSteps.snapshot().won);await phone.locator('#win-dialog').waitFor({state:'visible'});
  check('手机触摸完整通关',(await snapshot(phone)).position==='goal');await screenshot(phone,'mobile-win');
  check('手机通关弹窗在视口内',await phone.locator('#win-dialog').evaluate(e=>{const r=e.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth&&r.top>=0&&r.bottom<=innerHeight;}));
  await mobile.close();
  check('浏览器没有脚本或资源错误',result.errors.length===0);
  result.passed=true;console.log(JSON.stringify(result,null,2));
}catch(error){result.passed=false;result.failure=error.stack;console.error(error.stack);process.exitCode=1;}
finally{writeFileSync(new URL('./browser-report.json',qa),JSON.stringify(result,null,2));await browser.close();}
