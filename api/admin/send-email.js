import { requireAdmin } from '../_lib/auth.js';
import {
  appendCampaignItem,
  getRedisConfig,
  listUniqueUsers,
  sanitizeEmail,
} from '../_lib/store.js';

function chunk(arr, size) {
  const out = [];
  for (let i = 0; i < arr.length; i += size) {
    out.push(arr.slice(i, i + size));
  }
  return out;
}

export default async function handler(req, res) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ ok: false, error: 'Method not allowed' });
  }

  if (!requireAdmin(req, res)) return;

  const resendKey = (process.env.RESEND_API_KEY || '').trim();
  if (!resendKey) {
    return res.status(503).json({
      ok: false,
      error: 'Set RESEND_API_KEY (and optional RESEND_FROM) in Vercel Environment Variables to send emails to users.',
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
  if (!body || typeof body !== 'object') {
    return res.status(400).json({ ok: false, error: 'Missing request payload' });
  }

  const mode = body.mode === 'broadcast' ? 'broadcast' : 'single';
  const subject = typeof body.subject === 'string' ? body.subject.trim().slice(0, 180) : '';
  const textBody = typeof body.body === 'string' ? body.body.trim().slice(0, 10000) : '';

  if (subject.length < 2 || textBody.length < 4) {
    return res.status(400).json({ ok: false, error: 'Subject and message body are required.' });
  }

  const fromAddr = (process.env.RESEND_FROM || 'RelayCode <onboarding@resend.dev>').trim();
  const replyTo = sanitizeEmail(process.env.CONTACT_EMAIL) || undefined;

  let recipients = [];
  if (mode === 'single') {
    const to = sanitizeEmail(body.to);
    if (!to) {
      return res.status(400).json({ ok: false, error: 'Provide a valid recipient email address.' });
    }
    recipients = [to];
  } else {
    if (!getRedisConfig().configured) {
      return res.status(503).json({
        ok: false,
        error: 'Upstash Redis is not configured yet; cannot load opted-in user emails.',
      });
    }
    const users = await listUniqueUsers();
    const unique = new Set();
    for (const u of users) {
      const clean = sanitizeEmail(u.email);
      if (clean) unique.add(clean);
    }
    recipients = Array.from(unique);
    if (recipients.length === 0) {
      return res.status(400).json({
        ok: false,
        error: 'No opted-in user emails found yet.',
      });
    }
  }

  let sentCount = 0;
  let failedCount = 0;
  let lastError = '';

  if (mode === 'single') {
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${resendKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: fromAddr,
        to: recipients,
        reply_to: replyTo,
        subject,
        text: textBody,
      }),
    });
    if (r.ok) {
      sentCount = 1;
    } else {
      failedCount = 1;
      lastError = `Resend HTTP ${r.status}: ${(await r.text().catch(() => '')).slice(0, 200)}`;
    }
  } else {
    for (const batch of chunk(recipients, 100)) {
      const messages = batch.map((email) => ({
        from: fromAddr,
        to: [email],
        reply_to: replyTo,
        subject,
        text: textBody,
      }));
      const r = await fetch('https://api.resend.com/emails/batch', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${resendKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(messages),
      });
      if (r.ok) {
        sentCount += batch.length;
      } else {
        failedCount += batch.length;
        lastError = `Resend batch HTTP ${r.status}: ${(await r.text().catch(() => '')).slice(0, 200)}`;
      }
    }
  }

  let campaign = null;
  if (getRedisConfig().configured) {
    try {
      campaign = await appendCampaignItem({
        mode,
        subject,
        recipientsCount: recipients.length,
        sentCount,
        failedCount,
        targetSample: recipients.slice(0, 5),
      });
    } catch {
      // Non-fatal
    }
  }

  if (sentCount === 0) {
    return res.status(502).json({
      ok: false,
      error: lastError || 'Failed to send email.',
      sentCount,
      failedCount,
    });
  }

  return res.status(200).json({
    ok: true,
    mode,
    recipientsCount: recipients.length,
    sentCount,
    failedCount,
    campaign,
  });
}
