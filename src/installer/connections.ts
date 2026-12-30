import { execFile } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { parse as parseToml } from 'smol-toml';
import { getAdapter, getAllAdapters } from '../adapters/registry.js';
import type { AgentName } from '../types/checkpoint.js';
import { resolveRelaycodeInvocation } from './detect.js';
import {
  installSkillFiles,
  mergeAntigravityHooks,
  mergeClaudeSettings,
  mergeCodexConfigToml,
  mergeCodexHooksJson,
  mergeMcpConfig,
  uninstallSkillFiles,
  unmergeAntigravityHooks,
  unmergeClaudeSettings,
  unmergeCodexConfigToml,
  unmergeCodexHooksJson,
  unmergeMcpConfig,
  type MergeResult,
} from './merge-configs.js';

const execFileAsync = promisify(execFile);

export type ConnectionState = 'connected' | 'partial' | 'disconnected';

export interface ConnectionFileCheck {
  kind: 'hooks' | 'mcp' | 'skill';
  label: string;
  filePath: string;
  exists: boolean;
  connected: boolean;
}

export interface AgentAccountStatus {
  loggedIn: boolean | 'unknown';
  authMethod: string;
  accountLabel: string;
  accountFingerprint: string | null;
  checkedAt: string;
}

export interface AgentConnectionReport {
  agent: AgentName;
  displayName: string;
  cliInstalled: boolean;
  cliBinaryPath: string | null;
  cliVersion: string | null;
  ideInstalled: boolean;
  idePath: string | null;
  headlessReady: boolean;
  account: AgentAccountStatus;
  global: {
    status: ConnectionState;
    hooksConnected: boolean;
    mcpConnected: boolean;
    skillConnected: boolean;
    files: ConnectionFileCheck[];
  };
  project: {
    projectPath: string;
    status: ConnectionState;
    hooksConnected: boolean;
    mcpConnected: boolean;
    skillConnected: boolean;
    files: ConnectionFileCheck[];
  };
}

function shortHash(value: string | Buffer): string {
  return crypto.createHash('sha256').update(value).digest('hex').slice(0, 8);
}

export function maskEmailOrId(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (trimmed.includes('@')) {
    // Show full email on local-only dashboard so similar accounts are clearly distinguishable
    return trimmed;
  }
  if (trimmed.length <= 6) return '***';
  return `${trimmed.slice(0, 3)}...${trimmed.slice(-2)}`;
}

function tryDecodeJwtEmail(jwt: string): { email?: string; sub?: string } {
  try {
    const parts = jwt.split('.');
    if (parts.length < 2 || !parts[1]) return {};
    const payloadJson = Buffer.from(parts[1], 'base64url').toString('utf8');
    const payload = JSON.parse(payloadJson) as Record<string, unknown>;
    const email =
      typeof payload.email === 'string'
        ? payload.email
        : payload['https://api.openai.com/profile'] &&
            typeof (payload['https://api.openai.com/profile'] as Record<string, unknown>).email === 'string'
          ? String((payload['https://api.openai.com/profile'] as Record<string, unknown>).email)
          : undefined;
    const sub = typeof payload.sub === 'string' ? payload.sub : undefined;
    return { email, sub };
  } catch {
    return {};
  }
}

