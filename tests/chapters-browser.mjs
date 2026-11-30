import { chromium } from 'playwright-core';
import { mkdirSync,writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { TIDE } from '../dist/tide-layout.js';
const qa=new URL('../qa/',import.meta.url);mkdirSync(qa,{recursive:true});
const report={checks:[],errors:[],sizes:[],screenshots:[]};
const check=(name,ok)=>{assert.ok(ok,name);report.checks.push(name);console.log('PASS '+name);};
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',headless:true,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const origin=(process.env.GAME_URL||'http://127.0.0.1:4173/').replace(/\/?$/,'/');
const fits=element=>{const r=element.getBoundingClientRect();return r.width>0&&r.height>0&&r.left>=-.1&&r.top>=-.1&&r.right<=innerWidth+.1&&r.bottom<=innerHeight+.1;};
let page;
const ready=()=>page.waitForFunction(()=>window.cloudSteps?.ready,null,{timeout:45000});
const settle=()=>page.waitForFunction(()=>{const a=window.cloudSteps,s=a.snapshot();return a.cameraInfo.settled&&!s.moving&&!s.mechanism;},null,{timeout:90000});
async function markerLayout(){
 const ids=Object.keys(TIDE.nodes);
 return page.evaluate(ids=>{
   const host=document.getElementById('scene').getBoundingClientRect(),points=ids.map(id=>window.cloudSteps.projectNode(id)).filter(p=>p.x>=host.left&&p.x<=host.right&&p.y>=host.top&&p.y<=host.bottom);
   return [...document.querySelectorAll('.mechanism-markers button')].filter(b=>!b.hidden).map(b=>{
    const r=b.getBoundingClientRect(),e=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);
    return {kind:b.dataset.kind,fits:r.left>=host.left&&r.top>=host.top&&r.right<=host.right&&r.bottom<=host.bottom,clickable:e?.closest('button')===b,coversRoad:points.some(p=>p.x>=r.left&&p.x<=r.right&&p.y>=r.top&&p.y<=r.bottom)};
   });
 },ids);
}
try{
 for(const [width,height]of [[1440,900],[1280,800],[960,640]]){
  const context=await browser.newContext({viewport:{width,height},deviceScaleFactor:1,reducedMotion:'reduce'});page=await context.newPage();
  page.on('pageerror',e=>report.errors.push(width+'x'+height+': '+e.message));page.on('console',m=>{if(m.type()==='error')report.errors.push(width+'x'+height+': '+m.text());});
  await page.goto(origin,{waitUntil:'networkidle'});await ready();
  check(width+' 第一关保留可运行的WebGL场景',await page.evaluate(()=>window.cloudSteps.renderInfo.webgl&&document.body.dataset.chapter==='1'));
  check(width+' 第一关编号为01',(await page.locator('.chapter-number').textContent()).trim()==='01');
  check(width+' 通关页面包含第二关真实链接',await page.locator('#next-level-link').getAttribute('href')==='./second.html');
  await page.locator('#chapter-menu-button').click();check(width+' 关卡菜单完整可见',await page.locator('#chapter-menu').evaluate(fits));
  check(width+' 未有本机通关记录仍可直接进入第二关',await page.locator('[data-chapter-link="2"]').getAttribute('href')==='./second.html');
  await page.locator('[data-chapter-link="2"]').click();await page.waitForURL('**/second.html');await ready();
  check(width+' 通过真实菜单导航进入第二关',await page.evaluate(()=>window.cloudSteps.chapter===2&&document.body.dataset.chapter==='2'));
  check(width+' 第二关编号为02',(await page.locator('.chapter-number').textContent()).trim()==='02');
  check(width+' 第二关开始按钮在窗口内',await page.locator('#start-button').evaluate(fits));
  await page.locator('#start-button').click();await settle();
  const size={width,height,views:[]};
  for(const view of [1,2,0]){
    await page.locator('[data-view="'+view+'"]').click();await settle();
    const s=await page.evaluate(()=>({snapshot:window.cloudSteps.snapshot(),camera:window.cloudSteps.cameraInfo})),axis=TIDE.views[view].axis,unit=Math.sqrt(3);
    check(width+'/'+view+' 真实相机方向匹配关卡观察轴',s.snapshot.view===view&&['x','y','z'].every(k=>Math.abs(s.camera.axis[k]-axis[k]/unit)<1e-6));
    const layout=await page.evaluate(()=>{
      const root=document.documentElement,body=document.body;
      const selectors=['#scene','#controls','#chapter-panel','#chapter-menu-button','[data-view="0"]','[data-view="1"]','[data-view="2"]','#overview-button','#camera-follow','#undo-button','#reset-button','#help-button','#audio-button'];
      return {root:[root.clientWidth,root.clientHeight,root.scrollWidth,root.scrollHeight],body:[body.clientWidth,body.clientHeight,body.scrollWidth,body.scrollHeight],controls:selectors.map(selector=>{const r=document.querySelector(selector).getBoundingClientRect();return {selector,fits:r.width>0&&r.height>0&&r.left>=-.1&&r.top>=-.1&&r.right<=innerWidth+.1&&r.bottom<=innerHeight+.1};})};
    });
    check(width+'/'+view+' 页面保持窗口尺寸，无横纵溢出',[...layout.root,...layout.body].every((n,i)=>n===(i%2?height:width)));
    check(width+'/'+view+' 日志和全部主要操作完整可见',layout.controls.every(c=>c.fits));
    const markers=await markerLayout();check(width+'/'+view+' 实际机关标记完整可点击且避让道路',markers.length>0&&markers.every(m=>m.fits&&m.clickable&&!m.coversRoad));size.views.push({view,...layout,markers});
  }
  await page.locator('[data-kind="prism"]').click();await page.locator('#mechanism-panel').waitFor({state:'visible'});await settle();
  check(width+' 棱镜实际操作面板在窗口内',await page.locator('#mechanism-panel').evaluate(fits));
  check(width+' 实际棱镜拾取选项可操作',await page.locator('[data-mechanism="prism"][data-value="carried"]').isEnabled());
  await page.locator('#mechanism-close').click();
  const before=await page.evaluate(()=>window.cloudSteps.snapshot().view);await page.locator('#overview-button').click();await settle();
  check(width+' 全景保留当前真实观察方向',await page.evaluate(v=>window.cloudSteps.snapshot().view===v,before));
  await page.locator('#camera-follow').click();await settle();await page.keyboard.press('f');await settle();
  check(width+' 跟随按钮和F均正常',await page.locator('#camera-follow').getAttribute('aria-pressed')==='true');
  await page.locator('#audio-button').click();check(width+' 声音设置面板完整可见',await page.locator('#audio-panel').evaluate(fits));await page.locator('#audio-close').click();
  await page.locator('#help-button').click();check(width+' 帮助弹窗完整可见',await page.locator('#help-dialog').evaluate(fits));await page.locator('#help-dialog .primary-button').click();
  await page.locator('#hint-button').click();const first=(await page.locator('#hint-text').textContent()).trim();await page.locator('#hint-button').click();const second=(await page.locator('#hint-text').textContent()).trim();
  check(width+' 提示按主动请求逐级展开',first.length>0&&second.length>0&&first!==second);
  await page.locator('#overview-button').click();await settle();await page.mouse.move(4,4);
  const screenshot='qa/tide-desktop-'+width+'x'+height+'.png';await page.screenshot({path:screenshot,fullPage:true});report.screenshots.push(screenshot);report.sizes.push(size);
  await page.locator('#chapter-menu-button').click();await page.locator('[data-chapter-link="1"]').click();await page.waitForURL('**/index.html');await ready();
  check(width+' 实际链接可返回第一关',await page.title()==='云阶 · 折影之塔');await context.close();
 }
 // Persisted completion is a browser-storage fixture only; it does not modify
 // or bypass either game's live rule state or navigation.
 const saved=await browser.newContext({viewport:{width:1280,height:800},reducedMotion:'reduce'});
 await saved.addInitScript(()=>{if(localStorage.getItem('cloudsteps-progress-v1')===null)localStorage.setItem('cloudsteps-progress-v1',JSON.stringify({version:1,completed:[1,2]}));});
 page=await saved.newPage();await page.goto(origin+'second.html',{waitUntil:'networkidle'});await ready();await page.locator('#chapter-menu-button').click();
 check('已保存的两关完成记录能正确显示',(await page.locator('[data-chapter-link="1"] [data-chapter-status]').textContent()).includes('已完成')&&(await page.locator('[data-chapter-link="2"] [data-chapter-status]').textContent()).includes('已完成'));
 await saved.close();
 const blocked=await browser.newContext({viewport:{width:960,height:640},reducedMotion:'reduce'});
 await blocked.addInitScript(()=>Object.defineProperty(window,'localStorage',{configurable:true,get(){throw new DOMException('Test denied','SecurityError');}}));
 page=await blocked.newPage();page.on('pageerror',e=>report.errors.push('storage-denied: '+e.message));page.on('console',m=>{if(m.type()==='error')report.errors.push('storage-denied: '+m.text());});
 await page.goto(origin,{waitUntil:'networkidle'});await ready();await page.locator('#chapter-menu-button').click();await page.locator('[data-chapter-link="2"]').click();await page.waitForURL('**/second.html');await ready();
 await page.locator('#start-button').click();await settle();await page.locator('[data-view="1"]').click();await settle();
 check('浏览器拒绝储存时第二关仍能启动和换向',await page.evaluate(()=>window.cloudSteps.snapshot().started&&window.cloudSteps.snapshot().view===1));
 await page.locator('#chapter-menu-button').click();await page.locator('[data-chapter-link="1"]').click();await page.waitForURL('**/index.html');await ready();
 check('拒绝储存不阻止返回第一关',await page.title()==='云阶 · 折影之塔');await blocked.close();
 check('真实两关导航和桌面检查无脚本或资源错误',report.errors.length===0);report.passed=true;
}catch(error){report.passed=false;report.failure=error.stack;process.exitCode=1;console.error(error.stack);if(page&&!page.isClosed())await page.screenshot({path:'qa/chapters-browser-failure.png',fullPage:true}).catch(()=>{});}
finally{writeFileSync(new URL('chapters-browser-report.json',qa),JSON.stringify(report,null,2));console.log(JSON.stringify({passed:report.passed,checks:report.checks.length,errors:report.errors},null,2));await browser.close();}
