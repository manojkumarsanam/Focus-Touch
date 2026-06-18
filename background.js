// ─── Focus Touch Background Service Worker ────────────────────────────────────
// All state lives in chrome.storage.local on-device. Nothing here makes a
// network request or sends data anywhere — privacy by construction.

const DEFAULT_STATE = {
  focusLock: false,    // a timer is running (Pomodoro OR Focus Lock)
  blocking: false,     // sites are actually blocked — true only for Focus Lock, never Pomodoro
  focusLockEnd: null,
  focusLockStart: null,
  ytClean: false,
  customBlockedSites: [],
  timerMode: 'pomodoro', // 'pomodoro' | 'custom'
  pomodoroWork: 25,
  pomodoroBreak: 5,
  customMinutes: 30,
  pomodoroPhase: 'work', // 'work' | 'break'
  pomodoroCount: 0,
  notifications: true,
  stats: {
    sessionsCompleted: 0,
    totalFocusMinutes: 0,
    currentStreak: 0,
    longestStreak: 0,
    lastSessionDate: null, // 'YYYY-MM-DD'
  },
  emergencyLog: [], // [{date, reason}] — local accountability trail, never transmitted
};

// ─── State helpers ────────────────────────────────────────────────────────────
async function getState() {
  return new Promise(resolve => {
    chrome.storage.local.get(['focusState'], res => {
      const stored = res.focusState || {};
      resolve({
        ...DEFAULT_STATE,
        ...stored,
        stats: { ...DEFAULT_STATE.stats, ...(stored.stats || {}) },
      });
    });
  });
}

async function setState(partial) {
  const current = await getState();
  const next = { ...current, ...partial };
  return new Promise(resolve => {
    chrome.storage.local.set({ focusState: next }, () => resolve(next));
  });
}

function todayStr() {
  return new Date().toISOString().slice(0, 10);
}

// ─── Stats ───────────────────────────────────────────────────────────────────
async function recordCompletedSession(minutes) {
  const state = await getState();
  const today = todayStr();
  const stats = { ...state.stats };

  stats.sessionsCompleted += 1;
  stats.totalFocusMinutes += Math.round(minutes);

  if (stats.lastSessionDate === today) {
    // already counted today, streak unchanged
  } else {
    const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
    stats.currentStreak = stats.lastSessionDate === yesterday ? stats.currentStreak + 1 : 1;
    stats.lastSessionDate = today;
    stats.longestStreak = Math.max(stats.longestStreak, stats.currentStreak);
  }

  return setState({ stats });
}

// ─── Notifications ───────────────────────────────────────────────────────────
function notify(title, message) {
  getState().then(state => {
    if (!state.notifications) return;
    chrome.notifications.create({
      type: 'basic',
      iconUrl: 'icons/icon128.png',
      title,
      message,
    });
  });
}

// ─── Blocked URL checker ─────────────────────────────────────────────────────
const DEFAULT_BLOCKED_DOMAINS = ['youtube.com', 'instagram.com', 'twitter.com', 'x.com', 'reddit.com'];

function isBlockedUrl(url, state) {
  if (!url || !url.startsWith('http')) return false;
  // Don't block the extension's own blocked page
  if (url.startsWith(chrome.runtime.getURL(''))) return false;
  try {
    const hostname = new URL(url).hostname.replace(/^www\./, '');
    const allBlocked = [...DEFAULT_BLOCKED_DOMAINS, ...(state.customBlockedSites || [])];
    return allBlocked.some(domain => hostname === domain || hostname.endsWith('.' + domain));
  } catch {
    return false;
  }
}

function blockedPageUrlFor(originalUrl) {
  return chrome.runtime.getURL('blocked.html') + '?from=' + encodeURIComponent(originalUrl);
}

// Chrome blocks content-script injection on chrome:// and about: pages for every
// extension — that's a platform restriction, not something we can work around.
// Our own blocked.html is the one extension page we DO want the bubble on.
function isInjectableUrl(url) {
  if (!url) return false;
  if (url.startsWith('chrome://') || url.startsWith('about:') || url.startsWith('edge://')) return false;
  if (url.startsWith('chrome-extension://') || url.startsWith('moz-extension://')) {
    return url.startsWith(chrome.runtime.getURL('blocked.html'));
  }
  return true;
}

