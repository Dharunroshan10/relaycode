import crypto from 'node:crypto';

const COOKIE_NAME = 'rc_admin_session';
const SESSION_TTL_MS = 24 * 60 * 60 * 1000;

function getAdminPassword() {
  return (process.env.ADMIN_PASSWORD || '').trim();
}

function getSigningSecret() {
  const explicit = (process.env.ADMIN_SESSION_SECRET || '').trim();
  if (explicit) return explicit;
  return `relaycode-admin:${getAdminPassword()}`;
}

export function isAdminConfigured() {
  return getAdminPassword().length >= 6;
}

export function verifyAdminPassword(candidate) {
  const expected = getAdminPassword();
  if (!expected || typeof candidate !== 'string') return false;
  const a = crypto.createHash('sha256').update(expected).digest();
  const b = crypto.createHash('sha256').update(candidate).digest();
  return crypto.timingSafeEqual(a, b);
}

export function createSessionToken() {
  const exp = Date.now() + SESSION_TTL_MS;
  const nonce = crypto.randomBytes(12).toString('hex');
  const payload = `${exp}.${nonce}`;
  const sig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

export function verifySessionToken(token) {
  if (!isAdminConfigured() || typeof token !== 'string') return false;
  const parts = token.split('.');
  if (parts.length !== 3) return false;
  const [expStr, nonce, sig] = parts;
  if (!expStr || !nonce || !sig) return false;
  const exp = Number(expStr);
  if (!Number.isFinite(exp) || Date.now() > exp) return false;
  const payload = `${expStr}.${nonce}`;
  const expectedSig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(payload)
    .digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function parseCookies(cookieHeader) {
  const map = {};
  if (!cookieHeader || typeof cookieHeader !== 'string') return map;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    map[k] = decodeURIComponent(v);
  }
  return map;
}

export function isRequestAdmin(req) {
  if (!isAdminConfigured()) return false;
  const auth = req.headers?.authorization;
  if (typeof auth === 'string' && auth.startsWith('Bearer ')) {
    const tok = auth.slice(7).trim();
    if (verifySessionToken(tok) || verifyAdminPassword(tok)) return true;
  }
  const cookies = parseCookies(req.headers?.cookie);
  return verifySessionToken(cookies[COOKIE_NAME]);
}

export function requireAdmin(req, res) {
  if (!isAdminConfigured()) {
    res.status(503).json({
      ok: false,
      configured: false,
      error: 'ADMIN_PASSWORD is not configured in Vercel Environment Variables (min 6 characters).',
    });
    return false;
  }
  if (!isRequestAdmin(req)) {
    res.status(401).json({ ok: false, error: 'Unauthorized. Please sign in.' });
    return false;
  }
  return true;
}

export function setSessionCookie(req, res, token) {
  const proto = req.headers?.['x-forwarded-proto'];
  const isHttps = proto === 'https' || process.env.VERCEL === '1';
  const attrs = [
    `${COOKIE_NAME}=${encodeURIComponent(token)}`,
    'HttpOnly',
    'SameSite=Strict',
    'Path=/',
    `Max-Age=${Math.floor(SESSION_TTL_MS / 1000)}`,
  ];
  if (isHttps) attrs.push('Secure');
  res.setHeader('Set-Cookie', attrs.join('; '));
}

export function clearSessionCookie(res) {
  res.setHeader(
    'Set-Cookie',
    `${COOKIE_NAME}=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0`,
  );
}
