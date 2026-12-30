import type { AgentAdapter } from '../types/adapter.js';
import type { AgentName } from '../types/checkpoint.js';
import { AntigravityAdapter } from './antigravity.js';
import { ClaudeCodeAdapter } from './claude-code.js';
import { CodexAdapter } from './codex.js';

const ADAPTERS: Record<AgentName, AgentAdapter> = {
  antigravity: new AntigravityAdapter(),
  'claude-code': new ClaudeCodeAdapter(),
  codex: new CodexAdapter(),
};

export function getAdapter(agent: AgentName): AgentAdapter {
  return ADAPTERS[agent];
}

export function getAllAdapters(): AgentAdapter[] {
  return [ADAPTERS.antigravity, ADAPTERS['claude-code'], ADAPTERS.codex];
}

export function normalizeAgentName(raw: string): AgentName | null {
  const lower = raw.trim().toLowerCase();
  if (lower === 'antigravity' || lower === 'agy') return 'antigravity';
  if (lower === 'claude-code' || lower === 'claude' || lower === 'claudecode') return 'claude-code';
  if (lower === 'codex' || lower === 'openai-codex') return 'codex';
  return null;
}
