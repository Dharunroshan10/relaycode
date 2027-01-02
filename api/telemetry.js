import { getRedisConfig, upsertUserTelemetry } from './_lib/store.js';

export default async function handler(req, res) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ ok: false, error: 'Method not allowed' });
  }

  let body = req.body;
  if (typeof body === 'string') {
    try {
      body = JSON.parse(body);
    } catch {
      return res.status(400).json({ ok: false, error: 'Invalid JSON body' });
    }
  }
  if (!body || typeof body !== 'object') {
    return res.status(400).json({ ok: false, error: 'Missing request payload' });
  }

  const redis = getRedisConfig();
  if (!redis.configured) {
    return res.status(503).json({
      ok: false,
      configured: false,
      error: 'Telemetry store is not configured yet (set UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN).',
    });
  }

  try {
    const country = String(req.headers?.['x-vercel-ip-country'] || '').trim();
    const result = await upsertUserTelemetry({
      installId: body.installId,
      version: body.version,
      os: body.os,
      arch: body.arch,
      agents: body.agents,
      country,
      email: body.email,
      name: body.name,
      emailOptIn: body.emailOptIn === true,
      incrementLaunch: body.incrementLaunch !== false,
    });
    return res.status(200).json({
      ok: true,
      isNewUser: result.isNewUser,
      deduped: result.deduped,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const status = msg.includes('Invalid installId') ? 400 : 500;
    return res.status(status).json({ ok: false, error: msg });
  }
}
