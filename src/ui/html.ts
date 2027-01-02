export function getDashboardHtml(): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<meta name="color-scheme" content="dark" />
<title>RelayCode Control Center</title>
<link rel="icon" type="image/svg+xml" href="/favicon.svg" />
<style>
  :root {
    --bg: #09090b;
    --surface: #111114;
    --surface-hover: #17171c;
    --surface-elevated: #1c1c22;
    --recessed: #050507;
    --border: #222228;
    --border-strong: #32323b;
    --border-focus: #ffffff;
    --text: #ffffff;
    --text-secondary: #d4d4d8;
    --muted: #a1a1aa;
    --subtle: #71717a;
    --accent: #22c55e;
    --accent-text: #4ade80;
    --accent-surface: rgba(34, 197, 94, 0.12);
    --accent-border: rgba(34, 197, 94, 0.34);
    --danger-text: #ffffff;
    --danger-border: rgba(255, 255, 255, 0.36);
    --danger-surface: #1c1c22;
    --radius-sm: 6px;
    --radius-md: 10px;
    --radius-lg: 14px;
    --mono: "JetBrains Mono", "Cascadia Code", "SF Mono", SFMono-Regular, Menlo, Consolas, ui-monospace, monospace;
    --sans: "Inter", "Segoe UI Variable Text", "Segoe UI", -apple-system, BlinkMacSystemFont, system-ui, sans-serif;
  }

  *, *::before, *::after { box-sizing: border-box; }
  html { font: 100%/1.5 var(--sans); background: var(--bg); color: var(--text); }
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

  :focus-visible {
    outline: 2px solid var(--border-focus);
    outline-offset: 2px;
  }

  code {
    font-family: var(--mono);
    font-size: 0.82em;
    background: var(--surface-elevated);
    border: 1px solid var(--border);
    color: var(--text);
    padding: 0.12em 0.42em;
    border-radius: 5px;
  }

  .app-shell {
    display: flex;
    min-height: 100dvh;
    background: var(--bg);
    transform-origin: center top;
  }

  /* =========================================================================
     SIDEBAR NAVIGATION RAIL
     ========================================================================= */
  aside.sidebar {
    width: 15.5rem;
    flex-shrink: 0;
    background: var(--recessed);
    border-right: 1px solid var(--border);
    padding: 1.125rem 0.875rem;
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
    gap: 0.5rem;
    padding: 0.25rem 0.375rem 1rem;
    border-bottom: 1px solid var(--border);
    margin-bottom: 0.875rem;
  }
  .brand-left {
    display: inline-flex;
    align-items: center;
    gap: 0.625rem;
  }
  .brand-mark {
    width: 1.875rem;
    height: 1.875rem;
    border-radius: 8px;
    background: var(--surface-elevated);
    border: 1px solid var(--border-strong);
    display: grid;
    place-items: center;
    flex-shrink: 0;
  }
  .brand-name {
    font-size: 0.9375rem;
    font-weight: 600;
    letter-spacing: -0.02em;
    color: var(--text);
    line-height: 1.1;
  }
  .brand-ver {
    font-family: var(--mono);
    font-size: 0.65rem;
    color: var(--muted);
    margin-top: 0.125rem;
  }

  .status-dot {
    width: 0.45rem;
    height: 0.45rem;
    border-radius: 50%;
    display: inline-block;
    background: var(--subtle);
    flex-shrink: 0;
  }
  .status-dot.live { background: var(--accent); }
  .status-dot.warn { background: var(--text); }
  .status-dot.err { background: #ffffff; }

  nav.menu {
    position: relative;
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
  }
  .nav-pill {
    position: absolute;
    left: 0;
    right: 0;
    top: 0;
    height: 2.375rem;
    border-radius: 8px;
    background: var(--surface-elevated);
    border: 1px solid var(--accent-border);
    box-shadow: inset 2.5px 0 0 var(--accent);
    pointer-events: none;
    opacity: 0;
    will-change: transform, opacity;
  }
  .menu-btn {
    position: relative;
    z-index: 1;
    width: 100%;
    min-height: 2.375rem;
    background: transparent;
    border: 1px solid transparent;
    color: var(--muted);
    font-family: var(--sans);
    font-size: 0.8125rem;
    font-weight: 500;
    padding: 0.5rem 0.75rem;
    border-radius: 8px;
    cursor: pointer;
    display: flex;
    align-items: center;
    justify-content: space-between;
    text-align: left;
    transition: color 140ms ease, transform 90ms ease;
    touch-action: manipulation;
    -webkit-tap-highlight-color: transparent;
  }
  .menu-btn:hover { color: var(--text); }
  .menu-btn:active { transform: scale(0.98); }
  .menu-btn.active { color: var(--text); font-weight: 600; }
  .menu-btn-left {
    display: inline-flex;
    align-items: center;
    gap: 0.625rem;
  }
  .menu-btn svg {
    width: 0.95rem;
    height: 0.95rem;
    flex-shrink: 0;
    opacity: 0.78;
  }
  .menu-btn.active svg { opacity: 1; color: var(--accent-text); }
  .menu-count {
    font-family: var(--mono);
    font-size: 0.6875rem;
    padding: 0.08rem 0.42rem;
    border-radius: 999px;
    background: var(--surface);
    border: 1px solid var(--border);
    color: var(--muted);
    font-variant-numeric: tabular-nums;
  }
  .menu-btn.active .menu-count {
    color: var(--accent-text);
    border-color: var(--accent-border);
    background: var(--accent-surface);
  }
  #btnOpenSupport svg { color: var(--accent-text); }

  .sidebar-footer {
    margin-top: auto;
    padding: 0.875rem;
    border-radius: var(--radius-md);
    background: var(--surface);
    border: 1px solid var(--border);
    display: flex;
    flex-direction: column;
    gap: 0.55rem;
  }
  .daemon-meta {
    font-family: var(--mono);
    font-size: 0.6875rem;
    color: var(--text-secondary);
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
  }
  .daemon-meta-left {
    display: inline-flex;
    align-items: center;
    gap: 0.45rem;
    min-width: 0;
  }

  /* =========================================================================
     MAIN SHELL & TOP BAR
     ========================================================================= */
  main.content {
    flex: 1;
    min-width: 0;
    padding-bottom: 4rem;
    background: var(--bg);
  }
  .sticky-bar {
    position: sticky;
    top: 0;
    z-index: 15;
    background: var(--bg);
    border-bottom: 1px solid var(--border);
    padding: 1rem 2rem;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 1rem;
  }
  .sticky-bar.scrolled {
    background: var(--recessed);
    border-bottom-color: var(--border-strong);
  }
  .page-title {
    margin: 0;
    font-size: 1.375rem;
    font-weight: 600;
    line-height: 1.15;
    letter-spacing: -0.025em;
    color: var(--text);
  }
  .page-sub {
    margin: 0.25rem 0 0;
    font-size: 0.75rem;
    color: var(--muted);
    font-family: var(--mono);
    overflow-wrap: anywhere;
  }
  .pane-wrap {
    padding: 1.5rem 2rem 0;
    max-width: 72rem;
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

  /* =========================================================================
     TACTILE SOLID BUTTONS (DARK & WHITE HIGH-CONTRAST)
     ========================================================================= */
  button, .btn-link {
    font-family: var(--sans);
    font-size: 0.8125rem;
    font-weight: 500;
    border: 1px solid var(--border-strong);
    background: var(--surface-elevated);
    color: var(--text);
    min-height: 2.125rem;
    padding: 0.4375rem 0.875rem;
    border-radius: 8px;
    cursor: pointer;
    white-space: nowrap;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 0.42rem;
    text-decoration: none;
    touch-action: manipulation;
    transition: background 140ms ease, border-color 140ms ease, color 140ms ease, transform 90ms ease;
    -webkit-tap-highlight-color: transparent;
  }
  button:hover:not(:disabled), .btn-link:hover {
    background: #27272f;
    border-color: #52525e;
  }
  button:active:not(:disabled), .btn-link:active { transform: scale(0.98); }
  button:disabled { opacity: 0.42; cursor: not-allowed; }

  button.primary {
    background: #ffffff;
    border-color: #ffffff;
    color: #09090b;
    font-weight: 600;
  }
  button.primary:hover:not(:disabled) {
    background: #e4e4e7;
    border-color: #e4e4e7;
    color: #09090b;
  }
  button.ghost {
    border-color: transparent;
    background: transparent;
    color: var(--muted);
  }
  button.ghost:hover:not(:disabled) {
    color: var(--text);
    background: var(--surface-elevated);
    border-color: var(--border);
  }
  button.danger-text {
    background: transparent;
    border-color: var(--border);
    color: var(--muted);
  }
  button.danger-text:hover:not(:disabled) {
    color: var(--text);
    border-color: var(--border-strong);
    background: var(--surface-elevated);
  }
  button.small, .btn-link.small {
    min-height: 1.875rem;
    padding: 0.25rem 0.65rem;
    font-size: 0.75rem;
    border-radius: 6px;
  }
  button.full { width: 100%; }
  .row-actions { display: flex; gap: 0.45rem; align-items: center; flex-wrap: wrap; }

  /* =========================================================================
     KPI METRIC CARDS (4-COLUMN MONOCHROME ARCHITECTURAL GRID)
     ========================================================================= */
  .kpi-grid {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 0.875rem;
    margin-bottom: 1.25rem;
  }
  .kpi-card {
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: var(--radius-md);
    padding: 1rem 1.125rem;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    gap: 0.625rem;
    transition: border-color 150ms ease, background 150ms ease;
  }
  .kpi-card:hover {
    border-color: var(--accent-border);
    background: var(--surface-hover);
  }
  .kpi-card:hover .kpi-top svg { color: var(--accent-text); }
  .kpi-top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
    font-size: 0.75rem;
    font-weight: 500;
    color: var(--muted);
  }
  .kpi-top svg { width: 0.95rem; height: 0.95rem; color: var(--muted); }
  .kpi-value-row {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 0.5rem;
    flex-wrap: wrap;
  }
  .kpi-num {
    font-family: var(--mono);
    font-size: 1.625rem;
    font-weight: 600;
    line-height: 1;
    letter-spacing: -0.03em;
    color: var(--text);
    font-variant-numeric: tabular-nums;
  }
  .kpi-sub {
    font-size: 0.71875rem;
    color: var(--muted);
    font-family: var(--mono);
  }
  .link-btn {
    background: #ffffff;
    color: #09090b;
    border-color: #ffffff;
    font-weight: 600;
    font-size: 0.71875rem;
    min-height: 1.625rem;
    padding: 0.15rem 0.55rem;
    border-radius: 6px;
  }
  .link-btn:hover { background: #e4e4e7; border-color: #e4e4e7; color: #09090b; }

  /* =========================================================================
     CARDS, HEADERS, FILTER CHIPS & TABLES
     ========================================================================= */
  .section {
    border: 1px solid var(--border);
    background: var(--surface);
    border-radius: var(--radius-md);
    margin-bottom: 1.25rem;
    overflow: hidden;
  }
  .section-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 0.875rem 1.125rem;
    border-bottom: 1px solid var(--border);
    gap: 0.75rem;
    flex-wrap: wrap;
  }
  .section-title {
    font-size: 0.875rem;
    font-weight: 600;
    letter-spacing: -0.01em;
    color: var(--text);
    display: inline-flex;
    align-items: center;
    gap: 0.5rem;
  }
  .section-body { padding: 1rem 1.125rem; }
  .section-body.flush { padding: 0; }

  .filter-bar {
    display: inline-flex;
    align-items: center;
    background: var(--recessed);
    border: 1px solid var(--border);
    border-radius: 8px;
    padding: 0.1875rem;
    gap: 0.1875rem;
    flex-wrap: wrap;
  }
  .filter-chip {
    min-height: 1.625rem;
    padding: 0.1875rem 0.625rem;
    font-size: 0.71875rem;
    font-weight: 500;
    border: 1px solid transparent;
    background: transparent;
    color: var(--muted);
    border-radius: 6px;
  }
  .filter-chip:hover { color: var(--text); background: transparent; border-color: transparent; }
  .filter-chip.active {
    background: #ffffff;
    color: #09090b;
    border-color: #ffffff;
    font-weight: 600;
  }

  .table-wrap { overflow-x: auto; }
  table {
    width: 100%;
    border-collapse: collapse;
    font-size: 0.8125rem;
    font-variant-numeric: tabular-nums;
  }
  th, td {
    text-align: left;
    padding: 0.75rem 1.125rem;
    border-bottom: 1px solid var(--border);
    vertical-align: middle;
  }
  th {
    font-size: 0.6875rem;
    font-weight: 600;
    color: var(--muted);
    text-transform: uppercase;
    letter-spacing: 0.05em;
    background: var(--recessed);
  }
  tr:last-child td { border-bottom: none; }
  tr.selectable {
    cursor: pointer;
    transition: background 120ms ease;
  }
  tr.selectable:hover td { background: var(--surface-hover); }
  tr.selected td { background: var(--surface-elevated); }

  .badge {
    display: inline-flex;
    align-items: center;
    gap: 0.4rem;
    font-family: var(--mono);
    font-size: 0.71875rem;
    padding: 0.2rem 0.55rem;
    border-radius: 999px;
    border: 1px solid var(--border-strong);
    background: var(--recessed);
    color: var(--text-secondary);
    white-space: nowrap;
  }
  .badge.live {
    border-color: var(--accent-border);
    background: var(--accent-surface);
    color: var(--accent-text);
  }
  .badge.attention {
    border-color: #ffffff;
    background: #ffffff;
    color: #09090b;
    font-weight: 600;
  }
  .badge.err {
    border-color: var(--danger-border);
    background: var(--danger-surface);
    color: var(--danger-text);
  }
  .runner-stack {
    display: flex;
    flex-wrap: wrap;
    gap: 0.375rem;
    align-items: center;
  }

  .mono { font-family: var(--mono); font-size: 0.75rem; }
  .muted { color: var(--muted); }
  .path {
    font-family: var(--mono);
    font-size: 0.71875rem;
    color: var(--muted);
    overflow-wrap: anywhere;
    margin-top: 0.15rem;
  }
  .empty {
    padding: 2rem 1.25rem;
    color: var(--muted);
    font-size: 0.8125rem;
    text-align: center;
  }

  /* =========================================================================
     APPS GRID CARDS (ANTIGRAVITY / CLAUDE CODE / OPENAI CODEX)
     ========================================================================= */
  .apps-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(19rem, 1fr));
    gap: 1rem;
  }
  .app-card {
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: var(--radius-md);
    padding: 1.125rem;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    gap: 0.875rem;
    transition: border-color 150ms ease, background 150ms ease;
  }
  .app-card:hover { border-color: var(--border-strong); background: var(--surface-hover); }
  .app-card-head {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 0.75rem;
  }
  .app-identity {
    display: flex;
    align-items: center;
    gap: 0.75rem;
  }
  .app-icon-box {
    width: 2.375rem;
    height: 2.375rem;
    border-radius: 9px;
    background: var(--recessed);
    border: 1px solid var(--border-strong);
    display: grid;
    place-items: center;
    flex-shrink: 0;
    color: var(--text);
    transition: background 180ms ease, border-color 180ms ease, color 180ms ease;
  }
  .app-icon-box svg {
    display: block;
    transition: filter 200ms ease, transform 180ms ease;
  }
  .app-icon-box.brand-antigravity svg {
    filter: grayscale(1) brightness(1.85);
  }
  .app-card:hover .app-icon-box.brand-antigravity svg {
    filter: none;
    transform: scale(1.04);
  }
  .app-card:hover .app-icon-box.brand-claude-code {
    color: #d97757;
    border-color: rgba(217, 119, 87, 0.45);
    background: #1a1210;
  }
  .app-card:hover .app-icon-box.brand-codex {
    color: #09090b;
    background: #ffffff;
    border-color: #ffffff;
  }
  .runner-item {
    display: inline-flex;
    align-items: center;
    gap: 0.42rem;
    font-size: 0.8125rem;
    color: var(--text);
    white-space: nowrap;
  }
  .runner-item svg {
    width: 0.9rem;
    height: 0.9rem;
    flex-shrink: 0;
    opacity: 0.88;
  }
  .runner-state {
    font-family: var(--mono);
    font-size: 0.71875rem;
    color: var(--muted);
  }
  .runner-state.live {
    color: var(--accent-text);
  }
  .app-title {
    font-size: 0.9375rem;
    font-weight: 600;
    letter-spacing: -0.015em;
    color: var(--text);
  }
  .app-mode {
    font-family: var(--mono);
    font-size: 0.6875rem;
    color: var(--muted);
    margin-top: 0.125rem;
  }
  .app-account-box {
    background: var(--recessed);
    border: 1px solid var(--border);
    border-radius: 8px;
    padding: 0.625rem 0.75rem;
    min-height: 3.125rem;
    display: flex;
    align-items: center;
    font-family: var(--mono);
    font-size: 0.71875rem;
    color: var(--text-secondary);
    overflow-wrap: anywhere;
  }
  .app-checks {
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem;
  }
  .check-pill {
    font-family: var(--mono);
    font-size: 0.6875rem;
    padding: 0.15rem 0.45rem;
    border-radius: 5px;
    border: 1px solid var(--border);
    background: var(--recessed);
    color: var(--muted);
  }
  .check-pill.ok {
    border-color: var(--accent-border);
    color: var(--accent-text);
  }
  details.cfg-details summary {
    cursor: pointer;
    font-size: 0.75rem;
    color: var(--muted);
    user-select: none;
  }
  details.cfg-details summary:hover { color: var(--text); }
  .cfg-files {
    margin-top: 0.55rem;
    display: grid;
    gap: 0.45rem;
    padding-left: 0.75rem;
    border-left: 1px solid var(--border-strong);
  }
  .cfg-file {
    font-size: 0.71875rem;
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    gap: 0.625rem;
  }

  /* =========================================================================
     ALERTS & TELEGRAM 4-STEP SETUP
     ========================================================================= */
  .notif-row { border-bottom: 1px solid var(--border); }
  .notif-row:last-child { border-bottom: none; }
  .notif-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
    padding: 0.9375rem 1.125rem;
    flex-wrap: wrap;
  }
  .notif-info { display: flex; flex-direction: column; gap: 0.15rem; }
  .notif-name {
    font-size: 0.875rem;
    font-weight: 600;
    display: inline-flex;
    align-items: center;
    gap: 0.5rem;
  }
  .notif-desc { font-size: 0.75rem; color: var(--muted); }
  .notif-fields {
    display: none;
    padding: 0 1.125rem 1.125rem;
    background: var(--recessed);
    border-top: 1px solid var(--border);
  }
  .notif-fields.open { display: block; padding-top: 1rem; }

  .tg-steps-grid {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 0.625rem;
    margin-top: 0.875rem;
  }
  .tg-step {
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: 8px;
    padding: 0.65rem 0.75rem;
    font-size: 0.75rem;
    color: var(--text-secondary);
    line-height: 1.45;
  }
  .tg-step-num {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 1.25rem;
    height: 1.25rem;
    border-radius: 50%;
    background: #ffffff;
    color: #09090b;
    font-family: var(--mono);
    font-size: 0.6875rem;
    font-weight: 700;
    margin-bottom: 0.35rem;
  }

  /* =========================================================================
     FORMS & INPUT CONTROLS
     ========================================================================= */
  .grid-2 {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(14rem, 1fr));
    gap: 0.875rem;
  }
  .field { margin-bottom: 0.75rem; }
  .field:last-child { margin-bottom: 0; }
  .field label {
    display: block;
    font-size: 0.75rem;
    font-weight: 500;
    color: var(--text-secondary);
    margin-bottom: 0.35rem;
  }
  .hint {
    font-size: 0.71875rem;
    color: var(--muted);
    margin-top: 0.3rem;
  }
  .input-wrap {
    position: relative;
    display: flex;
    align-items: center;
    gap: 0.4rem;
  }
  .input-wrap input { flex: 1; }
  input[type="text"],
  input[type="email"],
  input[type="password"],
  input[type="number"],
  select,
  textarea {
    width: 100%;
    min-height: 2.25rem;
    background: var(--bg);
    border: 1px solid var(--border-strong);
    border-radius: 8px;
    color: var(--text);
    padding: 0.45rem 0.7rem;
    font-family: var(--mono);
    font-size: 0.75rem;
    transition: border-color 140ms ease;
  }
  textarea { min-height: 3.5rem; }
  input:focus, select:focus, textarea:focus {
    outline: none;
    border-color: var(--accent);
  }
  .switch {
    display: inline-flex;
    align-items: center;
    gap: 0.42rem;
    cursor: pointer;
    font-size: 0.78125rem;
    color: var(--text-secondary);
    user-select: none;
    min-height: 2rem;
  }
  .switch input {
    accent-color: var(--accent);
    width: 0.95rem;
    height: 0.95rem;
    cursor: pointer;
  }
  .toggle-line {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 1rem;
    padding: 0.75rem 0;
    border-bottom: 1px solid var(--border);
  }
  .toggle-line:last-child { border-bottom: none; }

  .log-box {
    background: var(--recessed);
    border: 1px solid var(--border);
    border-radius: 8px;
    padding: 0.875rem;
    font-family: var(--mono);
    font-size: 0.75rem;
    line-height: 1.55;
    color: var(--text-secondary);
    max-height: 18rem;
    overflow: auto;
    white-space: pre-wrap;
    word-break: break-word;
    margin: 0;
  }
  .steps {
    list-style: none;
    padding: 0;
    margin: 0.625rem 0 0;
    font-size: 0.78125rem;
    color: var(--text-secondary);
  }
  .steps li { padding: 0.2rem 0; display: flex; gap: 0.5rem; align-items: baseline; }

  .kv-list { display: grid; gap: 0.55rem; }
  .kv-item {
    display: flex;
    justify-content: space-between;
    gap: 0.75rem;
    font-size: 0.78125rem;
    padding-bottom: 0.55rem;
    border-bottom: 1px solid var(--border);
  }
  .kv-item:last-child { border-bottom: none; padding-bottom: 0; }

  .rating-group {
    display: inline-flex;
    align-items: center;
    gap: 0.45rem;
    flex-wrap: wrap;
  }
  button.rating-btn {
    min-width: 2.375rem;
    min-height: 2.375rem;
    padding: 0.35rem 0.65rem;
    border-radius: 8px;
    border: 1px solid var(--border-strong);
    background: var(--bg);
    color: var(--muted);
    font-family: var(--mono);
    font-size: 0.875rem;
    font-weight: 600;
    cursor: pointer;
    transition: background 140ms ease, border-color 140ms ease, color 140ms ease;
  }
  button.rating-btn:hover:not(:disabled) { color: var(--text); border-color: #52525e; background: var(--surface-elevated); }
  button.rating-btn.active,
  button.rating-btn.active:hover:not(:disabled) {
    background: #ffffff;
    border-color: #ffffff;
    color: #09090b;
  }
  .feedback-status {
    margin-top: 0.75rem;
    font-size: 0.8125rem;
    color: var(--muted);
    min-height: 1.25rem;
  }
  .feedback-status.ok { color: var(--accent-text); }
  .feedback-status.err { color: var(--text); }

  /* =========================================================================
     PAY-WHAT-YOU-WANT SUPPORT MODAL (CALM TWO-COLUMN STUDIO CARD, NO GRADIENTS)
     ========================================================================= */
  .support-backdrop {
    position: fixed;
    inset: 0;
    background: rgba(0, 0, 0, 0.8);
    z-index: 80;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 1.25rem;
    opacity: 0;
    pointer-events: none;
    transition: opacity 200ms ease;
  }
  .support-backdrop.open {
    opacity: 1;
    pointer-events: auto;
  }
  .support-modal {
    position: relative;
    display: grid;
    grid-template-columns: 17rem 1fr;
    width: min(43rem, 100%);
    max-height: calc(100dvh - 2.5rem);
    overflow: hidden;
    background: #0f0f12;
    border: 1px solid var(--border-strong);
    border-radius: 20px;
    box-shadow: 0 36px 100px rgba(0, 0, 0, 0.9);
    transform: translate3d(0, 14px, 0) scale(0.975);
    transition: transform 240ms cubic-bezier(0.2, 0.8, 0.2, 1);
  }
  .support-backdrop.open .support-modal {
    transform: translate3d(0, 0, 0) scale(1);
  }
  .support-stage {
    position: relative;
    background: #090a0c;
    border-right: 1px solid var(--border);
    padding: 1.75rem 1.375rem 1.5rem;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    min-height: 23rem;
  }
  .support-stage-pane {
    width: 100%;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    text-align: center;
  }
  .support-stage-pane[hidden] { display: none; }
  .support-art-img {
    display: block;
    width: 100%;
    max-width: 14.75rem;
    height: auto;
    border-radius: 12px;
    margin-bottom: 1.125rem;
  }
  .support-stage-title {
    font-size: 0.875rem;
    font-weight: 600;
    letter-spacing: -0.015em;
    color: var(--text);
  }
  .support-stage-meta {
    margin-top: 0.2rem;
    font-size: 0.78125rem;
    color: var(--subtle);
  }
  .support-qr-frame {
    background: #ffffff;
    padding: 9px;
    border-radius: 12px;
    margin-bottom: 0.875rem;
  }
  .support-qr-frame img {
    display: block;
    width: 164px;
    height: 164px;
  }
  .support-upi-line {
    display: inline-flex;
    align-items: center;
    gap: 0.5rem;
    padding: 0.3rem 0.35rem 0.3rem 0.65rem;
    border-radius: 8px;
    background: #131317;
    border: 1px solid var(--border-strong);
    font-family: var(--mono);
    font-size: 0.71875rem;
    color: var(--text);
    max-width: 100%;
  }
  .support-upi-line span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  button.support-upi-copy {
    flex-shrink: 0;
    min-height: 1.5rem;
    padding: 0.15rem 0.5rem;
    border: none;
    border-radius: 5px;
    background: var(--surface-elevated);
    color: var(--text);
    font-size: 0.6875rem;
  }
  button.support-upi-copy:hover:not(:disabled) {
    background: var(--accent-surface);
    color: var(--accent-text);
  }
  .support-scan-hint {
    margin-top: 0.625rem;
    font-size: 0.71875rem;
    color: var(--subtle);
  }
  button.support-stage-back {
    margin-top: 0.75rem;
    min-height: 1.5rem;
    padding: 0.15rem 0.45rem;
    border: none;
    background: transparent;
    color: var(--muted);
    font-size: 0.75rem;
  }
  button.support-stage-back:hover:not(:disabled) {
    background: transparent;
    color: var(--text);
  }
  .support-panel {
    position: relative;
    padding: 1.75rem 1.75rem 1.375rem;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    overflow: auto;
  }
  button.support-close {
    position: absolute;
    top: 1rem;
    right: 1rem;
    width: 1.875rem;
    height: 1.875rem;
    min-height: 1.875rem;
    padding: 0;
    border-radius: 999px;
    background: transparent;
    border: 1px solid transparent;
    color: var(--muted);
  }
  button.support-close:hover:not(:disabled) {
    background: var(--surface-elevated);
    border-color: transparent;
    color: var(--text);
  }
  .support-title {
    margin: 0 0 0.5rem;
    padding-right: 2rem;
    font-size: 1.3125rem;
    font-weight: 600;
    letter-spacing: -0.028em;
    color: var(--text);
    line-height: 1.15;
  }
  .support-sub {
    margin: 0 0 1.375rem;
    font-size: 0.84375rem;
    line-height: 1.55;
    color: var(--muted);
    max-width: 36ch;
  }
  .support-controls-top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.625rem;
    margin-bottom: 0.625rem;
  }
  .support-field-label {
    font-size: 0.75rem;
    font-weight: 500;
    color: var(--subtle);
  }
  .support-currency {
    display: inline-flex;
    background: #09090b;
    border: 1px solid var(--border);
    border-radius: 7px;
    padding: 2px;
    gap: 2px;
  }
  button.support-cur-btn {
    min-height: 1.5rem;
    padding: 0.12rem 0.55rem;
    font-size: 0.71875rem;
    border: none;
    border-radius: 5px;
    background: transparent;
    color: var(--subtle);
  }
  button.support-cur-btn.active,
  button.support-cur-btn.active:hover:not(:disabled) {
    background: #232329;
    color: var(--text);
  }
  .support-presets {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 0.5rem;
    margin-bottom: 0.625rem;
  }
  button.support-pill {
    min-height: 2.5rem;
    padding: 0.35rem 0.5rem;
    font-family: var(--mono);
    font-size: 0.8125rem;
    font-weight: 500;
    border-radius: 9px;
    border: 1px solid var(--border-strong);
    background: #141418;
    color: var(--text-secondary);
  }
  button.support-pill.active,
  button.support-pill.active:hover:not(:disabled) {
    background: var(--accent-surface);
    border-color: var(--accent);
    color: var(--accent-text);
    font-weight: 600;
  }
  .support-custom {
    position: relative;
    margin-bottom: 1rem;
  }
  .support-custom-prefix {
    position: absolute;
    left: 0.8rem;
    top: 50%;
    transform: translateY(-50%);
    font-family: var(--mono);
    font-size: 0.875rem;
    color: var(--subtle);
    pointer-events: none;
  }
  .support-custom input {
    padding-left: 1.85rem;
    min-height: 2.625rem;
    font-size: 0.84375rem;
    background: #09090b;
    border-radius: 9px;
  }
  .support-actions {
    display: flex;
    flex-direction: column;
    gap: 0.625rem;
  }
  .support-secondary-row {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 1rem;
    font-size: 0.78125rem;
  }
  .support-secondary-row a {
    text-decoration: none;
    color: var(--muted);
  }
  .support-secondary-row a:hover { color: var(--text); }
  .support-note {
    display: none;
    margin-top: 0.625rem;
    font-size: 0.75rem;
    color: var(--muted);
    text-align: center;
  }
  .support-note.show { display: block; }
  .support-foot {
    margin-top: 1.25rem;
    padding-top: 0.875rem;
    border-top: 1px solid var(--border);
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.625rem;
    font-size: 0.75rem;
    color: var(--subtle);
  }
  @media (max-width: 680px) {
    .support-modal {
      grid-template-columns: 1fr;
      max-width: 26.25rem;
      overflow-y: auto;
    }
    .support-stage {
      min-height: 0;
      border-right: none;
      border-bottom: 1px solid var(--border);
      padding: 1.25rem 1.125rem 1.125rem;
    }
    .support-art-img { max-width: 10.625rem; margin-bottom: 0.625rem; }
    .support-qr-frame img { width: 144px; height: 144px; }
    .support-panel { padding: 1.25rem 1.25rem 1.125rem; }
  }

  /* =========================================================================
     SLIDE-OVER JOB INSPECTOR DRAWER (SOLID DARK SURFACE, ZERO BLUR/GRADIENT)
     ========================================================================= */
  .sheet-scrim {
    position: fixed;
    inset: 0;
    background: rgba(0, 0, 0, 0.74);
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
    width: min(34rem, calc(100vw - 1.5rem));
    background: var(--surface);
    border: 1px solid var(--border-strong);
    box-shadow: -20px 0 60px rgba(0, 0, 0, 0.85);
    border-radius: var(--radius-lg);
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
    padding: 0.95rem 1.25rem;
    background: var(--recessed);
    border-bottom: 1px solid var(--border);
    cursor: grab;
    user-select: none;
  }
  .sheet-grab:active { cursor: grabbing; }
  .sheet-body {
    flex: 1;
    overflow: auto;
    padding: 1.125rem 1.25rem;
    display: flex;
    flex-direction: column;
    gap: 1rem;
  }

  /* =========================================================================
     TOAST NOTIFICATION PILL
     ========================================================================= */
  .toast {
    position: fixed;
    right: 1.25rem;
    bottom: 1.25rem;
    background: #ffffff;
    color: #09090b;
    font-weight: 600;
    border: 1px solid #ffffff;
    box-shadow: 0 12px 32px rgba(0, 0, 0, 0.72);
    padding: 0.65rem 1rem;
    border-radius: 9px;
    font-size: 0.8125rem;
    opacity: 0;
    transform: translate3d(0, 10px, 0) scale(0.97);
    transition: opacity 150ms ease, transform 200ms cubic-bezier(0.2, 0.8, 0.2, 1);
    pointer-events: none;
    z-index: 100;
    max-width: 24rem;
  }
  .toast.show { opacity: 1; transform: translate3d(0, 0, 0) scale(1); }
  .toast.error {
    background: var(--surface-elevated);
    color: var(--text);
    border-color: var(--border-strong);
  }

  /* =========================================================================
     ACCESSIBILITY: REDUCED MOTION & HIGH CONTRAST
     ========================================================================= */
  @media (prefers-reduced-motion: reduce) {
    .pane.active { animation: none; }
    .menu-btn, button, .toast, .app-shell, .sheet, .kpi-card, .app-card {
      transition: opacity 160ms ease !important;
    }
    .menu-btn:active, button:active:not(:disabled) { transform: none; }
  }
  @media (prefers-contrast: more) {
    :root {
      --border: #52525b;
      --border-strong: #a1a1aa;
      --muted: #d4d4d8;
    }
  }

  /* =========================================================================
     RESPONSIVE BREAKPOINTS
     ========================================================================= */
  @media (max-width: 1020px) {
    .kpi-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    .tg-steps-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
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
      background: var(--recessed);
      padding: 0.75rem 1rem;
    }
    .brand { padding: 0 0 0.625rem; margin-bottom: 0.5rem; }
    nav.menu {
      flex-direction: row;
      overflow-x: auto;
      gap: 0.35rem;
      padding-bottom: 0.25rem;
    }
    .nav-pill { display: none; }
    .menu-btn { width: auto; min-height: 2.75rem; gap: 0.45rem; padding: 0.45rem 0.75rem; }
    .menu-btn.active { background: var(--surface-elevated); border-color: var(--border-strong); }
    .sidebar-footer {
      flex-direction: row;
      flex-wrap: wrap;
      align-items: center;
      margin-top: 0.5rem;
      padding: 0.65rem 0.75rem;
    }
    .sidebar-footer button.full { width: auto; flex: 1; }
    .sticky-bar { position: static; padding: 1rem 1rem 0.75rem; flex-direction: column; align-items: flex-start; }
    .pane-wrap { padding: 1rem 1rem 0; }
    .kpi-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0.625rem; }
    .tg-steps-grid { grid-template-columns: 1fr; }
    .apps-grid { grid-template-columns: 1fr; }
    .table-wrap { overflow-x: visible; }
    table thead { display: none; }
    table, tbody, tr, td { display: block; width: 100%; }
    tr { padding: 0.75rem 1rem; border-bottom: 1px solid var(--border); }
    tr:last-child { border-bottom: none; }
    td { padding: 0.25rem 0; border-bottom: none; }
    td:empty { display: none; }
  }
