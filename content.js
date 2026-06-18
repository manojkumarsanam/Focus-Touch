(() => {
  'use strict';

  // ─── Don't run inside iframes ──────────────────────────────────────────────
  if (window !== window.top) return;
  // Skip our own popup/options pages — they have their own controls — but
  // allow blocked.html so the bubble (and emergency override) stay reachable
  // even while a site is blocked.
  const isOwnExtensionPage = location.href.startsWith(chrome.runtime.getURL(''));
  const isBlockedPage = location.href.startsWith(chrome.runtime.getURL('blocked.html'));
  if (isOwnExtensionPage && !isBlockedPage) return;
  if (document.getElementById('ft-host')) return;

  function escapeHtml(str) {
    return String(str).replace(/[&<>"']/g, c => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[c]));
  }

  // ─── YouTube CSS selectors ────────────────────────────────────────────────
  const YT_CLEAN_CSS = `
    /* ── Homepage suggested feed — hidden inline, no fullscreen takeover ── */
    ytd-rich-grid-renderer,
    ytd-rich-section-renderer,
    ytd-feed-filter-chip-bar-renderer,
    #chips-wrapper { display: none !important; }

    /* ── Shorts — nuclear, every surface ── */
    ytd-reel-shelf-renderer,
    ytd-rich-shelf-renderer[is-shorts],
    ytd-reel-item-renderer,
    ytd-shorts,
    [is-shorts],
    [page-subtype="shorts"],
    ytd-browse[page-subtype="shorts"],
    a[href^="/shorts"],
    a[href*="/shorts/"],
    ytd-guide-entry-renderer a[href="/shorts"],
    ytd-mini-guide-entry-renderer[aria-label="Shorts"],
    ytd-guide-entry-renderer[aria-label="Shorts"],
    ytd-search ytd-video-renderer[is-shorts],
    ytd-search a[href*="/shorts/"],
    ytd-video-renderer a[href*="/shorts/"],
    ytd-grid-video-renderer a[href*="/shorts/"],
    ytd-compact-video-renderer a[href*="/shorts/"],
    div#shorts-container,
    ytd-rich-item-renderer:has(a[href*="/shorts/"]) { display: none !important; }

    /* ── Watch page sidebar + comments + end cards ── */
    #secondary, #related, ytd-compact-video-renderer,
    ytd-watch-next-secondary-results-renderer,
    #comments, ytd-comments, #chat,
    ytd-merch-shelf-renderer,
    .ytp-endscreen-content, .ytp-ce-element,
    ytd-clarify-box-renderer,
    ytd-info-panel-content-renderer,
    ytd-shelf-renderer,
    ytd-horizontal-card-list-renderer { display: none !important; }

    /* ── Expand video when sidebar gone ── */
    ytd-watch-flexy[is-two-columns_] #primary {
      max-width: 100% !important; padding-right: 0 !important;
    }

    /* ── Global noise ── */
    ytd-in-feed-ad-layout-renderer,
    ytd-video-masthead-ad-v3-renderer,
    .ytd-promoted-sparkles-web-renderer { display: none !important; }
  `;

  // ─── State ────────────────────────────────────────────────────────────────
  let appState = {};
  let menuOpen = false;
  let timerInterval = null;
  let currentPanel = null; // 'timer' | 'sites' | null

  // ─── Comm with background ─────────────────────────────────────────────────
  let _contextValid = true;

  function bgSend(msg) {
    if (!_contextValid) return Promise.resolve({});
    return new Promise(resolve => {
      try {
        chrome.runtime.sendMessage(msg, res => {
          if (chrome.runtime.lastError) {
            _contextValid = false;
            clearInterval(timerInterval);
            resolve({});
          } else {
            resolve(res || {});
          }
        });
      } catch (e) {
        _contextValid = false;
        resolve({});
      }
    });
  }

  async function refreshState() {
    appState = await bgSend({ type: 'GET_STATE' });
    render();
  }

  // ─── Apply YT clean mode ──────────────────────────────────────────────────
  const YT_STYLE_ID = 'ft-yt-clean';
  let shortsKillerInterval = null;

  function applyYTClean(enabled) {
    const isYT = location.hostname.includes('youtube.com');
    let el = document.getElementById(YT_STYLE_ID);

    if (enabled && isYT) {
      if (!el) {
        el = document.createElement('style');
        el.id = YT_STYLE_ID;
        (document.head || document.documentElement).appendChild(el);
      }
      el.textContent = YT_CLEAN_CSS;
      killShortsAudio();

      if (!shortsKillerInterval) {
        shortsKillerInterval = setInterval(killShortsAudio, 2000);
      }
    } else {
      if (el) el.textContent = '';
      if (shortsKillerInterval) {
        clearInterval(shortsKillerInterval);
        shortsKillerInterval = null;
      }
    }
  }

  // ─── Listen for background messages ──────────────────────────────────────
  chrome.runtime.onMessage.addListener((msg) => {
    if (msg.type === 'FOCUS_LOCK_STARTED') { appState.focusLock = true; appState.blocking = !!msg.blocking; appState.focusLockEnd = msg.end; render(); }
    if (msg.type === 'FOCUS_LOCK_ENDED')   { appState.focusLock = false; appState.blocking = false; appState.focusLockEnd = null; render(); }
    if (msg.type === 'YT_CLEAN_CHANGED')   { appState.ytClean = msg.value; applyYTClean(msg.value); render(); }
    if (msg.type === 'POMODORO_BREAK')     { appState.pomodoroPhase = 'break'; render(); }
    if (msg.type === 'POMODORO_WORK_START') { appState.pomodoroPhase = 'work'; render(); }
  });

  // ─── Shorts killer ────────────────────────────────────────────────────────
  function killShortsAudio() {
    if (!location.hostname.includes('youtube.com')) return;

    if (appState.ytClean && location.pathname.startsWith('/shorts')) {
      history.replaceState(null, '', '/');
      return;
    }

    const shortsContainers = document.querySelectorAll(
      'ytd-reel-shelf-renderer, ytd-reel-item-renderer, ytd-shorts, [page-subtype="shorts"], ytd-rich-shelf-renderer[is-shorts]'
    );
    shortsContainers.forEach(container => {
      container.querySelectorAll('video').forEach(video => {
        video.pause();
        video.src = '';
        video.load();
      });
    });

    if (location.pathname.startsWith('/shorts')) {
      document.querySelectorAll('video').forEach(video => {
        video.pause();
        video.src = '';
        video.load();
      });
    }
  }

  // ─── SPA navigation re-apply ──────────────────────────────────────────────
  let lastUrl = location.href;
  new MutationObserver(() => {
    if (location.href !== lastUrl) {
      lastUrl = location.href;
      setTimeout(() => {
        applyYTClean(appState.ytClean);
        if (appState.ytClean) killShortsAudio();
      }, 400);
    }
  }).observe(document.documentElement, { subtree: true, childList: true });

  // ─── Shadow DOM host ──────────────────────────────────────────────────────
  const host = document.createElement('div');
  host.id = 'ft-host';
  host.style.cssText = 'position:fixed;z-index:2147483647;pointer-events:none;inset:0;';
  document.documentElement.appendChild(host);
  const shadow = host.attachShadow({ mode: 'closed' });

  // ─── Styles ───────────────────────────────────────────────────────────────
  const style = document.createElement('style');
  style.textContent = `
    *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }

    :host { font-family: -apple-system, 'SF Pro Display', 'Inter', system-ui, sans-serif; }

    .bubble {
      position: fixed;
      z-index: 1;
      width: 56px; height: 56px;
      border-radius: 50%;
      background: rgba(18, 18, 20, 0.85);
      backdrop-filter: blur(20px) saturate(180%);
      -webkit-backdrop-filter: blur(20px) saturate(180%);
      border: 1.5px solid rgba(255,255,255,0.12);
      box-shadow: 0 8px 32px rgba(0,0,0,0.5), inset 0 1px 0 rgba(255,255,255,0.08);
      cursor: pointer;
      pointer-events: all;
      display: flex; align-items: center; justify-content: center;
      transition: transform 0.2s cubic-bezier(0.34,1.56,0.64,1),
                  box-shadow 0.2s ease,
                  border-color 0.3s ease;
      user-select: none;
      touch-action: none;
    }
    .bubble:hover {
      transform: scale(1.08);
      box-shadow: 0 12px 40px rgba(0,0,0,0.6), inset 0 1px 0 rgba(255,255,255,0.12);
      border-color: rgba(255,255,255,0.2);
    }
    .bubble.open {
      background: rgba(30, 30, 35, 0.95);
      border-color: rgba(255,255,255,0.15);
    }
    .bubble.focus-active {
      border-color: rgba(255,59,48,0.6);
      box-shadow: 0 8px 32px rgba(255,59,48,0.2), 0 0 0 2px rgba(255,59,48,0.1);
    }
    .bubble.timer-active {
      border-color: rgba(10,132,255,0.6);
      box-shadow: 0 8px 32px rgba(10,132,255,0.2), 0 0 0 2px rgba(10,132,255,0.1);
    }
    .bubble-icon { transition: transform 0.3s cubic-bezier(0.34,1.56,0.64,1), opacity 0.2s; }
    .bubble.open .bubble-icon { transform: rotate(45deg); }

    .radial-item {
      position: fixed;
      z-index: 2;
      width: 48px; height: 48px;
      border-radius: 50%;
      background: rgba(22, 22, 26, 0.92);
      backdrop-filter: blur(16px) saturate(150%);
      -webkit-backdrop-filter: blur(16px) saturate(150%);
      border: 1.5px solid rgba(255,255,255,0.1);
      box-shadow: 0 4px 20px rgba(0,0,0,0.4);
      cursor: pointer;
      pointer-events: none;
      display: flex; align-items: center; justify-content: center;
      transition: transform 0.25s cubic-bezier(0.34,1.56,0.64,1),
                  opacity 0.2s ease,
                  box-shadow 0.2s ease,
                  border-color 0.2s ease;
      opacity: 0;
      transform: scale(0.3);
    }
    .radial-item.visible {
      opacity: 1;
      pointer-events: all;
      transform: scale(1) translate(var(--tx), var(--ty));
    }
    .radial-item:hover {
      border-color: rgba(255,255,255,0.22);
      box-shadow: 0 8px 28px rgba(0,0,0,0.5);
      transform: scale(1.12) translate(var(--tx), var(--ty));
    }
    .radial-item.active-state {
      border-color: rgba(52, 199, 89, 0.5);
      background: rgba(52,199,89,0.08);
    }
    .radial-item.danger-state {
      border-color: rgba(255,59,48,0.5);
      background: rgba(255,59,48,0.08);
    }

    .tooltip {
      position: fixed;
      z-index: 10;
      background: rgba(10,10,12,0.95);
      border: 1px solid rgba(255,255,255,0.1);
      border-radius: 8px;
      padding: 5px 10px;
      font-size: 11px;
      color: rgba(255,255,255,0.8);
      white-space: nowrap;
      pointer-events: none;
      opacity: 0;
      transition: opacity 0.15s;
      font-weight: 500;
      letter-spacing: 0.2px;
      box-shadow: 0 4px 16px rgba(0,0,0,0.4);
    }
    .tooltip.show { opacity: 1; }

    .timer-ring-wrap {
      position: fixed;
      pointer-events: none;
    }
    .timer-ring-wrap svg { transform: rotate(-90deg); display: block; }
    .ring-bg { fill: none; stroke: rgba(255,255,255,0.06); }
    .ring-progress {
      fill: none;
      stroke: #ff3b30;
      stroke-linecap: round;
      transition: stroke-dashoffset 1s linear;
    }
    .ring-progress.break { stroke: #34c759; }
    .ring-progress.timer { stroke: #0a84ff; }

    .panel {
      position: fixed;
      z-index: 3;
      background: rgba(14,14,18,0.96);
      backdrop-filter: blur(24px) saturate(180%);
      -webkit-backdrop-filter: blur(24px) saturate(180%);
      border: 1px solid rgba(255,255,255,0.08);
      border-radius: 20px;
      box-shadow: 0 24px 64px rgba(0,0,0,0.7);
      pointer-events: all;
      width: 300px;
      max-height: 80vh;
      overflow-y: auto;
      transition: opacity 0.2s, transform 0.2s cubic-bezier(0.34,1.56,0.64,1);
    }
    .panel.hidden { opacity: 0; transform: scale(0.92); pointer-events: none; }

    .panel-header {
      padding: 16px 18px 14px;
      border-bottom: 1px solid rgba(255,255,255,0.06);
      display: flex; align-items: center; justify-content: space-between;
      position: sticky; top: 0;
      background: rgba(14,14,18,0.96);
    }
    .panel-title {
      font-size: 13px; font-weight: 600;
      color: rgba(255,255,255,0.9);
      letter-spacing: 0.2px;
    }
    .panel-close {
      width: 24px; height: 24px; border-radius: 50%;
      background: rgba(255,255,255,0.06);
      border: none; cursor: pointer;
      display: flex; align-items: center; justify-content: center;
      color: rgba(255,255,255,0.5);
      font-size: 14px; line-height: 1;
      transition: background 0.15s;
    }
    .panel-close:hover { background: rgba(255,255,255,0.1); color: #fff; }

    .panel-body { padding: 16px 18px; }

    .seg { display: flex; background: rgba(255,255,255,0.04); border-radius: 10px; padding: 3px; margin-bottom: 18px; }
    .seg-btn {
      flex: 1; padding: 6px; border: none; background: transparent;
      border-radius: 8px; color: rgba(255,255,255,0.45);
      font-size: 12px; font-weight: 500; cursor: pointer;
      transition: background 0.15s, color 0.15s;
      font-family: inherit;
    }
    .seg-btn.active { background: rgba(255,255,255,0.1); color: #fff; }

    .timer-big {
      text-align: center; font-size: 48px; font-weight: 300;
      letter-spacing: -2px; color: #fff;
      font-variant-numeric: tabular-nums;
      margin: 8px 0 4px;
    }
    .timer-phase {
      text-align: center; font-size: 11px; color: rgba(255,255,255,0.35);
      text-transform: uppercase; letter-spacing: 1.5px; margin-bottom: 18px;
    }
    .timer-phase .dot {
      display: inline-block; width: 5px; height: 5px; border-radius: 50%;
      background: #ff3b30; margin-right: 5px; vertical-align: middle;
      animation: blink 1.5s ease-in-out infinite;
    }
    .timer-phase .dot.break { background: #34c759; }
    @keyframes blink { 0%,100%{opacity:1} 50%{opacity:0.2} }

    .input-row { display: flex; gap: 8px; margin-bottom: 12px; }
    .input-group { flex: 1; }
    .input-label { font-size: 10px; color: rgba(255,255,255,0.35); margin-bottom: 5px; letter-spacing: 0.5px; text-transform: uppercase; }
    .input-field {
      width: 100%; background: rgba(255,255,255,0.05);
      border: 1px solid rgba(255,255,255,0.08);
      border-radius: 8px; padding: 8px 10px;
      color: #fff; font-size: 14px; font-family: inherit;
      outline: none; transition: border-color 0.15s;
    }
    .input-field:focus { border-color: rgba(255,59,48,0.5); }
    textarea.input-field { resize: none; min-height: 56px; font-family: inherit; }

    .btn {
      width: 100%; padding: 11px;
      border-radius: 10px; border: none;
      font-size: 13px; font-weight: 600;
      cursor: pointer; font-family: inherit;
      transition: opacity 0.15s, transform 0.1s;
      letter-spacing: 0.2px;
    }
    .btn:active { transform: scale(0.97); }
    .btn-primary { background: #ff3b30; color: #fff; margin-bottom: 8px; }
    .btn-primary:hover { opacity: 0.88; }
    .btn-secondary {
      background: rgba(255,255,255,0.06);
      color: rgba(255,255,255,0.7);
      border: 1px solid rgba(255,255,255,0.08);
    }
    .btn-secondary:hover { background: rgba(255,255,255,0.09); }
    .btn-danger { background: rgba(255,59,48,0.15); color: #ff3b30; border: 1px solid rgba(255,59,48,0.2); }
    .btn-success { background: rgba(52,199,89,0.15); color: #34c759; border: 1px solid rgba(52,199,89,0.2); }

    .divider { height: 1px; background: rgba(255,255,255,0.05); margin: 14px 0; }

    .site-list { display: flex; flex-direction: column; gap: 6px; margin-bottom: 12px; max-height: 180px; overflow-y: auto; }
    .site-list::-webkit-scrollbar { width: 4px; }
    .site-list::-webkit-scrollbar-track { background: transparent; }
    .site-list::-webkit-scrollbar-thumb { background: rgba(255,255,255,0.1); border-radius: 2px; }
    .site-tag {
      display: flex; align-items: center; justify-content: space-between;
      background: rgba(255,255,255,0.04); border: 1px solid rgba(255,255,255,0.07);
      border-radius: 8px; padding: 7px 10px;
    }
    .site-tag-name { font-size: 12px; color: rgba(255,255,255,0.7); }
    .site-tag-remove {
      background: none; border: none; color: rgba(255,255,255,0.25);
      cursor: pointer; font-size: 14px; padding: 0 2px; line-height: 1;
      transition: color 0.15s;
    }
    .site-tag-remove:hover { color: #ff3b30; }
    .site-default { color: rgba(255,59,48,0.6); font-size: 10px; }

    .lock-info {
      background: rgba(255,59,48,0.06);
      border: 1px solid rgba(255,59,48,0.15);
      border-radius: 10px;
      padding: 12px 14px;
      font-size: 12px;
      color: rgba(255,255,255,0.5);
      line-height: 1.5;
      text-align: center;
      margin-bottom: 14px;
    }
    .lock-info strong { color: #ff3b30; display: block; margin-bottom: 4px; font-size: 13px; }

    .pomo-dots { display: flex; gap: 5px; justify-content: center; margin-bottom: 14px; }
    .pomo-dot { width: 7px; height: 7px; border-radius: 50%; background: rgba(255,255,255,0.08); transition: background 0.3s; }
    .pomo-dot.done { background: #ff3b30; }

    .toggle-row {
      display: flex; align-items: center; justify-content: space-between;
      padding: 10px 0;
    }
    .toggle-label { font-size: 12px; color: rgba(255,255,255,0.6); }
    .toggle-sub { font-size: 10px; color: rgba(255,255,255,0.25); margin-top: 2px; }
    .toggle {
      width: 36px; height: 20px; border-radius: 100px;
      background: rgba(255,255,255,0.08); border: 1.5px solid rgba(255,255,255,0.1);
      cursor: pointer; position: relative; transition: background 0.2s, border-color 0.2s;
      flex-shrink: 0;
    }
    .toggle.on { background: #34c759; border-color: #34c759; }
    .toggle::after {
      content: ''; position: absolute; width: 14px; height: 14px;
      border-radius: 50%; background: #fff;
      top: 1px; left: 1px;
      transition: transform 0.2s cubic-bezier(0.34,1.56,0.64,1);
      box-shadow: 0 1px 4px rgba(0,0,0,0.3);
    }
    .toggle.on::after { transform: translateX(16px); }

    .stats-grid { display: flex; gap: 8px; margin-bottom: 14px; }
    .stat-box {
      flex: 1; background: rgba(255,255,255,0.04); border: 1px solid rgba(255,255,255,0.07);
      border-radius: 10px; padding: 10px 8px; text-align: center;
    }
    .stat-num { font-size: 18px; font-weight: 700; color: #fff; }
    .stat-label { font-size: 9px; color: rgba(255,255,255,0.35); text-transform: uppercase; letter-spacing: 0.5px; margin-top: 2px; }

    .emergency-toggle {
      font-size: 11px; color: rgba(255,255,255,0.3); text-align: center;
      cursor: pointer; margin-top: 4px; text-decoration: underline; text-decoration-style: dotted;
    }
    .emergency-toggle:hover { color: rgba(255,255,255,0.5); }
    .emergency-box { margin-top: 12px; padding-top: 12px; border-top: 1px dashed rgba(255,255,255,0.08); }
    .hold-btn {
      width: 100%; padding: 11px; border-radius: 10px; border: 1px solid rgba(255,59,48,0.3);
      background: rgba(255,59,48,0.08); color: #ff3b30; font-size: 12px; font-weight: 600;
      font-family: inherit; cursor: pointer; position: relative; overflow: hidden; user-select: none;
    }
    .hold-btn-fill {
      position: absolute; left: 0; top: 0; bottom: 0; width: 0%;
      background: rgba(255,59,48,0.35); transition: width linear;
    }
    .hold-btn-label { position: relative; z-index: 1; }

    .options-link {
      font-size: 11px; color: rgba(255,255,255,0.35); cursor: pointer;
      text-decoration: underline; text-decoration-style: dotted;
    }
    .options-link:hover { color: rgba(255,255,255,0.6); }
  `;
  shadow.appendChild(style);

  // ─── DOM refs ─────────────────────────────────────────────────────────────
  let bubbleEl, timerRingWrap, tooltipEl;
  let radialItems = [];
  let panelTimerEl, panelSitesEl;
  let posX, posY;

  // ─── Drag state ──────────────────────────────────────────────────────────
  let dragging = false, wasDragging = false;
  let dragStartX, dragStartY, dragBubbleX, dragBubbleY;

  // ─── Build DOM ────────────────────────────────────────────────────────────
  function build() {
    bubbleEl = document.createElement('div');
    bubbleEl.className = 'bubble';
    bubbleEl.innerHTML = bubbleIconSVG();
    shadow.appendChild(bubbleEl);

    timerRingWrap = document.createElement('div');
    timerRingWrap.className = 'timer-ring-wrap';
    timerRingWrap.innerHTML = `
      <svg width="64" height="64" viewBox="0 0 64 64">
        <circle class="ring-bg" cx="32" cy="32" r="29" stroke-width="2.5"/>
        <circle class="ring-progress" id="ft-ring" cx="32" cy="32" r="29" stroke-width="2.5"
          stroke-dasharray="182" stroke-dashoffset="182"/>
      </svg>`;
    timerRingWrap.style.display = 'none';
    shadow.appendChild(timerRingWrap);

    tooltipEl = document.createElement('div');
    tooltipEl.className = 'tooltip';
    shadow.appendChild(tooltipEl);

    const items = [
      { id: 'timer',  icon: timerSVG(),   label: 'Focus Timer'     },
      { id: 'ytclean',icon: ytSVG(),      label: 'YouTube Clean'   },
      { id: 'lock',   icon: lockSVG(),    label: 'Focus Lock'      },
      { id: 'sites',  icon: sitesSVG(),   label: 'Blocked Sites'   },
      { id: 'pomo',   icon: pomoSVG(),    label: 'Pomodoro'        },
    ];

    items.forEach((item) => {
      const el = document.createElement('div');
      el.className = 'radial-item';
      el.dataset.id = item.id;
      el.innerHTML = item.icon;
      el.setAttribute('aria-label', item.label);
      shadow.appendChild(el);
      radialItems.push(el);

      el.addEventListener('mouseenter', () => showTooltip(item.label, el));
      el.addEventListener('mouseleave', () => hideTooltip());
      el.addEventListener('click', (e) => { e.stopPropagation(); handleAction(item.id); });
    });

    panelTimerEl = buildPanel();
    panelTimerEl.classList.add('hidden');
    shadow.appendChild(panelTimerEl);

    panelSitesEl = buildPanel();
    panelSitesEl.classList.add('hidden');
    shadow.appendChild(panelSitesEl);

    chrome.storage.local.get(['ft_pos'], res => {
      const p = res.ft_pos || null;
      if (p) { posX = p.x; posY = p.y; }
      else { posX = window.innerWidth - 72; posY = window.innerHeight - 120; }
      placeBubble();
    });

    bubbleEl.addEventListener('pointerdown', onPointerDown);
    bubbleEl.addEventListener('click', onBubbleClick);

    document.addEventListener('click', () => { if (menuOpen) closeMenu(); }, true);
    shadow.addEventListener('click', e => e.stopPropagation());
  }

  // ─── Position helpers ─────────────────────────────────────────────────────
  const BUBBLE_R = 28;
  const SAFE_PAD = 8;

  function placeBubble() {
    posX = Math.min(Math.max(posX, BUBBLE_R + SAFE_PAD), window.innerWidth  - BUBBLE_R - SAFE_PAD);
    posY = Math.min(Math.max(posY, BUBBLE_R + SAFE_PAD), window.innerHeight - BUBBLE_R - SAFE_PAD);

    bubbleEl.style.left = (posX - BUBBLE_R) + 'px';
    bubbleEl.style.top  = (posY - BUBBLE_R) + 'px';

    timerRingWrap.style.left = (posX - 32) + 'px';
    timerRingWrap.style.top  = (posY - 32) + 'px';

    placeRadial();
    placePanels();
  }

  function placeRadial() {
    const count  = radialItems.length;
    const radius = 82;
    const itemR  = 24;

    const nearRight  = posX > window.innerWidth  / 2;
    const nearBottom = posY > window.innerHeight / 2;

    let baseAngle;
    if  (nearBottom && nearRight)  baseAngle = 225;
    else if (nearBottom)           baseAngle = 315;
    else if (nearRight)            baseAngle = 135;
    else                           baseAngle = 45;

    const spread = 140;

    radialItems.forEach((el, i) => {
      const angleDeg = (baseAngle - spread / 2) + (spread / (count - 1)) * i;
      const rad = angleDeg * Math.PI / 180;
      let tx = Math.cos(rad) * radius;
      let ty = Math.sin(rad) * radius;

      const finalX = posX + tx;
      const finalY = posY + ty;
      if (finalX - itemR < SAFE_PAD)                    tx += (SAFE_PAD - (finalX - itemR));
      if (finalX + itemR > window.innerWidth - SAFE_PAD) tx -= ((finalX + itemR) - (window.innerWidth - SAFE_PAD));
      if (finalY - itemR < SAFE_PAD)                    ty += (SAFE_PAD - (finalY - itemR));
      if (finalY + itemR > window.innerHeight - SAFE_PAD) ty -= ((finalY + itemR) - (window.innerHeight - SAFE_PAD));

      el.style.left = (posX - itemR) + 'px';
      el.style.top  = (posY - itemR) + 'px';
      el.style.setProperty('--tx', tx + 'px');
      el.style.setProperty('--ty', ty + 'px');
      el.style.transitionDelay = menuOpen ? (i * 35) + 'ms' : ((count - i) * 20) + 'ms';
    });
  }

  function placePanels() {
    const panelW = 300;
    const panelH = 420;
    let left = posX + 36;
    let top  = posY - panelH / 2;
    if (left + panelW > window.innerWidth - 12) left = posX - panelW - 36;
    if (top < 8) top = 8;
    if (top + panelH > window.innerHeight - 8) top = window.innerHeight - panelH - 8;
    [panelTimerEl, panelSitesEl].forEach(p => {
      p.style.left = left + 'px';
      p.style.top  = top  + 'px';
    });
  }

  // ─── Drag ─────────────────────────────────────────────────────────────────
  let dragMoved = false;
  let suppressNextClick = false;

  function onPointerDown(e) {
    if (e.button !== 0) return;
    dragging = true;
    dragMoved = false;
    suppressNextClick = false;
    bubbleEl.setPointerCapture(e.pointerId);
    dragStartX = e.clientX; dragStartY = e.clientY;
    dragBubbleX = posX; dragBubbleY = posY;
    bubbleEl.addEventListener('pointermove', onPointerMove);
    bubbleEl.addEventListener('pointerup',   onPointerUp);
    e.preventDefault();
  }

  function onPointerMove(e) {
    if (!dragging) return;
    const dx = e.clientX - dragStartX;
    const dy = e.clientY - dragStartY;
    if (Math.abs(dx) > 8 || Math.abs(dy) > 8) {
      dragMoved = true;
      wasDragging = true;
    }
    if (dragMoved) {
      posX = dragBubbleX + dx;
      posY = dragBubbleY + dy;
      placeBubble();
    }
  }

  function onPointerUp(e) {
    dragging = false;
    bubbleEl.removeEventListener('pointermove', onPointerMove);
    bubbleEl.removeEventListener('pointerup',   onPointerUp);
    if (dragMoved) {
      suppressNextClick = true;
      placeBubble();
      chrome.storage.local.set({ ft_pos: { x: posX, y: posY } });
    }
    dragMoved = false;
    wasDragging = false;
  }

  // ─── Menu open/close ──────────────────────────────────────────────────────
  function onBubbleClick(e) {
    if (suppressNextClick) {
      suppressNextClick = false;
      e.stopPropagation();
      return;
    }
    e.stopPropagation();
    menuOpen ? closeMenu() : openMenu();
  }

  function openMenu() {
    menuOpen = true;
    bubbleEl.classList.add('open');
    placeRadial();
    radialItems.forEach(el => el.classList.add('visible'));
    render();
  }

  function closeMenu() {
    menuOpen = false;
    bubbleEl.classList.remove('open');
    radialItems.forEach(el => el.classList.remove('visible'));
    hidePanels();
    hideTooltip();
  }

  // ─── Actions ─────────────────────────────────────────────────────────────
  async function handleAction(id) {
    hideTooltip();
    switch (id) {
      case 'timer':
        togglePanel('timer');
        break;

      case 'ytclean': {
        const val = !appState.ytClean;
        appState.ytClean = val;
        await bgSend({ type: 'SET_YT_CLEAN', value: val });
        applyYTClean(val);
        render();
        break;
      }

      case 'lock':
        togglePanel('timer');
        break;

      case 'pomo': {
        // Open the timer panel pre-set to Pomodoro mode and let the user
        // confirm/adjust work-break minutes before starting — same flow as
        // the Lock icon, instead of instant-starting with old settings.
        if (!appState.focusLock) appState.timerMode = 'pomodoro';
        togglePanel('timer');
        break;
      }

      case 'sites':
        togglePanel('sites');
        break;
    }
  }

  function togglePanel(name) {
    if (currentPanel === name) {
      hidePanels();
    } else {
      hidePanels();
      currentPanel = name;
      placePanels();
      if (name === 'timer') { renderTimerPanel(); panelTimerEl.classList.remove('hidden'); }
      if (name === 'sites') { renderSitesPanel(); panelSitesEl.classList.remove('hidden'); }
    }
  }

  function hidePanels() {
    currentPanel = null;
    panelTimerEl.classList.add('hidden');
    panelSitesEl.classList.add('hidden');
  }

  // ─── Tooltip ─────────────────────────────────────────────────────────────
  function showTooltip(text, anchor) {
    const rect = anchor.getBoundingClientRect();
    const GAP = 10;
    tooltipEl.textContent = text;
    tooltipEl.style.left = (rect.left + rect.width / 2) + 'px';

    // Render once (off-show) to measure height, then flip below the icon
    // if there isn't room above — keeps the label always fully visible.
    tooltipEl.style.transform = 'translateX(-50%)';
    tooltipEl.style.top = '0px';
    const tooltipH = tooltipEl.getBoundingClientRect().height || 24;

    const fitsAbove = rect.top - tooltipH - GAP >= 0;
    if (fitsAbove) {
      tooltipEl.style.top = (rect.top - tooltipH - GAP) + 'px';
    } else {
      tooltipEl.style.top = (rect.bottom + GAP) + 'px';
    }
    tooltipEl.classList.add('show');
  }
  function hideTooltip() { tooltipEl.classList.remove('show'); }

  // ─── Render (update visual state) ────────────────────────────────────────
  function render() {
    applyYTClean(appState.ytClean);

    bubbleEl.innerHTML = bubbleIconSVG();
    bubbleEl.classList.toggle('focus-active', !!(appState.focusLock && appState.blocking));
    bubbleEl.classList.toggle('timer-active', !!(appState.focusLock && !appState.blocking));

    radialItems.forEach(el => {
      const id = el.dataset.id;
      el.classList.remove('active-state', 'danger-state');
      if (id === 'ytclean' && appState.ytClean) el.classList.add('active-state');
      if (id === 'lock' && appState.focusLock && appState.blocking) el.classList.add('danger-state');
      if (id === 'pomo' && appState.focusLock && !appState.blocking) el.classList.add('active-state');
    });

    updateTimerRing();

    if (currentPanel === 'timer') renderTimerPanel();
    if (currentPanel === 'sites') renderSitesPanel();
  }

  // ─── Timer ring ───────────────────────────────────────────────────────────
  function updateTimerRing() {
    clearInterval(timerInterval);
    if (!appState.focusLock || !appState.focusLockEnd) {
      timerRingWrap.style.display = 'none';
      return;
    }
    timerRingWrap.style.display = 'block';

    const ring = shadow.getElementById('ft-ring') || timerRingWrap.querySelector('.ring-progress');
    const totalMins = appState.pomodoroPhase === 'break'
      ? (appState.pomodoroBreak || 5)
      : (appState.timerMode === 'pomodoro' ? appState.pomodoroWork : appState.customMinutes) || 25;
    const totalMs = totalMins * 60 * 1000;
    const circumference = 2 * Math.PI * 29;

    timerInterval = setInterval(() => {
      if (!appState.focusLockEnd) return;
      const remaining = Math.max(0, appState.focusLockEnd - Date.now());
      const progress = 1 - remaining / totalMs;
      ring.style.strokeDashoffset = circumference * (1 - progress);
      const ringClass = appState.pomodoroPhase === 'break' ? ' break' : (appState.blocking ? '' : ' timer');
      ring.setAttribute('class', 'ring-progress' + ringClass);
      if (currentPanel === 'timer') updateTimerBig();
    }, 1000);
  }

  function updateTimerBig() {
    const el = shadow.querySelector('.timer-big');
    if (!el || !appState.focusLockEnd) return;
    const remaining = Math.max(0, appState.focusLockEnd - Date.now());
    const m = Math.floor(remaining / 60000);
    const s = Math.floor((remaining % 60000) / 1000);
    el.textContent = String(m).padStart(2,'0') + ':' + String(s).padStart(2,'0');
  }

  // ─── Panel shell ─────────────────────────────────────────────────────────
  function buildPanel() {
    const p = document.createElement('div');
    p.className = 'panel';
    p.addEventListener('click', e => e.stopPropagation());
    return p;
  }

  // ─── Timer panel ─────────────────────────────────────────────────────────
  function renderTimerPanel() {
    const locked = appState.focusLock;
    const isPomodoro = appState.timerMode === 'pomodoro';
    const phase = appState.pomodoroPhase || 'work';
    const count = appState.pomodoroCount || 0;
    const stats = appState.stats || {};

    let timerStr = '--:--';
    if (locked && appState.focusLockEnd) {
      const r = Math.max(0, appState.focusLockEnd - Date.now());
      timerStr = String(Math.floor(r/60000)).padStart(2,'0') + ':' + String(Math.floor((r%60000)/1000)).padStart(2,'0');
    }

    const pomoDotsHTML = Array.from({length: 4}, (_,i) =>
      `<div class="pomo-dot ${i < count % 4 ? 'done' : ''}"></div>`
    ).join('');

    panelTimerEl.innerHTML = `
      <div class="panel-header">
        <div class="panel-title">Focus Timer</div>
        <button class="panel-close">✕</button>
      </div>
      <div class="panel-body">
        ${locked ? `
          <div class="timer-big">${timerStr}</div>
          <div class="timer-phase">
            <span class="dot ${phase === 'break' ? 'break' : ''}"></span>
            ${phase === 'break' ? 'Break time' : 'Deep work'}
          </div>
          ${isPomodoro ? `<div class="pomo-dots">${pomoDotsHTML}</div>` : ''}
          ${appState.blocking ? `
            <div class="lock-info">
              <strong>🔒 Focus Lock Active</strong>
              This session can't be cancelled casually. Stay focused — you've got this.
            </div>
            <div class="emergency-toggle" id="ft-emergency-toggle">Genuine emergency? Tap here</div>
            <div class="emergency-box" id="ft-emergency-box" style="display:none">
              <div class="input-group" style="margin-bottom:10px">
                <div class="input-label">Why are you stopping?</div>
                <textarea class="input-field" id="ft-emergency-reason" placeholder="This is just for you — kept locally, never sent anywhere."></textarea>
              </div>
              <button class="hold-btn" id="ft-hold-btn">
                <div class="hold-btn-fill" id="ft-hold-fill"></div>
                <span class="hold-btn-label">Hold 3s to end session</span>
              </button>
            </div>
          ` : `
            <div class="lock-info" style="border-color:rgba(10,132,255,0.15);background:rgba(10,132,255,0.06);">
              <strong style="color:#0a84ff">⏱ Pomodoro running</strong>
              Just a timer — sites aren't blocked. Stop anytime.
            </div>
            <button class="btn btn-secondary" id="ft-stop-pomo">End session early</button>
          `}
        ` : `
          <div class="stats-grid">
            <div class="stat-box"><div class="stat-num">${stats.currentStreak || 0}</div><div class="stat-label">Streak</div></div>
            <div class="stat-box"><div class="stat-num">${stats.sessionsCompleted || 0}</div><div class="stat-label">Sessions</div></div>
            <div class="stat-box"><div class="stat-num">${Math.round((stats.totalFocusMinutes || 0) / 60)}h</div><div class="stat-label">Focused</div></div>
          </div>
          <div class="seg" id="ft-seg">
            <button class="seg-btn ${!isPomodoro ? 'active' : ''}" data-mode="custom">Custom</button>
            <button class="seg-btn ${isPomodoro  ? 'active' : ''}" data-mode="pomodoro">Pomodoro</button>
          </div>

          ${isPomodoro ? `
            <div class="input-row">
              <div class="input-group">
                <div class="input-label">Work (min)</div>
                <input class="input-field" id="ft-pwork" type="number" min="1" max="120" value="${appState.pomodoroWork || 25}">
              </div>
              <div class="input-group">
                <div class="input-label">Break (min)</div>
                <input class="input-field" id="ft-pbreak" type="number" min="1" max="60" value="${appState.pomodoroBreak || 5}">
              </div>
            </div>
            <button class="btn btn-primary" id="ft-start-pomo">Start Pomodoro</button>
          ` : `
            <div class="input-group" style="margin-bottom:14px">
              <div class="input-label">Duration (minutes)</div>
              <input class="input-field" id="ft-custom-mins" type="number" min="1" max="480" value="${appState.customMinutes || 30}">
            </div>
            <button class="btn btn-primary" id="ft-start-custom">Start Focus</button>
          `}
        `}
      </div>
    `;

    const closeBtn = panelTimerEl.querySelector('.panel-close');
    closeBtn.addEventListener('click', () => hidePanels());

    if (locked && appState.focusLockEnd) {
      const tickPanel = setInterval(() => {
        if (currentPanel !== 'timer') { clearInterval(tickPanel); return; }
        const el = panelTimerEl.querySelector('.timer-big');
        if (!el) { clearInterval(tickPanel); return; }
        const remaining = Math.max(0, appState.focusLockEnd - Date.now());
        const m = Math.floor(remaining / 60000);
        const s = Math.floor((remaining % 60000) / 1000);
        el.textContent = String(m).padStart(2,'0') + ':' + String(s).padStart(2,'0');
        if (remaining <= 0) clearInterval(tickPanel);
      }, 1000);

      if (appState.blocking) {
        setupEmergencyControls();
      } else {
        const stopBtn = panelTimerEl.querySelector('#ft-stop-pomo');
        if (stopBtn) stopBtn.addEventListener('click', async () => {
          appState = await bgSend({ type: 'END_FOCUS', force: true });
          render(); hidePanels(); closeMenu();
        });
      }
    }

    if (!locked) {
      panelTimerEl.querySelectorAll('.seg-btn').forEach(btn => {
        btn.addEventListener('click', async () => {
          const mode = btn.dataset.mode;
          await bgSend({ type: 'SET_TIMER_SETTINGS',
            pomodoroWork: appState.pomodoroWork,
            pomodoroBreak: appState.pomodoroBreak,
            customMinutes: appState.customMinutes });
          appState.timerMode = mode;
          renderTimerPanel();
        });
      });

      if (isPomodoro) {
        panelTimerEl.querySelector('#ft-start-pomo').addEventListener('click', async () => {
          const pw = parseInt(panelTimerEl.querySelector('#ft-pwork').value) || 25;
          const pb = parseInt(panelTimerEl.querySelector('#ft-pbreak').value) || 5;
          await bgSend({ type: 'SET_TIMER_SETTINGS', pomodoroWork: pw, pomodoroBreak: pb });
          appState = await bgSend({ type: 'START_POMODORO' });
          render(); hidePanels(); closeMenu();
        });
      } else {
        panelTimerEl.querySelector('#ft-start-custom').addEventListener('click', async () => {
          const mins = parseInt(panelTimerEl.querySelector('#ft-custom-mins').value) || 30;
          await bgSend({ type: 'SET_TIMER_SETTINGS', customMinutes: mins });
          appState = await bgSend({ type: 'START_FOCUS', minutes: mins, mode: 'custom' });
          render(); hidePanels(); closeMenu();
        });
      }
    }
  }

  function setupEmergencyControls() {
    const toggle = panelTimerEl.querySelector('#ft-emergency-toggle');
    const box = panelTimerEl.querySelector('#ft-emergency-box');
    if (!toggle || !box) return;

    toggle.addEventListener('click', () => {
      box.style.display = box.style.display === 'none' ? 'block' : 'none';
    });

    const holdBtn = panelTimerEl.querySelector('#ft-hold-btn');
    const holdFill = panelTimerEl.querySelector('#ft-hold-fill');
    let holdTimer = null;
    const HOLD_MS = 3000;

    function startHold() {
      let elapsed = 0;
      holdFill.style.transition = `width ${HOLD_MS}ms linear`;
      holdFill.style.width = '100%';
      holdTimer = setTimeout(async () => {
        const reason = panelTimerEl.querySelector('#ft-emergency-reason').value;
        appState = await bgSend({ type: 'EMERGENCY_END_FOCUS', reason });
        render(); hidePanels(); closeMenu();
      }, HOLD_MS);
    }
    function cancelHold() {
      clearTimeout(holdTimer);
      holdFill.style.transition = 'width 0.15s ease';
      holdFill.style.width = '0%';
    }

    holdBtn.addEventListener('pointerdown', startHold);
    holdBtn.addEventListener('pointerup', cancelHold);
    holdBtn.addEventListener('pointerleave', cancelHold);
  }

  // ─── Sites panel ─────────────────────────────────────────────────────────
  function renderSitesPanel() {
    const defaults = ['youtube.com', 'instagram.com', 'twitter.com / x.com', 'reddit.com'];
    const custom = appState.customBlockedSites || [];
    const isYT = location.hostname.includes('youtube.com');

    panelSitesEl.innerHTML = `
      <div class="panel-header">
        <div class="panel-title">Blocked Sites</div>
        <button class="panel-close">✕</button>
      </div>
      <div class="panel-body">
        <div class="input-label" style="margin-bottom:8px">Blocked during Focus Lock</div>
        <div class="site-list">
          ${defaults.map(s => `
            <div class="site-tag">
              <span class="site-tag-name">${escapeHtml(s)}</span>
              <span class="site-default">default</span>
            </div>`).join('')}
          ${custom.map((s, i) => `
            <div class="site-tag">
              <span class="site-tag-name">${escapeHtml(s)}</span>
              <button class="site-tag-remove" data-i="${i}">✕</button>
            </div>`).join('')}
        </div>
        <div class="input-row">
          <input class="input-field" id="ft-site-input" placeholder="e.g. tiktok.com" style="flex:1">
          <button class="btn btn-secondary" id="ft-site-add" style="width:auto;padding:8px 14px;">Add</button>
        </div>
        <div class="divider"></div>
        ${isYT ? `
          <div class="toggle-row">
            <div>
              <div class="toggle-label">YouTube Clean Mode</div>
              <div class="toggle-sub">Hide feed, Shorts, sidebar, comments</div>
            </div>
            <div class="toggle ${appState.ytClean ? 'on' : ''}" id="ft-yt-toggle"></div>
          </div>
          <div class="divider"></div>` : ''}
        <div style="text-align:center">
          <span class="options-link" id="ft-open-options">Open full settings</span>
        </div>
      </div>
    `;

    panelSitesEl.querySelector('.panel-close').addEventListener('click', () => hidePanels());

    panelSitesEl.querySelectorAll('.site-tag-remove').forEach(btn => {
      btn.addEventListener('click', async () => {
        const i = parseInt(btn.dataset.i);
        const sites = [...(appState.customBlockedSites || [])];
        sites.splice(i, 1);
        appState = await bgSend({ type: 'SET_CUSTOM_SITES', sites });
        renderSitesPanel();
      });
    });

    panelSitesEl.querySelector('#ft-site-add').addEventListener('click', async () => {
      const input = panelSitesEl.querySelector('#ft-site-input');
      const val = input.value.trim().replace(/^https?:\/\//, '').replace(/\/$/, '');
      if (!val) return;
      const sites = [...(appState.customBlockedSites || []), val];
      appState = await bgSend({ type: 'SET_CUSTOM_SITES', sites });
      renderSitesPanel();
    });

    const ytToggle = panelSitesEl.querySelector('#ft-yt-toggle');
    if (ytToggle) {
      ytToggle.addEventListener('click', async () => {
        const val = !appState.ytClean;
        appState.ytClean = val;
        await bgSend({ type: 'SET_YT_CLEAN', value: val });
        applyYTClean(val);
        renderSitesPanel();
      });
    }

    panelSitesEl.querySelector('#ft-open-options').addEventListener('click', () => {
      bgSend({ type: 'OPEN_OPTIONS' });
    });
  }

  // ─── SVG icons ────────────────────────────────────────────────────────────
  function bubbleIconSVG() {
    const col = appState.focusLock
      ? (appState.blocking ? '#ff3b30' : '#0a84ff')
      : 'rgba(255,255,255,0.8)';
    return `<svg class="bubble-icon" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="${col}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
      <circle cx="12" cy="12" r="2"/><circle cx="12" cy="5" r="1.5" fill="${col}" stroke="none"/><circle cx="12" cy="19" r="1.5" fill="${col}" stroke="none"/><circle cx="5" cy="12" r="1.5" fill="${col}" stroke="none"/><circle cx="19" cy="12" r="1.5" fill="${col}" stroke="none"/>
    </svg>`;
  }
  function timerSVG()  { return svg24(`<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>`); }
  function ytSVG()     { return svg24(`<path d="M22.54 6.42a2.78 2.78 0 0 0-1.95-1.96C18.88 4 12 4 12 4s-6.88 0-8.59.46A2.78 2.78 0 0 0 1.46 6.42 29 29 0 0 0 1 12a29 29 0 0 0 .46 5.58 2.78 2.78 0 0 0 1.95 1.95C5.12 20 12 20 12 20s6.88 0 8.59-.47a2.78 2.78 0 0 0 1.95-1.95A29 29 0 0 0 23 12a29 29 0 0 0-.46-5.58z"/><polygon points="9.75 15.02 15.5 12 9.75 8.98 9.75 15.02"/>`); }
  function lockSVG()   { return svg24(`<rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>`); }
  function sitesSVG()  { return svg24(`<circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/>`); }
  function pomoSVG()   { return svg24(`<path d="M18 8h1a4 4 0 0 1 0 8h-1"/><path d="M2 8h16v9a4 4 0 0 1-4 4H6a4 4 0 0 1-4-4V8z"/><line x1="6" y1="1" x2="6" y2="4"/><line x1="10" y1="1" x2="10" y2="4"/><line x1="14" y1="1" x2="14" y2="4"/>`); }
  function svg24(inner) {
    return `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="rgba(255,255,255,0.7)" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${inner}</svg>`;
  }

  // ─── Boot ─────────────────────────────────────────────────────────────────
  async function init() {
    build();
    await refreshState();
    applyYTClean(appState.ytClean);
    updateTimerRing();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

})();
