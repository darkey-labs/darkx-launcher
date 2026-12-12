'use strict';
/* Общие утилиты интерфейса. Всё строится через DOM API (textContent), чтобы ники, названия модов и пути не могли внедрить HTML. */

const PRESETS = [
  ['Orange', 'F97316'], ['Phantom', '8B5CF6'], ['Crimson', 'EF4444'], ['Ocean', '38BDF8'],
  ['Emerald', '34D399'], ['Amber', 'F59E0B'], ['Rose', 'F472B6'], ['Ash', 'D4D4D4']
];

const LOGO = '<svg viewBox="0 0 160 160" width="100%" height="100%" aria-hidden="true">'
  + '<g fill="#E4E4E2"><circle cx="30.5" cy="30.5" r="10"/><circle cx="129.5" cy="129.5" r="10"/></g>'
  + '<g stroke="#E4E4E2" stroke-width="12.5" fill="none"><line x1="36" y1="36" x2="65.5" y2="65.5"/><line x1="94" y1="94" x2="124" y2="124"/></g>'
  + '<line x1="127.5" y1="29.5" x2="31" y2="127" stroke="rgb(var(--accent))" stroke-width="12.5" stroke-linecap="round"/></svg>';

const ICON = {
  play: '<path d="M8 5v14l11-7z" fill="currentColor"/>',
  puzzle: '<path d="M10 3.5a2 2 0 0 1 4 0V6h3.5A1.5 1.5 0 0 1 19 7.5V11h-2.5a2 2 0 0 0 0 4H19v3.5a1.5 1.5 0 0 1-1.5 1.5H14v-2.5a2 2 0 0 0-4 0V20H6.5A1.5 1.5 0 0 1 5 18.5V15h2.5a2 2 0 0 0 0-4H5V7.5A1.5 1.5 0 0 1 6.5 6H10z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>',
  layers: '<path d="M12 3l9 5-9 5-9-5zM3 13l9 5 9-5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>',
  wardrobe: '<path d="M12 3.2a2 2 0 0 1 2 2c0 1-.8 1.5-2 2.3L3.6 12.6A1.6 1.6 0 0 0 4.4 15.5h15.2a1.6 1.6 0 0 0 .8-2.9L12 7.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"/><path d="M5 15.5V20h14v-4.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>',
  gear: '<g fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/></g>',
  chevron: '<path d="M6 9l6 6 6-6" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>',
  plus: '<path d="M12 5v14M5 12h14" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>',
  download: '<path d="M12 4v11m0 0l-4.5-4.5M12 15l4.5-4.5M5 19.5h14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>',
  close: '<path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  search: '<circle cx="11" cy="11" r="6.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M16 16l4.5 4.5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  download: '<path d="M12 4v11M7 11l5 5 5-5M5 20h14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
  trash: '<path d="M5 7h14M9 7V4.5h6V7M7 7l1 13h8l1-13" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>',
  ms: '<path d="M3 3h8.5v8.5H3zM12.5 3H21v8.5h-8.5zM3 12.5h8.5V21H3zM12.5 12.5H21V21h-8.5z" fill="currentColor"/>',
  shield: '<path d="M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>',
  user: '<circle cx="12" cy="8" r="4" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M4 21c0-4 4-6 8-6s8 2 8 6" fill="none" stroke="currentColor" stroke-width="1.8"/>',
  grid: '<g fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3.5" y="3.5" width="7" height="7" rx="2.6"/><rect x="13.5" y="3.5" width="7" height="7" rx="2.6"/><rect x="3.5" y="13.5" width="7" height="7" rx="2.6"/><rect x="13.5" y="13.5" width="7" height="7" rx="2.6"/></g>',
  tools: '<g fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round"><g transform="rotate(-45 12 12)"><rect x="9" y="2.4" width="6" height="19.2" rx="1.5"/><path d="M9 6.4h2.4M9 9.9h3.4M9 13.4h2.4M9 16.9h3.4"/></g><g transform="rotate(45 12 12)"><path d="M10.1 3.4h3.8v13l-1.9 4.2-1.9-4.2z" fill="#18181B"/><path d="M10.1 7.2h3.8"/></g></g>',
  folder: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>',
  warn: '<path d="M12 4l9 15.5H3z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M12 10v4.2M12 16.8v.2" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  arrow: '<path d="M9 5.5l6.5 6.5L9 18.5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>',
  server: '<g fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><rect x="3.5" y="4" width="17" height="6.5" rx="2"/><rect x="3.5" y="13.5" width="17" height="6.5" rx="2"/><path d="M7 7.2h.01M7 16.8h.01"/></g>',
  link: '<path d="M14 5h5v5M19 5l-8 8M18 14v4.5a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 4 18.5v-11A1.5 1.5 0 0 1 5.5 6H10" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>',
  star4: '<path d="M12 2.2c.4 0 .75.26.88.64l1.82 5.26a1.6 1.6 0 0 0 1.02 1.02l5.26 1.82a.93.93 0 0 1 0 1.76l-5.26 1.82a1.6 1.6 0 0 0-1.02 1.02l-1.82 5.26a.93.93 0 0 1-1.76 0l-1.82-5.26a1.6 1.6 0 0 0-1.02-1.02L3.02 12.7a.93.93 0 0 1 0-1.76l5.26-1.82a1.6 1.6 0 0 0 1.02-1.02l1.82-5.26c.13-.38.48-.64.88-.64z" fill="currentColor"/>',
  globe: '<g fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M3.6 9h16.8M3.6 15h16.8"/><path d="M12 3a14.5 14.5 0 0 0 0 18 14.5 14.5 0 0 0 0-18z"/></g>',
  arrowUp: '<path d="M12 19V5M6 11l6-6 6 6" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>',
  arrowLeft: '<path d="M19 12H5M11 6l-6 6 6 6" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>',
  stopSq: '<rect x="7" y="7" width="10" height="10" rx="2.2" fill="currentColor"/>',
  send: '<path d="M21 3L10 14M21 3l-7 18-4-7-7-4 18-7z" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>',
  share: '<g fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="18" cy="5" r="2.6"/><circle cx="6" cy="12" r="2.6"/><circle cx="18" cy="19" r="2.6"/><path d="M8.3 13.3l7.4 4.4M15.7 6.3l-7.4 4.4"/></g>'
};

