import * as THREE from './vendor/three.module.js';
import {
  CANYON, CanyonState, activeEdges, controlCandidates, findPath,
  nodeFace, nodePosition, nodeUp, seamIsOpen,
} from './canyon-state.js';
import { buildCanyonScene } from './canyon-scene.js';
import { createSceneKit, createTraveller } from './scene-kit.js';
import { AudioEngine } from './audio.js';

const byId = id => document.getElementById(id);
const viewport = byId('scene');
const panel = byId('mechanism-panel');
const hint = byId('hint-text');
const winDialog = byId('win-dialog');
const helpDialog = byId('help-dialog');
const views = [...document.querySelectorAll('[data-view]')];
const state = new CanyonState();
const scene = new THREE.Scene();
const kit = createSceneKit(THREE, scene, { pale: 0xf4dfc2, mint: 0xc79471, brass: 0xd7a167 });
const audio = new AudioEngine();
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const rectOfScene = () => viewport.getBoundingClientRect();
const vector = point => new THREE.Vector3(point.x, point.y, point.z);
const at = id => vector(nodePosition(id, state));
const axisAt = view => vector(CANYON.views[view].axis).normalize();
const smooth = t => t * t * (3 - 2 * t);
const up = new THREE.Vector3(0, 1, 0);
const forward = new THREE.Vector3(0, 0, 1);
const localPlaneUp = new THREE.Vector3(0, 0, 1);
const feet = new THREE.Vector3();
const depthOffset = new THREE.Vector3();
const cameraAxis = axisAt(state.view);
const cameraTarget = vector(CANYON.camera.target);
const raycaster = new THREE.Raycaster();
const markers = new Map();
const pairKey = (a, b) => [a, b].sort().join('|');
const seamPairs = new Set(CANYON.illusions.map(({ a, b }) => pairKey(a, b)));

let renderer, camera, environment, character, contactShadow, halo;
let ready = false, height = CANYON.camera.height, framing = 'main', follow = true, cameraMove = null;
let selected = null, nextControl = null, walk = null, motion = null, roads = [];
let markerLayoutDirty = true, time = 0, elapsed = 0, lastFrame = 0, toastTimer;
let stageName = '', hintLevel = 0;

const entranceNodes = new Set(['start', 'mossTalk', 'entryBank', 'entryNear']);
const finalSeam = CANYON.illusions.at(-1);
const controlKinds = ['moss', 'horn', 'bell'];
const durations = { moss: 2, horn: 1.36, bell: 3.85, view: .76 };
const conversations = {
  moss: {
    species: '青苔怪',
    greeting: state => state.moss === 0 ? '正好，我叫苔团。低处那块踏板光靠风可压不下去。你要过桥吗？' :
      '我还压着踏板呢。你要是走远了，双音钟的声音也能传到我这里。',
    questions: [
      { id: 'moss-short-bridge', prompt: '怎么过第一段桥？',
        reply: '我一踩上低处踏板，叶纹短桥就会伸出。从Ⅱ「望谷」看，两个叶纹桥口能拼到一起。' },
      { id: 'moss-bells', prompt: '远处的钟是做什么的？',
        reply: '低音叫我留在谷底，高音叫我沿小路上去。要是我上去了，谷底的桥就会收回。' },
    ],
  },
  horn: {
    species: '岩角怪',
    greeting: state => state.horn === 0 ? '苔团把你送到这儿了？上面的桥分两段，我够重，能压住近侧那块岩台。' :
      '我这头已经撑住了。钟纹桥的另外一半，还得看苔团站在哪儿。',
    questions: [
      { id: 'horn-bells', prompt: '钟声怎么用？',
        reply: '到右边的双音钟旁敲高音，苔团就会去高处踏板，撑起对面的半桥。想回谷底时，可以敲低音。' },
      { id: 'horn-upper-bridge', prompt: '两段桥怎么接上？',
        reply: '桥的两段位置不同。等两边都伸出来，在固定台上换到Ⅲ「看高台」，找拼成一对的钟纹。' },
    ],
  },
};
const stages = {
  entrance: {
    title: '走近峡谷的居民',
    detail: '入口的石台边有一只青苔怪。',
    hints: [
      '点击「苔团」标记，旅人会沿路走到它身边。',
      '问苔团怎么过第一段桥，或者请它去附近的踏板帮忙。',
    ],
  },
  crossing: {
    title: '越过谷口的断桥',
    detail: '低处的踏板已经压住，留意两端的叶纹。',
    hints: [
      '在苔团旁切换观察方向，看看哪边的叶纹能拼成一对。',
      '选择Ⅱ「望谷」，然后点击接缝对面的道路。',
    ],
  },
  resident: {
    title: '走上石坡找岩角',
    detail: '上层桥的两端各连着一块踏板。',
    hints: [
      '沿石坡走上高台，见到岩角后可以问它桥的事。',
      '请岩角压住重踏板，它能让靠近你的一段桥伸出。',
    ],
  },
  bell: {
    title: '让对面的半桥伸出',
    detail: '双音钟能把信号传给走在远处的苔团。',
    hints: [
      '岩角知道两种钟声分别通往哪里。',
      '在双音钟敲高音。苔团会沿自己的小路去高处踏板，峡谷上方的另一段桥会伸出。',
    ],
  },
  exit: {
    title: '对齐桥口，走进光门',
    detail: '两块踏板都压住了，找找成对的钟纹。',
    hints: [
      '两段桥共有一种纹样，在不同方向上看看它们的边怎样接。',
      '选择Ⅲ「看高台」。钟纹桥口对齐后，沿桥走进亮起的光门。',
    ],
  },
  won: {
    title: '已穿过峡谷光门',
    detail: '苔团和岩角还在各自的踏板上。',
    hints: ['可在关卡菜单里回到其他地方。'],
  },
};