function detectIdeInstallation(agent: AgentName, homeDir: string): { installed: boolean; idePath: string | null } {
  const localAppData = process.env.LOCALAPPDATA ?? path.join(homeDir, 'AppData', 'Local');
  const programFiles = process.env.ProgramFiles ?? 'C:\\Program Files';

  const checkCandidates = (candidates: string[], prefixDirs?: Array<{ dir: string; prefix: string }>) => {
    for (const c of candidates) {
      if (fs.existsSync(c)) return { installed: true, idePath: c };
    }
    if (prefixDirs) {
      for (const { dir, prefix } of prefixDirs) {
        if (!fs.existsSync(dir)) continue;
        try {
          const hit = fs.readdirSync(dir).find((entry) => entry.toLowerCase().startsWith(prefix));
          if (hit) return { installed: true, idePath: path.join(dir, hit) };
        } catch {
          // Ignore unreadable dirs
        }
      }
    }
    return { installed: false, idePath: null };
  };

  if (agent === 'antigravity') {
    return checkCandidates([
      path.join(localAppData, 'Programs', 'Antigravity', 'Antigravity.exe'),
      path.join(programFiles, 'Antigravity', 'Antigravity.exe'),
      '/Applications/Antigravity.app',
      '/usr/bin/antigravity',
      path.join(homeDir, '.gemini', 'antigravity-ide'),
      path.join(homeDir, '.gemini', 'antigravity'),
    ]);
  }

  if (agent === 'claude-code') {
    return checkCandidates(
      [path.join(homeDir, '.claude', 'ide')],
      [
        { dir: path.join(homeDir, '.vscode', 'extensions'), prefix: 'anthropic.claude-code' },
        { dir: path.join(homeDir, '.cursor', 'extensions'), prefix: 'anthropic.claude-code' },
      ],
    );
  }

  return checkCandidates(
    [
      path.join(localAppData, 'Programs', 'OpenAI', 'Codex'),
      '/Applications/Codex.app',
      path.join(homeDir, '.codex', 'app-server-control'),
    ],
    [
      { dir: path.join(homeDir, '.vscode', 'extensions'), prefix: 'openai.chatgpt' },
      { dir: path.join(homeDir, '.cursor', 'extensions'), prefix: 'openai.chatgpt' },
    ],
  );
}

interface CachedAccountEntry {
  cacheKey: string;
  expiresAt: number;
  status: AgentAccountStatus;
}

const accountStatusCache = new Map<string, CachedAccountEntry>();

function fileMtimeKey(filePath: string): string {
  try {
    if (!fs.existsSync(filePath)) return 'missing';
    const st = fs.statSync(filePath);
    return `${st.size}:${Math.round(st.mtimeMs)}`;
  } catch {
    return 'err';
  }
}

