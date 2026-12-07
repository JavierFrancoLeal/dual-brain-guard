#!/usr/bin/env node
/**
 * Dual-Brain Guard — Zero-Dependency Stdio MCP Server (Shared Disk State & Check Interface)
 * Exposes 4 tools to any MCP-compatible host (Claude Code, Cursor, Gemini CLI, Antigravity, DSH):
 *   - dual_brain_status
 *   - dual_brain_record_mutation
 *   - dual_brain_record_audit
 *   - dual_brain_check_commit
 * Shares the locked on-disk session state with the CLI hook runner so MCP audits and CLI hooks stay in sync.
 */
import readline from "node:readline";
import path from "node:path";
import {
  evaluateCommitGate,
  evaluateStopGate,
  recordAudit,
  recordMutation,
} from "./core.mjs";
import { runDoctor } from "./doctor.mjs";
import { getStatePath, loadState, updateStateLocked } from "./state-store.mjs";

// Keep MCP advisory state isolated from mechanical CLI hook state by default so an untrusted agent
// cannot self-approve CLI commit gates via MCP. Sharing requires explicit trusted host opt-in.
const TRUSTED_SHARED = process.env.DUAL_BRAIN_TRUSTED_AUDITOR === "1";
const SESSION_ID = process.env.DUAL_BRAIN_SESSION || process.cwd();
const STATE_FILE = getStatePath(SESSION_ID, TRUSTED_SHARED ? "session" : "mcp-advisory");

const TOOLS = [
  {
    name: "dual_brain_status",
    description: "Inspect the current Dual-Brain Guard state (mutation sequence, last independent audit sequence, and stop-gate readiness).",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "dual_brain_record_mutation",
    description: "Record a substantive code/file mutation so the guard requires a subsequent independent cross-audit.",
    inputSchema: {
      type: "object",
      properties: { summary: { type: "string", description: "Short summary of the mutation" } },
      required: ["summary"],
    },
  },
  {
    name: "dual_brain_record_audit",
    description: "Record a completed independent second-brain audit (clears commit and stop gates until the next mutation).",
    inputSchema: {
      type: "object",
      properties: {
        auditor: { type: "string", description: "Independent auditor model or tool name (e.g. deepseek-v4, gemini-pro, claude-opus)" },
        passed: { type: "boolean", description: "Whether the audit passed without unresolved blockers" },
      },
      required: ["auditor"],
    },
  },
  {
    name: "dual_brain_check_commit",
    description: "Check whether a git command is allowed under the current Dual-Brain Guard state.",
    inputSchema: {
      type: "object",
      properties: { command: { type: "string", description: "The git shell command to evaluate" } },
      required: ["command"],
    },
  },
  {
    name: "dual_brain_doctor",
    description: "Detect installed LLM CLIs (codex, claude, dsh, gemini, grok), verify anti-recursion & lightweight headless flags, and return 3-stratum audit commands (read-only).",
    inputSchema: {
      type: "object",
      properties: {
        repo: { type: "string", description: "Optional repository path to inspect (defaults to cwd)" },
      },
    },
  },
];

function send(msg) {
  process.stdout.write(`${JSON.stringify(msg)}\n`);
}

function handleRequest(req) {
  if (!req || typeof req !== "object" || Array.isArray(req)) {
    return send({ jsonrpc: "2.0", id: null, error: { code: -32600, message: "Invalid Request" } });
  }
  const { id, method, params } = req;
  if (method === "initialize") {
    return send({
      jsonrpc: "2.0",
      id,
      result: {
        protocolVersion: "2024-11-05",
        capabilities: { tools: {} },
        serverInfo: { name: "dual-brain-guard", version: "1.3.0" },
      },
    });
  }
  if (method === "notifications/initialized") return;
  if (method === "tools/list") {
    return send({ jsonrpc: "2.0", id, result: { tools: TOOLS } });
  }
  if (method === "tools/call") {
    const name = params?.name;
    const args = params?.arguments || {};
    let payload;
    if (name === "dual_brain_status") {
      const state = loadState(STATE_FILE);
      payload = { ...state, stateFile: STATE_FILE, stopGatePreview: evaluateStopGate({ ...state }) };
    } else if (name === "dual_brain_record_mutation") {
      const { state } = updateStateLocked(STATE_FILE, (st) => {
        recordMutation(st, args.summary || "mutation");
      });
      payload = { recorded: true, lastMutationSeq: state.lastMutationSeq };
    } else if (name === "dual_brain_record_audit") {
      const { state } = updateStateLocked(STATE_FILE, (st) => {
        recordAudit(st, args.auditor || "second-brain", { failed: args.passed === false });
      });
      payload = { recorded: true, lastAuditSeq: state.lastAuditSeq, auditFailedCount: state.auditFailedCount };
    } else if (name === "dual_brain_check_commit") {
      const state = loadState(STATE_FILE);
      payload = evaluateCommitGate(state, "bash", { command: args.command || "" });
    } else if (name === "dual_brain_doctor") {
      if (args.repo !== undefined && (typeof args.repo !== "string" || !args.repo.trim())) {
        return send({
          jsonrpc: "2.0",
          id,
          error: { code: -32602, message: "Invalid params: 'repo' must be a non-empty string" },
        });
      }
      const repoDir = args.repo ? path.resolve(args.repo) : process.cwd();
      payload = runDoctor({ cwd: repoDir });
    } else {
      return send({ jsonrpc: "2.0", id, error: { code: -32601, message: `Unknown tool: ${name}` } });
    }
    return send({
      jsonrpc: "2.0",
      id,
      result: { content: [{ type: "text", text: JSON.stringify(payload) }] },
    });
  }
  if (id !== undefined) {
    send({ jsonrpc: "2.0", id, error: { code: -32601, message: `Method not found: ${method}` } });
  }
}

const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
rl.on("line", (line) => {
  const trimmed = line.trim();
  if (!trimmed) return;
  try {
    handleRequest(JSON.parse(trimmed));
  } catch (err) {
    send({ jsonrpc: "2.0", id: null, error: { code: -32700, message: `Parse error: ${err.message}` } });
  }
});
