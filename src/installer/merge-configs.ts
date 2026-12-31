import fs from 'node:fs';
import path from 'node:path';
import { parse as parseToml } from 'smol-toml';
import type { ResolvedInvocation } from './detect.js';
import { EMBEDDED_CHECKPOINT_SCHEMA_MD, EMBEDDED_SKILL_MD } from './embedded-skill.js';

export interface MergeResult {
  filePath: string;
  action: 'created' | 'updated' | 'removed' | 'unchanged' | 'dry_run';
  backupPath?: string;
}

const TOML_BEGIN_MARKER = '# >>> relaycode-managed begin >>>';
const TOML_END_MARKER = '# <<< relaycode-managed end <<<';

function backupFile(filePath: string): string {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backupPath = `${filePath}.relaycode.bak.${stamp}`;
  fs.copyFileSync(filePath, backupPath);
  return backupPath;
}

function readJsonObject(filePath: string): Record<string, unknown> {
  if (!fs.existsSync(filePath)) {
    return {};
  }
  const text = fs.readFileSync(filePath, 'utf8').trim();
  if (!text) return {};
  const parsed: unknown = JSON.parse(text);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error(`Expected JSON object in ${filePath}`);
  }
  return parsed as Record<string, unknown>;
}

function writeJsonWithBackup(
  filePath: string,
  nextObj: Record<string, unknown>,
  dryRun?: boolean,
): MergeResult {
  const existed = fs.existsSync(filePath);
  const nextText = JSON.stringify(nextObj, null, 2) + '\n';
  if (existed) {
    const prevText = fs.readFileSync(filePath, 'utf8');
    if (prevText === nextText) {
      return { filePath, action: 'unchanged' };
    }
  }
  if (dryRun) {
    return { filePath, action: 'dry_run' };
  }
  let backupPath: string | undefined;
  if (existed) {
    backupPath = backupFile(filePath);
  } else {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
  }
  const tmpPath = `${filePath}.tmp.${process.pid}`;
  fs.writeFileSync(tmpPath, nextText, 'utf8');
  fs.renameSync(tmpPath, filePath);
  return { filePath, action: existed ? 'updated' : 'created', backupPath };
}

function isRelaycodeCommand(cmd: unknown): boolean {
  return typeof cmd === 'string' && cmd.includes('hook-event');
}

function getMcpServerEntry(invocation: ResolvedInvocation): Record<string, unknown> {
  return {
    command: invocation.command,
    args: [...invocation.argsPrefix, 'mcp'],
  };
}

/**
 * Antigravity hooks.json: top-level named hook key "relaycode" with FLAT arrays
 * for PostInvocation and Stop (exact contract from agy-customizations/docs/hooks.md).
 */
export function mergeAntigravityHooks(
  filePath: string,
  invocation: ResolvedInvocation,
  dryRun?: boolean,
): MergeResult {
  const obj = readJsonObject(filePath);
  const command = invocation.formatCommand(['hook-event', '--agent', 'antigravity']);
  obj.relaycode = {
    PostInvocation: [{ type: 'command', command, timeout: 5 }],
    Stop: [{ type: 'command', command, timeout: 5 }],
  };
  return writeJsonWithBackup(filePath, obj, dryRun);
}

/**
 * Merges mcpServers.relaycode into Antigravity mcp_config.json or Claude Code .mcp.json.
 */
export function mergeMcpConfig(
  filePath: string,
  invocation: ResolvedInvocation,
  dryRun?: boolean,
): MergeResult {
  const obj = readJsonObject(filePath);
  const existingServers =
    obj.mcpServers && typeof obj.mcpServers === 'object' && !Array.isArray(obj.mcpServers)
      ? ({ ...(obj.mcpServers as Record<string, unknown>) })
      : {};
  existingServers.relaycode = getMcpServerEntry(invocation);
  obj.mcpServers = existingServers;
  return writeJsonWithBackup(filePath, obj, dryRun);
}

/**
 * Claude Code settings.json: merges StopFailure hook with matcher "rate_limit|overloaded"
 * without touching unrelated hooks or settings.
 */