function currentStage() {
  if (state.won) return 'won';
  if (entranceNodes.has(state.position)) return state.moss ? 'crossing' : 'entrance';
  if (!state.horn) return 'resident';
  return state.moss === 2 ? 'exit' : 'bell';
}

function busy() {
  return Boolean(walk || motion || cameraMove || helpDialog.open || winDialog.open);
}

function projected(point) {
  const { left, top, width, height: pixels } = rectOfScene();
  const p = point.clone().project(camera);
  return { x: left + (p.x + 1) * width / 2, y: top + (1 - p.y) * pixels / 2, depth: p.z };
}

function updateCamera() {
  camera.position.copy(cameraTarget).addScaledVector(cameraAxis, 38);
  camera.lookAt(cameraTarget);
  camera.updateMatrixWorld();
  markerLayoutDirty = true;
}

function setLens() {
  const { width, height: pixels } = rectOfScene();
  if (!width || !pixels) return;
  const aspect = width / pixels;
  camera.top = Math.max(height, (CANYON.camera.minWidth ?? 18) / aspect) / 2;
  camera.bottom = -camera.top;
  camera.right = camera.top * aspect;
  camera.left = -camera.right;
  camera.updateProjectionMatrix();
  markerLayoutDirty = true;
}

function resize() {
  const { width, height: pixels } = rectOfScene();
  if (!width || !pixels) return;
  renderer.setSize(width, pixels, false);
  setLens();
}

function frameScene(mode, instant = false) {
  framing = mode;
  const target = vector(CANYON.camera.target);
  const scale = mode === 'overview' ? CANYON.camera.overviewHeight : CANYON.camera.height;
  if (mode === 'follow') {
    const p = at(state.position).project(camera);
    if (Math.abs(p.x) > .69 || Math.abs(p.y) > .65) target.lerp(at(state.position), .34);
  }
  if (instant) {
    cameraMove = null;
    cameraTarget.copy(target);
    height = scale;
    updateCamera();
    setLens();
  } else {
    cameraMove = { from: cameraTarget.clone(), target, fromHeight: height, scale, elapsed: 0 };
  }
}

function seamActive(seam) {
  return !motion && seamIsOpen(seam, state);
}

function opticalOffset(point) {
  for (const seam of CANYON.illusions) {
    if (!seamActive(seam)) continue;
    const a = at(seam.a);
    const b = at(seam.b);
    const closerIsA = a.clone().sub(b).dot(cameraAxis) > 0;
    const near = closerIsA ? a : b, far = closerIsA ? b : a;
    const distance = point.distanceTo(far);
    if (distance < .65) return near.sub(far).multiplyScalar(smooth(1 - distance / .65));
  }
  return new THREE.Vector3();
}

function placeTraveller() {
  depthOffset.copy(opticalOffset(feet));
  character.position.copy(feet).add(depthOffset);
  character.rotation.y = Math.atan2(forward.x, forward.z);
  const roadNormal = walk?.segment?.normal ?? up;
  contactShadow.quaternion.setFromUnitVectors(localPlaneUp, roadNormal);
  contactShadow.position.copy(character.position).addScaledVector(roadNormal, .012);
}