const svg = (name, size = 20, cls = '') => h('span', { class: 'inline-grid place-items-center shrink-0 ' + cls, style: 'width:' + size + 'px;height:' + size + 'px',
  html: '<svg viewBox="0 0 24 24" width="' + size + '" height="' + size + '" aria-hidden="true">' + ICON[name] + '</svg>' });

let S = null;            // состояние из main
let page = 'play';
let animateNext = true;  // fade-in только при смене вкладки, а не при каждом обновлении состояния

const T = (s) => I18N.T(s);
const TR_ATTRS = ['placeholder', 'title', 'aria-label'];

function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'html') el.innerHTML = v; // только статичные SVG из этого проекта
    else el.setAttribute(k, v === true ? '' : TR_ATTRS.includes(k) ? T(v) : v);
  }
  for (const kid of kids.flat(Infinity)) {
    if (kid == null || kid === false) continue;
    el.append(kid.nodeType ? kid : document.createTextNode(T(String(kid))));
  }
  return el;
}

function initialsOf(name) {
  const words = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (!words.length) return 'DX';
  if (words.length >= 2) return (words[0][0] + words[1][0]).toUpperCase();
  return words[0].slice(0, 2).toUpperCase();
}

const $ = (s, r = document) => r.querySelector(s);

function hexToRgb(hex) {
  const n = parseInt(hex, 16);
  return ((n >> 16) & 255) + ' ' + ((n >> 8) & 255) + ' ' + (n & 255);
}

function applyAccent() {
  document.documentElement.style.setProperty('--accent', hexToRgb(S.settings.accent || 'F97316'));
}

function isVideoMedia(s) {
  if (!s || !s.bgMedia) return false;
  if (s.bgMediaType === 'video') return true;
  if (s.bgMediaType === 'image') return false;
  return /^data:video\//i.test(s.bgMedia) || /\.(mp4|webm|mov|m4v|ogv)(\?.*)?$/i.test(s.bgMedia);
}

function applyBackground() {
  const root = $('#bg-media-root');
  if (!root || !S || !S.settings) return;
  const src = String(S.settings.bgMedia || '').trim();
  if (!src) {
    root.textContent = '';
    root.classList.add('hidden');
    root.dataset.src = '';
    document.body.classList.remove('has-custom-bg');
    return;
  }
  const opacity = Math.max(5, Math.min(100, Number(S.settings.bgOpacity) || 35)) / 100;
  root.classList.remove('hidden');
  root.style.opacity = String(opacity);
  document.body.classList.add('has-custom-bg');

  const wantVideo = isVideoMedia(S.settings);
  const wantKind = wantVideo ? 'video' : 'image';
  if (root.dataset.src === src && root.dataset.kind === wantKind && root.firstChild) {
    if (wantVideo && root.firstChild.tagName === 'VIDEO') {
      root.firstChild.muted = true;
      root.firstChild.defaultMuted = true;
      root.firstChild.volume = 0;
    }
    return;
  }
  root.textContent = '';
  root.dataset.src = src;
  root.dataset.kind = wantKind;
  if (wantVideo) {
    const vid = document.createElement('video');
    vid.className = 'w-full h-full object-cover pointer-events-none select-none';
    vid.autoplay = true;
    vid.loop = true;
    vid.muted = true;
    vid.defaultMuted = true;
    vid.playsInline = true;
    vid.volume = 0;
    vid.setAttribute('muted', '');
    vid.setAttribute('playsinline', '');
    vid.setAttribute('loop', '');
    vid.setAttribute('autoplay', '');
    vid.addEventListener('volumechange', () => {
      if (!vid.muted || vid.volume !== 0) {
        vid.muted = true;
        vid.volume = 0;
      }
    });
    vid.src = src;
    root.append(vid);
    const p = vid.play();
    if (p && typeof p.catch === 'function') p.catch(() => {});
  } else {
    const img = document.createElement('img');
    img.className = 'w-full h-full object-cover pointer-events-none select-none';
    img.draggable = false;
    img.alt = '';
    img.src = src;
    root.append(img);
  }
}

function toast(text, kind) {
  const color = kind === 'bad' ? 'border-bad/60 text-bad' : kind === 'ok' ? 'border-ok/60 text-ok' : 'border-line text-ink';
  const t = h('div', { class: 'fade-in card px-4 py-3 max-w-sm text-[12px] ' + color }, text);
  $('#toasts').append(t);
  if (kind === 'ok' && typeof DXAudio !== 'undefined') DXAudio.playSfx('orb');
  setTimeout(() => t.remove(), kind === 'bad' ? 7000 : 3500);
}

