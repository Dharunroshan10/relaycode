export function getDashboardHtml(): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>RelayCode Control Center</title>
<style>
  :root {
    --bg: #000000;
    --surface: rgba(14, 14, 16, 0.9);
    --surface-solid: #0e0e10;
    --surface-raised: rgba(24, 24, 27, 0.85);
    --chrome: rgba(0, 0, 0, 0.72);
    --sheet-bg: rgba(15, 15, 18, 0.82);
    --border: rgba(255, 255, 255, 0.085);
    --border-strong: rgba(255, 255, 255, 0.16);
    --specular: rgba(255, 255, 255, 0.05);
    --text: #fafafa;
    --secondary: #a1a1aa;
    --muted: #71717a;
    --dim: #52525b;
    --green: #30d158;
    --amber: #ffd60a;
    --red: #ff453a;
    --mono: ui-monospace, "SF Mono", SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    --sans: system-ui, -apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", Roboto, sans-serif;
  }

  * { box-sizing: border-box; }
  html { font: 100%/1.5 var(--sans); }
  html, body { height: 100%; }
  body {
    margin: 0;
    background: var(--bg);
    color: var(--text);
    font-size: 0.875rem;
    -webkit-font-smoothing: antialiased;
    -moz-osx-font-smoothing: grayscale;
    overflow-x: hidden;
  }

  .app-shell {
    display: flex;
    min-height: 100vh;
    background: var(--bg);
    transform-origin: center top;
    will-change: transform, opacity;
  }

  /* Left Menu Sidebar */
  aside.sidebar {
    width: 13.75rem;
    flex-shrink: 0;
    background: var(--bg);
    border-right: 1px solid var(--border);
    padding: 1.25rem 0.75rem;
    display: flex;
    flex-direction: column;
    position: sticky;
    top: 0;
    height: 100vh;
    z-index: 20;
  }
  .brand {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 0.25rem 0.625rem 1.375rem;
  }
  .brand-name {
    font-size: 0.9375rem;
    font-weight: 600;
    letter-spacing: -0.02em;
    color: var(--text);
  }
  .dot {
    width: 0.4375rem;
    height: 0.4375rem;
    border-radius: 50%;
    display: inline-block;
    background: var(--dim);
    flex-shrink: 0;
    transition: background 180ms ease;
  }
  .dot.green { background: var(--green); }
  .dot.amber { background: var(--amber); }
  .dot.red { background: var(--red); }

  nav.menu {
    position: relative;
    display: flex;
    flex-direction: column;
    gap: 0.125rem;
  }
  /* Spring-driven active menu indicator pill */
  .nav-pill {
    position: absolute;
    left: 0;
    right: 0;
    top: 0;
    height: 2.125rem;
    border-radius: 0.5rem;
    background: rgba(255, 255, 255, 0.08);
    border: 1px solid rgba(255, 255, 255, 0.1);
    box-shadow: inset 0 1px 0 var(--specular);
    pointer-events: none;
    opacity: 0;
    will-change: transform, opacity;
  }
  .menu-btn {
    position: relative;
    z-index: 1;
    width: 100%;
    background: transparent;
    border: 1px solid transparent;
    color: var(--muted);
    font-family: var(--sans);
    font-size: 0.8125rem;
    font-weight: 500;
    padding: 0.4375rem 0.625rem;
    border-radius: 0.5rem;
    cursor: pointer;
    display: flex;
    align-items: center;
    justify-content: space-between;
    text-align: left;
    transition: color 120ms ease, transform 90ms cubic-bezier(0.2, 0.8, 0.2, 1);
    -webkit-tap-highlight-color: transparent;
  }
  .menu-btn:hover { color: var(--text); }
  .menu-btn:active { transform: scale(0.975); }
  .menu-btn.active { color: var(--text); }
  .menu-count {
    font-family: var(--mono);
    font-size: 0.6875rem;
    letter-spacing: 0.02em;
    color: var(--muted);
  }
  .menu-btn.active .menu-count { color: var(--secondary); }

  .sidebar-footer {
    margin-top: auto;
    padding-top: 1rem;
    border-top: 1px solid var(--border);
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
  }
  .daemon-meta {
    font-family: var(--mono);
    font-size: 0.6875rem;
    color: var(--muted);
    padding: 0 0.25rem;
    display: flex;
    align-items: center;
    gap: 0.4375rem;
  }

  /* Main content with translucent sticky scroll-edge bar */
  main.content {
    flex: 1;
    min-width: 0;
    padding-bottom: 4rem;
  }
  .sticky-bar {
    position: sticky;
    top: 0;
    z-index: 15;
    background: var(--chrome);
    backdrop-filter: blur(20px) saturate(160%);
    -webkit-backdrop-filter: blur(20px) saturate(160%);
    padding: 1.5rem 2.25rem 1rem;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 1rem;
    border-bottom: 1px solid transparent;
    transition: border-color 180ms ease, box-shadow 180ms ease;
  }
  .sticky-bar.scrolled {
    border-bottom-color: var(--border);
    box-shadow: 0 10px 30px rgba(0, 0, 0, 0.75);
  }
  .page-title {
    margin: 0;
    font-size: 1.5rem;
    font-weight: 600;
    line-height: 1.12;
    letter-spacing: -0.025em;
    font-optical-sizing: auto;
  }
  .page-sub {
    margin: 0.25rem 0 0;
    font-size: 0.75rem;
    color: var(--muted);
    font-family: var(--mono);
    letter-spacing: 0;
  }
  .pane-wrap {
    padding: 0.75rem 2.25rem 0;
    max-width: 62rem;
  }
  .pane { display: none; }
  .pane.active {
    display: block;
    animation: paneIn 180ms cubic-bezier(0.2, 0.8, 0.2, 1);
  }
  @keyframes paneIn {
    from { opacity: 0; transform: translateY(4px); }
    to { opacity: 1; transform: translateY(0); }
  }

  /* Tactile Buttons — respond on pointerdown */
  button {
    font-family: var(--sans);
    font-size: 0.78125rem;
    font-weight: 500;
    border: 1px solid var(--border-strong);
    background: rgba(255, 255, 255, 0.04);
    color: var(--text);
    padding: 0.4375rem 0.75rem;
    border-radius: 0.5rem;
    cursor: pointer;
    white-space: nowrap;
    box-shadow: inset 0 1px 0 var(--specular);
    transition: background 110ms ease, border-color 110ms ease, transform 90ms cubic-bezier(0.2, 0.8, 0.2, 1), opacity 110ms ease;
    -webkit-tap-highlight-color: transparent;
  }
  button:hover:not(:disabled) {
    background: rgba(255, 255, 255, 0.09);
    border-color: rgba(255, 255, 255, 0.24);
  }
  button:active:not(:disabled) {
    transform: scale(0.97);
  }
  button:disabled { opacity: 0.4; cursor: not-allowed; }
  button.primary {
    background: #fafafa;
    border-color: #fafafa;
    color: #000000;
    font-weight: 600;
    box-shadow: none;
  }
  button.primary:hover:not(:disabled) {
    background: #e4e4e7;
    border-color: #e4e4e7;
    color: #000000;
  }
  button.ghost {
    border-color: transparent;
    background: transparent;
    box-shadow: none;
    color: var(--secondary);
  }
  button.ghost:hover:not(:disabled) {
    color: var(--text);
    background: rgba(255, 255, 255, 0.06);
    border-color: transparent;
  }
  button.danger-text {
    border-color: var(--border);
    color: #fca5a5;
  }
  button.danger-text:hover:not(:disabled) {
    border-color: rgba(255, 69, 58, 0.5);
    background: rgba(255, 69, 58, 0.12);
  }
  button.small { padding: 0.3125rem 0.625rem; font-size: 0.71875rem; }
  button.full { width: 100%; justify-content: center; }
  .row-actions { display: flex; gap: 0.375rem; align-items: center; flex-wrap: wrap; }

  /* Summary strip */
  .summary-strip {
    display: flex;
    align-items: center;
    gap: 1.75rem;
    flex-wrap: wrap;
    padding: 0.875rem 1.125rem;
    border: 1px solid var(--border);
    background: var(--surface);
    border-radius: 0.625rem;
    box-shadow: inset 0 1px 0 var(--specular);
    margin-bottom: 1.25rem;
  }
  .stat { display: flex; align-items: baseline; gap: 0.5rem; }
  .stat-num {
    font-size: 1rem;
    font-weight: 600;
    font-family: var(--mono);
    letter-spacing: -0.02em;
  }
  .stat-lbl {
    font-size: 0.75rem;
    color: var(--muted);
  }
  .link-btn {
    background: none;
    border: none;
    box-shadow: none;
    padding: 0;
    color: var(--text);
    text-decoration: underline;
    text-underline-offset: 3px;
    font-size: 0.75rem;
    margin-left: auto;
  }
  .link-btn:hover { background: none; color: var(--secondary); }

  /* Sections */
  .section {
    border: 1px solid var(--border);
    background: var(--surface);
    border-radius: 0.625rem;
    box-shadow: inset 0 1px 0 var(--specular);
    margin-bottom: 1.25rem;
    overflow: hidden;
  }
  .section-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 0.75rem 1rem;
    border-bottom: 1px solid var(--border);
    gap: 0.625rem;
  }
  .section-title {
    font-size: 0.8125rem;
    font-weight: 600;
    letter-spacing: -0.005em;
  }
  .section-body { padding: 0.875rem 1rem; }
  .section-body.flush { padding: 0; }

  .table-wrap { overflow-x: auto; }
  table {
    width: 100%;
    border-collapse: collapse;
    font-size: 0.8125rem;
  }
  th, td {
    text-align: left;
    padding: 0.6875rem 1rem;
    border-bottom: 1px solid var(--border);
    vertical-align: top;
  }
  th {
    font-size: 0.6875rem;
    font-weight: 500;
    color: var(--muted);
    text-transform: uppercase;
    letter-spacing: 0.045em;
  }
  tr:last-child td { border-bottom: none; }
  tr.selectable {
    cursor: pointer;
    transition: background 110ms ease;
  }
  tr.selectable:hover td { background: rgba(255, 255, 255, 0.035); }
  tr.selectable:active td { background: rgba(255, 255, 255, 0.06); }
  tr.selected td { background: rgba(255, 255, 255, 0.065); }

  .status-inline {
    display: inline-flex;
    align-items: center;
    gap: 0.4375rem;
    font-family: var(--mono);
    font-size: 0.71875rem;
    color: var(--text);
    white-space: nowrap;
  }
  .mono { font-family: var(--mono); font-size: 0.75rem; }
  .muted { color: var(--muted); }
  .path {
    font-family: var(--mono);
    font-size: 0.6875rem;
    color: var(--muted);
    word-break: break-all;
    margin-top: 0.125rem;
  }
  .empty {
    padding: 1.75rem 1rem;
    color: var(--muted);
    font-size: 0.8125rem;
    text-align: center;
  }

  /* App rows */
  .app-row {
    border-bottom: 1px solid var(--border);
    padding: 1rem;
  }
  .app-row:last-child { border-bottom: none; }
  .app-row-top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
    flex-wrap: wrap;
  }
  .app-title {
    font-size: 0.875rem;
    font-weight: 600;
    letter-spacing: -0.01em;
    display: flex;
    align-items: center;
    gap: 0.5rem;
  }
  .app-meta {
    margin-top: 0.25rem;
    font-size: 0.75rem;
    color: var(--secondary);
    font-family: var(--mono);
  }
  details.cfg-details { margin-top: 0.625rem; }
  details.cfg-details summary {
    cursor: pointer;
    font-size: 0.71875rem;
    color: var(--muted);
    user-select: none;
  }
  details.cfg-details summary:hover { color: var(--text); }
  .cfg-files {
    margin-top: 0.5rem;
    display: grid;
    gap: 0.375rem;
    padding-left: 0.75rem;
    border-left: 1px solid var(--border);
  }
  .cfg-file {
    font-size: 0.71875rem;
    display: flex;
    justify-content: space-between;
    gap: 0.625rem;
  }

  /* Alert rows */
  .notif-row { border-bottom: 1px solid var(--border); }
  .notif-row:last-child { border-bottom: none; }
  .notif-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
    padding: 0.8125rem 1rem;
    flex-wrap: wrap;
  }
  .notif-info { display: flex; flex-direction: column; gap: 0.125rem; }
  .notif-name { font-size: 0.84375rem; font-weight: 600; }
  .notif-desc { font-size: 0.71875rem; color: var(--muted); }
  .notif-fields {
    display: none;
    padding: 0 1rem 1rem;
    background: rgba(255, 255, 255, 0.02);
    border-top: 1px solid var(--border);
  }
  .notif-fields.open { display: block; padding-top: 0.875rem; }

  /* Forms */
  .grid-2 {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(13.5rem, 1fr));
    gap: 0.75rem;
  }
  .field { margin-bottom: 0.75rem; }
  .field:last-child { margin-bottom: 0; }
  .field label {
    display: block;
    font-size: 0.71875rem;
    color: var(--secondary);
    margin-bottom: 0.3125rem;
  }
  .hint {
    font-size: 0.6875rem;
    color: var(--muted);
    margin-top: 0.25rem;
  }
  input[type="text"],
  input[type="password"],
  input[type="number"],
  select,
  textarea {
    width: 100%;
    background: #000000;
    border: 1px solid var(--border-strong);
    border-radius: 0.5rem;
    color: var(--text);
    padding: 0.4375rem 0.625rem;
    font-family: var(--mono);
    font-size: 0.75rem;
    transition: border-color 120ms ease;
  }
  input:focus, select:focus, textarea:focus {
    outline: none;
    border-color: rgba(255, 255, 255, 0.45);
  }
  .switch {
    display: inline-flex;
    align-items: center;
    gap: 0.375rem;
    cursor: pointer;
    font-size: 0.75rem;
    color: var(--secondary);
    user-select: none;
  }
  .switch input {
    accent-color: #fafafa;
    width: 0.875rem;
    height: 0.875rem;
    cursor: pointer;
  }
  .toggle-line {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 0.625rem 0;
    border-bottom: 1px solid var(--border);
  }
  .toggle-line:last-child { border-bottom: none; }

  .log-box {
    background: #000000;
    border: 1px solid var(--border);
    border-radius: 0.5rem;
    padding: 0.75rem;
    font-family: var(--mono);
    font-size: 0.71875rem;
    line-height: 1.55;
    color: #d4d4d8;
    max-height: 17.5rem;
    overflow: auto;
    white-space: pre-wrap;
    word-break: break-word;
    margin: 0;
  }
  .steps {
    list-style: none;
    padding: 0;
    margin: 0.5rem 0 0;
    font-size: 0.75rem;
    color: #d4d4d8;
  }
  .steps li { padding: 0.125rem 0; display: flex; gap: 0.4375rem; }

  .kv-list { display: grid; gap: 0.5rem; }
  .kv-item {
    display: flex;
    justify-content: space-between;
    gap: 0.75rem;
    font-size: 0.75rem;
    padding-bottom: 0.5rem;
    border-bottom: 1px solid var(--border);
  }
  .kv-item:last-child { border-bottom: none; padding-bottom: 0; }

  /* Frosted Slide-Over Inspector Sheet (spring-driven & draggable) */
  .sheet-scrim {
    position: fixed;
    inset: 0;
    background: rgba(0, 0, 0, 0.55);
    z-index: 40;
    opacity: 0;
    pointer-events: none;
    will-change: opacity;
  }
  .sheet-scrim.open { pointer-events: auto; }
  .sheet {
    position: fixed;
    top: 0.75rem;
    right: 0.75rem;
    bottom: 0.75rem;
    width: min(32rem, calc(100vw - 1.5rem));
    background: var(--sheet-bg);
    backdrop-filter: blur(28px) saturate(170%);
    -webkit-backdrop-filter: blur(28px) saturate(170%);
    border: 1px solid var(--border-strong);
    box-shadow: -20px 0 60px rgba(0, 0, 0, 0.85), inset 1px 1px 0 rgba(255, 255, 255, 0.08);
    border-radius: 0.875rem;
    z-index: 50;
    display: flex;
    flex-direction: column;
    overflow: hidden;
    transform: translate3d(115%, 0, 0);
    will-change: transform;
    touch-action: pan-y;
  }
  .sheet-grab {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 0.875rem 1.125rem;
    border-bottom: 1px solid var(--border);
    cursor: grab;
    user-select: none;
  }
  .sheet-grab:active { cursor: grabbing; }
  .sheet-body {
    flex: 1;
    overflow: auto;
    padding: 1rem 1.125rem;
    display: flex;
    flex-direction: column;
    gap: 1rem;
  }

  /* Frosted Toast Pill */
  .toast {
    position: fixed;
    right: 1.25rem;
    bottom: 1.25rem;
    background: rgba(20, 20, 23, 0.86);
    backdrop-filter: blur(20px) saturate(160%);
    -webkit-backdrop-filter: blur(20px) saturate(160%);
    border: 1px solid var(--border-strong);
    box-shadow: 0 12px 32px rgba(0, 0, 0, 0.7), inset 0 1px 0 var(--specular);
    color: var(--text);
    padding: 0.625rem 0.875rem;
    border-radius: 0.625rem;
    font-size: 0.78125rem;
    opacity: 0;
    transform: translate3d(0, 10px, 0) scale(0.97);
    transition: opacity 160ms ease, transform 220ms cubic-bezier(0.2, 0.8, 0.2, 1);
    pointer-events: none;
    z-index: 100;
    max-width: 24rem;
  }
  .toast.show { opacity: 1; transform: translate3d(0, 0, 0) scale(1); }
  .toast.error { border-color: rgba(255, 69, 58, 0.6); color: #fca5a5; }

  /* Reduced motion, transparency & high-contrast accessibility */
  @media (prefers-reduced-motion: reduce) {
    .pane.active { animation: none; }
    .menu-btn, button, .toast, .app-shell, .sheet {
      transition: opacity 160ms ease !important;
    }
    .menu-btn:active, button:active:not(:disabled) { transform: none; }
  }
  @media (prefers-reduced-transparency: reduce) {
    .sticky-bar, .sheet, .toast {
      background: #0c0c0e;
      backdrop-filter: none;
      -webkit-backdrop-filter: none;
    }
  }
  @media (prefers-contrast: more) {
    :root {
      --border: rgba(255, 255, 255, 0.26);
      --border-strong: rgba(255, 255, 255, 0.45);
      --muted: #a1a1aa;
    }
  }

  @media (max-width: 780px) {
    .app-shell { flex-direction: column; }
    aside.sidebar {
      width: 100%;
      height: auto;
      position: sticky;
      top: 0;
      border-right: none;
      border-bottom: 1px solid var(--border);
      background: var(--chrome);
      backdrop-filter: blur(20px) saturate(160%);
      -webkit-backdrop-filter: blur(20px) saturate(160%);
      padding: 0.75rem 1rem;
    }
    .brand { padding: 0 0 0.625rem; }
    nav.menu {
      flex-direction: row;
      overflow-x: auto;
      gap: 0.25rem;
    }
    .nav-pill { display: none; }
    .menu-btn { width: auto; gap: 0.5rem; padding: 0.375rem 0.625rem; }
    .menu-btn.active { background: rgba(255, 255, 255, 0.1); border-color: var(--border); }
    .sidebar-footer {
      flex-direction: row;
      align-items: center;
      margin-top: 0.625rem;
      padding-top: 0.625rem;
    }
    .sidebar-footer button.full { width: auto; }
    .sticky-bar { position: static; padding: 1rem 1rem 0.5rem; }
    .pane-wrap { padding: 0.5rem 1rem 0; }
  }
</style>
</head>
<body>
<div class="app-shell" id="appShell">
  <aside class="sidebar">
    <div class="brand">
      <span style="display:inline-flex;align-items:center;gap:0.5rem;">
        <svg width="16" height="16" viewBox="0 0 100 100" fill="none" aria-hidden="true"><path fill="#FFFFFF" d="M12 12H75.5L88 24.5V88H70.5V58.5L75.5 53.5V36.5L24 88L12 76L63.5 24.5H46.5L41.5 29.5H12V12Z"/></svg>
        <span class="brand-name">RelayCode</span>
      </span>
      <span class="dot" id="daemonDot" title="Daemon status"></span>
    </div>

    <nav class="menu" id="sideMenu">
      <div class="nav-pill" id="navPill"></div>
      <button class="menu-btn active" data-tab="overview">
        <span>Overview</span>
        <span class="menu-count" id="navJobsCount">0</span>
      </button>
      <button class="menu-btn" data-tab="apps">
        <span>Apps</span>
        <span class="menu-count" id="navAppsCount">0/3</span>
      </button>
      <button class="menu-btn" data-tab="projects">
        <span>Projects</span>
        <span class="menu-count" id="navProjectsCount">0</span>
      </button>
      <button class="menu-btn" data-tab="notifications">
        <span>Alerts</span>
        <span class="menu-count" id="navNotifCount">1</span>
      </button>
      <button class="menu-btn" data-tab="settings">
        <span>Settings</span>
      </button>
    </nav>

    <div class="sidebar-footer">
      <div class="daemon-meta">
        <span class="dot" id="footerDaemonDot"></span>
        <span id="daemonLabel">Stopped</span>
      </div>
      <button class="primary full small" id="btnDaemonToggle">Start Daemon</button>
      <button class="full small" id="btnSelfTest">Run Self-Test</button>
    </div>
  </aside>

  <main class="content">
    <div class="sticky-bar" id="stickyBar">
      <div>
        <h1 class="page-title" id="pageTitle">Overview</h1>
        <p class="page-sub" id="pageSub">—</p>
      </div>
      <div class="row-actions" id="headerActions">
        <button id="btnRefresh">Refresh</button>
      </div>
    </div>

    <div class="pane-wrap">
      <!-- OVERVIEW -->
      <div class="pane active" id="pane-overview">
        <div class="summary-strip">
          <div class="stat"><span class="stat-num" id="statConnected">0/3</span><span class="stat-lbl">apps connected</span></div>
          <div class="stat"><span class="stat-num" id="statProjects">0</span><span class="stat-lbl">projects</span></div>
          <div class="stat"><span class="stat-num" id="statWaiting">0</span><span class="stat-lbl">waiting</span></div>
          <div class="stat"><span class="stat-num" id="statCompleted">0</span><span class="stat-lbl">completed</span></div>
          <button class="link-btn" id="btnQuickConnect" style="display:none;">Connect installed apps</button>
        </div>

        <section class="section">
          <div class="section-head">
            <span class="section-title">Running Projects</span>
            <button class="ghost small" id="btnJumpProjects">View all</button>
          </div>
          <div class="section-body flush">
            <div class="table-wrap" id="overviewProjectsWrap">
              <div class="empty">Scanning workspaces…</div>
            </div>
          </div>
        </section>

        <section class="section">
          <div class="section-head">
            <span class="section-title">Jobs</span>
            <span class="muted mono" id="jobCount">0</span>
          </div>
          <div class="section-body flush">
            <div class="table-wrap" id="jobsContainer">
              <div class="empty">No jobs yet.</div>
            </div>
          </div>
        </section>
      </div>

      <!-- APPS -->
      <div class="pane" id="pane-apps">
        <div style="display:flex; justify-content:flex-end; gap:0.5rem; margin-bottom:1rem; flex-wrap:wrap;">
          <button id="btnRefreshAuth">Refresh Accounts</button>
          <button class="primary" id="btnConnectAllInstalled">Connect All</button>
          <button class="danger-text" id="btnDisconnectAllGlobal">Disconnect All</button>
        </div>

        <section class="section">
          <div class="section-body flush" id="appsList">
            <div class="empty">Loading apps…</div>
          </div>
        </section>
      </div>

      <!-- PROJECTS -->
      <div class="pane" id="pane-projects">
        <section class="section">
          <div class="section-body">
            <div style="display:flex; gap:0.5rem; flex-wrap:wrap; align-items:center;">
              <input type="text" id="inputProjectPath" placeholder="C:\\path\\to\\project" style="flex:1; min-width:13.75rem;" />
              <label class="switch"><input type="checkbox" id="chkConnectProjectOnAdd" /> Local hooks</label>
              <button class="primary" id="btnAddProject">Add</button>
              <button id="btnReloadProjects">Refresh</button>
            </div>
          </div>
        </section>

        <section class="section">
          <div class="section-body flush">
            <div class="table-wrap" id="projectsContainer">
              <div class="empty">Loading projects…</div>
            </div>
          </div>
        </section>
      </div>

      <!-- ALERTS -->
      <div class="pane" id="pane-notifications">
        <div style="display:flex; justify-content:flex-end; gap:0.5rem; margin-bottom:1rem; flex-wrap:wrap;">
          <button id="btnTestAllNotif">Test Enabled</button>
          <button class="primary" id="btnSaveNotifications">Save</button>
        </div>

        <section class="section">
          <div class="notif-row">
            <div class="notif-head">
              <div class="notif-info">
                <span class="notif-name">Telegram Bot (Free)</span>
                <span class="notif-desc">Free unlimited mobile alerts via your own Telegram bot</span>
              </div>
              <div class="row-actions">
                <label class="switch"><input type="checkbox" id="notifTgEnabled" /> On</label>
                <button class="small" data-test-channel="telegram">Test</button>
              </div>
            </div>
            <div class="notif-fields open" id="cfgTg" style="padding-top:0.875rem;">
              <div class="grid-2">
                <div class="field"><label>Bot Token (from @BotFather)</label><input type="password" id="notifTgToken" placeholder="123456:ABC... or \${RELAYCODE_TELEGRAM_TOKEN}" /><div class="hint" id="notifTgTokenHint"></div></div>
                <div class="field"><label>Your Chat ID (from @userinfobot)</label><input type="text" id="notifTgChatId" placeholder="987654321" /></div>
              </div>
              <div class="hint" style="margin-top:0.55rem; line-height:1.6;">
                <strong>Easy 4-step setup:</strong>
                1. Open Telegram, search <strong>@BotFather</strong>, send <code>/newbot</code>, and copy the <strong>Bot Token</strong>.
                2. Open your new bot link and tap <strong>Start</strong>.
                3. Search <strong>@userinfobot</strong>, tap <strong>Start</strong>, and copy your numeric <strong>Chat ID</strong>.
                4. Paste both above, toggle <strong>On</strong>, click <strong>Save</strong>, then hit <strong>Test</strong>.
              </div>
            </div>
          </div>

          <div class="notif-row">
            <div class="notif-head">
              <div class="notif-info">
                <span class="notif-name">Desktop</span>
                <span class="notif-desc">Native OS toast notifications</span>
              </div>
              <div class="row-actions">
                <label class="switch"><input type="checkbox" id="notifDesktop" /> On</label>
                <button class="small" data-test-channel="desktop">Test</button>
              </div>
            </div>
          </div>
        </section>

        <details class="section" id="advancedGateways">
          <summary class="section-head" style="cursor:pointer; user-select:none;">
            <span class="section-title">Advanced &amp; Pro Gateways</span>
            <span class="hint" style="margin:0;">WhatsApp, Phone SMS, ntfy Push, Discord, Webhook</span>
          </summary>

          <div class="notif-row">
            <div class="notif-head">
              <div class="notif-info">
                <span class="notif-name">Phone Push (ntfy)</span>
                <span class="notif-desc" id="descMobilePush">Instant mobile push via ntfy app</span>
              </div>
              <div class="row-actions">
                <label class="switch"><input type="checkbox" id="notifMobileEnabled" /> On</label>
                <button class="small" data-toggle-cfg="cfgMobilePush">Configure</button>
                <button class="small" data-test-channel="mobile_push">Test</button>
              </div>
            </div>
            <div class="notif-fields" id="cfgMobilePush">
              <div class="grid-2">
                <div class="field">
                  <label>Mobile Number</label>
                  <input type="text" id="notifMobilePhone" placeholder="+91 98765 43210" autocomplete="tel" />
                </div>
                <div class="field">
                  <label>Push Channel</label>
                  <div style="display:flex; gap:0.5rem; align-items:center;">
                    <input type="text" id="mobilePushTopicPreview" readonly placeholder="Enter mobile number..." style="font-family:var(--mono); color:var(--secondary);" />
                    <button type="button" class="small" id="btnCopyMobileTopic">Copy</button>
                    <a id="mobilePushAppLink" href="https://ntfy.sh" target="_blank" rel="noopener noreferrer" style="font-size:0.75rem; color:var(--text); text-decoration:none; padding:0.375rem 0.625rem; border:1px solid var(--border); border-radius:var(--radius-sm); white-space:nowrap;">Open</a>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div class="notif-row">
            <div class="notif-head">
              <div class="notif-info">
                <span class="notif-name">Phone SMS</span>
                <span class="notif-desc" id="descSms">Twilio text message alerts</span>
              </div>
              <div class="row-actions">
                <label class="switch"><input type="checkbox" id="notifSmsEnabled" /> On</label>
                <button class="small" data-toggle-cfg="cfgSms">Configure</button>
                <button class="small" data-test-channel="sms">Test</button>
              </div>
            </div>
            <div class="notif-fields" id="cfgSms">
              <div class="grid-2">
                <div class="field"><label>Your Phone Number (E.164)</label><input type="text" id="notifSmsTo" placeholder="+919876543210" /></div>
                <div class="field"><label>Twilio From Number</label><input type="text" id="notifSmsFrom" placeholder="+14155550100" /></div>
                <div class="field"><label>Twilio Account SID</label><input type="text" id="notifSmsSid" placeholder="AC..." /></div>
                <div class="field"><label>Twilio Auth Token</label><input type="password" id="notifSmsToken" placeholder="Auth Token or \${TWILIO_AUTH_TOKEN}" /><div class="hint" id="notifSmsTokenHint"></div></div>
              </div>
            </div>
          </div>

          <div class="notif-row">
            <div class="notif-head">
              <div class="notif-info">
                <span class="notif-name">WhatsApp</span>
                <span class="notif-desc" id="descWa">Twilio WhatsApp or Meta Cloud API</span>
              </div>
              <div class="row-actions">
                <label class="switch"><input type="checkbox" id="notifWaEnabled" /> On</label>
                <button class="small" data-toggle-cfg="cfgWa">Configure</button>
                <button class="small" data-test-channel="whatsapp">Test</button>
              </div>
            </div>
            <div class="notif-fields" id="cfgWa">
              <div class="grid-2">
                <div class="field"><label>Provider</label><select id="notifWaProvider"><option value="twilio">Twilio WhatsApp</option><option value="meta_cloud">Meta WhatsApp Cloud API</option></select></div>
                <div class="field"><label>Your WhatsApp Number (E.164)</label><input type="text" id="notifWaTo" placeholder="+919876543210" /></div>
              </div>
              <div id="waTwilioFields" class="grid-2" style="margin-top:0.75rem;">
                <div class="field"><label>WhatsApp From Number</label><input type="text" id="notifWaFrom" placeholder="+14155238886" /></div>
                <div class="field"><label>Twilio Account SID (optional)</label><input type="text" id="notifWaSid" placeholder="Reuse SMS SID" /></div>
                <div class="field"><label>Twilio Auth Token (optional)</label><input type="password" id="notifWaToken" placeholder="Reuse SMS token" /><div class="hint" id="notifWaTokenHint"></div></div>
              </div>
              <div id="waMetaFields" class="grid-2" style="display:none; margin-top:0.75rem;">
                <div class="field"><label>Meta Phone Number ID</label><input type="text" id="notifWaPhoneId" placeholder="123456789012345" /></div>
                <div class="field"><label>Meta Access Token</label><input type="password" id="notifWaAccessToken" placeholder="EAA..." /><div class="hint" id="notifWaAccessHint"></div></div>
              </div>
            </div>
          </div>

          <div class="notif-row">
            <div class="notif-head">
              <div class="notif-info">
                <span class="notif-name">Discord</span>
                <span class="notif-desc">Channel webhook alerts</span>
              </div>
              <div class="row-actions">
                <label class="switch"><input type="checkbox" id="notifDiscordEnabled" /> On</label>
                <button class="small" data-toggle-cfg="cfgDiscord">Configure</button>
                <button class="small" data-test-channel="discord">Test</button>
              </div>
            </div>
            <div class="notif-fields" id="cfgDiscord">
              <div class="field"><label>Webhook URL</label><input type="password" id="notifDiscordUrl" placeholder="https://discord.com/api/webhooks/..." /><div class="hint" id="notifDiscordHint"></div></div>
            </div>
          </div>

          <div class="notif-row">
            <div class="notif-head">
              <div class="notif-info">
                <span class="notif-name">Webhook</span>
                <span class="notif-desc">Generic JSON POST endpoint</span>
              </div>
              <div class="row-actions">
                <label class="switch"><input type="checkbox" id="notifWebhookEnabled" /> On</label>
                <button class="small" data-toggle-cfg="cfgWebhook">Configure</button>
                <button class="small" data-test-channel="webhook">Test</button>
              </div>
            </div>
            <div class="notif-fields" id="cfgWebhook">
              <div class="field"><label>Endpoint URL</label><input type="text" id="notifWebhookUrl" placeholder="https://hooks.example.com/relaycode" /><div class="hint" id="notifWebhookHint"></div></div>
              <div class="field"><label>Headers (JSON)</label><textarea id="notifWebhookHeaders" rows="2" placeholder='{"Authorization": "Bearer \${WEBHOOK_SECRET}"}'></textarea></div>
            </div>
          </div>
        </details>

        <section class="section">
          <div class="section-head"><span class="section-title">Delivery Log</span></div>
          <div class="section-body flush">
            <div class="table-wrap" id="notifLogsContainer">
              <div class="empty">No alerts sent yet.</div>
            </div>
          </div>
        </section>
      </div>

      <!-- SETTINGS -->
      <div class="pane" id="pane-settings">
        <div style="display:flex; justify-content:flex-end; margin-bottom:1rem;">
          <button class="primary" id="btnSaveGuardrails">Save</button>
        </div>

        <section class="section">
          <div class="section-head"><span class="section-title">Automation</span></div>
          <div class="section-body">
            <div class="toggle-line">
              <div><div style="font-weight:500;">Auto-start daemon on rate limit</div><div class="hint" style="margin:0;">Spawns background daemon when a hook fires</div></div>
              <label class="switch"><input type="checkbox" id="cfgAutoStart" /> On</label>
            </div>
            <div class="toggle-line">
              <div><div style="font-weight:500;">Resume early on account switch</div><div class="hint" style="margin:0;">Wakes queued jobs when IDE/CLI account changes</div></div>
              <label class="switch"><input type="checkbox" id="cfgAccountSwitch" /> On</label>
            </div>
          </div>
        </section>

        <section class="section">
          <div class="section-head"><span class="section-title">Limits &amp; Backoff</span></div>
          <div class="section-body">
            <div class="grid-2">
              <div class="field"><label>Heartbeat (s)</label><input type="number" id="cfgHeartbeat" min="5" max="300" /></div>
              <div class="field"><label>Safety buffer (s)</label><input type="number" id="cfgBuffer" min="0" max="600" /></div>
              <div class="field"><label>Max runtime (min)</label><input type="number" id="cfgMaxRuntime" min="1" max="240" /></div>
              <div class="field"><label>Max turns</label><input type="number" id="cfgMaxTurns" min="1" max="200" /></div>
              <div class="field"><label>Max identical errors</label><input type="number" id="cfgMaxErrors" min="1" max="20" /></div>
              <div class="field"><label>Max requeues</label><input type="number" id="cfgMaxRequeues" min="0" max="10" /></div>
            </div>
            <div class="field" style="margin-top:0.75rem;">
              <label>Fallback backoff (minutes, comma-separated)</label>
              <input type="text" id="cfgBackoff" placeholder="30, 60, 120" />
            </div>
          </div>
        </section>

        <section class="section">
          <div class="section-head">
            <span class="section-title">Startup Service</span>
            <span class="status-inline"><span class="dot" id="serviceDot"></span><span id="serviceLabel">—</span></span>
          </div>
          <div class="section-body">
            <div class="row-actions">
              <button id="btnInstallService">Install on Login</button>
              <button class="danger-text" id="btnUninstallService">Remove</button>
            </div>
          </div>
        </section>

        <section class="section">
          <div class="section-head"><span class="section-title">System Info</span></div>
          <div class="section-body" id="doctorBox"><div class="muted">Loading…</div></div>
        </section>

        <section class="section">
          <div class="section-head"><span class="section-title">Audit Log</span></div>
          <div class="section-body"><pre class="log-box" id="auditLogBox">No audit events yet.</pre></div>
        </section>
      </div>
    </div>
  </main>
</div>

<!-- Frosted Slide-Over Job Inspector Sheet (drag right to dismiss with velocity handoff) -->
<div class="sheet-scrim" id="sheetScrim"></div>
<aside class="sheet" id="detailSheet" aria-hidden="true">
  <div class="sheet-grab" id="sheetGrab">
    <span class="section-title mono" id="detailJobId">—</span>
    <button class="ghost small" id="btnCloseDetail">Done</button>
  </div>
  <div class="sheet-body">
    <div id="detailSummary" class="kv-list"></div>
    <div id="detailSteps"></div>
    <pre class="log-box" id="detailLogs" style="max-height:none; flex:1;">No logs yet.</pre>
  </div>
</aside>

<div class="toast" id="toast"></div>

<script>
(() => {
  const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* Apple-style spring solver (damping ratio + response, interruptible from live value) */
  function createSpring({ value = 0, damping = 1.0, response = 0.34, onUpdate }) {
    let x = value;
    let v = 0;
    let target = value;
    let d = damping;
    let r = response;
    let raf = 0;
    let lastT = 0;

    function step(now) {
      if (!lastT) lastT = now;
      const dt = Math.min(0.032, (now - lastT) / 1000);
      lastT = now;

      const omega = (2 * Math.PI) / Math.max(0.08, r);
      const c = 2 * d * omega;
      const k = omega * omega;
      const ax = -k * (x - target) - c * v;
      v += ax * dt;
      x += v * dt;

      onUpdate(x);

      if (Math.abs(x - target) < 0.25 && Math.abs(v) < 0.5) {
        x = target;
        v = 0;
        raf = 0;
        lastT = 0;
        onUpdate(x);
        return;
      }
      raf = requestAnimationFrame(step);
    }

    return {
      get: () => x,
      setTarget(nextTarget, opts = {}) {
        target = nextTarget;
        if (opts.damping !== undefined) d = opts.damping;
        if (opts.response !== undefined) r = opts.response;
        if (opts.velocity !== undefined) v = opts.velocity;
        if (reducedMotion()) {
          if (raf) cancelAnimationFrame(raf);
          raf = 0;
          x = target;
          v = 0;
          onUpdate(x);
          return;
        }
        if (!raf) {
          lastT = 0;
          raf = requestAnimationFrame(step);
        }
      },
      jump(val) {
        if (raf) cancelAnimationFrame(raf);
        raf = 0;
        lastT = 0;
        x = val;
        target = val;
        v = 0;
        onUpdate(x);
      },
    };
  }

  /* Apple rubber-band resistance past boundaries */
  function rubberband(overshoot, dim, constant = 0.55) {
    return (overshoot * dim * constant) / (dim + constant * Math.abs(overshoot));
  }

  /* Apple exponential momentum projection */
  function projectMomentum(velocityPxPerSec, decelerationRate = 0.996) {
    return ((velocityPxPerSec / 1000) * decelerationRate) / (1 - decelerationRate);
  }

  const state = {
    activeTab: 'overview',
    homePath: '—',
    jobs: [],
    connections: [],
    projects: [],
    notificationLogs: [],
    selectedJobId: null,
    daemonRunning: false,
  };

  const tabMeta = {
    overview: { title: 'Overview', sub: () => state.homePath },
    apps: { title: 'Apps', sub: () => 'IDE & CLI connections · live account tracking' },
    projects: { title: 'Projects', sub: () => 'Active & recent workspaces across IDEs' },
    notifications: { title: 'Alerts', sub: () => 'Desktop, Phone SMS, WhatsApp, Telegram, Discord & Webhooks' },
    settings: { title: 'Settings', sub: () => 'Guardrails, startup service & diagnostics' },
  };

  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));

  function showToast(msg, isError = false) {
    const el = document.getElementById('toast');
    el.textContent = msg;
    el.className = 'toast show' + (isError ? ' error' : '');
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => { el.className = 'toast'; }, 3400);
  }

  function dotColor(s) {
    if (['connected', 'running', 'completed', 'ok', 'active'].includes(s)) return 'green';
    if (['waiting', 'pending', 'partial'].includes(s)) return 'amber';
    if (['aborted_manual_edit', 'paused_circuit_breaker', 'failed_verification', 'failed', 'err'].includes(s)) return 'red';
    return '';
  }

  /* Scroll edge hairline only when scrolled */
  const stickyBar = document.getElementById('stickyBar');
  window.addEventListener('scroll', () => {
    stickyBar.classList.toggle('scrolled', window.scrollY > 4);
  }, { passive: true });

  /* Spring-driven sidebar pill indicator */
  const navPill = document.getElementById('navPill');
  const pillSpring = createSpring({
    value: 0,
    damping: 1.0,
    response: 0.28,
    onUpdate(y) {
      navPill.style.transform = 'translate3d(0,' + y.toFixed(2) + 'px,0)';
    },
  });

  function positionNavPill(btn, immediate = false) {
    if (!btn || window.innerWidth <= 780) return;
    navPill.style.opacity = '1';
    navPill.style.height = btn.offsetHeight + 'px';
    if (immediate) pillSpring.jump(btn.offsetTop);
    else pillSpring.setTarget(btn.offsetTop);
  }

  function switchTab(tab) {
    state.activeTab = tab;
    let activeBtn = null;
    document.querySelectorAll('.menu-btn').forEach((b) => {
      const isAct = b.dataset.tab === tab;
      b.classList.toggle('active', isAct);
      if (isAct) activeBtn = b;
    });
    document.querySelectorAll('.pane').forEach((p) => {
      p.classList.toggle('active', p.id === 'pane-' + tab);
    });
    const meta = tabMeta[tab] || tabMeta.overview;
    document.getElementById('pageTitle').textContent = meta.title;
    document.getElementById('pageSub').textContent = meta.sub();
    if (activeBtn) positionNavPill(activeBtn);
    if (tab === 'projects') void loadProjects();
    if (tab === 'notifications' || tab === 'settings') void loadSettingsForm();
  }

  document.querySelectorAll('.menu-btn').forEach((btn) => {
    btn.addEventListener('pointerdown', () => switchTab(btn.dataset.tab));
  });
  document.getElementById('btnJumpProjects').addEventListener('click', () => switchTab('projects'));
  window.addEventListener('resize', () => {
    const active = document.querySelector('.menu-btn.active');
    if (active) positionNavPill(active, true);
  });

  document.querySelectorAll('button[data-toggle-cfg]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = document.getElementById(btn.dataset.toggleCfg);
      if (!target) return;
      const open = target.classList.toggle('open');
      btn.textContent = open ? 'Hide' : 'Configure';
    });
  });

  /* Interruptible frosted Job Inspector Sheet with 1:1 drag + velocity handoff */
  const sheet = document.getElementById('detailSheet');
  const scrim = document.getElementById('sheetScrim');
  const appShell = document.getElementById('appShell');
  const sheetGrab = document.getElementById('sheetGrab');
  let sheetOpen = false;
  let sheetWidth = 520;

  const sheetSpring = createSpring({
    value: 560,
    damping: 1.0,
    response: 0.34,
    onUpdate(px) {
      sheet.style.transform = 'translate3d(' + px.toFixed(2) + 'px,0,0)';
      const progress = Math.max(0, Math.min(1, 1 - px / Math.max(320, sheetWidth)));
      scrim.style.opacity = (progress * 1).toFixed(3);
      if (!reducedMotion()) {
        const bgScale = 1 - progress * 0.014;
        appShell.style.transform = 'scale(' + bgScale.toFixed(4) + ')';
      } else {
        appShell.style.transform = '';
      }
    },
  });

  function openSheet() {
    sheetWidth = sheet.getBoundingClientRect().width || 520;
    if (!sheetOpen) {
      sheetSpring.jump(sheetWidth + 40);
    }
    sheetOpen = true;
    scrim.classList.add('open');
    sheet.setAttribute('aria-hidden', 'false');
    sheetSpring.setTarget(0, { damping: 1.0, response: 0.34 });
  }

  function closeSheet(velocity = 0) {
    sheetWidth = sheet.getBoundingClientRect().width || 520;
    sheetOpen = false;
    state.selectedJobId = null;
    scrim.classList.remove('open');
    sheet.setAttribute('aria-hidden', 'true');
    sheetSpring.setTarget(sheetWidth + 48, { damping: 1.0, response: 0.32, velocity });
    renderJobs();
  }

  scrim.addEventListener('click', () => closeSheet());
  document.getElementById('btnCloseDetail').addEventListener('click', () => closeSheet());
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && sheetOpen) closeSheet();
  });

  // 1:1 Pointer drag to dismiss sheet rightwards with rubber-banding & momentum projection
  let dragState = null;
  sheetGrab.addEventListener('pointerdown', (e) => {
    if (e.target.closest('button')) return;
    sheetGrab.setPointerCapture(e.pointerId);
    sheetWidth = sheet.getBoundingClientRect().width || 520;
    const currentOffset = sheetSpring.get();
    dragState = {
      id: e.pointerId,
      startX: e.clientX,
      baseOffset: currentOffset,
      history: [{ x: e.clientX, t: performance.now() }],
    };
  });
  sheetGrab.addEventListener('pointermove', (e) => {
    if (!dragState || e.pointerId !== dragState.id) return;
    const dx = e.clientX - dragState.startX;
    let next = dragState.baseOffset + dx;
    if (next < 0) {
      // Progressive rubber-band resistance when pulled past left boundary
      next = -rubberband(-next, sheetWidth, 0.45);
    }
    dragState.history.push({ x: e.clientX, t: performance.now() });
    if (dragState.history.length > 5) dragState.history.shift();
    sheetSpring.jump(next);
  });
  const endDrag = (e) => {
    if (!dragState || e.pointerId !== dragState.id) return;
    const hist = dragState.history;
    const first = hist[0];
    const last = hist[hist.length - 1];
    let velocity = 0;
    if (first && last && last.t > first.t) {
      velocity = ((last.x - first.x) / (last.t - first.t)) * 1000;
    }
    const currentX = sheetSpring.get();
    const projected = currentX + projectMomentum(velocity);
    dragState = null;

    if (projected > sheetWidth * 0.36) {
      closeSheet(Math.max(0, velocity));
    } else {
      sheetSpring.setTarget(0, { damping: 0.9, response: 0.32, velocity });
    }
  };
  sheetGrab.addEventListener('pointerup', endDrag);
  sheetGrab.addEventListener('pointercancel', endDrag);

  function formatCountdown(isoUtc, status) {
    if (!['waiting', 'pending'].includes(status)) return '—';
    const target = Date.parse(isoUtc);
    if (!Number.isFinite(target)) return isoUtc;
    const diff = target - Date.now();
    if (diff <= 0) return 'due now';
    const totalSec = Math.floor(diff / 1000);
    const h = Math.floor(totalSec / 3600);
    const m = Math.floor((totalSec % 3600) / 60);
    const s = totalSec % 60;
    if (h > 0) return h + 'h ' + m + 'm';
    if (m > 0) return m + 'm ' + s + 's';
    return s + 's';
  }

  async function api(path, options) {
    const res = await fetch(path, {
      headers: { 'Content-Type': 'application/json' },
      ...options,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || ('HTTP ' + res.status));
    return data;
  }

  function formatRunners(runners) {
    if (!runners || !runners.length) {
      return '<span class="status-inline muted"><span class="dot"></span>registered</span>';
    }
    return runners.map((r) =>
      '<span class="status-inline" title="' + esc(r.taskPreview || r.lastSeenAt) + '">' +
        '<span class="dot ' + dotColor(r.state) + '"></span>' +
        esc(r.appLabel + ' · ' + r.state) +
      '</span>'
    ).join(' &nbsp; ');
  }

  function renderCheckpoint(ckpt, container) {
    if (!ckpt) {
      container.innerHTML = '<div class="muted" style="font-size:0.75rem;">No checkpoint saved.</div>';
      return;
    }
    const done = (ckpt.completed_steps || []).map((s) => '<li><span class="muted">✓</span><span>' + esc(s) + '</span></li>').join('');
    const rem = (ckpt.remaining_steps || []).map((s) => '<li><span class="muted">○</span><span>' + esc(s) + '</span></li>').join('');
    container.innerHTML =
      '<div style="font-weight:500;">' + esc(ckpt.goal) + '</div>' +
      (done || rem ? '<ul class="steps">' + done + rem + '</ul>' : '');
  }

  function renderOverviewProjects(projects) {
    const wrap = document.getElementById('overviewProjectsWrap');
    const list = projects || [];
    if (!list.length) {
      wrap.innerHTML = '<div class="empty">No active workspaces detected.</div>';
      return;
    }
    const rows = list.map((p) => {
      const gitLabel = !p.exists ? 'missing' : (p.isGit ? (p.branch || 'git') : '—');
      return '<tr>' +
        '<td><div style="font-weight:500;">' + esc(p.name) + '</div><div class="path">' + esc(p.path) + '</div></td>' +
        '<td>' + formatRunners(p.runners) + '</td>' +
        '<td class="mono muted">' + esc(gitLabel) + '</td>' +
      '</tr>';
    }).join('');
    wrap.innerHTML = '<table><thead><tr><th>Project</th><th>Running In</th><th>Branch</th></tr></thead><tbody>' + rows + '</tbody></table>';
  }

  function renderAppsTab() {
    const wrap = document.getElementById('appsList');
    if (!state.connections.length) {
      wrap.innerHTML = '<div class="empty">Loading apps…</div>';
      return;
    }
    wrap.innerHTML = state.connections.map((c) => {
      const isConn = c.global.status === 'connected';
      const isPartial = c.global.status === 'partial';
      const acct = c.account || {};
      const fp = acct.accountFingerprint ? ' #' + esc(acct.accountFingerprint) : '';
      const mode = [c.ideInstalled ? 'IDE' : null, c.cliInstalled ? 'CLI' : null].filter(Boolean).join(' + ') || 'Not installed';

      const filesHtml = (c.global.files || []).map((f) =>
        '<div class="cfg-file">' +
          '<div><div>' + esc(f.label) + '</div><div class="path">' + esc(f.filePath) + '</div></div>' +
          '<span class="mono ' + (f.connected ? '' : 'muted') + '">' + (f.connected ? 'linked' : '—') + '</span>' +
        '</div>'
      ).join('');

      return '<div class="app-row">' +
        '<div class="app-row-top">' +
          '<div>' +
            '<div class="app-title"><span class="dot ' + dotColor(c.global.status) + '"></span>' + esc(c.displayName) + ' <span class="muted mono" style="font-weight:400;">' + esc(mode) + '</span></div>' +
            '<div class="app-meta">' + esc(acct.accountLabel || 'Not signed in') + fp + '</div>' +
          '</div>' +
          '<div class="row-actions">' +
            '<button class="' + (isConn ? '' : 'primary') + ' small" data-conn-act="connect" data-agent="' + esc(c.agent) + '">' + (isConn ? 'Re-sync' : (isPartial ? 'Repair' : 'Connect')) + '</button>' +
            ((isConn || isPartial) ? '<button class="danger-text small" data-conn-act="disconnect" data-agent="' + esc(c.agent) + '">Disconnect</button>' : '') +
          '</div>' +
        '</div>' +
        '<details class="cfg-details"><summary>Config files</summary><div class="cfg-files">' + filesHtml + '</div></details>' +
      '</div>';
    }).join('');

    wrap.querySelectorAll('button[data-conn-act]').forEach((btn) => {
      btn.addEventListener('click', () => handleAppConnect(btn.dataset.agent, btn.dataset.connAct, btn));
    });
  }

  async function handleAppConnect(agents, action, btn, scope = 'global', projectPath) {
    if (btn) btn.disabled = true;
    try {
      const endpoint = action === 'disconnect' ? '/api/connections/disconnect' : '/api/connections/connect';
      await api(endpoint, {
        method: 'POST',
        body: JSON.stringify({ agents, scope, projectPath }),
      });
      showToast((action === 'disconnect' ? 'Disconnected ' : 'Connected ') + (Array.isArray(agents) ? agents.join(', ') : agents));
      await refreshAll();
      if (scope === 'project') await loadProjects();
    } catch (err) {
      showToast(err.message, true);
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  function renderJobs() {
    const wrap = document.getElementById('jobsContainer');
    const jobs = state.jobs;
    document.getElementById('jobCount').textContent = String(jobs.length);
    document.getElementById('navJobsCount').textContent = String(jobs.length);

    if (!jobs.length) {
      wrap.innerHTML = '<div class="empty">No jobs yet. Use <strong>Run Self-Test</strong> in the sidebar to verify end-to-end auto-resume.</div>';
      return;
    }
    const rows = jobs.map((j) => {
      const selected = j.id === state.selectedJobId ? ' selected' : '';
      const canPause = ['waiting', 'pending'].includes(j.status);
      const canResume = ['waiting', 'pending', 'paused_user', 'paused_circuit_breaker', 'failed_verification'].includes(j.status);
      const canForce = j.status === 'aborted_manual_edit';
      const canCancel = ['waiting', 'pending', 'paused_user', 'aborted_manual_edit'].includes(j.status);
      return '<tr class="selectable' + selected + '" data-id="' + esc(j.id) + '">' +
        '<td><div class="mono">' + esc(j.id) + '</div><div class="path">' + esc(j.repo_path) + '</div></td>' +
        '<td class="mono muted">' + esc(j.agent) + '</td>' +
        '<td><span class="status-inline"><span class="dot ' + dotColor(j.status) + '"></span>' + esc(j.status) + '</span></td>' +
        '<td class="mono muted"><span class="countdown" data-target="' + esc(j.resume_at_utc) + '" data-status="' + esc(j.status) + '">' + esc(formatCountdown(j.resume_at_utc, j.status)) + '</span></td>' +
        '<td><div class="row-actions" onclick="event.stopPropagation()">' +
          (canPause ? '<button class="small" data-act="pause" data-id="' + esc(j.id) + '">Pause</button>' : '') +
          (canResume ? '<button class="small primary" data-act="resume" data-id="' + esc(j.id) + '">Resume</button>' : '') +
          (canForce ? '<button class="small primary" data-act="force" data-id="' + esc(j.id) + '">Force</button>' : '') +
          (canCancel ? '<button class="small danger-text" data-act="cancel" data-id="' + esc(j.id) + '">Cancel</button>' : '') +
        '</div></td>' +
      '</tr>';
    }).join('');
    wrap.innerHTML = '<table><thead><tr><th>Job</th><th>Agent</th><th>Status</th><th>Reset</th><th></th></tr></thead><tbody>' + rows + '</tbody></table>';

    wrap.querySelectorAll('tr.selectable').forEach((tr) => {
      tr.addEventListener('click', () => loadJobDetail(tr.dataset.id));
    });
    wrap.querySelectorAll('button[data-act]').forEach((btn) => {
      btn.addEventListener('click', () => handleJobAction(btn.dataset.id, btn.dataset.act, btn));
    });
  }

  async function handleJobAction(id, act, btn) {
    btn.disabled = true;
    try {
      if (act === 'pause') {
        await api('/api/jobs/' + encodeURIComponent(id) + '/pause', { method: 'POST' });
        showToast('Paused ' + id);
      } else if (act === 'cancel') {
        await api('/api/jobs/' + encodeURIComponent(id) + '/cancel', { method: 'POST' });
        showToast('Cancelled ' + id);
      } else {
        const res = await api('/api/jobs/' + encodeURIComponent(id) + '/resume', {
          method: 'POST',
          body: JSON.stringify({ force: act === 'force' }),
        });
        showToast(id + ' → ' + (res.job?.status || 'done'));
      }
      await refreshAll();
      if (state.selectedJobId === id) await loadJobDetail(id);
    } catch (err) {
      showToast(err.message, true);
    } finally {
      btn.disabled = false;
    }
  }

  async function loadJobDetail(id) {
    state.selectedJobId = id;
    renderJobs();
    document.getElementById('detailJobId').textContent = id;
    openSheet();
    try {
      const data = await api('/api/jobs/' + encodeURIComponent(id));
      const j = data.job;
      document.getElementById('detailSummary').innerHTML =
        '<div class="kv-item"><span class="muted">Status</span><span class="mono">' + esc(j.status) + '</span></div>' +
        '<div class="kv-item"><span class="muted">Branch</span><span class="mono">' + esc(j.branch_name || '—') + '</span></div>' +
        '<div class="kv-item"><span class="muted">Repo</span><span class="mono">' + esc(j.repo_path) + '</span></div>' +
        (j.last_error ? '<div class="kv-item"><span class="muted">Last error</span><span class="mono" style="color:#fca5a5;">' + esc(j.last_error) + '</span></div>' : '') +
        (j.diff_summary ? '<div class="kv-item"><span class="muted">Diff</span><span class="mono">' + esc(j.diff_summary.split('\\n')[0]) + '</span></div>' : '');
      renderCheckpoint(data.checkpoint, document.getElementById('detailSteps'));
      const lines = [];
      for (const a of (data.auditLogs || [])) {
        lines.push('[' + a.created_at + '] ' + a.event + ': ' + a.message);
      }
      for (const r of (data.runs || [])) {
        if (r.logTail) lines.push('\\n--- Run #' + r.attempt + ' (' + r.status + ') ---\\n' + r.logTail);
      }
      document.getElementById('detailLogs').textContent = lines.length ? lines.join('\\n') : 'No logs yet.';
    } catch (err) {
      showToast(err.message, true);
    }
  }

  function renderNotificationLogs() {
    const wrap = document.getElementById('notifLogsContainer');
    const logs = state.notificationLogs || [];
    if (!logs.length) {
      wrap.innerHTML = '<div class="empty">No alerts sent yet.</div>';
      return;
    }
    const rows = logs.map((n) =>
      '<tr>' +
        '<td class="mono muted">' + esc(n.created_at.slice(0, 19).replace('T', ' ')) + '</td>' +
        '<td class="mono">' + esc(n.channel) + '</td>' +
        '<td>' + esc(n.title) + (n.error ? '<div class="path" style="color:#fca5a5;">' + esc(n.error) + '</div>' : '') + '</td>' +
        '<td><span class="status-inline"><span class="dot ' + (n.ok ? 'green' : 'red') + '"></span>' + (n.ok ? 'sent' : 'failed') + '</span></td>' +
      '</tr>'
    ).join('');
    wrap.innerHTML = '<table><thead><tr><th>Time</th><th>Channel</th><th>Title</th><th>Result</th></tr></thead><tbody>' + rows + '</tbody></table>';
  }

  async function loadProjects() {
    try {
      const data = await api('/api/projects');
      state.projects = data.projects || [];
      document.getElementById('navProjectsCount').textContent = String(state.projects.length);
      document.getElementById('statProjects').textContent = String(state.projects.length);
      const wrap = document.getElementById('projectsContainer');
      if (!state.projects.length) {
        wrap.innerHTML = '<div class="empty">No projects found.</div>';
        return;
      }
      const rows = state.projects.map((p) => {
        const gitLabel = !p.exists ? 'missing' : (p.isGit ? (p.branch || 'git') + ' (' + p.dirtyCount + ')' : '—');
        const states = p.agentStates || {};
        const anyProjConn = Object.values(states).some((s) => s === 'connected' || s === 'partial');
        const ckpt = p.checkpoint ? esc(p.checkpoint.goal) : '<span class="muted">—</span>';
        return '<tr>' +
          '<td><div style="font-weight:500;">' + esc(p.name) + '</div><div class="path">' + esc(p.path) + '</div></td>' +
          '<td>' + formatRunners(p.runners) + '</td>' +
          '<td class="mono muted">' + esc(gitLabel) + '</td>' +
          '<td style="font-size:0.75rem;">' + ckpt + '</td>' +
          '<td><div class="row-actions">' +
            (p.exists ? '<button class="small" data-proj-act="connect" data-path="' + esc(p.path) + '">Connect</button>' : '') +
            (anyProjConn ? '<button class="small danger-text" data-proj-act="disconnect" data-path="' + esc(p.path) + '">Disconnect</button>' : '') +
            (p.registered ? '<button class="ghost small" data-proj-act="remove" data-path="' + esc(p.path) + '">Remove</button>' : '') +
          '</div></td>' +
        '</tr>';
      }).join('');
      wrap.innerHTML = '<table><thead><tr><th>Project</th><th>Running In</th><th>Git</th><th>Checkpoint</th><th></th></tr></thead><tbody>' + rows + '</tbody></table>';

      wrap.querySelectorAll('button[data-proj-act]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const act = btn.dataset.projAct;
          const p = btn.dataset.path;
          if (act === 'remove') {
            await api('/api/projects', { method: 'DELETE', body: JSON.stringify({ path: p }) });
            showToast('Removed project');
            await loadProjects();
          } else {
            await handleAppConnect('all', act, btn, 'project', p);
          }
        });
      });
    } catch (err) {
      showToast(err.message, true);
    }
  }

  function toggleWaProviderFields() {
    const prov = document.getElementById('notifWaProvider').value;
    document.getElementById('waTwilioFields').style.display = prov === 'meta_cloud' ? 'none' : 'grid';
    document.getElementById('waMetaFields').style.display = prov === 'meta_cloud' ? 'grid' : 'none';
  }
  document.getElementById('notifWaProvider').addEventListener('change', toggleWaProviderFields);

  async function updateMobilePushPreview(phone, explicitTopic) {
    const previewEl = document.getElementById('mobilePushTopicPreview');
    const linkEl = document.getElementById('mobilePushAppLink');
    let topic = (explicitTopic || '').trim();
    if (!topic) {
      const digits = (phone || '').replace(/\D/g, '');
      if (digits && window.crypto?.subtle) {
        const bytes = new TextEncoder().encode('relaycode-mobile:' + digits);
        const digest = await window.crypto.subtle.digest('SHA-256', bytes);
        const hex = Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 12);
        topic = 'relaycode-' + hex;
      }
    }
    previewEl.value = topic || '';
    linkEl.href = topic ? 'https://ntfy.sh/' + encodeURIComponent(topic) : 'https://ntfy.sh';
  }
  document.getElementById('notifMobilePhone').addEventListener('input', (e) => {
    void updateMobilePushPreview(e.target.value, '');
  });
  document.getElementById('btnCopyMobileTopic').addEventListener('click', async () => {
    const val = document.getElementById('mobilePushTopicPreview').value.trim();
    if (!val) { showToast('Enter a mobile number first', true); return; }
    try {
      await navigator.clipboard.writeText(val);
      showToast('Copied channel: ' + val);
    } catch {
      showToast('Channel: ' + val);
    }
  });

  async function loadSettingsForm() {
    try {
      const data = await api('/api/settings');
      const cfg = data.config;
      const sec = data.secrets || {};

      const mp = cfg.notifications?.mobilePush || {};
      document.getElementById('notifMobileEnabled').checked = Boolean(mp.enabled);
      document.getElementById('notifMobilePhone').value = mp.phoneNumber || '';
      await updateMobilePushPreview(mp.phoneNumber || '', mp.topic || '');
      document.getElementById('descMobilePush').textContent = mp.phoneNumber
        ? 'Phone Alerts → ' + mp.phoneNumber + (mp.topic ? ' (' + mp.topic + ')' : '')
        : 'Instant mobile push · just enter your mobile number (no SID or API keys)';

      document.getElementById('notifDesktop').checked = Boolean(cfg.notifications?.desktop);
      document.getElementById('notifTgEnabled').checked = Boolean(cfg.notifications?.telegram?.enabled);
      document.getElementById('notifTgToken').value = '';
      document.getElementById('notifTgTokenHint').textContent = sec.telegramBotTokenSet ? 'Saved (' + cfg.notifications.telegram.botToken + ')' : '';
      document.getElementById('notifTgChatId').value = cfg.notifications?.telegram?.chatId || '';

      document.getElementById('notifDiscordEnabled').checked = Boolean(cfg.notifications?.discord?.enabled);
      document.getElementById('notifDiscordUrl').value = '';
      document.getElementById('notifDiscordHint').textContent = sec.discordWebhookSet ? 'Saved (' + cfg.notifications.discord.webhookUrl + ')' : '';

      document.getElementById('notifWebhookEnabled').checked = Boolean(cfg.notifications?.webhook?.enabled);
      document.getElementById('notifWebhookUrl').value = '';
      document.getElementById('notifWebhookHint').textContent = sec.webhookUrlSet ? 'Saved (' + cfg.notifications.webhook.url + ')' : '';
      const hdrs = cfg.notifications?.webhook?.headers;
      document.getElementById('notifWebhookHeaders').value = hdrs && Object.keys(hdrs).length ? JSON.stringify(hdrs) : '';

      document.getElementById('notifSmsEnabled').checked = Boolean(cfg.notifications?.sms?.enabled);
      document.getElementById('notifSmsTo').value = cfg.notifications?.sms?.toNumber || '';
      document.getElementById('notifSmsFrom').value = cfg.notifications?.sms?.fromNumber || '';
      document.getElementById('notifSmsSid').value = cfg.notifications?.sms?.accountSid || '';
      document.getElementById('notifSmsToken').value = '';
      document.getElementById('notifSmsTokenHint').textContent = sec.smsAuthTokenSet ? 'Saved (' + cfg.notifications.sms.authToken + ')' : '';
      document.getElementById('descSms').textContent = cfg.notifications?.sms?.toNumber
        ? 'Twilio SMS → ' + cfg.notifications.sms.toNumber
        : 'Twilio text message alerts';

      const wa = cfg.notifications?.whatsapp || {};
      document.getElementById('notifWaEnabled').checked = Boolean(wa.enabled);
      document.getElementById('notifWaProvider').value = wa.provider === 'meta_cloud' ? 'meta_cloud' : 'twilio';
      document.getElementById('notifWaTo').value = wa.toNumber || '';
      document.getElementById('notifWaFrom').value = wa.fromNumber || '';
      document.getElementById('notifWaSid').value = wa.accountSid || '';
      document.getElementById('notifWaToken').value = '';
      document.getElementById('notifWaTokenHint').textContent = sec.whatsappAuthTokenSet ? 'Saved (' + wa.authToken + ')' : '';
      document.getElementById('notifWaPhoneId').value = wa.phoneNumberId || '';
      document.getElementById('notifWaAccessToken').value = '';
      document.getElementById('notifWaAccessHint').textContent = sec.whatsappAccessTokenSet ? 'Saved (' + wa.accessToken + ')' : '';
      document.getElementById('descWa').textContent = wa.toNumber
        ? (wa.provider === 'meta_cloud' ? 'Meta Cloud → ' : 'Twilio WhatsApp → ') + wa.toNumber
        : 'Twilio WhatsApp or Meta Cloud API';
      toggleWaProviderFields();

      document.getElementById('cfgAutoStart').checked = Boolean(cfg.daemon?.autoStart);
      document.getElementById('cfgAccountSwitch').checked = cfg.resumeOnAccountSwitch !== false;
      document.getElementById('cfgHeartbeat').value = cfg.heartbeatSeconds;
      document.getElementById('cfgBuffer').value = cfg.safetyBufferSeconds;
      document.getElementById('cfgMaxRuntime').value = cfg.maxRuntimeMinutes;
      document.getElementById('cfgMaxTurns').value = cfg.maxTurns;
      document.getElementById('cfgMaxErrors').value = cfg.maxConsecutiveErrors;
      document.getElementById('cfgMaxRequeues').value = cfg.maxRequeues;
      document.getElementById('cfgBackoff').value = (cfg.fallbackBackoffMinutes || [30, 60, 120]).join(', ');

      document.getElementById('serviceDot').className = 'dot ' + (data.serviceInstalled ? 'green' : '');
      document.getElementById('serviceLabel').textContent = data.serviceInstalled ? 'installed' : 'not installed';

      const doc = data.doctor || {};
      document.getElementById('doctorBox').innerHTML =
        '<div class="kv-list">' +
          '<div class="kv-item"><span class="muted">Node</span><span class="mono">' + esc(doc.nodeVersion) + ' (' + esc(doc.platform) + ')</span></div>' +
          '<div class="kv-item"><span class="muted">Git</span><span class="mono">' + esc(doc.gitInstalled ? doc.gitVersion : 'MISSING') + '</span></div>' +
          '<div class="kv-item"><span class="muted">CLI</span><span class="mono">' + esc(doc.relaycodeOnPath || 'local dist/index.js') + '</span></div>' +
          '<div class="kv-item"><span class="muted">Database</span><span class="mono">' + esc(doc.dbPath) + '</span></div>' +
          '<div class="kv-item"><span class="muted">Config</span><span class="mono">' + esc(doc.configPath) + '</span></div>' +
        '</div>';
    } catch (err) {
      showToast(err.message, true);
    }
  }

  async function refreshAll() {
    try {
      const data = await api('/api/overview');
      state.homePath = data.home || '—';
      state.jobs = data.jobs || [];
      state.connections = data.connections || [];
      state.notificationLogs = data.notificationLogs || [];
      state.daemonRunning = Boolean(data.daemon?.running);

      if (state.activeTab === 'overview') {
        document.getElementById('pageSub').textContent = state.homePath;
      }
      const dotCls = 'dot ' + (state.daemonRunning ? 'green' : '');
      document.getElementById('daemonDot').className = dotCls;
      document.getElementById('footerDaemonDot').className = dotCls;
      document.getElementById('daemonLabel').textContent = state.daemonRunning
        ? ('Running · ' + data.daemon.pid)
        : 'Stopped';

      const toggleBtn = document.getElementById('btnDaemonToggle');
      toggleBtn.textContent = state.daemonRunning ? 'Stop Daemon' : 'Start Daemon';
      toggleBtn.className = state.daemonRunning ? 'full small' : 'primary full small';

      const connCount = data.counts?.connectedGlobal ?? 0;
      const instCount = data.counts?.installedApps ?? 3;
      const totalApps = state.connections.length || 3;
      document.getElementById('statConnected').textContent = connCount + '/' + totalApps;
      document.getElementById('navAppsCount').textContent = connCount + '/' + totalApps;
      document.getElementById('statProjects').textContent = String(data.counts?.projects ?? 0);
      document.getElementById('navProjectsCount').textContent = String(data.counts?.projects ?? 0);
      document.getElementById('statWaiting').textContent = String(data.counts?.waiting ?? 0);
      document.getElementById('statCompleted').textContent = String(data.counts?.completed ?? 0);

      document.getElementById('btnQuickConnect').style.display =
        connCount < instCount ? 'inline-block' : 'none';

      const n = data.notifications || {};
      const enabledCount = [
        n.desktop,
        n.sms?.enabled,
        n.whatsapp?.enabled,
        n.telegram?.enabled,
        n.discord?.enabled,
        n.webhook?.enabled,
      ].filter(Boolean).length;
      document.getElementById('navNotifCount').textContent = String(enabledCount);

      const alertBadgeCount = (data.counts?.waiting ?? 0) + (data.counts?.running ?? 0) + (data.counts?.attention ?? 0);
      document.title = alertBadgeCount > 0
        ? '(' + alertBadgeCount + ') RelayCode Control Center'
        : 'RelayCode Control Center';

      const auditText = (data.auditLogs || [])
        .map((a) => '[' + a.created_at.slice(0, 19).replace('T', ' ') + '] ' + a.event + ': ' + a.message)
        .join('\\n');
      document.getElementById('auditLogBox').textContent = auditText || 'No audit events yet.';

      renderOverviewProjects(data.activeProjects || []);
      renderAppsTab();
      renderJobs();
      renderNotificationLogs();
    } catch (err) {
      showToast('Refresh failed: ' + err.message, true);
    }
  }

  document.getElementById('btnRefresh').addEventListener('click', () => {
    void refreshAll();
    if (state.activeTab === 'projects') void loadProjects();
    if (state.activeTab === 'notifications' || state.activeTab === 'settings') void loadSettingsForm();
  });

  document.getElementById('btnQuickConnect').addEventListener('click', (e) =>
    handleAppConnect('installed', 'connect', e.currentTarget, 'global')
  );
  document.getElementById('btnConnectAllInstalled').addEventListener('click', (e) =>
    handleAppConnect('installed', 'connect', e.currentTarget, 'global')
  );
  document.getElementById('btnDisconnectAllGlobal').addEventListener('click', (e) =>
    handleAppConnect('all', 'disconnect', e.currentTarget, 'global')
  );
  document.getElementById('btnRefreshAuth').addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    try {
      const data = await api('/api/connections?refresh=1');
      state.connections = data.connections || [];
      renderAppsTab();
      showToast('Accounts refreshed');
    } catch (err) {
      showToast(err.message, true);
    } finally {
      btn.disabled = false;
    }
  });

  document.getElementById('btnAddProject').addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    const p = document.getElementById('inputProjectPath').value.trim();
    const connectProject = document.getElementById('chkConnectProjectOnAdd').checked;
    if (!p) { showToast('Enter a project path', true); return; }
    btn.disabled = true;
    try {
      await api('/api/projects', { method: 'POST', body: JSON.stringify({ path: p, connectProject }) });
      document.getElementById('inputProjectPath').value = '';
      showToast('Project added');
      await loadProjects();
    } catch (err) {
      showToast(err.message, true);
    } finally {
      btn.disabled = false;
    }
  });
  document.getElementById('btnReloadProjects').addEventListener('click', loadProjects);

  document.getElementById('btnSaveNotifications').addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    try {
      let parsedHeaders = {};
      const rawHeaders = document.getElementById('notifWebhookHeaders').value.trim();
      if (rawHeaders) {
        try { parsedHeaders = JSON.parse(rawHeaders); }
        catch { throw new Error('Webhook headers must be valid JSON'); }
      }
      await api('/api/settings', {
        method: 'PUT',
        body: JSON.stringify({
          notifications: {
            desktop: document.getElementById('notifDesktop').checked,
            mobilePush: {
              enabled: document.getElementById('notifMobileEnabled').checked,
              phoneNumber: document.getElementById('notifMobilePhone').value.trim(),
              serverUrl: 'https://ntfy.sh',
            },
            telegram: {
              enabled: document.getElementById('notifTgEnabled').checked,
              botToken: document.getElementById('notifTgToken').value.trim() || '__KEEP__',
              chatId: document.getElementById('notifTgChatId').value.trim(),
            },
            discord: {
              enabled: document.getElementById('notifDiscordEnabled').checked,
              webhookUrl: document.getElementById('notifDiscordUrl').value.trim() || '__KEEP__',
            },
            webhook: {
              enabled: document.getElementById('notifWebhookEnabled').checked,
              url: document.getElementById('notifWebhookUrl').value.trim() || '__KEEP__',
              headers: parsedHeaders,
            },
            sms: {
              enabled: document.getElementById('notifSmsEnabled').checked,
              provider: 'twilio',
              toNumber: document.getElementById('notifSmsTo').value.trim(),
              fromNumber: document.getElementById('notifSmsFrom').value.trim(),
              accountSid: document.getElementById('notifSmsSid').value.trim(),
              authToken: document.getElementById('notifSmsToken').value.trim() || '__KEEP__',
            },
            whatsapp: {
              enabled: document.getElementById('notifWaEnabled').checked,
              provider: document.getElementById('notifWaProvider').value,
              toNumber: document.getElementById('notifWaTo').value.trim(),
              fromNumber: document.getElementById('notifWaFrom').value.trim(),
              accountSid: document.getElementById('notifWaSid').value.trim(),
              authToken: document.getElementById('notifWaToken').value.trim() || '__KEEP__',
              phoneNumberId: document.getElementById('notifWaPhoneId').value.trim(),
              accessToken: document.getElementById('notifWaAccessToken').value.trim() || '__KEEP__',
            },
          },
        }),
      });
      showToast('Alert settings saved');
      await loadSettingsForm();
      await refreshAll();
    } catch (err) {
      showToast(err.message, true);
    } finally {
      btn.disabled = false;
    }
  });

  document.querySelectorAll('button[data-test-channel]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const channel = btn.dataset.testChannel;
      btn.disabled = true;
      try {
        const res = await api('/api/notifications/test', {
          method: 'POST',
          body: JSON.stringify({ channel }),
        });
        const item = (res.results || [])[0];
        if (item?.ok) showToast(channel + ' test sent');
        else showToast(channel + ' failed: ' + (item?.error || 'unknown'), true);
        await refreshAll();
      } catch (err) {
        showToast(err.message, true);
      } finally {
        btn.disabled = false;
      }
    });
  });

  document.getElementById('btnTestAllNotif').addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    try {
      const res = await api('/api/notifications/test', { method: 'POST', body: '{}' });
      const okCount = (res.results || []).filter((r) => r.ok).length;
      showToast('Sent ' + okCount + '/' + (res.results || []).length + ' alerts');
      await refreshAll();
    } catch (err) {
      showToast(err.message, true);
    } finally {
      btn.disabled = false;
    }
  });

  document.getElementById('btnSaveGuardrails').addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    try {
      const backoff = document.getElementById('cfgBackoff').value
        .split(',').map((s) => Number(s.trim())).filter((n) => Number.isFinite(n) && n > 0);
      await api('/api/settings', {
        method: 'PUT',
        body: JSON.stringify({
          daemon: { autoStart: document.getElementById('cfgAutoStart').checked },
          resumeOnAccountSwitch: document.getElementById('cfgAccountSwitch').checked,
          heartbeatSeconds: Number(document.getElementById('cfgHeartbeat').value),
          safetyBufferSeconds: Number(document.getElementById('cfgBuffer').value),
          maxRuntimeMinutes: Number(document.getElementById('cfgMaxRuntime').value),
          maxTurns: Number(document.getElementById('cfgMaxTurns').value),
          maxConsecutiveErrors: Number(document.getElementById('cfgMaxErrors').value),
          maxRequeues: Number(document.getElementById('cfgMaxRequeues').value),
          fallbackBackoffMinutes: backoff.length ? backoff : [30, 60, 120],
        }),
      });
      showToast('Settings saved');
      await loadSettingsForm();
    } catch (err) {
      showToast(err.message, true);
    } finally {
      btn.disabled = false;
    }
  });

  document.getElementById('btnInstallService').addEventListener('click', async (e) => {
    const btn = e.currentTarget; btn.disabled = true;
    try {
      const res = await api('/api/daemon/service', { method: 'POST', body: JSON.stringify({ action: 'install' }) });
      showToast(res.detail || 'Service installed');
      await loadSettingsForm();
    } catch (err) { showToast(err.message, true); } finally { btn.disabled = false; }
  });

  document.getElementById('btnUninstallService').addEventListener('click', async (e) => {
    const btn = e.currentTarget; btn.disabled = true;
    try {
      const res = await api('/api/daemon/service', { method: 'POST', body: JSON.stringify({ action: 'uninstall' }) });
      showToast(res.detail || 'Service removed');
      await loadSettingsForm();
    } catch (err) { showToast(err.message, true); } finally { btn.disabled = false; }
  });

  document.getElementById('btnDaemonToggle').addEventListener('click', async (e) => {
    const btn = e.currentTarget; btn.disabled = true;
    try {
      const action = state.daemonRunning ? 'stop' : 'start';
      await api('/api/daemon/' + action, { method: 'POST' });
      showToast('Daemon ' + action + ' requested');
      setTimeout(refreshAll, 600);
    } catch (err) { showToast(err.message, true); } finally { btn.disabled = false; }
  });

  document.getElementById('btnSelfTest').addEventListener('click', async (e) => {
    const btn = e.currentTarget; btn.disabled = true;
    const orig = btn.textContent;
    btn.textContent = 'Testing…';
    try {
      const res = await api('/api/diagnostics/self-test', { method: 'POST' });
      showToast(res.ok ? 'Self-test passed' : ('Self-test: ' + (res.job?.status || 'failed')), !res.ok);
      switchTab('overview');
      await refreshAll();
      if (res.job?.id) await loadJobDetail(res.job.id);
    } catch (err) {
      showToast('Self-test failed: ' + err.message, true);
    } finally {
      btn.textContent = orig; btn.disabled = false;
    }
  });

  setInterval(() => {
    document.querySelectorAll('.countdown').forEach((el) => {
      el.textContent = formatCountdown(el.dataset.target, el.dataset.status);
    });
  }, 1000);

  setInterval(() => {
    if (state.activeTab === 'overview' || state.activeTab === 'apps') {
      void refreshAll();
    }
  }, 4000);

  const initialActive = document.querySelector('.menu-btn.active');
  if (initialActive) positionNavPill(initialActive, true);
  void refreshAll();
})();
</script>
</body>
</html>
`;
}
