#!/usr/bin/env node
// Records every tool call and sub-agent completion to the session trace. Never blocks.
import { log, readPayload, rel } from "./lib.mjs";
import { findSecrets } from "./secrets.mjs";

const p = await readPayload();
const event = p.hook_event_name ?? "unknown";
const input = p.tool_input ?? {};
const detail = { event, tool: p.tool_name };
if (input.file_path) detail.path = rel(input.file_path);
if (input.command) {
  const cmd = String(input.command);
  detail.cmd = findSecrets(cmd).length > 0 ? "[redacted: contains a secret]" : cmd.slice(0, 200);
}
if (input.subagent_type) detail.agent = input.subagent_type;
if (p.agent_type) detail.agent = p.agent_type;
log("trace", "record", detail);
process.exit(0);
