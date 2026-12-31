import crypto from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type { GlobalConfig, NotificationChannel } from '../types/checkpoint.js';
import { redactTextSecrets } from '../storage/config.js';

export function deriveMobilePushTopic(phoneNumber: string, explicitTopic?: string): string {
  const custom = (explicitTopic ?? '').trim().replace(/[^a-zA-Z0-9_-]/g, '');
  if (custom) {
    return custom.slice(0, 64);
  }
  const digits = phoneNumber.replace(/\D/g, '');
  if (!digits) {
    return '';
  }
  const hash = crypto
    .createHash('sha256')
    .update(`relaycode-mobile:${digits}`)
    .digest('hex')
    .slice(0, 12);
  return `relaycode-${hash}`;
}

const execFileAsync = promisify(execFile);

export type NotificationEvent =
  | 'rate_limit_detected'
  | 'quota_refilled'
  | 'account_switched'
  | 'job_started'
  | 'job_requeued'
  | 'job_completed'
  | 'job_failed_verification'
  | 'job_aborted_manual_edit'
  | 'job_paused_safety'
  | 'job_failed'
  | 'test';

export interface NotificationPayload {
  event: NotificationEvent;
  title: string;
  message: string;
  job?: {
    id: string;
    agent: string;
    repoPath: string;
    branchName?: string | null;
    resumeAtUtc?: string | null;
    diffSummary?: string | null;
  };
  timestamp?: string;
}

export interface DispatchChannelResult {
  channel: NotificationChannel;
  ok: boolean;
  error?: string;
}

export type FetchLike = (
  url: string,
  init: {
    method: string;
    headers: Record<string, string>;
    body: string;
    signal?: AbortSignal;
  },
) => Promise<{ ok: boolean; status: number; statusText: string }>;

export type DesktopSender = (title: string, message: string) => Promise<void>;

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function escapeAppleScript(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\r?\n/g, ' ');
}

function buildWindowsToastScript(title: string, message: string): string {
  const xmlTitle = escapeXml(title.slice(0, 120));
  const xmlMsg = escapeXml(message.slice(0, 400));
  return [
    '$ErrorActionPreference = "Stop"',
    `$title = '${xmlTitle.replace(/'/g, "''")}'`,
    `$msg = '${xmlMsg.replace(/'/g, "''")}'`,
    'try {',
    '  [Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime] | Out-Null',
    '  [Windows.Data.Xml.Dom.XmlDocument, Windows.Data.Xml.Dom.XmlDocument, ContentType = WindowsRuntime] | Out-Null',
    '  $template = "<toast><visual><binding template=`"ToastText02`"><text id=`"1`">$title</text><text id=`"2`">$msg</text></binding></visual></toast>"',
    '  $xml = New-Object Windows.Data.Xml.Dom.XmlDocument',
    '  $xml.LoadXml($template)',
    '  $toast = [Windows.UI.Notifications.ToastNotification]::new($xml)',
    '  $notifier = [Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier("RelayCode")',
    '  $notifier.Show($toast)',
    '} catch {',
    '  Add-Type -AssemblyName System.Windows.Forms',
    '  $icon = New-Object System.Windows.Forms.NotifyIcon',
    '  $icon.Icon = [System.Drawing.SystemIcons]::Information',
    '  $icon.Visible = $true',
    '  $icon.ShowBalloonTip(5000, $title, $msg, [System.Windows.Forms.ToolTipIcon]::Info)',
    '  Start-Sleep -Milliseconds 300',
    '  $icon.Dispose()',
    '}',
  ].join('\n');
}

export async function sendNativeDesktopNotification(title: string, message: string): Promise<void> {
  const safeTitle = title.slice(0, 120);
  const safeMessage = message.slice(0, 400);

  if (process.platform === 'win32') {
    const script = buildWindowsToastScript(safeTitle, safeMessage);
    const encoded = Buffer.from(script, 'utf16le').toString('base64');
    await execFileAsync(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-EncodedCommand', encoded],
      { timeout: 10_000, windowsHide: true },
    );
    return;
  }

  if (process.platform === 'darwin') {
    const script = `display notification "${escapeAppleScript(safeMessage)}" with title "${escapeAppleScript(safeTitle)}"`;
    await execFileAsync('osascript', ['-e', script], { timeout: 5_000 });
    return;
  }

  await execFileAsync('notify-send', [safeTitle, safeMessage], { timeout: 5_000 });
}

