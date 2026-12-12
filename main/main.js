'use strict';
const { app, BrowserWindow, ipcMain, shell, safeStorage, session, dialog } = require('electron');
const path = require('path');
const fs = require('fs');
const { pathToFileURL } = require('url');

app.setName('DarkXLauncher');
// Папка данных: %APPDATA%\DarkXLauncher (DXL_DATA — для тестов)
app.setPath('userData', process.env.DXL_DATA || path.join(app.getPath('appData'), 'DarkXLauncher'));

const store = require('./lib/store');
const P = require('./lib/paths');
const accounts = require('./lib/accounts');
const authlib = require('./lib/authlib');
const V = require('./lib/versions');
const installer = require('./lib/installer');
const launch = require('./lib/launch');
const releases = require('./lib/releases');
const modhub = require('./lib/modhub');
const skins = require('./lib/skins');
const updater = require('./lib/updater');
const ping = require('./lib/ping');
const importers = require('./lib/importers');
const ai = require('./lib/ai');
const crash = require('./lib/crash');
const packshare = require('./lib/packshare');
const I18N = require('../renderer/i18n');
const T = (x) => I18N.T(x);

// Реестр технических ID сборок в оперативной памяти лаунчера (для MCP и внутренних тех. задач)
const instanceMemoryMap = new Map();

// Параметры сборки (ссылка на клиент, ключ CurseForge, Azure Client ID, адрес базы) задаются только здесь,
// в UI их нет. launcher.local.json (не в git) переопределяет launcher.config.json — туда кладём ключи.
const CONFIG = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'launcher.config.json'), 'utf8'));
try {
  Object.assign(CONFIG, JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'launcher.local.json'), 'utf8')));
} catch (_) { /* файла нет — используем launcher.config.json */ }
const DEFAULT_SETTINGS = {
  accent: 'F97316',
  selectedAccount: null,
  selectedInstance: 'darkx',
  javaPath: '',
  memoryMb: 4096,
  jvmArgs: '',
  onLaunch: 'minimize', // minimize | keep | close
  proxy: '',
  modsInstance: null, // профиль, выбранный в правой панели «Модов»
  modsSource: 'modrinth',
  lang: 'ru', // язык интерфейса: ru | en | uk | be
  autoUpdate: true, // проверять обновления лаунчера при запуске
  autoInstall: true, // и ставить их сами (при запуске)
  autoInstallTried: '', // версия, которую уже пытались поставить сами (защита от петли)
  activeSkins: {}, // ник (lower) → id скина, опубликованного в сеть DarkX
  servers: [], // сервера для быстрого входа: {id, name, host, port, icon}
  selectedServer: null, // id сервера, на который заходим сразу после запуска (null — просто запуск)
  bgMedia: '', // путь/URL фонового видео или изображения
  bgMediaType: '', // 'video' | 'image' | ''
  bgMediaName: '', // имя выбранного файла фона
  bgOpacity: 35, // прозрачность фонового медиа (5..100)
  musicEnabled: true, // фоновая музыка в лаунчере
  sfxEnabled: true, // звуковые эффекты интерфейса
  musicVolume: 35, // громкость музыки (0..100)
  sfxVolume: 65, // громкость эффектов (0..100)
  darkx189Added: false,
  launchedBefore: false
};

let win = null;
let child = null;
let state = 'idle'; // idle | installing | running
let msSignal = null;
let msWin = null;
let versionsCache = null;
let firstRun = false;
let playAbort = null; // AbortController текущей подготовки к запуску
let importAbort = null;

function settings() { return store.load('settings', DEFAULT_SETTINGS); }
function instances() { return store.load('instances', []); }

function syncInstanceMemory() {
  instanceMemoryMap.clear();
  const darkxVers = CONFIG.darkxMcVersions || [];
  for (const inst of instances()) {
    const orig = String(inst.loaderOrigin || '').toLowerCase();
    const isDx = orig === 'dx' || inst.kind === 'standard' || ((inst.fabric || inst.forge) && inst.darkx !== false && (!darkxVers.length || darkxVers.includes(inst.mc)));
    const isForge = !inst.fabric && (orig === 'forge' || !!inst.forge || (isDx && inst.mc === '1.8.9'));
    const loaderLabel = isDx
      ? (isForge ? 'Forge with integrated DX Mod' : 'Fabric with integrated DX Mod')
      : isForge
        ? 'Forge'
        : orig === 'neoforge'
          ? 'NeoForge'
          : (inst.fabric || orig === 'fabric')
            ? 'Fabric'
            : 'Vanilla';
    instanceMemoryMap.set(inst.id, {
      id: inst.id,
      name: inst.name,
      mc: inst.mc,
      mcUnderscore: String(inst.mc || '').replace(/\./g, '_'),
      modloader: loaderLabel,
      loaderOrigin: inst.loaderOrigin || (isDx ? 'dx' : isForge ? 'forge' : inst.fabric ? 'fabric' : 'vanilla'),
      lastPlayed: inst.lastPlayed || null
    });
  }
  return Array.from(instanceMemoryMap.values());
}

/** Настройки с подстановкой значений по умолчанию из launcher.config.json. */
function effective() {
  const s = settings();
  return {
    javaPath: s.javaPath,
    memoryMb: s.memoryMb,
    jvmArgs: s.jvmArgs,
    msClientId: CONFIG.msClientId || accounts.OFFICIAL_MS_CLIENT_ID,
    defaultMcVersion: CONFIG.defaultMcVersion || '1.21.11',
    darkxClientUrl: CONFIG.darkxClientUrl || '',
    darkxClientUrls: CONFIG.darkxClientUrls || {},
    darkxClientFile: CONFIG.darkxClientFile || 'darkx-visuals.jar',
    darkxMcVersions: CONFIG.darkxMcVersions || [],
    releasesRepo: CONFIG.releasesRepo || '',
    launcherRepo: CONFIG.launcherRepo || '',
    curseforgeKey: CONFIG.curseforgeKey || '',
    firebaseUrl: CONFIG.firebaseUrl || '',
    githubToken: CONFIG.githubToken || '',
    openrouterKey: CONFIG.openrouterKey || ai.DEFAULT_OPENROUTER_KEY,
    openrouterModel: CONFIG.openrouterModel || ai.DEFAULT_OPENROUTER_MODEL
  };
}

function send(ch, payload) {
  if (win && !win.isDestroyed()) win.webContents.send(ch, payload);
}

function setState(s) {
  state = s;
  send('ev:state', { state });
}