export async function inspectAgentAccount(
  agent: AgentName,
  homeDir: string = os.homedir(),
  opts?: { bypassCache?: boolean; skipCliSubprocess?: boolean },
): Promise<AgentAccountStatus> {
  const now = Date.now();
  const checkedAt = new Date(now).toISOString();

  if (agent === 'antigravity') {
    const appStorageCandidates = [
      ...(homeDir === os.homedir() && process.env.APPDATA
        ? [path.join(process.env.APPDATA, 'Antigravity', 'app_storage.json')]
        : []),
      path.join(homeDir, 'AppData', 'Roaming', 'Antigravity', 'app_storage.json'),
      path.join(homeDir, 'Library', 'Application Support', 'Antigravity', 'app_storage.json'),
      path.join(homeDir, '.config', 'Antigravity', 'app_storage.json'),
    ];
    for (const appStoragePath of appStorageCandidates) {
      if (!fs.existsSync(appStoragePath)) continue;
      try {
        const parsed = JSON.parse(fs.readFileSync(appStoragePath, 'utf8')) as Record<string, unknown>;
        const liveUser =
          typeof parsed['agy.onboarding.lastLoginUsername'] === 'string'
            ? parsed['agy.onboarding.lastLoginUsername'].trim()
            : '';
        if (liveUser) {
          return {
            loggedIn: true,
            authMethod: 'antigravity_ide',
            accountLabel: `Google (${maskEmailOrId(liveUser)})`,
            accountFingerprint: shortHash(`antigravity:ide:${liveUser.toLowerCase()}`),
            checkedAt,
          };
        }
      } catch {
        // Fall through to next candidate
      }
    }

    const accountsFile = path.join(homeDir, '.gemini', 'google_accounts.json');
    if (fs.existsSync(accountsFile)) {
      try {
        const parsed = JSON.parse(fs.readFileSync(accountsFile, 'utf8')) as Record<string, unknown>;
        const active = typeof parsed.active === 'string' ? parsed.active.trim() : '';
        if (active) {
          return {
            loggedIn: true,
            authMethod: 'google_account',
            accountLabel: `Google (${maskEmailOrId(active)})`,
            accountFingerprint: shortHash(`antigravity:google:${active.toLowerCase()}`),
            checkedAt,
          };
        }
      } catch {
        // Fall through
      }
    }
    if (process.env.GEMINI_API_KEY?.trim() || process.env.GOOGLE_API_KEY?.trim()) {
      const keyVal = (process.env.GEMINI_API_KEY ?? process.env.GOOGLE_API_KEY ?? '').trim();
      const source = process.env.GEMINI_API_KEY ? 'GEMINI_API_KEY' : 'GOOGLE_API_KEY';
      return {
        loggedIn: true,
        authMethod: 'api_key',
        accountLabel: `API Key (${source})`,
        accountFingerprint: shortHash(`antigravity:key:${keyVal}`),
        checkedAt,
      };
    }
    const agyDir = path.join(homeDir, '.gemini', 'antigravity');
    if (fs.existsSync(agyDir)) {
      return {
        loggedIn: 'unknown',
        authMethod: 'ide_session',
        accountLabel: 'Antigravity IDE profile active',
        accountFingerprint: shortHash(`antigravity:dir:${fileMtimeKey(agyDir)}`),
        checkedAt,
      };
    }
    return {
      loggedIn: false,
      authMethod: 'none',
      accountLabel: 'Not signed in',
      accountFingerprint: null,
      checkedAt,
    };
  }

  if (agent === 'claude-code') {
    const claudeJson = path.join(homeDir, '.claude.json');
    const credJson = path.join(homeDir, '.claude', '.credentials.json');
    const cacheKey = `${homeDir}|${fileMtimeKey(claudeJson)}|${fileMtimeKey(credJson)}|${Boolean(process.env.ANTHROPIC_API_KEY)}`;
    const cached = accountStatusCache.get('claude-code');
    if (!opts?.bypassCache && cached && cached.cacheKey === cacheKey && cached.expiresAt > now) {
      return cached.status;
    }

    let oauthEmail = '';
    let oauthUuid = '';
    let userId = '';
    if (fs.existsSync(claudeJson)) {
      try {
        const parsed = JSON.parse(fs.readFileSync(claudeJson, 'utf8')) as Record<string, unknown>;
        if (typeof parsed.userID === 'string') userId = parsed.userID;
        if (parsed.oauthAccount && typeof parsed.oauthAccount === 'object') {
          const oa = parsed.oauthAccount as Record<string, unknown>;
          if (typeof oa.emailAddress === 'string') oauthEmail = oa.emailAddress;
          else if (typeof oa.email === 'string') oauthEmail = oa.email;
          if (typeof oa.accountUuid === 'string') oauthUuid = oa.accountUuid;
        }
      } catch {
        // Ignore parse errors
      }
    }

    let cliLogged: boolean | null = null;
    let cliMethod = '';
    let cliSource = '';
    let cliEmail = '';

    if (!opts?.skipCliSubprocess && homeDir === os.homedir()) {
      try {
        const { stdout } = await execFileAsync('claude', ['auth', 'status'], {
          timeout: 3_000,
          windowsHide: true,
        });
        const info = JSON.parse(stdout.trim()) as Record<string, unknown>;
        if (typeof info.loggedIn === 'boolean') cliLogged = info.loggedIn;
        if (typeof info.authMethod === 'string') cliMethod = info.authMethod;
        if (typeof info.apiKeySource === 'string') cliSource = info.apiKeySource;
        if (typeof info.email === 'string') cliEmail = info.email;
      } catch {
        // CLI not installed or timed out; rely on local metadata
      }
    }

    const email = cliEmail || oauthEmail;
    let status: AgentAccountStatus;

    if (cliLogged === true || email || oauthUuid) {
      const method = cliMethod || (email || oauthUuid ? 'oauth' : 'session');
      const label = email
        ? `Claude (${maskEmailOrId(email)})`
        : cliSource
          ? `${method} (${cliSource})`
          : `Logged in (${method})`;
      const fpSeed = [
        'claude',
        method,
        email.toLowerCase(),
        oauthUuid,
        cliSource,
        process.env.ANTHROPIC_API_KEY ? shortHash(process.env.ANTHROPIC_API_KEY) : '',
        userId,
        fileMtimeKey(credJson),
      ].join(':');
      status = {
        loggedIn: true,
        authMethod: method,
        accountLabel: label,
        accountFingerprint: shortHash(fpSeed),
        checkedAt,
      };
    } else if (process.env.ANTHROPIC_API_KEY?.trim()) {
      status = {
        loggedIn: true,
        authMethod: 'api_key',
        accountLabel: 'API Key (ANTHROPIC_API_KEY)',
        accountFingerprint: shortHash(`claude:apikey:${process.env.ANTHROPIC_API_KEY.trim()}`),
        checkedAt,
      };
    } else if (cliLogged === false) {
      status = {
        loggedIn: false,
        authMethod: 'none',
        accountLabel: 'Not signed in',
        accountFingerprint: null,
        checkedAt,
      };
    } else {
      status = {
        loggedIn: fs.existsSync(credJson) ? true : false,
        authMethod: fs.existsSync(credJson) ? 'credentials_file' : 'none',
        accountLabel: fs.existsSync(credJson) ? 'Credentials present' : 'Not signed in',
        accountFingerprint: fs.existsSync(credJson)
          ? shortHash(fs.readFileSync(credJson))
          : null,
        checkedAt,
      };
    }

    accountStatusCache.set('claude-code', { cacheKey, expiresAt: now + 15_000, status });
    return status;
  }

  // Codex account inspection
  const authFile = path.join(homeDir, '.codex', 'auth.json');
  const cacheKey = `${homeDir}|${fileMtimeKey(authFile)}|${Boolean(process.env.OPENAI_API_KEY)}`;
  const cached = accountStatusCache.get('codex');
  if (!opts?.bypassCache && cached && cached.cacheKey === cacheKey && cached.expiresAt > now) {
    return cached.status;
  }

  let authFileHash: string | null = null;
  let jwtEmail: string | undefined;
  let jwtSub: string | undefined;
  let hasApiKeyInAuthFile = false;
  let hasTokensInAuthFile = false;

  if (fs.existsSync(authFile)) {
    try {
      const rawBuf = fs.readFileSync(authFile);
      authFileHash = shortHash(rawBuf);
      const parsed = JSON.parse(rawBuf.toString('utf8')) as Record<string, unknown>;
      if (typeof parsed.OPENAI_API_KEY === 'string' && parsed.OPENAI_API_KEY.trim()) {
        hasApiKeyInAuthFile = true;
      }
      const tokens =
        parsed.tokens && typeof parsed.tokens === 'object'
          ? (parsed.tokens as Record<string, unknown>)
          : parsed;
      const idToken =
        typeof tokens.id_token === 'string'
          ? tokens.id_token
          : typeof tokens.access_token === 'string'
            ? tokens.access_token
            : undefined;
      if (idToken) {
        hasTokensInAuthFile = true;
        const claims = tryDecodeJwtEmail(idToken);
        jwtEmail = claims.email;
        jwtSub = claims.sub;
      }
      if (typeof tokens.account_id === 'string' && tokens.account_id) {
        hasTokensInAuthFile = true;
        jwtSub = jwtSub ?? tokens.account_id;
      }
    } catch {
      // Non-fatal
    }
  }

  let cliNote = '';
  if (!opts?.skipCliSubprocess && homeDir === os.homedir()) {
    try {
      const res = await execFileAsync('codex', ['login', 'status'], {
        timeout: 3_000,
        windowsHide: true,
      });
      cliNote = `${res.stdout} ${res.stderr}`.trim();
    } catch (err) {
      const e = err as { stdout?: string; stderr?: string };
      cliNote = `${e.stdout ?? ''} ${e.stderr ?? ''}`.trim();
    }
  }

  let status: AgentAccountStatus;
  if (hasTokensInAuthFile || /logged in using chatgpt/i.test(cliNote)) {
    const label = jwtEmail
      ? `ChatGPT (${maskEmailOrId(jwtEmail)})`
      : 'Logged in (ChatGPT OAuth)';
    const fpSeed = jwtEmail || jwtSub ? `codex:chatgpt:${jwtEmail ?? ''}:${jwtSub ?? ''}` : `codex:file:${authFileHash ?? cliNote}`;
    status = {
      loggedIn: true,
      authMethod: 'chatgpt_oauth',
      accountLabel: label,
      accountFingerprint: shortHash(fpSeed),
      checkedAt,
    };
  } else if (hasApiKeyInAuthFile || process.env.OPENAI_API_KEY?.trim() || /api key/i.test(cliNote)) {
    const fpSeed = process.env.OPENAI_API_KEY?.trim()
      ? `codex:envkey:${process.env.OPENAI_API_KEY.trim()}`
      : `codex:authfile:${authFileHash ?? 'key'}`;
    status = {
      loggedIn: true,
      authMethod: 'api_key',
      accountLabel: 'API Key (OPENAI_API_KEY)',
      accountFingerprint: shortHash(fpSeed),
      checkedAt,
    };
  } else {
    status = {
      loggedIn: false,
      authMethod: 'none',
      accountLabel: 'Not signed in',
      accountFingerprint: null,
      checkedAt,
    };
  }

  accountStatusCache.set('codex', { cacheKey, expiresAt: now + 15_000, status });
  return status;
}

