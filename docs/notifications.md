# Notifications & Alerts Guide

RelayCode dispatches alerts when a rate limit is detected, quota refills, an account switch wakes a job early, an unattended resume starts/completes, or safety guards pause for human review.

## Supported Channels

| Channel | Cost | Setup Effort | Notes |
| :--- | :--- | :--- | :--- |
| **OS Desktop** | Free | Zero config | Windows PowerShell toast, macOS `osascript`, Linux `notify-send` |
| **Telegram Bot** | Free | 2 minutes | Unlimited mobile & desktop alerts via `@BotFather` |
| **ntfy Mobile Push** | Free | 1 minute | Topic derived from phone number (no Twilio SID required) |
| **Discord Webhook** | Free | 1 minute | Posts formatted alerts directly to a channel webhook |
| **Generic Webhook** | Free | 1 minute | JSON POST with custom headers and `${ENV_VAR}` interpolation |
| **SMS (Twilio)** | Paid carrier | Medium | Standard Twilio Account SID + Auth Token |
| **WhatsApp** | Paid API | Medium | Supports Twilio WhatsApp or Meta WhatsApp Cloud API |

## Telegram Bot Setup (Recommended Free Option)

1. Open Telegram, search **`@BotFather`**, send `/newbot`, and copy the **Bot Token**.
2. Open your new bot link and tap **Start** so it is allowed to message you.
3. Search **`@userinfobot`**, tap **Start**, and copy your numeric **Chat ID**.
4. In RelayCode **Control Center → Alerts** (or `~/.relaycode/config.json`), paste both values, enable Telegram, save, and click **Test**.

## Environment Variable Interpolation

Avoid committing secrets in config files—reference environment variables anywhere inside `~/.relaycode/config.json`:

```json
{
  "notifications": {
    "telegram": {
      "enabled": true,
      "botToken": "${RELAYCODE_TELEGRAM_TOKEN}",
      "chatId": "${RELAYCODE_TELEGRAM_CHAT_ID}"
    },
    "discord": {
      "enabled": true,
      "webhookUrl": "${RELAYCODE_DISCORD_WEBHOOK}"
    }
  }
}
```

All sensitive tokens and webhook URLs are automatically redacted in daemon logs, SQLite audit records, and Control Center API responses.
