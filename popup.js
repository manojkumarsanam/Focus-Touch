function escapeHtml(str) {
  return String(str).replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));
}

function send(msg) {
  return new Promise(resolve => chrome.runtime.sendMessage(msg, res => resolve(res || {})));
}

let state = {};
let tickInterval = null;

async function refresh() {
  state = await send({ type: 'GET_STATE' });
  render();
}

function fmt(ms) {
  const m = Math.floor(ms / 60000);
  const s = Math.floor((ms % 60000) / 1000);
  return String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0');
}

function render() {
  const dot = document.getElementById('statusDot');
  dot.classList.toggle('active', !!(state.focusLock && state.blocking));

  const body = document.getElementById('body');
  const stats = state.stats || {};
  clearInterval(tickInterval);

  if (state.focusLock && state.focusLockEnd) {
    const phase = state.pomodoroPhase === 'break' ? 'Break' : 'Deep work';
    const msg = state.blocking
      ? `<div class="lock-msg">Focus Lock is active — sites are blocked. Use the on-page bubble's emergency override if you truly need to stop early.</div>`
      : `<div class="lock-msg">Pomodoro timer — sites aren't blocked. <span class="link" id="ppStop">Stop early</span></div>`;
    body.innerHTML = `
      <div class="timer-big" id="ppTimer">${fmt(Math.max(0, state.focusLockEnd - Date.now()))}</div>
      <div class="timer-sub">${phase} in progress</div>
      ${msg}
    `;
    const stopLink = document.getElementById('ppStop');
    if (stopLink) stopLink.addEventListener('click', async () => {
      state = await send({ type: 'END_FOCUS', force: true });
      render();
    });
    tickInterval = setInterval(() => {
      const el = document.getElementById('ppTimer');
      if (!el) { clearInterval(tickInterval); return; }
      el.textContent = fmt(Math.max(0, state.focusLockEnd - Date.now()));
    }, 1000);
  } else {
    body.innerHTML = `
      <div class="stats-grid">
        <div class="stat-box"><div class="stat-num">${stats.currentStreak || 0}</div><div class="stat-label">Streak</div></div>
        <div class="stat-box"><div class="stat-num">${stats.sessionsCompleted || 0}</div><div class="stat-label">Sessions</div></div>
        <div class="stat-box"><div class="stat-num">${Math.round((stats.totalFocusMinutes || 0) / 60)}h</div><div class="stat-label">Focused</div></div>
      </div>
      <div class="quick-row">
        <button class="quick-btn" data-mins="25">25 min</button>
        <button class="quick-btn" data-mins="50">50 min</button>
        <button class="quick-btn" data-mins="90">90 min</button>
      </div>
      <button class="btn btn-secondary" id="ppPomo">Start Pomodoro (${state.pomodoroWork || 25}/${state.pomodoroBreak || 5})</button>
    `;
    body.querySelectorAll('.quick-btn').forEach(btn => {
      btn.addEventListener('click', async () => {
        const mins = parseInt(btn.dataset.mins);
        state = await send({ type: 'START_FOCUS', minutes: mins, mode: 'custom' });
        render();
      });
    });
    document.getElementById('ppPomo').addEventListener('click', async () => {
      state = await send({ type: 'START_POMODORO' });
      render();
    });
  }
}

document.getElementById('openOptions').addEventListener('click', () => chrome.runtime.openOptionsPage());
document.getElementById('openSource').addEventListener('click', () => {
  chrome.tabs.create({ url: 'https://github.com/manojkumarsanam/Focus-Touch' });
});

refresh();
