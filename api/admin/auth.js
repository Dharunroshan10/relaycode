import {
  clearSessionCookie,
  createSessionToken,
  isAdminConfigured,
  isRequestAdmin,
  setSessionCookie,
  verifyAdminPassword,
} from '../_lib/auth.js';
import { getRedisConfig } from '../_lib/store.js';

export default async function handler(req, res) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');

  if (req.method === 'GET') {
    return res.status(200).json({
      ok: true,
      adminConfigured: isAdminConfigured(),
      redisConfigured: getRedisConfig().configured,
      emailConfigured: Boolean((process.env.RESEND_API_KEY || '').trim()),
      authenticated: isRequestAdmin(req),
    });
  }

  if (req.method === 'DELETE') {
    clearSessionCookie(res);
    return res.status(200).json({ ok: true });
  }

  if (req.method === 'POST') {
    if (!isAdminConfigured()) {
      return res.status(503).json({
        ok: false,
        configured: false,
        error: 'Set ADMIN_PASSWORD (min 6 characters) in Vercel Environment Variables first.',
      });
    }

    let body = req.body;
    if (typeof body === 'string') {
      try {
        body = JSON.parse(body);
      } catch {
        return res.status(400).json({ ok: false, error: 'Invalid JSON body' });
      }
    }
    const password = typeof body?.password === 'string' ? body.password : '';
    if (!verifyAdminPassword(password)) {
      return res.status(401).json({ ok: false, error: 'Invalid admin password.' });
    }

    const token = createSessionToken();
    setSessionCookie(req, res, token);
    return res.status(200).json({ ok: true });
  }

  res.setHeader('Allow', 'GET, POST, DELETE');
  return res.status(405).json({ ok: false, error: 'Method not allowed' });
}
