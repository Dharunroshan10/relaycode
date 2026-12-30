import fs from 'node:fs';
import path from 'node:path';
import {
  DEFAULT_CLAUDE_ALLOWED_TOOLS,
  GlobalConfigSchema,
  RepoConfigSchema,
  type GlobalConfig,
  type RepoConfig,
} from '../types/checkpoint.js';
import { getGlobalConfigPath, getRelaycodeHome, getRepoConfigPath } from './paths.js';

const ENV_VAR_PATTERN = /\$\{([A-Za-z_][A-Za-z0-9_]*)\}/g;

export function resolveEnvVars<T>(value: T, env: NodeJS.ProcessEnv = process.env): T {
  if (typeof value === 'string') {
    return value.replace(ENV_VAR_PATTERN, (match, name: string) => {
      const replacement = env[name];
      return replacement !== undefined ? replacement : match;
    }) as T;
  }
  if (Array.isArray(value)) {
    return value.map((item) => resolveEnvVars(item, env)) as T;
  }
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = resolveEnvVars(v, env);
    }
    return out as T;
  }
  return value;
}

export function getDefaultGlobalConfig(): GlobalConfig {
  return GlobalConfigSchema.parse({});
}

export function loadRawGlobalConfig(configPath: string = getGlobalConfigPath()): GlobalConfig {
  if (!fs.existsSync(configPath)) {
    return getDefaultGlobalConfig();
  }
  const text = fs.readFileSync(configPath, 'utf8');
  const parsed: unknown = JSON.parse(text);
  return GlobalConfigSchema.parse(parsed);
}

export function loadGlobalConfig(
  configPath: string = getGlobalConfigPath(),
  env: NodeJS.ProcessEnv = process.env,
): GlobalConfig {
  const raw = loadRawGlobalConfig(configPath);
  return resolveEnvVars(raw, env);
}

export function saveGlobalConfig(
  config: GlobalConfig,
  configPath: string = getGlobalConfigPath(),
): void {
  const validated = GlobalConfigSchema.parse(config);
  const dir = path.dirname(configPath);
  fs.mkdirSync(dir, { recursive: true });
  const tempPath = `${configPath}.tmp.${process.pid}`;
  fs.writeFileSync(tempPath, JSON.stringify(validated, null, 2) + '\n', {
    encoding: 'utf8',
    mode: 0o600,
  });
  fs.renameSync(tempPath, configPath);
  try {
    fs.chmodSync(configPath, 0o600);
  } catch {
    // chmod may be a no-op on Windows filesystems
  }
}

export function loadRepoConfig(repoPath: string): RepoConfig {
  const configPath = getRepoConfigPath(repoPath);
  if (!fs.existsSync(configPath)) {
    return {};
  }
  const text = fs.readFileSync(configPath, 'utf8');
  const parsed: unknown = JSON.parse(text);
  return RepoConfigSchema.parse(parsed);
}

export function saveRepoConfig(repoPath: string, config: RepoConfig): void {
  const validated = RepoConfigSchema.parse(config);
  const configPath = getRepoConfigPath(repoPath);
  fs.mkdirSync(path.dirname(configPath), { recursive: true });
  const tempPath = `${configPath}.tmp.${process.pid}`;
  fs.writeFileSync(tempPath, JSON.stringify(validated, null, 2) + '\n', 'utf8');
  fs.renameSync(tempPath, configPath);
}

export function mergeEffectiveLimits(globalConfig: GlobalConfig, repoConfig: RepoConfig) {
  return {
    maxRuntimeMinutes: repoConfig.maxRuntimeMinutes ?? globalConfig.maxRuntimeMinutes,
    maxTurns: repoConfig.maxTurns ?? globalConfig.maxTurns,
    maxConsecutiveErrors: repoConfig.maxConsecutiveErrors ?? globalConfig.maxConsecutiveErrors,
    maxRequeues: repoConfig.maxRequeues ?? globalConfig.maxRequeues,
    claudeAllowedTools:
      repoConfig.agents?.claudeCode?.allowedTools ??
      globalConfig.agents.claudeCode.allowedTools ??
      DEFAULT_CLAUDE_ALLOWED_TOOLS,
    antigravityDangerouslySkipPermissions:
      repoConfig.agents?.antigravity?.dangerouslySkipPermissions ??
      globalConfig.agents.antigravity.dangerouslySkipPermissions ??
      false,
    codexSandbox: repoConfig.agents?.codex?.sandbox ?? globalConfig.agents.codex.sandbox,
    codexApprovalPolicy:
      repoConfig.agents?.codex?.approvalPolicy ?? globalConfig.agents.codex.approvalPolicy,
  };
}