function refreshRoads() {
  roads = activeEdges(state).flatMap(([a, b]) => {
    if (seamPairs.has(pairKey(a, b))) return [];
    const start = at(a);
    const tangent = at(b).sub(start);
    const side = new THREE.Vector3().crossVectors(tangent, up).normalize();
    if (!side.lengthSq()) return [];
    const normal = new THREE.Vector3().crossVectors(side, tangent).normalize();
    return [{ a, b, start, tangent, side, normal }];
  });
}

function setPointerRay(event) {
  const { left, top, width, height: pixels } = rectOfScene();
  const click = new THREE.Vector2(event.clientX, event.clientY);
  const pointer = new THREE.Vector2(2 * (click.x - left) / width - 1, 1 - 2 * (click.y - top) / pixels);
  raycaster.setFromCamera(pointer, camera);
  return click;
}

function pickResident() {
  const frontRoad = raycaster.intersectObjects(environment.walkableMeshes, false)[0]?.distance ?? Infinity;
  let nearest = null;
  for (const [kind, { group }] of Object.entries(environment.geometry.creatures)) {
    const hit = raycaster.intersectObject(group, true)[0];
    if (hit && hit.distance < frontRoad && (!nearest || hit.distance < nearest.distance) && controlChoice(kind)) {
      nearest = { kind, distance: hit.distance };
    }
  }
  return nearest?.kind;
}

function pickRoad(click) {
  const nodes = Object.keys(CANYON.nodes).flatMap(id => {
    const point = projected(at(id));
    const pixels = Math.hypot(point.x - click.x, point.y - click.y);
    return pixels < 14 ? [{ id, pixels, depth: point.depth }] : [];
  }).sort((a, b) => a.pixels - b.pixels || a.depth - b.depth);
  let target = null;
  if (nodes[0]?.pixels < 7) {
    const close = nodes.filter(node => node.pixels <= nodes[0].pixels + 1.5);
    target = close.find(node => findPath(state.position, node.id, state))?.id ?? close[0].id;
  } else {
    const ray = raycaster.ray;
    const hits = [];
    for (const { a, b, start, tangent, side, normal } of roads) {
      const divisor = ray.direction.dot(normal);
      if (Math.abs(divisor) < .02) continue;
      const distance = start.clone().sub(ray.origin).dot(normal) / divisor;
      if (distance < 0) continue;
      const delta = ray.at(distance, new THREE.Vector3()).sub(start);
      const t = delta.dot(tangent) / tangent.lengthSq();
      if (t >= 0 && t <= 1 && Math.abs(delta.dot(side)) <= CANYON.width / 2) {
        hits.push({ id: t < .5 ? a : b, distance });
      }
    }
    hits.sort((a, b) => a.distance - b.distance);
    target = hits[0]?.id ?? nodes[0]?.id;
  }
  // At a joined silhouette, treat a second click at the traveller's own edge as crossing it.
  if (target) {
    const seam = CANYON.illusions.find(seam =>
      seamActive(seam) && (seam.a === target || seam.b === target));
    if (seam && (state.position === seam.a || state.position === seam.b)) {
      return state.position === seam.a ? seam.b : seam.a;
    }
  }
  return target;
}

function toast(message) {
  if (!message) return;
  clearTimeout(toastTimer);
  const label = byId('toast');
  label.textContent = message;
  label.classList.add('visible');
  toastTimer = setTimeout(() => label.classList.remove('visible'), 3600);
}

function controlChoice(kind) {
  let best = null;
  for (const id of controlCandidates(kind, state)) {
    const path = findPath(state.position, id, state);
    if (path && (!best || path.length < best.length)) best = path;
  }
  return best?.at(-1);
}

function makeMarkers() {
  for (const kind of controlKinds) {
    const spec = CANYON.actions[kind];
    const line = document.createElement('span');
    line.className = 'canyon-marker-leader';
    line.setAttribute('aria-hidden', 'true');
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'mechanism-marker';
    button.dataset.kind = kind;
    button.setAttribute('aria-label', conversations[kind] ? '走近并和' + spec.label + '交谈' : '走近并操作' + spec.label);
    const symbol = document.createElement('span');
    symbol.className = 'marker-symbol';
    symbol.setAttribute('aria-hidden', 'true');
    symbol.textContent = spec.icon;
    const label = document.createElement('span');
    label.className = 'marker-label';
    label.textContent = spec.label;
    button.append(symbol, label);
    button.addEventListener('click', () => requestControl(kind));
    line.hidden = button.hidden = true;
    byId('mechanism-markers').append(line, button);
    markers.set(kind, { button, line });
  }
}

