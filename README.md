# Focus Touch

> Assistive Touch for your browser. A floating bubble with a radial menu, a real Focus Lock that blocks distracting sites, a plain Pomodoro timer, and a YouTube Clean Mode that strips Shorts and suggestions — all running 100% locally, with zero network calls.

[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![Manifest V3](https://img.shields.io/badge/manifest-v3-success.svg)](manifest.json)

---

## What it does

- **🫧 The Bubble** — a small draggable circle that floats on every tab. Tap it to open a radial menu with five actions. Position is remembered per device.
- **🔒 Focus Lock** — a real hard lock. Once started it blocks YouTube, Instagram, Twitter/X, Reddit, and any sites you add, redirecting them to a countdown page. It can't be cancelled casually — only a deliberate 3-second hold-to-confirm "emergency override" (with a reason you write for yourself, never sent anywhere) can stop it early.
- **⏱ Pomodoro** — a separate, plain timer. Cycles work/break automatically and notifies you at each transition. **It never blocks any site** — stop it anytime.
- **📺 YouTube Clean Mode** — hides the homepage suggested feed, Shorts everywhere (including the sidebar and search results), related-video sidebar, comments, and end cards. Leaves search results untouched.
- **📊 Stats & streaks** — sessions completed, total focused hours, current/longest day streak — tracked locally, shown in the popup and settings page.
- **🔔 Notifications & badge** — a toolbar badge counts down remaining minutes; native notifications fire when a session or Pomodoro phase ends.
- **🌐 Custom blocklist** — add any domain to be blocked during Focus Lock, manage it from the bubble's Sites panel or the full Settings page.

## Privacy, by construction

- No network requests anywhere in this codebase — check for yourself, there isn't a single `fetch`/`XMLHttpRequest`.
- No analytics, telemetry, or third-party scripts.
- All settings, stats, and the emergency-override log live in `chrome.storage.local` on your device only.
- Site blocking runs entirely through the browser's native `declarativeNetRequest` API — the extension never reads or proxies your traffic.
- One-click "Clear all data" in Settings wipes everything.

---

## Install it

This extension isn't (yet) on the Chrome Web Store or Firefox Add-ons — install it directly from source. It takes under a minute.

### Chrome, Edge, Brave, Opera, Vivaldi (any Chromium browser)

1. Download or clone this repository.
2. Open `chrome://extensions` (or `edge://extensions`, `brave://extensions`, etc.).
3. Turn on **Developer mode** (toggle, usually top-right).
4. Click **Load unpacked**.
5. Select the folder you downloaded/cloned (the one containing `manifest.json`).
6. Done — the bubble appears on your next page load.

To update later: `git pull` (or re-download), then click the reload icon on the extension's card in `chrome://extensions`.

### Firefox (115+)

1. Download or clone this repository.
2. Go to `about:debugging#/runtime/this-firefox`.
3. Click **Load Temporary Add-on…**.
4. Select the `manifest.json` file inside the folder.
5. Done — note that Firefox removes temporary add-ons when the browser closes; reload it the same way next time, or package it with `web-ext` for a persistent install.

### Packaging it yourself (optional)

```bash
git clone https://github.com/manojkumarsanam/Focus-Touch.git
cd Focus-Touch
zip -r focus-touch.zip . -x ".git/*" "website/*" "*.md" "LICENSE"
```
Then load the unzipped folder the same way as above, or drag the `.zip` onto `chrome://extensions` after enabling Developer mode.

---

## How the hard lock works

When Focus Lock is active:
- `declarativeNetRequest` intercepts navigation at the network level — no page script can bypass it.
- Blocked sites redirect to the extension's own `blocked.html`, which shows a live countdown synced with the same state the bubble reads.
- There's no button anywhere in the normal UI that cancels it. The only way out before time is up is the bubble's emergency override: typing a reason and holding a button for 3 full seconds. That reason is logged locally (Settings → Emergency override log) purely for your own reflection.
- Even closing and reopening the tab won't help — the block is enforced at the network layer, not by the page.

Pomodoro sessions intentionally **do not** use any of this — they're just a timer with notifications, stoppable anytime.

## Project structure

```
Focus-Touch/
├── manifest.json     — extension config & permissions (Manifest V3)
├── background.js     — service worker: timers, blocking, badge, notifications, stats
├── content.js         — injected UI: bubble, radial menu, timer/sites panels
├── popup.html/js      — toolbar popup: quick-start, live stats
├── options.html/js    — full settings page: blocklist, defaults, privacy, data export
├── blocked.html/js    — page shown when a site is blocked, with live countdown
├── block_rules.json   — default declarativeNetRequest block rules
├── icons/             — extension icons (16/32/48/128px)
└── website/           — marketing/landing site (React)
```

## Contributing

Issues and PRs welcome. This is a small, dependency-free extension by design — please keep changes framework-free in the extension itself (the `website/` folder is the one place React lives).

## License

[MIT](LICENSE)
