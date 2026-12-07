/**
 * Shared atomic locked state persistence for Dual-Brain Guard CLI & MCP server (Zero Dependencies).
 * Uses atomic mkdir spin-lock + temp-file rename so parallel hooks and MCP calls never clobber state.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { createInitialState } from "./core.mjs";

export function getStatePath(sessionId, prefix = "session") {
  const dir = process.env.DUAL_BRAIN_STATE_DIR || path.join(os.tmpdir(), "dual-brain-guard");
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const hash = crypto
    .createHash("sha256")
    .update(String(sessionId || process.cwd()))
    .digest("hex")
    .slice(0, 16);
  return path.join(dir, `${prefix}-${hash}.json`);
}

function sleepSync(ms) {
  const arr = new Int32Array(new SharedArrayBuffer(4));
  Atomics.wait(arr, 0, 0, ms);
}

function acquireLock(lockDir, timeoutMs = 400) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      fs.mkdirSync(lockDir);
      return true;
    } catch (err) {
      if (err && err.code === "EEXIST") {
        try {
          const st = fs.statSync(lockDir);
          if (Date.now() - st.mtimeMs > 5000) {
            fs.rmdirSync(lockDir);
            continue;
          }
        } catch {
          // Lock vanished
        }
        sleepSync(8);
        continue;
      }
      return false;
    }
  }
  return false;
}

function releaseLock(lockDir) {
  try {
    fs.rmdirSync(lockDir);
  } catch {
    // ignore
  }
}

export function loadState(stateFile) {
  try {
    return { ...createInitialState(), ...JSON.parse(fs.readFileSync(stateFile, "utf8")) };
  } catch {
    return createInitialState();
  }
}

export function updateStateLocked(stateFile, mutatorFn) {
  const lockDir = `${stateFile}.lock`;
  const locked = acquireLock(lockDir);
  if (!locked) {
    throw new Error(`DUAL_BRAIN_STATE_LOCK_TIMEOUT: could not acquire lock ${lockDir}`);
  }
  try {
    const state = loadState(stateFile);
    const res = mutatorFn(state);
    if (res !== false) {
      const tmp = `${stateFile}.tmp.${process.pid}.${Date.now()}`;
      fs.writeFileSync(tmp, JSON.stringify(state, null, 2), { encoding: "utf8", mode: 0o600 });
      fs.renameSync(tmp, stateFile);
    }
    return { state, res };
  } finally {
    releaseLock(lockDir);
  }
}