const offsets = [[58, -39], [-58, -39], [60, 34], [-60, 34], [0, -66], [0, 62]];
for (const r of [100, 140, 188]) {
  for (let n = 0; n < 12; n++) {
    const angle = n * Math.PI / 6;
    offsets.push([r * Math.cos(angle), r * Math.sin(angle)]);
  }
}

function layoutMarkers() {
  if (!markerLayoutDirty) return;
  markerLayoutDirty = false;
  const rect = rectOfScene();
  const avoid = panel.hidden ? null : panel.getBoundingClientRect();
  const nodes = Object.keys(CANYON.nodes).map(id => projected(at(id)));
  const occupied = [];
  for (const [kind, { button, line }] of markers) {
    button.hidden = line.hidden = true;
    if (!state.started || state.won || busy()) continue;
    const id = controlChoice(kind);
    if (!id) continue;
    button.dataset.controlNode = id;
    const anchor = projected(at(id).addScaledVector(up, .32));
    if (anchor.x < rect.left || anchor.x > rect.right || anchor.y < rect.top || anchor.y > rect.bottom) continue;
    const halfWidth = 48, halfHeight = 19;
    for (const [dx, dy] of offsets) {
      const x = anchor.x + dx, y = anchor.y + dy;
      if (x - halfWidth < rect.left || x + halfWidth > rect.right ||
          y - halfHeight < rect.top || y + halfHeight > rect.bottom) continue;
      if (avoid && x + halfWidth > avoid.left && x - halfWidth < avoid.right &&
          y + halfHeight > avoid.top && y - halfHeight < avoid.bottom) continue;
      if (nodes.some(p => Math.abs(x - p.x) < halfWidth + 7 && Math.abs(y - p.y) < halfHeight + 8)) continue;
      if (occupied.some(p => Math.abs(x - p.x) < 2 * halfWidth + 5 && Math.abs(y - p.y) < 2 * halfHeight + 5)) continue;
      occupied.push({ x, y });
      button.hidden = line.hidden = false;
      button.style.left = x + 'px';
      button.style.top = y + 'px';
      button.classList.toggle('active', selected === kind);
      line.style.left = anchor.x + 'px';
      line.style.top = anchor.y + 'px';
      line.style.width = Math.hypot(dx, dy) + 'px';
      line.style.transform = 'rotate(' + Math.atan2(dy, dx) + 'rad)';
      break;
    }
  }
}

function closeControl() {
  selected = null;
  panel.hidden = true;
  markerLayoutDirty = true;
}

function showDialogue(kind) {
  const dialogue = conversations[kind];
  const questionGroup = byId('dialogue-questions');
  const reply = byId('mechanism-description');
  const label = byId('interaction-label');
  if (!dialogue) {
    delete panel.dataset.conversation;
    label.textContent = '峡谷机关';
    questionGroup.hidden = true;
    questionGroup.replaceChildren();
    return;
  }
  panel.dataset.conversation = kind;
  label.textContent = '对话 · ' + dialogue.species;
  reply.textContent = dialogue.greeting(state);
  const choices = dialogue.questions.map(({ id, prompt, reply: answer }) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.dialogue = id;
    button.textContent = prompt;
    button.setAttribute('aria-pressed', 'false');
    button.addEventListener('click', () => {
      for (const choice of questionGroup.children) choice.setAttribute('aria-pressed', String(choice === button));
      reply.textContent = answer;
      audio.play('tap');
      markerLayoutDirty = true;
    });
    return button;
  });
  questionGroup.replaceChildren(...choices);
  questionGroup.hidden = false;
}

function showControl(kind) {
  selected = kind;
  const spec = CANYON.actions[kind];
  byId('mechanism-title').textContent = spec.label;
  byId('mechanism-description').textContent = spec.description;
  showDialogue(kind);
  const options = spec.options.map(({ value, label, detail }) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.mechanism = kind;
    button.dataset.value = String(value);
    button.setAttribute('aria-pressed', String(state[kind === 'bell' ? 'moss' : kind] === value));
    const title = document.createElement('strong');
    const caption = document.createElement('small');
    const error = state.actionError(kind, value);
    button.disabled = Boolean(error);
    title.textContent = label;
    caption.textContent = error || detail;
    button.append(title, caption);
    button.addEventListener('click', () => operate(kind, value));
    return button;
  });
  byId('mechanism-options').replaceChildren(...options);
  panel.hidden = false;
  const initialFocus = byId('dialogue-questions').querySelector('button') ??
    options.find(button => !button.disabled) ?? byId('mechanism-close');
  initialFocus.focus({ preventScroll: true });
  markerLayoutDirty = true;
}

