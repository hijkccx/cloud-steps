import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright-core';

const output = new URL('../qa/', import.meta.url);
mkdirSync(output, { recursive: true });
const origin = (process.env.GAME_URL || 'http://127.0.0.1:4173/').replace(/\/?$/, '/');
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  headless: true,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
const report = { checks: [], clicks: [], errors: [], poses: [], screenshots: [] };
let page;

function check(label, result) {
  assert.ok(result, label);
  report.checks.push(label);
  console.log('PASS ' + label);
}

function watchErrors(currentPage) {
  currentPage.on('pageerror', error => report.errors.push(error.message));
  currentPage.on('console', message => {
    if (message.type() === 'error') report.errors.push(message.text());
  });
}

const near = (a, b, tolerance = .00001) => ['x', 'y', 'z'].every(axis => Math.abs(a[axis] - b[axis]) < tolerance);
const snapshot = () => page.evaluate(() => window.cloudSteps.snapshot());
const wait = (predicate, value) => page.waitForFunction(predicate, value, { timeout: 25000 });

async function settle() {
  await wait(() => {
    const api = window.cloudSteps;
    const state = api?.snapshot();
    return api?.ready && api.cameraInfo.settled && !state.moving && !state.mechanism;
  });
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
}

async function closePanel() {
  if (await page.locator('#mechanism-panel').isVisible()) await page.locator('#mechanism-close').click();
}

async function clickRoad(id, shouldArrive = true) {
  await closePanel();
  await settle();
  const point = await page.evaluate(nodeId => window.cloudSteps.projectNode(nodeId), id);
  const hit = await page.evaluate(({ x, y }) => {
    const element = document.elementFromPoint(x, y);
    return { scene: document.getElementById('scene').contains(element), element: element?.outerHTML.slice(0, 300) };
  }, point);
  report.clicks.push({ id, from: (await snapshot()).position, point, ...hit });
  check(id + ' 道路没有被页面控件遮挡', hit.scene);
  await page.mouse.click(point.x, point.y);
  if (shouldArrive) {
    await wait(nodeId => window.cloudSteps.snapshot().position === nodeId && !window.cloudSteps.snapshot().moving, id);
    await settle();
  }
}

async function openControl(kind, expectedPosition) {
  await settle();
  const marker = page.locator('button[data-kind="' + kind + '"]');
  await marker.click({ timeout: 15000 });
  await page.locator('#mechanism-panel [data-mechanism="' + kind + '"]').first().waitFor({ state: 'visible', timeout: 15000 });
  await settle();
  if (expectedPosition) check(kind + ' 操作前已走到实际位置', (await snapshot()).position === expectedPosition);
}

async function beginAction(kind, value, expectedPosition) {
  await openControl(kind, expectedPosition);
  await page.locator('[data-mechanism="' + kind + '"][data-value="' + value + '"]').click();
  await wait(name => window.cloudSteps.snapshot().mechanism?.kind === name, kind);
  const current = await snapshot();
  check(kind + ' 动画期间保留待提交的目标状态', current.mechanism?.value === value);
}

async function finishAction(kind, value) {
  await settle();
  check(kind + ' 停稳后提交状态 ' + value, (await snapshot())[kind] === value);
}

async function act(kind, value, expectedPosition) {
  await beginAction(kind, value, expectedPosition);
  await finishAction(kind, value);
}

async function setView(value) {
  await closePanel();
  await page.locator('[data-view="' + value + '"]').click();
  await settle();
  check('观察方向 ' + value + ' 生效', (await snapshot()).view === value);
}

async function capture(label) {
  await page.mouse.move(4, 4);
  const path = 'qa/star-' + label + '.png';
  await page.screenshot({ path, fullPage: true });
  report.screenshots.push(path);
  report.poses.push({ label, ...await page.evaluate(() => ({
    pose: window.cloudSteps.actorPose, state: window.cloudSteps.snapshot(),
    camera: window.cloudSteps.cameraInfo,
  })) });
}

async function verifyCabinTurn(kind, fromUp, toUp) {
  await beginAction(kind, 1, kind);
  await wait(name => {
    const { cabins } = window.cloudSteps.mechanisms;
    const angle = Math.abs(cabins[name].angle);
    return angle > .12 && angle < Math.PI / 2 - .12;
  }, kind);
  const turning = await page.evaluate(name => ({
    pose: window.cloudSteps.actorPose, cabin: window.cloudSteps.mechanisms.cabins[name],
    state: window.cloudSteps.snapshot(),
  }), kind);
  check(kind + ' 转动中脚底与实物舱板中心重合', near(turning.pose.logical, turning.cabin.position));
  check(kind + ' 转动中人物朝向和舱板支撑法线重合',
    near(turning.pose.actualUp, turning.cabin.up) && !near(turning.pose.up, fromUp) && !near(turning.pose.up, toUp));
  check(kind + ' 动画中未提前提交着陆方向', turning.state[kind] === 0);
  check(kind + ' 转动时观察方向锁定', await page.locator('[data-view="1"]').isDisabled());
  await finishAction(kind, 1);
  check(kind + ' 停稳后人物转到预期行走面', near(await page.evaluate(() => window.cloudSteps.actorPose.actualUp), toUp));
}

