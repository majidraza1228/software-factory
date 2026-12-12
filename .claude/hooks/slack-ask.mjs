#!/usr/bin/env node
/**
 * slack-ask.mjs  —  post a question to Slack and wait for an approve/deny reply
 *                   from the configured approver.
 *
 * Usage: node slack-ask.mjs "Question text"
 *
 * Exits with stdout:
 *   APPROVED             — approver replied "approve" (case-insensitive)
 *   DENIED: <reason>     — approver replied "deny <reason>"
 *   TIMEOUT              — no reply within FACTORY_SLACK_TIMEOUT_SEC (default 540 s)
 *   NOT_CONFIGURED       — missing env vars
 */

const token    = process.env.FACTORY_SLACK_BOT_TOKEN;
const channel  = process.env.FACTORY_SLACK_CHANNEL;
const approver = process.env.FACTORY_SLACK_APPROVER;
const timeoutS = parseInt(process.env.FACTORY_SLACK_TIMEOUT_SEC ?? "540", 10);

if (!token || !channel || !approver) {
  process.stdout.write("NOT_CONFIGURED\n");
  process.exit(0);
}

const question = process.argv.slice(2).join(" ").trim();
if (!question) {
  process.stdout.write("NOT_CONFIGURED\n");
  process.exit(0);
}

// ── helpers ──────────────────────────────────────────────────────────────────

async function slackPost(endpoint, payload) {
  const res = await fetch(`https://slack.com/api/${endpoint}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Authorization": `Bearer ${token}`,
    },
    body: JSON.stringify(payload),
  });
  return res.json();
}

async function slackGet(endpoint, params) {
  const url = new URL(`https://slack.com/api/${endpoint}`);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  const res = await fetch(url, {
    headers: { "Authorization": `Bearer ${token}` },
  });
  return res.json();
}

// ── post the question ─────────────────────────────────────────────────────────

const postBody = await slackPost("chat.postMessage", {
  channel,
  text: `:raising_hand: *Factory checkpoint* — reply \`approve\` or \`deny <reason>\`\n\n${question}`,
});

if (!postBody.ok) {
  process.stderr.write(`slack-ask post error: ${postBody.error}\n`);
  process.stdout.write("NOT_CONFIGURED\n");
  process.exit(0);
}

const threadTs = postBody.ts;
const deadline = Date.now() + timeoutS * 1000;

// ── poll for a reply ──────────────────────────────────────────────────────────

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

while (Date.now() < deadline) {
  await sleep(5000);

  const hist = await slackGet("conversations.replies", {
    channel,
    ts: threadTs,
    oldest: threadTs,
    limit: "20",
  });

  if (!hist.ok) continue;

  for (const msg of hist.messages ?? []) {
    // skip the original question
    if (msg.ts === threadTs) continue;
    // only count replies from the designated approver
    if (msg.user !== approver) continue;

    const reply = (msg.text ?? "").trim().toLowerCase();

    if (reply === "approve" || reply.startsWith("approve")) {
      process.stdout.write("APPROVED\n");
      process.exit(0);
    }

    if (reply.startsWith("deny")) {
      const reason = msg.text.replace(/^deny\s*/i, "").trim() || "no reason given";
      process.stdout.write(`DENIED: ${reason}\n`);
      process.exit(0);
    }
  }
}

process.stdout.write("TIMEOUT\n");
