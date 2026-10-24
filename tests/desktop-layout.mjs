import { chromium } from 'playwright-core';
import { mkdirSync, writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';

// A targeted desktop regression for the decorative overflow found after the
// successful full puzzle playthrough. It does not alter or simulate game state.
const qa = new URL('../qa/', import.meta.url); mkdirSync(qa, { recursive: true });
const report = { checks: [], errors: [], sizes: [], screenshots: [] };
const check = (name, condition) => { assert.ok(condition, name); report.checks.push(name); console.log(`PASS ${name}`); };
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const fits = element => { const r = element.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.left >= -.1 && r.top >= -.1 && r.right <= innerWidth + .1 && r.bottom <= innerHeight + .1; };
const settle = page => page.waitForFunction(() => window.cloudSteps.cameraInfo.settled, null, { timeout: 30000 });
let page;
try {
  for (const [width, height] of [[1280, 800], [960, 640]]) {
    const label = `${width}×${height}`;
    const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1 });
    page = await context.newPage();
    page.on('pageerror', error => report.errors.push(`${label}: ${error.message}`));
    page.on('console', message => { if (message.type() === 'error') report.errors.push(`${label}: ${message.text()}`); });
    await page.goto(process.env.GAME_URL || 'http://127.0.0.1:4173/', { waitUntil: 'networkidle' });
    await page.waitForFunction(() => window.cloudSteps?.ready, null, { timeout: 30000 });
    check(`${label}: 真实 WebGL 场景就绪`, await page.evaluate(() => window.cloudSteps.renderInfo.webgl));
    check(`${label}: 开始按钮完整可见`, await page.locator('#start-button').evaluate(fits));
    await page.locator('#start-button').click(); await settle(page);
    const sizeReport = { width, height, views: [] };
    for (const name of ['entry', 'garden', 'gallery', 'overview']) {
      await page.locator(`[data-view="${name}"]`).click(); await settle(page);
      const layout = await page.evaluate(() => {
        const root = document.documentElement, body = document.body;
        const selectors = ['[data-view="entry"]', '[data-view="garden"]', '[data-view="gallery"]', '[data-view="overview"]', '#camera-follow', '#reset-button', '#help-button', '#audio-button'];
        return { viewport: [innerWidth, innerHeight], html: [root.clientWidth, root.clientHeight, root.scrollWidth, root.scrollHeight], body: [body.clientWidth, body.clientHeight, body.scrollWidth, body.scrollHeight], controls: selectors.map(selector => { const r = document.querySelector(selector).getBoundingClientRect(); return { selector, fits: r.width > 0 && r.height > 0 && r.left >= -.1 && r.top >= -.1 && r.right <= innerWidth + .1 && r.bottom <= innerHeight + .1 }; }) };
      });
      sizeReport.views.push({ name, ...layout });
      check(`${label}/${name}: 文档与页面精确保持视口尺寸`, [...layout.html, ...layout.body].every((value, index) => Math.abs(value - (index % 2 ? height : width)) < 1));
      check(`${label}/${name}: 视角与系统控件完整可见`, layout.controls.every(control => control.fits));
    }
    await page.locator('#audio-button').click();
    check(`${label}: 声音面板完整可见`, await page.locator('#audio-panel').evaluate(fits));
    await page.locator('#audio-close').click();
    await page.locator('#help-button').click();
    check(`${label}: 帮助弹窗完整可见`, await page.locator('#help-dialog').evaluate(fits));
    await page.locator('#help-dialog .primary-button').click();
    await page.keyboard.press('f'); await settle(page);
    check(`${label}: F 快捷键启用自动跟随`, await page.evaluate(() => window.cloudSteps.cameraInfo.autoFollow));
    await page.locator('[data-view="overview"]').click(); await settle(page);
    await page.locator('#camera-follow').click(); await settle(page);
    check(`${label}: 跟随按钮可重新启用自动跟随`, await page.evaluate(() => window.cloudSteps.cameraInfo.autoFollow));
    await page.locator('[data-view="overview"]').click(); await settle(page);
    const path = `qa/desktop-layout-${width}x${height}.png`; await page.screenshot({ path, fullPage: true }); report.screenshots.push(path);
    report.sizes.push(sizeReport); await context.close();
  }
  check('桌面布局测试没有脚本或资源错误', report.errors.length === 0);
  report.passed = true;
} catch (error) {
  report.passed = false; report.failure = error.stack; process.exitCode = 1; console.error(error.stack);
  if (page && !page.isClosed()) await page.screenshot({ path: 'qa/desktop-layout-failure.png', fullPage: true }).catch(() => {});
} finally {
  writeFileSync(new URL('desktop-layout-report.json', qa), JSON.stringify(report, null, 2));
  console.log(JSON.stringify({ passed: report.passed, checks: report.checks.length, errors: report.errors }, null, 2));
  await browser.close();
}
