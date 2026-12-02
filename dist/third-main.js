import * as THREE from './vendor/three.module.js';
import {
  STAR, StarState, nodePosition, nodeUp, animationPose,
  activeEdges, controlCandidates, findPath,
} from './star-state.js';
import { buildStar } from './star-scene.js';
import { createSceneKit, createTraveller } from './scene-kit.js';
import { AudioEngine } from './audio.js';
import { DECK_PROFILE } from './seam.js';

const byId = id => document.getElementById(id);
const viewport = byId('scene');
const state = new StarState();
const scene = new THREE.Scene();
const kit = createSceneKit(THREE, scene, { pale: 0xcac3ee, mint: 0x7970ac, brass: 0xdbb377 });
const audio = new AudioEngine();
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const vector = point => new THREE.Vector3(point.x, point.y, point.z);
const pointAt = (id, pose = state) => vector(nodePosition(id, pose));
const normalAt = (id, pose = state) => vector(nodeUp(id, pose));
const smooth = t => t * t * (3 - 2 * t);
const axisAt = view => vector(STAR.views[view].axis).normalize();
const worldY = new THREE.Vector3(0, 1, 0);
const screenZ = new THREE.Vector3(0, 0, 1);
const position = new THREE.Vector3();
const displayOffset = new THREE.Vector3();
const up = worldY.clone();
const forward = screenZ.clone();
const cameraTarget = vector(STAR.camera.target);
const cameraAxis = axisAt(state.view);
const markers = new Map();
const raycaster = new THREE.Raycaster();
const activeRoads = [];
let renderer, camera, environment, character, contactShadow, halo;
let ready = false, movement = null, motion = null, pendingControl = null, selectedControl = null;
let height = STAR.camera.height, framing = 'main', automaticFraming = true, cameraMove = null;
let time = 0, lastFrame = 0, elapsedPlay = 0, toastTimer, winTimer, hintIndex = 0, hintStage = '';
let markerLayoutDirty = true;
const viewButtons = [...document.querySelectorAll('[data-view]')];

function isBusy() {
  return state.moving || state.mechanism || motion || byId('help-dialog').open || byId('win-dialog').open;
}

function projection(point) {
  const p = point.clone().project(camera);
  const rect = viewport.getBoundingClientRect();
  return { x: rect.left + (p.x + 1) * rect.width / 2, y: rect.top + (1 - p.y) * rect.height / 2, depth: p.z };
}

function syncCamera() {
  camera.position.copy(cameraTarget).addScaledVector(cameraAxis, 36);
  camera.lookAt(cameraTarget);
  camera.updateMatrixWorld();
  resize();
}

function resize() {
  const { width, height: pixels } = viewport.getBoundingClientRect();
  if (!renderer || width < 1 || pixels < 1) return;
  const aspect = width / pixels;
  renderer.setSize(width, pixels, false);
  const visibleHeight = Math.max(height, (STAR.camera.minWidth ?? 10) / aspect);
  camera.top = visibleHeight / 2;
  camera.bottom = -camera.top;
  camera.right = camera.top * aspect;
  camera.left = -camera.right;
  camera.updateProjectionMatrix();
  markerLayoutDirty = true;
}

function frameScene(mode, instant = false) {
  framing = mode;
  let target = vector(STAR.camera.target);
  let scale = STAR.camera.height;
  if (mode === 'overview') scale = STAR.camera.overviewHeight ?? scale * 1.23;
  if (mode === 'follow') {
    const feet = pointAt(state.position);
    const screen = feet.clone().project(camera);
    if (Math.abs(screen.x) > .67 || Math.abs(screen.y) > .65) target.lerp(feet, .37);
  }
  if (instant) {
    cameraTarget.copy(target);
    height = scale;
    cameraMove = null;
    syncCamera();
    return;
  }
  cameraMove = { from: cameraTarget.clone(), target, fromHeight: height, scale, elapsed: 0 };
  markerLayoutDirty = true;
}

function activeIllusion(seam) {
  return state.view === seam.view && state.mechanism?.kind !== 'view' &&
    (!seam.requires || Boolean(state[seam.requires]));
}

