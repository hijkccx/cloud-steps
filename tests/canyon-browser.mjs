import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright-core';

const origin = (process.env.GAME_URL || 'http://127.0.0.1:4173/').replace(/\/?$/, '/');
const chrome = process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const sizes = process.env.CANYON_VIEWPORT ? [process.env.CANYON_VIEWPORT] : ['1440x900', '960x640'];
const report = { checks: [], errors: [], screenshots: [] };
mkdirSync('qa', { recursive: true });
const browser = await chromium.launch({ executablePath: chrome, headless: true,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-background-networking'] });
let size, page;

function check(label, pass) {
  assert.ok(pass, label);
  report.checks.push(`${size} ${label}`);
  console.log(`PASS ${size} ${label}`);
}

const wait = (fn, arg) => page.waitForFunction(fn, arg, { timeout: 35000 });
const ready = () => wait(() => window.cloudSteps?.ready === true);
const snapshot = () => page.evaluate(() => window.cloudSteps.snapshot());

async function settle() {
  await wait(() => {
    const game = window.cloudSteps;
    const state = game?.snapshot();
    return game?.ready && game.cameraInfo.settled && !state.moving && !state.mechanism;
  });
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
}

async function closePanel() {
  if (await page.locator('#mechanism-panel').isVisible()) await page.locator('#mechanism-close').click();
}

async function screenshot(name) {
  await page.mouse.move(3, 3);
  const path = `qa/canyon-${size}-${name}.png`;
  await page.screenshot({ path });
  report.screenshots.push(path);
}

async function walk(id) {
  await closePanel();
  await settle();
  const hit = await page.evaluate(id => {
    const point = window.cloudSteps.projectNode(id);
    return { point, scene: document.getElementById('scene').contains(document.elementFromPoint(point.x, point.y)) };
  }, id);
  check(`${id} 路面未被界面挡住`, hit.scene);
  await page.mouse.click(hit.point.x, hit.point.y);
  await wait(id => window.cloudSteps.snapshot().position === id, id);
  await settle();
}

async function openControl(kind, id) {
  await closePanel();
  await settle();
  await page.locator(`.mechanism-marker[data-kind="${kind}"]`).click({ timeout: 15000 });
  await page.locator('#mechanism-panel').waitFor({ state: 'visible' });
  await settle();
  check(`${kind} 只有旅人走到 ${id} 才打开面板`, (await snapshot()).position === id);
  check(`${kind} 的对话或机关面板不遮挡场景`, await page.evaluate(() => {
    const dialog = document.getElementById('mechanism-panel').getBoundingClientRect();
    const scene = document.getElementById('scene').getBoundingClientRect();
    return dialog.width > 0 && dialog.left >= 0 && dialog.right <= scene.left && dialog.bottom <= innerHeight;
  }));
}

async function ask(question) {
  const before = await snapshot();
  const reply = page.locator('#mechanism-description');
  const previous = await reply.textContent();
  const option = page.locator(`[data-dialogue="${question}"]`);
  await option.focus();
  await page.keyboard.press('Enter');
  const text = await reply.textContent();
  const after = await snapshot();
  check(`${question} 可用键盘提问并收到回答`, Boolean(text && text !== previous));
  check('交谈本身不会改变桥或踏板状态', after.moss === before.moss && after.horn === before.horn && !after.mechanism);
}

async function choose(kind, value, field = kind) {
  const choice = page.locator(`[data-mechanism="${kind}"][data-value="${value}"]`);
  check(`${kind} 的选项 ${value} 可实际操作`, await choice.isEnabled());
  const position = (await snapshot()).position;
  await choice.click();
  if ((kind === 'bell' || kind === 'echoBell') && size === '1440x900') {
    await wait(() => window.cloudSteps.mechanisms.creatures.moss.moving);
    check('钟响后场景里的苔团实际沿石径移动', await page.evaluate(position =>
      window.cloudSteps.mechanisms.creatures.moss.pad === null && window.cloudSteps.snapshot().position === position, position));
  }
  await wait(({ field, value }) => window.cloudSteps.snapshot()[field] === value, { field, value });
  await settle();
}

async function changeView(value, key) {
  await closePanel();
  const button = page.locator(`[data-view="${value}"]`);
  check(`固定平台允许切到观景方向 ${value}`, await button.isEnabled());
  if (key) await page.keyboard.press(key);
  else await button.click();
  await wait(value => window.cloudSteps.snapshot().view === value, value);
  await settle();
  check(`真实相机已切到方向 ${value}`, await page.evaluate(value => window.cloudSteps.cameraInfo.view === value, value));
}

const seamOpen = id => page.evaluate(id => window.cloudSteps.renderInfo.seams.find(seam => seam.id === id)?.active, id);

try {
  for (size of sizes) {
    const [width, height] = size.split('x').map(Number);
    const context = await browser.newContext({ viewport: { width, height }, reducedMotion: width === 960 ? 'reduce' : 'no-preference' });
    page = await context.newPage();
    page.on('pageerror', error => report.errors.push(`${size}: ${error.message}`));
    page.on('console', message => { if (message.type() === 'error') report.errors.push(`${size}: ${message.text()}`); });
    await page.goto(origin + 'fourth.html', { waitUntil: 'domcontentloaded' });
    await ready();
    check('第四关胜利页面含可用的下一关链接', await page.locator('#next-level-link').getAttribute('href') === './fifth.html');
    await page.locator('#chapter-menu-button').click();
    check('公开关卡菜单包含五关', await page.locator('[data-chapter-link]').count() === 5);
    await page.locator('[data-chapter-link="5"]').click();
    await page.waitForURL('**/fifth.html');
    await ready();
    check('从第四关实际进入第五关的 WebGL 场景', await page.evaluate(() => window.cloudSteps.chapter === 5 && window.cloudSteps.renderInfo.webgl));
    await page.locator('#start-button').click();
    await settle();
    const initial = await snapshot();
    check('旅人和两位怪物从各自的起点开始', initial.position === 'start' && initial.moss === 0 && initial.horn === 0 && !initial.won);
    await screenshot('entry');

    await openControl('moss', 'mossTalk');
    await ask('moss-short-bridge');
    await screenshot('moss-dialogue');
    await choose('moss', 1);
    check('苔团亲自到下踏板并伸出真实短桥', await page.evaluate(() => {
      const { creatures, slabs } = window.cloudSteps.mechanisms;
      return creatures.moss.pad === 1 && slabs.entrySpan.open;
    }));
    await changeView(1, 'e');
    await openControl('horn', 'hornTalk');
    await ask('horn-bells');
    await choose('horn', 1);
    check('岩角站上回声支点，等待苔团到另一块踏板', (await snapshot()).moss === 1 && await page.evaluate(() => {
      const { creatures, slabs } = window.cloudSteps.mechanisms;
      return creatures.horn.pad === 1 && !slabs.echoSpan.open && !slabs.hornSpan.open;
    }));

    await walk('bellWheel');
    await openControl('bell', 'bellWheel');
    check('前钟只能调度苔团到下踏板或回声踏板', await page.locator('[data-mechanism="bell"][data-value="2"]').count() === 0);
    await choose('bell', 3, 'moss');
    check('两位怪物到位后实际伸出回声塔去路', await page.evaluate(() => {
      const { creatures, slabs } = window.cloudSteps.mechanisms;
      return creatures.moss.pad === 3 && !slabs.entrySpan.open && slabs.echoSpan.open && !slabs.hornSpan.open;
    }));
    check('回声塔去路仍需要正确的观察角度', !(await seamOpen('echoSeam')));
    await changeView(0);
    check('实际回声塔桥口已对齐', await seamOpen('echoSeam'));
    await screenshot('echo-outbound');

    if (size === '1440x900') {
      await openControl('echoBell', 'echoBellWheel');
      await choose('echoBell', 2, 'moss');
      check('提前调度后塔上仍能操作，去路收回时回程还未打开', await page.evaluate(() => {
        const { slabs } = window.cloudSteps.mechanisms;
        return !slabs.echoSpan.open && !slabs.counterweightSpan.open && window.cloudSteps.snapshot().position === 'echoBellWheel';
      }));
      await openControl('counterweight', 'echoCounter');
      check('拉索受力时配重扣无法插入，玩家看到恢复线索', await page.getByRole('button', { name: /扣住配重.*拉索已经绷紧/ }).isDisabled());
      await openControl('echoBell', 'echoBellWheel');
      await choose('echoBell', 3, 'moss');
      check('塔上还可以召回苔团，重新接出原路', await seamOpen('echoSeam'));
    }

    await openControl('counterweight', 'echoCounter');
    await choose('counterweight', 1);
    await openControl('echoBell', 'echoBellWheel');
    await choose('echoBell', 2, 'moss');
    check('调度到高踏板后撤掉去路，启用独立回程桥', await page.evaluate(() => {
      const { creatures, slabs } = window.cloudSteps.mechanisms;
      return creatures.moss.pad === 2 && !slabs.echoSpan.open && slabs.counterweightSpan.open && slabs.mossSpan.open && !slabs.hornSpan.open;
    }));
    await page.keyboard.press('z');
    await wait(() => window.cloudSteps.snapshot().moss === 3);
    await settle();
    check('撤销塔钟恢复去路与苔团站位，旅人仍在塔上', (await snapshot()).position === 'echoBellWheel' && await seamOpen('echoSeam'));
    await openControl('echoBell', 'echoBellWheel');
    await choose('echoBell', 2, 'moss');
    await changeView(1);
    check('回程桥需要另一个观察角度', await seamOpen('returnSeam'));
    await screenshot('echo-return');

    await openControl('horn', 'hornTalk');
    await choose('horn', 2);
    check('从回声塔回来后岩角换到终桥支点，两段桥才同时伸出', await page.evaluate(() => {
      const { creatures, slabs } = window.cloudSteps.mechanisms;
      return creatures.horn.pad === 2 && slabs.hornSpan.open && slabs.mossSpan.open;
    }));
    await changeView(2);
    check('两位怪物到位后仍需要旅人走到终点', !(await snapshot()).won && await page.locator('#win-dialog').isHidden());
    await screenshot('joined-bridge');
    await walk('goal');
    await page.locator('#win-dialog').waitFor({ state: 'visible' });
    check('实际沿接通道路走进光门才完成第五关', (await snapshot()).won);
    check('真实通关标记写入本地进度', await page.evaluate(() => JSON.parse(localStorage.getItem('cloudsteps-progress-v1')).completed.includes(5)));
    await screenshot('win');
    await page.locator('#stay-button').click();
    await page.locator('#chapter-menu-button').click();
    await page.locator('[data-chapter-link="4"]').click();
    await page.waitForURL('**/fourth.html');
    await ready();
    await page.locator('#chapter-menu-button').click();
    check('返回第四关后仍显示第五关完成', (await page.locator('[data-chapter-link="5"] [data-chapter-status]').textContent()).includes('已完成'));
    await context.close();
  }
  check('浏览器无脚本和加载错误', report.errors.length === 0);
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
  const suffix = process.env.CANYON_VIEWPORT ? `-${process.env.CANYON_VIEWPORT}` : '';
  writeFileSync(`qa/canyon-browser-report${suffix}.json`, JSON.stringify(report, null, 2));
  console.log(JSON.stringify({ passed: report.passed, checks: report.checks.length, errors: report.errors }));
}