function checkAntigravityHooksFile(filePath: string): boolean {
  if (!fs.existsSync(filePath)) return false;
  try {
    const obj = JSON.parse(fs.readFileSync(filePath, 'utf8')) as Record<string, unknown>;
    const rc = obj.relaycode as Record<string, unknown> | undefined;
    if (!rc || typeof rc !== 'object' || rc.enabled === false) return false;
    return Array.isArray(rc.Stop) && rc.Stop.length > 0;
  } catch {
    return false;
  }
}

function checkMcpConfigFile(filePath: string): boolean {
  if (!fs.existsSync(filePath)) return false;
  try {
    const obj = JSON.parse(fs.readFileSync(filePath, 'utf8')) as Record<string, unknown>;
    const servers = obj.mcpServers as Record<string, unknown> | undefined;
    return Boolean(servers && typeof servers === 'object' && servers.relaycode);
  } catch {
    return false;
  }
}

function checkClaudeHooksFile(filePath: string): boolean {
  if (!fs.existsSync(filePath)) return false;
  try {
    const obj = JSON.parse(fs.readFileSync(filePath, 'utf8')) as Record<string, unknown>;
    const hooks = obj.hooks as Record<string, unknown> | undefined;
    if (!hooks || !Array.isArray(hooks.StopFailure)) return false;
    return hooks.StopFailure.some((group) => {
      if (!group || typeof group !== 'object') return false;
      const g = group as Record<string, unknown>;
      return (
        Array.isArray(g.hooks) &&
        g.hooks.some(
          (h) =>
            h &&
            typeof h === 'object' &&
            typeof (h as Record<string, unknown>).command === 'string' &&
            String((h as Record<string, unknown>).command).includes('hook-event'),
        )
      );
    });
  } catch {
    return false;
  }
}

