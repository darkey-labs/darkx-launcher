'use strict';
const { app, BrowserWindow, ipcMain, dialog } = require('electron');
const path = require('path');
const fs = (() => {
  try {
    return require('original-fs');
  } catch (_) {
    return require('fs');
  }
})();
const os = require('os');
const https = require('https');
const http = require('http');
const { spawn, execFile } = require('child_process');
const AdmZip = require('adm-zip');

const IS_WIN = process.platform === 'win32';
const IS_SILENT = process.argv.some((a) => /^(\/S|--silent|-s)$/i.test(a));
const IS_DEMO = process.argv.includes('--demo');

let win = null;
let installedExePath = '';
let installing = false;

function readJsonSafe(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (_) {
    return null;
  }
}

function getAppConfig() {
  const pkg = readJsonSafe(path.join(__dirname, '..', 'package.json')) || {};
  const cfg = readJsonSafe(path.join(__dirname, '..', 'launcher.config.json')) || {};
  const meta =
    readJsonSafe(path.join(process.resourcesPath || '', 'payload', 'meta.json')) ||
    readJsonSafe(path.join(__dirname, 'payload', 'meta.json')) ||
    {};
  return {
    version: meta.version || pkg.version || '1.1.7',
    estimatedMb: Number(meta.estimatedMb) || 446,
    exeName: meta.exeName || 'DarkX Launcher.exe',
    launcherRepo: cfg.launcherRepo || 'darkey-labs/darkx-launcher'
  };
}

function findEmbeddedPayloadZip() {
  const candidates = [
    process.resourcesPath ? path.join(process.resourcesPath, 'payload', 'app.zip') : '',
    path.join(__dirname, 'payload', 'app.zip')
  ].filter(Boolean);
  for (const p of candidates) {
    if (fs.existsSync(p) && fs.statSync(p).size > 0) return p;
  }
  return null;
}

function defaultInstallDir() {
  if (IS_WIN) {
    const pf = process.env.ProgramFiles || 'C:\\Program Files';
    return path.join(pf, 'DarkX Launcher');
  }
  return path.join(os.homedir(), 'DarkX Launcher');
}

function send(ch, payload) {
  if (win && !win.isDestroyed()) {
    win.webContents.send(ch, payload);
  }
}

function emitProgress(percent, label) {
  send('setup:progress', {
    percent: Math.max(0, Math.min(100, Number(percent) || 0)),
    label: label || 'Распаковка файлов'
  });
}

function execFileAsync(cmd, args, opts = {}) {
  return new Promise((resolve, reject) => {
    execFile(cmd, args, Object.assign({ windowsHide: true }, opts), (err, stdout, stderr) => {
      if (err) {
        err.stdout = stdout;
        err.stderr = stderr;
        reject(err);
      } else {
        resolve({ stdout, stderr });
      }
    });
  });
}

function runPsEncoded(scriptText) {
  const encoded = Buffer.from(String(scriptText), 'utf16le').toString('base64');
  return execFileAsync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-EncodedCommand', encoded]);
}

function canWriteDir(targetDir) {
  try {
    let checkPath = path.resolve(targetDir);
    while (!fs.existsSync(checkPath)) {
      const parent = path.dirname(checkPath);
      if (parent === checkPath) break;
      checkPath = parent;
    }
    const probe = path.join(checkPath, `.dx-write-test-${process.pid}-${Date.now()}`);
    fs.writeFileSync(probe, 'ok');
    fs.unlinkSync(probe);
    return true;
  } catch (_) {
    return false;
  }
}

function httpGetBuffer(url, redirects = 0) {
  return new Promise((resolve, reject) => {
    if (redirects > 6) return reject(new Error('Слишком много перенаправлений'));
    const mod = url.startsWith('https:') ? https : http;
    const req = mod.get(url, {
      headers: {
        'User-Agent': 'DarkX-Launcher-Setup/1.0',
        Accept: 'application/vnd.github+json, */*'
      }
    }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        res.resume();
        const nextUrl = new URL(res.headers.location, url).toString();
        return resolve(httpGetBuffer(nextUrl, redirects + 1));
      }
      if (res.statusCode >= 400) {
        res.resume();
        return reject(new Error(`HTTP ${res.statusCode}`));
      }
      const chunks = [];
      res.on('data', (d) => chunks.push(d));
      res.on('end', () => resolve(Buffer.concat(chunks)));
      res.on('error', reject);
    });
    req.on('error', reject);
  });
}

