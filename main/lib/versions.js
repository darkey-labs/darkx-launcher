'use strict';
// Версии Minecraft/Fabric, слияние version.json (inheritsFrom), правила, библиотеки, аргументы запуска.
const fs = require('fs');
const path = require('path');
const http = require('./http');
const P = require('./paths');

const MANIFEST_URL = 'https://piston-meta.mojang.com/mc/game/version_manifest_v2.json';
const FABRIC_META = 'https://meta.fabricmc.net/v2';

// ------------------------------------------------------------------ платформа

function osName(platform = process.platform) {
  return platform === 'win32' ? 'windows' : platform === 'darwin' ? 'osx' : 'linux';
}

function archName(arch = process.arch) {
  return arch === 'ia32' ? 'x86' : arch === 'x64' ? 'x86_64' : arch; // arm64 остаётся arm64
}

function archMatches(ruleArch, arch = process.arch) {
  if (ruleArch === 'x86') return arch === 'ia32';
  if (ruleArch === 'x86_64' || ruleArch === 'amd64') return arch === 'x64';
  if (ruleArch === 'aarch64' || ruleArch === 'arm64') return arch === 'arm64';
  return ruleArch === arch;
}

/** Правила Mojang: список {action, os?, features?}. Без правил — разрешено. */
function allowed(rules, env = {}) {
  if (!rules || !rules.length) return true;
  const plat = env.platform || process.platform, arch = env.arch || process.arch;
  const features = env.features || {};
  let ok = false;
  for (const r of rules) {
    let match = true;
    if (r.os) {
      if (r.os.name && r.os.name !== osName(plat)) match = false;
      if (r.os.arch && !archMatches(r.os.arch, arch)) match = false;
    }
    if (r.features) {
      for (const k of Object.keys(r.features)) if (!!features[k] !== !!r.features[k]) match = false;
    }
    if (match) ok = r.action === 'allow';
  }
  return ok;
}

// ----------------------------------------------------------------- манифесты

async function manifest() {
  return http.json(MANIFEST_URL);
}

/** Релизы Minecraft + пометка «есть Fabric». */
async function listVersions() {
  const [m, fabric] = await Promise.all([manifest(), http.json(FABRIC_META + '/versions/game').catch(() => [])]);
  const fab = new Set(fabric.map((v) => v.version));
  return m.versions.filter((v) => v.type === 'release').map((v) => ({ id: v.id, fabric: fab.has(v.id), releaseTime: v.releaseTime }));
}

async function fabricLoaders(mc) {
  const arr = await http.json(FABRIC_META + '/versions/loader/' + encodeURIComponent(mc));
  return arr.map((e) => ({ version: e.loader.version, stable: !!e.loader.stable }));
}

async function latestLoader(mc) {
  const l = await fabricLoaders(mc);
  if (!l.length) throw new Error('Для Minecraft ' + mc + ' нет Fabric Loader');
  return (l.find((x) => x.stable) || l[0]).version;
}

/** Сохраняет профиль Fabric (version.json с inheritsFrom) и возвращает его id. */
async function installFabricProfile(mc, loader) {
  if (!loader || !/^\d+\.\d+/.test(String(loader))) loader = await latestLoader(mc);
  const prof = await http.json(FABRIC_META + '/versions/loader/' + encodeURIComponent(mc) + '/' + encodeURIComponent(loader) + '/profile/json');
  const dir = P.versions(prof.id);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, prof.id + '.json'), JSON.stringify(prof, null, 2));
  return prof.id;
}

const FORGE_MAVEN = 'https://maven.minecraftforge.net/';
const FORGE_PROMOS = 'https://files.minecraftforge.net/net/minecraftforge/forge/promotions_slim.json';
const KNOWN_FORGE = {
  '1.8.9': '1.8.9-11.15.1.2318-1.8.9'
};

