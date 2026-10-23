import { chromium } from 'playwright-core';
import { mkdirSync, writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';

// Targeted regression for the visible bridge / upper-platform junction.
// Every movement is dispatched through a real mouse or simulated touch event.
const qa = new URL('../qa/', import.meta.url);
mkdirSync(qa, { recursive: true });
const report = { checks: [], errors: [], screenshots: [], states: [] };
const check = (name, condition) => {
  assert.ok(condition, name);
  report.checks.push(name);
  console.log(`PASS ${name}`);
};
const near = (value, expected, tolerance = 1e-7) =>
  ['x', 'y', 'z'].every(axis => Math.abs(value?.[axis] - expected[axis]) < tolerance);
const seam = { x: -1, y: 1.4, z: -2 };
const landing = { x: 1.2, y: 3.6, z: .2 };
const lift = { x: 2.2, y: 2.2, z: 2.2 };
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  headless: true,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});

async function idle(page) {
  await page.waitForFunction(() => {
    const state = window.cloudSteps.snapshot();
    return !state.moving && !state.rotating;
  }, null, { timeout: 30000 });
}
async function clickNode(page, id, touch) {
  const point = await page.evaluate(id => window.cloudSteps.projectNode(id), id);
  assert.ok(point && Number.isFinite(point.x) && Number.isFinite(point.y), `projectNode(${id})`);
  if (touch) await page.touchscreen.tap(point.x, point.y);
  else await page.mouse.click(point.x, point.y);
  await idle(page);
}
async function capture(page, device, label, expected) {
  // Let the rendered frame catch up with the final state and remove pointer hover.
  if (device === 'desktop') await page.mouse.move(8, 8);
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const state = await page.evaluate(() => ({
    snapshot: window.cloudSteps.snapshot(),
    pose: window.cloudSteps.actorPose,
    renderInfo: window.cloudSteps.renderInfo,
  }));
  report.states.push({ device, label, ...state });
  check(`${device}: ${label} stops at ${expected}`, state.snapshot.position === expected && !state.snapshot.moving);
  check(`${device}: ${label} bridge end faces coincide`, state.renderInfo.seamBoundaryPixels < .001);
  if (expected === 'seam') {
    check(`${device}: ${label} retains logical bridge endpoint`, near(state.pose.logical, seam));
    check(`${device}: ${label} visible character stands on the upper landing`, near(state.pose.visual, landing));
    check(`${device}: ${label} depth correction follows camera direction`, near(state.pose.depthOffset, lift));
  }
  if (expected === 'landing') {
    check(`${device}: landing logical and rendered positions agree`, near(state.pose.logical, landing) && near(state.pose.visual, landing));
    check(`${device}: landing has no depth correction`, near(state.pose.depthOffset, { x: 0, y: 0, z: 0 }));
  }
  const path = `qa/seam-${device}-${label}.png`;
  await page.screenshot({ path, fullPage: true });
  report.screenshots.push(path);
}

try {
  for (const device of ['desktop', 'mobile']) {
    const touch = device === 'mobile';
    const context = await browser.newContext({
      viewport: touch ? { width: 390, height: 844 } : { width: 1440, height: 960 },
      deviceScaleFactor: 1,
      isMobile: touch,
      hasTouch: touch,
    });
    try {
      const page = await context.newPage();
      page.on('pageerror', error => report.errors.push(`${device}: ${error.message}`));
      page.on('console', message => {
        if (message.type() === 'error') report.errors.push(`${device}: ${message.text()}`);
      });
      await page.goto(process.env.GAME_URL || 'http://127.0.0.1:4173/', { waitUntil: 'networkidle' });
      await page.waitForFunction(() => window.cloudSteps?.ready, null, { timeout: 30000 });
      check(`${device}: actual WebGL orthographic scene`, await page.evaluate(() => {
        const info = window.cloudSteps.renderInfo;
        return info.webgl && info.camera === 'OrthographicCamera';
      }));
      await page.locator('#start-button')[touch ? 'tap' : 'click']();
      await page.waitForTimeout(1400);
      await page.locator('#rotate-button')[touch ? 'tap' : 'click']();
      await page.waitForFunction(() => {
        const state = window.cloudSteps.snapshot();
        return state.orientation === 1 && !state.rotating;
      });

      await clickNode(page, 'b2', touch);
      await capture(page, device, 'b2', 'b2');
      await clickNode(page, 'seam', touch);
      await capture(page, device, 'seam', 'seam');
      await clickNode(page, 'landing', touch);
      await capture(page, device, 'landing', 'landing');
      await clickNode(page, 'seam', touch);
      await capture(page, device, 'reverse-seam', 'seam');
      await clickNode(page, 'b2', touch);
      await capture(page, device, 'return-b2', 'b2');
      await clickNode(page, 'goal', touch);
      await page.waitForFunction(() => window.cloudSteps.snapshot().won, null, { timeout: 30000 });
      check(`${device}: crossing again completes the level`, await page.evaluate(() => {
        const state = window.cloudSteps.snapshot();
        return state.position === 'goal' && state.won;
      }));
    } finally {
      await context.close();
    }
  }
  check('no browser script or resource errors', report.errors.length === 0);
  report.passed = true;
} catch (error) {
  report.passed = false;
  report.failure = error.stack;
  console.error(error.stack);
  process.exitCode = 1;
} finally {
  writeFileSync(new URL('seam-browser-report.json', qa), JSON.stringify(report, null, 2));
  console.log(JSON.stringify({ passed: report.passed, checks: report.checks.length, screenshots: report.screenshots.length, errors: report.errors }, null, 2));
  await browser.close();
}
