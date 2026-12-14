const STORAGE_KEY = 'cloudsteps-progress-v1';
const chapterNumbers = [1, 2, 3, 4, 5, 6];
const requestedChapter = Number(document.body.dataset.chapter);
const currentChapter = chapterNumbers.includes(requestedChapter) ? requestedChapter : 1;
const toggle = document.getElementById('chapter-menu-button');
const menu = document.getElementById('chapter-menu');
let progress = readProgress();

function readProgress() {
  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
    const completed = Array.isArray(stored?.completed)
      ? [...new Set(stored.completed.filter(value => chapterNumbers.includes(value)))]
      : [];
    return { version: 1, completed };
  } catch {
    return { version: 1, completed: [] };
  }
}

function renderProgress() {
  document.querySelectorAll('[data-chapter-link]').forEach(link => {
    const chapter = Number(link.dataset.chapterLink);
    const isCurrent = chapter === currentChapter;
    const complete = progress.completed.includes(chapter);
    link.classList.toggle('is-current', isCurrent);
    link.classList.toggle('is-complete', complete);
    if (isCurrent) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
    const status = link.querySelector('[data-chapter-status]');
    if (status) status.textContent = complete ? (isCurrent ? '已完成 · 当前' : '已完成') : (isCurrent ? '当前关卡' : '可进入');
  });
  const overall = document.getElementById('chapter-progress');
  if (overall) overall.textContent = `已完成 ${progress.completed.length} / ${chapterNumbers.length} 关`;
}

function markComplete(chapter) {
  if (progress.completed.includes(chapter)) return;
  progress.completed = [...new Set([...readProgress().completed, ...progress.completed, chapter])].sort((a, b) => a - b);
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(progress)); } catch { /* Navigation and play stay available when storage is denied. */ }
  renderProgress();
}

function closeMenu(restoreFocus = false) {
  if (!menu || !toggle) return;
  menu.hidden = true;
  toggle.setAttribute('aria-expanded', 'false');
  if (restoreFocus) toggle.focus();
}

function openMenu(focusLink = false) {
  if (!menu || !toggle) return;
  renderProgress();
  menu.hidden = false;
  toggle.setAttribute('aria-expanded', 'true');
  if (focusLink) menu.querySelector('[aria-current="page"]')?.focus();
}

toggle?.addEventListener('click', () => menu.hidden ? openMenu() : closeMenu());
toggle?.addEventListener('keydown', event => {
  if (event.key === 'ArrowDown') { event.preventDefault(); openMenu(true); }
});
document.addEventListener('pointerdown', event => {
  if (menu && !menu.hidden && !menu.contains(event.target) && !toggle.contains(event.target)) closeMenu();
});
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && menu && !menu.hidden) closeMenu(true);
});
window.addEventListener('cloudsteps:state', event => {
  if (event.detail?.won === true) markComplete(currentChapter);
});
window.addEventListener('storage', event => {
  if (event.key === STORAGE_KEY || event.key === null) { progress = readProgress(); renderProgress(); }
});
try { if (window.cloudSteps?.snapshot().won) markComplete(currentChapter); } catch { /* Runtime may still be loading. */ }
renderProgress();
