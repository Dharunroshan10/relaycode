import type { AgentName, GlobalConfig, RepoConfig } from './checkpoint.js';

export interface AgentDetectionResult {
  installed: boolean;
  binaryPath: string | null;
  version: string | null;
  details?: string;
}

export interface QuotaProbeResult {
  available: boolean | 'unknown';
  remainingPercent?: number;
  resetAtUtc?: string;
  windowLabel?: string;
  reason?: string;
  raw?: unknown;
}

export interface RateLimitDetectionResult {
  isRateLimit: boolean;
  eventType: string;
  errorType?: string;
  errorMessage?: string;
  sessionId?: string;
  conversationId?: string;
  cwd?: string;
  terminationReason?: string;
  resetHintText?: string;
}

export interface ResumeCommandOptions {
  prompt: string;
  worktreePath: string;
  repoPath: string;
  sessionId?: string | null;
  inPlace?: boolean;
  checkpointPath?: string | null;
  mcpConfigPath?: string | null;
  maxTurns: number;
  globalConfig: GlobalConfig;
  repoConfig?: RepoConfig;
  binaryOverride?: string;
}

export interface SpawnSpec {
  command: string;
  args: string[];
  cwd: string;
  env?: Record<string, string>;
}

export interface StreamEvent {
  type: 'init' | 'turn' | 'tool_use' | 'text' | 'result' | 'error' | 'rate_limit';
  text?: string;
  errorMessage?: string;
  sessionId?: string;
  isTurnIncrement?: boolean;
  isRateLimit?: boolean;
  raw?: unknown;
}

export interface AdapterConfigPaths {
  hooksFile?: string;
  mcpConfigFile?: string;
  tomlConfigFile?: string;
  skillDir: string;
}

export interface AgentAdapter {
  readonly name: AgentName;
  readonly displayName: string;
  detectInstalled(): Promise<AgentDetectionResult>;
  probeQuota(cwd?: string): Promise<QuotaProbeResult>;
  isRateLimitEvent(payload: unknown): RateLimitDetectionResult;
  buildResumeCommand(opts: ResumeCommandOptions): SpawnSpec;
  parseStreamLine(line: string): StreamEvent | null;
  getConfigPaths(scope: 'project' | 'global', rootDir: string, homeDir: string): AdapterConfigPaths;
}
