import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  CheckpointSchema,
  type AgentName,
  type Checkpoint,
  type GitFingerprint,
} from '../types/checkpoint.js';
import { getCheckpointPath } from './paths.js';

export function generateId(prefix: string): string {
  const ts = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
  const rand = crypto.randomBytes(4).toString('hex');
  return `${prefix}_${ts}_${rand}`;
}

export function readCheckpoint(repoPath: string): Checkpoint | null {
  const filePath = getCheckpointPath(repoPath);
  if (!fs.existsSync(filePath)) {
    return null;
  }
  const text = fs.readFileSync(filePath, 'utf8');
  const parsed: unknown = JSON.parse(text);
  return CheckpointSchema.parse(parsed);
}

export interface SaveCheckpointInput {
  repoPath: string;
  goal: string;
  completed_steps?: string[];
  remaining_steps?: string[];
  key_files?: string[];
  verification_command?: string;
  active_branch?: string;
  session_id?: string;
  notes?: string;
  agent?: AgentName;
  status?: Checkpoint['status'];
  git_fingerprint?: GitFingerprint;
}

export function writeCheckpoint(input: SaveCheckpointInput): Checkpoint {
  const repoPath = path.resolve(input.repoPath);
  const filePath = getCheckpointPath(repoPath);
  const existing = readCheckpoint(repoPath);
  const now = new Date().toISOString();

  const checkpoint: Checkpoint = CheckpointSchema.parse({
    version: '1.0',
    id: existing?.status === 'active' || existing?.status === 'paused' ? existing.id : generateId('ckpt'),
    agent: input.agent ?? existing?.agent,
    repoPath,
    goal: input.goal,
    completed_steps: input.completed_steps ?? [],
    remaining_steps: input.remaining_steps ?? [],
    key_files: input.key_files ?? [],
    verification_command: input.verification_command ?? existing?.verification_command,
    active_branch: input.active_branch ?? existing?.active_branch,
    session_id: input.session_id ?? existing?.session_id,
    notes: input.notes ?? existing?.notes,
    status: input.status ?? 'active',
    created_at:
      existing && (existing.status === 'active' || existing.status === 'paused')
        ? existing.created_at
        : now,
    updated_at: now,
    git_fingerprint: input.git_fingerprint ?? existing?.git_fingerprint,
  });

  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tempPath = `${filePath}.tmp.${process.pid}.${crypto.randomBytes(2).toString('hex')}`;
  fs.writeFileSync(tempPath, JSON.stringify(checkpoint, null, 2) + '\n', 'utf8');
  fs.renameSync(tempPath, filePath);
  return checkpoint;
}

export function markCheckpointComplete(repoPath: string, summary?: string): Checkpoint | null {
  const resolved = path.resolve(repoPath);
  const existing = readCheckpoint(resolved);
  if (!existing) {
    return null;
  }
  const now = new Date().toISOString();
  const completedSteps = [
    ...existing.completed_steps,
    ...existing.remaining_steps.filter((s) => !existing.completed_steps.includes(s)),
  ];
  const notes = summary
    ? existing.notes
      ? `${existing.notes}\n\n[Completed ${now}] ${summary}`
      : `[Completed ${now}] ${summary}`
    : existing.notes;

  const updated: Checkpoint = CheckpointSchema.parse({
    ...existing,
    completed_steps: completedSteps,
    remaining_steps: [],
    status: 'completed',
    notes,
    updated_at: now,
  });

  const filePath = getCheckpointPath(resolved);
  const tempPath = `${filePath}.tmp.${process.pid}.${crypto.randomBytes(2).toString('hex')}`;
  fs.writeFileSync(tempPath, JSON.stringify(updated, null, 2) + '\n', 'utf8');
  fs.renameSync(tempPath, filePath);
  return updated;
}