export function mergeClaudeSettings(
  filePath: string,
  invocation: ResolvedInvocation,
  dryRun?: boolean,
): MergeResult {
  const obj = readJsonObject(filePath);
  const hooks =
    obj.hooks && typeof obj.hooks === 'object' && !Array.isArray(obj.hooks)
      ? ({ ...(obj.hooks as Record<string, unknown>) })
      : {};
  const existingStopFailure = Array.isArray(hooks.StopFailure) ? hooks.StopFailure : [];
  const command = invocation.formatCommand(['hook-event', '--agent', 'claude-code']);

  const relayEntry = {
    matcher: 'rate_limit|overloaded',
    hooks: [{ type: 'command', command, timeout: 5 }],
  };

  // Remove any previously installed RelayCode StopFailure entry to remain idempotent
  const filtered = existingStopFailure.filter((group) => {
    if (!group || typeof group !== 'object') return true;
    const g = group as Record<string, unknown>;
    if (!Array.isArray(g.hooks)) return true;
    return !g.hooks.some(
      (h) => h && typeof h === 'object' && isRelaycodeCommand((h as Record<string, unknown>).command),
    );
  });

  hooks.StopFailure = [...filtered, relayEntry];
  obj.hooks = hooks;
  return writeJsonWithBackup(filePath, obj, dryRun);
}

/**
 * Codex .codex/hooks.json: merges Stop hook idempotently without touching unrelated hooks.
 */
export function mergeCodexHooksJson(
  filePath: string,
  invocation: ResolvedInvocation,
  dryRun?: boolean,
): MergeResult {
  const obj = readJsonObject(filePath);
  const hooks =
    obj.hooks && typeof obj.hooks === 'object' && !Array.isArray(obj.hooks)
      ? ({ ...(obj.hooks as Record<string, unknown>) })
      : {};
  const existingStop = Array.isArray(hooks.Stop) ? hooks.Stop : [];
  const command = invocation.formatCommand(['hook-event', '--agent', 'codex']);

  const filtered = existingStop.filter((entry) => {
    if (!entry || typeof entry !== 'object') return true;
    const e = entry as Record<string, unknown>;
    if (isRelaycodeCommand(e.command)) return false;
    if (Array.isArray(e.hooks)) {
      return !e.hooks.some(
        (h) => h && typeof h === 'object' && isRelaycodeCommand((h as Record<string, unknown>).command),
      );
    }
    return true;
  });

  hooks.Stop = [...filtered, { type: 'command', command, timeout: 5 }];
  obj.hooks = hooks;
  return writeJsonWithBackup(filePath, obj, dryRun);
}

function escapeTomlString(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
}

/**
 * Codex ~/.codex/config.toml: preserves unrelated user config verbatim using
 * managed markers, and validates BOTH input and output with smol-toml before writing.
 */
export function mergeCodexConfigToml(
  filePath: string,
  invocation: ResolvedInvocation,
  dryRun?: boolean,
): MergeResult {
  const existed = fs.existsSync(filePath);
  const originalText = existed ? fs.readFileSync(filePath, 'utf8') : '';

  // Validate existing TOML before touching it
  if (originalText.trim()) {
    parseToml(originalText);
  }

  const hookCommand = invocation.formatCommand(['hook-event', '--agent', 'codex']);
  const mcpArgsToml = [...invocation.argsPrefix, 'mcp']
    .map((a) => `"${escapeTomlString(a)}"`)
    .join(', ');

  const managedBlock = [
    TOML_BEGIN_MARKER,
    '[mcp_servers.relaycode]',
    `command = "${escapeTomlString(invocation.command)}"`,
    `args = [${mcpArgsToml}]`,
    '',
    '[[hooks.Stop]]',
    'type = "command"',
    `command = "${escapeTomlString(hookCommand)}"`,
    'timeout = 5',
    TOML_END_MARKER,
  ].join('\n');

  let baseText = originalText;
  const beginIdx = baseText.indexOf(TOML_BEGIN_MARKER);
  const endIdx = baseText.indexOf(TOML_END_MARKER);
  if (beginIdx !== -1 && endIdx !== -1 && endIdx > beginIdx) {
    const before = baseText.slice(0, beginIdx).trimEnd();
    const after = baseText.slice(endIdx + TOML_END_MARKER.length).trimStart();
    baseText = [before, after].filter(Boolean).join('\n\n');
  }

  const nextText = baseText.trimEnd()
    ? `${baseText.trimEnd()}\n\n${managedBlock}\n`
    : `${managedBlock}\n`;

  // Always validate the resulting TOML before writing
  parseToml(nextText);

  if (existed && originalText === nextText) {
    return { filePath, action: 'unchanged' };
  }
  if (dryRun) {
    return { filePath, action: 'dry_run' };
  }

  let backupPath: string | undefined;
  if (existed) {
    backupPath = backupFile(filePath);
  } else {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
  }
  const tmpPath = `${filePath}.tmp.${process.pid}`;
  fs.writeFileSync(tmpPath, nextText, 'utf8');
  fs.renameSync(tmpPath, filePath);
  return { filePath, action: existed ? 'updated' : 'created', backupPath };
}