// Sweep all open tabs and redirect any that are on blocked domains
async function sweepBlockedTabs(state) {
  if (!state.blocking) return;
  const tabs = await chrome.tabs.query({});
  const blockedPageUrl = chrome.runtime.getURL('blocked.html');
  for (const tab of tabs) {
    if (tab.url && isBlockedUrl(tab.url, state) && !tab.url.startsWith(blockedPageUrl)) {
      chrome.tabs.update(tab.id, { url: blockedPageUrlFor(tab.url) }).catch(() => {});
    }
  }
}

// ─── Validation ──────────────────────────────────────────────────────────────
const DOMAIN_RE = /^(?!-)[a-z0-9-]{1,63}(?<!-)(\.[a-z0-9-]{1,63})+$/i;
function sanitizeDomain(raw) {
  const cleaned = String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/\/.*$/, '')
    .replace(/^www\./, '');
  return DOMAIN_RE.test(cleaned) ? cleaned : null;
}

// ─── Blocking ────────────────────────────────────────────────────────────────
// Only ever called with rules enabled when state.blocking is true — Pomodoro
// sessions never reach the "enable" branch, so they never touch site blocking.
async function updateBlockRules(state) {
  if (!state.blocking) {
    await chrome.declarativeNetRequest.updateEnabledRulesets({
      disableRulesetIds: ['block_rules']
    });
    const existing = await chrome.declarativeNetRequest.getDynamicRules();
    if (existing.length > 0) {
      await chrome.declarativeNetRequest.updateDynamicRules({
        removeRuleIds: existing.map(r => r.id)
      });
    }
    return;
  }

  await chrome.declarativeNetRequest.updateEnabledRulesets({
    enableRulesetIds: ['block_rules']
  });

  const existing = await chrome.declarativeNetRequest.getDynamicRules();
  if (existing.length > 0) {
    await chrome.declarativeNetRequest.updateDynamicRules({
      removeRuleIds: existing.map(r => r.id)
    });
  }

  if (state.customBlockedSites && state.customBlockedSites.length > 0) {
    const dynamicRules = state.customBlockedSites.map((site, i) => ({
      id: 1000 + i,
      priority: 1,
      action: { type: 'redirect', redirect: { extensionPath: '/blocked.html' } },
      condition: {
        urlFilter: `*${site}*`,
        resourceTypes: ['main_frame']
      }
    }));
    await chrome.declarativeNetRequest.updateDynamicRules({ addRules: dynamicRules });
  }
}

// ─── Badge ───────────────────────────────────────────────────────────────────
async function updateBadge(state) {
  if (!state.focusLock || !state.focusLockEnd) {
    chrome.action.setBadgeText({ text: '' });
    return;
  }
  const remainingMin = Math.max(0, Math.ceil((state.focusLockEnd - Date.now()) / 60000));
  const color = state.pomodoroPhase === 'break' ? '#34c759' : (state.blocking ? '#ff3b30' : '#0a84ff');
  chrome.action.setBadgeBackgroundColor({ color });
  chrome.action.setBadgeText({ text: String(remainingMin) });
}

// ─── Timer ───────────────────────────────────────────────────────────────────
// blocking=true is a real Focus Lock (sites blocked, hard to cancel).
// blocking=false is a plain Pomodoro timer — no blocking, cancel anytime.
async function startFocusLock(minutes, blocking = true) {
  const start = Date.now();
  const end = start + minutes * 60 * 1000;
  const state = await setState({ focusLock: true, blocking, focusLockEnd: end, focusLockStart: start });
  await updateBlockRules(state);

  chrome.alarms.clear('focusEnd');
  chrome.alarms.create('focusEnd', { delayInMinutes: minutes });
  chrome.alarms.clear('badgeTick');
  chrome.alarms.create('badgeTick', { delayInMinutes: 1, periodInMinutes: 1 });

  await sweepBlockedTabs(state);
  await updateBadge(state);

  broadcastToTabs({ type: 'FOCUS_LOCK_STARTED', end, blocking });
  return state;
}

// When a tab got redirected to blocked.html, the original URL it was on is
// preserved in the ?from= query param. Once the lock lifts (end of session,
// or a Pomodoro break), send each blocked tab back to what it was playing.
async function restoreBlockedTabs() {
  const blockedPrefix = chrome.runtime.getURL('blocked.html');
  const tabs = await chrome.tabs.query({});
  for (const tab of tabs) {
    if (!tab.url || !tab.url.startsWith(blockedPrefix)) continue;
    try {
      const from = new URL(tab.url).searchParams.get('from');
      if (from) chrome.tabs.update(tab.id, { url: from }).catch(() => {});
    } catch {}
  }
}

