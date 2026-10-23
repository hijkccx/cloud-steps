import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
import { writeFileSync,mkdirSync } from 'node:fs';
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',headless:true,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const report={network:[],errors:[],passed:false};
try{
  const page=await browser.newPage({viewport:{width:1440,height:960}});
  page.on('pageerror',e=>report.errors.push(e.message));
  await page.route(/^https?:/,route=>{report.network.push(route.request().url());return route.abort();});
  await page.goto(new URL('../云阶.html',import.meta.url).href,{waitUntil:'load'});
  await page.waitForFunction(()=>window.cloudSteps?.ready,null,{timeout:20000});
  await page.click('#start-button');await page.waitForTimeout(1400);
  await page.click('#rotate-button');await page.waitForFunction(()=>window.cloudSteps.snapshot().orientation===1);
  const p=await page.evaluate(()=>window.cloudSteps.projectNode('goal'));await page.mouse.click(p.x,p.y);
  await page.waitForFunction(()=>window.cloudSteps.snapshot().won,null,{timeout:30000});
  await page.locator('#win-dialog').waitFor({state:'visible'});
  report.state=await page.evaluate(()=>window.cloudSteps.snapshot());
  assert.equal(report.state.position,'goal');assert.equal(report.state.steps,13);assert.equal(report.state.rotations,1);
  assert.equal(report.network.length,0);assert.equal(report.errors.length,0);report.passed=true;
  mkdirSync(new URL('../qa/',import.meta.url),{recursive:true});
  await page.screenshot({path:'qa/standalone-win.png',fullPage:true});
  console.log('PASS 双击单文件版在完全禁止网络时实际通关，13步、1次旋转、0外部请求。');
}catch(error){report.failure=error.stack;console.error(error.stack);process.exitCode=1;}
finally{writeFileSync(new URL('../qa/standalone-report.json',import.meta.url),JSON.stringify(report,null,2));await browser.close();}