function formatMarkdownMessage(payload: NotificationPayload): string {
  const lines = [`**${payload.title}**`, payload.message];
  if (payload.job) {
    lines.push(`Job: \`${payload.job.id}\` (${payload.job.agent})`);
    lines.push(`Repo: \`${payload.job.repoPath}\``);
    if (payload.job.branchName) lines.push(`Branch: \`${payload.job.branchName}\``);
    if (payload.job.resumeAtUtc) lines.push(`Resume at: \`${payload.job.resumeAtUtc}\``);
    if (payload.job.diffSummary) lines.push(`Diff: ${payload.job.diffSummary}`);
  }
  return lines.join('\n');
}

export class NotificationDispatcher {
  private readonly config: GlobalConfig;
  private readonly fetchImpl: FetchLike;
  private readonly desktopSender: DesktopSender;
  private readonly timeoutMs: number;
  private readonly onResult?: (result: DispatchChannelResult, payload: NotificationPayload) => void;

  constructor(
    config: GlobalConfig,
    opts?: {
      fetchImpl?: FetchLike;
      desktopSender?: DesktopSender;
      timeoutMs?: number;
      onResult?: (result: DispatchChannelResult, payload: NotificationPayload) => void;
    },
  ) {
    this.config = config;
    this.fetchImpl = opts?.fetchImpl ?? ((url, init) => globalThis.fetch(url, init));
    this.desktopSender = opts?.desktopSender ?? sendNativeDesktopNotification;
    this.timeoutMs = opts?.timeoutMs ?? 10_000;
    this.onResult = opts?.onResult;
  }

  async dispatch(
    payload: NotificationPayload,
    opts?: { onlyChannel?: NotificationChannel; forceChannel?: boolean },
  ): Promise<DispatchChannelResult[]> {
    const fullPayload: NotificationPayload = {
      ...payload,
      timestamp: payload.timestamp ?? new Date().toISOString(),
    };

    const tasks: Array<Promise<DispatchChannelResult>> = [];
    const notif = this.config.notifications;
    const only = opts?.onlyChannel;
    const force = Boolean(opts?.forceChannel);

    if ((!only || only === 'desktop') && (force || notif.desktop)) {
      tasks.push(this.sendDesktop(fullPayload));
    }
    if ((!only || only === 'mobile_push') && notif.mobilePush && (force || notif.mobilePush.enabled)) {
      tasks.push(this.sendMobilePush(notif.mobilePush, fullPayload));
    } else if (only === 'mobile_push' && !notif.mobilePush) {
      tasks.push(Promise.resolve({ channel: 'mobile_push', ok: false, error: 'Mobile Push not configured' }));
    }
    if ((!only || only === 'telegram') && notif.telegram && (force || notif.telegram.enabled)) {
      tasks.push(this.sendTelegram(notif.telegram.botToken, notif.telegram.chatId, fullPayload));
    } else if (only === 'telegram' && !notif.telegram) {
      tasks.push(Promise.resolve({ channel: 'telegram', ok: false, error: 'Telegram bot token / chat ID not configured' }));
    }
    if ((!only || only === 'discord') && notif.discord && (force || notif.discord.enabled)) {
      tasks.push(this.sendDiscord(notif.discord.webhookUrl, fullPayload));
    } else if (only === 'discord' && !notif.discord) {
      tasks.push(Promise.resolve({ channel: 'discord', ok: false, error: 'Discord webhook URL not configured' }));
    }
    if ((!only || only === 'webhook') && notif.webhook && (force || notif.webhook.enabled)) {
      tasks.push(this.sendWebhook(notif.webhook.url, notif.webhook.headers, fullPayload));
    } else if (only === 'webhook' && !notif.webhook) {
      tasks.push(Promise.resolve({ channel: 'webhook', ok: false, error: 'Custom webhook URL not configured' }));
    }
    if ((!only || only === 'sms') && notif.sms && (force || notif.sms.enabled)) {
      tasks.push(this.sendSms(notif.sms, fullPayload));
    } else if (only === 'sms' && !notif.sms) {
      tasks.push(Promise.resolve({ channel: 'sms', ok: false, error: 'SMS phone notification not configured' }));
    }
    if ((!only || only === 'whatsapp') && notif.whatsapp && (force || notif.whatsapp.enabled)) {
      tasks.push(this.sendWhatsapp(notif.whatsapp, fullPayload));
    } else if (only === 'whatsapp' && !notif.whatsapp) {
      tasks.push(Promise.resolve({ channel: 'whatsapp', ok: false, error: 'WhatsApp notification not configured' }));
    }

    const settled = await Promise.allSettled(tasks);
    const results = settled.map((result) =>
      result.status === 'fulfilled'
        ? result.value
        : {
            channel: 'webhook' as const,
            ok: false,
            error: redactTextSecrets(String(result.reason), this.config),
          },
    );

    if (this.onResult) {
      for (const r of results) {
        try {
          this.onResult(r, fullPayload);
        } catch {
          // Never interrupt dispatch on logging callback failure
        }
      }
    }

    return results;
  }