function checkCodexHooksFile(filePath: string): boolean {
  if (!fs.existsSync(filePath)) return false;
  try {
    const obj = JSON.parse(fs.readFileSync(filePath, 'utf8')) as Record<string, unknown>;
    const hooks = obj.hooks as Record<string, unknown> | undefined;
    if (!hooks || !Array.isArray(hooks.Stop)) return false;
    return hooks.Stop.some((entry) => {
      if (!entry || typeof entry !== 'object') return false;
      const e = entry as Record<string, unknown>;
      return typeof e.command === 'string' && e.command.includes('hook-event');
    });
  } catch {
    return false;
  }
}

function checkCodexTomlFile(filePath: string): { mcp: boolean; hook: boolean } {
  if (!fs.existsSync(filePath)) return { mcp: false, hook: false };
  try {
    const text = fs.readFileSync(filePath, 'utf8');
    const parsed = parseToml(text) as Record<string, unknown>;
    const servers = parsed.mcp_servers as Record<string, unknown> | undefined;
    const mcp = Boolean(servers && typeof servers === 'object' && servers.relaycode);
    const hooks = parsed.hooks as Record<string, unknown> | undefined;
    const stopArr = hooks && Array.isArray(hooks.Stop) ? hooks.Stop : [];
    const hook = stopArr.some(
      (h) =>
        h &&
        typeof h === 'object' &&
        typeof (h as Record<string, unknown>).command === 'string' &&
        String((h as Record<string, unknown>).command).includes('hook-event'),
    );
    return { mcp, hook };
  } catch {
    return { mcp: false, hook: false };
  }
}

