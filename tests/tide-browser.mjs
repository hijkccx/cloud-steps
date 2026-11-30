import { chromium } from 'playwright-core';
import { mkdirSync,writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const qa=new URL('../qa/',import.meta.url);mkdirSync(qa,{recursive:true});
const report={checks:[],errors:[],clicks:[],states:[],geometry:[],screenshots:[]};
const check=(name,ok)=>{assert.ok(ok,name);report.checks.push(name);console.log('PASS '+name);};
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',headless:true,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const origin=(process.env.GAME_URL||'http://127.0.0.1:4173/').replace(/\/?$/,'/');
let page;
const wait=(fn,arg)=>page.waitForFunction(fn,arg,{timeout:90000});
const snapshot=()=>page.evaluate(()=>window.cloudSteps.snapshot());
const near=(a,b,e=1e-5)=>['x','y','z'].every(k=>Math.abs(a[k]-b[k])<e);
async function settle(){await wait(()=>window.cloudSteps.cameraInfo.settled&&!window.cloudSteps.snapshot().moving&&!window.cloudSteps.snapshot().mechanism);await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));}
async function closePanel(){if(await page.locator('#mechanism-panel').isVisible())await page.locator('#mechanism-close').click();}
async function clickNode(id,{arrive=true}={}){
 await closePanel();await settle();const p=await page.evaluate(id=>window.cloudSteps.projectNode(id),id),size=page.viewportSize();
 check(id+' 目标位于实际窗口内',p&&Number.isFinite(p.x)&&p.x>0&&p.x<size.width&&p.y>0&&p.y<size.height);
 const hit=await page.evaluate(p=>{const e=document.elementFromPoint(p.x,p.y);return{scene:!!document.querySelector('#scene')?.contains(e),element:e?.outerHTML?.slice(0,300)};},p);
 report.clicks.push({id,from:(await snapshot()).position,point:p,...hit});check(id+' 道路点击未被机关或面板挡住',hit.scene);
 await page.mouse.click(p.x,p.y);
 if(arrive){await wait(id=>{const s=window.cloudSteps.snapshot();return s.position===id&&!s.moving;},id);await settle();}
}
async function openControl(kind){
 await settle();const marker=page.locator('button[data-kind="'+kind+'"]');await marker.waitFor({state:'visible'});await marker.click();
 await page.locator('#mechanism-panel').waitFor({state:'visible'});await settle();
 await page.locator('#mechanism-panel [data-mechanism="'+kind+'"]').first().waitFor({state:'visible'});
}
async function begin(kind,value){
 await openControl(kind);await page.locator('[data-mechanism="'+kind+'"][data-value="'+String(value)+'"]').click();
 await wait(kind=>window.cloudSteps.snapshot().mechanism?.kind===kind,kind);
 check(kind+' 运动保留待提交目标',(await snapshot()).mechanism.value===value);
 check(kind+' 运动期间选项锁定',await page.locator('#mechanism-panel [data-mechanism]').evaluateAll(bs=>bs.length>0&&bs.every(b=>b.disabled)));
 if(kind==='prism'){
  await wait(()=>window.cloudSteps.snapshot().mechanism?.kind==='prism'&&window.cloudSteps.mechanisms.prismVisible);
  check('棱镜转运途中只显示一枚实体',await page.evaluate(()=>window.cloudSteps.mechanisms.prismVisible&&!window.cloudSteps.actorPose.prism.visible));
 }
}
async function finish(kind,value){
 await settle();const key={bridge:'q',westLatch:'westLatched',eastLatch:'eastLatched'}[kind]||kind;
 check(kind+' 停稳后提交状态 '+String(value),(await snapshot())[key]===value);
}
async function action(kind,value){await begin(kind,value);await finish(kind,value);}
async function view(value){
 await closePanel();await settle();await page.locator('[data-view="'+value+'"]').click();await settle();
 check('真实观察方向 '+value+' 已生效',await page.evaluate(v=>window.cloudSteps.snapshot().view===v&&window.cloudSteps.cameraInfo.view===v,value));
}
async function seam(a,b){return page.evaluate(([a,b])=>{const p=window.cloudSteps.projectNode(a),q=window.cloudSteps.projectNode(b);return Math.hypot(p.x-q.x,p.y-q.y);},[a,b]);}
async function capture(name,{stable=true}={}){
 if(stable)await settle();await page.mouse.move(3,3);
 const file='qa/tide-'+name+'.png';await page.screenshot({path:file,fullPage:true});report.screenshots.push(file);
 report.states.push({name,...await page.evaluate(()=>({state:window.cloudSteps.snapshot(),pose:window.cloudSteps.actorPose,camera:window.cloudSteps.cameraInfo}))});
}
const gateOpen=(geometry,id)=>geometry.gates.find(g=>g.id===id)?.open;
try{
 const context=await browser.newContext({viewport:{width:1440,height:960},deviceScaleFactor:1});page=await context.newPage();
 page.on('pageerror',e=>report.errors.push(e.message));page.on('console',m=>{if(m.type()==='error')report.errors.push(m.text());});
 await page.goto(origin+'second.html',{waitUntil:'networkidle'});await wait(()=>window.cloudSteps?.ready);
 check('第二关实际WebGL场景已初始化',await page.evaluate(()=>window.cloudSteps.chapter===2&&window.cloudSteps.renderInfo.webgl));
 check('第二关可独立进入，无须重新通关第一关',await page.title()==='云阶 · 潮汐回廊');
 await page.locator('#start-button').click();await settle();
 check('初始棱镜与两闸状态正确',(await snapshot()).prism==='source'&&!(await snapshot()).westLatched&&!(await snapshot()).eastLatched);
 await capture('entrance');
 await openControl('tide');
 check('无棱镜供能时无法改变潮位',await page.locator('[data-mechanism="tide"][data-value="1"]').isDisabled()&&await page.locator('[data-mechanism="tide"][data-value="2"]').isDisabled());
 await page.locator('#reset-button').click();await settle();
 await begin('prism','carried');await page.locator('#reset-button').click();await settle();await page.waitForTimeout(500);
 check('动作中重置不会重新提交旧棱镜状态',(await snapshot()).prism==='source'&&(await snapshot()).actions===0&&!(await snapshot()).mechanism);
 await action('prism','carried');
 check('拿起的是唯一棱镜且场景泊位宝石隐藏',(await snapshot()).prism==='carried'&&!await page.evaluate(()=>window.cloudSteps.mechanisms.prismVisible));
 await page.keyboard.press('z');await settle();check('撤销拾取恢复入口的同一枚棱镜',(await snapshot()).prism==='source'&&await page.evaluate(()=>window.cloudSteps.mechanisms.prismVisible));
 await action('prism','carried');await clickNode('westSocket');await action('prism','west');
 check('西槽同时为潮台和摆桥供能',(await snapshot()).tidePowered&&(await snapshot()).bridgePowered);
 await clickNode('liftA');await begin('tide',1);
 await wait(()=>window.cloudSteps.snapshot().mechanism?.kind==='tide'&&window.cloudSteps.actorPose.logical.y>2.2&&window.cloudSteps.actorPose.logical.y<4.8);
 const mid=await page.evaluate(()=>({state:window.cloudSteps.snapshot(),pose:window.cloudSteps.actorPose,g:window.cloudSteps.mechanisms}));
 check('A台载人向上而B台同步向下',mid.state.position==='liftA'&&mid.state.tide===0&&mid.g.liftA.y>2&&mid.g.liftB.y<8&&Math.abs(mid.g.liftA.y+mid.g.liftB.y-10)<1e-6);
 check('人物脚底贴合A台实际顶面',Math.abs(mid.pose.logical.y-mid.g.liftA.surface.max[1])<1e-5&&near(mid.pose.logical,mid.pose.visual));
 check('双台运动期间观察方向锁定',await page.locator('[data-view="1"]').isDisabled());report.geometry.push({name:'counterweight-mid',...mid});
 await page.locator('#help-button').click();const paused=await page.evaluate(()=>window.cloudSteps.actorPose.logical);await page.waitForTimeout(500);
 check('帮助弹窗暂停实际载人升降',near(paused,await page.evaluate(()=>window.cloudSteps.actorPose.logical)));
 await capture('counterweight-help',{stable:false});await page.locator('#help-dialog .primary-button').click();await finish('tide',1);
 await clickNode('bridgeWest');await begin('bridge',1);
 await wait(()=>{const a=window.cloudSteps,g=a.mechanisms;return a.snapshot().mechanism?.kind==='bridge'&&g.rotor.angle>.08&&g.rotor.angle<Math.PI/2-.08;});
 const turn=await page.evaluate(()=>({state:window.cloudSteps.snapshot(),pose:window.cloudSteps.actorPose,g:window.cloudSteps.mechanisms}));
 const expected={x:4-2.6*Math.cos(turn.g.rotor.angle),y:5,z:-1.6+2.6*Math.sin(turn.g.rotor.angle)};
 check('人物随十字摆桥载人转位',turn.state.position==='bridgeWest'&&near(turn.pose.logical,expected));
 check('旋转中人物脚底贴合真实桥面',Math.abs(turn.pose.logical.y-turn.g.rotor.surface.max[1])<1e-5&&near(turn.pose.logical,turn.pose.visual));report.geometry.push({name:'bridge-rider',...turn});await finish('bridge',1);
 await clickNode('northDock');check('西闸接口在错误方向下保持分离',await seam('westPort','westFarPort')>15);
 await action('tide',2);check('高潮才给西闸足够水压',(await snapshot()).gates.westGate&&gateOpen(await page.evaluate(()=>window.cloudSteps.mechanisms),'westGate'));
 await view(1);check('西南方向精确接通双纹西闸',await seam('westPort','westFarPort')<.75);
 await clickNode('westGateInner');await action('westLatch',true);
 check('从西闸内扣住卡扣并打开返回斜梯',(await snapshot()).westLatched&&gateOpen(await page.evaluate(()=>window.cloudSteps.mechanisms),'westLatched'));
 await capture('west-latched');await clickNode('northDock');await action('tide',1);await clickNode('bridgeHub');await action('bridge',0);
 await clickNode('westSocket');await action('prism','carried');
 check('取走棱镜后西闸与返回斜梯仍保持',(await snapshot()).westLatched&&(await snapshot()).gates.westGate&&!(await snapshot()).tidePowered&&!(await snapshot()).bridgePowered);
 await openControl('bridge');check('取走西槽棱镜后摆桥方向保持且不能再转',(await snapshot()).q===0&&await page.locator('[data-mechanism="bridge"][data-value="1"]').isDisabled());
 await clickNode('eastSocket');await action('prism','east');
 check('同一棱镜在东槽仅给潮台供能',(await snapshot()).prism==='east'&&(await snapshot()).tidePowered&&!(await snapshot()).bridgePowered);
 check('平潮时东闸仍闭合',!(await snapshot()).gates.eastGate&&!gateOpen(await page.evaluate(()=>window.cloudSteps.mechanisms),'eastGate'));
 await clickNode('liftB');await begin('tide',0);
 await wait(()=>window.cloudSteps.snapshot().mechanism?.kind==='tide'&&window.cloudSteps.actorPose.logical.y>5.2&&window.cloudSteps.actorPose.logical.y<7.8);
 const bRide=await page.evaluate(()=>({pose:window.cloudSteps.actorPose,g:window.cloudSteps.mechanisms}));
 check('改为低潮时B台载人升高且A台下降',bRide.g.liftB.y>5&&bRide.g.liftA.y<5&&Math.abs(bRide.pose.logical.y-bRide.g.liftB.surface.max[1])<1e-5);
 report.geometry.push({name:'liftB-rider',...bRide});await finish('tide',0);
 await clickNode('eastGateInner');await action('eastLatch',true);
 check('东闸内卡扣展开回程短板',(await snapshot()).eastLatched&&await page.evaluate(()=>window.cloudSteps.mechanisms.foldVisible));
 await capture('east-latched');await clickNode('returnTopApproach');check('三纹接口在错误方向下未接通',await seam('returnMidPort','returnTopPort')>15);
 await view(2);check('东北方向精确接通高低回程',await seam('returnMidPort','returnTopPort')<.75);
 await clickNode('eastSocket');await action('prism','carried');
 check('从高处返回取回棱镜后东闸仍开启',(await snapshot()).prism==='carried'&&(await snapshot()).gates.eastGate&&(await snapshot()).eastLatched);
 await capture('prism-return');await clickNode('crownSocket');await action('prism','crown');
 check('双闸固定后冠槽点亮归门',(await snapshot()).gates.crownGate&&gateOpen(await page.evaluate(()=>window.cloudSteps.mechanisms),'crownGate'));
 check('插入冠槽不等于通关',!(await snapshot()).won);check('日纹终点在错误方向下仍分离',await seam('exitPort','crownPort')>15);
 await view(0);check('东南方向精确接通日纹归门',await seam('exitPort','crownPort')<.75);
 await clickNode('crownLanding');check('跨入最高层仍需走进实际终点',!(await snapshot()).won&&(await snapshot()).position==='crownLanding');
 await capture('crown-route');await clickNode('goal');await page.locator('#win-dialog').waitFor({state:'visible'});
 check('实际走进归门才完成第二关',(await snapshot()).won&&(await snapshot()).position==='goal');
 check('通关统计对应真实操作',Number(await page.locator('#win-steps').textContent())===(await snapshot()).steps&&Number(await page.locator('#win-actions').textContent())===(await snapshot()).actions);
 check('真实通关写入第二关完成记录',await page.evaluate(()=>JSON.parse(localStorage.getItem('cloudsteps-progress-v1')).completed.includes(2)));
 await capture('win');await page.locator('#return-first-link').click();await wait(()=>window.cloudSteps?.ready);await page.locator('#chapter-menu-button').click();
 check('返回第一关后仍显示第二关已完成',(await page.locator('[data-chapter-link="2"] [data-chapter-status]').textContent()).includes('已完成'));
 check('完整浏览器旅程没有脚本或资源错误',report.errors.length===0);report.passed=true;await context.close();
}catch(error){report.passed=false;report.failure=error.stack;process.exitCode=1;console.error(error.stack);if(page&&!page.isClosed()){await page.screenshot({path:'qa/tide-browser-failure.png',fullPage:true}).catch(()=>{});try{report.failureState=await page.evaluate(()=>({snapshot:window.cloudSteps?.snapshot(),camera:window.cloudSteps?.cameraInfo,actor:window.cloudSteps?.actorPose,mechanisms:window.cloudSteps?.mechanisms,panel:document.querySelector('#mechanism-panel')?.outerHTML,toast:document.querySelector('#toast')?.textContent}));}catch{}}}
finally{writeFileSync(new URL('tide-browser-report.json',qa),JSON.stringify(report,null,2));console.log(JSON.stringify({passed:report.passed,checks:report.checks.length,screenshots:report.screenshots.length,errors:report.errors},null,2));await browser.close();}