  private async sendMobilePush(
    mp: NonNullable<GlobalConfig['notifications']['mobilePush']>,
    payload: NotificationPayload,
  ): Promise<DispatchChannelResult> {
    const topic = deriveMobilePushTopic(mp.phoneNumber, mp.topic);
    if (!topic) {
      return {
        channel: 'mobile_push',
        ok: false,
        error: 'Enter a mobile number or push channel first',
      };
    }
    const baseUrl = (mp.serverUrl || 'https://ntfy.sh').replace(/\/+$/, '');
    const url = `${baseUrl}/${encodeURIComponent(topic)}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    timer.unref?.();
    try {
      const priority =
        payload.event.includes('failed') || payload.event.includes('abort') ? '4' : '3';
      const res = await this.fetchImpl(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'text/plain; charset=utf-8',
          Title: payload.title.slice(0, 120),
          Priority: priority,
          Tags: 'bell,computer',
        },
        body: this.formatPlainText(payload),
        signal: controller.signal,
      });
      if (!res.ok) {
        return {
          channel: 'mobile_push',
          ok: false,
          error: `HTTP ${res.status} ${res.statusText}`.trim(),
        };
      }
      return { channel: 'mobile_push', ok: true };
    } catch (err) {
      return {
        channel: 'mobile_push',
        ok: false,
        error: redactTextSecrets(err instanceof Error ? err.message : String(err), this.config),
      };
    } finally {
      clearTimeout(timer);
    }
  }

  private async sendDesktop(payload: NotificationPayload): Promise<DispatchChannelResult> {
    try {
      await this.desktopSender(payload.title, payload.message);
      return { channel: 'desktop', ok: true };
    } catch (err) {
      return {
        channel: 'desktop',
        ok: false,
        error: redactTextSecrets(err instanceof Error ? err.message : String(err), this.config),
      };
    }
  }

  private async postJson(
    channel: 'telegram' | 'discord' | 'webhook' | 'whatsapp',
    url: string,
    headers: Record<string, string>,
    body: unknown,
  ): Promise<DispatchChannelResult> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    timer.unref?.();
    try {
      const res = await this.fetchImpl(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify(body),
        signal: controller.signal,
      });
      if (!res.ok) {
        return {
          channel,
          ok: false,
          error: `HTTP ${res.status} ${res.statusText}`.trim(),
        };
      }
      return { channel, ok: true };
    } catch (err) {
      return {
        channel,
        ok: false,
        error: redactTextSecrets(err instanceof Error ? err.message : String(err), this.config),
      };
    } finally {
      clearTimeout(timer);
    }
  }

  private sendTelegram(
    botToken: string,
    chatId: string,
    payload: NotificationPayload,
  ): Promise<DispatchChannelResult> {
    const url = `https://api.telegram.org/bot${encodeURIComponent(botToken)}/sendMessage`;
    const text = formatMarkdownMessage(payload).replace(/\*\*/g, '*').replace(/`/g, '');
    return this.postJson('telegram', url, {}, { chat_id: chatId, text, disable_web_page_preview: true });
  }

  private sendDiscord(webhookUrl: string, payload: NotificationPayload): Promise<DispatchChannelResult> {
    const color =
      payload.event === 'job_completed'
        ? 0x22c55e
        : payload.event === 'rate_limit_detected' || payload.event === 'job_requeued'
          ? 0xf59e0b
          : payload.event === 'job_aborted_manual_edit' ||
              payload.event === 'job_paused_safety' ||
              payload.event === 'job_failed_verification' ||
              payload.event === 'job_failed'
            ? 0xef4444
            : 0x3b82f6;

    const fields: Array<{ name: string; value: string; inline?: boolean }> = [];
    if (payload.job) {
      fields.push({ name: 'Job', value: `\`${payload.job.id}\``, inline: true });
      fields.push({ name: 'Agent', value: payload.job.agent, inline: true });
      fields.push({ name: 'Repo', value: `\`${payload.job.repoPath}\``, inline: false });
      if (payload.job.branchName) {
        fields.push({ name: 'Branch', value: `\`${payload.job.branchName}\``, inline: true });
      }
      if (payload.job.resumeAtUtc) {
        fields.push({ name: 'Resume At', value: payload.job.resumeAtUtc, inline: true });
      }
      if (payload.job.diffSummary) {
        fields.push({ name: 'Diff Summary', value: payload.job.diffSummary.slice(0, 1024), inline: false });
      }
    }

    return this.postJson('discord', webhookUrl, {}, {
      embeds: [
        {
          title: payload.title,
          description: payload.message,
          color,
          fields,
          timestamp: payload.timestamp,
        },
      ],
    });
  }

  private sendWebhook(
    url: string,
    headers: Record<string, string>,
    payload: NotificationPayload,
  ): Promise<DispatchChannelResult> {
    return this.postJson('webhook', url, headers, payload);
  }

  private async postForm(
    channel: 'sms' | 'whatsapp',
    url: string,
    headers: Record<string, string>,
    formParams: Record<string, string>,
  ): Promise<DispatchChannelResult> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    timer.unref?.();
    try {
      const body = new URLSearchParams(formParams).toString();
      const res = await this.fetchImpl(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          ...headers,
        },
        body,
        signal: controller.signal,
      });
      if (!res.ok) {
        return {
          channel,
          ok: false,
          error: `HTTP ${res.status} ${res.statusText}`.trim(),
        };
      }
      return { channel, ok: true };
    } catch (err) {
      return {
        channel,
        ok: false,
        error: redactTextSecrets(err instanceof Error ? err.message : String(err), this.config),
      };
    } finally {
      clearTimeout(timer);
    }
  }

  private normalizePhone(raw: string): string {
    const stripped = raw.trim().replace(/^whatsapp:/i, '').replace(/[\s()-]/g, '');
    return stripped.startsWith('+') ? stripped : `+${stripped}`;
  }

  private formatPlainText(payload: NotificationPayload): string {
    const lines = [`${payload.title}`, payload.message];
    if (payload.job) {
      lines.push(`Job: ${payload.job.id} (${payload.job.agent})`);
      if (payload.job.branchName) lines.push(`Branch: ${payload.job.branchName}`);
      if (payload.job.resumeAtUtc) lines.push(`Resume: ${payload.job.resumeAtUtc}`);
      if (payload.job.diffSummary) lines.push(`Diff: ${payload.job.diffSummary.split('\n')[0]}`);
    }
    return lines.join('\n').slice(0, 1500);
  }

  private sendSms(
    sms: NonNullable<GlobalConfig['notifications']['sms']>,
    payload: NotificationPayload,
  ): Promise<DispatchChannelResult> {
    const url = `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(sms.accountSid)}/Messages.json`;
    const auth = Buffer.from(`${sms.accountSid}:${sms.authToken}`).toString('base64');
    return this.postForm(
      'sms',
      url,
      { Authorization: `Basic ${auth}` },
      {
        From: this.normalizePhone(sms.fromNumber),
        To: this.normalizePhone(sms.toNumber),
        Body: this.formatPlainText(payload),
      },
    );
  }

  private async sendWhatsapp(
    wa: NonNullable<GlobalConfig['notifications']['whatsapp']>,
    payload: NotificationPayload,
  ): Promise<DispatchChannelResult> {
    const text = this.formatPlainText(payload);

    if (wa.provider === 'meta_cloud') {
      if (!wa.phoneNumberId || !wa.accessToken) {
        return {
          channel: 'whatsapp',
          ok: false,
          error: 'Meta WhatsApp Cloud API requires Phone Number ID and Access Token',
        };
      }
      const url = `https://graph.facebook.com/v21.0/${encodeURIComponent(wa.phoneNumberId)}/messages`;
      const toDigits = wa.toNumber.replace(/\D/g, '');
      return this.postJson(
        'whatsapp',
        url,
        { Authorization: `Bearer ${wa.accessToken}` },
        {
          messaging_product: 'whatsapp',
          recipient_type: 'individual',
          to: toDigits,
          type: 'text',
          text: { preview_url: false, body: text },
        },
      );
    }

    // Twilio WhatsApp
    if (!wa.accountSid || !wa.authToken || !wa.fromNumber) {
      return {
        channel: 'whatsapp',
        ok: false,
        error: 'Twilio WhatsApp requires Account SID, Auth Token, and From Number',
      };
    }
    const url = `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(wa.accountSid)}/Messages.json`;
    const auth = Buffer.from(`${wa.accountSid}:${wa.authToken}`).toString('base64');
    return this.postForm(
      'whatsapp',
      url,
      { Authorization: `Basic ${auth}` },
      {
        From: `whatsapp:${this.normalizePhone(wa.fromNumber)}`,
        To: `whatsapp:${this.normalizePhone(wa.toNumber)}`,
        Body: text,
      },
    );
  }
}
