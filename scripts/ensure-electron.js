'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const https = require('https');
const http = require('http');
const { spawnSync } = require('child_process');

const root = path.resolve(__dirname, '..');
const electronDir = path.join(root, 'node_modules', 'electron');
const electronPkgPath = path.join(electronDir, 'package.json');
const pathTxt = path.join(electronDir, 'path.txt');
const distDir = path.join(electronDir, 'dist');

function getPlatformPath(platform = process.platform) {
  switch (platform) {
    case 'mas':
    case 'darwin':
      return 'Electron.app/Contents/MacOS/Electron';
    case 'freebsd':
    case 'openbsd':
    case 'linux':
      return 'electron';
    case 'win32':
    default:
      return 'electron.exe';
  }
}

function hasValidElectronBinary() {
  if (!fs.existsSync(pathTxt)) return false;
  const rel = fs.readFileSync(pathTxt, 'utf8').trim();
  if (!rel) return false;
  const full = path.join(distDir, rel);
  return fs.existsSync(full) && fs.statSync(full).size > 0;
}

function downloadFile(url, destFile, redirects = 0) {
  return new Promise((resolve, reject) => {
    if (redirects > 8) return reject(new Error('Too many redirects'));
    const mod = url.startsWith('https:') ? https : http;
    let settled = false;
    let out = null;
    let stallTimer = null;

    const fail = (err) => {
      if (settled) return;
      settled = true;
      if (stallTimer) clearInterval(stallTimer);
      try { if (out) out.destroy(); } catch (_) {}
      try { if (fs.existsSync(destFile)) fs.unlinkSync(destFile); } catch (_) {}
      reject(err);
    };

    const req = mod.get(url, {
      headers: { 'User-Agent': 'darkx-launcher-setup/1.0' },
      timeout: 12000
    }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        res.resume();
        settled = true;
        const nextUrl = new URL(res.headers.location, url).toString();
        return resolve(downloadFile(nextUrl, destFile, redirects + 1));
      }
      if (res.statusCode >= 400) {
        res.resume();
        return fail(new Error(`HTTP ${res.statusCode} for ${url}`));
      }

      const total = Number(res.headers['content-length']) || 0;
      let done = 0;
      let lastActivity = Date.now();
      let lastPrint = 0;

      fs.mkdirSync(path.dirname(destFile), { recursive: true });
      out = fs.createWriteStream(destFile);

      stallTimer = setInterval(() => {
        if (Date.now() - lastActivity > 8000) {
          req.destroy(new Error(`Нет данных более 8 сек (${new URL(url).hostname})`));
        }
      }, 1500);

      const printProgress = (force = false) => {
        const now = Date.now();
        if (!force && now - lastPrint < 250) return;
        lastPrint = now;
        const mbDone = (done / 1048576).toFixed(1);
        if (total > 0) {
          const mbTotal = (total / 1048576).toFixed(1);
          const pct = Math.min(100, Math.floor((done / total) * 100));
          process.stdout.write(`\r[darkx] Загрузка Electron: ${mbDone} / ${mbTotal} МБ (${pct}%)   `);
        } else {
          process.stdout.write(`\r[darkx] Загрузка Electron: ${mbDone} МБ   `);
        }
      };

      res.on('data', (chunk) => {
        lastActivity = Date.now();
        done += chunk.length;
        printProgress(false);
      });

      res.on('aborted', () => fail(new Error('Соединение прервано сервером')));
      res.on('error', fail);
      out.on('error', fail);
      res.pipe(out);

      out.on('finish', () => {
        if (stallTimer) clearInterval(stallTimer);
        printProgress(true);
        process.stdout.write('\n');
        out.close(() => {
          if (settled) return;
          settled = true;
          resolve(destFile);
        });
      });
    });

    req.on('timeout', () => req.destroy(new Error(`Таймаут подключения к ${new URL(url).hostname}`)));
    req.on('error', fail);
  });
}

function extractArchiveSync(zipPath, targetDir, expectedBin) {
  if (process.platform === 'win32') {
    const tarRes = spawnSync('tar.exe', ['-xf', zipPath, '-C', targetDir], {
      stdio: 'pipe',
      windowsHide: true
    });
    if (tarRes.status === 0 && fs.existsSync(path.join(targetDir, expectedBin))) {
      return;
    }
  }

  let AdmZip;
  try {
    AdmZip = require(path.join(root, 'node_modules', 'adm-zip'));
  } catch (_) {
    AdmZip = require('adm-zip');
  }
  const zip = new AdmZip(zipPath);
  zip.extractAllTo(targetDir, true);
}