function requestControl(kind) {
  if (busy() || !state.started || state.won) return;
  const target = controlChoice(kind);
  if (!target) return;
  if (target === state.position) {
    showControl(kind);
  } else {
    closeControl();
    nextControl = kind;
    moveTo(target, true);
  }
}

function operate(kind, value) {
  if (!ready || busy()) return;
  const before = state.snapshot();
  if (!state.beginAction(kind, value)) {
    toast(state.lastError);
    audio.play('deny');
    return;
  }
  closeControl();
  clearTimeout(toastTimer);
  byId('toast').classList.remove('visible');
  motion = {
    kind, from: before, to: value, elapsed: 0, progress: 0,
    duration: reducedMotion ? (kind === 'bell' ? .8 : .35) : durations[kind],
  };
  if (kind === 'view') {
    motion.axis = cameraAxis.clone();
    motion.arc = new THREE.Quaternion().setFromUnitVectors(cameraAxis, axisAt(value));
  }
  halo.visible = false;
  if (kind === 'moss') toast('苔团  我去低处踏板，你在这里等桥伸出来。');
  if (kind === 'horn') toast(value ? '岩角  我去压住岩台，撑住这一半。' : '岩角  好，我先回来。');
  if (kind === 'bell') {
    toast(value === 1 ? '低音响起，苔团走向低处踏板。' : '高音响起，苔团走向高处踏板。');
    audio.play(value === 1 ? 'bell-low' : 'bell-high');
  } else {
    audio.play('tap');
  }
  refresh();
}

function moveTo(target, fromControl = false) {
  if (!target || busy() || state.won) return;
  if (!fromControl) {
    nextControl = null;
    closeControl();
  }
  const path = state.planMove(target);
  if (!path) {
    nextControl = null;
    toast(state.lastError);
    audio.play('deny');
    return;
  }
  if (path.length < 2) return;
  const landing = at(target);
  halo.position.copy(landing).add(opticalOffset(landing)).addScaledVector(vector(nodeUp(target, state)), .024);
  halo.visible = true;
  walk = { queue: path.slice(1), segment: null, elapsed: 0 };
  nextSegment();
  if (walk) refresh();
}

function nextSegment() {
  while (walk.queue.length) {
    const target = walk.queue.shift();
    const origin = state.position;
    const end = at(target);
    if (seamPairs.has(pairKey(origin, target))) {
      feet.copy(end);
      state.arrive(target);
      continue;
    }
    const start = at(origin);
    const road = roads.find(({ a, b }) => pairKey(a, b) === pairKey(origin, target));
    walk.elapsed = 0;
    walk.segment = { start, end, target, normal: road?.normal, duration: Math.max(.12, start.distanceTo(end) / 3.55) };
    forward.copy(end).sub(start);
    return;
  }
  walk = null;
  character.userData.legs.forEach(leg => { leg.rotation.x = 0; });
  if (nextControl) {
    showControl(nextControl);
    nextControl = null;
  }
  if (state.won) {
    halo.visible = false;
    showWin();
  } else if (follow) {
    const p = feet.clone().project(camera);
    if (Math.abs(p.x) > .8 || Math.abs(p.y) > .77) frameScene('follow');
  }
  refresh();
}