function opticalOffset(feet) {
  const offset = new THREE.Vector3();
  if (motion) return offset;
  for (const seam of STAR.illusions) {
    if (!activeIllusion(seam)) continue;
    const a = pointAt(seam.a), b = pointAt(seam.b);
    // Draw the approach in the nearer depth layer to keep the traveller clear of the join.
    const closerIsB = b.clone().sub(a).dot(cameraAxis) > 0;
    const near = closerIsB ? b : a;
    const far = closerIsB ? a : b;
    const distance = feet.distanceTo(far);
    if (distance < .62) return near.sub(far).multiplyScalar(smooth(1 - distance / .62));
  }
  return offset;
}

function placeTraveller() {
  displayOffset.copy(opticalOffset(position));
  character.position.copy(position).add(displayOffset);
  const tangent = forward.clone().addScaledVector(up, -forward.dot(up));
  if (tangent.lengthSq() < .02) tangent.copy(screenZ);
  tangent.normalize();
  const right = new THREE.Vector3().crossVectors(up, tangent).normalize();
  const basis = new THREE.Matrix4().makeBasis(right, up, tangent);
  character.quaternion.setFromRotationMatrix(basis);
  contactShadow.position.copy(character.position).addScaledVector(up, .009);
  contactShadow.quaternion.setFromUnitVectors(screenZ, up);
}

function updateRoads() {
  activeRoads.length = 0;
  const opticalPairs = new Set(STAR.illusions.map(s => [s.a, s.b].sort().join('|')));
  for (const [a, b] of activeEdges(state)) {
    if (opticalPairs.has([a, b].sort().join('|'))) continue;
    const tangent = pointAt(b).sub(pointAt(a));
    const normal = normalAt(a);
    if (tangent.lengthSq() < 1e-8) continue;
    const side = tangent.clone().cross(normal).normalize();
    // A math-only road hit area uses the same true supporting plane as its slab.
    if (!side.lengthSq()) continue;
    activeRoads.push({ a, b, origin: pointAt(a), tangent, normal, side });
  }
}

function seamDestination(id, paths) {
  for (const seam of STAR.illusions) {
    if (!activeIllusion(seam) || (id !== seam.a && id !== seam.b)) continue;
    if (state.position === seam.a) return seam.b;
    if (state.position === seam.b) return seam.a;
    if (paths.get(seam.a) && paths.get(seam.b)) {
      return paths.get(seam.a).length <= paths.get(seam.b).length ? seam.a : seam.b;
    }
  }
  return id;
}

function pickRoad(event) {
  const rect = viewport.getBoundingClientRect();
  const pointer = new THREE.Vector2(
    2 * (event.clientX - rect.left) / rect.width - 1,
    1 - 2 * (event.clientY - rect.top) / rect.height,
  );
  raycaster.setFromCamera(pointer, camera);
  const clicked = { x: event.clientX, y: event.clientY };
  const distanceTo = p => Math.hypot(p.x - clicked.x, p.y - clicked.y);
  const paths = new Map();
  const pathFor = id => {
    if (!paths.has(id)) paths.set(id, findPath(state.position, id, state));
    return paths.get(id);
  };
  const nodes = Object.keys(STAR.nodes).map(id => {
    const p = projection(pointAt(id));
    return { id, depth: p.depth, distance: distanceTo(p) };
  }).filter(p => p.distance < 16);
  nodes.sort((a,b) => a.distance - b.distance || a.depth - b.depth);
  if (nodes[0]?.distance < 7) {
    const candidates = nodes.filter(node => node.distance < nodes[0].distance + 2);
    const target = candidates.find(node => pathFor(node.id)) ?? candidates[0];
    for (const seam of STAR.illusions) {
      if (activeIllusion(seam) && (seam.a === target.id || seam.b === target.id)) {
        pathFor(seam.a);
        pathFor(seam.b);
      }
    }
    return seamDestination(target.id, paths);
  }

  const ray = raycaster.ray;
  const hits = [];
  for (const road of activeRoads) {
    const denominator = road.normal.dot(ray.direction);
    if (Math.abs(denominator) < .025) continue;
    const distance = road.normal.dot(road.origin.clone().sub(ray.origin)) / denominator;
    if (distance < 0) continue;
    const offset = ray.at(distance, new THREE.Vector3()).sub(road.origin);
    const along = road.tangent.dot(offset) / road.tangent.lengthSq();
    if (along < 0 || along > 1 || Math.abs(road.side.dot(offset)) > DECK_PROFILE.width / 2) continue;
    const id = along <= .5 ? road.a : road.b;
    hits.push({ id, distance });
  }
  hits.sort((a,b) => a.distance - b.distance);
  const target = hits[0]?.id ?? nodes[0]?.id;
  if (!target) return null;
  for (const seam of STAR.illusions) {
    if (activeIllusion(seam) && (seam.a === target || seam.b === target)) {
      pathFor(seam.a);
      pathFor(seam.b);
    }
  }
  return seamDestination(target, paths);
}