function downloadFileWithProgress(url, destFile, onProgress, redirects = 0) {
  return new Promise((resolve, reject) => {
    if (redirects > 6) return reject(new Error('Слишком много перенаправлений'));
    const mod = url.startsWith('https:') ? https : http;
    const req = mod.get(url, {
      headers: { 'User-Agent': 'DarkX-Launcher-Setup/1.0' }
    }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        res.resume();
        const nextUrl = new URL(res.headers.location, url).toString();
        return resolve(downloadFileWithProgress(nextUrl, destFile, onProgress, redirects + 1));
      }
      if (res.statusCode >= 400) {
        res.resume();
        return reject(new Error(`HTTP ${res.statusCode} при скачивании лаунчера`));
      }
      const total = Number(res.headers['content-length']) || 0;
      let done = 0;
      fs.mkdirSync(path.dirname(destFile), { recursive: true });
      const out = fs.createWriteStream(destFile);
      res.on('data', (chunk) => {
        done += chunk.length;
        if (onProgress) onProgress(done, total);
      });
      res.pipe(out);
      out.on('finish', () => out.close(() => resolve(destFile)));
      out.on('error', reject);
      res.on('error', reject);
    });
    req.on('error', reject);
  });
}

async function fetchLatestDownloadAsset(repo) {
  const buf = await httpGetBuffer(`https://api.github.com/repos/${repo}/releases/latest`);
  const rel = JSON.parse(buf.toString('utf8'));
  const assets = Array.isArray(rel.assets) ? rel.assets : [];
  const zipAsset = assets.find((a) => /\.zip$/i.test(a.name || '') && !/source/i.test(a.name || ''));
  if (zipAsset) return { kind: 'zip', asset: zipAsset, version: rel.tag_name };
  const portableExe = assets.find((a) => /\.exe$/i.test(a.name || '') && !/setup/i.test(a.name || ''));
  if (portableExe) return { kind: 'exe', asset: portableExe, version: rel.tag_name };
  throw new Error('В последнем релизе на GitHub не найден архив или исполняемый файл лаунчера');
}

async function extractZipWithProgress(zipFile, destDir, startPct, endPct) {
  const prevNoAsar = process.noAsar;
  process.noAsar = true;
  try {
    const zip = new AdmZip(zipFile);
    const entries = zip.getEntries();
    const fileEntries = entries.filter((e) => !e.isDirectory);
    const totalBytes = fileEntries.reduce((sum, e) => sum + (e.header ? e.header.size : 0), 0) || fileEntries.length;
    let processed = 0;

    fs.mkdirSync(destDir, { recursive: true });
    for (let i = 0; i < entries.length; i++) {
      const entry = entries[i];
      const rel = String(entry.entryName || '').replace(/^\/+/, '');
      if (!rel || rel.includes('..')) continue;
      const outPath = path.join(destDir, ...rel.split('/'));
      if (entry.isDirectory) {
        fs.mkdirSync(outPath, { recursive: true });
      } else {
        fs.mkdirSync(path.dirname(outPath), { recursive: true });
        fs.writeFileSync(outPath, entry.getData());
        processed += (entry.header ? entry.header.size : 1) || 1;
        const ratio = Math.min(1, processed / Math.max(1, totalBytes));
        const pct = startPct + ratio * (endPct - startPct);
        emitProgress(pct, 'Распаковка файлов');
      }
      if (i % 18 === 0) {
        await new Promise((r) => setImmediate(r));
      }
    }
  } finally {
    process.noAsar = prevNoAsar;
  }
}

async function copyDirWithProgress(srcDir, destDir, startPct, endPct) {
  const prevNoAsar = process.noAsar;
  process.noAsar = true;
  try {
    const files = [];
    const walk = (cur) => {
      for (const ent of fs.readdirSync(cur, { withFileTypes: true })) {
        const full = path.join(cur, ent.name);
        const rel = path.relative(srcDir, full);
        if (ent.isDirectory()) walk(full);
        else if (ent.isFile()) files.push({ full, rel, size: fs.statSync(full).size });
      }
    };
    walk(srcDir);
    const total = files.reduce((s, f) => s + f.size, 0) || files.length;
    let done = 0;
    fs.mkdirSync(destDir, { recursive: true });
    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      const target = path.join(destDir, f.rel);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.copyFileSync(f.full, target);
      done += f.size || 1;
      emitProgress(startPct + (done / Math.max(1, total)) * (endPct - startPct), 'Копирование файлов');
      if (i % 15 === 0) await new Promise((r) => setImmediate(r));
    }
  } finally {
    process.noAsar = prevNoAsar;
  }
}