/** Устанавливает профиль Forge (1.8.9–1.12.2 из installer.jar) и возвращает versionId. */
async function installForgeProfile(mc, forgeVer) {
  let full = forgeVer && String(forgeVer).includes('.') ? String(forgeVer) : KNOWN_FORGE[mc];
  if (!full) {
    try {
      const promos = await http.json(FORGE_PROMOS);
      const map = (promos && promos.promos) || {};
      const v = map[mc + '-recommended'] || map[mc + '-latest'];
      if (v) full = mc === '1.8.9' ? (mc + '-' + v + '-1.8.9') : (mc + '-' + v);
    } catch (_) {}
  }
  if (!full) throw new Error('Не найдена версия Forge для Minecraft ' + mc);
  const expectedId = mc + '-forge' + full;
  const cachedJson = P.versions(expectedId, expectedId + '.json');
  const universalDest = P.libraries(...mavenPath('net.minecraftforge:forge:' + full).split('/'));
  if (fs.existsSync(cachedJson) && fs.existsSync(universalDest) && fs.statSync(universalDest).size > 0) {
    return expectedId;
  }

  const AdmZip = require('adm-zip');
  const installerJar = P.shared('cache', 'forge-' + full + '-installer.jar');
  if (!fs.existsSync(installerJar) || fs.statSync(installerJar).size === 0) {
    const url = FORGE_MAVEN + 'net/minecraftforge/forge/' + full + '/forge-' + full + '-installer.jar';
    await http.download(url, installerJar);
  }
  const zip = new AdmZip(installerJar);
  const ipEntry = zip.getEntry('install_profile.json');
  if (!ipEntry) throw new Error('Формат установщика Forge ' + full + ' не поддерживается');
  const prof = JSON.parse(zip.readAsText(ipEntry).replace(/^\uFEFF/, ''));

  if (prof.install && prof.install.filePath && prof.install.path) {
    const uEntry = zip.getEntry(prof.install.filePath);
    if (uEntry) {
      const dest = P.libraries(...mavenPath(prof.install.path).split('/'));
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.writeFileSync(dest, uEntry.getData());
    }
  }
  if (!prof.versionInfo) {
    throw new Error('Для Minecraft ' + mc + ' используй Fabric или DX Visuals — автоустановка современного Forge не требуется.');
  }
  const vInfo = Object.assign({}, prof.versionInfo);
  if (Array.isArray(vInfo.libraries)) {
    vInfo.libraries = vInfo.libraries.filter((l) => l && l.clientreq !== false).map((l) => {
      if (!l.url) return l;
      const cleanUrl = String(l.url).replace(/^https?:\/\/files\.minecraftforge\.net\/maven\/?/i, FORGE_MAVEN);
      return Object.assign({}, l, { url: cleanUrl });
    });
  }
  const verDir = P.versions(vInfo.id);
  fs.mkdirSync(verDir, { recursive: true });
  fs.writeFileSync(path.join(verDir, vInfo.id + '.json'), JSON.stringify(vInfo, null, 2));
  return vInfo.id;
}

/** Скачивает version.json ванильной версии (если ещё нет) и возвращает его. */
async function ensureVanillaJson(mc) {
  const f = P.versions(mc, mc + '.json');
  if (fs.existsSync(f)) {
    try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (_) { /* перекачаем */ }
  }
  const m = await manifest();
  const entry = m.versions.find((v) => v.id === mc);
  if (!entry) throw new Error('Версия ' + mc + ' не найдена в манифесте Mojang');
  const data = await http.json(entry.url);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, JSON.stringify(data, null, 2));
  return data;
}

// -------------------------------------------------------------- слияние версий

function libKey(name) {
  const p = String(name).split(':');
  return p.slice(0, 2).join(':') + (p[3] ? ':' + p[3] : ''); // group:artifact[:classifier]
}

/** Склеивает дочерний version.json с родителем (inheritsFrom). Чистая функция. */
function merge(child, parent) {
  const out = Object.assign({}, parent, child);
  out.id = child.id;
  const seen = new Set();
  out.libraries = [];
  for (const l of [].concat(child.libraries || [], parent.libraries || [])) {
    const k = libKey(l.name);
    if (seen.has(k)) continue;
    seen.add(k);
    out.libraries.push(l);
  }
  if (child.arguments || parent.arguments) {
    out.arguments = {
      jvm: [].concat((parent.arguments || {}).jvm || [], (child.arguments || {}).jvm || []),
      game: [].concat((parent.arguments || {}).game || [], (child.arguments || {}).game || [])
    };
  }
  out.assetIndex = child.assetIndex || parent.assetIndex;
  out.assets = child.assets || parent.assets;
  out.downloads = child.downloads || parent.downloads;
  out.javaVersion = child.javaVersion || parent.javaVersion;
  out.type = child.type || parent.type;
  out.jarId = child.jarId || parent.jarId || parent.id; // имя клиентского jar
  return out;
}