function toast(message) {
  clearTimeout(toastTimer);
  const target = byId('toast');
  target.textContent = message;
  target.classList.add('visible');
  toastTimer = setTimeout(() => target.classList.remove('visible'), 3800);
}

function controlChoice(kind) {
  return controlCandidates(kind, state)
    .map(id => ({ id, path: findPath(state.position, id, state) }))
    .filter(entry => entry.path)
    .sort((a,b) => a.path.length - b.path.length)[0]?.id;
}

function makeMarkers() {
  for (const [kind, spec] of Object.entries(STAR.actions)) {
    if (kind === 'view') continue;
    const line = document.createElement('span');
    line.hidden = true;
    line.className = 'star-marker-leader';
    line.setAttribute('aria-hidden', 'true');
    const button = document.createElement('button');
    button.className = 'mechanism-marker';
    button.dataset.kind = kind;
    button.hidden = true;
    button.setAttribute('aria-label', '走近并操作' + spec.label);
    const symbol = document.createElement('span');
    symbol.className = 'marker-symbol';
    symbol.textContent = spec.icon;
    const text = document.createElement('span');
    text.className = 'marker-label';
    text.textContent = spec.label;
    button.append(symbol, text);
    button.addEventListener('click', () => requestControl(kind));
    byId('mechanism-markers').append(line, button);
    markers.set(kind, { button, line });
  }
}

const markerOffsets = [
  [-62,-41],[62,-41],[-66,30],[66,30],[0,-70],[0,65],
  ...[108,150,192].flatMap(radius => Array.from({ length: 12 }, (_, n) => {
    const angle = n * Math.PI / 6;
    return [Math.cos(angle) * radius, Math.sin(angle) * radius];
  })),
];

function positionMarkers() {
  if (!markerLayoutDirty) return;
  markerLayoutDirty = false;
  const rect = viewport.getBoundingClientRect();
  const panel = byId('mechanism-panel');
  const avoid = panel.hidden ? null : panel.getBoundingClientRect();
  const nodes = Object.keys(STAR.nodes).map(id => projection(pointAt(id)));
  const claimed = [];
  for (const [kind,{ button, line }] of markers) {
    button.hidden = line.hidden = true;
    if (!state.started || state.won || state.moving || motion || cameraMove) continue;
    const id = controlChoice(kind);
    if (!id) continue;
    const anchor = projection(pointAt(id).addScaledVector(normalAt(id), .32));
    if (anchor.x < rect.left || anchor.x > rect.right || anchor.y < rect.top || anchor.y > rect.bottom) continue;
    const selected = kind === selectedControl && !panel.hidden;
    const halfWidth = 55, halfHeight = 18;
    for (const [dx, dy] of markerOffsets) {
      const x = anchor.x + dx, y = anchor.y + dy;
      if (x - halfWidth < rect.left || x + halfWidth > rect.right ||
          y - halfHeight < rect.top || y + halfHeight > rect.bottom) continue;
      if (avoid && x + halfWidth > avoid.left && x - halfWidth < avoid.right &&
          y + halfHeight > avoid.top && y - halfHeight < avoid.bottom) continue;
      if (nodes.some(p => Math.abs(x-p.x) < halfWidth+8 && Math.abs(y-p.y) < halfHeight+8)) continue;
      if (claimed.some(p => Math.abs(x-p.x) < halfWidth*2+6 && Math.abs(y-p.y) < halfHeight*2+6)) continue;
      claimed.push({ x, y });
      button.hidden = line.hidden = false;
      button.style.left = x + 'px';
      button.style.top = y + 'px';
      button.classList.toggle('active', selected);
      line.style.left = anchor.x + 'px';
      line.style.top = anchor.y + 'px';
      line.style.width = Math.hypot(dx, dy) + 'px';
      line.style.transform = 'rotate(' + Math.atan2(dy, dx) + 'rad)';
      break;
    }
  }
}