export function installSkillFiles(
  sourceSkillDir: string,
  targetSkillDir: string,
  dryRun?: boolean,
): MergeResult[] {
  const results: MergeResult[] = [];
  const entries: Array<{ rel: string; embedded: string }> = [
    { rel: 'SKILL.md', embedded: EMBEDDED_SKILL_MD },
    { rel: path.join('references', 'checkpoint-schema.md'), embedded: EMBEDDED_CHECKPOINT_SCHEMA_MD },
  ];

  for (const { rel, embedded } of entries) {
    const src = path.join(sourceSkillDir, rel);
    const dst = path.join(targetSkillDir, rel);
    const srcContent = fs.existsSync(src) ? fs.readFileSync(src, 'utf8') : embedded;

    const existed = fs.existsSync(dst);
    if (existed && fs.readFileSync(dst, 'utf8') === srcContent) {
      results.push({ filePath: dst, action: 'unchanged' });
      continue;
    }
    if (dryRun) {
      results.push({ filePath: dst, action: 'dry_run' });
      continue;
    }
    let backupPath: string | undefined;
    if (existed) {
      backupPath = backupFile(dst);
    } else {
      fs.mkdirSync(path.dirname(dst), { recursive: true });
    }
    fs.writeFileSync(dst, srcContent, 'utf8');
    results.push({ filePath: dst, action: existed ? 'updated' : 'created', backupPath });
  }

  return results;
}

export function unmergeAntigravityHooks(filePath: string, dryRun?: boolean): MergeResult {
  if (!fs.existsSync(filePath)) {
    return { filePath, action: 'unchanged' };
  }
  const obj = readJsonObject(filePath);
  if (!('relaycode' in obj)) {
    return { filePath, action: 'unchanged' };
  }
  delete obj.relaycode;
  return writeJsonWithBackup(filePath, obj, dryRun);
}

export function unmergeMcpConfig(filePath: string, dryRun?: boolean): MergeResult {
  if (!fs.existsSync(filePath)) {
    return { filePath, action: 'unchanged' };
  }
  const obj = readJsonObject(filePath);
  if (!obj.mcpServers || typeof obj.mcpServers !== 'object' || Array.isArray(obj.mcpServers)) {
    return { filePath, action: 'unchanged' };
  }
  const servers = { ...(obj.mcpServers as Record<string, unknown>) };
  if (!('relaycode' in servers)) {
    return { filePath, action: 'unchanged' };
  }
  delete servers.relaycode;
  obj.mcpServers = servers;
  return writeJsonWithBackup(filePath, obj, dryRun);
}

