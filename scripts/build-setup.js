'use strict';
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const AdmZip = require('adm-zip');

const root = path.resolve(__dirname, '..');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const unpackedDir = path.join(root, 'dist', 'win-unpacked');
const payloadDir = path.join(root, 'installer', 'payload');
const payloadZip = path.join(payloadDir, 'app.zip');
const payloadMeta = path.join(payloadDir, 'meta.json');

function dirSize(dir) {
  let bytes = 0;
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) bytes += dirSize(full);
    else if (ent.isFile()) bytes += fs.statSync(full).size;
  }
  return bytes;
}

if (!fs.existsSync(unpackedDir)) {
  console.error('[setup-build] Не найдена папка dist/win-unpacked. Сначала выполни: npm run dist:app');
  process.exit(1);
}

console.log('[setup-build] Подсчёт размера лаунчера...');
const totalBytes = dirSize(unpackedDir);
const estimatedMb = Math.max(1, Math.round(totalBytes / (1024 * 1024)));

fs.mkdirSync(payloadDir, { recursive: true });
fs.writeFileSync(payloadMeta, JSON.stringify({
  version: pkg.version || '1.1.7',
  estimatedMb,
  totalBytes,
  exeName: `${pkg.productName || 'DarkX Launcher'}.exe`
}, null, 2));

console.log(`[setup-build] Упаковка (${estimatedMb} МБ) в installer/payload/app.zip...`);
if (fs.existsSync(payloadZip)) fs.unlinkSync(payloadZip);
const zip = new AdmZip();
zip.addLocalFolder(unpackedDir);
zip.writeZip(payloadZip);

console.log('[setup-build] Сборка кастомного установщика DarkX-Launcher-Setup...');
let ebCli;
try {
  ebCli = require.resolve('electron-builder/cli.js', { paths: [root] });
} catch (_) {
  ebCli = path.join(root, 'node_modules', 'electron-builder', 'cli.js');
}

const buildEnv = Object.assign({
  ELECTRON_MIRROR: 'https://cdn.npmmirror.com/binaries/electron/',
  ELECTRON_BUILDER_BINARIES_MIRROR: 'https://cdn.npmmirror.com/binaries/electron-builder-binaries/'
}, process.env);

const res = spawnSync(
  process.execPath,
  [ebCli, '--config', 'installer/builder.json', '--win', 'portable', '--x64'],
  { cwd: root, stdio: 'inherit', env: buildEnv }
);

try { fs.unlinkSync(payloadZip); } catch (_) {}

if (res.status !== 0) {
  console.error('[setup-build] Ошибка сборки установщика.');
  process.exit(res.status || 1);
}

console.log(`[setup-build] Готово! Установщик сохранён в dist/DarkX-Launcher-Setup-${pkg.version}-x64.exe`);