function closeControl() {
  selectedControl = null;
  byId('mechanism-panel').hidden = true;
  markerLayoutDirty = true;
}

function requestControl(kind) {
  if (isBusy() || !state.started || state.won) return;
  const id = controlChoice(kind);
  if (!id) return;
  if (id === state.position) {
    selectedControl = kind;
    byId('mechanism-panel').hidden = false;
    renderControl();
    markerLayoutDirty = true;
    return;
  }
  closeControl();
  pendingControl = kind;
  moveTo(id, true);
}

function renderControl() {
  if (!selectedControl) return;
  const spec = STAR.actions[selectedControl];
  byId('mechanism-title').textContent = spec.label;
  byId('mechanism-description').textContent = spec.description;
  const panel = byId('mechanism-options');
  panel.replaceChildren();
  for (const { value, label, detail } of spec.options) {
    const button = document.createElement('button');
    button.className = 'mechanism-option';
    button.dataset.mechanism = selectedControl;
    button.dataset.value = String(value);
    const title = document.createElement('strong');
    title.textContent = label;
    const error = state.actionError(selectedControl, value);
    const caption = document.createElement('small');
    caption.textContent = error || detail;
    button.disabled = Boolean(error);
    const kind = selectedControl;
    button.append(title, caption);
    button.addEventListener('click', () => operate(kind, value));
    panel.append(button);
  }
}

function operate(kind, value) {
  if (isBusy()) return;
  const before = state.snapshot();
  if (!state.beginAction(kind, value)) {
    toast(state.lastError);
    audio.play('deny');
    return;
  }
  motion = {
    kind, from: before, to: value, elapsed: 0, progress: 0,
    duration: reducedMotion ? .30 : kind === 'panel' ? 1.65 : 1.2,
    initialForward: forward.clone(), initialUp: up.clone(),
  };
  if (kind === 'view') {
    motion.initialAxis = cameraAxis.clone();
    motion.cameraArc = new THREE.Quaternion().setFromUnitVectors(cameraAxis, axisAt(value));
  }
  halo.visible = false;
  audio.play('rotate');
  refresh();
}

function moveTo(target, fromControl = false) {
  if (!target || isBusy() || state.won) return;
  if (!fromControl) {
    pendingControl = null;
    closeControl();
  }
  const path = state.planMove(target);
  if (!path) {
    toast(state.lastError);
    pendingControl = null;
    audio.play('deny');
    return;
  }
  if (path.length === 1) return;
  movement = { queue: path.slice(1), elapsed: 0, segment: null };
  const feet = pointAt(target);
  const normal = normalAt(target);
  halo.position.copy(feet).add(opticalOffset(feet)).addScaledVector(normal,.024);
  halo.quaternion.setFromUnitVectors(screenZ, normal);
  halo.visible = true;
  advanceWalk();
  refresh();
}

function advanceWalk() {
  if (movement.queue.length === 0) {
    movement = null;
    character.userData.legs.forEach(leg => { leg.rotation.x = 0; });
    if (pendingControl) {
      selectedControl = pendingControl;
      pendingControl = null;
      byId('mechanism-panel').hidden = false;
    }
    refresh();
    return;
  }
  const destination = movement.queue.shift();
  const origin = state.position;
  if (STAR.illusions.some(seam => (seam.a === origin && seam.b === destination) ||
                                  (seam.b === origin && seam.a === destination))) {
    position.copy(pointAt(destination));
    state.arrive(destination);
    advanceWalk();
    return;
  }
  const a = pointAt(origin), b = pointAt(destination);
  movement.elapsed = 0;
  movement.segment = { from: a, to: b, id: destination, duration: Math.max(.14, a.distanceTo(b) / 3.05) };
  const direction = b.clone().sub(a);
  if (direction.lengthSq() > .001) forward.copy(direction.normalize());
}