</style>
</head>
<body>
<div class="app-shell" id="appShell">
  <aside class="sidebar">
    <div class="brand">
      <span class="brand-left">
        <span class="brand-mark" aria-hidden="true">
          <svg width="15" height="15" viewBox="0 0 100 100" fill="none"><path fill="#FFFFFF" d="M12 12H75.5L88 24.5V88H70.5V58.5L75.5 53.5V36.5L24 88L12 76L63.5 24.5H46.5L41.5 29.5H12V12Z"/></svg>
        </span>
        <span>
          <span class="brand-name" style="display:block;">RelayCode</span>
          <span class="brand-ver" style="display:block;">v0.1.0 · local</span>
        </span>
      </span>
      <span class="status-dot" id="daemonDot" title="Daemon status"></span>
    </div>

    <nav class="menu" id="sideMenu" aria-label="Control Center Sections">
      <div class="nav-pill" id="navPill"></div>
      <button type="button" class="menu-btn active" data-tab="overview">
        <span class="menu-btn-left">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></svg>
          <span>Overview</span>
        </span>
        <span class="menu-count" id="navJobsCount">0</span>
      </button>
      <button type="button" class="menu-btn" data-tab="apps">
        <span class="menu-btn-left">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="4" width="16" height="16" rx="2"/><rect x="9" y="9" width="6" height="6"/><line x1="9" y1="1" x2="9" y2="4"/><line x1="15" y1="1" x2="15" y2="4"/><line x1="9" y1="20" x2="9" y2="23"/><line x1="15" y1="20" x2="15" y2="23"/><line x1="20" y1="9" x2="23" y2="9"/><line x1="20" y1="14" x2="23" y2="14"/><line x1="1" y1="9" x2="4" y2="9"/><line x1="1" y1="14" x2="4" y2="14"/></svg>
          <span>Apps</span>
        </span>
        <span class="menu-count" id="navAppsCount">0/3</span>
      </button>
      <button type="button" class="menu-btn" data-tab="projects">
        <span class="menu-btn-left">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/></svg>
          <span>Projects</span>
        </span>
        <span class="menu-count" id="navProjectsCount">0</span>
      </button>
      <button type="button" class="menu-btn" data-tab="notifications">
        <span class="menu-btn-left">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>
          <span>Alerts</span>
        </span>
        <span class="menu-count" id="navNotifCount">1</span>
      </button>
      <button type="button" class="menu-btn" data-tab="feedback">
        <span class="menu-btn-left">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>
          <span>Feedback</span>
        </span>
      </button>
      <button type="button" class="menu-btn" data-tab="settings">
        <span class="menu-btn-left">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="4" y1="21" x2="4" y2="14"/><line x1="4" y1="10" x2="4" y2="3"/><line x1="12" y1="21" x2="12" y2="12"/><line x1="12" y1="8" x2="12" y2="3"/><line x1="20" y1="21" x2="20" y2="16"/><line x1="20" y1="12" x2="20" y2="3"/><line x1="1" y1="14" x2="7" y2="14"/><line x1="9" y1="8" x2="15" y2="8"/><line x1="17" y1="16" x2="23" y2="16"/></svg>
          <span>Settings</span>
        </span>
      </button>
    </nav>

    <div class="sidebar-footer">
      <button type="button" class="primary full small" id="btnDaemonToggle">Start Daemon</button>
      <button type="button" class="ghost full small" id="btnOpenSupport">
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/></svg>
        <span>Support RelayCode</span>
      </button>
    </div>
  </aside>

  <main class="content">
    <header class="sticky-bar" id="stickyBar">
      <div>
        <h1 class="page-title" id="pageTitle">Overview</h1>
        <p class="page-sub" id="pageSub">—</p>
      </div>
      <div class="row-actions" id="headerActions">
        <button type="button" id="btnRefresh" aria-label="Refresh workspace and daemon state">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></svg>
          <span>Refresh</span>
        </button>
      </div>
    </header>

    <div class="pane-wrap">
      <!-- OVERVIEW -->
      <div class="pane active" id="pane-overview">
        <div class="kpi-grid">
          <div class="kpi-card">
            <div class="kpi-top">
              <span>Connected Apps</span>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M12 2L2 7l10 5 10-5-10-5z"/><path d="M2 17l10 5 10-5"/><path d="M2 12l10 5 10-5"/></svg>
            </div>
            <div class="kpi-value-row">
              <span class="kpi-num" id="statConnected">0/3</span>
              <button type="button" class="link-btn" id="btnQuickConnect" style="display:none;">Connect installed</button>
            </div>
          </div>

          <div class="kpi-card">
            <div class="kpi-top">
              <span>Active Projects</span>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/></svg>
            </div>
            <div class="kpi-value-row">
              <span class="kpi-num" id="statProjects">0</span>
              <span class="kpi-sub">detected IDEs</span>
            </div>
          </div>

          <div class="kpi-card">
            <div class="kpi-top">
              <span>Queued Waiting</span>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>
            </div>
            <div class="kpi-value-row">
              <span class="kpi-num" id="statWaiting">0</span>
              <span class="kpi-sub" id="statNextReset">idle</span>
            </div>
          </div>

          <div class="kpi-card">
            <div class="kpi-top">
              <span>Completed Resumes</span>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>
            </div>
            <div class="kpi-value-row">
              <span class="kpi-num" id="statCompleted">0</span>
              <span class="kpi-sub" id="statAttentionLabel">isolated git</span>
            </div>
          </div>
        </div>

        <section class="section">
          <div class="section-head">
            <span class="section-title">Running Workspaces</span>
            <button type="button" class="ghost small" id="btnJumpProjects">View all</button>
          </div>
          <div class="section-body flush">
            <div class="table-wrap" id="overviewProjectsWrap">
              <div class="empty">Scanning local IDEs and workspaces…</div>
            </div>
          </div>
        </section>

        <section class="section">
          <div class="section-head">
            <span class="section-title">Resume Queue <span class="menu-count" id="jobCount">0</span></span>
            <div class="filter-bar" role="tablist" aria-label="Filter jobs by status">
              <button type="button" class="filter-chip active" data-job-filter="all">All</button>
              <button type="button" class="filter-chip" data-job-filter="active">Active</button>
              <button type="button" class="filter-chip" data-job-filter="attention">Attention</button>
              <button type="button" class="filter-chip" data-job-filter="completed">Done</button>
            </div>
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
        <div style="display:flex; justify-content:space-between; align-items:center; gap:0.75rem; margin-bottom:1rem; flex-wrap:wrap;">
          <span class="muted" style="font-size:0.8125rem;">Connected IDEs automatically write checkpoints, watch account changes, and fire limit hooks.</span>
          <div class="row-actions">
            <button type="button" id="btnRefreshAuth">Refresh Accounts</button>
            <button type="button" class="primary" id="btnConnectAllInstalled">Connect All</button>
            <button type="button" class="danger-text" id="btnDisconnectAllGlobal">Disconnect All</button>
          </div>
        </div>

        <div class="apps-grid" id="appsList">
          <div class="empty">Loading apps…</div>
        </div>
      </div>

      <!-- PROJECTS -->
      <div class="pane" id="pane-projects">
        <section class="section">
          <div class="section-head">
            <span class="section-title">Register Workspace Folder</span>
          </div>
          <div class="section-body">
            <div style="display:flex; gap:0.625rem; flex-wrap:wrap; align-items:center;">
              <input type="text" id="inputProjectPath" aria-label="Project directory path" placeholder="C:\\path\\to\\project" style="flex:1; min-width:14rem;" />
              <label class="switch"><input type="checkbox" id="chkConnectProjectOnAdd" /> Install local hooks</label>
              <button type="button" class="primary" id="btnAddProject">Add Project</button>
              <button type="button" id="btnReloadProjects">Refresh</button>
            </div>
          </div>
        </section>

        <section class="section">
          <div class="section-head">
            <span class="section-title">Discovered &amp; Watched Projects</span>
          </div>
          <div class="section-body flush">
            <div class="table-wrap" id="projectsContainer">
              <div class="empty">Loading projects…</div>
            </div>
          </div>
        </section>
      </div>

      <!-- ALERTS -->
      <div class="pane" id="pane-notifications">
        <div style="display:flex; justify-content:space-between; align-items:center; gap:0.75rem; margin-bottom:1rem; flex-wrap:wrap;">
          <span class="muted" style="font-size:0.8125rem;">Receive instant alerts when credits reset, resumes start, or manual edits need review.</span>
          <div class="row-actions">
            <button type="button" id="btnTestAllNotif">Test Enabled</button>
            <button type="button" class="primary" id="btnSaveNotifications">Save Alerts</button>
          </div>
        </div>

        <section class="section">
          <div class="notif-row">
            <div class="notif-head">
              <div class="notif-info">
                <span class="notif-name">
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M22 2L11 13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/></svg>
                  <span>Telegram Bot</span>
                  <span class="badge live">Free · Recommended</span>
                </span>
                <span class="notif-desc">Unlimited mobile &amp; desktop alerts via your own Telegram bot</span>
              </div>
              <div class="row-actions">
                <label class="switch"><input type="checkbox" id="notifTgEnabled" /> On</label>
                <button type="button" class="small" data-test-channel="telegram">Test</button>
              </div>
            </div>
            <div class="notif-fields open" id="cfgTg">
              <div class="grid-2">
                <div class="field">
                  <label for="notifTgToken">Bot Token (from @BotFather)</label>
                  <div class="input-wrap">
                    <input type="password" id="notifTgToken" placeholder="123456:ABC... or \${RELAYCODE_TELEGRAM_TOKEN}" />
                    <button type="button" class="small ghost" data-toggle-secret="notifTgToken" aria-label="Show or hide bot token">Show</button>
                  </div>
                  <div class="hint" id="notifTgTokenHint"></div>
                </div>
                <div class="field">
                  <label for="notifTgChatId">Your Chat ID (from @userinfobot)</label>
                  <input type="text" id="notifTgChatId" placeholder="987654321" />
                </div>
              </div>
              <div class="tg-steps-grid">
                <div class="tg-step">
                  <div class="tg-step-num">1</div>
                  <div>Open Telegram, search <strong>@BotFather</strong>, send <code>/newbot</code>, copy the Bot Token.</div>
                </div>
                <div class="tg-step">
                  <div class="tg-step-num">2</div>
                  <div>Open your new bot link and tap <strong>Start</strong> so it can message you.</div>
                </div>
                <div class="tg-step">
                  <div class="tg-step-num">3</div>
                  <div>Search <strong>@userinfobot</strong>, tap <strong>Start</strong>, and copy your Chat ID.</div>
                </div>
                <div class="tg-step">
                  <div class="tg-step-num">4</div>
                  <div>Paste both above, switch <strong>On</strong>, click <strong>Save Alerts</strong>, then <strong>Test</strong>.</div>
                </div>
              </div>
            </div>
          </div>

          <div class="notif-row">
            <div class="notif-head">
              <div class="notif-info">
                <span class="notif-name">
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="3" width="20" height="14" rx="2"/><line x1="8" y1="21" x2="16" y2="21"/><line x1="12" y1="17" x2="12" y2="21"/></svg>
                  <span>Desktop Notifications</span>
                </span>
                <span class="notif-desc">Native OS toast banners on Windows, macOS, and Linux</span>
              </div>
              <div class="row-actions">
                <label class="switch"><input type="checkbox" id="notifDesktop" /> On</label>
                <button type="button" class="small" data-test-channel="desktop">Test</button>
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
                <button type="button" class="small" data-toggle-cfg="cfgMobilePush">Configure</button>
                <button type="button" class="small" data-test-channel="mobile_push">Test</button>
              </div>
            </div>
            <div class="notif-fields" id="cfgMobilePush">
              <div class="grid-2">
                <div class="field">
                  <label for="notifMobilePhone">Mobile Number</label>
                  <input type="text" id="notifMobilePhone" placeholder="+91 98765 43210" autocomplete="tel" />
                </div>
                <div class="field">
                  <label for="mobilePushTopicPreview">Push Channel</label>
                  <div class="input-wrap">
                    <input type="text" id="mobilePushTopicPreview" readonly placeholder="Enter mobile number..." style="color:var(--text-secondary);" />
                    <button type="button" class="small" id="btnCopyMobileTopic">Copy</button>
                    <a id="mobilePushAppLink" class="btn-link small" href="https://ntfy.sh" target="_blank" rel="noopener noreferrer">Open</a>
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
                <button type="button" class="small" data-toggle-cfg="cfgSms">Configure</button>
                <button type="button" class="small" data-test-channel="sms">Test</button>
              </div>
            </div>
            <div class="notif-fields" id="cfgSms">
              <div class="grid-2">
                <div class="field"><label for="notifSmsTo">Your Phone Number (E.164)</label><input type="text" id="notifSmsTo" placeholder="+919876543210" /></div>
                <div class="field"><label for="notifSmsFrom">Twilio From Number</label><input type="text" id="notifSmsFrom" placeholder="+14155550100" /></div>
                <div class="field"><label for="notifSmsSid">Twilio Account SID</label><input type="text" id="notifSmsSid" placeholder="AC..." /></div>
                <div class="field">
                  <label for="notifSmsToken">Twilio Auth Token</label>
                  <div class="input-wrap">
                    <input type="password" id="notifSmsToken" placeholder="Auth Token or \${TWILIO_AUTH_TOKEN}" />
                    <button type="button" class="small ghost" data-toggle-secret="notifSmsToken" aria-label="Show or hide Twilio SMS auth token">Show</button>
                  </div>
                  <div class="hint" id="notifSmsTokenHint"></div>
                </div>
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
                <button type="button" class="small" data-toggle-cfg="cfgWa">Configure</button>
                <button type="button" class="small" data-test-channel="whatsapp">Test</button>
              </div>
            </div>
            <div class="notif-fields" id="cfgWa">
              <div class="grid-2">
                <div class="field"><label for="notifWaProvider">Provider</label><select id="notifWaProvider"><option value="twilio">Twilio WhatsApp</option><option value="meta_cloud">Meta WhatsApp Cloud API</option></select></div>
                <div class="field"><label for="notifWaTo">Your WhatsApp Number (E.164)</label><input type="text" id="notifWaTo" placeholder="+919876543210" /></div>
              </div>
              <div id="waTwilioFields" class="grid-2" style="margin-top:0.75rem;">
                <div class="field"><label for="notifWaFrom">WhatsApp From Number</label><input type="text" id="notifWaFrom" placeholder="+14155238886" /></div>
                <div class="field"><label for="notifWaSid">Twilio Account SID (optional)</label><input type="text" id="notifWaSid" placeholder="Reuse SMS SID" /></div>
                <div class="field">
                  <label for="notifWaToken">Twilio Auth Token (optional)</label>
                  <div class="input-wrap">
                    <input type="password" id="notifWaToken" placeholder="Reuse SMS token" />
                    <button type="button" class="small ghost" data-toggle-secret="notifWaToken" aria-label="Show or hide WhatsApp Twilio token">Show</button>
                  </div>
                  <div class="hint" id="notifWaTokenHint"></div>
                </div>
              </div>
              <div id="waMetaFields" class="grid-2" style="display:none; margin-top:0.75rem;">
                <div class="field"><label for="notifWaPhoneId">Meta Phone Number ID</label><input type="text" id="notifWaPhoneId" placeholder="123456789012345" /></div>
                <div class="field">
                  <label for="notifWaAccessToken">Meta Access Token</label>
                  <div class="input-wrap">
                    <input type="password" id="notifWaAccessToken" placeholder="EAA..." />
                    <button type="button" class="small ghost" data-toggle-secret="notifWaAccessToken" aria-label="Show or hide Meta access token">Show</button>
                  </div>
                  <div class="hint" id="notifWaAccessHint"></div>
                </div>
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
                <button type="button" class="small" data-toggle-cfg="cfgDiscord">Configure</button>
                <button type="button" class="small" data-test-channel="discord">Test</button>
              </div>
            </div>
            <div class="notif-fields" id="cfgDiscord">
              <div class="field">
                <label for="notifDiscordUrl">Webhook URL</label>
                <div class="input-wrap">
                  <input type="password" id="notifDiscordUrl" placeholder="https://discord.com/api/webhooks/..." />
                  <button type="button" class="small ghost" data-toggle-secret="notifDiscordUrl" aria-label="Show or hide Discord webhook URL">Show</button>
                </div>
                <div class="hint" id="notifDiscordHint"></div>
              </div>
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
                <button type="button" class="small" data-toggle-cfg="cfgWebhook">Configure</button>
                <button type="button" class="small" data-test-channel="webhook">Test</button>
              </div>
            </div>
            <div class="notif-fields" id="cfgWebhook">
              <div class="field"><label for="notifWebhookUrl">Endpoint URL</label><input type="text" id="notifWebhookUrl" placeholder="https://hooks.example.com/relaycode" /><div class="hint" id="notifWebhookHint"></div></div>
              <div class="field"><label for="notifWebhookHeaders">Headers (JSON)</label><textarea id="notifWebhookHeaders" rows="2" placeholder='{"Authorization": "Bearer \${WEBHOOK_SECRET}"}'></textarea></div>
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

      <!-- FEEDBACK -->
      <div class="pane" id="pane-feedback">
        <section class="section" style="max-width:44rem;">
          <div class="section-head">
            <span class="section-title">Share Feedback</span>
            <span class="hint" style="margin:0;">Delivered privately to the RelayCode team</span>
          </div>
          <div class="section-body">
            <form id="feedbackForm" novalidate>
              <div class="field">
                <label>How is RelayCode working for you? (optional)</label>
                <div class="rating-group" id="feedbackRatingGroup" role="group" aria-label="Rating from 1 to 5">
                  <button type="button" class="rating-btn" data-rating="1" aria-pressed="false" aria-label="1 out of 5">1</button>
                  <button type="button" class="rating-btn" data-rating="2" aria-pressed="false" aria-label="2 out of 5">2</button>
                  <button type="button" class="rating-btn" data-rating="3" aria-pressed="false" aria-label="3 out of 5">3</button>
                  <button type="button" class="rating-btn" data-rating="4" aria-pressed="false" aria-label="4 out of 5">4</button>
                  <button type="button" class="rating-btn" data-rating="5" aria-pressed="false" aria-label="5 out of 5">5</button>
                </div>
              </div>

              <div class="field">
                <label for="fbTopic">Topic</label>
                <select id="fbTopic">
                  <option value="General feedback">General feedback</option>
                  <option value="Feature request">Feature request</option>
                  <option value="Bug report">Bug report</option>
                  <option value="IDE / CLI hook issue">IDE / CLI hook issue</option>
                </select>
              </div>

              <div class="grid-2">
                <div class="field">
                  <label for="fbName">Name (optional)</label>
                  <input type="text" id="fbName" placeholder="Your name" maxlength="120" />
                </div>
                <div class="field">
                  <label for="fbEmail">Email (optional, for replies)</label>
                  <input type="email" id="fbEmail" placeholder="you@example.com" maxlength="180" />
                </div>
              </div>

              <div class="field">
                <label class="switch">
                  <input type="checkbox" id="fbEmailOptIn" />
                  <span>Keep me updated on new RelayCode releases (optional)</span>
                </label>
                <div class="hint" style="margin:0.15rem 0 0 1.4rem;">Only shared when checked. We never collect emails automatically from your IDE.</div>
              </div>

              <div class="field">
                <label for="fbMessage">Message</label>
                <textarea id="fbMessage" rows="5" placeholder="Tell us what works well, what broke, or what you want built next..." maxlength="4000"></textarea>
              </div>

              <div class="row-actions" style="margin-top:1rem; justify-content:space-between;">
                <span class="hint" style="margin:0;">Prefer direct email? <code>support@relaycode.dev</code></span>
                <button type="submit" class="primary" id="btnSendFeedback">Send Feedback</button>
              </div>
              <div class="feedback-status" id="fbStatus" role="status" aria-live="polite"></div>
            </form>
          </div>
        </section>
      </div>

      <!-- SETTINGS -->
      <div class="pane" id="pane-settings">
        <div style="display:flex; justify-content:space-between; align-items:center; gap:0.75rem; margin-bottom:1rem; flex-wrap:wrap;">
          <span class="muted" style="font-size:0.8125rem;">Configure circuit breakers, OS startup service, and inspect local diagnostics.</span>
          <button type="button" class="primary" id="btnSaveGuardrails">Save Settings</button>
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
            <div class="toggle-line">
              <div><div style="font-weight:500;">Share anonymous install count</div><div class="hint" style="margin:0;">Sends only a one-way machine hash, OS, version, and connected agent names (no code, paths, or emails)</div></div>
              <label class="switch"><input type="checkbox" id="cfgTelemetryEnabled" /> On</label>
            </div>
          </div>
        </section>

        <section class="section">
          <div class="section-head"><span class="section-title">Limits &amp; Backoff</span></div>
          <div class="section-body">
            <div class="grid-2">
              <div class="field"><label for="cfgHeartbeat">Heartbeat (s)</label><input type="number" id="cfgHeartbeat" min="5" max="300" /></div>
              <div class="field"><label for="cfgBuffer">Safety buffer (s)</label><input type="number" id="cfgBuffer" min="0" max="600" /></div>
              <div class="field"><label for="cfgMaxRuntime">Max runtime (min)</label><input type="number" id="cfgMaxRuntime" min="1" max="240" /></div>
              <div class="field"><label for="cfgMaxTurns">Max turns</label><input type="number" id="cfgMaxTurns" min="1" max="200" /></div>
              <div class="field"><label for="cfgMaxErrors">Max identical errors</label><input type="number" id="cfgMaxErrors" min="1" max="20" /></div>
              <div class="field"><label for="cfgMaxRequeues">Max requeues</label><input type="number" id="cfgMaxRequeues" min="0" max="10" /></div>
            </div>
            <div class="field" style="margin-top:0.75rem;">
              <label for="cfgBackoff">Fallback backoff (minutes, comma-separated)</label>
              <input type="text" id="cfgBackoff" placeholder="30, 60, 120" />
            </div>
          </div>
        </section>

        <section class="section">
          <div class="section-head">
            <span class="section-title">Startup Service</span>
            <span class="badge" id="serviceBadge"><span class="status-dot" id="serviceDot"></span><span id="serviceLabel">—</span></span>
          </div>
          <div class="section-body">
            <div class="row-actions">
              <button type="button" id="btnInstallService">Install on Login</button>
              <button type="button" class="danger-text" id="btnUninstallService">Remove</button>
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

