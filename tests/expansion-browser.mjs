import { chromium } from 'playwright-core';
import { mkdirSync, writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { LAYOUT } from '../dist/puzzle-layout.js';

// Desktop acceptance through actual pointer/keyboard events. Diagnostics are read
// only: this test never calls the rule model, sets its state or teleports an actor.
const qa = new URL('../qa/', import.meta.url);
mkdirSync(qa, { recursive: true });
const report = { checks: [], errors: [], screenshots: [], states: [], geometry: [] };
const check = (name, condition) => {
  assert.ok(condition, name);
  report.checks.push(name);
  console.log(`PASS ${name}`);
};
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  headless: true,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
const gameURL = process.env.GAME_URL || 'http://127.0.0.1:4173/';
const snapshot = page => page.evaluate(() => window.cloudSteps.snapshot());
const waitFor = (page, predicate, argument) => page.waitForFunction(predicate, argument, { timeout: 45000 });
const pose = page => page.evaluate(() => window.cloudSteps.actorPose);
const near = (a, b, tolerance = 1e-6) => ['x', 'y', 'z'].every(key => Math.abs(a[key] - b[key]) < tolerance);
let activePage;

async function settle(page) {
  await waitFor(page, () => window.cloudSteps.cameraInfo.settled);
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
}
async function idle(page) {
  await waitFor(page, () => {
    const state = window.cloudSteps.snapshot();
    return !state.moving && !state.rotating && !state.mechanism;
  });
  await settle(page);
}
async function view(page, name) {
  await page.locator(`[data-view="${name}"]`).click();
  await waitFor(page, name => window.cloudSteps.cameraInfo.view === name && window.cloudSteps.cameraInfo.settled, name);
}
async function clickNode(page, id, wait = true) {
  await settle(page);
  const point = await page.evaluate(id => window.cloudSteps.projectNode(id), id);
  assert.ok(point && Number.isFinite(point.x) && Number.isFinite(point.y), `projectNode(${id})`);
  const size = page.viewportSize();
  assert.ok(point.x > 0 && point.x < size.width && point.y > 0 && point.y < size.height, `${id} is inside the selected camera view`);
  await page.mouse.click(point.x, point.y);
  if (wait) {
    await waitFor(page, id => {
      const state = window.cloudSteps.snapshot();
      return state.position === id && !state.moving;
    }, id);
    await idle(page);
  }
}
async function closePanel(page) {
  if (await page.locator('#mechanism-panel').isVisible()) await page.locator('#mechanism-close').click();
}
async function openControl(page, kind, { movingCheck = false } = {}) {
  await settle(page);
  const point = await page.evaluate(kind => window.cloudSteps.projectAction(kind), kind);
  assert.ok(point && Number.isFinite(point.x) && Number.isFinite(point.y), `projectAction(${kind})`);
  await page.locator(`button[data-kind="${kind}"]`).click();
  if (movingCheck) {
    await waitFor(page, () => window.cloudSteps.snapshot().moving);
    check('自动走近机关期间云桥操作锁定', await page.locator('#rotate-button').isDisabled());
    if (await page.locator('#mechanism-panel').isVisible()) {
      check('自动走近期间已显示的机关选项锁定', await page.locator('#mechanism-panel [data-mechanism]').evaluateAll(elements => elements.every(element => element.disabled)));
    }
  }
  await page.locator('#mechanism-panel').waitFor({ state: 'visible' });
  await idle(page);
  const state = await snapshot(page);
  const expected = { statue: 'statueControl', slide1: 'westControl', slide2: 'islandControl' }[kind];
  check(`${kind} 世界把手自动走到正确操作点`, expected ? state.position === expected : ['lift', 'liftDock', 'upperDock'].includes(state.position));
}
async function beginAction(page, kind, value) {
  await page.locator(`button[data-mechanism="${kind}"][data-value="${value}"]`).click();
  await waitFor(page, kind => window.cloudSteps.snapshot().mechanism?.kind === kind, kind);
  const state = await snapshot(page);
  check(`${kind} 动画开始时保留目标档位`, state.mechanism.value === value);
  check(`${kind} 运动期间机关选项锁定`, await page.locator('#mechanism-panel [data-mechanism]').evaluateAll(elements => elements.length > 0 && elements.every(element => element.disabled)));
}
async function finishAction(page, kind, value) {
  await idle(page);
  const key = { statue: 'stoneSlot', lift: 'liftLevel' }[kind] || kind;
  check(`${kind} 动画结束才提交档位 ${value}`, (await snapshot(page))[key] === value);
  const geometry = await page.evaluate(() => window.cloudSteps.mechanisms);
  if (kind === 'statue') check('石像真实位置与供能档位一致', near(geometry.stonePosition, LAYOUT.stoneSlots[value]));
  if (kind === 'lift') check('升降台真实顶面与停靠高度一致', Math.abs(geometry.liftY - (3.6 + value * 2.6)) < 1e-5);
  if (kind === 'slide1' || kind === 'slide2') {
    const lanes = kind === 'slide1' ? LAYOUT.slide1Lanes : LAYOUT.slide2Lanes;
    check(`${kind} 真实桥面与道路档位一致`, Math.abs(geometry[kind].z - lanes[value]) < 1e-5 && Math.abs(geometry[kind].bounds.max.y - 3.6) < 1e-5);
  }
}
async function action(page, kind, value) {
  await beginAction(page, kind, value);
  await finishAction(page, kind, value);
}
async function capture(page, label) {
  await settle(page);
  await page.mouse.move(8, 8);
  const state = await page.evaluate(() => ({ snapshot: window.cloudSteps.snapshot(), pose: window.cloudSteps.actorPose, camera: window.cloudSteps.cameraInfo }));
  report.states.push({ label, ...state });
  const path = `qa/expansion-${label}.png`;
  await page.screenshot({ path, fullPage: true });
  report.screenshots.push(path);
}
async function entry(page) {
  await view(page, 'entry');
  await page.locator('#rotate-button').click();
  await waitFor(page, () => {
    const state = window.cloudSteps.snapshot();
    return state.orientation === 1 && !state.rotating;
  });
  await clickNode(page, 'court');
  check('云桥接通后实际步行进入扩展庭院', (await snapshot(page)).position === 'court');
  await view(page, 'garden');
}

try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 960 }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  activePage = page;
  page.on('pageerror', error => report.errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') report.errors.push(message.text()); });
  await page.goto(gameURL, { waitUntil: 'networkidle' });
  await waitFor(page, () => window.cloudSteps?.ready);
  check('实际 WebGL 扩展场景已就绪', await page.evaluate(() => window.cloudSteps.renderInfo.webgl));
  check('四个桌面视角按钮均可操作', await page.locator('[data-view]').count() === 4);
  await page.locator('#start-button').click();
  await waitFor(page, () => window.cloudSteps.snapshot().started);
  await settle(page);

  for (const [key, name] of [['2', 'garden'], ['3', 'gallery'], ['0', 'overview'], ['1', 'entry']]) {
    await page.keyboard.press(key);
    await waitFor(page, name => window.cloudSteps.cameraInfo.view === name && window.cloudSteps.cameraInfo.settled, name);
    check(`键盘 ${key} 切换到 ${name} 视角`, (await page.evaluate(() => window.cloudSteps.cameraInfo)).view === name);
  }
  await view(page, 'overview');
  await capture(page, 'overview');
  report.geometry.push(await page.evaluate(() => window.cloudSteps.mechanisms));
  check('真实机关几何诊断可读取', !!report.geometry.at(-1));
  await entry(page);

  // Reset a moving mechanism, then allow enough time for any stale callback.
  await openControl(page, 'statue', { movingCheck: true });
  await beginAction(page, 'statue', 0);
  await page.locator('#reset-button').click();
  await page.waitForTimeout(1700);
  const reset = await snapshot(page);
  check('机关运动途中重置取消待提交状态', reset.position === 'start' && !reset.mechanism && !reset.moving && !reset.rotating && reset.stoneSlot === 1 && reset.actionsCount === 0);
  check('重置同时清空符文与捷径', !reset.runes.sun && !reset.runes.moon && !reset.shortcut);

  await entry(page);
  await openControl(page, 'statue'); await action(page, 'statue', 0); await closePanel(page);
  await clickNode(page, 'lift');
  await openControl(page, 'lift'); await beginAction(page, 'lift', 1);
  await waitFor(page, () => {
    const api = window.cloudSteps;
    return api.snapshot().mechanism?.kind === 'lift' && api.actorPose.logical.y > 3.7 && api.actorPose.logical.y < 6.1;
  });
  const mid = await page.evaluate(() => ({ snapshot: window.cloudSteps.snapshot(), pose: window.cloudSteps.actorPose, geometry: window.cloudSteps.mechanisms }));
  const midLift = mid.snapshot, midPose = mid.pose;
  check('升降途中人物仍在台上且拓扑保持原层', midLift.position === 'lift' && midLift.liftLevel === 0 && midPose.logical.y > 3.6 && midPose.logical.y < 6.2 && near(midPose.logical, midPose.visual));
  check('升降途中人物脚点贴合真实平台顶面', Math.abs(midPose.logical.y - mid.geometry.liftY) < 1e-5);
  report.geometry.push(mid.geometry);
  await capture(page, 'lift-rider');
  await page.locator('#help-button').click();
  const pausedPose = await pose(page), paused = await snapshot(page);
  await page.waitForTimeout(650);
  check('帮助弹窗暂停载人升降动画', near(pausedPose.logical, (await pose(page)).logical) && paused.mechanism?.kind === 'lift' && (await snapshot(page)).mechanism?.kind === 'lift');
  await page.locator('#help-dialog .primary-button').click();
  await finishAction(page, 'lift', 1); await closePanel(page);
  check('人物随升降台抵达上层实际高度', Math.abs((await pose(page)).logical.y - 6.2) < 1e-6);
  await clickNode(page, 'sun');
  check('抵达日符文自动收取并永久打开捷径', (await snapshot(page)).runes.sun && (await snapshot(page)).shortcut && !(await snapshot(page)).won);
  await capture(page, 'sun-shortcut');
  await clickNode(page, 'plaza');
  check('升降台留在上层时可以沿新捷径返回庭院', (await snapshot(page)).position === 'plaza' && (await snapshot(page)).liftLevel === 1);
  await openControl(page, 'statue'); await action(page, 'statue', 2); await closePanel(page);
  check('切换 B 供能后日符文与捷径保留', (await snapshot(page)).runes.sun && (await snapshot(page)).shortcut);

  await view(page, 'gallery');
  await openControl(page, 'slide1'); await action(page, 'slide1', 1); await closePanel(page);
  await clickNode(page, 'island', false); await page.waitForTimeout(250);
  check('第一段回廊错误档位不能跨越断口', !(await snapshot(page)).moving && (await snapshot(page)).position === 'westControl');
  await openControl(page, 'slide1'); await action(page, 'slide1', 2); await closePanel(page);
  await clickNode(page, 'island');
  check('第一段接通后必须实际走过回廊到中间岛', (await snapshot(page)).position === 'island');
  await openControl(page, 'slide2'); await action(page, 'slide2', 1); await closePanel(page);
  await capture(page, 'gallery-misaligned');
  await clickNode(page, 'moon', false); await page.waitForTimeout(250);
  check('第二段回廊错误档位不能抵达月符文', !(await snapshot(page)).moving && (await snapshot(page)).position === 'islandControl' && !(await snapshot(page)).runes.moon);
  await clickNode(page, 'goal', false); await page.waitForTimeout(200);
  check('缺月符文时光门保持关闭', !(await snapshot(page)).won && !(await snapshot(page)).moving);
  await openControl(page, 'slide2'); await action(page, 'slide2', 2); await closePanel(page);
  await clickNode(page, 'moon');
  check('抵达月符文收齐双印但尚未通关', (await snapshot(page)).runes.sun && (await snapshot(page)).runes.moon && !(await snapshot(page)).won);
  report.geometry.push(await page.evaluate(() => window.cloudSteps.mechanisms));
  await capture(page, 'moon-gate');
  await clickNode(page, 'goal');
  await page.locator('#win-dialog').waitFor({ state: 'visible' });
  check('实际步行进入光门才通关', (await snapshot(page)).won && (await snapshot(page)).position === 'goal');
  await capture(page, 'win');

  await page.locator('#stay-button').click();
  await page.setViewportSize({ width: 1280, height: 800 });
  await view(page, 'overview');
  const layout = await page.evaluate(() => {
    const selectors = ['[data-view="entry"]', '[data-view="garden"]', '[data-view="gallery"]', '[data-view="overview"]', '#camera-follow', '#reset-button', '#help-button'];
    return {
      overflow: document.documentElement.scrollWidth > innerWidth || document.documentElement.scrollHeight > innerHeight,
      controls: selectors.map(selector => { const r = document.querySelector(selector).getBoundingClientRect(); return { selector, fits: r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight && r.width > 0 && r.height > 0 }; }),
    };
  });
  report.desktop1280 = layout;
  check('1280×800 桌面布局没有横向或纵向溢出', !layout.overflow);
  check('1280×800 视角与系统按钮完整可见', layout.controls.every(control => control.fits));
  await page.locator('#camera-follow').click();
  check('自动跟随按钮可重新启用', (await page.evaluate(() => window.cloudSteps.cameraInfo)).autoFollow);
  check('浏览器没有脚本或资源错误', report.errors.length === 0);
  report.passed = true;
  await context.close();
} catch (error) {
  report.passed = false;
  report.failure = error.stack;
  if (activePage && !activePage.isClosed()) {
    try {
      await activePage.screenshot({ path: 'qa/expansion-failure.png', fullPage: true });
      report.failureState = await activePage.evaluate(() => ({
        snapshot: window.cloudSteps?.snapshot(), camera: window.cloudSteps?.cameraInfo,
        actor: window.cloudSteps?.actorPose,
        markers: [...document.querySelectorAll('button[data-kind]')].map(element => {
          const rect = element.getBoundingClientRect(), point = window.cloudSteps.projectAction(element.dataset.kind);
          return { kind: element.dataset.kind, rect: rect.toJSON(), point, atCenter: document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2)?.outerHTML.slice(0, 250) };
        }),
      }));
    } catch (diagnosticError) { report.diagnosticError = diagnosticError.message; }
  }
  console.error(error.stack);
  process.exitCode = 1;
} finally {
  writeFileSync(new URL('expansion-browser-report.json', qa), JSON.stringify(report, null, 2));
  console.log(JSON.stringify({ passed: report.passed, checks: report.checks.length, screenshots: report.screenshots.length, errors: report.errors }, null, 2));
  await browser.close();
}