const faceLabels = { floor: '地面', wall: '侧墙', roof: '天花板', ceiling: '天花板' };
const viewLabels = ['斜上', '西侧', '仰视'];
const stationLabels = ['西站', '中站', '东站'];
const railArea = new Set(['roofMirrorFar', 'railEntry', 'shuttle', 'foldDock', 'foldBank', 'foldWheel', 'clutchDock', 'clutchWheel']);
const stages = {
  entry: {
    objective: '找到通往侧墙的路',
    detail: '地面的铜线指向第一座转角舱。',
    hints: ['看看地面转塔附近还有哪里可走。','转塔的三档分别连接不同的道路。','在地面手轮把转塔拨到Ⅱ档，再走进下转角舱，转向侧墙。'],
  },
  wall: {
    objective: '沿墙走到更高处',
    detail: '竖着的星纹廊板现在是一段可以走的路。',
    hints: ['沿墙面向上，寻找另一只转塔手轮。','熟悉竖板的位置，再找通往顶面的舱。','沿竖板到侧墙手轮，把转塔拨到Ⅲ档，再乘上转角舱转到天花板。'],
  },
  roof: {
    objective: '找到星轨的入口',
    detail: '远处的滑舱挂在另一段星廊上。',
    hints: ['站到天花板的观景台，留意带双纹的桥头。','换到Ⅲ「仰视」，观察两段星廊是否接上。','保持转塔Ⅲ档，选择Ⅲ「仰视」，再走过双纹接口进入西站。'],
  },
  rail: {
    objective: '找出中站缺了一段路的原因',
    detail: '滑舱能到中站，翻板手轮却在缺口的另一边。',
    hints: ['看看中站缺口旁的铜线通向哪里。','滑舱的三个停靠位通往不同平台。最远的站台旁也有一个机关。','乘滑舱经过中站到东站，在东站平台操作「中站拨杆」，接上短桥。'],
  },
  fold: {
    objective: '抵达翻面手轮',
    detail: '中站短桥伸出后，试着从滑舱接上那一侧的星廊。',
    hints: ['从东站沿原路登回滑舱。','中站与短桥在同一条线上。','乘滑舱回中站，过短桥抵达「翻面廊板」手轮，再选「翻成顶桥」。'],
  },
  exit: {
    objective: '用翻过来的廊板接到星门',
    detail: '刚走过的侧墙，如今可以成为天花板的一段路。',
    hints: ['想想哪一站连着来时的双纹接口。','坐滑舱回西站。保持仰视，沿双纹接口回到顶面的转塔手轮。','在顶面手轮选择「环廊」，再选择Ⅱ「西侧」，沿翻平的廊板走进星门。'],
  },
  won: {
    objective: '倒悬星庭已完成',
    detail: '你从地面、侧墙与天花板走过同一座庭院。',
    hints: ['在关卡菜单可重访其他关卡。'],
  },
};

function stageId() {
  if (state.won) return 'won';
  if (state.panel === 1) return 'exit';
  if (railArea.has(state.position)) return state.clutch ? 'fold' : 'rail';
  if (state.cabHigh === 1) return 'roof';
  if (state.cabLow === 1) return 'wall';
  return 'entry';
}

function faceOfCurrentPosition() {
  const normal = normalAt(state.position);
  if (normal.x > .5) return 'wall';
  return normal.y < -.5 ? 'roof' : 'floor';
}