async function downloadAndInstallElectron(version) {
  const platform = process.env.npm_config_platform || process.platform;
  const arch = process.env.npm_config_arch || process.arch;
  const platPath = getPlatformPath(platform);
  const zipName = `electron-v${version}-${platform}-${arch}.zip`;
  const mirrors = [
    `https://cdn.npmmirror.com/binaries/electron/${version}/${zipName}`,
    `https://github.com/electron/electron/releases/download/v${version}/${zipName}`
  ];
  const tmpZip = path.join(os.tmpdir(), `darkx-${zipName}`);

  let downloaded = fs.existsSync(tmpZip) && fs.statSync(tmpZip).size > 20 * 1024 * 1024;
  if (downloaded) {
    console.log(`[darkx] Найден скачанный кэш ${zipName}, проверяю...`);
  }

  let lastErr = null;
  if (!downloaded) {
    for (const url of mirrors) {
      try {
        console.log(`[darkx] Скачиваю ${zipName} с ${new URL(url).hostname}...`);
        await downloadFile(url, tmpZip);
        if (fs.existsSync(tmpZip) && fs.statSync(tmpZip).size > 20 * 1024 * 1024) {
          downloaded = true;
          break;
        }
        throw new Error('Скачанный архив Electron повреждён или пуст');
      } catch (e) {
        lastErr = e;
        console.warn(`\n[darkx] Не удалось с ${new URL(url).hostname}: ${e.message}`);
        try { if (fs.existsSync(tmpZip)) fs.unlinkSync(tmpZip); } catch (_) {}
      }
    }
  }

  if (!downloaded) {
    throw lastErr || new Error('Не удалось скачать Electron ни с одного зеркала');
  }

  try {
    if (fs.existsSync(distDir)) fs.rmSync(distDir, { recursive: true, force: true });
    fs.mkdirSync(distDir, { recursive: true });
    console.log('[darkx] Распаковываю Electron...');
    extractArchiveSync(tmpZip, distDir, platPath);

    const binPath = path.join(distDir, platPath);
    if (!fs.existsSync(binPath)) {
      throw new Error(`После распаковки не найден файл ${binPath}`);
    }

    const srcDts = path.join(distDir, 'electron.d.ts');
    const dstDts = path.join(electronDir, 'electron.d.ts');
    if (fs.existsSync(srcDts)) {
      try { fs.renameSync(srcDts, dstDts); } catch (_) {}
    }
    fs.writeFileSync(pathTxt, platPath, 'utf8');
    if (platform !== 'win32') {
      try { fs.chmodSync(binPath, 0o755); } catch (_) {}
    }
  } catch (err) {
    try { if (fs.existsSync(tmpZip)) fs.unlinkSync(tmpZip); } catch (_) {}
    throw err;
  }

  try { if (fs.existsSync(tmpZip)) fs.unlinkSync(tmpZip); } catch (_) {}
}

async function main() {
  if (!fs.existsSync(electronDir) || !fs.existsSync(electronPkgPath)) {
    console.error('[darkx] Пакет electron не найден в node_modules. Выполни npm install.');
    process.exit(1);
  }

  if (hasValidElectronBinary()) return;

  const pkg = JSON.parse(fs.readFileSync(electronPkgPath, 'utf8'));
  const version = pkg.version || '20.3.12';
  console.log(`[darkx] Бинарник Electron v${version} отсутствует. Скачиваю...`);

  try {
    if (fs.existsSync(distDir)) fs.rmSync(distDir, { recursive: true, force: true });
    if (fs.existsSync(pathTxt)) fs.unlinkSync(pathTxt);
  } catch (_) {}

  await downloadAndInstallElectron(version);

  if (!hasValidElectronBinary()) {
    throw new Error('Electron так и не появился в node_modules/electron/dist.');
  }

  console.log('[darkx] Electron готов к запуску.');
}

main().catch((err) => {
  console.error('[darkx] Ошибка установки Electron:', err && err.stack ? err.stack : err);
  process.exit(1);
});