/** Загружает версию с диска и разворачивает inheritsFrom (при необходимости докачивает родителя). */
async function resolve(id, { online = true } = {}) {
  const f = P.versions(id, id + '.json');
  const v = JSON.parse(fs.readFileSync(f, 'utf8'));
  if (!v.inheritsFrom) {
    v.jarId = v.jarId || v.id;
    return v;
  }
  let parent;
  const pf = P.versions(v.inheritsFrom, v.inheritsFrom + '.json');
  if (fs.existsSync(pf)) parent = await resolve(v.inheritsFrom);
  else if (online) {
    await ensureVanillaJson(v.inheritsFrom);
    parent = await resolve(v.inheritsFrom);
  } else throw new Error('Нет файла версии ' + v.inheritsFrom);
  return merge(v, parent);
}

// ---------------------------------------------------------------- библиотеки

function mavenPath(name) {
  const [group, artifact, version, classifier] = name.split(':');
  const ext = (version || '').includes('@') ? version.split('@')[1] : 'jar';
  const ver = (version || '').split('@')[0];
  const file = artifact + '-' + ver + (classifier ? '-' + classifier.split('@')[0] : '') + '.' + ext;
  return group.split('.').join('/') + '/' + artifact + '/' + ver + '/' + file;
}

/**
 * Список файлов библиотек для запуска.
 * Возвращает [{path, url, sha1, size, native?:{exclude}}], где native — старые natives-классификаторы (нужна распаковка).
 */
function libraryFiles(version, env = {}) {
  const out = [];
  const osn = osName(env.platform);
  for (const lib of version.libraries || []) {
    if (!allowed(lib.rules, env)) continue;
    if (lib.clientreq === false) continue;
    const dl = lib.downloads || {};
    if (lib.natives && lib.natives[osn]) {
      const cls = lib.natives[osn].replace('${arch}', (env.arch || process.arch) === 'ia32' ? '32' : '64');
      const a = (dl.classifiers || {})[cls];
      if (a) out.push({ path: a.path, url: a.url, sha1: a.sha1, size: a.size, native: lib.extract || {} });
      // у старых версий основной артефакт может быть рядом — он добавится ниже
    }
    if (dl.artifact) {
      out.push({ path: dl.artifact.path, url: dl.artifact.url, sha1: dl.artifact.sha1, size: dl.artifact.size });
    } else if (!lib.natives) {
      const p = mavenPath(lib.name);
      const rawBase = lib.url ? String(lib.url).replace(/^https?:\/\/files\.minecraftforge\.net\/maven\/?/i, FORGE_MAVEN) : 'https://libraries.minecraft.net/';
      const base = rawBase.replace(/\/?$/, '/');
      const primary = base + p;
      const fallbackUrls = [
        'https://libraries.minecraft.net/' + p,
        FORGE_MAVEN + p,
        'https://repo1.maven.org/maven2/' + p
      ].filter((u) => u !== primary);
      out.push({ path: p, url: primary, fallbackUrls });
    }
  }
  return out;
}

// ------------------------------------------------------------------- аргументы

function expandArgs(list, vars, env = {}) {
  const out = [];
  for (const a of list || []) {
    if (typeof a === 'string') {
      out.push(a);
    } else if (a && allowed(a.rules, env)) {
      out.push(...(Array.isArray(a.value) ? a.value : [a.value]));
    }
  }
  return out.map((s) => s.replace(/\$\{([^}]+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m)));
}

/** Собирает argv Java: [...jvm, mainClass, ...game]. */
function buildArgs(version, vars, env = {}) {
  let jvm, game;
  if (version.arguments) {
    jvm = expandArgs(version.arguments.jvm, vars, env);
    game = expandArgs(version.arguments.game, vars, env);
  } else {
    jvm = expandArgs(['-Djava.library.path=${natives_directory}', '-cp', '${classpath}'], vars, env);
    game = String(version.minecraftArguments || '').split(/\s+/).filter(Boolean)
      .map((s) => s.replace(/\$\{([^}]+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m)));
  }
  if (!jvm.includes('-cp') && !jvm.includes('-classpath')) jvm.push('-cp', vars.classpath);
  return { jvm, mainClass: version.mainClass, game };
}

/** Детерминированный UUID оффлайн-игрока (как у сервера в offline-mode). */
function offlineUuid(name) {
  const h = require('crypto').createHash('md5').update('OfflinePlayer:' + name).digest();
  h[6] = (h[6] & 0x0f) | 0x30;
  h[8] = (h[8] & 0x3f) | 0x80;
  const x = h.toString('hex');
  return x.slice(0, 8) + '-' + x.slice(8, 12) + '-' + x.slice(12, 16) + '-' + x.slice(16, 20) + '-' + x.slice(20);
}

