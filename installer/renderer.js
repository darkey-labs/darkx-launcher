'use strict';

const LOGO_SVG = `<svg viewBox="0 0 160 160" width="100%" height="100%" aria-hidden="true">
  <g fill="#E4E4E2">
    <circle cx="30.5" cy="30.5" r="10"/>
    <circle cx="129.5" cy="129.5" r="10"/>
  </g>
  <g stroke="#E4E4E2" stroke-width="12.5" fill="none">
    <line x1="36" y1="36" x2="65.5" y2="65.5"/>
    <line x1="94" y1="94" x2="124" y2="124"/>
  </g>
  <line x1="127.5" y1="29.5" x2="31" y2="127" stroke="#FF7300" stroke-width="12.5" stroke-linecap="round"/>
</svg>`;

const ICON_DOWNLOAD = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
  <path d="M12 4v11m0 0l-4.5-4.5M12 15l4.5-4.5"/>
  <path d="M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"/>
</svg>`;

const ICON_FOLDER = `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
  <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>
</svg>`;

const ICON_PLAY = `<svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
  <path d="M7 5v14l11-7z"/>
</svg>`;

const FUN_PHRASES = [
  'Копаю глубже...',
  'Взрываю кристаллы...',
  'Крафчу булаву...',
  'Спавню криперов...',
  'Взрываю весь мир...',
  'Расставляю руду...',
  'Заставляю DarkAI работать...',
  'Зачаровываю кирку на Удачу III...',
  'Ищу древние обломки...',
  'Заряжаю маяк незеритом...',
  'Пересчитываю чанки...',
  'Приручаю аксолотля...'
];

const state = {
  step: 'welcome', // welcome | folder | options | installing | done | error
  installDir: 'C:\\Program Files\\DarkX Launcher',
  estimatedMb: 446,
  version: '1.1.7',
  shortcuts: true,
  progress: 0,
  stageText: 'Подготовка файлов (0.00%)',
  phraseIndex: 0,
  errorText: ''
};

let phraseTimer = null;

function esc(s) {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatDrivePath(fullPath) {
  const raw = String(fullPath || '');
  const m = /^([A-Za-z]:\\)(.*)$/.exec(raw);
  if (m) {
    return `<strong>${esc(m[1])}</strong>${esc(m[2])}`;
  }
  return esc(raw);
}

function startPhraseLoop() {
  stopPhraseLoop();
  state.phraseIndex = 0;
  phraseTimer = setInterval(() => {
    if (state.step !== 'installing') return;
    let next = (state.phraseIndex + 1) % FUN_PHRASES.length;
    if (FUN_PHRASES.length > 2) {
      const rand = Math.floor(Math.random() * FUN_PHRASES.length);
      next = rand === state.phraseIndex ? (rand + 1) % FUN_PHRASES.length : rand;
    }
    state.phraseIndex = next;
    const el = document.getElementById('phrase-line');
    if (el) {
      el.textContent = FUN_PHRASES[next];
      el.classList.remove('phrase-swap');
      void el.offsetWidth;
      el.classList.add('phrase-swap');
    }
  }, 3000);
}

function stopPhraseLoop() {
  if (phraseTimer) {
    clearInterval(phraseTimer);
    phraseTimer = null;
  }
}

function renderWelcome(stage) {
  stage.innerHTML = `
    <div class="step-view">
      <div class="welcome-preview-wrap" aria-hidden="true">
        <div class="welcome-preview-card">
          <div class="wp-top">
            <div class="wp-acc"><span class="wp-dot"></span><span>chelovek</span></div>
            <div>DarkX Launcher</div>
            <div>&nbsp;</div>
          </div>
          <div class="wp-body">
            <div class="wp-inst-col">
              <div class="wp-inst-card">
                <img src="../assets/cover.jpg" alt="">
                <div class="wp-inst-overlay">
                  <div class="wp-inst-badge">D1</div>
                  <div class="wp-inst-title">DarkX 1.21.11</div>
                  <div class="wp-inst-sub">1.21.11 · DX Visuals</div>
                </div>
              </div>
              <div class="wp-inst-mini">
                <span>DarkX 1.21.4</span>
                <span style="color:#FF7300">▶</span>
              </div>
            </div>
            <div class="wp-right-col">
              <div class="wp-hero-title"><span>chelovek</span>,<br>кубы заждались</div>
              <div class="wp-play-row">
                <div class="wp-grid-btn"></div>
                <div class="wp-play-btn">▶ Играть</div>
              </div>
              <div class="wp-news">
                <div class="wp-news-h">Обновления клиента</div>
                <div class="wp-rel">
                  <div class="wp-rel-v">v1.4.0</div>
                  <div class="wp-rel-b">• 1.8.9 FORGE PORT<br>• Added AnimatedInv</div>
                </div>
                <div class="wp-rel">
                  <div class="wp-rel-v">v1.3.8</div>
                  <div class="wp-rel-b">• More DX Network features</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div class="welcome-content">
        <h1 class="welcome-title">
          Давайте откроем<br>
          <span class="accent-word">новый лаунчер</span>.
        </h1>
      </div>

      <div class="actions-left">
        <button id="go-folder" class="btn btn-primary" type="button">
          ${ICON_DOWNLOAD}
          <span>Установить</span>
        </button>
      </div>
    </div>
  `;
  document.getElementById('go-folder').onclick = () => {
    state.step = 'folder';
    render();
  };
}

function renderFolder(stage) {
  stage.innerHTML = `
    <div class="step-view">
      <h1 class="step-heading">Куда ставим?</h1>
      <div class="step-subtitle">
        Лаунчер займёт <span class="accent-num">~${esc(state.estimatedMb)} МБ.</span>
      </div>

      <button id="path-box" class="path-pill" type="button" title="${esc(state.installDir)}">
        <span class="path-icon">${ICON_FOLDER}</span>
        <span class="path-text">${formatDrivePath(state.installDir)}</span>
      </button>

      <p class="helper-note">
        Кстати, советую ставить лаунчер на диск с большим объёмом места, особенно если ты планируешь играть с большими сборками!
      </p>

      <div class="actions-right">
        <button id="btn-back" class="btn btn-ghost" type="button">Назад</button>
        <button id="btn-change-dir" class="btn btn-secondary" type="button">Сменить папку</button>
        <button id="btn-next" class="btn btn-primary" type="button">Далее</button>
      </div>
    </div>
  `;

  const chooseFolder = async () => {
    const picked = await window.setupApi.pickFolder(state.installDir);
    if (picked) {
      state.installDir = picked;
      render();
    }
  };
  document.getElementById('path-box').onclick = chooseFolder;
  document.getElementById('btn-change-dir').onclick = chooseFolder;
  document.getElementById('btn-back').onclick = () => {
    state.step = 'welcome';
    render();
  };
  document.getElementById('btn-next').onclick = () => {
    state.step = 'options';
    render();
  };
}

function renderOptions(stage) {
  stage.innerHTML = `
    <div class="step-view">
      <h1 class="step-heading">Дополнительно</h1>
      <div class="step-subtitle">
        Выбери то что установщик может<br>сделать дополнительно:
      </div>

      <div id="shortcut-toggle" class="toggle-row" role="switch" aria-checked="${state.shortcuts ? 'true' : 'false'}" tabindex="0">
        <div class="switch-track ${state.shortcuts ? 'on' : ''}">
          <div class="switch-knob"></div>
        </div>
        <span class="toggle-label">Добавить в "Пуск" и на рабочий стол</span>
      </div>

      <div class="actions-right">
        <button id="btn-back" class="btn btn-ghost" type="button">Назад</button>
        <button id="btn-install-now" class="btn btn-primary" type="button">
          ${ICON_DOWNLOAD}
          <span>Установить</span>
        </button>
      </div>
    </div>
  `;

  const toggleEl = document.getElementById('shortcut-toggle');
  const flip = () => {
    state.shortcuts = !state.shortcuts;
    render();
  };
  toggleEl.onclick = flip;
  toggleEl.onkeydown = (e) => {
    if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault();
      flip();
    }
  };
  document.getElementById('btn-back').onclick = () => {
    state.step = 'folder';
    render();
  };
  document.getElementById('btn-install-now').onclick = () => {
    state.step = 'installing';
    state.progress = 0;
    state.stageText = 'Подготовка файлов (0.00%)';
    state.errorText = '';
    render();
    startPhraseLoop();
    window.setupApi.startInstall({
      installDir: state.installDir,
      shortcuts: state.shortcuts
    });
  };
}

function renderInstalling(stage) {
  stage.innerHTML = `
    <div class="step-view">
      <h1 class="step-heading">Скачиваю...</h1>
      <div class="step-subtitle">А пока... Наслаждайся этим черным окном.</div>

      <div class="progress-bottom">
        <div id="phrase-line" class="phrase-line phrase-swap">${esc(FUN_PHRASES[state.phraseIndex])}</div>
        <div id="stage-line" class="stage-line">${esc(state.stageText)}</div>
        <div class="bar-track">
          <div id="bar-fill" class="bar-fill" style="width:${Math.max(0, Math.min(100, state.progress)).toFixed(2)}%"></div>
        </div>
      </div>
    </div>
  `;
}

function renderDone(stage) {
  stage.innerHTML = `
    <div class="step-view">
      <h1 class="step-heading">Готово!</h1>
      <div class="step-subtitle">
        <span class="accent-num">DarkX Launcher</span> успешно установлен и ждёт тебя.
      </div>

      <div class="actions-right">
        <button id="btn-finish-close" class="btn btn-secondary" type="button">Закрыть</button>
        <button id="btn-finish-launch" class="btn btn-primary" type="button">
          ${ICON_PLAY}
          <span>Запустить лаунчер</span>
        </button>
      </div>
    </div>
  `;
  document.getElementById('btn-finish-close').onclick = () => window.setupApi.winClose();
  document.getElementById('btn-finish-launch').onclick = () => window.setupApi.launchApp();
}

function renderError(stage) {
  stage.innerHTML = `
    <div class="step-view">
      <h1 class="step-heading">Не получилось</h1>
      <div class="step-subtitle">Во время установки произошла ошибка.</div>
      <div class="error-box">${esc(state.errorText || 'Неизвестная ошибка')}</div>

      <div class="actions-right">
        <button id="btn-err-dir" class="btn btn-secondary" type="button">Сменить папку</button>
        <button id="btn-err-retry" class="btn btn-primary" type="button">Повторить</button>
      </div>
    </div>
  `;
  document.getElementById('btn-err-dir').onclick = () => {
    state.step = 'folder';
    render();
  };
  document.getElementById('btn-err-retry').onclick = () => {
    state.step = 'installing';
    state.progress = 0;
    state.stageText = 'Повторная попытка (0.00%)';
    render();
    startPhraseLoop();
    window.setupApi.startInstall({
      installDir: state.installDir,
      shortcuts: state.shortcuts
    });
  };
}

function render() {
  const stage = document.getElementById('setup-stage');
  if (!stage) return;
  if (state.step === 'welcome') renderWelcome(stage);
  else if (state.step === 'folder') renderFolder(stage);
  else if (state.step === 'options') renderOptions(stage);
  else if (state.step === 'installing') renderInstalling(stage);
  else if (state.step === 'done') renderDone(stage);
  else renderError(stage);
}

async function init() {
  document.getElementById('setup-logo').innerHTML = LOGO_SVG;
  document.getElementById('btn-min').onclick = () => window.setupApi.winMin();
  document.getElementById('btn-close').onclick = () => window.setupApi.winClose();

  window.setupApi.onProgress((p) => {
    if (!p) return;
    const pct = Math.max(0, Math.min(100, Number(p.percent) || 0));
    state.progress = pct;
    const label = p.label || 'Распаковка файлов';
    state.stageText = `${label} (${pct.toFixed(2)}%)`;
    const sl = document.getElementById('stage-line');
    const bf = document.getElementById('bar-fill');
    if (sl) sl.textContent = state.stageText;
    if (bf) bf.style.width = `${pct.toFixed(2)}%`;
  });

  window.setupApi.onDone((res) => {
    stopPhraseLoop();
    if (res && res.installDir) state.installDir = res.installDir;
    state.progress = 100;
    state.step = 'done';
    render();
  });

  window.setupApi.onError((err) => {
    stopPhraseLoop();
    state.errorText = (err && err.message) || String(err || 'Ошибка установки');
    state.step = 'error';
    render();
  });

  try {
    const info = await window.setupApi.init();
    if (info) {
      if (info.defaultDir) state.installDir = info.defaultDir;
      if (info.estimatedMb) state.estimatedMb = info.estimatedMb;
      if (info.version) state.version = info.version;
    }
  } catch (_) {}

  render();
}

init();