<!-- Slide-Over Job Inspector Sheet -->
<div class="sheet-scrim" id="sheetScrim"></div>
<aside class="sheet" id="detailSheet" role="dialog" aria-modal="true" aria-labelledby="detailJobId" aria-hidden="true">
  <div class="sheet-grab" id="sheetGrab">
    <span class="section-title mono" id="detailJobId">—</span>
    <button type="button" class="ghost small" id="btnCloseDetail" aria-label="Close job details">Done</button>
  </div>
  <div class="sheet-body">
    <div id="detailSummary" class="kv-list"></div>
    <div id="detailSteps"></div>
    <pre class="log-box" id="detailLogs" style="max-height:none; flex:1;">No logs yet.</pre>
  </div>
</aside>

<div class="support-backdrop" id="supportBackdrop" aria-hidden="true">
  <div class="support-modal" role="dialog" aria-modal="true" aria-labelledby="supportTitle">
    <div class="support-stage">
      <div class="support-stage-pane" id="supportArtPane">
        <img class="support-art-img" src="/support-hero.jpg" alt="RelayCode obsidian heart emblem" />
        <div class="support-stage-title">RelayCode</div>
        <div class="support-stage-meta">Open source · Free forever</div>
      </div>
      <div class="support-stage-pane" id="supportQrPane" hidden>
        <div class="support-qr-frame">
          <img src="/upi-qr.png" alt="UPI QR code for dharunroshan68@oksbi" width="164" height="164" />
        </div>
        <div class="support-upi-line">
          <span id="supportUpiIdText">dharunroshan68@oksbi</span>
          <button type="button" class="support-upi-copy" id="btnCopyUpiId">Copy</button>
        </div>
        <div class="support-scan-hint">GPay, PhonePe, Paytm, or BHIM</div>
        <button type="button" class="support-stage-back" id="btnStageBack">← Back</button>
      </div>
    </div>

    <div class="support-panel">
      <button type="button" class="support-close" id="btnCloseSupport" aria-label="Close support dialog">
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
      </button>

      <div>
        <h2 class="support-title" id="supportTitle">Keep RelayCode free</h2>
        <p class="support-sub">Built by a student. Pay whatever feels right — even ₹0 keeps every feature unlocked.</p>

        <div class="support-controls-top">
          <span class="support-field-label">Choose an amount</span>
          <div class="support-currency" role="group" aria-label="Currency">
            <button type="button" class="support-cur-btn active" data-cur="INR">INR</button>
            <button type="button" class="support-cur-btn" data-cur="USD">USD</button>
          </div>
        </div>

        <div class="support-presets" id="supportPresets"></div>

        <div class="support-custom">
          <span class="support-custom-prefix" id="supportCurPrefix">₹</span>
          <input type="number" id="supportCustomAmt" min="0" step="1" inputmode="numeric" placeholder="Any amount (0 for free)" aria-label="Custom support amount" />
        </div>

        <div class="support-actions">
          <button type="button" class="primary full" id="btnSupportAction" style="min-height:2.625rem;">Show UPI QR · ₹100</button>
          <div class="support-secondary-row">
            <a href="https://github.com/Dharunroshan10/relaycode" target="_blank" rel="noopener noreferrer">Star on GitHub</a>
            <a id="supportUpiDeepLink" href="upi://pay?pa=dharunroshan68%40oksbi&pn=RelayCode&cu=INR&tn=Support%20RelayCode">Open UPI app</a>
          </div>
        </div>

        <div class="support-note" id="supportNote" role="status"></div>
      </div>

      <div class="support-foot">
        <label class="switch" style="min-height:auto; font-size:0.75rem; color:var(--subtle);">
          <input type="checkbox" id="chkSupportNever" />
          <span>Don't show again</span>
        </label>
        <button type="button" class="ghost small" id="btnSupportSkip">Maybe later</button>
      </div>
    </div>
  </div>
