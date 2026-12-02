'use strict';

const KEY = 'dsrtl';
const DEFAULTS = { enabled: true, mode: 'auto' };

const enabledEl = document.getElementById('enabled');
const stateText = document.getElementById('stateText');
const hint = document.getElementById('hint');
const modeButtons = Array.from(document.querySelectorAll('[data-mode]'));

let state = { ...DEFAULTS };

function render() {
  enabledEl.checked = state.enabled;
  stateText.textContent = state.enabled ? 'On' : 'Off';
  document.body.classList.toggle('is-off', !state.enabled);

  for (const button of modeButtons) {
    const active = button.dataset.mode === state.mode;
    button.classList.toggle('active', active);
    button.setAttribute('aria-checked', active ? 'true' : 'false');
    button.disabled = !state.enabled;
  }

  hint.textContent =
    state.mode === 'force'
      ? 'Force RTL: every answer block renders right-to-left.'
      : 'Auto: each paragraph follows its own language.';
}

function save() {
  chrome.storage.sync.set({ [KEY]: { ...state } });
}

async function load() {
  try {
    const res = await chrome.storage.sync.get(KEY);
    state = { ...DEFAULTS, ...(res[KEY] || {}) };
  } catch (_) {
    state = { ...DEFAULTS };
  }
  render();
}

enabledEl.addEventListener('change', () => {
  state.enabled = enabledEl.checked;
  render();
  save();
});

for (const button of modeButtons) {
  button.addEventListener('click', () => {
    if (!state.enabled) return;
    state.mode = button.dataset.mode;
    render();
    save();
  });
}

load();
