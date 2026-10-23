import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';

const browser = await chromium.launch({
  executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  headless: true,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
const results = [];
try {
  for (const [width, height] of [[390, 844], [360, 640], [640, 360], [568, 320], [844, 390]]) {
    const context = await browser.newContext({ viewport: { width, height }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto('http://127.0.0.1:4173/', { waitUntil: 'networkidle' });
    await page.waitForFunction(() => window.cloudSteps?.ready);
    const layout = await page.evaluate(() => {
      const button = document.getElementById('start-button').getBoundingClientRect();
      const stage = document.getElementById('scene').getBoundingClientRect();
      return {
        innerWidth, innerHeight,
        width: document.documentElement.scrollWidth, height: document.documentElement.scrollHeight,
        start: { x: button.x, y: button.y, width: button.width, height: button.height },
        stage: { x: stage.x, y: stage.y, width: stage.width, height: stage.height },
      };
    });
    assert.equal(layout.innerWidth, width, 'Layout viewport must match physical mobile viewport');
    assert.equal(layout.innerHeight, height);
    assert.equal(layout.width, width, 'No horizontal page overflow');
    assert.equal(layout.height, height, 'No vertical page overflow');
    assert.ok(layout.start.x >= 0 && layout.start.x + layout.start.width <= width);
    assert.ok(layout.start.y >= 0 && layout.start.y + layout.start.height <= height);
    await page.screenshot({ path: `qa/mobile-${width}x${height}-intro-fixed.png`, fullPage: true });
    await page.locator('#start-button').tap();
    await page.waitForFunction(() => window.cloudSteps.snapshot().started);
    await page.waitForTimeout(1200);
    await page.locator('#rotate-button').tap();
    await page.waitForFunction(() => window.cloudSteps.snapshot().orientation === 1 && !window.cloudSteps.snapshot().rotating);
    const goal = await page.evaluate(() => window.cloudSteps.projectNode('goal'));
    assert.ok(goal.x > 0 && goal.x < width && goal.y > 0 && goal.y < height, 'Goal must be on screen');
    await page.touchscreen.tap(goal.x, goal.y);
    await page.waitForFunction(() => window.cloudSteps.snapshot().won, null, { timeout: 18000 });
    await page.waitForTimeout(1000);
    await page.screenshot({ path: `qa/mobile-${width}x${height}-won-fixed.png`, fullPage: true });
    assert.deepEqual(errors, []);
    results.push({ viewport: `${width}x${height}`, layout, goal, won: await page.evaluate(() => window.cloudSteps.snapshot()) });
    await context.close();
  }
  console.log(JSON.stringify(results, null, 2));
} finally {
  await browser.close();
}