function snapshot() {
  const s = settings();
  const memRegistry = syncInstanceMemory();
  return {
    settings: s,
    effective: {
      msClientId: !!effective().msClientId,
      darkxClientUrl: !!effective().darkxClientUrl,
      curseforge: !!effective().curseforgeKey,
      firebase: !!effective().firebaseUrl,
      ai: !!effective().openrouterKey
    },
    firstRun,
    accounts: accounts.list().map(accounts.publicView),
    instances: instances(),
    instanceRegistry: memRegistry,
    state,
    version: app.getVersion(),
    platform: process.platform + '-' + process.arch,
    root: P.root,
    defaultMc: CONFIG.defaultMcVersion,
    darkxVersions: CONFIG.darkxMcVersions || [],
    update: updater.current,
    winActive: isWindowActive()
  };
}

function isWindowActive() {
  return Boolean(win && !win.isDestroyed() && win.isFocused() && !win.isMinimized() && win.isVisible());
}

function boot() {
  store.init(app.getPath('userData'));
  I18N.setLang(settings().lang);
  P.init(path.join(app.getPath('userData'), 'game'));
  if (safeStorage && safeStorage.isEncryptionAvailable()) {
    accounts.setSealer({
      seal: (s) => 'e:' + safeStorage.encryptString(s).toString('base64'),
      open: (s) => (String(s).startsWith('e:')
        ? safeStorage.decryptString(Buffer.from(s.slice(2), 'base64'))
        : Buffer.from(String(s).slice(2), 'base64').toString('utf8'))
    });
  }
  const insts = instances();
  const s = settings();
  if (!insts.length) {
    insts.push(
      { id: 'darkx', name: 'DarkX ' + CONFIG.defaultMcVersion, mc: CONFIG.defaultMcVersion, loaderOrigin: 'dx', fabric: true, darkx: true, memoryMb: 0, kind: 'standard', lastPlayed: Date.now() - 3600000 },
      { id: 'darkx-1-21-4', name: 'DarkX 1.21.4', mc: '1.21.4', loaderOrigin: 'dx', fabric: true, darkx: true, memoryMb: 0, kind: 'standard', lastPlayed: Date.now() - 7200000 },
      { id: 'darkx-1-8-9', name: 'DarkX 1.8.9', mc: '1.8.9', loaderOrigin: 'dx', fabric: false, forge: true, darkx: true, memoryMb: 0, kind: 'standard', lastPlayed: Date.now() - 10800000 }
    );
    s.darkx189Added = true;
    store.save('instances');
  } else {
    if (insts.length === 1 && insts[0].id === 'darkx' && !insts.some((i) => i.mc === '1.21.4')) {
      insts.push({ id: 'darkx-1-21-4', name: 'DarkX 1.21.4', mc: '1.21.4', loaderOrigin: 'dx', fabric: true, darkx: true, memoryMb: 0, kind: 'standard', lastPlayed: Date.now() - 7200000 });
      store.save('instances');
    }
    if (!s.darkx189Added && !insts.some((i) => i.mc === '1.8.9' && (i.kind === 'standard' || i.darkx))) {
      insts.push({ id: 'darkx-1-8-9', name: 'DarkX 1.8.9', mc: '1.8.9', loaderOrigin: 'dx', fabric: false, forge: true, darkx: true, memoryMb: 0, kind: 'standard', lastPlayed: Date.now() - 10800000 });
      s.darkx189Added = true;
      store.save('instances');
    } else if (!s.darkx189Added) {
      s.darkx189Added = true;
    }
  }
  let dirtyInst = false;
  for (const i of insts) {
    if (!i.kind) i.kind = i.id === 'darkx' ? 'standard' : 'custom';
    // Если в старом instances.json в поле loader записали тип ('dx'/'fabric'), переносим в loaderOrigin,
    // так как поле loader используется только для точной числовой версии Fabric Loader (например '0.16.10')
    if (i.loader && !/^\d+\.\d+/.test(String(i.loader))) {
      i.loaderOrigin = i.loaderOrigin || i.loader;
      delete i.loader;
      dirtyInst = true;
    }
    if (i.mc === '1.8.9' && (i.loaderOrigin === 'dx' || i.darkx) && (i.fabric || !i.forge)) {
      i.fabric = false;
      i.forge = true;
      dirtyInst = true;
    }
  }
  if (dirtyInst) store.save('instances');
  if (!Array.isArray(s.servers)) s.servers = [];
  if (s.selectedServer && !s.servers.find((x) => x.id === s.selectedServer)) s.selectedServer = null;
  if (!s.selectedAccount && accounts.list().length) s.selectedAccount = accounts.list()[0].id;
  if (!insts.find((i) => i.id === s.selectedInstance)) s.selectedInstance = insts[0].id;
  if (s.modsInstance && !insts.find((i) => i.id === s.modsInstance)) s.modsInstance = null;
  firstRun = !s.launchedBefore;
  s.launchedBefore = true;
  store.save('settings');
}

