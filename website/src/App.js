import React, { useState, useEffect } from 'react';
import './App.css';

const REPO_URL = 'https://github.com/manojkumarsanam/Focus-Touch';

function GitHubIcon(props) {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" {...props}>
      <path d="M12 .5C5.73.5.5 5.73.5 12c0 5.08 3.29 9.39 7.86 10.91.57.1.78-.25.78-.55v-2.17c-3.2.7-3.87-1.36-3.87-1.36-.53-1.33-1.29-1.69-1.29-1.69-1.05-.72.08-.7.08-.7 1.16.08 1.78 1.2 1.78 1.2 1.04 1.77 2.72 1.26 3.39.96.1-.75.4-1.26.73-1.55-2.56-.29-5.25-1.28-5.25-5.7 0-1.26.45-2.29 1.19-3.1-.12-.29-.52-1.46.11-3.05 0 0 .98-.31 3.2 1.18a11.1 11.1 0 0 1 5.83 0c2.22-1.49 3.2-1.18 3.2-1.18.63 1.59.23 2.76.11 3.05.74.81 1.19 1.84 1.19 3.1 0 4.43-2.7 5.41-5.27 5.69.42.36.78 1.08.78 2.17v3.22c0 .3.21.66.79.55A11.5 11.5 0 0 0 23.5 12c0-6.27-5.23-11.5-11.5-11.5z"/>
    </svg>
  );
}

function FeatureCard({ icon, title, accent, children }) {
  return (
    <div className="feature-card" style={{ '--accent': accent }}>
      <div className="feature-icon">{icon}</div>
      <h3>{title}</h3>
      <p>{children}</p>
    </div>
  );
}

function CodeBlock({ children }) {
  return <pre className="code-block"><code>{children}</code></pre>;
}

function ArrowUpIcon(props) {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" {...props}>
      <path d="M12 19V5M5 12l7-7 7 7" />
    </svg>
  );
}

function BackToTopButton() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const onScroll = () => setVisible(window.scrollY > 400);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  return (
    <button
      className={`back-to-top ${visible ? 'visible' : ''}`}
      onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
      aria-label="Back to top"
    >
      <ArrowUpIcon />
    </button>
  );
}

function InstallTabs() {
  const [tab, setTab] = useState('chromium');
  return (
    <div className="install-tabs">
      <div className="install-tab-bar">
        <button className={tab === 'chromium' ? 'active' : ''} onClick={() => setTab('chromium')}>Chrome / Edge / Brave</button>
        <button className={tab === 'firefox' ? 'active' : ''} onClick={() => setTab('firefox')}>Firefox</button>
      </div>
      {tab === 'chromium' ? (
        <ol className="install-steps">
          <li>Download or clone the repository.</li>
          <li>Open <code>chrome://extensions</code> (or your browser's equivalent).</li>
          <li>Turn on <strong>Developer mode</strong> (top right).</li>
          <li>Click <strong>Load unpacked</strong> and select the project folder.</li>
          <li>Done — the bubble appears on your next page load.</li>
        </ol>
      ) : (
        <ol className="install-steps">
          <li>Download or clone the repository.</li>
          <li>Go to <code>about:debugging#/runtime/this-firefox</code>.</li>
          <li>Click <strong>Load Temporary Add-on…</strong></li>
          <li>Select <code>manifest.json</code> inside the folder.</li>
          <li>Requires Firefox 115+. Temporary add-ons reload on browser restart.</li>
        </ol>
      )}
    </div>
  );
}