async function elevatedCopyToTarget(stageDir, targetDir) {
  const psScript = path.join(os.tmpdir(), `darkx-elevate-${process.pid}-${Date.now()}.ps1`);
  const escapedSrc = stageDir.replace(/'/g, "''");
  const escapedDst = targetDir.replace(/'/g, "''");
  const content = [
    '$ErrorActionPreference = "Stop"',
    `$src = '${escapedSrc}'`,
    `$dst = '${escapedDst}'`,
    'New-Item -ItemType Directory -Force -Path $dst | Out-Null',
    'robocopy $src $dst /E /IS /IT /R:3 /W:1 /NFL /NDL /NJH /NJS | Out-Null',
    'if ($LASTEXITCODE -ge 8) { exit $LASTEXITCODE }',
    'exit 0'
  ].join('\r\n');
  fs.writeFileSync(psScript, content, 'utf8');
  try {
    const runner = `Start-Process -FilePath 'powershell.exe' -ArgumentList '-NoProfile','-ExecutionPolicy','Bypass','-WindowStyle','Hidden','-File','${psScript.replace(/'/g, "''")}' -Verb RunAs -Wait -PassThru | ForEach-Object { exit $_.ExitCode }`;
    await runPsEncoded(runner);
  } catch (e) {
    const msg = String((e && e.stderr) || (e && e.message) || e || '');
    if (/canceled by the user|отменен|1223/i.test(msg)) {
      throw new Error('Нужны права администратора для записи в выбранную папку. Разреши запрос UAC или выбери другую папку.');
    }
    throw e;
  } finally {
    try { fs.unlinkSync(psScript); } catch (_) {}
  }
}

async function createWindowsShortcuts(targetExe, installDir) {
  if (!IS_WIN) return;
  const escapedExe = targetExe.replace(/'/g, "''");
  const escapedDir = installDir.replace(/'/g, "''");
  const ps = [
    '$ws = New-Object -ComObject WScript.Shell',
    '$desktop = [Environment]::GetFolderPath("Desktop")',
    '$startMenu = Join-Path ([Environment]::GetFolderPath("Programs")) "DarkX Launcher"',
    'New-Item -ItemType Directory -Force -Path $startMenu | Out-Null',
    '$targets = @((Join-Path $desktop "DarkX Launcher.lnk"), (Join-Path $startMenu "DarkX Launcher.lnk"))',
    'foreach ($lnk in $targets) {',
    '  $sc = $ws.CreateShortcut($lnk)',
    `  $sc.TargetPath = '${escapedExe}'`,
    `  $sc.WorkingDirectory = '${escapedDir}'`,
    `  $sc.IconLocation = '${escapedExe},0'`,
    '  $sc.Description = "DarkX Launcher"',
    '  $sc.Save()',
    '}'
  ].join('\r\n');
  await runPsEncoded(ps);
}

async function registerWindowsUninstall(installDir, targetExe, version, estimatedMb) {
  if (!IS_WIN) return;
  const uninstallDir = path.join(process.env.LOCALAPPDATA || os.tmpdir(), 'DarkXLauncher');
  fs.mkdirSync(uninstallDir, { recursive: true });
  const uninstallBat = path.join(uninstallDir, 'uninstall.bat');
  const escapedDir = installDir.replace(/"/g, '');
  const batBody = [
    '@echo off',
    'chcp 65001 >nul',
    'taskkill /F /IM "DarkX Launcher.exe" >nul 2>&1',
    'ping -n 2 127.0.0.1 >nul',
    'del /F /Q "%USERPROFILE%\\Desktop\\DarkX Launcher.lnk" >nul 2>&1',
    'rmdir /S /Q "%APPDATA%\\Microsoft\\Windows\\Start Menu\\Programs\\DarkX Launcher" >nul 2>&1',
    'reg delete "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\DarkXLauncher" /f >nul 2>&1',
    'reg delete "HKCU\\Software\\DarkXLauncher" /f >nul 2>&1',
    `rmdir /S /Q "${escapedDir}" >nul 2>&1`,
    'if exist "' + escapedDir + '" powershell -NoProfile -Command "Start-Process cmd -ArgumentList \'/c rmdir /S /Q \\"' + escapedDir + '\\"\' -Verb RunAs -Wait" >nul 2>&1',
    '(goto) 2>nul & del "%~f0"',
    ''
  ].join('\r\n');
  fs.writeFileSync(uninstallBat, batBody, 'utf8');

  const regPs = [
    '$appKey = "HKCU:\\Software\\DarkXLauncher"',
    'New-Item -Path $appKey -Force | Out-Null',
    `Set-ItemProperty -Path $appKey -Name "InstallLocation" -Value '${installDir.replace(/'/g, "''")}'`,
    '$unKey = "HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\DarkXLauncher"',
    'New-Item -Path $unKey -Force | Out-Null',
    'Set-ItemProperty -Path $unKey -Name "DisplayName" -Value "DarkX Launcher"',
    `Set-ItemProperty -Path $unKey -Name "DisplayVersion" -Value '${String(version).replace(/'/g, "''")}'`,
    'Set-ItemProperty -Path $unKey -Name "Publisher" -Value "DarkX"',
    `Set-ItemProperty -Path $unKey -Name "DisplayIcon" -Value '${targetExe.replace(/'/g, "''")}'`,
    `Set-ItemProperty -Path $unKey -Name "InstallLocation" -Value '${installDir.replace(/'/g, "''")}'`,
    `Set-ItemProperty -Path $unKey -Name "UninstallString" -Value '"${uninstallBat.replace(/'/g, "''")}"'`,
    `Set-ItemProperty -Path $unKey -Name "EstimatedSize" -Type DWord -Value ${Math.round((estimatedMb || 446) * 1024)}`,
    'Set-ItemProperty -Path $unKey -Name "NoModify" -Type DWord -Value 1',
    'Set-ItemProperty -Path $unKey -Name "NoRepair" -Type DWord -Value 1'
  ].join('\r\n');
  await runPsEncoded(regPs);
}

async function readSavedInstallDir() {
  if (!IS_WIN) return defaultInstallDir();
  try {
    const { stdout } = await runPsEncoded('(Get-ItemProperty -Path "HKCU:\\Software\\DarkXLauncher" -ErrorAction SilentlyContinue).InstallLocation');
    const found = String(stdout || '').trim();
    if (found) return found;
  } catch (_) {}
  return defaultInstallDir();
}

async function waitForLauncherExit() {
  if (!IS_WIN) return;
  for (let i = 0; i < 16; i++) {
    try {
      const { stdout } = await execFileAsync('tasklist', ['/FI', 'IMAGENAME eq DarkX Launcher.exe']);
      if (!/DarkX Launcher\.exe/i.test(stdout || '')) return;
    } catch (_) {
      return;
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  try {
    await execFileAsync('taskkill', ['/F', '/IM', 'DarkX Launcher.exe']);
  } catch (_) {}
}

async function performInstall({ installDir, shortcuts }) {
  const cfg = getAppConfig();
  const cleanDir = path.resolve(installDir || defaultInstallDir());
  const stageDir = path.join(os.tmpdir(), `darkx-stage-${process.pid}-${Date.now()}`);
  const embeddedZip = findEmbeddedPayloadZip();

  try {
    await waitForLauncherExit();

    if (IS_DEMO && !embeddedZip) {
      for (let p = 0; p <= 100; p += 1.5) {
        emitProgress(Math.min(100, p), p < 35 ? 'Скачивание файлов' : p < 92 ? 'Распаковка файлов' : 'Создание ярлыков');
        await new Promise((r) => setTimeout(r, 140));
      }
      installedExePath = path.join(cleanDir, cfg.exeName);
      return cleanDir;
    }

    if (embeddedZip) {
      emitProgress(2, 'Подготовка распаковки');
      await extractZipWithProgress(embeddedZip, stageDir, 2, 84);
    } else {
      emitProgress(1, 'Поиск последнего релиза');
      const dl = await fetchLatestDownloadAsset(cfg.launcherRepo);
      const tmpAsset = path.join(os.tmpdir(), `darkx-dl-${Date.now()}-${path.basename(dl.asset.name)}`);
      await downloadFileWithProgress(dl.asset.browser_download_url, tmpAsset, (done, total) => {
        const pct = total > 0 ? (done / total) * 60 : 25;
        emitProgress(pct, 'Скачивание файлов');
      });
      if (dl.kind === 'zip') {
        await extractZipWithProgress(tmpAsset, stageDir, 60, 86);
      } else {
        fs.mkdirSync(stageDir, { recursive: true });
        fs.copyFileSync(tmpAsset, path.join(stageDir, cfg.exeName));
      }
      try { fs.unlinkSync(tmpAsset); } catch (_) {}
    }

    emitProgress(87, 'Запись в выбранную папку');
    if (canWriteDir(cleanDir)) {
      await copyDirWithProgress(stageDir, cleanDir, 87, 94);
    } else if (IS_WIN) {
      emitProgress(90, 'Запрос прав администратора');
      await elevatedCopyToTarget(stageDir, cleanDir);
      emitProgress(94, 'Файлы установлены');
    } else {
      throw new Error('Нет прав на запись в выбранную папку: ' + cleanDir);
    }

    const targetExe = path.join(cleanDir, cfg.exeName);
    if (shortcuts && IS_WIN) {
      emitProgress(96, 'Создание ярлыков');
      await createWindowsShortcuts(targetExe, cleanDir);
    }

    if (IS_WIN) {
      emitProgress(98, 'Регистрация приложения');
      await registerWindowsUninstall(cleanDir, targetExe, cfg.version, cfg.estimatedMb);
    }

    emitProgress(100, 'Завершение установки');
    installedExePath = targetExe;
    return cleanDir;
  } finally {
    try { fs.rmSync(stageDir, { recursive: true, force: true }); } catch (_) {}
  }
}

function createWindow() {
  win = new BrowserWindow({
    width: 880,
    height: 560,
    resizable: false,
    maximizable: false,
    frame: false,
    backgroundColor: '#000000',
    title: 'Установка DarkX Launcher',
    icon: path.join(__dirname, '..', 'assets', 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });
  win.removeMenu();
  win.loadFile(path.join(__dirname, 'index.html'));
  win.on('closed', () => { win = null; });
}

ipcMain.handle('setup:init', () => {
  const cfg = getAppConfig();
  return {
    defaultDir: defaultInstallDir(),
    estimatedMb: cfg.estimatedMb,
    version: cfg.version
  };
});

ipcMain.handle('setup:pickFolder', async (_e, currentDir) => {
  const res = await dialog.showOpenDialog(win, {
    title: 'Куда установить DarkX Launcher?',
    defaultPath: currentDir || defaultInstallDir(),
    properties: ['openDirectory', 'createDirectory']
  });
  if (res.canceled || !res.filePaths || !res.filePaths.length) return null;
  let picked = res.filePaths[0];
  if (path.basename(picked).toLowerCase() !== 'darkx launcher') {
    picked = path.join(picked, 'DarkX Launcher');
  }
  return picked;
});

ipcMain.handle('setup:start', async (_e, opts) => {
  if (installing) return;
  installing = true;
  try {
    const finalDir = await performInstall({
      installDir: opts && opts.installDir,
      shortcuts: opts ? opts.shortcuts !== false : true
    });
    send('setup:done', { installDir: finalDir });
  } catch (e) {
    send('setup:error', { message: e && e.message ? e.message : String(e) });
  } finally {
    installing = false;
  }
});

ipcMain.handle('setup:launch', () => {
  if (installedExePath && fs.existsSync(installedExePath)) {
    const child = spawn(installedExePath, [], {
      cwd: path.dirname(installedExePath),
      detached: true,
      stdio: 'ignore'
    });
    child.unref();
  }
  app.quit();
});

ipcMain.handle('setup:winMin', () => win && win.minimize());
ipcMain.handle('setup:winClose', () => {
  if (!installing) app.quit();
  else if (win) win.minimize();
});

app.whenReady().then(async () => {
  if (IS_SILENT) {
    try {
      const targetDir = await readSavedInstallDir();
      await performInstall({ installDir: targetDir, shortcuts: false });
      app.exit(0);
    } catch (_) {
      app.exit(1);
    }
    return;
  }
  createWindow();
});

app.on('window-all-closed', () => {
  if (!IS_SILENT) app.quit();
});
