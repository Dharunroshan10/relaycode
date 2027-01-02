import { z } from 'zod';

export const AgentNameSchema = z.enum(['antigravity', 'claude-code', 'codex']);
export type AgentName = z.infer<typeof AgentNameSchema>;

export const GitFingerprintSchema = z.object({
  headSha: z.string(),
  statusPorcelain: z.string(),
  trackedDiffHash: z.string(),
  stagedDiffHash: z.string(),
  untrackedFilesHash: z.string(),
  untrackedFiles: z.array(z.string()),
  combinedHash: z.string(),
  capturedAt: z.string(),
});
export type GitFingerprint = z.infer<typeof GitFingerprintSchema>;

export const CheckpointStatusSchema = z.enum([
  'active',
  'paused',
  'completed',
  'failed',
]);
export type CheckpointStatus = z.infer<typeof CheckpointStatusSchema>;

export const CheckpointSchema = z.object({
  version: z.literal('1.0').default('1.0'),
  id: z.string().min(1),
  agent: AgentNameSchema.optional(),
  repoPath: z.string().min(1),
  goal: z.string().min(1),
  completed_steps: z.array(z.string()).default([]),
  remaining_steps: z.array(z.string()).default([]),
  key_files: z.array(z.string()).default([]),
  verification_command: z.string().optional(),
  active_branch: z.string().optional(),
  session_id: z.string().optional(),
  notes: z.string().optional(),
  status: CheckpointStatusSchema.default('active'),
  created_at: z.string(),
  updated_at: z.string(),
  git_fingerprint: GitFingerprintSchema.optional(),
});
export type Checkpoint = z.infer<typeof CheckpointSchema>;

export const HookEventSchema = z.object({
  id: z.string().min(1),
  agent: AgentNameSchema,
  eventType: z.string().default('unknown'),
  cwd: z.string().optional(),
  sessionId: z.string().optional(),
  conversationId: z.string().optional(),
  errorType: z.string().optional(),
  errorMessage: z.string().optional(),
  terminationReason: z.string().optional(),
  rawPayload: z.unknown().optional(),
  timestamp: z.string(),
  isRateLimit: z.boolean().default(false),
  parsedResetUtc: z.string().optional(),
});
export type HookEvent = z.infer<typeof HookEventSchema>;

export const JobStatusSchema = z.enum([
  'pending',
  'waiting',
  'running',
  'completed',
  'failed',
  'failed_verification',
  'aborted_manual_edit',
  'paused_circuit_breaker',
  'paused_user',
  'cancelled',
]);
export type JobStatus = z.infer<typeof JobStatusSchema>;

export const JobRecordSchema = z.object({
  id: z.string(),
  repo_path: z.string(),
  agent: AgentNameSchema,
  status: JobStatusSchema,
  session_id: z.string().nullable(),
  checkpoint_path: z.string().nullable(),
  fingerprint_json: z.string().nullable(),
  snapshot_dir: z.string().nullable(),
  worktree_path: z.string().nullable(),
  branch_name: z.string().nullable(),
  resume_at_utc: z.string(),
  requeue_count: z.number().int().nonnegative(),
  reset_source: z.string().nullable(),
  last_error: z.string().nullable(),
  verification_command: z.string().nullable(),
  diff_summary: z.string().nullable(),
  created_at: z.string(),
  updated_at: z.string(),
});
export type JobRecord = z.infer<typeof JobRecordSchema>;

export const RunRecordSchema = z.object({
  id: z.string(),
  job_id: z.string(),
  attempt: z.number().int().positive(),
  started_at: z.string(),
  finished_at: z.string().nullable(),
  exit_code: z.number().int().nullable(),
  turns: z.number().int().nonnegative(),
  status: z.string(),
  error_summary: z.string().nullable(),
  log_path: z.string().nullable(),
});
export type RunRecord = z.infer<typeof RunRecordSchema>;

export const AuditLogRecordSchema = z.object({
  id: z.number().int(),
  job_id: z.string().nullable(),
  level: z.enum(['debug', 'info', 'warn', 'error']),
  event: z.string(),
  message: z.string(),
  metadata_json: z.string().nullable(),
  created_at: z.string(),
});
export type AuditLogRecord = z.infer<typeof AuditLogRecordSchema>;

export const ProjectRecordSchema = z.object({
  path: z.string(),
  name: z.string(),
  added_at: z.string(),
  last_seen_at: z.string(),
});
export type ProjectRecord = z.infer<typeof ProjectRecordSchema>;

export const NotificationChannelSchema = z.enum([
  'desktop',
  'mobile_push',
  'telegram',
  'discord',
  'webhook',
  'sms',
  'whatsapp',
]);
export type NotificationChannel = z.infer<typeof NotificationChannelSchema>;

export const NotificationLogRecordSchema = z.object({
  id: z.number().int(),
  job_id: z.string().nullable(),
  event: z.string(),
  channel: NotificationChannelSchema,
  ok: z.boolean(),
  title: z.string(),
  error: z.string().nullable(),
  created_at: z.string(),
});
export type NotificationLogRecord = z.infer<typeof NotificationLogRecordSchema>;

export const TelegramConfigSchema = z.object({
  enabled: z.boolean().default(true),
  botToken: z.string().min(1),
  chatId: z.string().min(1),
});

export const DiscordConfigSchema = z.object({
  enabled: z.boolean().default(true),
  webhookUrl: z.string().min(1),
});