async function endFocusLock({ completed = true } = {}) {
  const prev = await getState();
  if (completed && prev.focusLockStart) {
    const minutes = (Date.now() - prev.focusLockStart) / 60000;
    await recordCompletedSession(minutes);
  }
  const state = await setState({ focusLock: false, blocking: false, focusLockEnd: null, focusLockStart: null, pomodoroPhase: 'work' });
  await updateBlockRules(state);
  chrome.alarms.clear('focusEnd');
  chrome.alarms.clear('badgeTick');
  await updateBadge(state);
  await restoreBlockedTabs();
  broadcastToTabs({ type: 'FOCUS_LOCK_ENDED' });
  return state;
}

async function emergencyEndFocusLock(reason) {
  const state = await getState();
  const entry = { date: new Date().toISOString(), reason: String(reason || '').slice(0, 200) };
  const emergencyLog = [...(state.emergencyLog || []), entry].slice(-50);
  await setState({ emergencyLog });
  notify('Focus Touch', 'Session ended early via emergency override.');
  return endFocusLock({ completed: false });
}

function broadcastToTabs(msg) {
  chrome.tabs.query({}, tabs => {
    tabs.forEach(tab => {
      chrome.tabs.sendMessage(tab.id, msg).catch(() => {});
    });
  });
}

// ─── Alarm listener ──────────────────────────────────────────────────────────
chrome.alarms.onAlarm.addListener(async alarm => {
  if (alarm.name === 'badgeTick') {
    const state = await getState();
    await updateBadge(state);
    return;
  }

  if (alarm.name === 'focusEnd') {
    const state = await getState();
    if (state.timerMode === 'pomodoro') {
      if (state.pomodoroPhase === 'work') {
        const breakMins = state.pomodoroBreak;
        if (state.focusLockStart) await recordCompletedSession((Date.now() - state.focusLockStart) / 60000);
        await setState({ pomodoroPhase: 'break', pomodoroCount: state.pomodoroCount + 1 });
        notify('Focus session complete', `Break time — ${breakMins} min.`);
        broadcastToTabs({ type: 'POMODORO_BREAK', duration: breakMins });
        const s = await setState({ focusLock: false, blocking: false, focusLockStart: null });
        await updateBlockRules(s);
        await updateBadge(s);
        await restoreBlockedTabs();
        chrome.alarms.create('focusEnd', { delayInMinutes: breakMins });
      } else {
        notify('Break over', 'Starting next focus session.');
        broadcastToTabs({ type: 'POMODORO_WORK_START' });
        await startFocusLock(state.pomodoroWork, false);
        await setState({ pomodoroPhase: 'work' });
      }
    } else {
      notify('Focus session complete', 'Nice work — your focus lock has ended.');
      await endFocusLock({ completed: true });
    }
  }
});

