import fs from 'node:fs';
import path from 'node:path';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import {
  markCheckpointComplete,
  readCheckpoint,
  writeCheckpoint,
} from '../storage/checkpoint-store.js';
import { RelayCodeDB } from '../storage/db.js';
import { getCheckpointPath, getPidPath } from '../storage/paths.js';
import { AgentNameSchema, type Checkpoint } from '../types/checkpoint.js';
import { captureFingerprint, getCurrentBranch, getRepoRoot, isGitRepo } from '../git/guard.js';

function isProcessAlive(pid: number): boolean {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

export function getDaemonAliveStatus(): { running: boolean; pid: number | null } {
  const pidFile = getPidPath();
  if (!fs.existsSync(pidFile)) {
    return { running: false, pid: null };
  }
  const raw = fs.readFileSync(pidFile, 'utf8').trim();
  const pid = Number(raw);
  if (Number.isInteger(pid) && pid > 0 && isProcessAlive(pid)) {
    return { running: true, pid };
  }
  return { running: false, pid: null };
}

export interface SaveCheckpointArgs {
  repo_path?: string;
  goal: string;
  completed_steps?: string[];
  remaining_steps?: string[];
  key_files?: string[];
  verification_command?: string;
  active_branch?: string;
  session_id?: string;
  notes?: string;
  agent?: z.infer<typeof AgentNameSchema>;
}

export async function handleSaveCheckpoint(args: SaveCheckpointArgs): Promise<{
  checkpoint: Checkpoint;
  checkpointPath: string;
}> {
  const rawRepoPath = args.repo_path ? path.resolve(args.repo_path) : process.cwd();
  const inGit = await isGitRepo(rawRepoPath);
  const repoPath = inGit ? ((await getRepoRoot(rawRepoPath)) ?? rawRepoPath) : rawRepoPath;
  const activeBranch =
    args.active_branch ?? (inGit ? ((await getCurrentBranch(repoPath)) ?? undefined) : undefined);
  const fingerprint = inGit ? await captureFingerprint(repoPath) : undefined;

  const checkpoint = writeCheckpoint({
    repoPath,
    goal: args.goal,
    completed_steps: args.completed_steps ?? [],
    remaining_steps: args.remaining_steps ?? [],
    key_files: args.key_files ?? [],
    verification_command: args.verification_command,
    active_branch: activeBranch,
    session_id: args.session_id,
    notes: args.notes,
    agent: args.agent,
    status: 'active',
    git_fingerprint: fingerprint,
  });

  try {
    const db = await RelayCodeDB.open();
    try {
      db.upsertProject(repoPath);
      db.appendAuditLog({
        level: 'info',
        event: 'checkpoint_saved',
        message: `Saved checkpoint ${checkpoint.id} for ${repoPath}`,
        metadata: {
          checkpointId: checkpoint.id,
          repoPath,
          completedCount: checkpoint.completed_steps.length,
          remainingCount: checkpoint.remaining_steps.length,
          agent: checkpoint.agent ?? null,
        },
      });
    } finally {
      db.close();
    }
  } catch {
    // Do not fail checkpoint persistence if daemon DB is temporarily locked
  }

  return {
    checkpoint,
    checkpointPath: getCheckpointPath(repoPath),
  };
}

export async function handleGetCheckpoint(repoPathArg?: string): Promise<{
  found: boolean;
  checkpointPath: string;
  checkpoint: Checkpoint | null;
}> {
  const rawRepoPath = repoPathArg ? path.resolve(repoPathArg) : process.cwd();
  const inGit = await isGitRepo(rawRepoPath);
  const repoPath = inGit ? ((await getRepoRoot(rawRepoPath)) ?? rawRepoPath) : rawRepoPath;
  const checkpoint = readCheckpoint(repoPath);
  return {
    found: checkpoint !== null,
    checkpointPath: getCheckpointPath(repoPath),
    checkpoint,
  };
}

export async function handleMarkComplete(args: {
  repo_path?: string;
  summary?: string;
}): Promise<{
  updated: boolean;
  checkpoint: Checkpoint | null;
  checkpointPath: string;
}> {
  const rawRepoPath = args.repo_path ? path.resolve(args.repo_path) : process.cwd();
  const inGit = await isGitRepo(rawRepoPath);
  const repoPath = inGit ? ((await getRepoRoot(rawRepoPath)) ?? rawRepoPath) : rawRepoPath;
  const checkpoint = markCheckpointComplete(repoPath, args.summary);

  try {
    const db = await RelayCodeDB.open();
    try {
      db.upsertProject(repoPath);
      db.appendAuditLog({
        level: 'info',
        event: 'checkpoint_completed',
        message: checkpoint
          ? `Marked checkpoint ${checkpoint.id} complete for ${repoPath}`
          : `Mark complete called with no checkpoint found in ${repoPath}`,
        metadata: { repoPath, summary: args.summary ?? null },
      });
    } finally {
      db.close();
    }
  } catch {
    // Non-fatal
  }

  return {
    updated: checkpoint !== null,
    checkpoint,
    checkpointPath: getCheckpointPath(repoPath),
  };
}

export async function handleGetStatus(repoPathArg?: string): Promise<{
  repoPath: string;
  daemon: { running: boolean; pid: number | null };
  checkpoint: Checkpoint | null;
  jobs: unknown[];
}> {
  const rawRepoPath = repoPathArg ? path.resolve(repoPathArg) : process.cwd();
  const inGit = await isGitRepo(rawRepoPath);
  const repoPath = inGit ? ((await getRepoRoot(rawRepoPath)) ?? rawRepoPath) : rawRepoPath;
  const checkpoint = readCheckpoint(repoPath);
  const daemon = getDaemonAliveStatus();

  const db = await RelayCodeDB.open();
  try {
    const jobs = db.listJobs({ repoPath, limit: 10 });
    return { repoPath, daemon, checkpoint, jobs };
  } finally {
    db.close();
  }
}

export function createRelayCodeMcpServer(): McpServer {
  const server = new McpServer({
    name: 'relaycode',
    version: '0.1.0',
  });

  server.tool(
    'relaycode_save_checkpoint',
    'Save a structured RelayCode task checkpoint to .relaycode/checkpoint.json so an interrupted session can safely resume after a rate limit or quota reset.',
    {
      repo_path: z.string().optional().describe('Repository path (defaults to current working directory).'),
      goal: z.string().min(1).describe('Concise statement of the overall task goal.'),
      completed_steps: z.array(z.string()).default([]).describe('Completed and verified steps.'),
      remaining_steps: z.array(z.string()).default([]).describe('Ordered remaining steps to execute on resume.'),
      key_files: z.array(z.string()).default([]).describe('Relative paths to the key files involved.'),
      verification_command: z.string().optional().describe('Shell command to verify work (e.g. npm test).'),
      active_branch: z.string().optional().describe('Current git branch name.'),
      session_id: z.string().optional().describe('Optional agent session or conversation ID.'),
      notes: z.string().optional().describe('Extra technical context, constraints, or decisions.'),
      agent: AgentNameSchema.optional().describe('Agent saving the checkpoint.'),
    },
    async (args) => {
      const result = await handleSaveCheckpoint(args);
      return {
        content: [{ type: 'text', text: JSON.stringify(result, null, 2) }],
      };
    },
  );

  server.tool(
    'relaycode_get_checkpoint',
    'Read the current RelayCode task checkpoint from .relaycode/checkpoint.json.',
    {
      repo_path: z.string().optional().describe('Repository path (defaults to current working directory).'),
    },
    async (args) => {
      const result = await handleGetCheckpoint(args.repo_path);
      return {
        content: [{ type: 'text', text: JSON.stringify(result, null, 2) }],
      };
    },
  );

  server.tool(
    'relaycode_mark_complete',
    'Mark the repository RelayCode checkpoint as completed after verification passes.',
    {
      repo_path: z.string().optional().describe('Repository path (defaults to current working directory).'),
      summary: z.string().optional().describe('Summary of changes and verification output.'),
    },
    async (args) => {
      const result = await handleMarkComplete(args);
      return {
        content: [{ type: 'text', text: JSON.stringify(result, null, 2) }],
      };
    },
  );

  server.tool(
    'relaycode_get_status',
    'Get RelayCode daemon status, current repository checkpoint, and recent auto-resume jobs.',
    {
      repo_path: z.string().optional().describe('Repository path (defaults to current working directory).'),
    },
    async (args) => {
      const result = await handleGetStatus(args.repo_path);
      return {
        content: [{ type: 'text', text: JSON.stringify(result, null, 2) }],
      };
    },
  );

  return server;
}

export async function startMcpServer(): Promise<void> {
  const server = createRelayCodeMcpServer();
  const transport = new StdioServerTransport();
  await server.connect(transport);
}
