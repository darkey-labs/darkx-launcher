'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const AdmZip = require('adm-zip');
const http = require('./http');

const DEFAULT_FIREBASE_URL = 'https://darkx-b0d38-default-rtdb.europe-west1.firebasedatabase.app';
const MODRINTH_API = 'https://api.modrinth.com/v2';
const ALLOWED_SUBDIRS = ['mods', 'resourcepacks', 'shaderpacks', 'config'];
const ALLOWED_ROOT_FILES = ['options.txt'];
const ALLOWED_DOWNLOAD_HOSTS = new Set(['cdn.modrinth.com', 'cdn-raw.modrinth.com']);
const CODE_RE = /^DX-[A-Z0-9]{6}$/;
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const MAX_INLINE_CONFIG_BYTES = 512 * 1024;
const MAX_SINGLE_CONFIG_BYTES = 128 * 1024;

function normalizeFirebaseUrl(raw) {
  let u = String(raw || DEFAULT_FIREBASE_URL).trim();
  while (u.endsWith('/')) u = u.slice(0, -1);
  if (!/^https:\/\//i.test(u)) return DEFAULT_FIREBASE_URL;
  return u;
}

function generateCode() {
  const bytes = crypto.randomBytes(6);
  let out = 'DX-';
  for (let i = 0; i < 6; i++) out += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  return out;
}

function normalizeCode(raw) {
  const s = String(raw || '').trim().toUpperCase();
  if (/^[A-Z0-9]{6}$/.test(s)) return 'DX-' + s;
  return s;
}

function sha1File(filePath) {
  const h = crypto.createHash('sha1');
  h.update(fs.readFileSync(filePath));
  return h.digest('hex');
}

/** Безопасная проверка пути против Zip-Slip / path traversal. */
function safeDestPath(rootDir, relPosix) {
  const norm = String(relPosix || '').replace(/\\/g, '/').replace(/^\/+/, '');
  if (!norm || norm.includes('\0') || /^[a-zA-Z]:/.test(norm)) {
    throw new Error('Недопустимый путь в паке: ' + relPosix);
  }
  const parts = norm.split('/').filter(Boolean);
  if (!parts.length || parts.some((p) => p === '.' || p === '..')) {
    throw new Error('Недопустимый путь в паке: ' + relPosix);
  }
  const top = parts[0];
  if (parts.length === 1) {
    if (!ALLOWED_ROOT_FILES.includes(top)) throw new Error('Неразрешённый файл в паке: ' + top);
  } else if (!ALLOWED_SUBDIRS.includes(top)) {
    throw new Error('Неразрешённая папка в паке: ' + top);
  }
  const resolvedRoot = path.resolve(rootDir);
  const full = path.resolve(resolvedRoot, ...parts);
  if (full !== resolvedRoot && !full.startsWith(resolvedRoot + path.sep)) {
    throw new Error('Выход за пределы папки сборки: ' + relPosix);
  }
  return full;
}

function isSafeDownloadUrl(rawUrl) {
  try {
    const u = new URL(String(rawUrl || ''));
    return u.protocol === 'https:' && ALLOWED_DOWNLOAD_HOSTS.has(u.hostname.toLowerCase());
  } catch (_) {
    return false;
  }
}

function walkFiles(baseDir, subDir, acc) {
  const dir = path.join(baseDir, subDir);
  if (!fs.existsSync(dir)) return;
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, ent.name);
    const rel = subDir + '/' + ent.name;
    if (ent.isDirectory()) {
      if (subDir === 'config' || subDir.startsWith('config/')) walkFiles(baseDir, rel, acc);
    } else if (ent.isFile()) {
      const st = fs.statSync(full);
      acc.push({ rel, full, name: ent.name, size: st.size, bucket: subDir.split('/')[0] });
    }
  }
}

function isDarkxBuiltinJar(name) {
  return /^darkx[-_]?visuals.*\.jar$/i.test(String(name || ''));
}

/** Считает содержимое сборки (моды, ресурспаки, шейдеры, конфиги). */
function summarizeInstance(instDir) {
  const files = [];
  for (const sub of ALLOWED_SUBDIRS) walkFiles(instDir, sub, files);
  for (const rf of ALLOWED_ROOT_FILES) {
    const full = path.join(instDir, rf);
    if (fs.existsSync(full) && fs.statSync(full).isFile()) {
      files.push({ rel: rf, full, name: rf, size: fs.statSync(full).size, bucket: 'root' });
    }
  }
  const counts = { mods: 0, resourcepacks: 0, shaderpacks: 0, config: 0, totalBytes: 0 };
  for (const f of files) {
    counts.totalBytes += f.size;
    if (f.bucket === 'mods' && !isDarkxBuiltinJar(f.name)) counts.mods++;
    else if (f.bucket === 'resourcepacks') counts.resourcepacks++;
    else if (f.bucket === 'shaderpacks') counts.shaderpacks++;
    else if (f.bucket === 'config' || f.bucket === 'root') counts.config++;
  }
  return { counts, files };
}

