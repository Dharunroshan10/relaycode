// Shared Upstash Redis REST API helper for RelayCode telemetry, feedback inbox, and admin email campaigns.
// Zero external dependencies; uses native fetch().

export function getRedisConfig() {
  const url = (process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL || '').trim().replace(/\/+$/, '');
  const token = (process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN || '').trim();
  return {
    configured: Boolean(url && token),
    url,
    token,
  };
}

export async function redisPipeline(commands) {
  const cfg = getRedisConfig();
  if (!cfg.configured) {
    throw new Error('REDIS_NOT_CONFIGURED');
  }
  const r = await fetch(`${cfg.url}/pipeline`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${cfg.token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(commands),
  });
  if (!r.ok) {
    throw new Error(`Redis pipeline failed (HTTP ${r.status})`);
  }
  const json = await r.json();
  if (!Array.isArray(json)) {
    throw new Error('Unexpected Redis pipeline response');
  }
  return json.map((item) => {
    if (item && item.error) throw new Error(String(item.error));
    return item ? item.result : null;
  });
}

export async function redisCommand(command) {
  const [res] = await redisPipeline([command]);
  return res;
}

const VALID_AGENTS = new Set(['antigravity', 'claude-code', 'codex']);
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function sanitizeEmail(raw) {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim().toLowerCase().slice(0, 180);
  return EMAIL_RE.test(trimmed) ? trimmed : '';
}

export async function upsertUserTelemetry(input) {
  const installId = typeof input.installId === 'string' ? input.installId.trim().toLowerCase() : '';
  if (!/^[a-f0-9]{16,64}$/.test(installId)) {
    throw new Error('Invalid installId');
  }

  const key = `relaycode:user:${installId}`;
  const nowIso = new Date().toISOString();
  const dayKey = `relaycode:dau:${nowIso.slice(0, 10)}`;

  const existingRaw = await redisCommand(['GET', key]);
  let existing = null;
  if (typeof existingRaw === 'string' && existingRaw) {
    try {
      existing = JSON.parse(existingRaw);
    } catch {
      existing = null;
    }
  }

  const incomingAgents = Array.isArray(input.agents)
    ? Array.from(new Set(input.agents.filter((a) => typeof a === 'string' && VALID_AGENTS.has(a))))
    : [];
  const mergedAgents = existing && Array.isArray(existing.agents)
    ? Array.from(new Set([...existing.agents.filter((a) => VALID_AGENTS.has(a)), ...incomingAgents]))
    : incomingAgents;

  const optInEmail = input.emailOptIn === true ? sanitizeEmail(input.email) : '';
  const optInName =
    input.emailOptIn === true && typeof input.name === 'string'
      ? input.name.trim().slice(0, 120)
      : '';

  const isNewUser = !existing;
  const record = {
    installId,
    firstSeenAt: existing?.firstSeenAt || nowIso,
    lastSeenAt: nowIso,
    launchCount: (Number(existing?.launchCount) || 0) + (input.incrementLaunch === false ? 0 : 1),
    os: typeof input.os === 'string' && input.os.trim() ? input.os.trim().slice(0, 32) : (existing?.os || 'unknown'),
    arch: typeof input.arch === 'string' && input.arch.trim() ? input.arch.trim().slice(0, 24) : (existing?.arch || 'unknown'),
    version:
      typeof input.version === 'string' && input.version.trim()
        ? input.version.trim().slice(0, 32)
        : (existing?.version || '0.1.0'),
    country:
      typeof input.country === 'string' && input.country.trim()
        ? input.country.trim().slice(0, 8).toUpperCase()
        : (existing?.country || ''),
    agents: mergedAgents,
    email: optInEmail || existing?.email || '',
    name: optInName || existing?.name || '',
    emailOptInAt: optInEmail ? (existing?.email === optInEmail ? existing?.emailOptInAt || nowIso : nowIso) : (existing?.emailOptInAt || ''),
  };

  await redisPipeline([
    ['SET', key, JSON.stringify(record)],
    ['SADD', 'relaycode:users', installId],
    ['SADD', dayKey, installId],
    ['EXPIRE', dayKey, 60 * 60 * 24 * 60],
  ]);

  return { isNewUser, deduped: !isNewUser, record };
}

