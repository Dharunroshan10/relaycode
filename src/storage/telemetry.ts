import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AgentName } from '../types/checkpoint.js';
import { loadRawGlobalConfig } from './config.js';
import { getRelaycodeHome } from './paths.js';

export const DEFAULT_TELEMETRY_API_BASE = 'https://relaycode-pi.vercel.app';
const APP_VERSION = '0.1.0';
const PING_INTERVAL_MS = 6 * 60 * 60 * 1000;

interface InstallIdentityFile {
  installId: string;
  createdAt: string;
  lastPingAt?: string;
}

function getInstallIdentityPath(): string {
  return path.join(getRelaycodeHome(), 'install.json');
}

export function deriveStableInstallId(seed?: {
  platform?: string;
  arch?: string;
  hostname?: string;
  username?: string;
}): string {
  let username = seed?.username ?? '';
  if (!username) {
    try {
      username = os.userInfo().username;
    } catch {
      username = process.env.USERNAME || process.env.USER || '';
    }
  }
  const raw = [
    'relaycode-install-v1',
    (seed?.platform ?? process.platform).toLowerCase(),
    (seed?.arch ?? process.arch).toLowerCase(),
    (seed?.hostname ?? os.hostname()).toLowerCase(),
    username.toLowerCase(),
  ].join(':');
  return crypto.createHash('sha256').update(raw).digest('hex').slice(0, 24);
}

export function getOrCreateInstallId(): string {
  const filePath = getInstallIdentityPath();
  if (fs.existsSync(filePath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8')) as Partial<InstallIdentityFile>;
      if (typeof parsed.installId === 'string' && /^[a-f0-9]{16,64}$/i.test(parsed.installId)) {
        return parsed.installId.toLowerCase();
      }
    } catch {
      // Regenerate below
    }
  }
  const installId = deriveStableInstallId();
  try {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    const data: InstallIdentityFile = { installId, createdAt: new Date().toISOString() };
    fs.writeFileSync(filePath, JSON.stringify(data, null, 2) + '\n', 'utf8');
  } catch {
    // Non-fatal
  }
  return installId;
}

function readLastPingMs(): number {
  const filePath = getInstallIdentityPath();
  if (!fs.existsSync(filePath)) return 0;
  try {
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8')) as Partial<InstallIdentityFile>;
    const ms = parsed.lastPingAt ? Date.parse(parsed.lastPingAt) : 0;
    return Number.isFinite(ms) ? ms : 0;
  } catch {
    return 0;
  }
}

function writeLastPingNow(installId: string): void {
  const filePath = getInstallIdentityPath();
  try {
    let createdAt = new Date().toISOString();
    if (fs.existsSync(filePath)) {
      const prev = JSON.parse(fs.readFileSync(filePath, 'utf8')) as Partial<InstallIdentityFile>;
      if (prev.createdAt) createdAt = prev.createdAt;
    }
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(
      filePath,
      JSON.stringify({ installId, createdAt, lastPingAt: new Date().toISOString() }, null, 2) + '\n',
      'utf8',
    );
  } catch {
    // Non-fatal
  }
}

export function getTelemetryApiBase(): string {
  const custom = process.env.RELAYCODE_API_BASE?.trim();
  if (custom) return custom.replace(/\/+$/, '');
  return DEFAULT_TELEMETRY_API_BASE;
}

export interface TelemetryPingOptions {
  agents?: AgentName[];
  email?: string;
  name?: string;
  emailOptIn?: boolean;
  force?: boolean;
  fetchImpl?: (
    url: string,
    init: { method: string; headers: Record<string, string>; body: string; signal?: AbortSignal },
  ) => Promise<{ ok: boolean; status: number }>;
  apiBase?: string;
}

export async function sendTelemetryPing(opts: TelemetryPingOptions = {}): Promise<boolean> {
  if (process.env.RELAYCODE_NO_TELEMETRY === '1') return false;
  if (!opts.fetchImpl && (process.env.VITEST || process.env.NODE_ENV === 'test')) return false;

  try {
    const cfg = loadRawGlobalConfig();
    if (cfg.telemetry?.enabled === false && !opts.emailOptIn) return false;
  } catch {
    // Ignore invalid config read
  }

  const installId = getOrCreateInstallId();
  if (!opts.force && !opts.emailOptIn) {
    const lastMs = readLastPingMs();
    if (lastMs > 0 && Date.now() - lastMs < PING_INTERVAL_MS) {
      return false;
    }
  }

  const base = (opts.apiBase ?? getTelemetryApiBase()).replace(/\/+$/, '');
  const fetchFn = opts.fetchImpl ?? fetch;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4000);
  try {
    const r = await fetchFn(`${base}/api/telemetry`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        installId,
        version: APP_VERSION,
        os: process.platform,
        arch: process.arch,
        agents: opts.agents ?? [],
        email: opts.emailOptIn ? (opts.email ?? '') : '',
        name: opts.emailOptIn ? (opts.name ?? '') : '',
        emailOptIn: opts.emailOptIn === true,
        incrementLaunch: !opts.emailOptIn,
      }),
      signal: controller.signal,
    });
    if (r.ok) {
      writeLastPingNow(installId);
      return true;
    }
    return false;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}
