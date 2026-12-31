import { describe, expect, it, vi } from 'vitest';
import { getDefaultGlobalConfig } from '../src/storage/config.js';
import { deriveMobilePushTopic, NotificationDispatcher, type FetchLike } from '../src/daemon/notifier.js';

describe('NotificationDispatcher', () => {
  it('dispatches to desktop, telegram, discord, and webhook and isolates failures', async () => {
    const config = getDefaultGlobalConfig();
    config.notifications = {
      desktop: true,
      telegram: { enabled: true, botToken: '123456:TESTTOKEN', chatId: '999' },
      discord: { enabled: true, webhookUrl: 'https://discord.example/api/webhooks/1/abc' },
      webhook: {
        enabled: true,
        url: 'https://hook.example/relaycode',
        headers: { 'X-Relay': 'yes' },
      },
    };

    const calls: Array<{ url: string; body: unknown; headers: Record<string, string> }> = [];
    const mockFetch: FetchLike = async (url, init) => {
      calls.push({ url, body: JSON.parse(init.body), headers: init.headers });
      if (url.includes('discord.example')) {
        return { ok: false, status: 500, statusText: 'Internal Server Error' };
      }
      return { ok: true, status: 200, statusText: 'OK' };
    };
    const desktopSender = vi.fn(async () => {});

    const dispatcher = new NotificationDispatcher(config, {
      fetchImpl: mockFetch,
      desktopSender,
    });

    const results = await dispatcher.dispatch({
      event: 'job_completed',
      title: 'Resume complete',
      message: 'All tests passed',
      job: {
        id: 'job_1',
        agent: 'claude-code',
        repoPath: '/repo',
        branchName: 'relaycode/job_1',
        diffSummary: '1 file changed',
      },
    });

    expect(desktopSender).toHaveBeenCalledTimes(1);
    expect(calls).toHaveLength(3);
    expect(results.find((r) => r.channel === 'desktop')?.ok).toBe(true);
    expect(results.find((r) => r.channel === 'telegram')?.ok).toBe(true);
    expect(results.find((r) => r.channel === 'webhook')?.ok).toBe(true);
    expect(results.find((r) => r.channel === 'discord')?.ok).toBe(false);
    expect(results.find((r) => r.channel === 'discord')?.error).toContain('500');

    const webhookCall = calls.find((c) => c.url.includes('hook.example'));
    expect(webhookCall?.headers['X-Relay']).toBe('yes');
  });

  it('dispatches SMS via Twilio and WhatsApp via both Twilio and Meta Cloud API', async () => {
    const config = getDefaultGlobalConfig();
    config.notifications = {
      desktop: false,
      sms: {
        enabled: true,
        provider: 'twilio',
        accountSid: 'AC12345',
        authToken: 'twilio-secret',
        fromNumber: '+14155550100',
        toNumber: '+91 98765 43210',
      },
      whatsapp: {
        enabled: true,
        provider: 'twilio',
        accountSid: 'AC12345',
        authToken: 'twilio-secret',
        fromNumber: '+14155238886',
        toNumber: '+919876543210',
      },
    };

    const requests: Array<{ url: string; headers: Record<string, string>; body: string }> = [];
    const mockFetch: FetchLike = async (url, init) => {
      requests.push({ url, headers: init.headers, body: init.body });
      return { ok: true, status: 201, statusText: 'Created' };
    };

    const dispatcher1 = new NotificationDispatcher(config, { fetchImpl: mockFetch });
    const res1 = await dispatcher1.dispatch({
      event: 'job_completed',
      title: 'RelayCode Done',
      message: 'Verified worktree build.',
    });

    expect(res1.every((r) => r.ok)).toBe(true);
    expect(requests).toHaveLength(2);
    expect(requests[0]?.url).toContain('api.twilio.com/2010-04-01/Accounts/AC12345/Messages.json');
    expect(requests[0]?.headers['Content-Type']).toBe('application/x-www-form-urlencoded');
    expect(requests[0]?.body).toContain('To=%2B919876543210');
    expect(requests[1]?.body).toContain('From=whatsapp%3A%2B14155238886');
    expect(requests[1]?.body).toContain('To=whatsapp%3A%2B919876543210');

    // Now verify Meta WhatsApp Cloud API mode
    config.notifications.sms = undefined;
    config.notifications.whatsapp = {
      enabled: true,
      provider: 'meta_cloud',
      phoneNumberId: '99887766',
      accessToken: 'EAAG_META_SECRET',
      toNumber: '+91 98765 43210',
    };

    const metaRequests: Array<{ url: string; headers: Record<string, string>; body: unknown }> = [];
    const dispatcher2 = new NotificationDispatcher(config, {
      fetchImpl: async (url, init) => {
        metaRequests.push({ url, headers: init.headers, body: JSON.parse(init.body) });
        return { ok: true, status: 200, statusText: 'OK' };
      },
    });
    const res2 = await dispatcher2.dispatch({
      event: 'rate_limit_detected',
      title: 'Rate Limit',
      message: 'Waiting for quota reset.',
    });
    expect(res2).toHaveLength(1);
    expect(res2[0]?.ok).toBe(true);
    expect(metaRequests[0]?.url).toBe('https://graph.facebook.com/v21.0/99887766/messages');
    expect(metaRequests[0]?.headers.Authorization).toBe('Bearer EAAG_META_SECRET');
    expect((metaRequests[0]?.body as { to: string }).to).toBe('919876543210');
  });

  it('derives deterministic privacy-safe mobile push topic and dispatches via ntfy without SIDs', async () => {
    const topic1 = deriveMobilePushTopic('+91 98765 43210');
    const topic2 = deriveMobilePushTopic('919876543210');
    expect(topic1).toMatch(/^relaycode-[a-f0-9]{12}$/);
    expect(topic1).toBe(topic2);

    const config = getDefaultGlobalConfig();
    config.notifications = {
      desktop: false,
      mobilePush: {
        enabled: true,
        phoneNumber: '+91 98765 43210',
        topic: topic1,
        serverUrl: 'https://ntfy.sh',
      },
    };

    const requests: Array<{ url: string; headers: Record<string, string>; body: string }> = [];
    const dispatcher = new NotificationDispatcher(config, {
      fetchImpl: async (url, init) => {
        requests.push({ url, headers: init.headers, body: init.body });
        return { ok: true, status: 200, statusText: 'OK' };
      },
    });

    const results = await dispatcher.dispatch({
      event: 'job_completed',
      title: 'Quota Refilled',
      message: 'Resumed work cleanly.',
    });

    expect(results).toEqual([{ channel: 'mobile_push', ok: true }]);
    expect(requests).toHaveLength(1);
    expect(requests[0]?.url).toBe(`https://ntfy.sh/${topic1}`);
    expect(requests[0]?.headers.Title).toBe('Quota Refilled');
    expect(requests[0]?.body).toContain('Resumed work cleanly.');
  });
});