function maskValue(value: string): string {
  if (!value) return '';
  if (value.startsWith('${') && value.endsWith('}')) {
    return value;
  }
  if (value.length <= 8) return '***';
  return `${value.slice(0, 4)}...${value.slice(-2)}`;
}

export function redactConfigSecrets(config: GlobalConfig): GlobalConfig {
  const clone = structuredClone(config);
  if (clone.notifications.telegram) {
    clone.notifications.telegram.botToken = maskValue(clone.notifications.telegram.botToken);
  }
  if (clone.notifications.discord) {
    clone.notifications.discord.webhookUrl = maskValue(clone.notifications.discord.webhookUrl);
  }
  if (clone.notifications.webhook) {
    clone.notifications.webhook.url = maskValue(clone.notifications.webhook.url);
    const redactedHeaders: Record<string, string> = {};
    for (const [k, v] of Object.entries(clone.notifications.webhook.headers)) {
      if (/auth|token|key|secret|sig/i.test(k)) {
        redactedHeaders[k] = maskValue(v);
      } else {
        redactedHeaders[k] = v;
      }
    }
    clone.notifications.webhook.headers = redactedHeaders;
  }
  if (clone.notifications.sms) {
    clone.notifications.sms.authToken = maskValue(clone.notifications.sms.authToken);
  }
  if (clone.notifications.whatsapp) {
    if (clone.notifications.whatsapp.authToken) {
      clone.notifications.whatsapp.authToken = maskValue(clone.notifications.whatsapp.authToken);
    }
    if (clone.notifications.whatsapp.accessToken) {
      clone.notifications.whatsapp.accessToken = maskValue(clone.notifications.whatsapp.accessToken);
    }
  }
  return clone;
}

export function redactTextSecrets(text: string, config?: GlobalConfig): string {
  let out = text;
  if (config?.notifications.telegram?.botToken) {
    const token = config.notifications.telegram.botToken;
    if (token.length >= 6 && !token.startsWith('${')) {
      out = out.split(token).join('[REDACTED_TELEGRAM_TOKEN]');
    }
  }
  if (config?.notifications.discord?.webhookUrl) {
    const url = config.notifications.discord.webhookUrl;
    if (url.length >= 10 && !url.startsWith('${')) {
      out = out.split(url).join('[REDACTED_DISCORD_WEBHOOK]');
    }
  }
  if (config?.notifications.webhook?.url) {
    const url = config.notifications.webhook.url;
    if (url.length >= 10 && !url.startsWith('${')) {
      out = out.split(url).join('[REDACTED_WEBHOOK_URL]');
    }
  }
  if (config?.notifications.sms?.authToken) {
    const tok = config.notifications.sms.authToken;
    if (tok.length >= 6 && !tok.startsWith('${')) {
      out = out.split(tok).join('[REDACTED_TWILIO_TOKEN]');
    }
  }
  if (config?.notifications.whatsapp?.authToken) {
    const tok = config.notifications.whatsapp.authToken;
    if (tok.length >= 6 && !tok.startsWith('${')) {
      out = out.split(tok).join('[REDACTED_TWILIO_TOKEN]');
    }
  }
  if (config?.notifications.whatsapp?.accessToken) {
    const tok = config.notifications.whatsapp.accessToken;
    if (tok.length >= 6 && !tok.startsWith('${')) {
      out = out.split(tok).join('[REDACTED_WHATSAPP_TOKEN]');
    }
  }
  // Generic bearer, basic auth & Telegram bot URL patterns
  out = out.replace(/bot\d+:[A-Za-z0-9_-]{20,}/g, 'bot[REDACTED]');
  out = out.replace(/((?:Bearer|Basic)\s+)[A-Za-z0-9+/=._-]{12,}/gi, '$1[REDACTED]');
  out = out.replace(/(https:\/\/discord(?:app)?\.com\/api\/webhooks\/\d+\/)[A-Za-z0-9_-]+/gi, '$1[REDACTED]');
  return out;
}

export function ensureRelaycodeHome(): string {
  const dir = getRelaycodeHome();
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}
