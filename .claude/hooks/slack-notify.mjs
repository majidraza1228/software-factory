#!/usr/bin/env node
/**
 * slack-notify.mjs  —  post a one-line notification to Slack, no reply needed.
 * Usage: node slack-notify.mjs "message text"
 */

const token   = process.env.FACTORY_SLACK_BOT_TOKEN;
const channel = process.env.FACTORY_SLACK_CHANNEL;

if (!token || !channel) {
  process.stdout.write("NOT_CONFIGURED\n");
  process.exit(0);
}

const text = process.argv.slice(2).join(" ").trim();
if (!text) {
  process.stdout.write("NOT_CONFIGURED\n");
  process.exit(0);
}

const res = await fetch("https://slack.com/api/chat.postMessage", {
  method: "POST",
  headers: {
    "Content-Type": "application/json; charset=utf-8",
    "Authorization": `Bearer ${token}`,
  },
  body: JSON.stringify({ channel, text }),
});

const body = await res.json();
if (!body.ok) {
  process.stderr.write(`slack-notify error: ${body.error}\n`);
  process.exit(1);
}

process.stdout.write(`NOTIFIED ${body.ts}\n`);