export async function appendFeedbackItem(entry) {
  const cfg = getRedisConfig();
  if (!cfg.configured) return false;
  const payload = {
    id: `fb_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    mode: entry.mode === 'contact' ? 'contact' : 'feedback',
    name: typeof entry.name === 'string' ? entry.name.trim().slice(0, 120) : '',
    email: sanitizeEmail(entry.email),
    topic: typeof entry.topic === 'string' ? entry.topic.trim().slice(0, 80) : 'General',
    subject: typeof entry.subject === 'string' ? entry.subject.trim().slice(0, 160) : '',
    rating: Number.isInteger(entry.rating) && entry.rating >= 1 && entry.rating <= 5 ? entry.rating : null,
    message: typeof entry.message === 'string' ? entry.message.trim().slice(0, 4000) : '',
    createdAt: new Date().toISOString(),
  };
  await redisPipeline([
    ['LPUSH', 'relaycode:feedback', JSON.stringify(payload)],
    ['LTRIM', 'relaycode:feedback', 0, 199],
  ]);
  return true;
}

export async function appendCampaignItem(entry) {
  const payload = {
    id: `cmp_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    mode: entry.mode === 'broadcast' ? 'broadcast' : 'single',
    subject: String(entry.subject || '').slice(0, 180),
    recipientsCount: Number(entry.recipientsCount) || 0,
    sentCount: Number(entry.sentCount) || 0,
    failedCount: Number(entry.failedCount) || 0,
    targetSample: Array.isArray(entry.targetSample) ? entry.targetSample.slice(0, 5) : [],
    sentAt: new Date().toISOString(),
  };
  await redisPipeline([
    ['LPUSH', 'relaycode:campaigns', JSON.stringify(payload)],
    ['LTRIM', 'relaycode:campaigns', 0, 99],
  ]);
  return payload;
}

export async function listUniqueUsers() {
  const idsRaw = await redisCommand(['SMEMBERS', 'relaycode:users']);
  const ids = Array.isArray(idsRaw) ? idsRaw.filter((x) => typeof x === 'string' && x) : [];
  if (ids.length === 0) return [];

  const rows = await redisPipeline(ids.map((id) => ['GET', `relaycode:user:${id}`]));
  const users = [];
  for (const raw of rows) {
    if (typeof raw !== 'string' || !raw) continue;
    try {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed.installId === 'string') {
        users.push(parsed);
      }
    } catch {
      // Skip malformed entry
    }
  }
  users.sort((a, b) => (Date.parse(b.lastSeenAt) || 0) - (Date.parse(a.lastSeenAt) || 0));
  return users;
}

export async function getAdminDashboardData() {
  const users = await listUniqueUsers();
  const [feedbackRaw, campaignsRaw] = await redisPipeline([
    ['LRANGE', 'relaycode:feedback', 0, 99],
    ['LRANGE', 'relaycode:campaigns', 0, 49],
  ]);

  const now = Date.now();
  const dayMs = 86_400_000;
  let activeToday = 0;
  let active7d = 0;
  let active30d = 0;
  const optedInEmailSet = new Set();
  const byOs = {};
  const byVersion = {};
  const byAgent = { antigravity: 0, 'claude-code': 0, codex: 0 };

  for (const u of users) {
    const lastMs = Date.parse(u.lastSeenAt) || 0;
    const age = now - lastMs;
    if (age <= dayMs) activeToday++;
    if (age <= 7 * dayMs) active7d++;
    if (age <= 30 * dayMs) active30d++;
    if (u.email && EMAIL_RE.test(u.email)) {
      optedInEmailSet.add(u.email.toLowerCase());
    }
    const osKey = u.os || 'unknown';
    byOs[osKey] = (byOs[osKey] || 0) + 1;
    const verKey = u.version || 'unknown';
    byVersion[verKey] = (byVersion[verKey] || 0) + 1;
    if (Array.isArray(u.agents)) {
      for (const a of u.agents) {
        if (a in byAgent) byAgent[a]++;
      }
    }
  }

  const parseList = (list) =>
    Array.isArray(list)
      ? list
          .map((item) => {
            if (typeof item !== 'string') return null;
            try {
              return JSON.parse(item);
            } catch {
              return null;
            }
          })
          .filter(Boolean)
      : [];

  return {
    summary: {
      totalUniqueUsers: users.length,
      activeToday,
      active7d,
      active30d,
      optedInEmails: optedInEmailSet.size,
      byOs,
      byVersion,
      byAgent,
    },
    users,
    feedback: parseList(feedbackRaw),
    campaigns: parseList(campaignsRaw),
  };
}
