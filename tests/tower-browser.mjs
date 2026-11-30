import { chromium } from 'playwright-core';
import { mkdirSync, writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';

// Acceptance through real mouse and keyboard input. The diagnostic API is read
// only: no rule-model calls, state setters, animation shortcuts or teleports.
const qa = new URL('../qa/', import.meta.url);
mkdirSync(qa, { recursive: true });
const report = { checks: [], errors: [], screenshots: [], states: [], geometry: [], pointerTargets: [] };
const check = (name, condition) => { assert.ok(condition, name); report.checks.push(name); console.log(`PASS ${name}`); };
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  headless: true,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
const gameURL = process.env.GAME_URL || 'http://127.0.0.1:4173/';
const wait = (page, fn, arg) => page.waitForFunction(fn, arg, { timeout: 90000 });
const snapshot = page => page.evaluate(() => window.cloudSteps.snapshot());
const near = (a, b, epsilon = 1e-5) => ['x', 'y', 'z'].every(key => Math.abs(a[key] - b[key]) < epsilon);
let activePage;

async function settle(page) {
  await wait(page, () => window.cloudSteps.cameraInfo.settled);
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
}
async function idle(page) {
  await wait(page, () => { const s = window.cloudSteps.snapshot(); return !s.moving && !s.mechanism; });
  await settle(page);
}
async function closePanel(page) {
  if (await page.locator('#mechanism-panel').isVisible()) await page.locator('#mechanism-close').click();
}
async function clickNode(page, id, { arrive = true } = {}) {
  await closePanel(page); await settle(page);
  const point = await page.evaluate(id => window.cloudSteps.projectNode(id), id);
  const viewport = page.viewportSize();
  assert.ok(point && Number.isFinite(point.x) && Number.isFinite(point.y), `${id}: projected coordinates exist`);
  assert.ok(point.x > 0 && point.x < viewport.width && point.y > 0 && point.y < viewport.height, `${id}: projected point is inside the viewport`);
  const hit = await page.evaluate(point => { const element = document.elementFromPoint(point.x, point.y); return { from: window.cloudSteps.snapshot().position, sceneReceivesPointer: document.querySelector('#scene').contains(element), element: element?.outerHTML.slice(0, 300) }; }, point);
  report.pointerTargets.push({ id, point, ...hit });
  assert.ok(hit.sceneReceivesPointer, `${id}: world-road click is intercepted by ${hit.element}`);
  await page.mouse.click(point.x, point.y);
  if (arrive) {
    await wait(page, id => { const s = window.cloudSteps.snapshot(); return s.position === id && !s.moving; }, id);
    await idle(page);
  }
}
async function openControl(page, kind) {
  await settle(page);
  const marker = page.locator(`button[data-kind="${kind}"]`);
  await marker.waitFor({ state: 'visible' });
  await marker.click();
  await page.locator('#mechanism-panel').waitFor({ state: 'visible' });
  await idle(page);
  await page.locator(`#mechanism-panel button[data-mechanism="${kind}"]`).first().waitFor({ state: 'visible' });
}
async function beginAction(page, kind, value, { open = true } = {}) {
  if (open) await openControl(page, kind);
  await page.locator(`button[data-mechanism="${kind}"][data-value="${String(value)}"]`).click();
  await wait(page, kind => window.cloudSteps.snapshot().mechanism?.kind === kind, kind);
  const s = await snapshot(page);
  check(`${kind}: 运动开始时保留待提交目标`, s.mechanism.value === value);
  check(`${kind}: 运动期间机关选项锁定`, await page.locator('#mechanism-panel [data-mechanism]').evaluateAll(buttons => buttons.length > 0 && buttons.every(button => button.disabled)));
}
async function finishAction(page, kind, value) {
  await idle(page);
  const key = { entry: 'entryOrientation', rings: 'q', lift: 'liftLevel', latch: 'latched' }[kind] || kind;
  check(`${kind}: 停稳后提交 ${String(value)}`, (await snapshot(page))[key] === value);
}
async function action(page, kind, value) {
  await beginAction(page, kind, value); await finishAction(page, kind, value);
}
async function view(page, value) {
  await closePanel(page); await page.locator(`[data-view="${value}"]`).click();
  await wait(page, value => { const a = window.cloudSteps; return a.snapshot().view === value && !a.snapshot().mechanism && a.cameraInfo.settled; }, value);
  check(`观察方向 ${value}: 实际相机与规则保持一致`, (await page.evaluate(() => window.cloudSteps.cameraInfo.view)) === value);
}
async function capture(page, label, { waitForSettled = true } = {}) {
  if (waitForSettled) await settle(page); await page.mouse.move(8, 8);
  report.states.push({ label, ...await page.evaluate(() => ({ snapshot: window.cloudSteps.snapshot(), pose: window.cloudSteps.actorPose, camera: window.cloudSteps.cameraInfo })) });
  const path = `qa/tower-${label}.png`; await page.screenshot({ path, fullPage: true }); report.screenshots.push(path);
}
async function seamDistance(page, a, b) {
  return page.evaluate(([a, b]) => { const p = window.cloudSteps.projectNode(a), q = window.cloudSteps.projectNode(b); return Math.hypot(p.x - q.x, p.y - q.y); }, [a, b]);
}

try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 960 }, deviceScaleFactor: 1 });
  const page = await context.newPage(); activePage = page;
  page.on('pageerror', error => report.errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') report.errors.push(message.text()); });
  await page.goto(gameURL, { waitUntil: 'networkidle' });
  await wait(page, () => window.cloudSteps?.ready);
  check('实际 WebGL 折影之塔已就绪', await page.evaluate(() => window.cloudSteps.renderInfo.webgl));
  check('三个观察方向与全景取景分别提供控件', await page.locator('[data-view]').count() === 3 && await page.locator('#overview-button').count() === 1);
  await page.locator('#start-button').click(); await wait(page, () => window.cloudSteps.snapshot().started); await settle(page);
  check('新旅程从未装卸石像、未扣门闩开始', (await snapshot(page)).stone === 'base' && !(await snapshot(page)).latched);

  // A reset must cancel an actual in-flight animation, including its callback.
  await page.locator('#rotate-button').click();
  await wait(page, () => window.cloudSteps.snapshot().mechanism?.kind === 'entry');
  await page.locator('#reset-button').click(); await idle(page);
  await page.waitForTimeout(1200);
  const reset = await snapshot(page);
  check('运动途中重置不会稍后重新提交旧机关状态', reset.position === 'start' && reset.entryOrientation === 0 && !reset.mechanism && !reset.moving && reset.historyDepth === 0);
  await page.locator('#rotate-button').click();
  await wait(page, () => window.cloudSteps.snapshot().entryOrientation === 1 && !window.cloudSteps.snapshot().mechanism); await settle(page);
  check('云桥接口与高处长廊在当前视角连续相接', await seamDistance(page, 'seam', 'landing') < .75);
  await clickNode(page, 'court'); await clickNode(page, 'lowerW');
  check('沿入口云桥实际进入三层塔', (await snapshot(page)).position === 'lowerW');
  await capture(page, 'entrance');

  // Explore the tempting west route before supplying its door. Then undo a
  // whole walk and a separate view operation through the same visible button.
  await clickNode(page, 'lowerTip');
  check('站在旋桥上时切换观察方向锁定', await page.locator('[data-view="1"]').isDisabled());
  await beginAction(page, 'rings', 1);
  await wait(page, () => { const a = window.cloudSteps, g = a.mechanisms; return a.snapshot().mechanism?.kind === 'rings' && Math.abs(g.lower.angle - Math.PI) > .08 && Math.abs(g.lower.angle - Math.PI / 2) > .08; });
  const riding = await page.evaluate(() => ({ s: window.cloudSteps.snapshot(), pose: window.cloudSteps.actorPose, g: window.cloudSteps.mechanisms }));
  const expectedRide = { x: 10 + 2.6 * Math.cos(riding.g.lower.angle), y: 3.6, z: -2 - 2.6 * Math.sin(riding.g.lower.angle) };
  check('人物随下桥转动而非留在原地', near(riding.pose.logical, expectedRide) && riding.s.position === 'lowerTip' && riding.s.q === 2);
  check('人物脚点贴合旋桥真实顶面', Math.abs(riding.pose.logical.y - riding.g.lower.surface.max[1]) < 1e-5 && near(riding.pose.logical, riding.pose.visual));
  check('上下桥实际朝相反方向联动', Math.abs(riding.g.lower.angle + riding.g.upper.angle) < 1e-5);
  report.geometry.push({ label: 'ring-rider', ...riding.g });
  await finishAction(page, 'rings', 1); await capture(page, 'ring-rider-settled'); await clickNode(page, 'lowerN');
  check('跨层接口在错误方向下仍然分离', await seamDistance(page, 'nPort', 'uwPort') > 15);
  await view(page, 1);
  check('换向后折影接口精确重合', await seamDistance(page, 'nPort', 'uwPort') < .75);
  await clickNode(page, 'uwOuter');
  const beforeClosedDoor = await snapshot(page);
  check('无石像供能时西门保持关闭', !beforeClosedDoor.powered && !beforeClosedDoor.gateOpen && !beforeClosedDoor.latched && !beforeClosedDoor.won);
  await clickNode(page, 'uwInner', { arrive: false }); await page.waitForTimeout(250);
  check('可见闭门阻断人物走入门内', (await snapshot(page)).position === 'uwOuter' && !(await snapshot(page)).moving);
  await capture(page, 'west-door-closed');
  await page.keyboard.press('z'); await idle(page);
  check('撤销一次跨接口行走恢复整个行走前的位置', (await snapshot(page)).position === 'lowerN' && (await snapshot(page)).view === 1);
  await page.locator('#undo-button').click(); await idle(page);
  check('再撤销恢复观察方向而保留人物位置', (await snapshot(page)).position === 'lowerN' && (await snapshot(page)).view === 0 && (await page.evaluate(() => window.cloudSteps.cameraInfo.view)) === 0);

  // Move the statue with the same real lift that carries the player.
  await clickNode(page, 'lowerTip'); await action(page, 'rings', 0); await clickNode(page, 'lowerLiftDock');
  await action(page, 'stone', 'lift');
  check('装载石像不会自动打开西门', (await snapshot(page)).stone === 'lift' && !(await snapshot(page)).gateOpen);
  await clickNode(page, 'lift'); await beginAction(page, 'lift', 1);
  await wait(page, () => { const a = window.cloudSteps; return a.snapshot().mechanism?.kind === 'lift' && a.actorPose.logical.y > 3.8 && a.actorPose.logical.y < 6.4; });
  const liftMid = await page.evaluate(() => ({ s: window.cloudSteps.snapshot(), pose: window.cloudSteps.actorPose, g: window.cloudSteps.mechanisms }));
  check('升降途中拓扑保留旧层，人物随实际台面上升', liftMid.s.position === 'lift' && liftMid.s.liftLevel === 0 && Math.abs(liftMid.pose.logical.y - liftMid.g.liftY) < 1e-5 && near(liftMid.pose.logical, liftMid.pose.visual));
  check('同乘石像停在人物通道侧面', liftMid.g.stoneBounds.min[0] > liftMid.pose.logical.x + .23);
  report.geometry.push({ label: 'lift-rider', ...liftMid.g });
  await page.locator('#help-button').click();
  const paused = await page.evaluate(() => ({ pose: window.cloudSteps.actorPose, mechanism: window.cloudSteps.snapshot().mechanism }));
  await page.waitForTimeout(650);
  check('帮助弹窗暂停载人升降', near(paused.pose.logical, (await page.evaluate(() => window.cloudSteps.actorPose)).logical) && (await snapshot(page)).mechanism?.kind === 'lift');
  await capture(page, 'lift-rider-help', { waitForSettled: false });
  await page.locator('#help-dialog .primary-button').click(); await finishAction(page, 'lift', 1);
  await clickNode(page, 'upperE'); await action(page, 'stone', 'arm'); await closePanel(page);
  check('石像进入上桥托盘但尚未压住接收器', (await snapshot(page)).stone === 'arm' && !(await snapshot(page)).powered);
  await capture(page, 'statue-upper');
  await clickNode(page, 'upperTip');
  const qBeforeLockedControl = (await snapshot(page)).q;
  const upperMarker = page.locator('button[data-kind="rings"]');
  if (await upperMarker.isDisabled()) {
    check('上桥保险销在扣门闩前禁用把手', true);
  } else {
    await upperMarker.click();
    if (await page.locator('#mechanism-panel').isVisible()) check('上桥保险销在扣门闩前禁用转动选项', await page.locator('#mechanism-panel [data-mechanism="rings"]').evaluateAll(buttons => buttons.length > 0 && buttons.every(button => button.disabled)));
    else check('上桥保险销拒绝提前操作', (await page.locator('#toast').textContent()).trim().length > 0);
  }
  check('未扣门闩时无法从上桥提前转向终点', (await snapshot(page)).q === qBeforeLockedControl && !(await snapshot(page)).latched && !(await snapshot(page)).won);
  await clickNode(page, 'lift'); await action(page, 'lift', 0); await clickNode(page, 'lowerTip');

  // The same orientation that opens the west door removes the lift's power.
  await action(page, 'rings', 1); await clickNode(page, 'lowerN');
  const supplied = await snapshot(page), suppliedGeometry = await page.evaluate(() => window.cloudSteps.mechanisms);
  check('石像随反向上桥压住接收器后西门才开启', supplied.stone === 'arm' && supplied.powered && supplied.gateOpen && suppliedGeometry.gateOpen && !supplied.latched);
  check('开门与摆放石像不会直接通关', !supplied.won);
  await view(page, 1); await clickNode(page, 'uwInner');
  check('实际跨过折影接口与开启的西门抵达门内', (await snapshot(page)).position === 'uwInner');
  await action(page, 'latch', true);
  const latched = await snapshot(page), latchedGeometry = await page.evaluate(() => window.cloudSteps.mechanisms);
  check('门内扣闩同时解除上桥保险并展开顶层踏板', latched.latched && latched.upperControlsUnlocked && !latchedGeometry.pinEngaged && latchedGeometry.finalWalkVisible);
  await capture(page, 'west-latched');
  await action(page, 'rings', 2);
  const powerRemoved = await snapshot(page);
  check('石像离开接收器后门闩仍保持通路', !powerRemoved.powered && powerRemoved.gateOpen && powerRemoved.latched && (await page.evaluate(() => window.cloudSteps.mechanisms)).gateOpen);
  await clickNode(page, 'upperTip'); await action(page, 'rings', 3); await clickNode(page, 'upperN');
  check('上桥承载人物抵达此前够不到的北侧高台', (await snapshot(page)).position === 'upperN' && Math.abs((await page.evaluate(() => window.cloudSteps.actorPose)).logical.y - 6.6) < 1e-5);
  check('登顶接口在未换向时保持分离', await seamDistance(page, 'unPort', 'crown') > 15);
  await view(page, 2);
  check('第三个观察方向接通登顶错视道路', await seamDistance(page, 'unPort', 'crown') < .75);
  await clickNode(page, 'crown1');
  check('到达最高层仍需实际走入光门', !(await snapshot(page)).won && (await snapshot(page)).position === 'crown1');
  await capture(page, 'crown-route');
  await clickNode(page, 'goal'); await page.locator('#win-dialog').waitFor({ state: 'visible' });
  check('实际走进最高层光门才完成旅程', (await snapshot(page)).won && (await snapshot(page)).position === 'goal');
  check('通关统计与实际探索动作一致', Number(await page.locator('#win-steps').textContent()) === (await snapshot(page)).steps && Number(await page.locator('#win-actions').textContent()) === (await snapshot(page)).actions);
  await capture(page, 'win');
  check('第一关真实通关写入独立完成记录', await page.evaluate(() => JSON.parse(localStorage.getItem('cloudsteps-progress-v1')).completed.includes(1)));
  check('第一关通关后显示前往第二关按钮', await page.locator('#next-level-link').isVisible());
  await page.locator('#next-level-link').click();
  await wait(page, () => window.cloudSteps?.ready && window.cloudSteps.chapter === 2);
  check('第一关通关按钮实际进入第二关', await page.title() === '云阶 · 潮汐回廊');
  await page.locator('#chapter-menu-button').click();
  check('进入第二关后仍保留第一关完成记录', (await page.locator('[data-chapter-link="1"] [data-chapter-status]').textContent()).includes('已完成'));
  check('全过程没有浏览器脚本或资源错误', report.errors.length === 0);
  report.passed = true; await context.close();
} catch (error) {
  report.passed = false; report.failure = error.stack; process.exitCode = 1; console.error(error.stack);
  if (activePage && !activePage.isClosed()) {
    await activePage.screenshot({ path: 'qa/tower-browser-failure.png', fullPage: true }).catch(() => {});
    try { report.failureState = await activePage.evaluate(() => ({ snapshot: window.cloudSteps?.snapshot(), camera: window.cloudSteps?.cameraInfo, actor: window.cloudSteps?.actorPose, geometry: window.cloudSteps?.mechanisms, panel: document.querySelector('#mechanism-panel')?.outerHTML, toast: document.querySelector('#toast')?.textContent })); } catch {}
  }
} finally {
  writeFileSync(new URL('tower-browser-report.json', qa), JSON.stringify(report, null, 2));
  console.log(JSON.stringify({ passed: report.passed, checks: report.checks.length, screenshots: report.screenshots.length, errors: report.errors }, null, 2));
  await browser.close();
}
