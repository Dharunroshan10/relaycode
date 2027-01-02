import { appendFeedbackItem } from './_lib/store.js';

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

  // Honeypot anti-spam trap
  if (typeof body.website === 'string' && body.website.trim().length > 0) {
    return res.status(200).json({ ok: true });
  }

  const mode = body.mode === 'feedback' ? 'feedback' : 'contact';
  const name = typeof body.name === 'string' ? body.name.trim().slice(0, 120) : '';
  const email = typeof body.email === 'string' ? body.email.trim().slice(0, 180) : '';
  const topic = typeof body.topic === 'string' ? body.topic.trim().slice(0, 80) : 'General';
  const subject = typeof body.subject === 'string' ? body.subject.trim().slice(0, 160) : '';
  const rating = Number.isInteger(body.rating) && body.rating >= 1 && body.rating <= 5 ? body.rating : null;
  const message = typeof body.message === 'string' ? body.message.trim().slice(0, 4000) : '';

  if (message.length < 4) {
    return res.status(400).json({ ok: false, error: 'Please enter a brief message before sending.' });
  }
  if (mode === 'contact' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({ ok: false, error: 'Please enter a valid email address so we can reply.' });
  }
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({ ok: false, error: 'Please enter a valid email address.' });
  }

  // Best-effort persist into Upstash Redis feedback inbox so /admin displays it too
  try {
    await appendFeedbackItem({ mode, name, email, topic, subject, rating, message });
  } catch {
    // Non-fatal: email delivery still proceeds
  }

  const recipient = (process.env.CONTACT_EMAIL || '').trim();
  if (!recipient) {
    return res.status(503).json({
      ok: false,
      error: 'Email delivery is not configured yet. Please set CONTACT_EMAIL in Vercel Environment Variables.',
    });
  }

  const emailSubject =
    mode === 'feedback'
      ? `[RelayCode Feedback] ${topic}${rating ? ` (${rating}/5)` : ''}`
      : `[RelayCode Contact] ${subject || 'New message'}${name ? ` — ${name}` : ''}`;

  const textLines = [
    `Type: ${mode === 'feedback' ? 'Feedback' : 'Contact'}`,
    name ? `Name: ${name}` : null,
    email ? `Reply-To: ${email}` : null,
    mode === 'feedback' ? `Topic: ${topic}` : null,
    rating ? `Rating: ${rating} / 5` : null,
    subject ? `Subject: ${subject}` : null,
    '',
    'Message:',
    message,
  ].filter((line) => line !== null);

  // Preferred transport: Resend API (when RESEND_API_KEY is configured)
  const resendKey = (process.env.RESEND_API_KEY || '').trim();
  if (resendKey) {
    const fromAddr = (process.env.RESEND_FROM || 'RelayCode <onboarding@resend.dev>').trim();
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${resendKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: fromAddr,
        to: [recipient],
        reply_to: email || undefined,
        subject: emailSubject,
        text: textLines.join('\n'),
      }),
    });
    if (!r.ok) {
      return res.status(502).json({ ok: false, error: `Email delivery failed (HTTP ${r.status}).` });
    }
    return res.status(200).json({ ok: true, provider: 'resend' });
  }

  // Zero-key fallback: FormSubmit.co AJAX relay (forwards directly to CONTACT_EMAIL server-side)
  const r = await fetch(`https://formsubmit.co/ajax/${encodeURIComponent(recipient)}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({
      _subject: emailSubject,
      _template: 'table',
      _captcha: 'false',
      type: mode,
      name: name || 'Anonymous',
      email: email || 'no-reply@relaycode.dev',
      topic: mode === 'feedback' ? topic : subject || 'Contact',
      rating: rating ? `${rating}/5` : 'N/A',
      message,
    }),
  });

  if (!r.ok) {
    return res.status(502).json({ ok: false, error: `Email relay returned HTTP ${r.status}.` });
  }

  return res.status(200).json({ ok: true, provider: 'formsubmit' });
}