function refresh() {
  const snapshot = state.snapshot();
  const face = faceOfCurrentPosition();
  const stage = stageId();
  const content = stages[stage];
  if (stage !== hintStage) {
    hintStage = stage;
    hintIndex = 0;
    byId('hint-text').hidden = true;
  }
  byId('objective-title').textContent = content.objective;
  byId('objective-detail').textContent = content.detail;
  byId('view-status').textContent = viewLabels[state.view];
  byId('face-status').textContent = faceLabels[face];
  byId('tower-status').textContent = ['Ⅰ档', 'Ⅱ档', 'Ⅲ档'][state.tower];
  byId('panel-status').textContent = state.panel ? '已翻平 · 倒悬桥' : '竖立 · 墙面道路';
  byId('rail-status').textContent = stationLabels[state.rail];
  byId('clutch-status').textContent = state.clutch ? '已接上' : '已收回';
  byId('undo-button').disabled = !snapshot.canUndo;
  for (const button of viewButtons) {
    const view = Number(button.dataset.view);
    button.classList.toggle('active', view === state.view);
    button.setAttribute('aria-pressed', String(view === state.view));
    button.disabled = !state.canAction('view', view);
  }
  byId('overview-button').setAttribute('aria-pressed', String(framing === 'overview'));
  byId('camera-follow').setAttribute('aria-pressed', String(automaticFraming));
  const seams = STAR.illusions.filter(activeIllusion);
  byId('connection-status').classList.toggle('connected', seams.length > 0);
  byId('connection-text').textContent = seams.length ? '星纹接口已对齐' : '观察同纹路段的接缝';
  byId('instruction').textContent = state.won ? '第三关完成' :
    motion?.kind.startsWith('cab') ? '旅人正在随转角舱换面' :
    motion?.kind === 'rail' ? '旅人随星轨滑舱移向相邻站点' :
    motion ? '机关正在移动，请稍等' :
    state.moving ? '旅人正在沿接通的道路前行' :
    face === 'roof' && state.view === 0 ? '已到天花板 · 试试Ⅲ「仰视」观察脚下的路' :
    '当前行走面 · ' + faceLabels[face] + '　点击道路或机关';
  if (!motion) environment.update(snapshot, null, time);
  updateRoads();
  renderControl();
  markerLayoutDirty = true;
  renderer.shadowMap.needsUpdate = true;
  dispatchEvent(new CustomEvent('cloudsteps:state', { detail: snapshot }));
}

function animate(delta) {
  if (state.started && !state.won) elapsedPlay += delta;
  if (cameraMove) {
    const m = cameraMove;
    m.elapsed += delta;
    const fraction = Math.min(1, m.elapsed / .48);
    cameraTarget.lerpVectors(m.from, m.target, smooth(fraction));
    height = THREE.MathUtils.lerp(m.fromHeight, m.scale, smooth(fraction));
    if (fraction === 1) cameraMove = null;
    syncCamera();
  }
  if (motion) {
    const m = motion;
    m.elapsed += delta;
    const fraction = Math.min(1, m.elapsed / m.duration);
    m.progress = smooth(fraction);
    if (m.kind === 'view') {
      const rotation = new THREE.Quaternion().slerp(m.cameraArc, m.progress);
      cameraAxis.copy(m.initialAxis).applyQuaternion(rotation).normalize();
      syncCamera();
    }
    const pose = animationPose(m.from, m);
    position.copy(pointAt(state.position, pose));
    up.copy(normalAt(state.position, pose)).normalize();
    const turn = new THREE.Quaternion().setFromUnitVectors(m.initialUp, up);
    forward.copy(m.initialForward).applyQuaternion(turn);
    environment.update(state.snapshot(), m, time);
    renderer.shadowMap.needsUpdate = m.kind !== 'view';
    if (fraction === 1) {
      state.finishAction();
      motion = null;
      position.copy(pointAt(state.position));
      up.copy(normalAt(state.position));
      audio.play('connect');
      refresh();
    }
  }
  if (!movement?.segment) return;
  const segment = movement.segment;
  movement.elapsed += delta;
  const fraction = Math.min(1, movement.elapsed / segment.duration);
  position.lerpVectors(segment.from, segment.to, fraction);
  character.userData.legs.forEach((leg, i) => { leg.rotation.x = Math.sin(time * 15 + i * Math.PI) * .35; });
  if (fraction < 1) return;
  state.arrive(segment.id);
  up.copy(normalAt(state.position));
  audio.play('step');
  if (state.won) {
    movement = null;
    halo.visible = false;
    refresh();
    showWin();
    return;
  }
  if (!movement.queue.length && automaticFraming) {
    const p = position.clone().project(camera);
    if (Math.abs(p.x) > .77 || Math.abs(p.y) > .74) frameScene('follow');
  }
  advanceWalk();
}

function frame(now) {
  requestAnimationFrame(frame);
  const delta = lastFrame ? Math.min((now - lastFrame) / 1000, .07) : .016;
  lastFrame = now;
  if (document.hidden) return;
  if (!byId('help-dialog').open) {
    time += delta;
    animate(delta);
  }
  placeTraveller();
  renderer.render(scene, camera);
  positionMarkers();
}