function createWindow() {
  win = new BrowserWindow({
    width: 1180,
    height: 700,
    minWidth: 980,
    minHeight: 620,
    frame: false,
    backgroundColor: '#000000',
    title: 'DarkX Launcher',
    icon: path.join(__dirname, '..', 'assets', 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });
  win.removeMenu();
  win.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.on('closed', () => { win = null; });
  const pushFocus = () => send('ev:win-focus', { active: isWindowActive() });
  win.on('focus', pushFocus);
  win.on('blur', pushFocus);
  win.on('minimize', pushFocus);
  win.on('restore', pushFocus);
  win.on('show', pushFocus);
  win.on('hide', pushFocus);
  // проверка обновлений лаунчера через несколько секунд после старта; при включённой автоустановке сразу ставим
  setTimeout(() => {
    try {
      const s = settings();
      if (!s.autoUpdate || !effective().launcherRepo || !updater || typeof updater.check !== 'function') return;
      if (s.autoInstallTried && typeof updater.cmp === 'function' && updater.cmp(app.getVersion(), s.autoInstallTried) >= 0) {
        s.autoInstallTried = '';
        store.save('settings');
      }
      Promise.resolve().then(() => checkUpdate()).then((i) => {
        if (!i || !i.available) return;
        const auto = typeof updater.shouldAutoInstall === 'function'
          && updater.shouldAutoInstall({ settings: s, info: i, canInstall: canSelfUpdate(), busy: state !== 'idle' || updating });
        send('ev:update', Object.assign({}, i, { auto }));
        if (!auto) return;
        s.autoInstallTried = i.latest;
        store.save('settings');
        runUpdateInstall(i).catch((e) => send('ev:update-error', { error: friendly(e.message || String(e)) }));
      }).catch(() => { /* нет сети или релизов — молчим */ });
    } catch (_) { /* защита от любых синхронных ошибок в таймере */ }
  }, 4000);
}

// ======================================================================= IPC

/** Сетевые сбои — с подсказкой, что делать. */
function friendly(msg) {
  if (/API rate limit exceeded|Authenticated requests get a higher rate limit/i.test(msg)) {
    return 'Превышен лимит запросов к GitHub API — повтори через минуту или используй прямой режим.';
  }
  if (/ETIMEDOUT|ECONNRESET|ENOTFOUND|ECONNREFUSED|EAI_AGAIN|net::ERR_|timeout/i.test(msg)) {
    return msg + ' — нет связи с сервером. Проверь интернет или VPN, либо укажи прокси в Настройках → Сеть.';
  }
  return msg;
}

const handle = (name, fn) => ipcMain.handle(name, async (_e, ...args) => {
  try {
    return { ok: true, data: await fn(...args) };
  } catch (e) {
    return { ok: false, error: friendly(e.message || String(e)), code: e.code };
  }
});

/** Прокси для всех запросов лаунчера: свой из настроек или системный. */
function applyProxy() {
  const p = String(settings().proxy || '').trim();
  return session.defaultSession.setProxy(p ? { proxyRules: p } : { mode: 'system' });
}

handle('state', () => snapshot());

handle('win:min', () => win && win.minimize());
handle('win:max', () => { if (win) win.isMaximized() ? win.unmaximize() : win.maximize(); });
handle('win:close', () => win && win.close());
handle('win:active', () => isWindowActive());

const MC_SOUND_MAP = {
  orb: ['minecraft/sounds/random/orb.ogg'],
  click: ['minecraft/sounds/random/click.ogg', 'minecraft/sounds/ui/button/click1.ogg'],
  levelup: ['minecraft/sounds/random/levelup.ogg'],
  pop: ['minecraft/sounds/random/pop.ogg'],
  toast: ['minecraft/sounds/ui/toast/in.ogg', 'minecraft/sounds/random/orb.ogg']
};

function candidateAssetRoots() {
  const roots = [];
  if (P && P.root) roots.push(path.join(P.root, 'assets'));
  const appData = app.getPath('appData');
  const home = app.getPath('home');
  if (appData) {
    roots.push(
      path.join(appData, '.minecraft', 'assets'),
      path.join(appData, 'PrismLauncher', 'assets'),
      path.join(appData, 'LabyMod', 'assets'),
      path.join(appData, '.tlauncher', 'legacy', 'Minecraft', 'assets')
    );
  }
  if (home) {
    roots.push(
      path.join(home, '.minecraft', 'assets'),
      path.join(home, 'Library', 'Application Support', 'minecraft', 'assets')
    );
  }
  return Array.from(new Set(roots));
}

handle('audio:mcSounds', () => {
  const out = {};
  const need = Object.keys(MC_SOUND_MAP);
  for (const assetsDir of candidateAssetRoots()) {
    if (need.every((k) => out[k])) break;
    const indexesDir = path.join(assetsDir, 'indexes');
    const objectsDir = path.join(assetsDir, 'objects');
    if (!fs.existsSync(indexesDir) || !fs.existsSync(objectsDir)) continue;
    let indexFiles = [];
    try {
      indexFiles = fs.readdirSync(indexesDir)
        .filter((f) => f.endsWith('.json'))
        .map((f) => {
          const full = path.join(indexesDir, f);
          let mtime = 0;
          try { mtime = fs.statSync(full).mtimeMs || 0; } catch (_) {}
          return { full, mtime };
        })
        .sort((a, b) => b.mtime - a.mtime);
    } catch (_) {
      continue;
    }
    for (const idxFile of indexFiles) {
      if (need.every((k) => out[k])) break;
      let objs = null;
      try {
        const parsed = JSON.parse(fs.readFileSync(idxFile.full, 'utf8'));
        objs = parsed && parsed.objects;
      } catch (_) {
        continue;
      }
      if (!objs || typeof objs !== 'object') continue;
      for (const key of need) {
        if (out[key]) continue;
        for (const soundPath of MC_SOUND_MAP[key]) {
          const entry = objs[soundPath];
          const hash = entry && entry.hash;
          if (!hash || typeof hash !== 'string' || hash.length < 2) continue;
          const objPath = path.join(objectsDir, hash.slice(0, 2), hash);
          try {
            const st = fs.statSync(objPath);
            if (!st.isFile() || st.size <= 0 || st.size > 2 * 1024 * 1024) continue;
            const buf = fs.readFileSync(objPath);
            out[key] = 'data:audio/ogg;base64,' + buf.toString('base64');
            break;
          } catch (_) {}
        }
      }
    }
  }
  return out;
});

handle('external', (url) => {
  if (!/^https:\/\//.test(String(url))) throw new Error('Только https-ссылки');
  return shell.openExternal(url);
});

handle('settings:save', (patch) => {
  const s = settings();
  const allowed = Object.keys(DEFAULT_SETTINGS).filter((k) => !['activeSkins', 'launchedBefore', 'darkx189Added', 'servers', 'selectedServer'].includes(k));
  for (const k of Object.keys(patch || {})) if (allowed.includes(k)) s[k] = patch[k];
  s.memoryMb = Math.max(512, Math.min(32768, Number(s.memoryMb) || 4096));
  if ('bgOpacity' in (patch || {})) s.bgOpacity = Math.max(5, Math.min(100, Math.round(Number(s.bgOpacity) || 35)));
  if ('musicVolume' in (patch || {})) s.musicVolume = Math.max(0, Math.min(100, Math.round(Number(s.musicVolume))));
  if ('sfxVolume' in (patch || {})) s.sfxVolume = Math.max(0, Math.min(100, Math.round(Number(s.sfxVolume))));
  if ('musicEnabled' in (patch || {})) s.musicEnabled = Boolean(s.musicEnabled);
  if ('sfxEnabled' in (patch || {})) s.sfxEnabled = Boolean(s.sfxEnabled);
  store.save('settings');
  if ('lang' in (patch || {})) I18N.setLang(s.lang);
  if ('proxy' in (patch || {})) applyProxy();
  return snapshot();
});

function cleanupOldBgFiles(userDataDir, keepFile) {
  try {
    for (const name of fs.readdirSync(userDataDir)) {
      if (/^bg-media-\d+\./i.test(name)) {
        const full = path.join(userDataDir, name);
        if (full !== keepFile) {
          try { fs.unlinkSync(full); } catch (_) {}
        }
      }
    }
  } catch (_) {}
}

handle('settings:pickBg', async () => {
  const r = await dialog.showOpenDialog(win, {
    title: T('Выбери фоновое видео или изображение'),
    properties: ['openFile'],
    filters: [{
      name: T('Видео и изображения'),
      extensions: ['mp4', 'webm', 'mov', 'm4v', 'ogv', 'png', 'jpg', 'jpeg', 'webp', 'gif']
    }]
  });
  if (r.canceled || !r.filePaths.length) return null;
  const file = r.filePaths[0];
  const ext = path.extname(file).toLowerCase().replace('.', '');
  const isVideo = ['mp4', 'webm', 'mov', 'm4v', 'ogv'].includes(ext);
  const userDataDir = app.getPath('userData');
  fs.mkdirSync(userDataDir, { recursive: true });
  const dest = path.join(userDataDir, 'bg-media-' + Date.now() + '.' + (ext || (isVideo ? 'mp4' : 'png')));
  fs.copyFileSync(file, dest);
  cleanupOldBgFiles(userDataDir, dest);

  const s = settings();
  s.bgMedia = pathToFileURL(dest).href;
  s.bgMediaType = isVideo ? 'video' : 'image';
  s.bgMediaName = path.basename(file);
  if (!s.bgOpacity || s.bgOpacity < 5 || s.bgOpacity > 100) s.bgOpacity = 35;
  store.save('settings');
  return snapshot();
});

handle('settings:clearBg', () => {
  const userDataDir = app.getPath('userData');
  cleanupOldBgFiles(userDataDir, null);
  const s = settings();
  s.bgMedia = '';
  s.bgMediaType = '';
  s.bgMediaName = '';
  store.save('settings');
  return snapshot();
});

// ---- аккаунты
handle('acc:offline', (name) => {
  const a = accounts.addOffline(name);
  const s = settings();
  s.selectedAccount = a.id;
  store.save('settings');
  return snapshot();
});

handle('acc:remove', (id) => {
  accounts.remove(id);
  const s = settings();
  if (s.selectedAccount === id) s.selectedAccount = (accounts.list()[0] || {}).id || null;
  store.save('settings');
  return snapshot();
});

handle('acc:select', (id) => {
  settings().selectedAccount = id;
  store.save('settings');
  return snapshot();
});

function closeMsWindow() {
  if (msWin && !msWin.isDestroyed()) {
    try { msWin.close(); } catch (_) { /* уже закрыто */ }
  }
  msWin = null;
}

function openMsOAuthWindow(clientId, signal) {
  closeMsWindow();
  const authUrl = accounts.oauthAuthorizeUrl(clientId);
  const w = new BrowserWindow({
    width: 520,
    height: 660,
    parent: win || undefined,
    modal: false,
    autoHideMenuBar: true,
    backgroundColor: '#111114',
    title: 'Вход в аккаунт Microsoft — DarkX Launcher',
    icon: path.join(__dirname, '..', 'assets', 'icon.png'),
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });
  w.removeMenu();
  msWin = w;
  let handled = false;
  const checkUrl = async (url) => {
    if (handled || (signal && signal.cancelled)) return;
    const parsed = accounts.parseOAuthRedirect(url);
    if (!parsed) return;
    handled = true;
    if (signal) signal.cancelled = true;
    closeMsWindow();
    if (parsed.error) {
      if (!parsed.cancelled) send('ev:ms', { error: parsed.error });
      return;
    }
    if (parsed.code) {
      try {
        send('ev:ms', { status: 'Проверяем лицензию Xbox Live и Minecraft…' });
        const tokens = await accounts.exchangeCode(clientId, parsed.code);
        const acc = await accounts.finishMicrosoft(tokens);
        const s = settings();
        s.selectedAccount = acc.id;
        store.save('settings');
        send('ev:ms', { done: true, state: snapshot() });
      } catch (e) {
        send('ev:ms', { error: friendly(e.message || String(e)) });
      }
    }
  };
  w.webContents.on('will-redirect', (_e, url) => { checkUrl(url); });
  w.webContents.on('will-navigate', (_e, url) => { checkUrl(url); });
  w.webContents.on('did-navigate', (_e, url) => { checkUrl(url); });
  w.webContents.on('did-finish-load', () => {
    if (w && !w.isDestroyed()) checkUrl(w.webContents.getURL());
  });
  w.on('closed', () => {
    if (msWin === w) msWin = null;
  });
  w.loadURL(authUrl).catch(() => {});
  return authUrl;
}

handle('acc:ms:start', async () => {
  if (msSignal) msSignal.cancelled = true;
  closeMsWindow();
  const clientId = effective().msClientId;
  const signal = { cancelled: false };
  msSignal = signal;
  openMsOAuthWindow(clientId, signal);
  let dev = null;
  try {
    dev = await accounts.deviceStart(clientId);
  } catch (_) {
    dev = { user_code: '', verification_uri: 'https://www.microsoft.com/link', expires_in: 900 };
  }
  if (dev && dev.device_code) {
    (async () => {
      try {
        const tokens = await accounts.devicePoll(clientId, dev, signal);
        signal.cancelled = true;
        closeMsWindow();
        send('ev:ms', { status: 'Проверяем лицензию Xbox Live и Minecraft…' });
        const acc = await accounts.finishMicrosoft(tokens);
        const s = settings();
        s.selectedAccount = acc.id;
        store.save('settings');
        send('ev:ms', { done: true, state: snapshot() });
      } catch (e) {
        if (e.code !== 'CANCELLED' && !signal.cancelled) send('ev:ms', { error: friendly(e.message || String(e)) });
      }
    })();
  }
  return {
    userCode: dev.user_code || '',
    uri: dev.verification_uri || 'https://www.microsoft.com/link',
    expiresIn: dev.expires_in || 900,
    clientId,
    windowOpened: true
  };
});

handle('acc:ms:window', () => {
  const clientId = effective().msClientId;
  if (!msSignal || msSignal.cancelled) msSignal = { cancelled: false };
  openMsOAuthWindow(clientId, msSignal);
  return { opened: true };
});

// Ely.by: ник/e-mail + пароль. Если включена 2FA — отвечаем {need2fa:true}, окно просит код и шлёт запрос повторно.
handle('acc:ely', async (o) => {
  o = o || {};
  let acc;
  try {
    acc = await accounts.elyLogin(o.login, o.password, o.totp);
  } catch (e) {
    if (e.code === 'ELY_2FA') return { need2fa: true };
    throw e;
  }
  const s = settings();
  s.selectedAccount = acc.id;
  store.save('settings');
  return snapshot();
});

handle('acc:ms:cancel', () => {
  if (msSignal) msSignal.cancelled = true;
  closeMsWindow();
});

// ---- сборки
handle('versions', async () => {
  if (!versionsCache || Date.now() - versionsCache.t > 600000) versionsCache = { t: Date.now(), list: await V.listVersions() };
  return versionsCache.list;
});

handle('inst:create', (o) => {
  const name = String(o.name || '').trim().slice(0, 32) || 'Сборка';
  const id = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'inst';
  const arr = instances();
  let uid = id, n = 1;
  while (arr.some((i) => i.id === uid)) uid = id + '-' + (++n);
  const mc = String(o.mc);
  const loaderType = o.loader || (o.darkx !== false && (o.fabric || o.forge) ? 'dx' : o.forge ? 'forge' : o.fabric ? 'fabric' : 'vanilla');
  const isForge189 = mc === '1.8.9' && (loaderType === 'dx' || loaderType === 'forge' || !!o.forge);
  const isFab = !isForge189 && (loaderType === 'dx' || loaderType === 'fabric' || !!o.fabric);
  const isForge = loaderType === 'forge' || !!o.forge || isForge189;
  arr.push({
    id: uid,
    name,
    mc,
    loaderOrigin: loaderType,
    fabric: isFab,
    forge: isForge,
    darkx: loaderType === 'dx' || (o.darkx !== false && (isFab || isForge189)),
    banner: o.banner || null,
    icon: o.icon || null,
    memoryMb: 0,
    kind: 'custom'
  });
  settings().selectedInstance = uid;
  store.save('instances');
  store.save('settings');
  return snapshot();
});

handle('inst:update', (id, patch) => {
  const i = instances().find((x) => x.id === id);
  if (!i) throw new Error('Сборка не найдена');
  for (const k of ['name', 'memoryMb', 'jvmArgs', 'darkx', 'loaderOrigin', 'banner', 'icon']) if (k in patch) i[k] = patch[k];
  store.save('instances');
  return snapshot();
});

handle('inst:pickImage', async (title) => {
  const r = await dialog.showOpenDialog(win, {
    title: title || 'Выбери изображение',
    properties: ['openFile'],
    filters: [{ name: 'Изображения', extensions: ['png', 'jpg', 'jpeg', 'webp'] }]
  });
  if (r.canceled || !r.filePaths.length) return null;
  const file = r.filePaths[0];
  const ext = path.extname(file).toLowerCase().replace('.', '');
  const mime = ext === 'jpg' || ext === 'jpeg' ? 'image/jpeg' : ext === 'webp' ? 'image/webp' : 'image/png';
  return 'data:' + mime + ';base64,' + fs.readFileSync(file).toString('base64');
});

handle('inst:pickJar', async () => {
  const r = await dialog.showOpenDialog(win, {
    title: T('Выбери .JAR файл своей версии или клиента'),
    properties: ['openFile'],
    filters: [{ name: 'Java Archive (.jar)', extensions: ['jar'] }]
  });
  if (r.canceled || !r.filePaths.length) return null;
  const file = r.filePaths[0];
  const info = V.inspectCustomJar(file, CONFIG.defaultMcVersion || '1.21.4');
  return {
    file,
    baseName: info.baseName,
    safeId: info.safeId,
    mc: info.mc,
    isModOnly: info.isModOnly,
    isModpackArchive: info.isModpackArchive
  };
});

handle('inst:createFromJar', async (o) => {
  o = o || {};
  if (!o.jarPath || !fs.existsSync(o.jarPath)) throw new Error('Выбери .JAR файл');
  const rawName = String(o.name || path.basename(o.jarPath, path.extname(o.jarPath))).trim().slice(0, 32) || 'Custom JAR';
  const uid = freeInstanceId(rawName);
  const instDir = P.instance(uid);
  const res = V.installCustomJar(o.jarPath, instDir, { mc: o.mc || CONFIG.defaultMcVersion || '1.21.4' });
  const created = {
    id: uid,
    name: rawName,
    mc: String(res.mc || o.mc || CONFIG.defaultMcVersion || '1.21.4'),
    loaderOrigin: res.loader || (res.fabric ? 'fabric' : 'vanilla'),
    fabric: Boolean(res.fabric),
    darkx: false,
    customJar: res.customJar || null,
    customVersionId: res.customVersionId || null,
    customFolderName: res.folderName || rawName,
    banner: o.banner || null,
    icon: o.icon || null,
    memoryMb: 0,
    kind: 'custom'
  };
  instances().push(created);
  settings().selectedInstance = uid;
  store.save('instances');
  store.save('settings');
  return { state: snapshot(), jarResult: res, instance: created };
});

handle('inst:unpackModsArchive', async (instId) => {
  const inst = instById(instId || settings().selectedInstance);
  const r = await dialog.showOpenDialog(win, {
    title: T('Выбери архив с модами (.zip, .mrpack)'),
    properties: ['openFile'],
    filters: [{ name: T('Архивы модов'), extensions: ['zip', 'mrpack'] }]
  });
  if (r.canceled || !r.filePaths.length) return null;
  const archiveFile = r.filePaths[0];
  const res = modhub.unpackArchive(inst, archiveFile);
  return Object.assign({ archiveName: path.basename(archiveFile), instanceName: inst.name, instanceMc: inst.mc }, res);
});

handle('inst:delete', (id) => {
  const arr = instances();
  if (arr.length <= 1) throw new Error('Нельзя удалить последнюю сборку');
  const i = arr.findIndex((x) => x.id === id);
  if (i >= 0) arr.splice(i, 1);
  fs.rmSync(P.instance(id), { recursive: true, force: true });
  const s = settings();
  if (s.selectedInstance === id) s.selectedInstance = arr[0].id;
  if (s.modsInstance === id) s.modsInstance = null;
  store.save('instances');
  store.save('settings');
  return snapshot();
});

handle('inst:select', (id) => {
  settings().selectedInstance = id;
  store.save('settings');
  return snapshot();
});

/** Свободный id папки сборки по названию. */
function freeInstanceId(name) {
  const base = String(name).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'inst';
  const arr = instances();
  let uid = base, n = 1;
  while (arr.some((i) => i.id === uid) || fs.existsSync(P.instance(uid))) uid = base + '-' + (++n);
  return uid;
}

/** Быстрое создание: последний релиз с Fabric + DarkX, название подбирается само. */
handle('inst:quick', async (o) => {
  o = o || {};
  if (!versionsCache || Date.now() - versionsCache.t > 600000) versionsCache = { t: Date.now(), list: await V.listVersions() };
  const list = versionsCache.list;
  const pick = (o.mc && list.find((v) => v.id === o.mc)) || list.find((v) => v.id === CONFIG.defaultMcVersion) || list.find((v) => v.fabric) || list[0];
  if (!pick) throw new Error('Не удалось получить список версий');
  const fabric = o.fabric !== false && pick.fabric;
  const supported = CONFIG.darkxMcVersions || [];
  const name = String(o.name || '').trim().slice(0, 32) || 'Сборка ' + pick.id;
  const uid = freeInstanceId(name);
  instances().push({ id: uid, name, mc: pick.id, fabric, darkx: fabric && o.darkx !== false && (!supported.length || supported.includes(pick.id)), memoryMb: 0, kind: 'custom' });
  settings().selectedInstance = uid;
  store.save('instances');
  store.save('settings');
  return snapshot();
});

// ---- перенос из других лаунчеров
handle('import:launchers', async () => ({ launchers: importers.LAUNCHERS, counts: await importers.summary() }));

handle('import:detect', async (id, dir) => {
  const items = dir ? await importers.detectFolder(dir) : await importers.detect(id);
  return items;
});

handle('import:pick', async () => {
  const r = await dialog.showOpenDialog(win, { title: T('Выбери папку лаунчера или сборки'), properties: ['openDirectory'] });
  if (r.canceled || !r.filePaths.length) return null;
  return { dir: r.filePaths[0], items: await importers.detectFolder(r.filePaths[0]) };
});

/** Переносит одну сборку. opts: {name, mc, addDarkx}. Прогресс — ev:import. */
handle('import:run', async (item, opts) => {
  if (importAbort) throw new Error('Перенос уже идёт');
  opts = opts || {};
  const loader = importers.loaderOf(item.loader) || 'vanilla';
  const supportedLoader = loader === 'fabric' || loader === 'vanilla';
  const mc = String(opts.mc || item.mc || '');
  if (!importers.MC_FULL.test(mc) && !/^\d\dw\d\d[a-z]$/.test(mc)) throw new Error('Не удалось определить версию Minecraft — выбери её вручную');
  if (!item.gameDir || !fs.existsSync(item.gameDir)) throw new Error('Папка сборки не найдена');
  const name = String(opts.name || item.name || 'Сборка').trim().slice(0, 32) || 'Сборка';
  const uid = freeInstanceId(name);
  const dest = P.instance(uid);
  importAbort = new AbortController();
  const emit = (done, total) => send('ev:import', { key: item.key, done, total });
  try {
    const r = await importers.copyGame(item, dest, { noMods: !supportedLoader, onProgress: emit, signal: importAbort.signal });
    const fabric = loader === 'fabric';
    const supported = CONFIG.darkxMcVersions || [];
    const inst = {
      id: uid, name, mc, fabric,
      darkx: fabric && opts.addDarkx !== false && (!supported.length || supported.includes(mc)),
      memoryMb: item.memoryMb || 0, kind: 'imported', source: item.source,
      importedFrom: item.name, skippedMods: !supportedLoader && item.mods > 0 ? item.mods : 0, loaderOrigin: loader
    };
    if (fabric && item.loaderVersion && /^\d+\.\d+/.test(item.loaderVersion)) inst.loader = item.loaderVersion;
    instances().push(inst);
    settings().selectedInstance = uid;
    store.save('instances');
    store.save('settings');
    return { state: snapshot(), files: r.files, bytes: r.bytes, skippedMods: inst.skippedMods, loaderOrigin: loader };
  } catch (e) {
    fs.rmSync(dest, { recursive: true, force: true });
    throw e;
  } finally {
    importAbort = null;
  }
});

handle('import:cancel', () => { if (importAbort) importAbort.abort(); });

// ---- поделиться / импортировать сборку (код DarkX Network и файл .dxpack)
function findInstanceOrThrow(id) {
  const inst = instances().find((x) => x.id === id);
  if (!inst) throw new Error('Сборка не найдена');
  return inst;
}

handle('pack:summary', (id) => {
  const inst = findInstanceOrThrow(id);
  const r = packshare.summarizeInstance(P.instance(inst.id));
  return { id: inst.id, name: inst.name, mc: inst.mc, counts: r.counts };
});

handle('pack:export', async (id) => {
  const inst = findInstanceOrThrow(id);
  const safeName = String(inst.name || 'darkx-pack').replace(/[<>:"/\\|?*]+/g, '_').trim() || 'darkx-pack';
  const pick = await dialog.showSaveDialog(win, {
    title: 'Экспортировать сборку DarkX (.dxpack)',
    defaultPath: safeName + '.dxpack',
    filters: [{ name: 'Сборка DarkX', extensions: ['dxpack'] }]
  });
  if (pick.canceled || !pick.filePath) return null;
  return packshare.exportPackToFile(inst, P.instance(inst.id), pick.filePath, (p) => send('ev:pack', p));
});

handle('pack:publish', async (id) => {
  const inst = findInstanceOrThrow(id);
  return packshare.publishPackCode(inst, P.instance(inst.id), effective().firebaseUrl, (p) => send('ev:pack', p));
});

function registerImportedPack(manifest) {
  const name = String(manifest.name || 'Сборка').trim().slice(0, 32) || 'Сборка';
  const uid = freeInstanceId(name);
  const supported = CONFIG.darkxMcVersions || [];
  const mc = String(manifest.mc || CONFIG.defaultMcVersion);
  const fabric = manifest.fabric !== false;
  const inst = {
    id: uid,
    name,
    mc,
    fabric,
    darkx: fabric && manifest.darkx !== false && (!supported.length || supported.includes(mc)),
    memoryMb: 0,
    kind: 'custom',
    loaderOrigin: manifest.loaderOrigin || (fabric ? 'dx' : 'vanilla')
  };
  if (fabric && manifest.loader && /^\d+\.\d+/.test(String(manifest.loader))) inst.loader = String(manifest.loader);
  return inst;
}

handle('pack:importCode', async (code) => {
  const tmpId = 'dx-import-' + Date.now();
  const tmpDir = P.instance(tmpId);
  try {
    const res = await packshare.importPackByCode(code, tmpDir, effective().firebaseUrl, (p) => send('ev:pack', p));
    const inst = registerImportedPack(res.manifest);
    const finalDir = P.instance(inst.id);
    fs.rmSync(finalDir, { recursive: true, force: true });
    fs.renameSync(tmpDir, finalDir);
    instances().push(inst);
    settings().selectedInstance = inst.id;
    store.save('instances');
    store.save('settings');
    return { state: snapshot(), inst, downloaded: res.downloaded, configs: res.configs, failed: res.failed };
  } catch (e) {
    fs.rmSync(tmpDir, { recursive: true, force: true });
    throw e;
  }
});

handle('pack:importFile', async () => {
  const pick = await dialog.showOpenDialog(win, {
    title: 'Выбери файл сборки DarkX (.dxpack)',
    properties: ['openFile'],
    filters: [{ name: 'Сборка DarkX', extensions: ['dxpack', 'zip'] }]
  });
  if (pick.canceled || !pick.filePaths.length) return null;
  const tmpId = 'dx-import-' + Date.now();
  const tmpDir = P.instance(tmpId);
  try {
    const res = packshare.importPackFromFile(pick.filePaths[0], tmpDir, (p) => send('ev:pack', p));
    const inst = registerImportedPack(res.manifest);
    const finalDir = P.instance(inst.id);
    fs.rmSync(finalDir, { recursive: true, force: true });
    fs.renameSync(tmpDir, finalDir);
    instances().push(inst);
    settings().selectedInstance = inst.id;
    store.save('instances');
    store.save('settings');
    return { state: snapshot(), inst, files: res.files };
  } catch (e) {
    fs.rmSync(tmpDir, { recursive: true, force: true });
    throw e;
  }
});

// ---- сервера для быстрого входа
const serversOf = () => { const s = settings(); return s.servers || (s.servers = []); };

handle('servers:add', async (text) => {
  const addr = ping.parseAddress(text);
  if (!addr) throw new Error('Неверный адрес. Пример: mc.example.com или mc.example.com:25566');
  const list = serversOf();
  const key = addr.host.toLowerCase() + ':' + addr.port;
  if (list.some((x) => (x.host.toLowerCase() + ':' + x.port) === key)) throw new Error('Такой сервер уже добавлен');
  if (list.length >= 6) throw new Error('Можно добавить не больше 6 серверов');
  const r = await ping.ping(addr).catch(() => ({ online: null, favicon: '' }));
  const entry = { id: 's' + Date.now().toString(36), name: addr.host, host: addr.host, port: addr.port, icon: r.favicon || '' };
  list.push(entry);
  settings().selectedServer = entry.id;
  store.save('settings');
  return snapshot();
});

handle('servers:remove', (id) => {
  const s = settings();
  s.servers = serversOf().filter((x) => x.id !== id);
  if (s.selectedServer === id) s.selectedServer = null;
  store.save('settings');
  return snapshot();
});

handle('servers:select', (id) => {
  const s = settings();
  s.selectedServer = id && serversOf().some((x) => x.id === id) ? id : null;
  store.save('settings');
  return snapshot();
});

/** Обновляет иконки и онлайн всех серверов (на главной, по открытии). */
handle('servers:refresh', async () => {
  const list = serversOf();
  const res = await Promise.all(list.map((x) => ping.ping(x).catch(() => ({ online: null, favicon: '' }))));
  list.forEach((x, i) => { if (res[i].favicon) x.icon = res[i].favicon; });
  store.save('settings');
  return { state: snapshot(), status: res.map((r, i) => ({ id: list[i].id, online: r.online, max: r.max })) };
});

handle('open:folder', (what) => {
  const s = settings();
  const dir = what === 'root' ? P.root : P.instance(s.selectedInstance);
  fs.mkdirSync(dir, { recursive: true });
  return shell.openPath(dir);
});


// ---- обновление самого лаунчера
const canSelfUpdate = () => app.isPackaged && process.platform === 'win32';
const checkUpdate = async () => {
  if (!updater || typeof updater.check !== 'function') {
    return { current: app.getVersion(), latest: app.getVersion(), available: false, canInstall: canSelfUpdate() };
  }
  return updater.check(effective(), app.getVersion(), { canInstall: canSelfUpdate() });
};
handle('update:check', async () => {
  const info = await checkUpdate();
  send('ev:update', info);
  return info;
});
let updating = false;
async function runUpdateInstall(info) {
  if (!info || !info.available) throw new Error('Нет доступного обновления');
  if (!canSelfUpdate()) throw new Error('Автообновление работает только в установленной сборке Windows. Скачай новую версию вручную: ' + info.page);
  if (state !== 'idle') throw new Error('Сначала закончи игру или установку');
  if (updating) return;
  updating = true;
  try {
    const dir = path.join(app.getPath('userData'), 'updates');
    fs.rmSync(dir, { recursive: true, force: true });
    fs.mkdirSync(dir, { recursive: true });
    const file = await updater.download(info, dir, (done, total) => send('ev:update-progress', { done, total }));
    updater.install(file, { portable: info.portable, exe: process.execPath, dir });
    setTimeout(() => app.quit(), 300);
  } finally {
    updating = false;
  }
}
handle('update:install', () => runUpdateInstall(updater.current));

// ---- лента релизов
handle('releases', () => releases.latest(effective(), 5));

// ---- моды
const instById = (id) => {
  const i = instances().find((x) => x.id === id);
  if (!i) throw new Error('Выбери профиль');
  return i;
};

handle('mods:categories', (source) => modhub.categories(source, effective().curseforgeKey));
handle('mods:search', (opts) => {
  const inst = opts.instance ? instances().find((x) => x.id === opts.instance) : null;
  const isForge = inst && (inst.forge || inst.loaderOrigin === 'forge' || (!inst.fabric && inst.mc === '1.8.9' && inst.loaderOrigin === 'dx'));
  return modhub.search(Object.assign({}, opts, { mc: inst ? inst.mc : opts.mc, loader: isForge ? 'forge' : 'fabric' }), effective().curseforgeKey);
});
handle('mods:installed', (instId) => modhub.installed(instById(instId)));
handle('mods:install', async (instId, ref) => {
  const inst = instById(instId);
  const s = settings();
  s.modsInstance = inst.id; // запоминаем профиль правой панели
  store.save('settings');
  const files = await modhub.install(inst, ref, effective().curseforgeKey, (text) => send('ev:mod', { text }));
  return { files, installed: modhub.installed(inst) };
});
handle('mods:remove', (instId, source, projectId, fileName) => {
  const inst = instById(instId);
  modhub.remove(inst, source, projectId, fileName);
  return modhub.installed(inst);
});

// ---- AI Сборщик модов (DeepSeek OpenRouter MCP)
function buildAiContext() {
  const eff = effective();
  return {
    openrouterKey: eff.openrouterKey,
    openrouterModel: eff.openrouterModel,
    darkxVersions: eff.darkxMcVersions || [],
    curseforgeKey: eff.curseforgeKey || '',
    getInstances: () => {
      syncInstanceMemory();
      return instances();
    },
    getSelectedInstance: () => {
      const s = settings();
      const list = instances();
      return list.find((i) => i.id === s.modsInstance) || list.find((i) => i.id === s.selectedInstance) || list[0] || null;
    },
    createInstance: async (o) => {
      const name = String(o.name || '').trim().slice(0, 32) || 'AI Modpack';
      const uid = freeInstanceId(name);
      const loaderType = o.loader || (o.darkx !== false && o.fabric ? 'dx' : o.fabric ? 'fabric' : 'vanilla');
      const created = {
        id: uid,
        name,
        mc: String(o.mc || CONFIG.defaultMcVersion),
        loaderOrigin: loaderType,
        fabric: loaderType === 'dx' || loaderType === 'fabric' || !!o.fabric,
        darkx: loaderType === 'dx' || (o.darkx !== false && !!o.fabric),
        banner: null,
        icon: null,
        memoryMb: 0,
        kind: 'custom',
        lastPlayed: null
      };
      instances().push(created);
      const s = settings();
      s.selectedInstance = uid;
      s.modsInstance = uid;
      store.save('instances');
      store.save('settings');
      syncInstanceMemory();
      return created;
    },
    installMod: async (inst, ref) => {
      const s = settings();
      s.modsInstance = inst.id;
      store.save('settings');
      return modhub.install(inst, ref, eff.curseforgeKey, (text) => send('ev:mod', { text }));
    },
    onProgress: (p) => send('ev:ai-progress', p),
    onStep: (step) => send('ev:ai-step', step)
  };
}

handle('ai:chat', async (userText) => {
  const res = await ai.chat(userText, buildAiContext());
  const selected = buildAiContext().getSelectedInstance();
  return {
    reply: res.reply,
    steps: res.steps,
    durationSec: res.durationSec,
    targetInstance: res.targetInstance,
    history: res.history,
    state: snapshot(),
    installed: selected ? modhub.installed(selected) : []
  };
});

handle('ai:abort', () => ai.abortCurrent());
handle('ai:history', () => ai.publicHistory());
handle('ai:clear', () => ai.clearHistory());
handle('ai:prompt', () => ({
  prompt: ai.getSystemPrompt(),
  model: effective().openrouterModel
}));
handle('ai:exec', async (rawCmd) => {
  const ctx = buildAiContext();
  const res = await ai.executeCommand(rawCmd, ctx);
  const selected = ctx.getSelectedInstance();
  return {
    result: res,
    state: snapshot(),
    installed: selected ? modhub.installed(selected) : []
  };
});

// ---- скины
const skinsState = () => ({ list: skins.all(), active: settings().activeSkins || {} });

handle('skins:list', () => skinsState());

handle('skins:nick', async (nick, apply) => {
  const it = await skins.fromNick(nick);
  return { added: it, state: skinsState() };
});

handle('skins:pick', async (model) => {
  const r = await dialog.showOpenDialog(win, {
    title: 'Выбери скин (PNG 64×64)',
    properties: ['openFile'],
    filters: [{ name: I18N.T('Скин Minecraft'), extensions: ['png'] }]
  });
  if (r.canceled || !r.filePaths.length) return null;
  const file = r.filePaths[0];
  const it = skins.add({ buf: fs.readFileSync(file), name: path.basename(file, path.extname(file)), model, source: 'file' });
  return { added: it, state: skinsState() };
});

handle('skins:remove', async (id) => {
  const s = settings();
  const map = s.activeSkins || (s.activeSkins = {});
  for (const nick of Object.keys(map)) {
    if (map[nick] === id) {
      try { await skins.unpublish(effective().firebaseUrl, nick); } catch (_) { /* сеть недоступна — локально всё равно убираем */ }
      delete map[nick];
    }
  }
  skins.remove(id);
  store.save('settings');
  return skinsState();
});

handle('skins:model', (id, model) => {
  const it = skins.all().find((x) => x.id === id);
  if (!it) throw new Error('Скин не найден');
  skins.add({ buf: skins.read(id).buf, name: it.name, model, source: it.source, nick: it.nick });
  return skinsState();
});

/** Сделать скин «моим»: публикуем под ником выбранного аккаунта. */
handle('skins:apply', async (id) => {
  const s = settings();
  const acc = accounts.find(s.selectedAccount);
  if (!acc) throw new Error('Сначала выбери аккаунт');
  await skins.publish(effective().firebaseUrl, acc.name, id);
  (s.activeSkins || (s.activeSkins = {}))[acc.name.toLowerCase()] = id;
  store.save('settings');
  return skinsState();
});

handle('skins:clear', async () => {
  const s = settings();
  const acc = accounts.find(s.selectedAccount);
  if (!acc) throw new Error('Сначала выбери аккаунт');
  await skins.unpublish(effective().firebaseUrl, acc.name);
  if (s.activeSkins) delete s.activeSkins[acc.name.toLowerCase()];
  store.save('settings');
  return skinsState();
});

// ---- запуск
handle('play', async () => {
  if (state !== 'idle') throw new Error('Уже выполняется');
  const s = settings();
  const inst = instances().find((i) => i.id === s.selectedInstance);
  const acc = accounts.find(s.selectedAccount);
  if (!inst) throw new Error('Выбери сборку');
  if (!acc) throw new Error('Добавь аккаунт: меню аккаунта сверху → «Новый аккаунт»');
  const cfg = effective();
  const server = serversOf().find((x) => x.id === s.selectedServer) || null;

  setState('installing');
  playAbort = new AbortController();
  let prep, token, authlibJar;
  try {
    token = await accounts.ensureFresh(acc, cfg.msClientId);
    if (acc.type === 'ely') authlibJar = await authlib.ensure();
    prep = await installer.prepare(inst, cfg, (p) => send('ev:progress', p), playAbort.signal);
  } catch (e) {
    setState('idle');
    throw e;
  } finally {
    playAbort = null;
  }
  const cmd = launch.command(prep, acc, token, inst, cfg, app.getVersion(), server ? { host: server.host, port: server.port } : null,
    acc.type === 'ely' ? { authlib: { jar: authlibJar, api: accounts.ELY_API } } : null);
  send('ev:log', '[launcher] ' + prep.notes.join(' · '));
  send('ev:log', '[launcher] ' + cmd.java + ' ' + cmd.args.filter((a) => !a.includes(token) || token === '0').join(' ').slice(0, 600));
  inst.lastPlayed = Date.now();
  store.save('instances');

  const runStartedAt = Date.now();
  const sessionLogs = [];
  stoppedByUser = false;
  child = launch.run(cmd, {
    onLog: (line) => {
      sessionLogs.push(line);
      if (sessionLogs.length > 500) sessionLogs.shift();
      send('ev:log', line);
    },
    onExit: (code) => {
      child = null;
      setState('idle');
      let crashReport = null;
      if (code !== 0 && !stoppedByUser) {
        try {
          crashReport = crash.analyzeCrash({
            code,
            logs: sessionLogs,
            instDir: P.instance(inst.id),
            inst,
            startedAt: runStartedAt
          });
        } catch (_) {}
      }
      send('ev:exit', { code, stoppedByUser, crash: crashReport });
      if (win && !win.isDestroyed()) {
        if (settings().onLaunch === 'minimize') { win.show(); win.restore(); }
      }
    }
  });
  setState('running');
  const mode = s.onLaunch;
  if (mode === 'minimize' && win) win.minimize();
  if (mode === 'close') setTimeout(() => app.quit(), 1500);
});

let stoppedByUser = false;

/** «Прервать» на экране запуска: останавливаем подготовку (текущие файлы дозагрузятся, новые не начнутся). */
handle('abort', () => { if (playAbort) playAbort.abort(); });

handle('stop', () => {
  stoppedByUser = true;
  if (child) child.kill();
});

// ================================================================== запуск

const lock = app.requestSingleInstanceLock();
if (!lock) {
  app.quit();
} else {
  app.on('certificate-error', (event, _webContents, url, _error, _certificate, callback) => {
    if (/^https:\/\/([a-z0-9-]+\.)?openrouter\.ai\//i.test(String(url || ''))) {
      event.preventDefault();
      callback(true);
      return;
    }
    callback(false);
  });
  app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
  app.whenReady().then(() => { boot(); applyProxy(); createWindow(); });
  app.on('window-all-closed', () => app.quit());
}