/** Вызов API: бросает ошибку и показывает тост, если main вернул ok:false. */
async function call(fn, ...args) {
  const r = await fn(...args);
  if (!r.ok) {
    if (r.code !== 'ABORTED') toast(r.error, 'bad'); // отмена пользователем — не ошибка

    const e = new Error(r.error);
    e.code = r.code;
    throw e;
  }
  return r.data;
}

async function act(fn, ...args) {
  try { return await call(fn, ...args); } catch (_) { return undefined; }
}

const currentInstance = () => S.instances.find((i) => i.id === S.settings.selectedInstance) || S.instances[0];
const currentAccount = () => S.accounts.find((a) => a.id === S.settings.selectedAccount);

// ============================================================ модальные окна и меню

let closeModal = () => {};

/** Модалка по центру. actions(close) → массив кнопок; можно не передавать. */
function modal(title, body, actions, width) {
  const root = $('#modal-root');
  const close = () => { root.textContent = ''; closeModal = () => {}; };
  closeModal = close;
  const box = h('div', { class: 'pop-in card max-w-[92vw] p-6 flex flex-col gap-4', style: 'width:' + (width || 460) + 'px' },
    title ? h('div', { class: 'flex items-center justify-between' }, h('h3', { class: 'text-[16px]' }, title),
      h('button', { class: 'text-dim hover:text-ink', 'aria-label': 'Закрыть', onclick: close }, svg('close', 18))) : null,
    body, actions ? h('div', { class: 'flex justify-end gap-2' }, actions(close)) : null);
  root.textContent = '';
  root.append(h('div', { class: 'fixed inset-0 z-40 bg-black/80 grid place-items-center', onmousedown: (e) => { if (e.target === e.currentTarget) close(); } }, box));
  if (typeof DXAudio !== 'undefined') DXAudio.playSfx('pop');
  return close;
}

let closePop = null;

/** Выпадающее меню у элемента anchor. build(close) → содержимое. place: 'below' | 'above'. */
function popover(anchor, build, { place = 'below', align = 'left', width } = {}) {
  if (closePop) closePop();
  const r = anchor.getBoundingClientRect();
  const box = h('div', { class: 'pop-in card p-2 fixed z-30 flex flex-col gap-1 max-h-[70vh] overflow-y-auto', style: 'visibility:hidden' });
  const close = () => { box.remove(); document.removeEventListener('mousedown', out, true); closePop = null; };
  const out = (e) => { if (!box.contains(e.target) && !anchor.contains(e.target)) close(); };
  closePop = close;
  box.append(...[].concat(build(close)).flat(Infinity).filter((x) => x != null && x !== false)); // build может вернуть вложенные массивы (списки аккаунтов, профилей)
  document.body.append(box);
  if (typeof DXAudio !== 'undefined') DXAudio.playSfx('pop');
  const w = width || Math.max(r.width, 240);
  box.style.width = w + 'px';
  let left = align === 'right' ? r.right - w : r.left;
  left = Math.max(8, Math.min(left, window.innerWidth - w - 8));
  box.style.left = left + 'px';
  if (place === 'above') box.style.bottom = (window.innerHeight - r.top + 8) + 'px';
  else box.style.top = (r.bottom + 8) + 'px';
  box.style.visibility = '';
  setTimeout(() => document.addEventListener('mousedown', out, true), 0);
  return close;
}

document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  if (closePop) closePop();
  else closeModal();
});

// ============================================================ аватары (голова скина)

/** Голова 8×8 из скина (с наложением шляпы). src = data:URL или null — тогда рисуем стандартную. */
function headCanvas(size, src) {
  const c = h('canvas', { width: 8, height: 8, class: 'rounded-lg shrink-0', style: 'width:' + size + 'px;height:' + size + 'px;image-rendering:pixelated' });
  const g = c.getContext('2d');
  g.imageSmoothingEnabled = false;
  const fallback = () => {
    // стандартная голова — своя пиксель-арт заготовка
    const rows = ['HHHHHHHH', 'HHHHHHHH', 'HSSSSSSH', 'SSSSSSSS', 'SESSSSES', 'SSSSSSSS', 'SSMMMMSS', 'SSSSSSSS'];
    const col = { H: '#3A2B22', S: '#D9A98A', E: '#27406B', M: '#A8624A' };
    rows.forEach((row, y) => [...row].forEach((ch, x) => { g.fillStyle = col[ch]; g.fillRect(x, y, 1, 1); }));
  };
  if (!src) { fallback(); return c; }
  const img = new Image();
  img.onload = () => { g.clearRect(0, 0, 8, 8); g.drawImage(img, 8, 8, 8, 8, 0, 0, 8, 8); g.drawImage(img, 40, 8, 8, 8, 0, 0, 8, 8); };
  img.onerror = fallback;
  img.src = src;
  return c;
}

/** Скин, который сейчас опубликован под ником аккаунта (или null). */
function skinOf(acc) {
  if (!acc || !K) return null;
  const id = (K.active || {})[acc.name.toLowerCase()];
  const it = id && K.list.find((x) => x.id === id);
  return it ? it.data : null;
}
let K = null; // состояние скинов {list, active}