function openWin() {
  const dialog = byId('win-dialog');
  if (state.won && !dialog.open && !byId('help-dialog').open && !document.body.classList.contains('win-dismissed')) dialog.showModal();
}

function showWin() {
  audio.play('win');
  document.body.classList.add('won');
  character.userData.legs.forEach(leg => { leg.rotation.x = 0; });
  for (const key of ['steps','actions','rotations']) byId('win-' + key).textContent = state[key];
  byId('win-time').textContent = Math.floor(elapsedPlay / 60) + ':' + String(Math.floor(elapsedPlay % 60)).padStart(2,'0');
  winTimer = setTimeout(openWin, 480);
}

function restore(undo = false) {
  if (!ready || (undo && isBusy())) return;
  if (undo && !state.undo()) {
    toast(state.lastError);
    return;
  }
  if (!undo) {
    state.reset();
    elapsedPlay = 0;
    automaticFraming = true;
  }
  clearTimeout(winTimer);
  movement = motion = pendingControl = null;
  closeControl();
  cameraAxis.copy(axisAt(state.view));
  position.copy(pointAt(state.position));
  up.copy(normalAt(state.position));
  forward.copy(screenZ);
  halo.visible = false;
  character.userData.legs.forEach(leg => { leg.rotation.x = 0; });
  document.body.classList.remove('won','win-dismissed');
  if (byId('win-dialog').open) byId('win-dialog').close();
  frameScene(automaticFraming ? 'main' : framing, true);
  refresh();
  toast(undo ? '已撤销上一步' : '已重置倒悬星庭');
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

function setFramingMode(follow) {
  if (!ready) return;
  automaticFraming = follow;
  frameScene(follow ? 'follow' : 'overview');
  refresh();
}

function bindControls() {
  byId('start-button').addEventListener('click', () => {
    if (!ready) return;
    state.start();
    document.body.classList.add('playing');
    audio.start();
    viewport.focus();
    refresh();
  });
  byId('reset-button').addEventListener('click', () => restore());
  byId('replay-button').addEventListener('click', () => restore());
  byId('stay-button').addEventListener('click', () => byId('win-dialog').close());
  byId('win-dialog').addEventListener('close', () => {
    if (state.won) document.body.classList.add('win-dismissed');
  });
  byId('undo-button').addEventListener('click', () => restore(true));
  byId('mechanism-close').addEventListener('click', closeControl);
  byId('hint-button').addEventListener('click', () => {
    const hints = stages[stageId()].hints;
    const index = Math.min(hintIndex++, hints.length - 1);
    const hint = byId('hint-text');
    hint.textContent = (index + 1) + ' / ' + hints.length + ' · ' + hints[index];
    hint.hidden = false;
  });
  for (const button of viewButtons) button.addEventListener('click', () => operate('view', Number(button.dataset.view)));
  byId('overview-button').addEventListener('click', () => setFramingMode(false));
  byId('camera-follow').addEventListener('click', () => setFramingMode(true));
  byId('help-button').addEventListener('click', () => {
    setAudioOpen(false);
    byId('help-dialog').showModal();
    audio.play('tap');
  });
  byId('help-dialog').addEventListener('close', openWin);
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
    if (!byId('audio-panel').contains(event.target) && !byId('audio-button').contains(event.target)) setAudioOpen(false);
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape') closeControl();
    if (!ready || event.repeat || ['INPUT','TEXTAREA','SELECT'].includes(event.target.tagName) ||
        byId('help-dialog').open || byId('win-dialog').open) return;
    const commands = {
      KeyZ: () => restore(true),
      KeyQ: () => operate('view',(state.view + 2) % 3),
      KeyE: () => operate('view',(state.view + 1) % 3),
      Digit0: () => setFramingMode(false),
      KeyF: () => setFramingMode(true),
    };
    if (commands[event.code]) {
      event.preventDefault();
      commands[event.code]();
    }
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
    byId('start-button').disabled = true;
    return;
  }
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.10;
  viewport.appendChild(renderer.domElement);
  camera = new THREE.OrthographicCamera(-9, 9, 8, -8, .1, 110);
  scene.add(new THREE.HemisphereLight(0xd8defc, 0xb2a1e1, 2.45));
  const keyLight = new THREE.DirectionalLight(0xffdebd, 2.35);
  keyLight.position.set(8, 14, 9);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(1024, 1024);
  Object.assign(keyLight.shadow.camera, { left:-13,right:13,top:13,bottom:-13,far:38 });
  keyLight.shadow.normalBias = .03;
  keyLight.target.position.set(0, 3, 0);
  scene.add(keyLight, keyLight.target);
  const bounce = new THREE.DirectionalLight(0xc2b2ff, 1.28);
  bounce.position.set(6, -10, 8);
  scene.add(bounce);
  environment = buildStar(kit);
  ({ character, contactShadow, halo } = createTraveller(kit));
  // Preserve the traveller's silhouette when a higher deck covers the route
  // from the selected view. This layer only draws against nearer geometry.
  const occludedMaterial = new THREE.MeshBasicMaterial({
    color: 0xf0c6a2, transparent: true, opacity: .42,
    depthWrite: false, depthFunc: THREE.GreaterDepth,
  });
  const silhouette = new THREE.Group();
  silhouette.name = 'occluded-traveller-silhouette';
  for (const bodyPart of [character.children[0], character.children[2]]) {
    const ghost = new THREE.Mesh(bodyPart.geometry, occludedMaterial);
    ghost.position.copy(bodyPart.position);
    ghost.rotation.copy(bodyPart.rotation);
    ghost.scale.copy(bodyPart.scale).multiplyScalar(1.045);
    ghost.renderOrder = 12;
    silhouette.add(ghost);
  }
  character.add(silhouette);
  contactShadow.material.color.set(0x201236);
  contactShadow.material.opacity = .24;
  halo.material.color.set(0xffd49f);
  position.copy(pointAt(state.position));
  up.copy(normalAt(state.position));
  makeMarkers();
  frameScene('main', true);
  new ResizeObserver(resize).observe(viewport);
  viewport.addEventListener('pointerdown', event => {
    if (event.button !== 0 || !state.started || isBusy()) return;
    moveTo(pickRoad(event));
  });
  viewport.addEventListener('pointermove', event => {
    viewport.style.cursor = state.started && !isBusy() && pickRoad(event) ? 'pointer' : 'default';
  });
  viewport.addEventListener('wheel', event => {
    if (!state.started) return;
    event.preventDefault();
    if (state.mechanism?.kind === 'view') return;
    cameraMove = null;
    height = THREE.MathUtils.clamp(height * Math.exp(event.deltaY * .001), 5, 28);
    resize();
  }, { passive: false });
  renderer.domElement.addEventListener('webglcontextlost', event => {
    event.preventDefault();
    byId('webgl-error').hidden = false;
  });
  ready = true;
  byId('loading').hidden = true;
  refresh();
  requestAnimationFrame(frame);
}

