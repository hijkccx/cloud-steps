import { chromium } from 'playwright-core';
import { mkdirSync, writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { TOWER } from '../dist/tower-layout.js';

const qa = new URL('../qa/', import.meta.url); mkdirSync(qa, { recursive: true });
const report = { checks: [], errors: [], sizes: [], screenshots: [] };
const check = (name, condition) => { assert.ok(condition, name); report.checks.push(name); console.log(`PASS ${name}`); };
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const fits = element => { const r = element.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.left >= -.1 && r.top >= -.1 && r.right <= innerWidth + .1 && r.bottom <= innerHeight + .1; };
const settle = page => page.waitForFunction(() => { const a = window.cloudSteps, s = a.snapshot(); return a.cameraInfo.settled && !s.moving && !s.mechanism; }, null, { timeout: 90000 });
let page;
try {
  for (const [width, height] of [[1440, 900], [1280, 800], [960, 640]]) {
    const label = `${width}×${height}`;
    const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1 }); page = await context.newPage();
    page.on('pageerror', error => report.errors.push(`${label}: ${error.message}`));
    page.on('console', message => { if (message.type() === 'error') report.errors.push(`${label}: ${message.text()}`); });
    await page.goto(process.env.GAME_URL || 'http://127.0.0.1:4173/', { waitUntil: 'networkidle' });
    await page.waitForFunction(() => window.cloudSteps?.ready, null, { timeout: 45000 });
    check(`${label}: 真实 WebGL 场景就绪`, await page.evaluate(() => window.cloudSteps.renderInfo.webgl));
    check(`${label}: 封面开始按钮完整可见`, await page.locator('#start-button').evaluate(fits));
    await page.locator('#start-button').click(); await settle(page);
    await page.locator('#rotate-button').click(); await settle(page);
    for (const id of ['court', 'lowerW']) {
      const point = await page.evaluate(id => window.cloudSteps.projectNode(id), id);
      check(`${label}: ${id}道路点击未被界面挡住`, await page.evaluate(point => document.querySelector('#scene').contains(document.elementFromPoint(point.x, point.y)), point));
      await page.mouse.click(point.x, point.y);
      await page.waitForFunction(id => { const s = window.cloudSteps.snapshot(); return s.position === id && !s.moving; }, id, { timeout: 90000 }); await settle(page);
    }
    const sizeReport = { width, height, views: [] };
    // This fixed landing legitimately supports all three views and also shows
    // real world markers, unlike the entry's intentionally hidden markers.
    for (const view of [1, 2, 0]) {
      await page.locator(`[data-view="${view}"]`).click(); await settle(page);
      check(`${label}: 第${view + 1}观察方向由真实相机实现`, await page.evaluate(view => window.cloudSteps.snapshot().view === view && window.cloudSteps.cameraInfo.view === view, view));
      const layout = await page.evaluate(() => {
        const root = document.documentElement, body = document.body;
        const selectors = ['[data-view="0"]', '[data-view="1"]', '[data-view="2"]', '#overview-button', '#camera-follow', '#undo-button', '#reset-button', '#help-button', '#audio-button', '#scene', '#chapter-panel', '#controls'];
        return { viewport: [innerWidth, innerHeight], html: [root.clientWidth, root.clientHeight, root.scrollWidth, root.scrollHeight], body: [body.clientWidth, body.clientHeight, body.scrollWidth, body.scrollHeight], controls: selectors.map(selector => { const r = document.querySelector(selector).getBoundingClientRect(); return { selector, fits: r.width > 0 && r.height > 0 && r.left >= -.1 && r.top >= -.1 && r.right <= innerWidth + .1 && r.bottom <= innerHeight + .1 }; }) };
      });
      sizeReport.views.push({ view, ...layout });
      check(`${label}/${view}: 页面严格保持视口尺寸`, [...layout.html, ...layout.body].every((value, index) => Math.abs(value - (index % 2 ? height : width)) < 1));
      check(`${label}/${view}: 主要控件、日志与场景完整可见`, layout.controls.every(control => control.fits));
      const markers = await page.evaluate(ids => {
        const host = document.querySelector('#scene').getBoundingClientRect();
        const points = ids.map(id => ({ id, ...window.cloudSteps.projectNode(id) })).filter(p => p.x >= host.left && p.x <= host.right && p.y >= host.top && p.y <= host.bottom);
        return [...document.querySelectorAll('button[data-kind]')].filter(button => !button.hidden && getComputedStyle(button).visibility !== 'hidden').map(button => {
          const r = button.getBoundingClientRect(), center = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
          return { kind: button.dataset.kind, reachableByPointer: button.contains(center), insideScene: r.left >= host.left && r.right <= host.right && r.top >= host.top && r.bottom <= host.bottom, blockedNodes: points.filter(p => p.x >= r.left && p.x <= r.right && p.y >= r.top && p.y <= r.bottom).map(p => p.id) };
        });
      }, Object.keys(TOWER.nodes));
      sizeReport.views.at(-1).markers = markers;
      check(`${label}/${view}: 实际机关标记可点击且完整位于场景内`, markers.length > 0 && markers.every(marker => marker.reachableByPointer && marker.insideScene));
      check(`${label}/${view}: 机关标记避让全部可见道路节点`, markers.every(marker => marker.blockedNodes.length === 0));
    }
    const directionBeforeOverview = await page.evaluate(() => window.cloudSteps.snapshot().view);
    await page.locator('#overview-button').click(); await settle(page);
    check(`${label}: 全景只改变取景而不改变道路观察方向`, await page.evaluate(view => window.cloudSteps.snapshot().view === view && window.cloudSteps.cameraInfo.view === view, directionBeforeOverview));
    await page.locator('#camera-follow').click(); await settle(page);
    await page.keyboard.press('f'); await settle(page);
    check(`${label}: 跟随按钮与 F 快捷键均可操作`, await page.locator('#camera-follow').getAttribute('aria-pressed') === 'true');
    await page.locator('button[data-kind="rings"]').click(); await settle(page);
    check(`${label}: 实际机关面板完整可见`, await page.locator('#mechanism-panel').evaluate(fits));
    check(`${label}: 实际旋桥操作选项完整可见`, await page.locator('#mechanism-options button').evaluateAll(buttons => buttons.length === 2 && buttons.every(button => { const r = button.getBoundingClientRect(); return r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight; })));
    await page.locator('#mechanism-close').click();
    await page.locator('#audio-button').click(); check(`${label}: 声音面板完整可见`, await page.locator('#audio-panel').evaluate(fits));
    await page.locator('#audio-close').click();
    await page.locator('#help-button').click(); check(`${label}: 玩法弹窗完整可见`, await page.locator('#help-dialog').evaluate(fits));
    await page.locator('#help-dialog .primary-button').click();
    await page.locator('#hint-button').click();
    const hint1 = (await page.locator('#hint-text').textContent()).trim();
    await page.locator('#hint-button').click(); const hint2 = (await page.locator('#hint-text').textContent()).trim();
    check(`${label}: 主动提示逐层展开`, hint1.length > 0 && hint2.length > 0 && hint1 !== hint2);
    check(`${label}: 提示出现后日志仍在视口内`, await page.locator('#chapter-panel').evaluate(fits));
    await page.locator('#overview-button').click(); await settle(page);
    await page.mouse.move(8, 8);
    const path = `qa/tower-desktop-${width}x${height}.png`; await page.screenshot({ path, fullPage: true }); report.screenshots.push(path);
    report.sizes.push(sizeReport); await context.close();
  }
  check('桌面布局测试没有脚本或资源错误', report.errors.length === 0);
  report.passed = true;
} catch (error) {
  report.passed = false; report.failure = error.stack; process.exitCode = 1; console.error(error.stack);
  if (page && !page.isClosed()) await page.screenshot({ path: 'qa/tower-desktop-failure.png', fullPage: true }).catch(() => {});
} finally {
  writeFileSync(new URL('tower-desktop-report.json', qa), JSON.stringify(report, null, 2));
  console.log(JSON.stringify({ passed: report.passed, checks: report.checks.length, errors: report.errors }, null, 2)); await browser.close();
}