const avatar = (acc, size) => headCanvas(size, skinOf(acc));

/** Даты и текст */
function fmtDate(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  return isNaN(d) ? '' : d.toLocaleDateString(I18N.locale(), { day: 'numeric', month: 'long', year: 'numeric' });
}

const fmtNum = (n) => (n >= 1e6 ? (n / 1e6).toFixed(1).replace(/\.0$/, '') + ' млн' : n >= 1e3 ? (n / 1e3).toFixed(n >= 1e4 ? 0 : 1).replace(/\.0$/, '') + ' тыс.' : String(n));

const LOADER_ICONS = {
  dx: '../assets/loaders/dx.png',
  vanilla: '../assets/loaders/vanilla.png',
  fabric: '../assets/loaders/fabric.png',
  forge: '../assets/loaders/forge.png',
  neoforge: '../assets/loaders/neoforge.png'
};

const LOADER_NAMES = {
  dx: 'DX Visuals',
  vanilla: 'Vanilla',
  fabric: 'Fabric',
  forge: 'Forge',
  neoforge: 'NeoForge'
};

function instLoaderId(inst) {
  if (!inst) return 'dx';
  if (inst.loaderOrigin && LOADER_ICONS[inst.loaderOrigin]) return inst.loaderOrigin;
  if (inst.loader && LOADER_ICONS[inst.loader]) return inst.loader;
  if (inst.kind === 'standard') return 'dx';
  if ((inst.fabric || inst.forge) && inst.darkx !== false && S && S.darkxVersions && S.darkxVersions.includes(inst.mc)) return 'dx';
  if (inst.fabric) return 'fabric';
  if (inst.forge) return 'forge';
  return 'vanilla';
}

function instLoaderName(inst) {
  return LOADER_NAMES[instLoaderId(inst)] || 'Fabric';
}

function instIconBadge(inst, size = 80, radius = 24) {
  const r = radius >= 999 ? '9999px' : radius + 'px';
  if (inst && inst.icon) {
    return h('div', {
      class: 'overflow-hidden shrink-0 shadow-xl border border-white/15 bg-black/50',
      style: 'width:' + size + 'px;height:' + size + 'px;border-radius:' + r
    }, h('img', { src: inst.icon, alt: '', draggable: 'false', class: 'w-full h-full object-cover' }));
  }
  const fontSize = Math.max(14, Math.round(size * 0.39));
  return h('div', {
    class: 'grid place-items-center shrink-0 font-extrabold text-white select-none shadow-xl',
    style: 'width:' + size + 'px;height:' + size + 'px;border-radius:' + r
      + ';font-size:' + fontSize + 'px;background:rgba(16,16,20,0.68);backdrop-filter:blur(12px);border:1px solid rgba(255,255,255,0.14)'
  }, initialsOf(inst ? inst.name : 'DX'));
}

function fmtLastPlayed(ts) {
  if (!ts) return T('недавно');
  const d = new Date(ts);
  if (isNaN(d)) return T('недавно');
  const now = new Date();
  if (d.toDateString() === now.toDateString()) {
    return d.toLocaleTimeString(I18N.locale(), { hour: '2-digit', minute: '2-digit' });
  }
  return d.toLocaleDateString(I18N.locale(), { day: 'numeric', month: 'long' });
}

// ============================================================ загрузочный экран с шайн-логотипом