export default function App() {
  return (
    <div className="page">
      <div className="bg-glow glow-red" />
      <div className="bg-glow glow-blue" />

      <header className="nav">
        <button
          className="nav-brand"
          onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
          aria-label="Back to home"
        >
          <img src="/icon128.png" alt="" className="nav-logo" />
          <span>Focus Touch</span>
        </button>
        <a className="nav-github" href={REPO_URL} target="_blank" rel="noopener noreferrer">
          <GitHubIcon /> View on GitHub
        </a>
      </header>

      <main>
        <section className="hero">
          <div className="hero-badge">Open source · Manifest V3 · Zero network calls</div>
          <h1>Block distractions.<br /><span className="accent-red">Not</span> your <span className="accent-blue">privacy</span>.</h1>
          <p className="hero-sub">
            A floating bubble with a radial menu, a Focus Lock that actually blocks distracting sites,
            a plain Pomodoro timer that never does, and a YouTube Clean Mode that strips Shorts and suggestions —
            all running entirely on your device.
          </p>
          <div className="hero-ctas">
            <a className="btn btn-primary" href={REPO_URL} target="_blank" rel="noopener noreferrer">
              <GitHubIcon /> Get it on GitHub
            </a>
            <a className="btn btn-secondary" href="#install">See install steps</a>
          </div>
        </section>

        <section className="bubble-demo" aria-hidden="true">
          <div className="demo-bubble">
            <span className="demo-dot demo-dot-1" />
            <span className="demo-dot demo-dot-2" />
            <span className="demo-dot demo-dot-3" />
            <span className="demo-dot demo-dot-4" />
            <span className="demo-dot demo-dot-5" />
            <div className="demo-core" />
          </div>
        </section>

        <section className="features" id="features">
          <h2>Everything it does</h2>
          <div className="feature-grid">
            <FeatureCard icon="🫧" title="The Bubble" accent="#9d9da3">
              A small draggable circle on every tab. Tap it for a radial menu of five actions. Position is remembered per device.
            </FeatureCard>
            <FeatureCard icon="🔒" title="Focus Lock" accent="#ff3b30">
              A real hard lock — blocks YouTube, Instagram, X, Reddit, and your own list. Can't be cancelled casually, only via a deliberate 3-second emergency hold.
            </FeatureCard>
            <FeatureCard icon="⏱" title="Pomodoro" accent="#0a84ff">
              A separate, plain timer. Cycles work and break automatically with notifications. Never blocks a single site — stop anytime.
            </FeatureCard>
            <FeatureCard icon="📺" title="YouTube Clean Mode" accent="#ff3b30">
              Hides the suggested feed, Shorts everywhere, the related-videos sidebar, comments, and end cards. Search stays untouched.
            </FeatureCard>
            <FeatureCard icon="📊" title="Stats & streaks" accent="#34c759">
              Sessions completed, total focused hours, current and longest day streak — tracked locally, shown in the popup and settings.
            </FeatureCard>
            <FeatureCard icon="🛡" title="Private by construction" accent="#34c759">
              No analytics, no telemetry, no third-party scripts, no network requests anywhere in the codebase. Check for yourself.
            </FeatureCard>
          </div>
        </section>

        <section className="how-it-works">
          <h2>How the hard lock actually works</h2>
          <div className="how-grid">
            <div className="how-step">
              <span className="how-num">1</span>
              <p><code>declarativeNetRequest</code> intercepts navigation at the network level — no page script can bypass it.</p>
            </div>
            <div className="how-step">
              <span className="how-num">2</span>
              <p>Blocked sites redirect to the extension's own page, showing a live countdown synced with the same state the bubble reads.</p>
            </div>
            <div className="how-step">
              <span className="how-num">3</span>
              <p>There's no button anywhere that cancels it casually. The only way out early: hold a button for 3 seconds and write yourself a reason.</p>
            </div>
            <div className="how-step">
              <span className="how-num">4</span>
              <p>Pomodoro intentionally skips all of this — it's just a timer with notifications, stoppable anytime.</p>
            </div>
          </div>
        </section>

        <section className="install" id="install">
          <h2>Install it in under a minute</h2>
          <p className="install-sub">Not on the Chrome Web Store (yet) — install straight from source.</p>
          <InstallTabs />
          <CodeBlock>{`git clone ${REPO_URL}.git\ncd Focus-Touch`}</CodeBlock>
        </section>

        <section className="cta-final">
          <h2>It's free, open source, and stays on your device.</h2>
          <a className="btn btn-primary" href={REPO_URL} target="_blank" rel="noopener noreferrer">
            <GitHubIcon /> Star it on GitHub
          </a>
        </section>
      </main>

      <footer className="footer">
        <span>Focus Touch — MIT Licensed</span>
        <a href={REPO_URL} target="_blank" rel="noopener noreferrer" className="footer-link">
          <GitHubIcon /> github.com/manojkumarsanam/Focus-Touch
        </a>
      </footer>

      <BackToTopButton />
    </div>
  );
}