</div>

<div class="toast" id="toast" role="status" aria-live="polite"></div>

<script>
(() => {
  const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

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

  function rubberband(overshoot, dim, constant = 0.55) {
    return (overshoot * dim * constant) / (dim + constant * Math.abs(overshoot));
  }

  function projectMomentum(velocityPxPerSec, decelerationRate = 0.996) {
    return ((velocityPxPerSec / 1000) * decelerationRate) / (1 - decelerationRate);
  }

  const state = {
    activeTab: 'overview',
    jobFilter: 'all',
    homePath: '—',
    jobs: [],
    connections: [],
    projects: [],
    notificationLogs: [],
    selectedJobId: null,
    daemonRunning: false,
    feedbackRating: null,
  };

  const tabMeta = {
    overview: { title: 'Overview', sub: () => state.homePath },
    apps: { title: 'Apps', sub: () => 'IDE & CLI connections · live account tracking' },
    projects: { title: 'Projects', sub: () => 'Active & recent workspaces across IDEs' },
    notifications: { title: 'Alerts', sub: () => 'Telegram Free Bot, Desktop, WhatsApp, SMS & Webhooks' },
    feedback: { title: 'Feedback', sub: () => 'Send feedback, ideas, or bug reports directly to the RelayCode team' },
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

  function statusKind(s) {
    if (['connected', 'running', 'completed', 'ok', 'active'].includes(s)) return 'live';
    if (['aborted_manual_edit', 'paused_circuit_breaker', 'failed_verification', 'failed', 'err'].includes(s)) return 'err';
    if (['waiting', 'pending', 'partial', 'paused_user'].includes(s)) return 'warn';
    return 'idle';
  }

  function agentBrandIcon(agent, colored = false) {
    if (agent === 'antigravity') {
      if (colored) {
        return '<svg width="19" height="19" viewBox="0 0 24 24" aria-hidden="true" xmlns="http://www.w3.org/2000/svg"><mask height="23" id="agy-mask-rc" maskUnits="userSpaceOnUse" width="24" x="0" y="1"><path d="M21.751 22.607c1.34 1.005 3.35.335 1.508-1.508C17.73 15.74 18.904 1 12.037 1 5.17 1 6.342 15.74.815 21.1c-2.01 2.009.167 2.511 1.507 1.506 5.192-3.517 4.857-9.714 9.715-9.714 4.857 0 4.522 6.197 9.714 9.715z" fill="#fff"/></mask><g mask="url(#agy-mask-rc)"><g filter="url(#agy-f1)"><path d="M-1.018-3.992c-.408 3.591 2.686 6.89 6.91 7.37 4.225.48 7.98-2.043 8.387-5.633.408-3.59-2.686-6.89-6.91-7.37-4.225-.479-7.98 2.043-8.387 5.633z" fill="#FFE432"/></g><g filter="url(#agy-f2)"><path d="M15.269 7.747c1.058 4.557 5.691 7.374 10.348 6.293 4.657-1.082 7.575-5.653 6.516-10.21-1.058-4.556-5.691-7.374-10.348-6.292-4.657 1.082-7.575 5.653-6.516 10.21z" fill="#FC413D"/></g><g filter="url(#agy-f3)"><path d="M-12.443 10.804c1.338 4.703 7.36 7.11 13.453 5.378 6.092-1.733 9.947-6.95 8.61-11.652C8.282-.173 2.26-2.58-3.833-.848-9.925.884-13.78 6.1-12.443 10.804z" fill="#00B95C"/></g><g filter="url(#agy-f4)"><path d="M9.932 27.617c1.04 4.482 5.384 7.303 9.7 6.3 4.316-1.002 6.971-5.448 5.93-9.93-1.04-4.483-5.384-7.304-9.7-6.301-4.316 1.002-6.971 5.448-5.93 9.93z" fill="#3186FF"/></g><g filter="url(#agy-f5)"><path d="M2.572-8.185C.392-3.329 2.778 2.472 7.9 4.771c5.122 2.3 11.042.227 13.222-4.63 2.18-4.855-.205-10.656-5.327-12.955-5.122-2.3-11.042-.227-13.222 4.63z" fill="#FBBC04"/></g><g filter="url(#agy-f6)"><path d="M-3.267 38.686c-5.277-2.072 3.742-19.117 5.984-24.83 2.243-5.712 8.34-8.664 13.616-6.592 5.278 2.071 11.533 13.482 9.29 19.195-2.242 5.713-23.613 14.298-28.89 12.227z" fill="#3186FF"/></g></g><defs><filter id="agy-f1" x="-3.3" y="-11.9" width="19.8" height="17.6" filterUnits="userSpaceOnUse" color-interpolation-filters="sRGB"><feGaussianBlur stdDeviation="1.1"/></filter><filter id="agy-f2" x="4.3" y="-13.5" width="38.9" height="38.6" filterUnits="userSpaceOnUse" color-interpolation-filters="sRGB"><feGaussianBlur stdDeviation="5.4"/></filter><filter id="agy-f3" x="-21.9" y="-10.6" width="41" height="36.5" filterUnits="userSpaceOnUse" color-interpolation-filters="sRGB"><feGaussianBlur stdDeviation="4.6"/></filter><filter id="agy-f4" x="1" y="8.8" width="33.5" height="34.1" filterUnits="userSpaceOnUse" color-interpolation-filters="sRGB"><feGaussianBlur stdDeviation="4.4"/></filter><filter id="agy-f5" x="-6.1" y="-21.7" width="36" height="35.3" filterUnits="userSpaceOnUse" color-interpolation-filters="sRGB"><feGaussianBlur stdDeviation="4"/></filter><filter id="agy-f6" x="-12" y="-.5" width="45.1" height="46.5" filterUnits="userSpaceOnUse" color-interpolation-filters="sRGB"><feGaussianBlur stdDeviation="3.5"/></filter></defs></svg>';
      }
      return '<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M21.751 22.607c1.34 1.005 3.35.335 1.508-1.508C17.73 15.74 18.904 1 12.037 1 5.17 1 6.342 15.74.815 21.1c-2.01 2.009.167 2.511 1.507 1.506 5.192-3.517 4.857-9.714 9.715-9.714 4.857 0 4.522 6.197 9.714 9.715z"/></svg>';
    }
    if (agent === 'claude-code') {
      return '<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="m4.7144 15.9555 4.7174-2.6471.079-.2307-.079-.1275h-.2307l-.7893-.0486-2.6956-.0729-2.3375-.0971-2.2646-.1214-.5707-.1215-.5343-.7042.0546-.3522.4797-.3218.686.0608 1.5179.1032 2.2767.1578 1.6514.0972 2.4468.255h.3886l.0546-.1579-.1336-.0971-.1032-.0972L6.973 9.8356l-2.55-1.6879-1.3356-.9714-.7225-.4918-.3643-.4614-.1578-1.0078.6557-.7225.8803.0607.2246.0607.8925.686 1.9064 1.4754 2.4893 1.8336.3643.3035.1457-.1032.0182-.0728-.164-.2733-1.3539-2.4467-1.445-2.4893-.6435-1.032-.17-.6194c-.0607-.255-.1032-.4674-.1032-.7285L6.287.1335 6.6997 0l.9957.1336.419.3642.6192 1.4147 1.0018 2.2282 1.5543 3.0296.4553.8985.2429.8318.091.255h.1579v-.1457l.1275-1.706.2368-2.0947.2307-2.6957.0789-.7589.3764-.9107.7468-.4918.5828.2793.4797.686-.0668.4433-.2853 1.8517-.5586 2.9021-.3643 1.9429h.2125l.2429-.2429.9835-1.3053 1.6514-2.0643.7286-.8196.85-.9046.5464-.4311h1.0321l.759 1.1293-.34 1.1657-1.0625 1.3478-.8804 1.1414-1.2628 1.7-.7893 1.36.0729.1093.1882-.0183 2.8535-.607 1.5421-.2794 1.8396-.3157.8318.3886.091.3946-.3278.8075-1.967.4857-2.3072.4614-3.4364.8136-.0425.0304.0486.0607 1.5482.1457.6618.0364h1.621l3.0175.2247.7892.522.4736.6376-.079.4857-1.2142.6193-1.6393-.3886-3.825-.9107-1.3113-.3279h-.1822v.1093l1.0929 1.0686 2.0035 1.8092 2.5075 2.3314.1275.5768-.3218.4554-.34-.0486-2.2039-1.6575-.85-.7468-1.9246-1.621h-.1275v.17l.4432.6496 2.3436 3.5214.1214 1.0807-.17.3521-.6071.2125-.6679-.1214-1.3721-1.9246L14.38 17.959l-1.1414-1.9428-.1397.079-.674 7.2552-.3156.3703-.7286.2793-.6071-.4614-.3218-.7468.3218-1.4753.3886-1.9246.3157-1.53.2853-1.9004.17-.6314-.0121-.0425-.1397.0182-1.4328 1.9672-2.1796 2.9446-1.7243 1.8456-.4128.164-.7164-.3704.0667-.6618.4008-.5889 2.386-3.0357 1.4389-1.882.929-1.0868-.0062-.1579h-.0546l-6.3385 4.1164-1.1293.1457-.4857-.4554.0608-.7467.2307-.2429 1.9064-1.3114Z"/></svg>';
    }
    return '<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M22.2819 9.8211a5.9847 5.9847 0 0 0-.5157-4.9108 6.0462 6.0462 0 0 0-6.5098-2.9A6.0651 6.0651 0 0 0 4.9807 4.1818a5.9847 5.9847 0 0 0-3.9977 2.9 6.0462 6.0462 0 0 0 .7427 7.0966 5.98 5.98 0 0 0 .511 4.9107 6.051 6.051 0 0 0 6.5146 2.9001A5.9847 5.9847 0 0 0 13.2599 24a6.0557 6.0557 0 0 0 5.7718-4.2058 5.9894 5.9894 0 0 0 3.9977-2.9001 6.0557 6.0557 0 0 0-.7475-7.0729zm-9.022 12.6081a4.4755 4.4755 0 0 1-2.8764-1.0408l.1419-.0804 4.7783-2.7582a.7948.7948 0 0 0 .3927-.6813v-6.7369l2.02 1.1686a.071.071 0 0 1 .038.052v5.5826a4.504 4.504 0 0 1-4.4945 4.4944zm-9.6607-4.1254a4.4708 4.4708 0 0 1-.5346-3.0137l.142.0852 4.783 2.7582a.7712.7712 0 0 0 .7806 0l5.8428-3.3685v2.3324a.0804.0804 0 0 1-.0332.0615L9.74 19.9502a4.4992 4.4992 0 0 1-6.1408-1.6464zM2.3408 7.8956a4.485 4.485 0 0 1 2.3655-1.9728V11.6a.7664.7664 0 0 0 .3879.6765l5.8144 3.3543-2.0201 1.1685a.0757.0757 0 0 1-.071 0l-4.8303-2.7865A4.504 4.504 0 0 1 2.3408 7.872zm16.5963 3.8558L13.1038 8.364 15.1192 7.2a.0757.0757 0 0 1 .071 0l4.8303 2.7913a4.4944 4.4944 0 0 1-.6765 8.1042v-5.6772a.79.79 0 0 0-.407-.667zm2.0107-3.0231l-.142-.0852-4.7735-2.7818a.7759.7759 0 0 0-.7854 0L9.409 9.2297V6.8974a.0662.0662 0 0 1 .0284-.0615l4.8303-2.7866a4.4992 4.4992 0 0 1 6.6802 4.66zM8.3065 12.863l-2.02-1.1638a.0804.0804 0 0 1-.038-.0567V6.0742a4.4992 4.4992 0 0 1 7.3757-3.4537l-.142.0805L8.704 5.459a.7948.7948 0 0 0-.3927.6813zm1.0976-2.3654l2.602-1.4998 2.6069 1.4998v2.9994l-2.5974 1.4997-2.6067-1.4997Z"/></svg>';
  }

  const stickyBar = document.getElementById('stickyBar');
  window.addEventListener('scroll', () => {
    stickyBar.classList.toggle('scrolled', window.scrollY > 4);
  }, { passive: true });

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
      b.setAttribute('aria-current', isAct ? 'page' : 'false');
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
    if (tab === 'notifications' || tab === 'settings' || tab === 'feedback') void loadSettingsForm();
  }

  document.querySelectorAll('.menu-btn').forEach((btn) => {
    btn.addEventListener('pointerdown', () => switchTab(btn.dataset.tab));
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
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

  document.querySelectorAll('button[data-toggle-secret]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const input = document.getElementById(btn.dataset.toggleSecret);
      if (!input) return;
      const show = input.type === 'password';
      input.type = show ? 'text' : 'password';
      btn.textContent = show ? 'Hide' : 'Show';
    });
  });

  document.querySelectorAll('button[data-job-filter]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.jobFilter = btn.dataset.jobFilter;
      document.querySelectorAll('button[data-job-filter]').forEach((b) => {
        b.classList.toggle('active', b === btn);
      });
      renderJobs();
    });
  });

  /* Accessible Job Inspector Sheet with focus save & restore */
  const sheet = document.getElementById('detailSheet');
  const scrim = document.getElementById('sheetScrim');
  const appShell = document.getElementById('appShell');
  const sheetGrab = document.getElementById('sheetGrab');
  let sheetOpen = false;
  let sheetWidth = 544;
  let lastOpenerEl = null;

  const sheetSpring = createSpring({
    value: 580,
    damping: 1.0,
    response: 0.34,
    onUpdate(px) {
      sheet.style.transform = 'translate3d(' + px.toFixed(2) + 'px,0,0)';
      const progress = Math.max(0, Math.min(1, 1 - px / Math.max(320, sheetWidth)));
      scrim.style.opacity = progress.toFixed(3);
      if (!reducedMotion()) {
        const bgScale = 1 - progress * 0.012;
        appShell.style.transform = 'scale(' + bgScale.toFixed(4) + ')';
      } else {
        appShell.style.transform = '';
      }
    },
  });

  function openSheet(openerEl) {
    lastOpenerEl = openerEl || document.activeElement;
    sheetWidth = sheet.getBoundingClientRect().width || 544;
    if (!sheetOpen) sheetSpring.jump(sheetWidth + 40);
    sheetOpen = true;
    scrim.classList.add('open');
    sheet.setAttribute('aria-hidden', 'false');
    sheetSpring.setTarget(0, { damping: 1.0, response: 0.34 });
    setTimeout(() => document.getElementById('btnCloseDetail').focus(), 40);
  }

  function closeSheet(velocity = 0) {
    sheetWidth = sheet.getBoundingClientRect().width || 544;
    sheetOpen = false;
    state.selectedJobId = null;
    scrim.classList.remove('open');
    sheet.setAttribute('aria-hidden', 'true');
    sheetSpring.setTarget(sheetWidth + 48, { damping: 1.0, response: 0.32, velocity });
    renderJobs();
    if (lastOpenerEl && typeof lastOpenerEl.focus === 'function') {
      lastOpenerEl.focus();
    }
  }

  scrim.addEventListener('click', () => closeSheet());
  document.getElementById('btnCloseDetail').addEventListener('click', () => closeSheet());
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && sheetOpen) closeSheet();
  });

  let dragState = null;
  sheetGrab.addEventListener('pointerdown', (e) => {
    if (e.target.closest('button')) return;
    sheetGrab.setPointerCapture(e.pointerId);
    sheetWidth = sheet.getBoundingClientRect().width || 544;
    dragState = {
      id: e.pointerId,
      startX: e.clientX,
      baseOffset: sheetSpring.get(),
      history: [{ x: e.clientX, t: performance.now() }],
    };
  });
  sheetGrab.addEventListener('pointermove', (e) => {
    if (!dragState || e.pointerId !== dragState.id) return;
    const dx = e.clientX - dragState.startX;
    let next = dragState.baseOffset + dx;
    if (next < 0) next = -rubberband(-next, sheetWidth, 0.45);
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
    const projected = sheetSpring.get() + projectMomentum(velocity);
    dragState = null;
    if (projected > sheetWidth * 0.36) closeSheet(Math.max(0, velocity));
    else sheetSpring.setTarget(0, { damping: 0.9, response: 0.32, velocity });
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
      return '<span class="runner-state">registered</span>';
    }
    return '<div class="runner-stack" style="gap:0.75rem;">' + runners.map((r) => {
      const k = statusKind(r.state);
      const stateCls = k === 'live' ? 'runner-state live' : 'runner-state';
      return '<span class="runner-item" title="' + esc(r.taskPreview || r.lastSeenAt) + '">' +
        agentBrandIcon(r.agent, false) +
        '<span>' + esc(r.appLabel) + '</span>' +
        '<span class="' + stateCls + '">' + esc(r.state) + '</span>' +
      '</span>';
    }).join('') + '</div>';
  }

  function renderCheckpoint(ckpt, container) {
    if (!ckpt) {
      container.innerHTML = '<div class="muted" style="font-size:0.78125rem;">No checkpoint saved.</div>';
      return;
    }
    const done = (ckpt.completed_steps || []).map((s) => '<li><span style="color:var(--accent-text);">✓</span><span>' + esc(s) + '</span></li>').join('');
    const rem = (ckpt.remaining_steps || []).map((s) => '<li><span class="muted">○</span><span>' + esc(s) + '</span></li>').join('');
    container.innerHTML =
      '<div style="font-weight:600; color:var(--text);">' + esc(ckpt.goal) + '</div>' +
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
        '<td><div style="font-weight:600; color:var(--text);">' + esc(p.name) + '</div><div class="path">' + esc(p.path) + '</div></td>' +
        '<td>' + formatRunners(p.runners) + '</td>' +
        '<td class="mono muted">' + esc(gitLabel) + '</td>' +
      '</tr>';
    }).join('');
    wrap.innerHTML = '<table><thead><tr><th>Workspace</th><th>Running In</th><th>Branch</th></tr></thead><tbody>' + rows + '</tbody></table>';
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
      const k = statusKind(c.global.status);
      const acct = c.account || {};
      const fp = acct.accountFingerprint ? ' #' + esc(acct.accountFingerprint) : '';
      const mode = [c.ideInstalled ? 'IDE' : null, c.cliInstalled ? 'CLI' : null].filter(Boolean).join(' + ') || 'Not installed';
      const badgeText = isConn ? 'Connected' : (isPartial ? 'Partial' : 'Disconnected');
      const badgeCls = isConn ? 'badge live' : 'badge';

      const filesHtml = (c.global.files || []).map((f) =>
        '<div class="cfg-file">' +
          '<div><div>' + esc(f.label) + '</div><div class="path">' + esc(f.filePath) + '</div></div>' +
          '<span class="mono" style="color:' + (f.connected ? 'var(--accent-text)' : 'var(--muted)') + ';">' + (f.connected ? 'linked' : '—') + '</span>' +
        '</div>'
      ).join('');

      return '<article class="app-card">' +
        '<div>' +
          '<div class="app-card-head">' +
            '<div class="app-identity">' +
              '<span class="app-icon-box brand-' + esc(c.agent) + '">' + agentBrandIcon(c.agent, true) + '</span>' +
              '<div>' +
                '<div class="app-title">' + esc(c.displayName) + '</div>' +
                '<div class="app-mode">' + esc(mode) + '</div>' +
              '</div>' +
            '</div>' +
            '<span class="' + badgeCls + '">' + esc(badgeText) + '</span>' +
          '</div>' +
          '<div class="app-account-box" style="margin-top:0.875rem;">' + esc(acct.accountLabel || 'Not signed in') + fp + '</div>' +
          '<div class="app-checks" style="margin-top:0.75rem;">' +
            '<span class="check-pill ' + (c.global.hooksConnected ? 'ok' : '') + '">Hooks ' + (c.global.hooksConnected ? '✓' : '—') + '</span>' +
            '<span class="check-pill ' + (c.global.mcpConnected ? 'ok' : '') + '">MCP ' + (c.global.mcpConnected ? '✓' : '—') + '</span>' +
            '<span class="check-pill ' + (c.global.skillConnected ? 'ok' : '') + '">Skill ' + (c.global.skillConnected ? '✓' : '—') + '</span>' +
          '</div>' +
          '<details class="cfg-details" style="margin-top:0.75rem;"><summary>Config paths</summary><div class="cfg-files">' + filesHtml + '</div></details>' +
        '</div>' +
        '<div class="row-actions" style="border-top:1px solid var(--border); padding-top:0.75rem;">' +
          '<button type="button" class="' + (isConn ? '' : 'primary') + ' small" data-conn-act="connect" data-agent="' + esc(c.agent) + '">' + (isConn ? 'Re-sync' : (isPartial ? 'Repair' : 'Connect')) + '</button>' +
          ((isConn || isPartial) ? '<button type="button" class="danger-text small" data-conn-act="disconnect" data-agent="' + esc(c.agent) + '">Disconnect</button>' : '') +
        '</div>' +
      '</article>';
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
    const allJobs = state.jobs;
    document.getElementById('jobCount').textContent = String(allJobs.length);
    document.getElementById('navJobsCount').textContent = String(allJobs.length);

    const jobs = allJobs.filter((j) => {
      if (state.jobFilter === 'active') return ['waiting', 'pending', 'running'].includes(j.status);
      if (state.jobFilter === 'attention') return ['aborted_manual_edit', 'paused_circuit_breaker', 'failed_verification', 'failed', 'paused_user'].includes(j.status);
      if (state.jobFilter === 'completed') return j.status === 'completed';
      return true;
    });

    if (!jobs.length) {
      wrap.innerHTML = '<div class="empty">' + (allJobs.length ? 'No jobs match this filter.' : 'No jobs queued yet.') + '</div>';
      return;
    }
    const rows = jobs.map((j) => {
      const selected = j.id === state.selectedJobId ? ' selected' : '';
      const k = statusKind(j.status);
      const badgeCls = k === 'live' ? 'badge live' : (k === 'err' ? 'badge err' : (k === 'warn' ? 'badge attention' : 'badge'));
      const canPause = ['waiting', 'pending'].includes(j.status);
      const canResume = ['waiting', 'pending', 'paused_user', 'paused_circuit_breaker', 'failed_verification'].includes(j.status);
      const canForce = j.status === 'aborted_manual_edit';
      const canCancel = ['waiting', 'pending', 'paused_user', 'aborted_manual_edit'].includes(j.status);
      return '<tr class="selectable' + selected + '" tabindex="0" data-id="' + esc(j.id) + '">' +
        '<td><div class="mono" style="font-weight:600;">' + esc(j.id) + '</div><div class="path">' + esc(j.repo_path) + '</div></td>' +
        '<td class="mono muted">' + esc(j.agent) + '</td>' +
        '<td><span class="' + badgeCls + '"><span class="status-dot ' + k + '"></span>' + esc(j.status) + '</span></td>' +
        '<td class="mono muted"><span class="countdown" data-target="' + esc(j.resume_at_utc) + '" data-status="' + esc(j.status) + '">' + esc(formatCountdown(j.resume_at_utc, j.status)) + '</span></td>' +
        '<td><div class="row-actions" onclick="event.stopPropagation()">' +
          (canPause ? '<button type="button" class="small" data-act="pause" data-id="' + esc(j.id) + '">Pause</button>' : '') +
          (canResume ? '<button type="button" class="small primary" data-act="resume" data-id="' + esc(j.id) + '">Resume</button>' : '') +
          (canForce ? '<button type="button" class="small primary" data-act="force" data-id="' + esc(j.id) + '">Force</button>' : '') +
          (canCancel ? '<button type="button" class="small danger-text" data-act="cancel" data-id="' + esc(j.id) + '">Cancel</button>' : '') +
        '</div></td>' +
      '</tr>';
    }).join('');
    wrap.innerHTML = '<table><thead><tr><th>Job</th><th>Agent</th><th>Status</th><th>Reset</th><th>Actions</th></tr></thead><tbody>' + rows + '</tbody></table>';

    wrap.querySelectorAll('tr.selectable').forEach((tr) => {
      tr.addEventListener('click', () => loadJobDetail(tr.dataset.id, tr));
      tr.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          loadJobDetail(tr.dataset.id, tr);
        }
      });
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

  async function loadJobDetail(id, openerEl) {
    state.selectedJobId = id;
    renderJobs();
    document.getElementById('detailJobId').textContent = id;
    openSheet(openerEl);
    try {
      const data = await api('/api/jobs/' + encodeURIComponent(id));
      const j = data.job;
      document.getElementById('detailSummary').innerHTML =
        '<div class="kv-item"><span class="muted">Status</span><span class="mono">' + esc(j.status) + '</span></div>' +
        '<div class="kv-item"><span class="muted">Branch</span><span class="mono">' + esc(j.branch_name || '—') + '</span></div>' +
        '<div class="kv-item"><span class="muted">Repo</span><span class="mono">' + esc(j.repo_path) + '</span></div>' +
        (j.last_error ? '<div class="kv-item"><span class="muted">Last error</span><span class="mono" style="color:var(--danger-text);">' + esc(j.last_error) + '</span></div>' : '') +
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
        '<td>' + esc(n.title) + (n.error ? '<div class="path" style="color:var(--danger-text);">' + esc(n.error) + '</div>' : '') + '</td>' +
        '<td><span class="badge ' + (n.ok ? 'live' : 'err') + '"><span class="status-dot ' + (n.ok ? 'live' : 'err') + '"></span>' + (n.ok ? '✓ sent' : '× failed') + '</span></td>' +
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
          '<td><div style="font-weight:600;">' + esc(p.name) + '</div><div class="path">' + esc(p.path) + '</div></td>' +
          '<td>' + formatRunners(p.runners) + '</td>' +
          '<td class="mono muted">' + esc(gitLabel) + '</td>' +
          '<td style="font-size:0.78125rem;">' + ckpt + '</td>' +
          '<td><div class="row-actions">' +
            (p.exists ? '<button type="button" class="small" data-proj-act="connect" data-path="' + esc(p.path) + '">Connect</button>' : '') +
            (anyProjConn ? '<button type="button" class="small danger-text" data-proj-act="disconnect" data-path="' + esc(p.path) + '">Disconnect</button>' : '') +
            (p.registered ? '<button type="button" class="ghost small" data-proj-act="remove" data-path="' + esc(p.path) + '">Remove</button>' : '') +
          '</div></td>' +
        '</tr>';
      }).join('');
      wrap.innerHTML = '<table><thead><tr><th>Project</th><th>Running In</th><th>Git</th><th>Checkpoint</th><th>Actions</th></tr></thead><tbody>' + rows + '</tbody></table>';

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
      const digits = (phone || '').replace(/\\D/g, '');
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
        : 'Instant mobile push via ntfy app';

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
      document.getElementById('cfgTelemetryEnabled').checked = cfg.telemetry?.enabled !== false;
      if (cfg.telemetry?.emailOptIn) {
        const fbNameEl = document.getElementById('fbName');
        const fbEmailEl = document.getElementById('fbEmail');
        if (fbNameEl && !fbNameEl.value && cfg.telemetry.name) fbNameEl.value = cfg.telemetry.name;
        if (fbEmailEl && !fbEmailEl.value && cfg.telemetry.email) fbEmailEl.value = cfg.telemetry.email;
      }
      document.getElementById('cfgHeartbeat').value = cfg.heartbeatSeconds;
      document.getElementById('cfgBuffer').value = cfg.safetyBufferSeconds;
      document.getElementById('cfgMaxRuntime').value = cfg.maxRuntimeMinutes;
      document.getElementById('cfgMaxTurns').value = cfg.maxTurns;
      document.getElementById('cfgMaxErrors').value = cfg.maxConsecutiveErrors;
      document.getElementById('cfgMaxRequeues').value = cfg.maxRequeues;
      document.getElementById('cfgBackoff').value = (cfg.fallbackBackoffMinutes || [30, 60, 120]).join(', ');

      document.getElementById('serviceDot').className = 'status-dot ' + (data.serviceInstalled ? 'live' : '');
      document.getElementById('serviceBadge').className = 'badge ' + (data.serviceInstalled ? 'live' : '');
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
      const dotCls = 'status-dot ' + (state.daemonRunning ? 'live' : '');
      document.getElementById('daemonDot').className = dotCls;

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

      const waitingJob = state.jobs.find((j) => ['waiting', 'pending'].includes(j.status));
      document.getElementById('statNextReset').textContent = waitingJob
        ? ('next: ' + formatCountdown(waitingJob.resume_at_utc, waitingJob.status))
        : 'idle';
      const attn = data.counts?.attention ?? 0;
      document.getElementById('statAttentionLabel').textContent = attn > 0 ? (attn + ' need review') : 'isolated git';

      document.getElementById('btnQuickConnect').style.display =
        connCount < instCount ? 'inline-flex' : 'none';

      const n = data.notifications || {};
      const enabledCount = [
        n.desktop,
        n.mobilePush?.enabled,
        n.sms?.enabled,
        n.whatsapp?.enabled,
        n.telegram?.enabled,
        n.discord?.enabled,
        n.webhook?.enabled,
      ].filter(Boolean).length;
      document.getElementById('navNotifCount').textContent = String(enabledCount);

      const alertBadgeCount = (data.counts?.waiting ?? 0) + (data.counts?.running ?? 0) + attn;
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
          telemetry: { enabled: document.getElementById('cfgTelemetryEnabled').checked },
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

  document.querySelectorAll('#feedbackRatingGroup .rating-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const val = Number(btn.dataset.rating);
      state.feedbackRating = state.feedbackRating === val ? null : val;
      document.querySelectorAll('#feedbackRatingGroup .rating-btn').forEach((b) => {
        const active = Number(b.dataset.rating) === state.feedbackRating;
        b.classList.toggle('active', active);
        b.setAttribute('aria-pressed', active ? 'true' : 'false');
      });
    });
  });

  document.getElementById('feedbackForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = document.getElementById('btnSendFeedback');
    const statusEl = document.getElementById('fbStatus');
    const message = document.getElementById('fbMessage').value.trim();
    const email = document.getElementById('fbEmail').value.trim();
    const name = document.getElementById('fbName').value.trim();
    const topic = document.getElementById('fbTopic').value;
    const emailOptIn = document.getElementById('fbEmailOptIn').checked;

    statusEl.className = 'feedback-status';
    if (message.length < 4) {
      statusEl.className = 'feedback-status err';
      statusEl.textContent = 'Please write a short message before sending.';
      return;
    }
    if (emailOptIn && !email) {
      statusEl.className = 'feedback-status err';
      statusEl.textContent = 'Enter your email address to opt in to release updates, or uncheck the box.';
      return;
    }

    btn.disabled = true;
    statusEl.textContent = 'Sending feedback…';
    try {
      await api('/api/feedback', {
        method: 'POST',
        body: JSON.stringify({
          rating: state.feedbackRating,
          topic,
          name,
          email,
          emailOptIn,
          message,
        }),
      });
      document.getElementById('fbMessage').value = '';
      state.feedbackRating = null;
      document.querySelectorAll('#feedbackRatingGroup .rating-btn').forEach((b) => {
        b.classList.remove('active');
        b.setAttribute('aria-pressed', 'false');
      });
      statusEl.className = 'feedback-status ok';
      statusEl.textContent = 'Thanks! Your feedback was sent directly to the RelayCode team.';
      showToast('Feedback sent');
    } catch (err) {
      statusEl.className = 'feedback-status err';
      statusEl.textContent = err.message;
      showToast(err.message, true);
    } finally {
      btn.disabled = false;
    }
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

  const SUPPORT_CONFIG = {
    upiId: 'dharunroshan68@oksbi',
    buyMeACoffeeUrl: '',
    kofiUrl: '',
    githubSponsorsUrl: '',
  };
  const SUPPORT_PRESETS = {
    INR: [50, 100, 250, 500],
    USD: [2, 5, 10, 25],
  };
  const supportState = { cur: 'INR', amount: 100, showQr: false };
  const supportBackdrop = document.getElementById('supportBackdrop');
  const supportArtPane = document.getElementById('supportArtPane');
  const supportQrPane = document.getElementById('supportQrPane');
  const supportPresetsEl = document.getElementById('supportPresets');
  const supportCustomEl = document.getElementById('supportCustomAmt');
  const supportPrefixEl = document.getElementById('supportCurPrefix');
  const supportActionBtn = document.getElementById('btnSupportAction');
  const supportNoteEl = document.getElementById('supportNote');
  const supportUpiLinkEl = document.getElementById('supportUpiDeepLink');
  let supportOpenerEl = null;

  function buildUpiUri(amt) {
    let u = 'upi://pay?pa=' + encodeURIComponent(SUPPORT_CONFIG.upiId) + '&pn=RelayCode&cu=INR';
    if (amt > 0) u += '&am=' + encodeURIComponent(String(amt));
    u += '&tn=' + encodeURIComponent('Support RelayCode');
    return u;
  }

  function setSupportStage(showQr) {
    supportState.showQr = showQr;
    supportArtPane.hidden = showQr;
    supportQrPane.hidden = !showQr;
    if (supportUpiLinkEl) supportUpiLinkEl.hidden = Boolean(showQr && supportState.cur === 'INR' && supportState.amount > 0);
    updateSupportCta();
  }

  function refreshUpiPanel(amt) {
    if (!SUPPORT_CONFIG.upiId) return;
    supportUpiLinkEl.href = buildUpiUri(supportState.cur === 'INR' ? amt : 0);
  }

  function curSymbol() { return supportState.cur === 'USD' ? '$' : '₹'; }

  function updateSupportCta() {
    const sym = curSymbol();
    const amt = Math.max(0, Number(supportState.amount) || 0);
    supportPrefixEl.textContent = sym;
    if (supportUpiLinkEl) supportUpiLinkEl.hidden = Boolean(supportState.showQr && supportState.cur === 'INR' && amt > 0);
    if (amt === 0) {
      supportActionBtn.textContent = 'Continue free';
      return;
    }
    if (supportState.cur === 'INR' && supportState.showQr) {
      supportActionBtn.textContent = 'Open UPI app · ₹' + amt;
      return;
    }
    supportActionBtn.textContent = supportState.cur === 'INR'
      ? ('Show UPI QR · ₹' + amt)
      : ('Support · $' + amt);
  }

  function renderSupportPresets() {
    const sym = curSymbol();
    const list = SUPPORT_PRESETS[supportState.cur] || SUPPORT_PRESETS.INR;
    supportPresetsEl.innerHTML = list.map((val) => {
      const act = !supportCustomEl.value && supportState.amount === val ? ' active' : '';
      return '<button type="button" class="support-pill' + act + '" data-amt="' + val + '">' + sym + val + '</button>';
    }).join('');
    supportPresetsEl.querySelectorAll('button[data-amt]').forEach((btn) => {
      btn.addEventListener('click', () => {
        supportCustomEl.value = '';
        supportState.amount = Number(btn.dataset.amt);
        supportNoteEl.className = 'support-note';
        renderSupportPresets();
      });
    });
    updateSupportCta();
    refreshUpiPanel(supportState.amount);
  }

  function openSupportModal(opener) {
    supportOpenerEl = opener || document.activeElement;
    supportNoteEl.className = 'support-note';
    setSupportStage(false);
    renderSupportPresets();
    supportBackdrop.classList.add('open');
    supportBackdrop.setAttribute('aria-hidden', 'false');
    setTimeout(() => document.getElementById('btnCloseSupport').focus(), 40);
  }

  function closeSupportModal() {
    if (document.getElementById('chkSupportNever').checked) {
      try { localStorage.setItem('rc_support_dismissed', '1'); } catch {}
    }
    supportBackdrop.classList.remove('open');
    supportBackdrop.setAttribute('aria-hidden', 'true');
    if (supportOpenerEl && typeof supportOpenerEl.focus === 'function') supportOpenerEl.focus();
  }

  document.getElementById('btnOpenSupport').addEventListener('click', (e) => openSupportModal(e.currentTarget));
  document.getElementById('btnCloseSupport').addEventListener('click', closeSupportModal);
  document.getElementById('btnSupportSkip').addEventListener('click', closeSupportModal);
  document.getElementById('btnStageBack').addEventListener('click', () => setSupportStage(false));
  supportBackdrop.addEventListener('click', (e) => { if (e.target === supportBackdrop) closeSupportModal(); });
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && supportBackdrop.classList.contains('open')) closeSupportModal();
  });

  document.querySelectorAll('.support-cur-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      supportState.cur = btn.dataset.cur === 'USD' ? 'USD' : 'INR';
      supportCustomEl.value = '';
      supportState.amount = supportState.cur === 'USD' ? 5 : 100;
      document.querySelectorAll('.support-cur-btn').forEach((b) => b.classList.toggle('active', b === btn));
      supportNoteEl.className = 'support-note';
      setSupportStage(false);
      renderSupportPresets();
    });
  });

  supportCustomEl.addEventListener('input', () => {
    const val = Number(supportCustomEl.value);
    supportState.amount = Number.isFinite(val) && val >= 0 ? Math.floor(val) : 0;
    renderSupportPresets();
  });

  supportActionBtn.addEventListener('click', () => {
    const amt = Math.max(0, Number(supportState.amount) || 0);
    if (amt === 0) {
      closeSupportModal();
      showToast('Enjoy RelayCode — free forever');
      return;
    }
    if (supportState.cur === 'INR' && SUPPORT_CONFIG.upiId) {
      refreshUpiPanel(amt);
      if (supportState.showQr) {
        window.location.href = buildUpiUri(amt);
      } else {
        setSupportStage(true);
        supportNoteEl.className = 'support-note';
      }
      return;
    }
    const extUrl = SUPPORT_CONFIG.buyMeACoffeeUrl || SUPPORT_CONFIG.kofiUrl || SUPPORT_CONFIG.githubSponsorsUrl;
    if (extUrl) {
      window.open(extUrl, '_blank', 'noopener,noreferrer');
      supportNoteEl.textContent = 'Opened payment page in a new tab.';
      supportNoteEl.className = 'support-note show';
      return;
    }
    refreshUpiPanel(0);
    setSupportStage(true);
    supportNoteEl.textContent = 'Card link coming soon — scan UPI or star on GitHub.';
    supportNoteEl.className = 'support-note show';
  });

  document.getElementById('btnCopyUpiId').addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    try {
      await navigator.clipboard.writeText(SUPPORT_CONFIG.upiId);
    } catch {
      // ignore
    }
    btn.textContent = 'Copied';
    showToast('Copied UPI ID: ' + SUPPORT_CONFIG.upiId);
    setTimeout(() => { btn.textContent = 'Copy'; }, 1800);
  });

  try {
    if (!localStorage.getItem('rc_support_dismissed')) {
      setTimeout(() => {
        if (!supportBackdrop.classList.contains('open') && !sheetOpen) openSupportModal();
      }, 2800);
    }
  } catch {}

  const initialActive = document.querySelector('.menu-btn.active');
  if (initialActive) positionNavPill(initialActive, true);
  void refreshAll();
})();
</script>
</body>
</html>
`;
}