// ─── Message handler ─────────────────────────────────────────────────────────
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  (async () => {
    const state = await getState();

    switch (msg.type) {
      case 'GET_STATE':
        sendResponse(state);
        break;

      case 'START_FOCUS': {
        // The real hard lock: blocks sites, can't be cancelled except via the
        // emergency override.
        const mins = Math.min(Math.max(parseInt(msg.minutes) || state.pomodoroWork, 1), 480);
        const s = await startFocusLock(mins, true);
        await setState({ timerMode: msg.mode || 'custom', pomodoroPhase: 'work' });
        sendResponse(s);
        break;
      }

      case 'END_FOCUS': {
        // Only refuse to end when it's an actual blocking Focus Lock.
        // A plain Pomodoro timer can be stopped anytime.
        if (state.focusLock && state.blocking && !msg.force) {
          sendResponse({ error: 'LOCKED', end: state.focusLockEnd });
        } else {
          const s = await endFocusLock({ completed: false });
          sendResponse(s);
        }
        break;
      }

      case 'EMERGENCY_END_FOCUS': {
        if (!state.focusLock) {
          sendResponse(state);
          break;
        }
        const s = await emergencyEndFocusLock(msg.reason);
        sendResponse(s);
        break;
      }

      case 'START_POMODORO': {
        // Pomodoro is just a timer — never enables site blocking.
        const s = await setState({ timerMode: 'pomodoro', pomodoroPhase: 'work', pomodoroCount: 0 });
        const result = await startFocusLock(s.pomodoroWork, false);
        sendResponse(result);
        break;
      }

      case 'SET_YT_CLEAN': {
        const s = await setState({ ytClean: msg.value });
        broadcastToTabs({ type: 'YT_CLEAN_CHANGED', value: msg.value });
        sendResponse(s);
        break;
      }

      case 'SET_CUSTOM_SITES': {
        const sanitized = (msg.sites || []).map(sanitizeDomain).filter(Boolean);
        const s = await setState({ customBlockedSites: [...new Set(sanitized)] });
        if (state.focusLock) await updateBlockRules(s);
        sendResponse(s);
        break;
      }

      case 'SET_TIMER_SETTINGS': {
        const s = await setState({
          pomodoroWork: msg.pomodoroWork || state.pomodoroWork,
          pomodoroBreak: msg.pomodoroBreak || state.pomodoroBreak,
          customMinutes: msg.customMinutes || state.customMinutes,
        });
        sendResponse(s);
        break;
      }

      case 'OPEN_OPTIONS': {
        chrome.runtime.openOptionsPage();
        sendResponse({ ok: true });
        break;
      }

      case 'SET_NOTIFICATIONS': {
        const s = await setState({ notifications: !!msg.value });
        sendResponse(s);
        break;
      }

      case 'CLEAR_ALL_DATA': {
        chrome.alarms.clearAll();
        await chrome.declarativeNetRequest.updateEnabledRulesets({ disableRulesetIds: ['block_rules'] }).catch(() => {});
        const existing = await chrome.declarativeNetRequest.getDynamicRules();
        if (existing.length > 0) {
          await chrome.declarativeNetRequest.updateDynamicRules({ removeRuleIds: existing.map(r => r.id) });
        }
        await new Promise(resolve => chrome.storage.local.clear(resolve));
        await chrome.action.setBadgeText({ text: '' });
        sendResponse(DEFAULT_STATE);
        break;
      }

      default:
        sendResponse({ error: 'Unknown message type' });
    }
  })();
  return true; // async response
});

// ─── Tab watcher — catches navigations that slip past declarativeNetRequest ───
chrome.tabs.onUpdated.addListener(async (tabId, changeInfo, tab) => {
  const url = changeInfo.url || tab.url;
  if (!url) return;

  if (changeInfo.status === 'complete' && isInjectableUrl(url)) {
    chrome.scripting.executeScript({
      target: { tabId },
      files: ['content.js']
    }).catch(() => {});
  }

  const state = await getState();
  if (!state.focusLock) return;

  const blockedPageUrl = chrome.runtime.getURL('blocked.html');
  if (url.startsWith(blockedPageUrl)) return;

  if (isBlockedUrl(url, state)) {
    chrome.tabs.update(tabId, { url: blockedPageUrlFor(url) }).catch(() => {});
  }
});

chrome.webNavigation.onHistoryStateUpdated.addListener(async (details) => {
  if (details.frameId !== 0) return;
  const state = await getState();
  if (!state.focusLock) return;
  if (isBlockedUrl(details.url, state)) {
    chrome.tabs.update(details.tabId, { url: blockedPageUrlFor(details.url) }).catch(() => {});
  }
});

// ─── Inject content script into already-open tabs ────────────────────────────
async function injectIntoAllTabs() {
  const tabs = await chrome.tabs.query({});
  for (const tab of tabs) {
    if (!isInjectableUrl(tab.url)) continue;
    try {
      await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        files: ['content.js']
      });
    } catch (e) {
      // Tab may not allow injection (PDF, devtools, etc) — skip silently
    }
  }
}

// ─── On install ──────────────────────────────────────────────────────────────
chrome.runtime.onInstalled.addListener(async () => {
  const existing = await getState();
  if (existing.focusLock && existing.focusLockEnd && Date.now() > existing.focusLockEnd) {
    await endFocusLock({ completed: true });
  }
  await injectIntoAllTabs();
});

// ─── On service worker startup (e.g. browser restart, extension reload) ──────
chrome.runtime.onStartup.addListener(async () => {
  const state = await getState();
  if (state.focusLock && state.focusLockEnd && Date.now() > state.focusLockEnd) {
    await endFocusLock({ completed: true });
  } else if (state.focusLock) {
    await updateBlockRules(state);
    await sweepBlockedTabs(state);
    chrome.alarms.create('badgeTick', { delayInMinutes: 1, periodInMinutes: 1 });
    await updateBadge(state);
  }
  await injectIntoAllTabs();
});
