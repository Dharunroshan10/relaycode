import fs from 'node:fs';
import path from 'node:path';
import type {
  AgentName,
  AuditLogRecord,
  JobRecord,
  JobStatus,
  NotificationChannel,
  NotificationLogRecord,
  ProjectRecord,
  RunRecord,
} from '../types/checkpoint.js';
import { canonicalizePath, getDbPath } from './paths.js';

type SqliteStatement = {
  run(...params: unknown[]): { changes: number | bigint; lastInsertRowid: number | bigint };
  get(...params: unknown[]): Record<string, unknown> | undefined;
  all(...params: unknown[]): Record<string, unknown>[];
};

type SqliteDatabase = {
  exec(sql: string): void;
  prepare(sql: string): SqliteStatement;
  close(): void;
};

type SqliteModule = {
  DatabaseSync: new (path: string) => SqliteDatabase;
};

let cachedSqliteModule: SqliteModule | null = null;

async function loadSqliteModule(): Promise<SqliteModule> {
  if (cachedSqliteModule) {
    return cachedSqliteModule;
  }
  const origEmitWarning = process.emitWarning;
  process.emitWarning = ((warning: string | Error, ...args: unknown[]) => {
    const msg = typeof warning === 'string' ? warning : warning?.message ?? '';
    if (msg.includes('SQLite is an experimental feature')) {
      return;
    }
    return (origEmitWarning as (...a: unknown[]) => void).call(process, warning, ...args);
  }) as typeof process.emitWarning;

  try {
    const mod = (await import('node:sqlite')) as unknown as SqliteModule;
    cachedSqliteModule = mod;
    return mod;
  } finally {
    process.emitWarning = origEmitWarning;
  }
}

