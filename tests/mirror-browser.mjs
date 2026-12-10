import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright-core';

const origin = (process.env.GAME_URL || 'http://127.0.0.1:4173/').replace(/\/?$/, '/');
const chrome = process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const sizes = process.env.MIRROR_VIEWPORT ? [process.env.MIRROR_VIEWPORT] : ['1440x900', '960x640'];
const report = { checks: [], errors: [], screenshots: [] };
mkdirSync('qa', { recursive: true });
const browser = await chromium.launch({ executablePath: chrome, headless: true,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-background-networking'] });
let page, size;

function check(label, condition) {
  assert.ok(condition, label);
  report.checks.push(`${size} ${label}`);
  console.log(`PASS ${size} ${label}`);
}

const wait = (fn, arg) => page.waitForFunction(fn, arg, { timeout: 35000 });
const ready = () => wait(() => window.cloudSteps?.ready === true);
const snapshot = () => page.evaluate(() => window.cloudSteps.snapshot());

async function settle() {
  await wait(() => {
    const api = window.cloudSteps;
    const state = api?.snapshot();
    return api?.ready && api.cameraInfo.settled && !state.moving && !state.mechanism;
  });
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
}

async function closeControl() {
  if (await page.locator('#mechanism-panel').isVisible()) await page.locator('#mechanism-close').click();
}

async function walk(id) {
  await closeControl();
  await settle();
  const hit = await page.evaluate(id => {
    const point = window.cloudSteps.projectNode(id);
    return { point, onScene: document.getElementById('scene').contains(document.elementFromPoint(point.x, point.y)) };
  }, id);
  check(`${id} 的路面可点击`, hit.onScene);
  await page.mouse.click(hit.point.x, hit.point.y);
  await wait(id => window.cloudSteps.snapshot().position === id, id);
  await settle();
}

async function useControl(kind, value, location) {
  await closeControl();
  await settle();
  await page.locator(`button[data-kind="${kind}"]`).click({ timeout: 15000 });
  const button = page.locator(`[data-mechanism="${kind}"][data-value="${value}"]`);
  await button.waitFor({ state: 'visible' });
  check(`${kind} 在真实控制点 ${location} 可操作`, (await snapshot()).position === location && await button.isEnabled());
  await button.click();
  await wait(({ kind, value }) => window.cloudSteps.snapshot()[kind] === value, { kind, value });
  await settle();
}

async function changeView(value, key) {
  await closeControl();
  const control = page.locator(`[data-view="${value}"]`);
  check(`固定平台可以切换到视角 ${value}`, await control.isEnabled());
  if (key) await page.keyboard.press(key);
  else await control.click();
  await wait(value => window.cloudSteps.snapshot().view === value, value);
  await settle();
  check(`相机已实际切到视角 ${value}`, await page.evaluate(value => window.cloudSteps.cameraInfo.view === value, value));
}

async function screenshot(name) {
  await page.mouse.move(3, 3);
  const path = `qa/mirror-${size}-${name}.png`;
  await page.screenshot({ path });
  report.screenshots.push(path);
}

try {
  for (size of sizes) {
    const [width, height] = size.split('x').map(Number);
    const context = await browser.newContext({ viewport: { width, height }, reducedMotion: width === 960 ? 'reduce' : 'no-preference' });
    page = await context.newPage();
    page.on('pageerror', error => report.errors.push(`${size}: ${error.message}`));
    page.on('console', message => { if (message.type() === 'error') report.errors.push(`${size}: ${message.text()}`); });
    await page.goto(origin + 'third.html', { waitUntil: 'domcontentloaded' });
    await ready();
    check('第三关胜利界面有下一关链接', await page.locator('#next-level-link').getAttribute('href') === './fourth.html');
    await page.locator('#chapter-menu-button').click();
    check('旧存档入口也显示五关', (await page.locator('#chapter-progress').textContent()).includes('/ 5'));
    await page.locator('[data-chapter-link="4"]').click();
    await page.waitForURL('**/fourth.html');
    await ready();
    check('从菜单实际进入第四关 WebGL', await page.evaluate(() => window.cloudSteps.chapter === 4 && window.cloudSteps.renderInfo.webgl));
    await page.locator('#start-button').click();
    await settle();
    const initial = await snapshot();
    check('进入时处于入口且没有留影或通关记录', initial.position === 'start' && initial.shadow === 0 && !initial.won &&
      await page.evaluate(() => !window.cloudSteps.mechanisms.shadow.visible));
    await screenshot('entry');

    await walk('moonPad');
    await useControl('shadow', 1, 'moonPad');
    check('留影后尚未过桥时保留入口引导', (await page.locator('#objective-title').textContent()).includes('下庭'));
    await changeView(1, 'e');
    await walk('centerWheel');
    check('旅人离开后月纹踏板仍有一道影子和实际伸出的入口短桥', (await snapshot()).shadow === 1 && await page.evaluate(() => {
      const scene = window.cloudSteps.mechanisms;
      return scene.shadow.visible && scene.shadow.pad === 'moonPad' && scene.slabs.moonSlab.open;
    }));
    await useControl('mirror', 1, 'centerWheel');
    await walk('sunPad');
    const before = await snapshot();
    check('到日纹踏板时还没有通关', before.shadow === 1 && before.mirror === 1 && !before.won);
    await useControl('shadow', 2, 'sunPad');
    check('换影原地完成并将唯一影子转至日纹', (await snapshot()).position === 'sunPad' && (await snapshot()).shadow === 2);
    check('换影使实物旧桥收回、新桥伸出', await page.evaluate(() => {
      const scene = window.cloudSteps.mechanisms;
      return scene.shadow.visible && scene.shadow.pad === 'sunPad' && !scene.slabs.moonSlab.open &&
        !scene.slabs.sunApron.open && scene.slabs.highSlab.open;
    }));
    await closeControl();
    await page.keyboard.press('z');
    await wait(() => window.cloudSteps.snapshot().shadow === 1);
    await settle();
    check('撤销换影保留旅人脚下的固定平台并还原实物桥', (await snapshot()).position === 'sunPad' &&
      await page.evaluate(() => window.cloudSteps.mechanisms.slabs.sunApron.open));
    await useControl('shadow', 2, 'sunPad');
    await changeView(2);
    await screenshot('sun-transfer');
    await walk('highWheel');
    await useControl('mirror', 2, 'highWheel');
    await changeView(0);
    check('最终机关和视角就位后光门亮起，仍需实际走进去', !(await snapshot()).won && await page.locator('#win-dialog').isHidden() &&
      await page.evaluate(() => window.cloudSteps.mechanisms.goalLit));
    await screenshot('aligned-exit');
    await walk('goal');
    await page.locator('#win-dialog').waitFor({ state: 'visible' });
    check('实际抵达光门才能完成第四关', (await snapshot()).won);
    check('第四关通关后能进入第五关', await page.locator('#next-level-link').isVisible() && await page.locator('#next-level-link').getAttribute('href') === './fifth.html');
    check('真实完成记录写入浏览器', await page.evaluate(() => JSON.parse(localStorage.getItem('cloudsteps-progress-v1')).completed.includes(4)));
    await screenshot('win');
    await page.locator('#stay-button').click();
    await page.locator('#chapter-menu-button').click();
    await page.locator('[data-chapter-link="1"]').click();
    await page.waitForURL('**/index.html');
    await ready();
    await page.locator('#chapter-menu-button').click();
    check('返回第一关后菜单仍显示第四关完成', (await page.locator('[data-chapter-link="4"] [data-chapter-status]').textContent()).includes('已完成'));
    await context.close();
  }
  check('所有窗口都无脚本和资源错误', report.errors.length === 0);
  report.passed = true;
} catch (error) {
  report.passed = false;
  report.failure = error.stack;
  if (page && !page.isClosed()) {
    report.state = await snapshot().catch(() => null);
    await screenshot('failure').catch(() => {});
  }
  console.error(error.stack);
  process.exitCode = 1;
} finally {
  await browser.close();
  const suffix = process.env.MIRROR_VIEWPORT ? `-${process.env.MIRROR_VIEWPORT}` : '';
  writeFileSync(`qa/mirror-browser-report${suffix}.json`, JSON.stringify(report, null, 2));
  console.log(JSON.stringify({ passed: report.passed, checks: report.checks.length, errors: report.errors }));
}