const DXSplash = (() => {
  let root = null;
  let shownAt = 0;
  let hiding = false;

  function ensureStyles() {
    if (document.getElementById('darkx-fx-styles')) return;
    const style = document.createElement('style');
    style.id = 'darkx-fx-styles';
    style.textContent = `
      @keyframes dxLogoBurn {
        0%, 100% { filter: drop-shadow(0 0 14px rgba(196, 196, 210, 0.34)) drop-shadow(0 0 34px rgba(152, 152, 166, 0.16)); opacity: 0.94; }
        50% { filter: drop-shadow(0 0 22px rgba(235, 235, 245, 0.54)) drop-shadow(0 0 46px rgba(182, 182, 198, 0.28)); opacity: 1; }
      }
      @keyframes dxSplashHaloPulse {
        0%, 100% { transform: scale(0.95); opacity: 0.45; }
        50% { transform: scale(1.06); opacity: 0.8; }
      }
      @keyframes dxSplashBar {
        0% { transform: translateX(-110%); }
        100% { transform: translateX(220%); }
      }
      #dx-splash {
        position: fixed;
        inset: 0;
        z-index: 9999;
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        gap: 22px;
        background: radial-gradient(circle at 50% 44%, #141418 0%, #09090b 55%, #040405 100%);
        opacity: 1;
        transform: scale(1);
        transition: opacity 420ms cubic-bezier(.22, 1, .36, 1), transform 420ms cubic-bezier(.22, 1, .36, 1);
        user-select: none;
        pointer-events: all;
      }
      #dx-splash.is-leaving {
        opacity: 0;
        transform: scale(1.03);
        pointer-events: none;
      }
      .dx-splash-logo-wrap {
        position: relative;
        width: 122px;
        height: 122px;
        display: grid;
        place-items: center;
      }
      .dx-splash-halo {
        position: absolute;
        inset: -24px;
        border-radius: 9999px;
        background: radial-gradient(circle, rgba(210, 210, 222, 0.24) 0%, rgba(140, 140, 152, 0.08) 50%, transparent 74%);
        filter: blur(14px);
        animation: dxSplashHaloPulse 2.3s ease-in-out infinite;
        pointer-events: none;
      }
      .dx-splash-svg {
        position: relative;
        z-index: 1;
        width: 112px;
        height: 112px;
        animation: dxLogoBurn 2.3s ease-in-out infinite;
      }
      .dx-splash-bar-track {
        width: 132px;
        height: 2px;
        border-radius: 9999px;
        background: rgba(255, 255, 255, 0.08);
        overflow: hidden;
      }
      .dx-splash-bar-fill {
        width: 52%;
        height: 100%;
        border-radius: 9999px;
        background: linear-gradient(90deg, transparent, rgba(220, 220, 230, 0.85), transparent);
        animation: dxSplashBar 1.25s cubic-bezier(.4, 0, .2, 1) infinite;
      }
    `;
    (document.head || document.documentElement).appendChild(style);
  }

  function greyLogoSvg() {
    return '<svg class="dx-splash-svg" viewBox="0 0 160 160" aria-hidden="true">'
      + '<defs>'
      + '  <linearGradient id="dx-grey-base" x1="20" y1="20" x2="140" y2="140" gradientUnits="userSpaceOnUse">'
      + '    <stop offset="0%" stop-color="#C8C8D0"/>'
      + '    <stop offset="50%" stop-color="#9696A0"/>'
      + '    <stop offset="100%" stop-color="#767680"/>'
      + '  </linearGradient>'
      + '  <linearGradient id="dx-grey-slash" x1="30" y1="130" x2="130" y2="30" gradientUnits="userSpaceOnUse">'
      + '    <stop offset="0%" stop-color="#8A8A94"/>'
      + '    <stop offset="50%" stop-color="#B4B4BE"/>'
      + '    <stop offset="100%" stop-color="#8A8A94"/>'
      + '  </linearGradient>'
      + '  <linearGradient id="dx-shine-sweep" x1="-60" y1="-20" x2="50" y2="90" gradientUnits="userSpaceOnUse">'
      + '    <stop offset="0%" stop-color="#FFFFFF" stop-opacity="0"/>'
      + '    <stop offset="32%" stop-color="#F4F4F8" stop-opacity="0.18"/>'
      + '    <stop offset="50%" stop-color="#FFFFFF" stop-opacity="0.96"/>'
      + '    <stop offset="68%" stop-color="#F4F4F8" stop-opacity="0.18"/>'
      + '    <stop offset="100%" stop-color="#FFFFFF" stop-opacity="0"/>'
      + '    <animateTransform attributeName="gradientTransform" type="translate" values="-180 -60; 250 130; 250 130" keyTimes="0; 0.72; 1" dur="2.1s" repeatCount="indefinite"/>'
      + '  </linearGradient>'
      + '</defs>'
      + '<g>'
      + '  <g fill="url(#dx-grey-base)"><circle cx="30.5" cy="30.5" r="10"/><circle cx="129.5" cy="129.5" r="10"/></g>'
      + '  <g stroke="url(#dx-grey-base)" stroke-width="12.5" fill="none"><line x1="36" y1="36" x2="65.5" y2="65.5"/><line x1="94" y1="94" x2="124" y2="124"/></g>'
      + '  <line x1="127.5" y1="29.5" x2="31" y2="127" stroke="url(#dx-grey-slash)" stroke-width="12.5" stroke-linecap="round"/>'
      + '</g>'
      + '<g>'
      + '  <g fill="url(#dx-shine-sweep)"><circle cx="30.5" cy="30.5" r="10"/><circle cx="129.5" cy="129.5" r="10"/></g>'
      + '  <g stroke="url(#dx-shine-sweep)" stroke-width="12.5" fill="none"><line x1="36" y1="36" x2="65.5" y2="65.5"/><line x1="94" y1="94" x2="124" y2="124"/></g>'
      + '  <line x1="127.5" y1="29.5" x2="31" y2="127" stroke="url(#dx-shine-sweep)" stroke-width="12.5" stroke-linecap="round"/>'
      + '</g>'
      + '</svg>';
  }

  function mount() {
    if (root) return;
    ensureStyles();
    const attach = () => {
      if (root || !document.body) return;
      shownAt = Date.now();
      root = document.createElement('div');
      root.id = 'dx-splash';
      root.setAttribute('aria-label', 'DarkX Launcher');
      root.innerHTML = '<div class="dx-splash-logo-wrap">'
        + '<div class="dx-splash-halo"></div>'
        + greyLogoSvg()
        + '</div>'
        + '<div style="display:flex;flex-direction:column;align-items:center;gap:10px">'
        + '<div style="font-size:12px;font-weight:800;letter-spacing:0.32em;color:rgba(205,205,214,0.72)">DARKX</div>'
        + '<div class="dx-splash-bar-track"><div class="dx-splash-bar-fill"></div></div>'
        + '</div>';
      document.body.appendChild(root);
    };
    if (document.body) attach();
    else document.addEventListener('DOMContentLoaded', attach, { once: true });
  }

  function hide(minShowMs = 1550) {
    if (!root || hiding) return;
    hiding = true;
    const wait = Math.max(0, minShowMs - (Date.now() - shownAt));
    setTimeout(() => {
      if (!root) return;
      root.classList.add('is-leaving');
      setTimeout(() => {
        if (root) {
          root.remove();
          root = null;
        }
      }, 450);
    }, wait);
  }

  return { mount, hide };
})();