function refresh() {
  const snapshot = state.snapshot();
  const stage = currentStage();
  if (stage !== stageName) {
    stageName = stage;
    hintLevel = 0;
    hint.hidden = true;
    byId('hint-button').setAttribute('aria-expanded', 'false');
  }
  byId('objective-title').textContent = stages[stage].title;
  byId('objective-detail').textContent = stages[stage].detail;
  byId('moss-status').textContent = motion?.kind === 'moss' || motion?.kind === 'bell' ? '正在走动' :
    ['在入口', '压着低处踏板', '压着高处踏板'][state.moss];
  byId('horn-status').textContent = motion?.kind === 'horn' ? '正在走动' : state.horn ? '压着岩台' : '在石台旁';
  byId('gate-status').textContent = seamActive(finalSeam) ? '已接通' :
    state.moss === 2 && state.horn && !motion ? '两段已伸出' : '尚未接通';
  byId('undo-button').disabled = !snapshot.canUndo || busy();
  for (const button of views) {
    const view = Number(button.dataset.view);
    button.setAttribute('aria-pressed', String(view === state.view));
    button.disabled = busy() || !state.canAction('view', view);
  }
  byId('overview-button').setAttribute('aria-pressed', String(framing === 'overview'));
  byId('camera-follow').setAttribute('aria-pressed', String(follow));
  const seam = CANYON.illusions.find(seamActive);
  byId('connection-status').classList.toggle('connected', Boolean(seam));
  byId('connection-text').textContent = seam ? seam.label + '已对齐' : '观察同纹桥口';
  byId('instruction').textContent = state.won ? '第五关完成' :
    motion?.kind === 'moss' || motion?.kind === 'bell' ? '苔团沿自己的石径走向踏板' :
    motion?.kind === 'horn' ? '岩角沿高台走动' :
    motion?.kind === 'view' ? '正在切换观察方向' :
    walk ? '旅人沿接通的道路行走' : '点击道路行走，点击居民走近交谈';
  if (!motion) environment.update(snapshot, null, time);
  refreshRoads();
  markerLayoutDirty = true;
  renderer.shadowMap.needsUpdate = true;
  dispatchEvent(new CustomEvent('cloudsteps:state', { detail: snapshot }));
}

function animate(delta) {
  if (state.started && !state.won) elapsed += delta;
  if (cameraMove) {
    const m = cameraMove;
    m.elapsed += delta;
    const fraction = Math.min(1, m.elapsed / (reducedMotion ? .18 : .42));
    cameraTarget.lerpVectors(m.from, m.target, smooth(fraction));
    height = THREE.MathUtils.lerp(m.fromHeight, m.scale, smooth(fraction));
    updateCamera();
    setLens();
    if (fraction === 1) {
      cameraMove = null;
      refresh();
    }
  }
  if (motion) {
    const m = motion;
    m.elapsed += delta;
    const fraction = Math.min(1, m.elapsed / m.duration);
    m.progress = smooth(fraction);
    if (m.kind === 'view') {
      const rotation = new THREE.Quaternion().slerp(m.arc, m.progress);
      cameraAxis.copy(m.axis).applyQuaternion(rotation).normalize();
      updateCamera();
    }
    environment.update(state.snapshot(), m, time);
    renderer.shadowMap.needsUpdate = m.kind !== 'view';
    if (fraction === 1) {
      state.finishAction();
      motion = null;
      feet.copy(at(state.position));
      if (CANYON.illusions.some(seamActive)) audio.play('connect');
      refresh();
    }
  }
  if (walk?.segment) {
    const { start, end, target, duration } = walk.segment;
    walk.elapsed += delta;
    const fraction = Math.min(1, walk.elapsed / duration);
    feet.lerpVectors(start, end, fraction);
    character.userData.legs.forEach((leg, index) => {
      leg.rotation.x = Math.sin(time * 16 + index * Math.PI) * .32;
    });
    if (fraction === 1) {
      state.arrive(target);
      audio.play('step');
      nextSegment();
    }
  }
}

function frame(now) {
  requestAnimationFrame(frame);
  const delta = lastFrame ? Math.min((now - lastFrame) / 1000, .08) : .016;
  lastFrame = now;
  if (document.hidden) return;
  if (!helpDialog.open) {
    time += delta;
    animate(delta);
    if (!motion) environment.idle(time, conversations[selected] ? selected : null);
  }
  placeTraveller();
  renderer.render(scene, camera);
  layoutMarkers();
}

function showWin() {
  audio.play('win');
  document.body.classList.add('won');
  byId('win-steps').textContent = state.steps;
  byId('win-actions').textContent = state.actions;
  byId('win-time').textContent = Math.floor(elapsed / 60) + ':' + String(Math.floor(elapsed % 60)).padStart(2, '0');
  winDialog.showModal();
}

function restore(undo = false) {
  if (!ready || (undo && busy())) return;
  if (undo && !state.undo()) {
    toast(state.lastError);
    return;
  }
  if (!undo) {
    if (!state.started) return;
    state.reset();
    elapsed = 0;
    follow = true;
  }
  walk = motion = nextControl = null;
  closeControl();
  if (winDialog.open) winDialog.close();
  document.body.classList.remove('won');
  character.userData.legs.forEach(leg => { leg.rotation.x = 0; });
  feet.copy(at(state.position));
  forward.set(0, 0, 1);
  cameraAxis.copy(axisAt(state.view));
  halo.visible = false;
  frameScene(follow ? 'main' : 'overview', true);
  refresh();
  toast(undo ? '已撤销上一步' : '已重置鸣石峡谷');
}