/** Экспортирует сборку полностью в .dxpack (ZIP с manifest.json + файлы). */
function exportPackToFile(inst, instDir, outFile, onProgress) {
  const { counts, files } = summarizeInstance(instDir);
  const zip = new AdmZip();
  const manifest = {
    v: 1,
    kind: 'dxpack',
    name: String(inst.name || 'Сборка').slice(0, 64),
    mc: String(inst.mc || '1.21.11'),
    fabric: !!inst.fabric,
    darkx: inst.darkx !== false,
    loaderOrigin: inst.loaderOrigin || (inst.fabric ? 'fabric' : 'vanilla'),
    loader: inst.loader || '',
    createdAt: Date.now(),
    counts
  };
  zip.addFile('manifest.json', Buffer.from(JSON.stringify(manifest, null, 2), 'utf8'));

  const total = files.length;
  let done = 0;
  for (const f of files) {
    if (f.bucket === 'mods' && isDarkxBuiltinJar(f.name)) {
      done++;
      continue;
    }
    const dirInZip = path.posix.dirname('files/' + f.rel);
    zip.addLocalFile(f.full, dirInZip, path.posix.basename(f.rel));
    done++;
    if (onProgress) onProgress({ stage: 'pack', done, total, label: f.name });
  }
  fs.mkdirSync(path.dirname(outFile), { recursive: true });
  zip.writeZip(outFile);
  const stat = fs.statSync(outFile);
  return { file: outFile, bytes: stat.size, counts };
}

/** Импортирует .dxpack архив в целевую папку сборки. */
function importPackFromFile(packFile, destDir, onProgress) {
  if (!fs.existsSync(packFile)) throw new Error('Файл сборки не найден');
  const zip = new AdmZip(packFile);
  const manifestEntry = zip.getEntry('manifest.json');
  if (!manifestEntry) throw new Error('Это не сборка DarkX (.dxpack): отсутствует manifest.json');
  const manifest = JSON.parse(manifestEntry.getData().toString('utf8'));
  if (!manifest || !manifest.mc) throw new Error('Повреждённый manifest.json в сборке');

  const entries = zip.getEntries().filter((e) => !e.isDirectory && e.entryName.startsWith('files/'));
  fs.mkdirSync(destDir, { recursive: true });
  let done = 0;
  let extracted = 0;
  for (const entry of entries) {
    const rel = entry.entryName.slice('files/'.length);
    const target = safeDestPath(destDir, rel);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, entry.getData());
    extracted++;
    done++;
    if (onProgress) onProgress({ stage: 'unpack', done, total: entries.length, label: path.basename(target) });
  }
  return { manifest, files: extracted };
}

/** Распознаёт файлы сборки на Modrinth по SHA-1 хэшам (пачкой). */
async function lookupModrinthByHashes(hashes) {
  if (!hashes.length) return {};
  const res = await http.request(MODRINTH_API + '/version_files', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'User-Agent': 'darkey-labs/darkx-launcher' },
    body: JSON.stringify({ hashes, algorithm: 'sha1' })
  });
  if (res.status < 200 || res.status >= 300) return {};
  try {
    return JSON.parse(res.body.toString('utf8')) || {};
  } catch (_) {
    return {};
  }
}

