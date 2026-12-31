function isSafePublicHttpUrl(raw) {
  try {
    const u = new URL(raw);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return false;
    const host = u.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host === '0.0.0.0' ||
      host.endsWith('.local') ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host) ||
      host.startsWith('169.254.')
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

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

  const targetUrl = typeof body.targetUrl === 'string' ? body.targetUrl.trim() : '';
  const method = body.method === 'PUT' ? 'PUT' : 'POST';
  const payload = body.payload && typeof body.payload === 'object' ? body.payload : {};
  const customHeaders = body.headers && typeof body.headers === 'object' ? body.headers : {};
  const ntfyTopic = typeof body.ntfyTopic === 'string' ? body.ntfyTopic.trim().replace(/[^a-zA-Z0-9_-]/g, '') : '';

  if (!targetUrl && !ntfyTopic) {
    return res.status(400).json({
      ok: false,
      error: 'Provide your Notification Project URL or an ntfy channel topic.',
    });
  }

  const results = [];

  // 1. Forward to user's Notification Project webhook
  if (targetUrl) {
    if (!isSafePublicHttpUrl(targetUrl)) {
      return res.status(400).json({
        ok: false,
        error: 'Notification Project URL must be a public http:// or https:// URL.',
      });
    }

    const forwardHeaders = { 'Content-Type': 'application/json', Accept: 'application/json' };
    for (const [k, v] of Object.entries(customHeaders)) {
      if (typeof k === 'string' && typeof v === 'string' && k.trim() && !/^host|content-length$/i.test(k.trim())) {
        forwardHeaders[k.trim()] = v;
      }
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);
    try {
      const r = await fetch(targetUrl, {
        method,
        headers: forwardHeaders,
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
      const text = await r.text().catch(() => '');
      results.push({
        channel: 'custom_notifier',
        url: targetUrl,
        ok: r.ok,
        status: r.status,
        statusText: r.statusText,
        responsePreview: text.slice(0, 300),
      });
    } catch (err) {
      results.push({
        channel: 'custom_notifier',
        url: targetUrl,
        ok: false,
        status: 0,
        statusText: 'NETWORK_ERROR',
        responsePreview: err instanceof Error ? err.message : String(err),
      });
    } finally {
      clearTimeout(timer);
    }
  }

  // 2. Optional zero-SID ntfy backup push
  if (ntfyTopic) {
    const title = typeof payload.title === 'string' ? payload.title.slice(0, 120) : 'RelayCode Alert';
    const msg = typeof payload.message === 'string' ? payload.message.slice(0, 1000) : JSON.stringify(payload).slice(0, 1000);
    try {
      const r = await fetch(`https://ntfy.sh/${encodeURIComponent(ntfyTopic)}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'text/plain; charset=utf-8',
          Title: title,
          Priority: '3',
        },
        body: msg,
      });
      results.push({
        channel: 'ntfy',
        url: `https://ntfy.sh/${ntfyTopic}`,
        ok: r.ok,
        status: r.status,
        statusText: r.statusText,
        responsePreview: r.ok ? 'Delivered to ntfy' : `HTTP ${r.status}`,
      });
    } catch (err) {
      results.push({
        channel: 'ntfy',
        url: `https://ntfy.sh/${ntfyTopic}`,
        ok: false,
        status: 0,
        statusText: 'NETWORK_ERROR',
        responsePreview: err instanceof Error ? err.message : String(err),
      });
    }
  }

  const allOk = results.length > 0 && results.every((r) => r.ok);
  return res.status(allOk ? 200 : 502).json({ ok: allOk, results });
}
