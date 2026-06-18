document.getElementById('goBack').addEventListener('click', () => history.back());

// Show current site — background.js passes the original blocked URL explicitly
// via ?from=, since document.referrer is empty on a background-script redirect
// (which used to fall back to this very page's own URL).
try {
  const from = new URLSearchParams(location.search).get('from');
  if (from) {
    const host = new URL(from).hostname.replace(/^www\./, '');
    document.getElementById('siteName').textContent = host;
  } else {
    document.getElementById('siteName').style.display = 'none';
  }
} catch (e) {
  document.getElementById('siteName').style.display = 'none';
}

// Countdown — reads the same focusState that background.js writes,
// so this page and the bubble's timer always agree on time remaining.
function tick() {
  chrome.storage.local.get(['focusState'], res => {
    const state = res.focusState || {};
    if (!state.focusLockEnd) {
      document.getElementById('countdown').textContent = '--:--';
      return;
    }
    const remaining = Math.max(0, state.focusLockEnd - Date.now());
    const mins = Math.floor(remaining / 60000);
    const secs = Math.floor((remaining % 60000) / 1000);
    document.getElementById('countdown').textContent =
      String(mins).padStart(2, '0') + ':' + String(secs).padStart(2, '0');

    const phase = state.pomodoroPhase === 'break' ? 'Break coming up — almost there' : 'Deep work in progress';
    document.getElementById('phaseLabel').textContent = phase;

    if (remaining <= 0) {
      document.getElementById('countdown').textContent = '00:00';
      setTimeout(() => location.reload(), 1500);
    }
  });
}

tick();
setInterval(tick, 1000);

// Live-update the instant the lock ends or a Pomodoro phase flips,
// instead of waiting for the next 1s poll.
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes.focusState) tick();
});