function setAudioOpen(open) {
  byId('audio-panel').hidden = !open;
  byId('audio-button').setAttribute('aria-expanded', String(open));
  byId('audio-button').classList.toggle('active', open);
  const settings = audio.settings;
  byId('music-toggle').checked = settings.musicEnabled;
  byId('sfx-toggle').checked = settings.sfxEnabled;
  byId('volume').value = Math.round(settings.volume * 100);
  byId('volume-value').textContent = byId('volume').value + '%';
}

function chooseFraming(mode) {
  if (!ready || busy()) return;
  follow = mode === 'follow';
  frameScene(mode);
  refresh();
}

function bindControls() {
  byId('start-button').addEventListener('click', () => {
    if (!ready || state.started) return;
    state.start();
    document.body.classList.add('playing');
    byId('intro').inert = true;
    audio.start();
    viewport.focus();
    refresh();
  });
  for (const id of ['reset-button', 'replay-button']) byId(id).addEventListener('click', () => restore());
  byId('stay-button').addEventListener('click', () => winDialog.close());
  byId('undo-button').addEventListener('click', () => restore(true));
  byId('mechanism-close').addEventListener('click', closeControl);
  byId('hint-button').addEventListener('click', () => {
    const hints = stages[currentStage()].hints;
    const index = Math.min(hintLevel++, hints.length - 1);
    hint.textContent = hints[index];
    hint.hidden = false;
    byId('hint-button').setAttribute('aria-expanded', 'true');
  });
  for (const button of views) button.addEventListener('click', () => operate('view', Number(button.dataset.view)));
  byId('overview-button').addEventListener('click', () => chooseFraming('overview'));
  byId('camera-follow').addEventListener('click', () => chooseFraming('follow'));
  byId('help-button').addEventListener('click', () => {
    setAudioOpen(false);
    helpDialog.showModal();
    audio.play('tap');
  });
  document.querySelectorAll('[data-close]').forEach(button => button.addEventListener('click', () => byId(button.dataset.close).close()));
  byId('audio-button').addEventListener('click', () => setAudioOpen(byId('audio-panel').hidden));
  byId('audio-close').addEventListener('click', () => setAudioOpen(false));
  byId('music-toggle').addEventListener('change', event => {
    audio.setMusicEnabled(event.target.checked);
    if (state.started) audio.start();
  });
  byId('sfx-toggle').addEventListener('change', event => {
    audio.setSfxEnabled(event.target.checked);
    audio.play('tap');
  });
  byId('volume').addEventListener('input', event => {
    audio.setVolume(Number(event.target.value) / 100);
    byId('volume-value').textContent = event.target.value + '%';
  });
  document.addEventListener('pointerdown', event => {
    const audioPanel = byId('audio-panel');
    if (!audioPanel.hidden && !audioPanel.contains(event.target) && !byId('audio-button').contains(event.target)) {
      setAudioOpen(false);
    }
  });
  document.addEventListener('keydown', event => {
    if (event.code === 'Escape') closeControl();
    if (!ready || event.repeat || event.altKey || event.ctrlKey || event.metaKey ||
        ['INPUT', 'TEXTAREA', 'SELECT'].includes(event.target.tagName) || helpDialog.open || winDialog.open) return;
    const commands = {
      KeyZ: () => restore(true),
      KeyQ: () => operate('view', (state.view + views.length - 1) % views.length),
      KeyE: () => operate('view', (state.view + 1) % views.length),
      Digit0: () => chooseFraming('overview'),
      KeyF: () => chooseFraming('follow'),
    };
    if (!commands[event.code]) return;
    event.preventDefault();
    commands[event.code]();
  });
  document.addEventListener('visibilitychange', () => {
    lastFrame = 0;
    if (document.hidden) audio.suspend();
    else if (state.started) audio.resume();
  });
  window.addEventListener('pagehide', () => audio.suspend());
  window.addEventListener('pageshow', () => { if (state.started && !document.hidden) audio.resume(); });
}

