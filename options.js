function escapeHtml(str) {
  return String(str).replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));
}

function send(msg) {
  return new Promise(resolve => chrome.runtime.sendMessage(msg, res => resolve(res || {})));
}

let state = {};

async function refresh() {
  state = await send({ type: 'GET_STATE' });
  render();
}

function render() {
  const stats = state.stats || {};
  document.getElementById('statsGrid').innerHTML = `
    <div class="stat-box"><div class="stat-num">${stats.currentStreak || 0}</div><div class="stat-label">Day streak</div></div>
    <div class="stat-box"><div class="stat-num">${stats.longestStreak || 0}</div><div class="stat-label">Best streak</div></div>
    <div class="stat-box"><div class="stat-num">${stats.sessionsCompleted || 0}</div><div class="stat-label">Sessions</div></div>
    <div class="stat-box"><div class="stat-num">${Math.round((stats.totalFocusMinutes || 0) / 60)}h</div><div class="stat-label">Total focus</div></div>
  `;

  const defaults = ['youtube.com', 'instagram.com', 'twitter.com / x.com', 'reddit.com'];
  const custom = state.customBlockedSites || [];
  document.getElementById('siteList').innerHTML = `
    ${defaults.map(s => `<div class="site-tag"><span class="site-tag-name">${escapeHtml(s)}</span><span class="site-default">default</span></div>`).join('')}
    ${custom.map((s, i) => `<div class="site-tag"><span class="site-tag-name">${escapeHtml(s)}</span><button class="site-remove" data-i="${i}">✕</button></div>`).join('')}
  `;
  document.querySelectorAll('.site-remove').forEach(btn => {
    btn.addEventListener('click', async () => {
      const i = parseInt(btn.dataset.i);
      const sites = [...(state.customBlockedSites || [])];
      sites.splice(i, 1);
      state = await send({ type: 'SET_CUSTOM_SITES', sites });
      render();
    });
  });

  document.getElementById('ytToggle').classList.toggle('on', !!state.ytClean);
  document.getElementById('notifToggle').classList.toggle('on', state.notifications !== false);

  document.getElementById('pomoWork').value = state.pomodoroWork || 25;
  document.getElementById('pomoBreak').value = state.pomodoroBreak || 5;
  document.getElementById('customMins').value = state.customMinutes || 30;

  const log = state.emergencyLog || [];
  document.getElementById('emergencyLog').innerHTML = log.length
    ? log.slice().reverse().map(e => `<div class="entry"><span class="date">${new Date(e.date).toLocaleString()}</span> — ${escapeHtml(e.reason || '(no reason given)')}</div>`).join('')
    : '<div class="entry">No emergency overrides used yet.</div>';
}

document.getElementById('siteAdd').addEventListener('click', async () => {
  const input = document.getElementById('siteInput');
  const val = input.value.trim().replace(/^https?:\/\//, '').replace(/\/$/, '');
  if (!val) return;
  const sites = [...(state.customBlockedSites || []), val];
  state = await send({ type: 'SET_CUSTOM_SITES', sites });
  input.value = '';
  render();
});

document.getElementById('ytToggle').addEventListener('click', async () => {
  state = await send({ type: 'SET_YT_CLEAN', value: !state.ytClean });
  render();
});

document.getElementById('notifToggle').addEventListener('click', async () => {
  state = await send({ type: 'SET_NOTIFICATIONS', value: state.notifications === false });
  render();
});

document.getElementById('saveTimers').addEventListener('click', async () => {
  const pomodoroWork = parseInt(document.getElementById('pomoWork').value) || 25;
  const pomodoroBreak = parseInt(document.getElementById('pomoBreak').value) || 5;
  const customMinutes = parseInt(document.getElementById('customMins').value) || 30;
  state = await send({ type: 'SET_TIMER_SETTINGS', pomodoroWork, pomodoroBreak, customMinutes });
  render();
});

document.getElementById('clearData').addEventListener('click', async () => {
  if (!confirm('This will erase all settings, stats, and blocked sites on this device. Continue?')) return;
  state = await send({ type: 'CLEAR_ALL_DATA' });
  render();
});

refresh();