// ------------------------------------------------------------------- загрузка своей версии через .JAR

/**
 * Анализирует выбранный пользователем .JAR файл (клиент версии, мод или архив)
 * и определяет его базовую версию Minecraft, тип и имя папки.
 */
function inspectCustomJar(jarPath, fallbackMc = '1.21.4') {
  const AdmZip = require('adm-zip');
  const modmeta = require('./modmeta');
  if (!jarPath || !fs.existsSync(jarPath)) {
    throw new Error('Файл .JAR не найден');
  }
  const baseName = path.basename(jarPath, path.extname(jarPath)).trim() || 'custom-version';
  const safeId = baseName.replace(/[<>:"/\\|?*\x00-\x1F]+/g, '_').trim() || 'custom-version';

  let zip;
  try {
    zip = new AdmZip(jarPath);
  } catch (e) {
    throw new Error('Выбранный файл повреждён или не является корректным .JAR архивом');
  }

  const entries = zip.getEntries();
  const hasMinecraftMain = entries.some((e) =>
    e.entryName === 'net/minecraft/client/main/Main.class' ||
    e.entryName === 'net/minecraft/client/Minecraft.class'
  );
  const innerJars = entries.filter((e) => !e.isDirectory && /\.jar$/i.test(e.entryName) && !e.entryName.startsWith('META-INF/jars/'));

  // 1. Проверяем соседний .json файл в той же папке (если пользователь выбрал .jar из папки версии)
  let adjacentJson = null;
  const adjPath = path.join(path.dirname(jarPath), baseName + '.json');
  if (fs.existsSync(adjPath)) {
    try { adjacentJson = JSON.parse(fs.readFileSync(adjPath, 'utf8')); } catch (_) {}
  }

  // 2. Проверяем встроенный version.json внутри .jar (есть у всех клиентов MC 1.14+)
  let embeddedVersionJson = null;
  const verEntry = zip.getEntry('version.json');
  if (verEntry) {
    try { embeddedVersionJson = JSON.parse(zip.readAsText(verEntry).replace(/^\uFEFF/, '')); } catch (_) {}
  }

  // 3. Проверяем метаданные мода (на случай если пользователь выбрал .jar мода)
  const modInfo = modmeta.inspectJarFile(jarPath);

  // Определяем версию Minecraft
  let mc = '';
  const mcRe = /^1\.\d{1,2}(?:\.\d{1,2})?$/;
  if (adjacentJson) {
    if (mcRe.test(String(adjacentJson.inheritsFrom || ''))) mc = adjacentJson.inheritsFrom;
    else if (mcRe.test(String(adjacentJson.id || ''))) mc = adjacentJson.id;
    else if (adjacentJson.clientVersion && mcRe.test(String(adjacentJson.clientVersion))) mc = adjacentJson.clientVersion;
  }
  if (!mc && embeddedVersionJson) {
    const cand = embeddedVersionJson.id || embeddedVersionJson.release_target || embeddedVersionJson.name || '';
    const m = /(1\.\d{1,2}(?:\.\d{1,2})?)/.exec(String(cand));
    if (m) mc = m[1];
  }
  if (!mc && modInfo && modInfo.mcDep) {
    const depStr = Array.isArray(modInfo.mcDep) ? modInfo.mcDep[0] : String(modInfo.mcDep);
    const m = /(1\.\d{1,2}(?:\.\d{1,2})?)/.exec(depStr);
    if (m) mc = m[1];
  }
  if (!mc) {
    const m = /(?:^|[^\d.])(1\.\d{1,2}(?:\.\d{1,2})?)(?![\d.])/.exec(baseName);
    if (m) mc = m[1];
  }
  if (!mc) mc = fallbackMc || '1.21.4';

  const isModOnly = Boolean(modInfo && modInfo.isMod && !hasMinecraftMain && !embeddedVersionJson && !adjacentJson);
  const isModpackArchive = Boolean(!hasMinecraftMain && !isModOnly && innerJars.length > 0);

  return {
    jarPath,
    baseName,
    safeId,
    mc,
    isModOnly,
    isModpackArchive,
    hasMinecraftMain,
    modInfo,
    adjacentJson,
    embeddedVersionJson,
    entryCount: entries.length
  };
}

/**
 * Устанавливает и распаковывает пользовательский .JAR в папку с таким же именем, как файл,
 * и подготавливает сборку к запуску.
 */
function installCustomJar(jarPath, instDir, opts = {}) {
  const AdmZip = require('adm-zip');
  const info = inspectCustomJar(jarPath, opts.mc || '1.21.4');
  const mc = opts.mc || info.mc || '1.21.4';
  const folderName = info.safeId;
  const unpackDir = path.join(instDir, folderName);
  fs.mkdirSync(unpackDir, { recursive: true });
  fs.mkdirSync(path.join(instDir, 'mods'), { recursive: true });

  const zip = new AdmZip(jarPath);
  const entries = zip.getEntries();

  // Распаковываем содержимое в папку с именем файла (как просил пользователь).
  // Если внутри тысячи мелких обфусцированных .class файлов клиента — распаковываем все ресурсы,
  // манифесты и конфиги, а также сам .jar, чтобы не вешать диск на 10 000 мелких файлов.
  if (entries.length <= 1800) {
    try { zip.extractAllTo(unpackDir, true); } catch (_) {}
  } else {
    for (const e of entries) {
      if (e.isDirectory) continue;
      if (/\.class$/i.test(e.entryName)) continue;
      const target = path.join(unpackDir, ...e.entryName.split('/'));
      try {
        fs.mkdirSync(path.dirname(target), { recursive: true });
        fs.writeFileSync(target, e.getData());
      } catch (_) {}
    }
  }
  // Всегда сохраняем и копию самого .jar внутри папки сборки
  const instJarCopy = path.join(unpackDir, folderName + '.jar');
  fs.copyFileSync(jarPath, instJarCopy);

  // Сценарий А: Выбранный .JAR — это мод (Fabric / Forge)
  if (info.isModOnly) {
    const modDest = path.join(instDir, 'mods', path.basename(jarPath));
    fs.copyFileSync(jarPath, modDest);
    return {
      mode: 'mod',
      name: info.baseName,
      folderName,
      unpackDir,
      mc,
      loader: info.modInfo.loader === 'forge' || info.modInfo.loader === 'neoforge' ? info.modInfo.loader : 'fabric',
      fabric: info.modInfo.loader !== 'forge' && info.modInfo.loader !== 'neoforge',
      customJar: null,
      customVersionId: null
    };
  }

  // Сценарий Б: Архив с модами внутри .jar
  if (info.isModpackArchive) {
    for (const e of entries) {
      if (!e.isDirectory && /\.jar$/i.test(e.entryName)) {
        const modDest = path.join(instDir, 'mods', path.basename(e.entryName));
        try { fs.writeFileSync(modDest, e.getData()); } catch (_) {}
      }
    }
    return {
      mode: 'modpack',
      name: info.baseName,
      folderName,
      unpackDir,
      mc,
      loader: 'fabric',
      fabric: true,
      customJar: null,
      customVersionId: null
    };
  }

  // Сценарий В: Полноценный клиент / своя версия .JAR
  const verDir = P.versions(folderName);
  fs.mkdirSync(verDir, { recursive: true });
  const verJar = path.join(verDir, folderName + '.jar');
  fs.copyFileSync(jarPath, verJar);

  const verJsonPath = path.join(verDir, folderName + '.json');
  let verProfile;
  if (info.adjacentJson && typeof info.adjacentJson === 'object') {
    verProfile = Object.assign({}, info.adjacentJson, {
      id: folderName,
      jarId: folderName
    });
    if (!verProfile.inheritsFrom && (!verProfile.libraries || !verProfile.libraries.length)) {
      verProfile.inheritsFrom = mc;
    }
  } else {
    verProfile = {
      id: folderName,
      inheritsFrom: mc,
      jarId: folderName,
      type: 'release'
    };
  }
  fs.writeFileSync(verJsonPath, JSON.stringify(verProfile, null, 2));

  return {
    mode: 'client',
    name: info.baseName,
    folderName,
    unpackDir,
    mc,
    loader: 'vanilla',
    fabric: false,
    customJar: verJar,
    customVersionId: folderName
  };
}

module.exports = {
  osName, archName, allowed, manifest, listVersions, fabricLoaders, latestLoader, installFabricProfile, installForgeProfile,
  ensureVanillaJson, merge, resolve, libraryFiles, mavenPath, expandArgs, buildArgs, offlineUuid,
  inspectCustomJar, installCustomJar
};