DXSplash.mount();

// ============================================================ аудио-движок (фоновая музыка + звуки + MC ассеты)

const DXAudio = (() => {
  let ctx = null;
  let musicBus = null;
  let sfxBus = null;
  let delayNode = null;
  let delayFilter = null;
  let musicTimer = null;
  let fadeStopTimer = null;
  let musicRunning = false;
  let stepIndex = 0;
  let activeMusicNodes = new Set();

  let musicEnabled = true;
  let sfxEnabled = true;
  let musicVol = 0.35;
  let sfxVol = 0.65;
  let winActive = typeof document !== 'undefined' ? (!document.hidden && document.hasFocus()) : true;

  const mcBuffers = {};
  let mcLoaded = false;

  // Атмосферная прогрессия (Am9 -> Fmaj7 -> Dm9 -> Em7)
  const CHORDS = [
    { root: 110.0, notes: [220.0, 261.63, 329.63, 392.0, 493.88], arp: [440.0, 523.25, 659.25, 493.88, 659.25, 587.33, 523.25, 392.0] },
    { root: 87.31, notes: [174.61, 220.0, 261.63, 329.63, 440.0], arp: [349.23, 440.0, 523.25, 659.25, 523.25, 440.0, 392.0, 329.63] },
    { root: 73.42, notes: [146.83, 174.61, 220.0, 261.63, 329.63], arp: [293.66, 349.23, 440.0, 523.25, 659.25, 523.25, 440.0, 349.23] },
    { root: 82.41, notes: [164.81, 196.0, 246.94, 293.66, 392.0], arp: [329.63, 392.0, 493.88, 587.33, 493.88, 392.0, 329.63, 293.66] }
  ];

  function createCtx() {
    if (ctx) return ctx;
    const Ctor = window.AudioContext || window.webkitAudioContext;
    if (!Ctor) return null;
    try {
      ctx = new Ctor();
      musicBus = ctx.createGain();
      musicBus.gain.value = 0;

      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -16;
      comp.ratio.value = 3;
      musicBus.connect(comp);
      comp.connect(ctx.destination);

      delayNode = ctx.createDelay(1.0);
      delayNode.delayTime.value = 0.405;
      delayFilter = ctx.createBiquadFilter();
      delayFilter.type = 'lowpass';
      delayFilter.frequency.value = 1450;
      const fb = ctx.createGain();
      fb.gain.value = 0.28;
      delayNode.connect(delayFilter);
      delayFilter.connect(fb);
      fb.connect(delayNode);
      delayFilter.connect(musicBus);

      sfxBus = ctx.createGain();
      sfxBus.gain.value = 1;
      sfxBus.connect(ctx.destination);
    } catch (_) {
      ctx = null;
    }
    return ctx;
  }

  function targetMusicGain() {
    if (!musicEnabled || !winActive || musicVol <= 0.001) return 0;
    return Math.pow(musicVol, 1.35) * 0.34;
  }

  function trackNode(node) {
    activeMusicNodes.add(node);
    node.onended = () => activeMusicNodes.delete(node);
  }

  function playPadChord(chord, durSec) {
    if (!ctx || !musicBus) return;
    const now = ctx.currentTime + 0.02;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(620, now);
    lp.frequency.linearRampToValueAtTime(980, now + durSec * 0.45);
    lp.frequency.linearRampToValueAtTime(560, now + durSec);

    const chordEnv = ctx.createGain();
    chordEnv.gain.setValueAtTime(0.0001, now);
    chordEnv.gain.linearRampToValueAtTime(0.24, now + 0.85);
    chordEnv.gain.setValueAtTime(0.22, now + durSec - 0.8);
    chordEnv.gain.exponentialRampToValueAtTime(0.0001, now + durSec + 0.4);

    lp.connect(chordEnv);
    chordEnv.connect(musicBus);

    for (let i = 0; i < chord.notes.length; i++) {
      const freq = chord.notes[i];
      const o1 = ctx.createOscillator();
      const o2 = ctx.createOscillator();
      o1.type = 'triangle';
      o2.type = 'sine';
      o1.frequency.setValueAtTime(freq, now);
      o2.frequency.setValueAtTime(freq, now);
      o1.detune.setValueAtTime(-5, now);
      o2.detune.setValueAtTime(5, now);
      const vg = ctx.createGain();
      vg.gain.value = i === 0 ? 0.24 : 0.16;
      o1.connect(vg);
      o2.connect(vg);
      vg.connect(lp);
      trackNode(o1);
      trackNode(o2);
      o1.start(now);
      o2.start(now);
      o1.stop(now + durSec + 0.45);
      o2.stop(now + durSec + 0.45);
    }

    // Мягкий глубокий бас
    const bass = ctx.createOscillator();
    const bassGain = ctx.createGain();
    bass.type = 'sine';
    bass.frequency.setValueAtTime(chord.root, now);
    bassGain.gain.setValueAtTime(0.0001, now);
    bassGain.gain.linearRampToValueAtTime(0.32, now + 0.12);
    bassGain.gain.exponentialRampToValueAtTime(0.0001, now + durSec * 0.92);
    bass.connect(bassGain);
    bassGain.connect(musicBus);
    trackNode(bass);
    bass.start(now);
    bass.stop(now + durSec + 0.1);
  }

  function playPluckNote(freq, accent) {
    if (!ctx || !musicBus || !delayNode) return;
    const now = ctx.currentTime + 0.02;
    const osc = ctx.createOscillator();
    const sub = ctx.createOscillator();
    const lp = ctx.createBiquadFilter();
    const env = ctx.createGain();

    osc.type = 'triangle';
    sub.type = 'sine';
    osc.frequency.setValueAtTime(freq, now);
    sub.frequency.setValueAtTime(freq * 2, now);

    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(2200, now);
    lp.frequency.exponentialRampToValueAtTime(680, now + 0.55);

    const peak = accent ? 0.14 : 0.085;
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(peak, now + 0.018);
    env.gain.exponentialRampToValueAtTime(0.0001, now + 0.92);

    const subGain = ctx.createGain();
    subGain.gain.value = 0.18;

    osc.connect(lp);
    sub.connect(subGain);
    subGain.connect(lp);
    lp.connect(env);
    env.connect(musicBus);
    env.connect(delayNode);

    trackNode(osc);
    trackNode(sub);
    osc.start(now);
    sub.start(now);
    osc.stop(now + 0.96);
    sub.stop(now + 0.96);
  }

  function musicTick() {
    if (!shouldPlayMusic() || !ctx || ctx.state !== 'running') return;
    const chordIdx = Math.floor(stepIndex / 8) % CHORDS.length;
    const stepInBar = stepIndex % 8;
    const chord = CHORDS[chordIdx];

    if (stepInBar === 0) {
      playPadChord(chord, 3.24);
    }
    if (stepInBar % 2 === 0 || Math.random() > 0.35) {
      const note = chord.arp[stepInBar];
      const octaveBoost = stepIndex % 16 === 11 ? 2 : 1;
      playPluckNote(note * octaveBoost, stepInBar === 0 || stepInBar === 4);
    }
    stepIndex++;
  }

  function shouldPlayMusic() {
    return musicEnabled && winActive && musicVol > 0.001;
  }

  function stopMusicLoop(immediate) {
    if (musicTimer) {
      clearInterval(musicTimer);
      musicTimer = null;
    }
    musicRunning = false;
    if (!ctx || !musicBus) return;
    const now = ctx.currentTime;
    musicBus.gain.cancelScheduledValues(now);
    if (immediate) {
      musicBus.gain.setValueAtTime(0, now);
    } else {
      musicBus.gain.setTargetAtTime(0, now, 0.055);
    }
    clearTimeout(fadeStopTimer);
    fadeStopTimer = setTimeout(() => {
      if (musicRunning) return;
      for (const n of Array.from(activeMusicNodes)) {
        try { n.stop(); } catch (_) {}
      }
      activeMusicNodes.clear();
    }, immediate ? 20 : 240);
  }

  function startMusicLoop() {
    clearTimeout(fadeStopTimer);
    if (!shouldPlayMusic()) return;
    if (!createCtx()) return;
    if (ctx.state === 'suspended') {
      ctx.resume().then(() => {
        if (shouldPlayMusic() && !musicRunning) startMusicLoop();
      }).catch(() => {});
      return;
    }
    const now = ctx.currentTime;
    const tgt = targetMusicGain();
    musicBus.gain.cancelScheduledValues(now);
    musicBus.gain.setTargetAtTime(tgt, now, 0.28);

    if (!musicRunning) {
      musicRunning = true;
      musicTick();
      musicTimer = setInterval(musicTick, 405);
    }
  }

  function updateMusicPlayback() {
    if (shouldPlayMusic()) startMusicLoop();
    else stopMusicLoop(false);
  }

  function decodeBase64DataUrl(dataUrl) {
    const idx = String(dataUrl || '').indexOf(',');
    if (idx < 0) return null;
    const b64 = dataUrl.slice(idx + 1);
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes.buffer;
  }

  async function loadMcSounds() {
    if (mcLoaded) return;
    mcLoaded = true;
    if (typeof api === 'undefined' || typeof api.mcSounds !== 'function') return;
    try {
      const r = await api.mcSounds();
      const map = r && r.ok ? r.data : r;
      if (!map || typeof map !== 'object') return;
      const c = createCtx();
      if (!c) return;
      await Promise.all(Object.entries(map).map(async ([name, url]) => {
        if (!url) return;
        try {
          const ab = decodeBase64DataUrl(url);
          if (!ab) return;
          mcBuffers[name] = await c.decodeAudioData(ab);
        } catch (_) {}
      }));
    } catch (_) {}
  }

  function playBuffer(buf, rate, gainVal) {
    if (!ctx || !sfxBus || !buf) return false;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = rate;
    const g = ctx.createGain();
    g.gain.value = gainVal;
    src.connect(g);
    g.connect(sfxBus);
    src.start(0);
    return true;
  }

  function synthSfx(type, vol) {
    if (!ctx || !sfxBus) return;
    const now = ctx.currentTime;
    if (type === 'click' || type === 'tab') {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      const f0 = type === 'tab' ? 520 : 320;
      const f1 = type === 'tab' ? 680 : 165;
      osc.frequency.setValueAtTime(f0, now);
      osc.frequency.exponentialRampToValueAtTime(f1, now + 0.032);
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(0.16 * vol, now + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.038);
      osc.connect(g);
      g.connect(sfxBus);
      osc.start(now);
      osc.stop(now + 0.045);
      return;
    }
    if (type === 'pop') {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(340, now);
      osc.frequency.exponentialRampToValueAtTime(620, now + 0.045);
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(0.14 * vol, now + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.06);
      osc.connect(g);
      g.connect(sfxBus);
      osc.start(now);
      osc.stop(now + 0.065);
      return;
    }
    if (type === 'orb') {
      const base = 660 * (0.9 + Math.random() * 0.24);
      [0, 0.045].forEach((offset, i) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sine';
        const f = i === 0 ? base : base * 1.498;
        osc.frequency.setValueAtTime(f, now + offset);
        osc.frequency.exponentialRampToValueAtTime(f * 1.06, now + offset + 0.12);
        g.gain.setValueAtTime(0.0001, now + offset);
        g.gain.linearRampToValueAtTime(0.18 * vol, now + offset + 0.008);
        g.gain.exponentialRampToValueAtTime(0.0001, now + offset + 0.16);
        osc.connect(g);
        g.connect(sfxBus);
        osc.start(now + offset);
        osc.stop(now + offset + 0.18);
      });
      return;
    }
    if (type === 'levelup') {
      [523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
        const t = now + i * 0.065;
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, t);
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(0.15 * vol, t + 0.01);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.24);
        osc.connect(g);
        g.connect(sfxBus);
        osc.start(t);
        osc.stop(t + 0.26);
      });
    }
  }

  let queuedClick = null;

  function playSfx(type = 'click') {
    if (type !== 'click' && type !== 'tab' && queuedClick) {
      clearTimeout(queuedClick);
      queuedClick = null;
    }
    if (!sfxEnabled || sfxVol <= 0.001) return;
    if (!createCtx()) return;
    const run = () => {
      const v = Math.pow(sfxVol, 1.1);
      if (type === 'orb' && mcBuffers.orb) {
        playBuffer(mcBuffers.orb, 0.78 + Math.random() * 0.42, 0.46 * v);
        return;
      }
      if (type === 'levelup' && mcBuffers.levelup) {
        playBuffer(mcBuffers.levelup, 1.0, 0.44 * v);
        return;
      }
      if (type === 'pop' && (mcBuffers.pop || mcBuffers.click)) {
        const b = mcBuffers.pop || mcBuffers.click;
        playBuffer(b, mcBuffers.pop ? 1.0 : 1.18, 0.34 * v);
        return;
      }
      if ((type === 'click' || type === 'tab') && mcBuffers.click) {
        const rate = type === 'tab' ? 1.24 : (0.96 + Math.random() * 0.08);
        playBuffer(mcBuffers.click, rate, (type === 'tab' ? 0.28 : 0.38) * v);
        return;
      }
      synthSfx(type, v);
    };
    if (ctx.state === 'suspended') {
      ctx.resume().then(run).catch(() => {});
    } else {
      run();
    }
  }

  function scheduleTap(type) {
    if (queuedClick) clearTimeout(queuedClick);
    queuedClick = setTimeout(() => {
      queuedClick = null;
      playSfx(type);
    }, 0);
  }

  function syncSettings(s) {
    if (!s) return;
    musicEnabled = s.musicEnabled !== false;
    sfxEnabled = s.sfxEnabled !== false;
    const mv = Number(s.musicVolume);
    const sv = Number(s.sfxVolume);
    musicVol = Number.isFinite(mv) ? Math.max(0, Math.min(1, mv / 100)) : 0.35;
    sfxVol = Number.isFinite(sv) ? Math.max(0, Math.min(1, sv / 100)) : 0.65;
    updateMusicPlayback();
  }

  function setWindowActive(active) {
    winActive = Boolean(active) && !document.hidden;
    updateMusicPlayback();
  }

  function unlockOnGesture() {
    createCtx();
    if (ctx && ctx.state === 'suspended') {
      ctx.resume().then(() => updateMusicPlayback()).catch(() => {});
    } else {
      updateMusicPlayback();
    }
  }

  function init(initialSettings, initialActive) {
    if (typeof initialActive === 'boolean') winActive = initialActive && !document.hidden;
    syncSettings(initialSettings);
    loadMcSounds();

    window.addEventListener('pointerdown', unlockOnGesture, { passive: true, capture: true });
    window.addEventListener('keydown', unlockOnGesture, { passive: true, capture: true });
    window.addEventListener('blur', () => setWindowActive(false));
    window.addEventListener('focus', () => setWindowActive(true));
    document.addEventListener('visibilitychange', () => setWindowActive(!document.hidden && document.hasFocus()));

    if (typeof api !== 'undefined' && typeof api.onWinFocus === 'function') {
      api.onWinFocus(({ active }) => setWindowActive(active));
    }

    // Глобальные звуки кликов и переключения вкладок
    document.addEventListener('click', (e) => {
      const btn = e.target && e.target.closest ? e.target.closest('button, .btn, .rail, .pill-btn, input[type="checkbox"]') : null;
      if (!btn || btn.disabled) return;
      if (btn.classList.contains('play-go')) {
        playSfx('orb');
        return;
      }
      if (btn.classList.contains('rail')) {
        scheduleTap('tab');
        return;
      }
      scheduleTap('click');
    }, true);
  }

  return { init, syncSettings, setWindowActive, playSfx };
})();