export const WebhookConfigSchema = z.object({
  enabled: z.boolean().default(true),
  url: z.string().min(1),
  headers: z.record(z.string(), z.string()).default({}),
});

export const SmsConfigSchema = z.object({
  enabled: z.boolean().default(true),
  provider: z.enum(['twilio']).default('twilio'),
  accountSid: z.string().min(1),
  authToken: z.string().min(1),
  fromNumber: z.string().min(1),
  toNumber: z.string().min(1),
});

export const WhatsappConfigSchema = z.object({
  enabled: z.boolean().default(true),
  provider: z.enum(['twilio', 'meta_cloud']).default('twilio'),
  toNumber: z.string().min(1),
  // Twilio fields
  accountSid: z.string().optional(),
  authToken: z.string().optional(),
  fromNumber: z.string().optional(),
  // Meta WhatsApp Cloud API fields
  phoneNumberId: z.string().optional(),
  accessToken: z.string().optional(),
});

export const MobilePushConfigSchema = z.object({
  enabled: z.boolean().default(true),
  phoneNumber: z.string().default(''),
  topic: z.string().min(1),
  serverUrl: z.string().default('https://ntfy.sh'),
});

export const NotificationsConfigSchema = z.object({
  desktop: z.boolean().default(true),
  mobilePush: MobilePushConfigSchema.optional(),
  telegram: TelegramConfigSchema.optional(),
  discord: DiscordConfigSchema.optional(),
  webhook: WebhookConfigSchema.optional(),
  sms: SmsConfigSchema.optional(),
  whatsapp: WhatsappConfigSchema.optional(),
});

export const DEFAULT_CLAUDE_ALLOWED_TOOLS = [
  'Read',
  'Edit',
  'Write',
  'Glob',
  'Grep',
  'Bash(npm test *)',
  'Bash(pnpm test *)',
  'Bash(pytest *)',
  'Bash(git status)',
  'Bash(git diff *)',
];

export const GlobalConfigSchema = z.object({
  heartbeatSeconds: z.number().positive().default(15),
  safetyBufferSeconds: z.number().nonnegative().default(60),
  maxRuntimeMinutes: z.number().positive().default(20),
  maxTurns: z.number().int().positive().default(25),
  maxConsecutiveErrors: z.number().int().positive().default(3),
  maxRequeues: z.number().int().nonnegative().default(2),
  fallbackBackoffMinutes: z.array(z.number().positive()).min(1).default([30, 60, 120]),
  resumeOnAccountSwitch: z.boolean().default(true),
  defaultTimezone: z.string().optional(),
  daemon: z
    .object({
      autoStart: z.boolean().default(true),
      ipcPort: z.number().int().nonnegative().default(0),
    })
    .default({ autoStart: true, ipcPort: 0 }),
  notifications: NotificationsConfigSchema.default({ desktop: true }),
  telemetry: z
    .object({
      enabled: z.boolean().default(true),
      email: z.string().optional(),
      name: z.string().optional(),
      emailOptIn: z.boolean().default(false),
    })
    .default({ enabled: true, emailOptIn: false }),
  agents: z
    .object({
      antigravity: z
        .object({
          bin: z.string().optional(),
          dangerouslySkipPermissions: z.boolean().default(false),
        })
        .default({ dangerouslySkipPermissions: false }),
      claudeCode: z
        .object({
          bin: z.string().optional(),
          allowedTools: z.array(z.string()).default(DEFAULT_CLAUDE_ALLOWED_TOOLS),
        })
        .default({ allowedTools: DEFAULT_CLAUDE_ALLOWED_TOOLS }),
      codex: z
        .object({
          bin: z.string().optional(),
          sandbox: z.enum(['read-only', 'workspace-write', 'danger-full-access']).default('workspace-write'),
          approvalPolicy: z.enum(['untrusted', 'on-failure', 'on-request', 'never']).default('never'),
        })
        .default({ sandbox: 'workspace-write', approvalPolicy: 'never' }),
    })
    .default({
      antigravity: { dangerouslySkipPermissions: false },
      claudeCode: { allowedTools: DEFAULT_CLAUDE_ALLOWED_TOOLS },
      codex: { sandbox: 'workspace-write', approvalPolicy: 'never' },
    }),
});
export type GlobalConfig = z.infer<typeof GlobalConfigSchema>;

export const RepoConfigSchema = z.object({
  verification_command: z.string().optional(),
  maxRuntimeMinutes: z.number().positive().optional(),
  maxTurns: z.number().int().positive().optional(),
  maxConsecutiveErrors: z.number().int().positive().optional(),
  maxRequeues: z.number().int().nonnegative().optional(),
  agents: z
    .object({
      antigravity: z
        .object({
          dangerouslySkipPermissions: z.boolean().optional(),
        })
        .optional(),
      claudeCode: z
        .object({
          allowedTools: z.array(z.string()).optional(),
          mcpConfigPath: z.string().optional(),
        })
        .optional(),
      codex: z
        .object({
          sandbox: z.enum(['read-only', 'workspace-write', 'danger-full-access']).optional(),
          approvalPolicy: z.enum(['untrusted', 'on-failure', 'on-request', 'never']).optional(),
        })
        .optional(),
    })
    .optional(),
});
export type RepoConfig = z.infer<typeof RepoConfigSchema>;
