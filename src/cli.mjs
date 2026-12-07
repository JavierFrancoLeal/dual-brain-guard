#!/usr/bin/env node
/**
 * Dual-Brain Guard — Standalone CLI & Hook Runner (Zero Dependencies)
 * Works with Claude Code, Codex CLI, Gemini CLI, Cursor, Antigravity, and shell wrappers.
 *
 * Commands:
 *   dual-brain-guard user-prompt (reads UserPromptSubmit hook JSON on stdin; syncs turn_id & opt-out)
 *   dual-brain-guard pre-tool    (reads hook JSON on stdin; exits 2 to block unaudited git commit/push)
 *   dual-brain-guard post-tool   (reads hook JSON on stdin; records mutations & second-brain audits)
 *   dual-brain-guard stop        (reads hook JSON on stdin; exits 2 to block unaudited turn completion)
 *   dual-brain-guard audit-ok --auditor <name>   (manually record an external audit pass)
 *   dual-brain-guard status      (prints current session state JSON)
 *   dual-brain-guard reset       (clears session state)
 */
import fs from "node:fs";
import {
  beginTurn,
  classifyToolOutcome,
  evaluateCommitGate,
  evaluateStopGate,
  recordAudit,
} from "./core.mjs";
import { getStatePath, loadState, updateStateLocked } from "./state-store.mjs";

function readStdinJson() {
  if (process.stdin.isTTY) return {};
  try {
    const raw = fs.readFileSync(0, "utf8").trim();
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function extractTurnAndPrompt(payload, state) {
  const turn = payload.turn_id ?? payload.turn ?? state.lastTurnSeen;
  const prompt = String(payload.prompt ?? payload.user_prompt ?? "");
  return { turn, prompt };
}

const args = process.argv.slice(2);
const cmd = args[0] || "status";

// Anti-recursion: yield cleanly when invoked inside an auditor subprocess
if (
  process.env.DUAL_BRAIN_ORIGIN === "auditor" ||
  process.env.DUAL_BRAIN_ORIGIN === "antigravity" ||
  process.env.DUAL_BRAIN_ORIGIN === "codex"
) {
  process.exit(0);
}

const payload = ["user-prompt", "pre-tool", "post-tool", "stop"].includes(cmd) ? readStdinJson() : {};
const sessionIdx = args.indexOf("--session");
const sessionId =
  (sessionIdx !== -1 && args[sessionIdx + 1]) ||
  payload.session_id ||
  payload.conversation_id ||
  payload.thread_id ||
  process.env.DUAL_BRAIN_SESSION ||
  process.cwd();

const stateFile = getStatePath(sessionId);

if (cmd === "reset") {
  try {
    fs.unlinkSync(stateFile);
  } catch {}
  console.log("Dual-Brain Guard state reset.");
  process.exit(0);
}

if (cmd === "status") {
  const state = loadState(stateFile);
  console.log(JSON.stringify({ sessionId, stateFile, ...state }, null, 2));
  process.exit(0);
}

if (cmd === "audit-ok") {
  if (process.env.DUAL_BRAIN_TRUSTED_AUDITOR !== "1") {
    process.stderr.write("Refused: audit-ok requires DUAL_BRAIN_TRUSTED_AUDITOR=1 (host-only trusted wrapper).\n");
    process.exit(1);
  }
  const audIdx = args.indexOf("--auditor");
  const auditor = audIdx !== -1 && args[audIdx + 1] ? args[audIdx + 1] : "external-auditor";
  const { state } = updateStateLocked(stateFile, (st) => {
    recordAudit(st, auditor, { failed: false });
  });
  console.log(JSON.stringify({ status: "recorded", auditor, lastAuditSeq: state.lastAuditSeq }));
  process.exit(0);
}

if (cmd === "user-prompt") {
  updateStateLocked(stateFile, (state) => {
    const { turn, prompt } = extractTurnAndPrompt(payload, state);
    if (prompt || payload.turn_id != null || payload.turn != null) {
      beginTurn(state, turn, prompt);
    }
  });
  process.exit(0);
}

if (cmd === "pre-tool") {
  let gate = { decision: "allow" };
  updateStateLocked(stateFile, (state) => {
    const { turn, prompt } = extractTurnAndPrompt(payload, state);
    if (prompt || payload.turn_id != null || payload.turn != null) {
      beginTurn(state, turn, prompt);
    }
    const toolName = payload.tool_name || payload.name || "";
    const toolInput = payload.tool_input || payload.arguments || {};
    gate = evaluateCommitGate(state, toolName, toolInput, { isNested: Boolean(payload.parent) });
  });
  if (gate.decision !== "allow") {
    process.stderr.write(`${gate.reason}\n`);
    process.exit(2);
  }
  process.exit(0);
}

if (cmd === "post-tool") {
  updateStateLocked(stateFile, (state) => {
    const { turn, prompt } = extractTurnAndPrompt(payload, state);
    if (prompt || payload.turn_id != null || payload.turn != null) {
      beginTurn(state, turn, prompt);
    }
    const toolName = payload.tool_name || payload.name || "";
    const toolInput = payload.tool_input || payload.arguments || {};
    const toolResult =
      payload.tool_response ||
      payload.result ||
      { isError: Boolean(payload.is_error), text: payload.output || "" };
    const auditCliRe = process.env.DUAL_BRAIN_AUDIT_CMD_REGEX
      ? new RegExp(process.env.DUAL_BRAIN_AUDIT_CMD_REGEX)
      : null;
    classifyToolOutcome({ name: toolName, arguments: toolInput }, toolResult, state, { auditCliRe });
  });
  process.exit(0);
}

if (cmd === "stop") {
  let gate = { decision: "allow" };
  updateStateLocked(stateFile, (state) => {
    const { turn, prompt } = extractTurnAndPrompt(payload, state);
    if (prompt || payload.turn_id != null || payload.turn != null) {
      beginTurn(state, turn, prompt);
    }
    gate = evaluateStopGate(state);
  });
  if (gate.decision !== "allow") {
    process.stderr.write(`${gate.reason}\n`);
    process.exit(2);
  }
  process.exit(0);
}

console.error(`Unknown command: ${cmd}. Use: user-prompt | pre-tool | post-tool | stop | audit-ok | status | reset`);
process.exit(1);