function summarizeState(hooks: boolean, mcp: boolean, skill: boolean, mcpRequired = true): ConnectionState {
  const flags = mcpRequired ? [hooks, mcp, skill] : [hooks, skill];
  if (flags.every(Boolean)) return 'connected';
  if (flags.some(Boolean)) return 'partial';
  return 'disconnected';
}

export function inspectScopeFiles(
  agent: AgentName,
  scope: 'global' | 'project',
  projectDir: string,
  homeDir: string,
): {
  status: ConnectionState;
  hooksConnected: boolean;
  mcpConnected: boolean;
  skillConnected: boolean;
  files: ConnectionFileCheck[];
} {
  const adapter = getAdapter(agent);
  const paths = adapter.getConfigPaths(scope, projectDir, homeDir);
  const skillMd = path.join(paths.skillDir, 'SKILL.md');
  const skillExists = fs.existsSync(skillMd);

  if (agent === 'antigravity') {
    const hooksPath = paths.hooksFile!;
    const mcpPath = paths.mcpConfigFile!;
    const hooksOk = checkAntigravityHooksFile(hooksPath);
    const mcpOk = checkMcpConfigFile(mcpPath);
    return {
      status: summarizeState(hooksOk, mcpOk, skillExists),
      hooksConnected: hooksOk,
      mcpConnected: mcpOk,
      skillConnected: skillExists,
      files: [
        { kind: 'hooks', label: 'Lifecycle Hooks', filePath: hooksPath, exists: fs.existsSync(hooksPath), connected: hooksOk },
        { kind: 'mcp', label: 'MCP Server', filePath: mcpPath, exists: fs.existsSync(mcpPath), connected: mcpOk },
        { kind: 'skill', label: 'RelayCode Skill', filePath: skillMd, exists: skillExists, connected: skillExists },
      ],
    };
  }

  if (agent === 'claude-code') {
    const hooksPath = paths.hooksFile!;
    const hooksOk = checkClaudeHooksFile(hooksPath);
    if (scope === 'global') {
      // Claude Code user-scoped MCP lives in ~/.claude.json (with ~/.claude/.mcp.json fallback)
      const userClaudeJson = path.join(homeDir, '.claude.json');
      const legacyMcp = paths.mcpConfigFile!;
      const userJsonMcpOk = checkMcpConfigFile(userClaudeJson);
      const legacyMcpOk = checkMcpConfigFile(legacyMcp);
      const mcpOk = userJsonMcpOk || legacyMcpOk;
      return {
        status: summarizeState(hooksOk, mcpOk, skillExists),
        hooksConnected: hooksOk,
        mcpConnected: mcpOk,
        skillConnected: skillExists,
        files: [
          { kind: 'hooks', label: 'StopFailure Hook', filePath: hooksPath, exists: fs.existsSync(hooksPath), connected: hooksOk },
          { kind: 'mcp', label: 'User MCP (~/.claude.json)', filePath: userClaudeJson, exists: fs.existsSync(userClaudeJson), connected: userJsonMcpOk },
          { kind: 'skill', label: 'RelayCode Skill', filePath: skillMd, exists: skillExists, connected: skillExists },
        ],
      };
    }

    const mcpPath = paths.mcpConfigFile!;
    const mcpOk = checkMcpConfigFile(mcpPath);
    return {
      status: summarizeState(hooksOk, mcpOk, skillExists),
      hooksConnected: hooksOk,
      mcpConnected: mcpOk,
      skillConnected: skillExists,
      files: [
        { kind: 'hooks', label: 'StopFailure Hook', filePath: hooksPath, exists: fs.existsSync(hooksPath), connected: hooksOk },
        { kind: 'mcp', label: 'Project MCP (.mcp.json)', filePath: mcpPath, exists: fs.existsSync(mcpPath), connected: mcpOk },
        { kind: 'skill', label: 'RelayCode Skill', filePath: skillMd, exists: skillExists, connected: skillExists },
      ],
    };
  }

  // Codex
  const hooksPath = paths.hooksFile!;
  const hooksJsonOk = checkCodexHooksFile(hooksPath);
  if (scope === 'global') {
    const tomlPath = paths.tomlConfigFile!;
    const tomlState = checkCodexTomlFile(tomlPath);
    const hooksOk = hooksJsonOk || tomlState.hook;
    const mcpOk = tomlState.mcp;
    return {
      status: summarizeState(hooksOk, mcpOk, skillExists),
      hooksConnected: hooksOk,
      mcpConnected: mcpOk,
      skillConnected: skillExists,
      files: [
        { kind: 'hooks', label: 'Stop Hook', filePath: hooksPath, exists: fs.existsSync(hooksPath), connected: hooksJsonOk },
        { kind: 'mcp', label: 'Codex TOML (MCP + Stop)', filePath: tomlPath, exists: fs.existsSync(tomlPath), connected: mcpOk && tomlState.hook },
        { kind: 'skill', label: 'RelayCode Skill', filePath: skillMd, exists: skillExists, connected: skillExists },
      ],
    };
  }

  return {
    status: summarizeState(hooksJsonOk, true, skillExists, false),
    hooksConnected: hooksJsonOk,
    mcpConnected: true,
    skillConnected: skillExists,
    files: [
      { kind: 'hooks', label: 'Project Stop Hook', filePath: hooksPath, exists: fs.existsSync(hooksPath), connected: hooksJsonOk },
      { kind: 'skill', label: 'Project Skill', filePath: skillMd, exists: skillExists, connected: skillExists },
    ],
  };
}