async function verifyShuttleTravel() {
  await openControl('rail', 'shuttle');
  const option = value => page.locator('[data-mechanism="rail"][data-value="' + value + '"]');
  check('星轨滑车从入口站只能移到相邻的中站', (await option(2).isDisabled()) && (await option(1).isEnabled()));
  await option(1).click();
  await wait(() => {
    const api = window.cloudSteps;
    const rail = api.mechanisms.shuttle.rail;
    return api.snapshot().mechanism?.kind === 'rail' && rail > .12 && rail < .88;
  });
  const travelling = await page.evaluate(() => ({
    pose: window.cloudSteps.actorPose,
    shuttle: window.cloudSteps.mechanisms.shuttle,
    state: window.cloudSteps.snapshot(),
  }));
  check('横移时人物脚底随实际滑车走', near(travelling.pose.logical, travelling.shuttle.position));
  check('横移时仍保持倒悬朝向和支撑法线', near(travelling.pose.actualUp, { x: 0, y: -1, z: 0 }) &&
    near(travelling.pose.actualUp, travelling.shuttle.up));
  check('横移中未提前提交停靠站', travelling.state.rail === 0 && travelling.state.mechanism?.value === 1);
  await finishAction('rail', 1);
}

async function checkClutchLink(expected) {
  const link = await page.evaluate(() => window.cloudSteps.mechanisms.clutchLink);
  check(expected ? '实物联锁桥已延伸并接上中站' : '实物联锁桥仍收回并断开中站',
    link.open === expected && (expected ? link.extension > .99 : link.extension < .95));
}

async function checkSeam(id, expected) {
  const seam = await page.evaluate(seamId => window.cloudSteps.renderInfo.seams.find(item => item.id === seamId), id);
  check(id + (expected ? ' 在指定方向对齐并连通' : ' 换向前保持关闭'), seam.active === expected && (expected ? seam.pixels < .75 : seam.pixels > 4));
}

async function checkDesktop(width, height) {
  const context = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce' });
  page = await context.newPage();
  watchErrors(page);
  await page.goto(origin + 'second.html', { waitUntil: 'domcontentloaded' });
  await settle();
  check(width + ' 第二关通关页包含真实第三关链接', await page.locator('#next-level-link').getAttribute('href') === './third.html');
  await page.locator('#chapter-menu-button').click();
  await page.locator('[data-chapter-link="3"]').click();
  await page.waitForURL(url => /\/third(?:\.html)?$/.test(url.pathname));
  await settle();
  check(width + ' 真实点击关卡菜单进入第三关', await page.title() === '云阶 · 倒悬星庭');
  await page.locator('#start-button').click();
  await settle();
  await page.locator('#chapter-menu-button').click();
  check(width + ' 窗口菜单、日志、操作提示均在实际屏幕内', await page.evaluate(() =>
    ['#chapter-menu', '#chapter-panel', '#controls', '#scene'].every(selector => {
      const bounds = document.querySelector(selector).getBoundingClientRect();
      return bounds.width > 0 && bounds.height > 0 && bounds.top >= 0 && bounds.left >= 0 &&
        bounds.right <= innerWidth + .1 && bounds.bottom <= innerHeight + .1;
    }) && document.documentElement.scrollWidth === innerWidth && document.documentElement.scrollHeight === innerHeight
  ));
  check(width + ' 关卡菜单显示六关', await page.locator('[data-chapter-link]').count() === 6);
  await context.close();
}