const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS jobs (
  id TEXT PRIMARY KEY,
  repo_path TEXT NOT NULL,
  agent TEXT NOT NULL,
  status TEXT NOT NULL,
  session_id TEXT,
  checkpoint_path TEXT,
  fingerprint_json TEXT,
  snapshot_dir TEXT,
  worktree_path TEXT,
  branch_name TEXT,
  resume_at_utc TEXT NOT NULL,
  requeue_count INTEGER NOT NULL DEFAULT 0,
  reset_source TEXT,
  last_error TEXT,
  verification_command TEXT,
  diff_summary TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_jobs_status_resume ON jobs(status, resume_at_utc);
CREATE INDEX IF NOT EXISTS idx_jobs_repo_status ON jobs(repo_path, status);

CREATE TABLE IF NOT EXISTS runs (
  id TEXT PRIMARY KEY,
  job_id TEXT NOT NULL,
  attempt INTEGER NOT NULL,
  started_at TEXT NOT NULL,
  finished_at TEXT,
  exit_code INTEGER,
  turns INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL,
  error_summary TEXT,
  log_path TEXT,
  FOREIGN KEY (job_id) REFERENCES jobs(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_runs_job_id ON runs(job_id);

CREATE TABLE IF NOT EXISTS audit_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  job_id TEXT,
  level TEXT NOT NULL,
  event TEXT NOT NULL,
  message TEXT NOT NULL,
  metadata_json TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_job_id ON audit_logs(job_id);

CREATE TABLE IF NOT EXISTS daemon_state (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS projects (
  path TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  added_at TEXT NOT NULL,
  last_seen_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS notification_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  job_id TEXT,
  event TEXT NOT NULL,
  channel TEXT NOT NULL,
  ok INTEGER NOT NULL,
  title TEXT NOT NULL,
  error TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_notification_logs_created ON notification_logs(id DESC);
`;

export interface CreateJobInput {
  id: string;
  repo_path: string;
  agent: AgentName;
  status: JobStatus;
  session_id?: string | null;
  checkpoint_path?: string | null;
  fingerprint_json?: string | null;
  snapshot_dir?: string | null;
  worktree_path?: string | null;
  branch_name?: string | null;
  resume_at_utc: string;
  requeue_count?: number;
  reset_source?: string | null;
  last_error?: string | null;
  verification_command?: string | null;
  diff_summary?: string | null;
}

export type UpdateJobPatch = Partial<
  Omit<JobRecord, 'id' | 'created_at' | 'updated_at'>
>;

export interface CreateRunInput {
  id: string;
  job_id: string;
  attempt: number;
  started_at?: string;
  status: string;
  log_path?: string | null;
}

export type UpdateRunPatch = Partial<
  Omit<RunRecord, 'id' | 'job_id' | 'attempt' | 'started_at'>
>;

function asJobRecord(row: Record<string, unknown>): JobRecord {
  return {
    id: String(row.id),
    repo_path: String(row.repo_path),
    agent: String(row.agent) as AgentName,
    status: String(row.status) as JobStatus,
    session_id: row.session_id === null ? null : String(row.session_id),
    checkpoint_path: row.checkpoint_path === null ? null : String(row.checkpoint_path),
    fingerprint_json: row.fingerprint_json === null ? null : String(row.fingerprint_json),
    snapshot_dir: row.snapshot_dir === null ? null : String(row.snapshot_dir),
    worktree_path: row.worktree_path === null ? null : String(row.worktree_path),
    branch_name: row.branch_name === null ? null : String(row.branch_name),
    resume_at_utc: String(row.resume_at_utc),
    requeue_count: Number(row.requeue_count),
    reset_source: row.reset_source === null ? null : String(row.reset_source),
    last_error: row.last_error === null ? null : String(row.last_error),
    verification_command:
      row.verification_command === null ? null : String(row.verification_command),
    diff_summary: row.diff_summary === null ? null : String(row.diff_summary),
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
  };
}

function asRunRecord(row: Record<string, unknown>): RunRecord {
  return {
    id: String(row.id),
    job_id: String(row.job_id),
    attempt: Number(row.attempt),
    started_at: String(row.started_at),
    finished_at: row.finished_at === null ? null : String(row.finished_at),
    exit_code: row.exit_code === null ? null : Number(row.exit_code),
    turns: Number(row.turns),
    status: String(row.status),
    error_summary: row.error_summary === null ? null : String(row.error_summary),
    log_path: row.log_path === null ? null : String(row.log_path),
  };
}

function asAuditLogRecord(row: Record<string, unknown>): AuditLogRecord {
  return {
    id: Number(row.id),
    job_id: row.job_id === null ? null : String(row.job_id),
    level: String(row.level) as AuditLogRecord['level'],
    event: String(row.event),
    message: String(row.message),
    metadata_json: row.metadata_json === null ? null : String(row.metadata_json),
    created_at: String(row.created_at),
  };
}

function asProjectRecord(row: Record<string, unknown>): ProjectRecord {
  return {
    path: String(row.path),
    name: String(row.name),
    added_at: String(row.added_at),
    last_seen_at: String(row.last_seen_at),
  };
}

function asNotificationLogRecord(row: Record<string, unknown>): NotificationLogRecord {
  return {
    id: Number(row.id),
    job_id: row.job_id === null ? null : String(row.job_id),
    event: String(row.event),
    channel: String(row.channel) as NotificationChannel,
    ok: Number(row.ok) === 1,
    title: String(row.title),
    error: row.error === null ? null : String(row.error),
    created_at: String(row.created_at),
  };
}

export class RelayCodeDB {
  private readonly db: SqliteDatabase;
  public readonly dbPath: string;
  private closed = false;

  private constructor(db: SqliteDatabase, dbPath: string) {
    this.db = db;
    this.dbPath = dbPath;
  }

  static async open(dbPath: string = getDbPath()): Promise<RelayCodeDB> {
    if (dbPath !== ':memory:') {
      fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    }
    const { DatabaseSync } = await loadSqliteModule();
    const db = new DatabaseSync(dbPath);
    db.exec('PRAGMA foreign_keys = ON;');
    db.exec('PRAGMA busy_timeout = 5000;');
    if (dbPath !== ':memory:') {
      db.exec('PRAGMA journal_mode = WAL;');
    }
    db.exec(SCHEMA_SQL);
    return new RelayCodeDB(db, dbPath);
  }

  createJob(input: CreateJobInput): JobRecord {
    const now = new Date().toISOString();
    const stmt = this.db.prepare(`
      INSERT INTO jobs (
        id, repo_path, agent, status, session_id, checkpoint_path,
        fingerprint_json, snapshot_dir, worktree_path, branch_name,
        resume_at_utc, requeue_count, reset_source, last_error,
        verification_command, diff_summary, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const resolvedRepo = canonicalizePath(input.repo_path);
    stmt.run(
      input.id,
      resolvedRepo,
      input.agent,
      input.status,
      input.session_id ?? null,
      input.checkpoint_path ?? null,
      input.fingerprint_json ?? null,
      input.snapshot_dir ?? null,
      input.worktree_path ?? null,
      input.branch_name ?? null,
      input.resume_at_utc,
      input.requeue_count ?? 0,
      input.reset_source ?? null,
      input.last_error ?? null,
      input.verification_command ?? null,
      input.diff_summary ?? null,
      now,
      now,
    );
    this.upsertProject(resolvedRepo);
    const created = this.getJob(input.id);
    if (!created) {
      throw new Error(`Failed to reload newly created job ${input.id}`);
    }
    return created;
  }

  getJob(id: string): JobRecord | null {
    const row = this.db.prepare('SELECT * FROM jobs WHERE id = ?').get(id);
    return row ? asJobRecord(row) : null;
  }

  listJobs(opts?: { status?: JobStatus; repoPath?: string; limit?: number }): JobRecord[] {
    const conditions: string[] = [];
    const params: unknown[] = [];

    if (opts?.status) {
      conditions.push('status = ?');
      params.push(opts.status);
    }
    if (opts?.repoPath) {
      conditions.push('repo_path = ?');
      params.push(canonicalizePath(opts.repoPath));
    }

    const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const limit = opts?.limit ?? 100;
    params.push(limit);

    const rows = this.db
      .prepare(`SELECT * FROM jobs ${where} ORDER BY created_at DESC LIMIT ?`)
      .all(...params);
    return rows.map(asJobRecord);
  }

  updateJob(id: string, patch: UpdateJobPatch): JobRecord | null {
    const existing = this.getJob(id);
    if (!existing) {
      return null;
    }

    const entries = Object.entries(patch).filter(([, v]) => v !== undefined);
    const now = new Date().toISOString();
    const sets = entries.map(([k]) => `${k} = ?`);
    const values: unknown[] = entries.map(([, v]) => v);
    sets.push('updated_at = ?');
    values.push(now, id);

    this.db.prepare(`UPDATE jobs SET ${sets.join(', ')} WHERE id = ?`).run(...values);
    return this.getJob(id);
  }

  findDueJobs(nowMs: number = Date.now()): JobRecord[] {
    const rows = this.db
      .prepare(`SELECT * FROM jobs WHERE status IN ('pending', 'waiting') ORDER BY resume_at_utc ASC`)
      .all();
    return rows
      .map(asJobRecord)
      .filter((job) => {
        const ts = Date.parse(job.resume_at_utc);
        return Number.isFinite(ts) && ts <= nowMs;
      });
  }

  findActiveJobForRepo(repoPath: string): JobRecord | null {
    const resolved = canonicalizePath(repoPath);
    const row = this.db
      .prepare(
        `SELECT * FROM jobs WHERE repo_path = ? AND status IN ('pending', 'waiting', 'running') ORDER BY created_at DESC LIMIT 1`,
      )
      .get(resolved);
    return row ? asJobRecord(row) : null;
  }

  createRun(input: CreateRunInput): RunRecord {
    const startedAt = input.started_at ?? new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO runs (id, job_id, attempt, started_at, status, log_path) VALUES (?, ?, ?, ?, ?, ?)`,
      )
      .run(input.id, input.job_id, input.attempt, startedAt, input.status, input.log_path ?? null);
    const row = this.db.prepare('SELECT * FROM runs WHERE id = ?').get(input.id);
    if (!row) {
      throw new Error(`Failed to load created run ${input.id}`);
    }
    return asRunRecord(row);
  }

  updateRun(id: string, patch: UpdateRunPatch): RunRecord | null {
    const entries = Object.entries(patch).filter(([, v]) => v !== undefined);
    if (entries.length === 0) {
      const row = this.db.prepare('SELECT * FROM runs WHERE id = ?').get(id);
      return row ? asRunRecord(row) : null;
    }
    const sets = entries.map(([k]) => `${k} = ?`);
    const values: unknown[] = entries.map(([, v]) => v);
    values.push(id);
    this.db.prepare(`UPDATE runs SET ${sets.join(', ')} WHERE id = ?`).run(...values);
    const row = this.db.prepare('SELECT * FROM runs WHERE id = ?').get(id);
    return row ? asRunRecord(row) : null;
  }

  listRuns(jobId: string): RunRecord[] {
    const rows = this.db
      .prepare('SELECT * FROM runs WHERE job_id = ? ORDER BY attempt ASC')
      .all(jobId);
    return rows.map(asRunRecord);
  }

  appendAuditLog(entry: {
    job_id?: string | null;
    level: AuditLogRecord['level'];
    event: string;
    message: string;
    metadata?: unknown;
  }): AuditLogRecord {
    const now = new Date().toISOString();
    const res = this.db
      .prepare(
        `INSERT INTO audit_logs (job_id, level, event, message, metadata_json, created_at) VALUES (?, ?, ?, ?, ?, ?)`,
      )
      .run(
        entry.job_id ?? null,
        entry.level,
        entry.event,
        entry.message,
        entry.metadata !== undefined ? JSON.stringify(entry.metadata) : null,
        now,
      );
    const row = this.db
      .prepare('SELECT * FROM audit_logs WHERE id = ?')
      .get(Number(res.lastInsertRowid));
    if (!row) {
      throw new Error('Failed to load inserted audit log');
    }
    return asAuditLogRecord(row);
  }

  listAuditLogs(opts?: { jobId?: string; limit?: number }): AuditLogRecord[] {
    const limit = opts?.limit ?? 100;
    if (opts?.jobId) {
      const rows = this.db
        .prepare('SELECT * FROM audit_logs WHERE job_id = ? ORDER BY id DESC LIMIT ?')
        .all(opts.jobId, limit);
      return rows.map(asAuditLogRecord);
    }
    const rows = this.db
      .prepare('SELECT * FROM audit_logs ORDER BY id DESC LIMIT ?')
      .all(limit);
    return rows.map(asAuditLogRecord);
  }

  getState(key: string): string | null {
    const row = this.db.prepare('SELECT value FROM daemon_state WHERE key = ?').get(key);
    return row ? String(row.value) : null;
  }

  setState(key: string, value: string): void {
    const now = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO daemon_state (key, value, updated_at) VALUES (?, ?, ?)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
      )
      .run(key, value, now);
  }

  upsertProject(repoPath: string, name?: string): ProjectRecord {
    const resolved = canonicalizePath(repoPath);
    const displayName = name?.trim() || path.basename(resolved) || resolved;
    const now = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO projects (path, name, added_at, last_seen_at) VALUES (?, ?, ?, ?)
         ON CONFLICT(path) DO UPDATE SET name = excluded.name, last_seen_at = excluded.last_seen_at`,
      )
      .run(resolved, displayName, now, now);
    const row = this.db.prepare('SELECT * FROM projects WHERE path = ?').get(resolved);
    if (!row) {
      throw new Error(`Failed to load project ${resolved}`);
    }
    return asProjectRecord(row);
  }

  removeProject(repoPath: string): boolean {
    const resolved = canonicalizePath(repoPath);
    const res = this.db.prepare('DELETE FROM projects WHERE path = ?').run(resolved);
    return Number(res.changes) > 0;
  }

  listProjects(): ProjectRecord[] {
    const rows = this.db.prepare('SELECT * FROM projects ORDER BY last_seen_at DESC').all();
    return rows.map(asProjectRecord);
  }

  appendNotificationLog(entry: {
    job_id?: string | null;
    event: string;
    channel: NotificationChannel;
    ok: boolean;
    title: string;
    error?: string | null;
  }): NotificationLogRecord {
    const now = new Date().toISOString();
    const res = this.db
      .prepare(
        `INSERT INTO notification_logs (job_id, event, channel, ok, title, error, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        entry.job_id ?? null,
        entry.event,
        entry.channel,
        entry.ok ? 1 : 0,
        entry.title,
        entry.error ?? null,
        now,
      );
    const row = this.db
      .prepare('SELECT * FROM notification_logs WHERE id = ?')
      .get(Number(res.lastInsertRowid));
    if (!row) {
      throw new Error('Failed to load inserted notification log');
    }
    return asNotificationLogRecord(row);
  }

  listNotificationLogs(opts?: { jobId?: string; limit?: number }): NotificationLogRecord[] {
    const limit = opts?.limit ?? 50;
    if (opts?.jobId) {
      const rows = this.db
        .prepare('SELECT * FROM notification_logs WHERE job_id = ? ORDER BY id DESC LIMIT ?')
        .all(opts.jobId, limit);
      return rows.map(asNotificationLogRecord);
    }
    const rows = this.db
      .prepare('SELECT * FROM notification_logs ORDER BY id DESC LIMIT ?')
      .all(limit);
    return rows.map(asNotificationLogRecord);
  }

  close(): void {
    if (!this.closed) {
      this.closed = true;
      this.db.close();
    }
  }
}