bindControls();
setAudioOpen(false);
setup();

Object.defineProperty(window, 'cloudSteps', { value: Object.freeze({
  chapter: 3,
  snapshot: () => state.snapshot(),
  projectNode: id => ready && Object.hasOwn(STAR.nodes, id) ? projection(pointAt(id)) : null,
  projectAction: kind => {
    const button = markers.get(kind)?.button;
    if (!button || button.hidden) return null;
    const r = button.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  },
  get ready() { return ready; },
  get sound() { return { ...audio.settings }; },
  get actorPose() { return ready ? {
    logical: position.clone(), visual: character.position.clone(), depthOffset: displayOffset.clone(),
    up: up.clone(), orientation: character.quaternion.clone(), face: faceOfCurrentPosition(),
    actualUp: worldY.clone().applyQuaternion(character.quaternion),
  } : null; },
  get mechanisms() { return ready ? environment.inspect() : null; },
  get cameraInfo() { return { view: state.view, settled: !cameraMove && !motion, axis: cameraAxis.clone(), height, framing }; },
  get renderInfo() { return ready ? {
    webgl: renderer.capabilities.isWebGL2,
    seams: STAR.illusions.map(seam => {
      const a = projection(pointAt(seam.a)), b = projection(pointAt(seam.b));
      return { id: seam.id, active: activeIllusion(seam), pixels: Math.hypot(a.x-b.x,a.y-b.y) };
    }),
  } : null; },
}) });