export function unmergeClaudeSettings(filePath: string, dryRun?: boolean): MergeResult {
  if (!fs.existsSync(filePath)) {
    return { filePath, action: 'unchanged' };
  }
  const obj = readJsonObject(filePath);
  if (!obj.hooks || typeof obj.hooks !== 'object' || Array.isArray(obj.hooks)) {
    return { filePath, action: 'unchanged' };
  }
  const hooks = { ...(obj.hooks as Record<string, unknown>) };
  if (!Array.isArray(hooks.StopFailure)) {
    return { filePath, action: 'unchanged' };
  }
  const prevLen = hooks.StopFailure.length;
  const filtered = hooks.StopFailure.filter((group) => {
    if (!group || typeof group !== 'object') return true;
    const g = group as Record<string, unknown>;
    if (!Array.isArray(g.hooks)) return true;
    return !g.hooks.some(
      (h) => h && typeof h === 'object' && isRelaycodeCommand((h as Record<string, unknown>).command),
    );
  });
  if (filtered.length === prevLen) {
    return { filePath, action: 'unchanged' };
  }
  if (filtered.length === 0) {
    delete hooks.StopFailure;
  } else {
    hooks.StopFailure = filtered;
  }
  obj.hooks = hooks;
  return writeJsonWithBackup(filePath, obj, dryRun);
}

export function unmergeCodexHooksJson(filePath: string, dryRun?: boolean): MergeResult {
  if (!fs.existsSync(filePath)) {
    return { filePath, action: 'unchanged' };
  }
  const obj = readJsonObject(filePath);
  if (!obj.hooks || typeof obj.hooks !== 'object' || Array.isArray(obj.hooks)) {
    return { filePath, action: 'unchanged' };
  }
  const hooks = { ...(obj.hooks as Record<string, unknown>) };
  if (!Array.isArray(hooks.Stop)) {
    return { filePath, action: 'unchanged' };
  }
  const prevLen = hooks.Stop.length;
  const filtered = hooks.Stop.filter((entry) => {
    if (!entry || typeof entry !== 'object') return true;
    const e = entry as Record<string, unknown>;
    if (isRelaycodeCommand(e.command)) return false;
    if (Array.isArray(e.hooks)) {
      return !e.hooks.some(
        (h) => h && typeof h === 'object' && isRelaycodeCommand((h as Record<string, unknown>).command),
      );
    }
    return true;
  });
  if (filtered.length === prevLen) {
    return { filePath, action: 'unchanged' };
  }
  if (filtered.length === 0) {
    delete hooks.Stop;
  } else {
    hooks.Stop = filtered;
  }
  obj.hooks = hooks;
  return writeJsonWithBackup(filePath, obj, dryRun);
}

export function unmergeCodexConfigToml(filePath: string, dryRun?: boolean): MergeResult {
  if (!fs.existsSync(filePath)) {
    return { filePath, action: 'unchanged' };
  }
  const originalText = fs.readFileSync(filePath, 'utf8');
  const beginIdx = originalText.indexOf(TOML_BEGIN_MARKER);
  const endIdx = originalText.indexOf(TOML_END_MARKER);
  if (beginIdx === -1 || endIdx === -1 || endIdx <= beginIdx) {
    return { filePath, action: 'unchanged' };
  }
  if (dryRun) {
    return { filePath, action: 'dry_run' };
  }
  const before = originalText.slice(0, beginIdx).trimEnd();
  const after = originalText.slice(endIdx + TOML_END_MARKER.length).trimStart();
  const merged = [before, after].filter(Boolean).join('\n\n');
  const nextText = merged ? `${merged}\n` : '';
  if (nextText.trim()) {
    parseToml(nextText);
  }
  const backupPath = backupFile(filePath);
  const tmpPath = `${filePath}.tmp.${process.pid}`;
  fs.writeFileSync(tmpPath, nextText, 'utf8');
  fs.renameSync(tmpPath, filePath);
  return { filePath, action: 'updated', backupPath };
}

export function uninstallSkillFiles(targetSkillDir: string, dryRun?: boolean): MergeResult {
  if (!fs.existsSync(targetSkillDir)) {
    return { filePath: targetSkillDir, action: 'unchanged' };
  }
  if (dryRun) {
    return { filePath: targetSkillDir, action: 'dry_run' };
  }
  fs.rmSync(targetSkillDir, { recursive: true, force: true });
  return { filePath: targetSkillDir, action: 'removed' };
}
