import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parse as parseToml } from 'smol-toml';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { ResolvedInvocation } from '../src/installer/detect.js';
import { EMBEDDED_CHECKPOINT_SCHEMA_MD, EMBEDDED_SKILL_MD } from '../src/installer/embedded-skill.js';
import {
  installSkillFiles,
  mergeAntigravityHooks,
  mergeClaudeSettings,
  mergeCodexConfigToml,
  mergeCodexHooksJson,
  mergeMcpConfig,
} from '../src/installer/merge-configs.js';

describe('merge-configs', () => {
  let dir: string;
  const invocation: ResolvedInvocation = {
    command: 'relaycode',
    argsPrefix: [],
    formatCommand: (args) => ['relaycode', ...args].join(' '),
  };

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'relaycode-merge-'));
  });

  afterEach(() => {
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('merges Antigravity hooks.json using flat PostInvocation/Stop arrays and preserves other hooks', () => {
    const file = path.join(dir, 'hooks.json');
    fs.writeFileSync(
      file,
      JSON.stringify({ 'my-lint': { PostToolUse: [{ matcher: '*', hooks: [{ command: 'lint' }] }] } }, null, 2),
      'utf8',
    );

    const r1 = mergeAntigravityHooks(file, invocation);
    expect(r1.action).toBe('updated');
    expect(r1.backupPath && fs.existsSync(r1.backupPath)).toBe(true);

    const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, Record<string, unknown>>;
    expect(parsed['my-lint']).toBeTruthy();
    expect(Array.isArray(parsed.relaycode?.PostInvocation)).toBe(true);
    expect(Array.isArray(parsed.relaycode?.Stop)).toBe(true);

    // Idempotent second run
    const r2 = mergeAntigravityHooks(file, invocation);
    expect(r2.action).toBe('unchanged');
  });

  it('merges Claude settings.json StopFailure matcher idempotently without losing user settings', () => {
    const file = path.join(dir, 'settings.json');
    fs.writeFileSync(
      file,
      JSON.stringify({
        theme: 'dark',
        hooks: {
          StopFailure: [{ matcher: 'auth', hooks: [{ type: 'command', command: 'echo auth' }] }],
        },
      }),
      'utf8',
    );

    mergeClaudeSettings(file, invocation);
    mergeClaudeSettings(file, invocation);

    const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as {
      theme: string;
      hooks: { StopFailure: Array<{ matcher: string }> };
    };
    expect(parsed.theme).toBe('dark');
    expect(parsed.hooks.StopFailure).toHaveLength(2);
    expect(parsed.hooks.StopFailure[1]?.matcher).toBe('rate_limit|overloaded');
  });

  it('merges MCP configs and Codex hooks.json idempotently', () => {
    const mcp = path.join(dir, '.mcp.json');
    fs.writeFileSync(mcp, JSON.stringify({ mcpServers: { existing: { command: 'foo' } } }), 'utf8');
    mergeMcpConfig(mcp, invocation);
    const mcpParsed = JSON.parse(fs.readFileSync(mcp, 'utf8')) as {
      mcpServers: Record<string, unknown>;
    };
    expect(mcpParsed.mcpServers.existing).toBeTruthy();
    expect(mcpParsed.mcpServers.relaycode).toBeTruthy();

    const codexHooks = path.join(dir, 'codex-hooks.json');
    mergeCodexHooksJson(codexHooks, invocation);
    mergeCodexHooksJson(codexHooks, invocation);
    const chParsed = JSON.parse(fs.readFileSync(codexHooks, 'utf8')) as {
      hooks: { Stop: unknown[] };
    };
    expect(chParsed.hooks.Stop).toHaveLength(1);
  });

  it('merges Codex config.toml preserving unrelated user sections and keeping valid TOML', () => {
    const tomlFile = path.join(dir, 'config.toml');
    fs.writeFileSync(
      tomlFile,
      'model = "gpt-5"\n\n[mcp_servers.other]\ncommand = "other-mcp"\n',
      'utf8',
    );

    const r1 = mergeCodexConfigToml(tomlFile, invocation);
    expect(r1.action).toBe('updated');
    expect(r1.backupPath && fs.existsSync(r1.backupPath)).toBe(true);

    const r2 = mergeCodexConfigToml(tomlFile, invocation);
    expect(r2.action).toBe('unchanged');

    const parsed = parseToml(fs.readFileSync(tomlFile, 'utf8')) as {
      model: string;
      mcp_servers: Record<string, unknown>;
      hooks: { Stop: unknown[] };
    };
    expect(parsed.model).toBe('gpt-5');
    expect(parsed.mcp_servers.other).toBeTruthy();
    expect(parsed.mcp_servers.relaycode).toBeTruthy();
    expect(parsed.hooks.Stop).toHaveLength(1);
  });

  it('installs embedded SKILL.md and checkpoint schema even when skill directory is absent on disk', () => {
    const normalizeEol = (s: string) => s.replace(/\r\n/g, '\n').trim();
    const onDiskSkill = normalizeEol(fs.readFileSync(path.resolve('skill/SKILL.md'), 'utf8'));
    const onDiskSchema = normalizeEol(fs.readFileSync(path.resolve('skill/references/checkpoint-schema.md'), 'utf8'));
    expect(normalizeEol(EMBEDDED_SKILL_MD)).toBe(onDiskSkill);
    expect(normalizeEol(EMBEDDED_CHECKPOINT_SCHEMA_MD)).toBe(onDiskSchema);

    const targetDir = path.join(dir, 'standalone-skill');
    const results = installSkillFiles(path.join(dir, 'missing-skill-dir'), targetDir);
    expect(results).toHaveLength(2);
    expect(fs.existsSync(path.join(targetDir, 'SKILL.md'))).toBe(true);
    expect(fs.existsSync(path.join(targetDir, 'references', 'checkpoint-schema.md'))).toBe(true);
  });
});