export async function inspectAllConnections(opts?: {
  projectDir?: string;
  homeDir?: string;
  bypassAccountCache?: boolean;
  skipCliSubprocess?: boolean;
}): Promise<AgentConnectionReport[]> {
  const projectDir = path.resolve(opts?.projectDir ?? process.cwd());
  const homeDir = path.resolve(opts?.homeDir ?? os.homedir());
  const adapters = getAllAdapters();

  return await Promise.all(
    adapters.map(async (adapter) => {
      const [cli, account] = await Promise.all([
        adapter.detectInstalled(),
        inspectAgentAccount(adapter.name, homeDir, {
          bypassCache: opts?.bypassAccountCache,
          skipCliSubprocess: opts?.skipCliSubprocess,
        }),
      ]);
      const ide = detectIdeInstallation(adapter.name, homeDir);
      const globalInfo = inspectScopeFiles(adapter.name, 'global', projectDir, homeDir);
      const projectInfo = inspectScopeFiles(adapter.name, 'project', projectDir, homeDir);

      return {
        agent: adapter.name,
        displayName: adapter.displayName,
        cliInstalled: cli.installed,
        cliBinaryPath: cli.binaryPath,
        cliVersion: cli.version,
        ideInstalled: ide.installed,
        idePath: ide.idePath,
        headlessReady: cli.installed,
        account,
        global: globalInfo,
        project: {
          projectPath: projectDir,
          ...projectInfo,
        },
      };
    }),
  );
}

export interface ConnectDisconnectOptions {
  agents: AgentName[];
  scope: 'global' | 'project';
  projectDir?: string;
  homeDir?: string;
  entryScriptPath: string;
  sourceSkillDir: string;
  explicitBin?: string;
  dryRun?: boolean;
}