function setup() {
  try {
    renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
  } catch {
    byId('loading').hidden = true;
    byId('webgl-error').hidden = false;
    return;
  }
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.04;
  viewport.appendChild(renderer.domElement);
  camera = new THREE.OrthographicCamera(-10, 10, 7, -7, .1, 120);
  scene.add(new THREE.HemisphereLight(0xffe0cf, 0x786279, 2.38));
  const key = new THREE.DirectionalLight(0xffdeb0, 2.45);
  key.position.set(-9, 14, 9);
  key.target.position.copy(vector(CANYON.camera.target));
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  Object.assign(key.shadow.camera, { left: -14, right: 14, top: 14, bottom: -14, far: 38 });
  key.shadow.normalBias = .028;
  scene.add(key, key.target);
  const rim = new THREE.DirectionalLight(0xc7b7fc, 1.18);
  rim.position.set(7, 6, -11);
  scene.add(rim);
  environment = buildCanyonScene(kit);
  ({ character, contactShadow, halo } = createTraveller(kit));
  const silhouetteMaterial = new THREE.MeshBasicMaterial({
    color: 0xffe1ae, transparent: true, opacity: .4, depthWrite: false, depthFunc: THREE.GreaterDepth,
  });
  for (const piece of [character.children[0], character.children[2]]) {
    const contour = new THREE.Mesh(piece.geometry, silhouetteMaterial);
    contour.position.copy(piece.position);
    contour.quaternion.copy(piece.quaternion);
    contour.scale.copy(piece.scale).multiplyScalar(1.045);
    contour.renderOrder = 12;
    character.add(contour);
  }
  contactShadow.quaternion.setFromUnitVectors(localPlaneUp, up);
  contactShadow.material.color.set(0x543e51);
  halo.quaternion.copy(contactShadow.quaternion);
  halo.material.color.set(0xffd49f);
  feet.copy(at(state.position));
  makeMarkers();
  frameScene('main', true);
  resize();
  new ResizeObserver(resize).observe(viewport);
  viewport.addEventListener('pointerdown', event => {
    if (event.button !== 0 || !state.started || state.won || busy()) return;
    const click = setPointerRay(event);
    const resident = pickResident();
    if (resident) requestControl(resident);
    else moveTo(pickRoad(click));
  });
  viewport.addEventListener('pointermove', event => {
    viewport.style.cursor = state.started && !state.won && !busy() && pickRoad(setPointerRay(event)) ? 'pointer' : 'default';
  });
  viewport.addEventListener('wheel', event => {
    if (!state.started) return;
    event.preventDefault();
    if (motion?.kind === 'view') return;
    cameraMove = null;
    height = THREE.MathUtils.clamp(height * Math.exp(event.deltaY * .001), 5, 27);
    setLens();
    refresh();
  }, { passive: false });
  renderer.domElement.addEventListener('webglcontextlost', event => {
    event.preventDefault();
    byId('webgl-error').hidden = false;
  });
  ready = true;
  byId('start-button').disabled = false;
  byId('loading').hidden = true;
  refresh();
  requestAnimationFrame(frame);
}

bindControls();
setAudioOpen(false);
setup();

Object.defineProperty(window, 'cloudSteps', { value: Object.freeze({
  chapter: 5,
  snapshot: () => state.snapshot(),
  projectNode: id => ready && Object.hasOwn(CANYON.nodes, id) ? projected(at(id)) : null,
  projectAction: kind => {
    const button = markers.get(kind)?.button;
    if (!button || button.hidden) return null;
    const { left, top, width, height } = button.getBoundingClientRect();
    return { x: left + width / 2, y: top + height / 2 };
  },
  get ready() { return ready; },
  get sound() { return { ...audio.settings }; },
  get mechanisms() { return ready ? environment.inspect() : null; },
  get actorPose() { return ready ? {
    pos: feet.clone(), logical: feet.clone(), visual: character.position.clone(),
    depthOffset: depthOffset.clone(), actualUp: up.clone(), face: nodeFace(state.position, state),
  } : null; },
  get cameraInfo() { return { view: state.view, settled: !cameraMove && !motion, axis: cameraAxis.clone(), height, framing }; },
  get renderInfo() { return ready ? {
    webgl: renderer.capabilities.isWebGL2,
    seams: CANYON.illusions.map(seam => {
      const a = projected(at(seam.a)), b = projected(at(seam.b));
      return { id: seam.id, active: seamActive(seam), pixels: Math.hypot(a.x - b.x, a.y - b.y) };
    }),
  } : null; },
}) });
