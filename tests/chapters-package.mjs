import { chromium } from 'playwright-core';
import { createServer } from 'node:http';
import { readFileSync, writeFileSync, mkdirSync, readdirSync, statSync } from 'node:fs';
import { resolve, sep, extname } from 'node:path';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';

const manifest=JSON.parse(readFileSync('qa/cloudflare-chapters-manifest.json','utf8'));
const root=resolve('qa/cloudflare-chapters-check-'+Date.now());
const quote=value=>"'"+value.replaceAll("'","''")+"'";
execFileSync('powershell.exe',['-NoProfile','-NonInteractive','-Command','Add-Type -AssemblyName System.IO.Compression.FileSystem; [System.IO.Compression.ZipFile]::ExtractToDirectory('+quote(manifest.archive)+', '+quote(root)+')'],{windowsHide:true});
const report={checks:[],errors:[],externalRequests:[],requestedAssets:[],archive:manifest.archive,commit:manifest.commit,zipBytes:statSync(manifest.archive).size};
function check(name,condition){assert.ok(condition,name);report.checks.push(name);console.log('PASS '+name);}
const list=directory=>readdirSync(directory,{withFileTypes:true}).flatMap(d=>d.isDirectory()?list(resolve(directory,d.name)):[resolve(directory,d.name)]);
const files=list(root);report.fileCount=files.length;
check('三关页面都位于ZIP根目录',['index.html','second.html','third.html'].every(name=>files.includes(resolve(root,name))));
check('仅运行资源与部署说明，没有工程依赖或托管元数据',files.length===manifest.files.length+1&&!files.some(f=>/[\\/](?:\.git|\.openai|node_modules)[\\/]/.test(f)));
check('文件数量和单文件大小符合Pages拖放要求',files.length<=1000&&files.every(f=>statSync(f).size<25*1024*1024));
for(const item of manifest.files){const bytes=readFileSync(resolve(root,item.name));check('ZIP内容一致 '+item.name,createHash('sha256').update(bytes).digest('hex')===item.sha256);}
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.txt':'text/plain; charset=utf-8'};
const server=createServer((req,res)=>{
 let pathname;try{pathname=decodeURIComponent(new URL(req.url,'http://localhost').pathname);}catch{res.writeHead(400).end();return;}
 const file=resolve(root,'.'+(pathname==='/'?'/index.html':pathname));
 if(!file.startsWith(root+sep)||!files.includes(file)){res.writeHead(404).end('Not found');return;}
 report.requestedAssets.push(pathname);
 res.writeHead(200,{'Content-Type':mime[extname(file)]||'application/octet-stream','X-Content-Type-Options':'nosniff','Cache-Control':'no-cache'});res.end(readFileSync(file));
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const origin='http://127.0.0.1:'+server.address().port;
let browser,page;
try{
 browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',headless:true,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-background-networking']});
 const context=await browser.newContext({viewport:{width:1280,height:800},deviceScaleFactor:1,reducedMotion:'reduce'});
 page=await context.newPage();
 page.on('pageerror',e=>report.errors.push(e.message));page.on('console',m=>{if(m.type()==='error')report.errors.push(m.text());});
 await page.route('**/*',route=>{const url=route.request().url();if(url.startsWith(origin+'/')||url.startsWith('data:')||url.startsWith('blob:'))route.continue();else{report.externalRequests.push(url);route.abort();}});
 const wait=(fn,arg)=>page.waitForFunction(fn,arg,{timeout:45000});
 const ready=()=>wait(()=>window.cloudSteps?.ready);
 const settle=()=>wait(()=>{const a=window.cloudSteps,s=a.snapshot();return a.cameraInfo.settled&&!s.moving&&!s.mechanism;});
 await page.goto(origin+'/',{waitUntil:'networkidle'});await ready();
 check('独立包实际启动第一关WebGL',await page.title()==='云阶 · 折影之塔'&&await page.evaluate(()=>window.cloudSteps.renderInfo.webgl));
 await page.locator('#chapter-menu-button').click();await page.locator('[data-chapter-link="2"]').click();await page.waitForURL('**/second.html');await ready();
 check('独立包真实导航到第二关WebGL',await page.title()==='云阶 · 潮汐回廊'&&await page.evaluate(()=>window.cloudSteps.chapter===2&&window.cloudSteps.renderInfo.webgl));
 await page.locator('#start-button').click();await settle();
 await page.locator('[data-kind="prism"]').click();await page.locator('#mechanism-panel').waitFor({state:'visible'});
 await page.locator('[data-mechanism="prism"][data-value="carried"]').click();
 await wait(()=>window.cloudSteps.snapshot().prism==='carried'&&!window.cloudSteps.snapshot().mechanism&&window.cloudSteps.actorPose.prism.visible);await settle();
 check('解压资源可实际拾取唯一棱镜',await page.evaluate(()=>window.cloudSteps.actorPose.prism.visible&&!window.cloudSteps.mechanisms.prismVisible));
 await page.locator('#mechanism-close').click();await page.locator('#undo-button').click();await settle();
 check('解压资源可实际撤销棱镜拾取',await page.evaluate(()=>window.cloudSteps.snapshot().prism==='source'&&!window.cloudSteps.actorPose.prism.visible&&window.cloudSteps.mechanisms.prismVisible));
 for(const view of[1,2,0]){
  await page.locator('[data-view="'+view+'"]').click();await settle();
  check('独立包真实观察方向 '+view,await page.evaluate(v=>window.cloudSteps.snapshot().view===v&&window.cloudSteps.cameraInfo.view===v,view));
 }
 await page.locator('#help-button').click();check('独立包帮助可打开',await page.locator('#help-dialog').isVisible());await page.locator('#help-dialog .primary-button').click();
 await page.locator('#audio-button').click();check('独立包声音设置可打开',await page.locator('#audio-panel').isVisible());await page.locator('#audio-close').click();
 await page.locator('#overview-button').click();await settle();await page.mouse.move(3,3);await page.screenshot({path:'qa/cloudflare-chapters-preview.png',fullPage:true});
 await page.locator('#chapter-menu-button').click();await page.locator('[data-chapter-link="3"]').click();await page.waitForURL('**/third.html');await ready();
 check('独立包真实导航到第三关WebGL',await page.title()==='云阶 · 倒悬星庭'&&await page.evaluate(()=>window.cloudSteps.chapter===3&&window.cloudSteps.renderInfo.webgl));
 check('独立包第三关含星轨滑舱和中站短桥',await page.evaluate(()=>window.cloudSteps.snapshot().rail===0&&window.cloudSteps.snapshot().clutch===0&&document.querySelector('#rail-status')?.textContent==='西站'&&document.querySelector('#clutch-status')?.textContent==='已收回'));
 await page.locator('#start-button').click();await settle();
 await page.locator('[data-kind="tower"]').click();await page.locator('[data-mechanism="tower"][data-value="1"]').click();await settle();
 await page.locator('#mechanism-close').click();
 await page.locator('[data-kind="cabLow"]').click();await page.locator('[data-mechanism="cabLow"][data-value="1"]').click();await settle();
 check('解压包可真实进入转角舱并贴墙',await page.evaluate(()=>window.cloudSteps.snapshot().cabLow===1&&window.cloudSteps.actorPose.actualUp.x>.999));
 await page.locator('#chapter-menu-button').click();await page.locator('[data-chapter-link="1"]').click();await page.waitForURL('**/index.html');await ready();
 check('独立包可以返回第一关',await page.title()==='云阶 · 折影之塔');
 check('运行未请求原Sites或其他外部域名',report.externalRequests.length===0);
 check('压缩包无脚本、模块或资源加载错误',report.errors.length===0);report.passed=true;
}catch(error){report.passed=false;report.failure=error.stack;process.exitCode=1;console.error(error.stack);if(page&&!page.isClosed())await page.screenshot({path:'qa/cloudflare-chapters-failure.png',fullPage:true}).catch(()=>{});}
finally{if(browser)await browser.close();await new Promise(r=>server.close(r));mkdirSync('qa',{recursive:true});writeFileSync('qa/cloudflare-chapters-report.json',JSON.stringify(report,null,2));console.log(JSON.stringify({passed:report.passed,checks:report.checks.length,fileCount:report.fileCount,zipBytes:report.zipBytes,errors:report.errors,externalRequests:report.externalRequests},null,2));}