export function connectAgents(opts: ConnectDisconnectOptions): Array<MergeResult & { agent: AgentName }> {
  const projectDir = path.resolve(opts.projectDir ?? process.cwd());
  const homeDir = path.resolve(opts.homeDir ?? os.homedir());
  const invocation = resolveRelaycodeInvocation(opts.entryScriptPath, opts.explicitBin);
  const results: Array<MergeResult & { agent: AgentName }> = [];

  for (const agentName of opts.agents) {
    const adapter = getAdapter(agentName);
    const paths = adapter.getConfigPaths(opts.scope, projectDir, homeDir);

    if (agentName === 'antigravity') {
      if (paths.hooksFile) {
        results.push({ agent: agentName, ...mergeAntigravityHooks(paths.hooksFile, invocation, opts.dryRun) });
      }
      if (paths.mcpConfigFile) {
        results.push({ agent: agentName, ...mergeMcpConfig(paths.mcpConfigFile, invocation, opts.dryRun) });
      }
    } else if (agentName === 'claude-code') {
      if (paths.hooksFile) {
        results.push({ agent: agentName, ...mergeClaudeSettings(paths.hooksFile, invocation, opts.dryRun) });
      }
      if (paths.mcpConfigFile) {
        results.push({ agent: agentName, ...mergeMcpConfig(paths.mcpConfigFile, invocation, opts.dryRun) });
      }
      if (opts.scope === 'global') {
        // Also merge into ~/.claude.json where Claude Code IDE & CLI read user-scoped MCP servers
        const userClaudeJson = path.join(homeDir, '.claude.json');
        results.push({ agent: agentName, ...mergeMcpConfig(userClaudeJson, invocation, opts.dryRun) });
      }
    } else if (agentName === 'codex') {
      if (paths.hooksFile) {
        results.push({ agent: agentName, ...mergeCodexHooksJson(paths.hooksFile, invocation, opts.dryRun) });
      }
      if (paths.tomlConfigFile) {
        results.push({ agent: agentName, ...mergeCodexConfigToml(paths.tomlConfigFile, invocation, opts.dryRun) });
      }
      if (opts.scope === 'global') {
        const codexSkillsDir = path.join(homeDir, '.codex', 'skills', 'relaycode');
        for (const r of installSkillFiles(opts.sourceSkillDir, codexSkillsDir, opts.dryRun)) {
          results.push({ agent: agentName, ...r });
        }
      }
    }

    for (const r of installSkillFiles(opts.sourceSkillDir, paths.skillDir, opts.dryRun)) {
      results.push({ agent: agentName, ...r });
    }
  }

  return results;
}

export function disconnectAgents(
  opts: Omit<ConnectDisconnectOptions, 'entryScriptPath' | 'sourceSkillDir' | 'explicitBin'>,
): Array<MergeResult & { agent: AgentName }> {
  const projectDir = path.resolve(opts.projectDir ?? process.cwd());
  const homeDir = path.resolve(opts.homeDir ?? os.homedir());
  const results: Array<MergeResult & { agent: AgentName }> = [];

  for (const agentName of opts.agents) {
    const adapter = getAdapter(agentName);
    const paths = adapter.getConfigPaths(opts.scope, projectDir, homeDir);

    if (agentName === 'antigravity') {
      if (paths.hooksFile) {
        results.push({ agent: agentName, ...unmergeAntigravityHooks(paths.hooksFile, opts.dryRun) });
      }
      if (paths.mcpConfigFile) {
        results.push({ agent: agentName, ...unmergeMcpConfig(paths.mcpConfigFile, opts.dryRun) });
      }
    } else if (agentName === 'claude-code') {
      if (paths.hooksFile) {
        results.push({ agent: agentName, ...unmergeClaudeSettings(paths.hooksFile, opts.dryRun) });
      }
      if (paths.mcpConfigFile) {
        results.push({ agent: agentName, ...unmergeMcpConfig(paths.mcpConfigFile, opts.dryRun) });
      }
      if (opts.scope === 'global') {
        const userClaudeJson = path.join(homeDir, '.claude.json');
        results.push({ agent: agentName, ...unmergeMcpConfig(userClaudeJson, opts.dryRun) });
      }
    } else if (agentName === 'codex') {
      if (paths.hooksFile) {
        results.push({ agent: agentName, ...unmergeCodexHooksJson(paths.hooksFile, opts.dryRun) });
      }
      if (paths.tomlConfigFile) {
        results.push({ agent: agentName, ...unmergeCodexConfigToml(paths.tomlConfigFile, opts.dryRun) });
      }
      if (opts.scope === 'global') {
        const codexSkillsDir = path.join(homeDir, '.codex', 'skills', 'relaycode');
        results.push({ agent: agentName, ...uninstallSkillFiles(codexSkillsDir, opts.dryRun) });
      }
    }

    results.push({ agent: agentName, ...uninstallSkillFiles(paths.skillDir, opts.dryRun) });
  }

  return results;
}
