'use strict';

const KEY = 'dsrtl';
const DEFAULTS = { enabled: true, mode: 'auto' };

async function getState() {
  try {
    const res = await chrome.storage.sync.get(KEY);
    return { ...DEFAULTS, ...(res && res[KEY]) };
  } catch (_) {
    return { ...DEFAULTS };
  }
}

async function syncBadge() {
  const s = await getState();
  chrome.action.setBadgeText({ text: s.enabled ? '' : 'OFF' });
  chrome.action.setBadgeBackgroundColor({ color: '#6b7280' });
  chrome.action.setTitle({
    title: s.enabled ? 'DeepSeek RTL: on' : 'DeepSeek RTL: off',
  });
}

chrome.runtime.onInstalled.addListener(syncBadge);
chrome.runtime.onStartup.addListener(syncBadge);
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'sync' && changes[KEY]) syncBadge();
});

chrome.commands.onCommand.addListener(async (command) => {
  if (command !== 'toggle-rtl') return;
  const current = await getState();
  await chrome.storage.sync.set({
    [KEY]: { enabled: !current.enabled, mode: current.mode || 'auto' },
  });
});

syncBadge();