try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  page = await context.newPage();
  watchErrors(page);
  await page.goto(origin + 'third.html', { waitUntil: 'domcontentloaded' });
  await settle();
  check('第三关在真实 WebGL 中完成初始化', await page.evaluate(() => window.cloudSteps.chapter === 3 && window.cloudSteps.renderInfo.webgl));
  await page.locator('#start-button').click();
  await settle();
  check('入口起始于地面且不能远程操作地墙转角舱', (await snapshot()).face === 'floor' &&
    !(await page.locator('button[data-kind="cabLow"]').isVisible()));
  await capture('entrance');

  await act('tower', 1, 'floorWheel');
  check('环廊档接地面与顶面终桥，收回天井通路', await page.evaluate(() => {
    const links = window.cloudSteps.mechanisms.links;
    return links.floorLink.open && links.roofLink.open && !links.wallLink.open && !links.mirrorLink.open;
  }));
  await verifyCabinTurn('cabLow', { x: 0, y: 1, z: 0 }, { x: 1, y: 0, z: 0 });
  await closePanel();
  await page.keyboard.press('z');
  await settle();
  check('撤销地墙换面同步还原人物朝向与转角舱', (await snapshot()).face === 'floor' && (await snapshot()).cabLow === 0 &&
    near(await page.evaluate(() => window.cloudSteps.actorPose.actualUp), { x: 0, y: 1, z: 0 }));
  await act('cabLow', 1, 'cabLow');
  await clickRoad('panelWallOut');
  await capture('wall');
  check('旅人实际贴着廊板的墙面行走', (await snapshot()).face === 'wall' &&
    near(await page.evaluate(() => window.cloudSteps.actorPose.actualUp), { x: 1, y: 0, z: 0 }));
  await act('tower', 2, 'wallWheel');
  check('天井档同时接墙面与双纹廊', await page.evaluate(() => {
    const links = window.cloudSteps.mechanisms.links;
    return !links.floorLink.open && !links.roofLink.open && links.wallLink.open && links.mirrorLink.open;
  }));
  await verifyCabinTurn('cabHigh', { x: 1, y: 0, z: 0 }, { x: 0, y: -1, z: 0 });
  await checkSeam('roofSeam', false);
  await setView(2);
  await checkSeam('roofSeam', true);
  await clickRoad('railEntry');
  check('换视角经过双纹接口仍在倒悬行走面', (await snapshot()).face === 'roof' &&
    near(await page.evaluate(() => window.cloudSteps.actorPose.actualUp), { x: 0, y: -1, z: 0 }));
  await verifyShuttleTravel();
  await checkClutchLink(false);
  const beforeBlockedWalk = await snapshot();
  await clickRoad('foldWheel', false);
  await settle();
  const afterBlockedWalk = await snapshot();
  check('实际点击断开的翻板路时，旅人留在滑车且收到断路提示',
    afterBlockedWalk.position === beforeBlockedWalk.position && !afterBlockedWalk.moving &&
    afterBlockedWalk.steps === beforeBlockedWalk.steps && Boolean(afterBlockedWalk.lastError) &&
    (await page.locator('#toast').textContent()).includes(afterBlockedWalk.lastError));
  await act('rail', 2, 'shuttle');
  await act('clutch', 1, 'clutchWheel');
  await checkClutchLink(true);
  await closePanel();
  await page.keyboard.press('z');
  await settle();
  check('撤销联锁同步还原站台与翻板通路', (await snapshot()).clutch === 0 &&
    (await snapshot()).position === 'clutchWheel');
  await checkClutchLink(false);
  await act('clutch', 1, 'clutchWheel');
  await act('rail', 1, 'shuttle');
  await clickRoad('foldWheel');
  await capture('roof');
  const wallPanelAngle = await page.evaluate(() => window.cloudSteps.mechanisms.panel.angle);
  await act('panel', 1, 'foldWheel');
  check('翻板动作结束仍需接通转塔和星门路段', !(await snapshot()).won &&
    Math.abs(Math.abs(await page.evaluate(() => window.cloudSteps.mechanisms.panel.angle) - wallPanelAngle) - Math.PI / 2) < .00001);
  await act('rail', 0, 'shuttle');
  await act('tower', 1, 'roofWheel');
  await checkSeam('exitSeam', false);
  await setView(1);
  await checkSeam('exitSeam', true);
  await clickRoad('finishNear');
  check('跨过翻成桥的原廊板仍未通关', !(await snapshot()).won && (await snapshot()).position === 'finishNear');
  await capture('folded-bridge');
  await clickRoad('goal');
  await page.locator('#win-dialog').waitFor({ state: 'visible', timeout: 10000 });
  check('旅人实际走入倒挂光门才通过第三关', (await snapshot()).won && (await snapshot()).position === 'goal');
  check('第三关通关后可直接前往第四关', await page.locator('#next-level-link').isVisible() && await page.locator('#next-level-link').getAttribute('href') === './fourth.html');
  check('只保存已完成的第三关', await page.evaluate(() => JSON.parse(localStorage.getItem('cloudsteps-progress-v1')).completed.join(',') === '3'));
  await capture('win');
  await page.locator('#return-second-link').click();
  await page.waitForURL(url => /\/second(?:\.html)?$/.test(url.pathname));
  await settle();
  await page.locator('#chapter-menu-button').click();
  check('回到第二关仍保留第三关完成记录', (await page.locator('[data-chapter-link="3"] [data-chapter-status]').textContent()).includes('已完成'));
  await context.close();

  for (const [width, height] of [[1440, 900], [1280, 800], [960, 640]]) await checkDesktop(width, height);
  check('全程无浏览器脚本或资源错误', report.errors.length === 0);
  report.passed = true;
} catch (error) {
  report.passed = false;
  report.failure = error.stack;
  process.exitCode = 1;
  console.error(error.stack);
  if (page && !page.isClosed()) {
    await page.screenshot({ path: 'qa/star-browser-failure.png', fullPage: true }).catch(() => {});
    report.failureState = await page.evaluate(() => ({
      url: location.href, state: window.cloudSteps?.snapshot(), pose: window.cloudSteps?.actorPose,
      camera: window.cloudSteps?.cameraInfo, scene: window.cloudSteps?.mechanisms,
      toast: document.getElementById('toast')?.textContent,
    })).catch(() => null);
    console.error(JSON.stringify(report.failureState, null, 2));
  }
} finally {
  writeFileSync(new URL('star-browser-report.json', output), JSON.stringify(report, null, 2));
  await browser.close();
}
