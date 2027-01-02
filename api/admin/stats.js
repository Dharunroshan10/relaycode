import { requireAdmin } from '../_lib/auth.js';
import { getAdminDashboardData, getRedisConfig } from '../_lib/store.js';

export default async function handler(req, res) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');

  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ ok: false, error: 'Method not allowed' });
  }

  if (!requireAdmin(req, res)) return;

  const redis = getRedisConfig();
  if (!redis.configured) {
    return res.status(503).json({
      ok: false,
      redisConfigured: false,
      emailConfigured: Boolean((process.env.RESEND_API_KEY || '').trim()),
      error: 'Set UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN in Vercel Environment Variables to track unique users.',
    });
  }

  try {
    const data = await getAdminDashboardData();
    return res.status(200).json({
      ok: true,
      redisConfigured: true,
      emailConfigured: Boolean((process.env.RESEND_API_KEY || '').trim()),
      ...data,
    });
  } catch (err) {
    return res.status(500).json({
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    });
  }
}