/** Публикует сборку в DarkX Network и возвращает короткий код DX-XXXXXX. */
async function publishPackCode(inst, instDir, firebaseUrl, onProgress) {
  const { counts, files } = summarizeInstance(instDir);
  const mediaFiles = files.filter((f) =>
    (f.bucket === 'mods' && !isDarkxBuiltinJar(f.name))
    || f.bucket === 'resourcepacks'
    || f.bucket === 'shaderpacks'
  );
  if (onProgress) onProgress({ stage: 'hash', done: 0, total: mediaFiles.length, label: 'Считаем хэши файлов…' });
  const hashMap = new Map();
  const hashes = [];
  for (let i = 0; i < mediaFiles.length; i++) {
    const f = mediaFiles[i];
    const sha1 = sha1File(f.full);
    hashMap.set(sha1, f);
    hashes.push(sha1);
    if (onProgress) onProgress({ stage: 'hash', done: i + 1, total: mediaFiles.length, label: f.name });
  }

  if (onProgress) onProgress({ stage: 'resolve', done: 0, total: 1, label: 'Ищем файлы на Modrinth…' });
  const mrMatches = await lookupModrinthByHashes(hashes);

  const remoteFiles = [];
  const unresolved = [];
  for (const [sha1, f] of hashMap.entries()) {
    const ver = mrMatches[sha1];
    const matchFile = ver && Array.isArray(ver.files)
      ? (ver.files.find((vf) => vf.hashes && vf.hashes.sha1 === sha1) || ver.files[0])
      : null;
    if (matchFile && isSafeDownloadUrl(matchFile.url)) {
      remoteFiles.push({
        rel: f.rel,
        name: f.name,
        url: matchFile.url,
        sha1,
        size: f.size
      });
    } else {
      unresolved.push(f.rel);
    }
  }

  // Небольшие конфиги (config/* и options.txt) прикладываем прямо в манифест
  const inlineConfigs = [];
  let inlineBytes = 0;
  for (const f of files) {
    if (f.bucket !== 'config' && f.bucket !== 'root') continue;
    if (f.size > MAX_SINGLE_CONFIG_BYTES || inlineBytes + f.size > MAX_INLINE_CONFIG_BYTES) continue;
    inlineConfigs.push({
      rel: f.rel,
      b64: fs.readFileSync(f.full).toString('base64')
    });
    inlineBytes += f.size;
  }

  const code = generateCode();
  const payload = {
    v: 1,
    name: String(inst.name || 'Сборка').slice(0, 64),
    mc: String(inst.mc || '1.21.11').slice(0, 24),
    fabric: !!inst.fabric,
    darkx: inst.darkx !== false,
    loaderOrigin: inst.loaderOrigin || (inst.fabric ? 'fabric' : 'vanilla'),
    loader: inst.loader || '',
    createdAt: Date.now(),
    counts,
    files: remoteFiles,
    configs: inlineConfigs,
    unresolvedCount: unresolved.length
  };

  const base = normalizeFirebaseUrl(firebaseUrl);
  if (onProgress) onProgress({ stage: 'upload', done: 0, total: 1, label: 'Публикуем код ' + code + '…' });
  const putRes = await http.request(base + '/darkx/packs/' + code + '.json', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
  if (putRes.status < 200 || putRes.status >= 300) {
    let errText = '';
    try { errText = JSON.parse(putRes.body.toString('utf8')).error || ''; } catch (_) {}
    throw new Error('Не удалось опубликовать код в DarkX Network' + (errText ? ': ' + errText : ' (HTTP ' + putRes.status + ')'));
  }
  return { code, resolved: remoteFiles.length, unresolved, configs: inlineConfigs.length, counts };
}

/** Скачивает и устанавливает сборку по коду DX-XXXXXX в целевую папку. */
async function importPackByCode(rawCode, destDir, firebaseUrl, onProgress) {
  const code = normalizeCode(rawCode);
  if (!CODE_RE.test(code)) throw new Error('Неверный формат кода. Пример: DX-A7K29P');
  const base = normalizeFirebaseUrl(firebaseUrl);
  if (onProgress) onProgress({ stage: 'fetch', done: 0, total: 1, label: 'Загружаем описание сборки ' + code + '…' });
  const res = await http.request(base + '/darkx/packs/' + code + '.json', { method: 'GET' });
  if (res.status < 200 || res.status >= 300) {
    throw new Error('Не удалось получить сборку ' + code + ' (HTTP ' + res.status + ')');
  }
  const text = res.body.toString('utf8').trim();
  if (!text || text === 'null') throw new Error('Сборка с кодом ' + code + ' не найдена');
  const manifest = JSON.parse(text);
  if (!manifest || !manifest.mc) throw new Error('Повреждённый манифест сборки');

  const files = Array.isArray(manifest.files) ? manifest.files : [];
  const configs = Array.isArray(manifest.configs) ? manifest.configs : [];
  const total = files.length + configs.length;
  let done = 0;
  let downloaded = 0;
  let failed = 0;

  fs.mkdirSync(destDir, { recursive: true });

  for (const f of files) {
    try {
      if (!isSafeDownloadUrl(f.url)) throw new Error('Недоверенный источник');
      const target = safeDestPath(destDir, f.rel);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      const dl = await http.request(f.url, { method: 'GET' });
      if (dl.status < 200 || dl.status >= 300) throw new Error('HTTP ' + dl.status);
      fs.writeFileSync(target, dl.body);
      downloaded++;
    } catch (_) {
      failed++;
    }
    done++;
    if (onProgress) onProgress({ stage: 'download', done, total, label: f.name || f.rel });
  }

  for (const c of configs) {
    try {
      const target = safeDestPath(destDir, c.rel);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, Buffer.from(String(c.b64 || ''), 'base64'));
    } catch (_) {}
    done++;
    if (onProgress) onProgress({ stage: 'config', done, total, label: path.basename(c.rel || 'config') });
  }

  return { manifest, downloaded, configs: configs.length, failed };
}

module.exports = {
  CODE_RE,
  normalizeCode,
  safeDestPath,
  isSafeDownloadUrl,
  summarizeInstance,
  exportPackToFile,
  importPackFromFile,
  publishPackCode,
  importPackByCode
};
