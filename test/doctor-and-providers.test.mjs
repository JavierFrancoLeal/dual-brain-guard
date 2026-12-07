import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import {
  PROVIDERS,
  getProvider,
  buildAuditCommand,
  recommendCrossFamilyPair,
} from "../src/providers.mjs";
import {
  ANTI_RECURSION_MARKER,
  runDoctor,
  runInit,
  formatDoctorReport,
} from "../src/doctor.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");

function makeTmpDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

test("providers: declarative 3-stratum CLI adapters cover codex, claude, dsh, gemini, grok", () => {
  for (const id of ["codex", "claude", "dsh", "gemini", "grok"]) {
    const p = getProvider(id);
    assert.ok(p, `Provider ${id} must exist`);
    assert.ok(p.family, `${id} must declare a model family`);
    assert.ok(Array.isArray(p.readOnlyFlags) && p.readOnlyFlags.length > 0, `${id} must declare readOnlyFlags`);
    assert.ok(Array.isArray(p.lightweightFlags), `${id} must declare lightweightFlags`);
    for (const stratum of ["reflex", "standard", "frontier"]) {
      assert.ok(p.strata[stratum], `${id} must define stratum ${stratum}`);
    }
  }
  assert.ok(PROVIDERS.codex.lightweightFlags.includes("--ignore-user-config"));
  assert.ok(PROVIDERS.claude.lightweightFlags.includes("--strict-mcp-config"));

  const codexStd = buildAuditCommand("codex", "standard", "Audit diff");
  assert.match(codexStd, /--ignore-user-config/);
  assert.match(codexStd, /-s read-only/);
  assert.match(codexStd, /gpt-6\.2-sol/);
  assert.match(codexStd, /high/);

  const claudeStd = buildAuditCommand("claude", "standard", "Audit diff");
  assert.match(claudeStd, /--strict-mcp-config/);
  assert.match(claudeStd, /--permission-mode plan/);
  assert.match(claudeStd, /sonnet/);
});

test("providers: recommendCrossFamilyPair enforces distinct model families", () => {
  const pair = recommendCrossFamilyPair(["codex", "claude"]);
  assert.equal(pair.crossFamily, true);
  assert.equal(pair.pair, "claude+codex");

  const single = recommendCrossFamilyPair(["codex"]);
  assert.equal(single.crossFamily, false);
  assert.match(single.note, /second distinct model family|dual-brain-audit/i);
});

test("doctor: detects installed CLIs, missing anti-recursion, and heavy Codex default", () => {
  const tmpHome = makeTmpDir("dbg-home-");
  const tmpRepo = makeTmpDir("dbg-repo-");
  try {
    fs.mkdirSync(path.join(tmpHome, ".codex"), { recursive: true });
    fs.writeFileSync(
      path.join(tmpHome, ".codex", "config.toml"),
      'model = "gpt-6.2-astra"\nmodel_reasoning_effort = "high"\n',
      "utf8",
    );
    fs.writeFileSync(path.join(tmpHome, ".codex", "AGENTS.md"), "# Codex Rules\n", "utf8");

    const fakeProbe = (bin) => (bin === "codex" || bin === "claude" ? `/usr/local/bin/${bin}` : null);
    const report = runDoctor({ cwd: tmpRepo, homeDir: tmpHome, probeBinary: fakeProbe });

    assert.deepEqual(
      report.installedProviders.map((p) => p.id).sort(),
      ["claude", "codex"],
    );
    assert.equal(report.recommendedPair.crossFamily, true);
    assert.ok(
      report.warnings.some((w) => w.code === "CODEX_HEAVY_DEFAULT"),
      "Must flag gpt-6.2-astra + high default in ~/.codex/config.toml",
    );
    assert.ok(
      report.warnings.some((w) => w.code === "MISSING_ANTI_RECURSION"),
      "Must flag missing anti-recursion block",
    );

    const text = formatDoctorReport(report);
    assert.match(text, /Dual-Brain Guard Doctor/i);
    assert.match(text, /--ignore-user-config/);
  } finally {
    fs.rmSync(tmpHome, { recursive: true, force: true });
    fs.rmSync(tmpRepo, { recursive: true, force: true });
  }
});

test("init: dry-run writes nothing; --apply writes pair.json + idempotent anti-recursion in AGENTS.md", () => {
  const tmpHome = makeTmpDir("dbg-init-home-");
  const tmpRepo = makeTmpDir("dbg-init-repo-");
  try {
    const fakeProbe = (bin) => (bin === "codex" || bin === "dsh" ? `/usr/local/bin/${bin}` : null);

    // Dry-run default (fail-closed)
    const dry = runInit({ cwd: tmpRepo, homeDir: tmpHome, apply: false, probeBinary: fakeProbe });
    assert.equal(dry.applied, false);
    assert.equal(fs.existsSync(path.join(tmpRepo, ".dsh", "pair.json")), false);
    assert.equal(fs.existsSync(path.join(tmpRepo, "AGENTS.md")), false);

    // Apply
    const res1 = runInit({ cwd: tmpRepo, homeDir: tmpHome, apply: true, probeBinary: fakeProbe });
    assert.equal(res1.applied, true);
    const pairJson = JSON.parse(fs.readFileSync(path.join(tmpRepo, ".dsh", "pair.json"), "utf8"));
    assert.equal(pairJson.activePair, "codex+dsh");
    assert.ok(pairJson.routing.codex.standard);
    assert.ok(pairJson.routing.dsh.frontier);

    const agents1 = fs.readFileSync(path.join(tmpRepo, "AGENTS.md"), "utf8");
    assert.ok(agents1.includes(ANTI_RECURSION_MARKER));

    // Idempotent second apply must NOT duplicate marker or overwrite pair.json
    const res2 = runInit({ cwd: tmpRepo, homeDir: tmpHome, apply: true, probeBinary: fakeProbe });
    assert.equal(res2.actions.find((a) => a.file.endsWith("AGENTS.md"))?.status, "already-present");
    assert.equal(res2.actions.find((a) => a.file.endsWith("pair.json"))?.status, "exists-skipped");
    const agents2 = fs.readFileSync(path.join(tmpRepo, "AGENTS.md"), "utf8");
    assert.equal(agents2.split(ANTI_RECURSION_MARKER).length - 1, 1);

    // Doctor must now report anti-recursion present in repo AGENTS.md
    const docAfter = runDoctor({ cwd: tmpRepo, homeDir: tmpHome, probeBinary: fakeProbe });
    assert.equal(
      docAfter.warnings.some((w) => w.code === "MISSING_ANTI_RECURSION" && w.path?.includes(tmpRepo)),
      false,
    );
  } finally {
    fs.rmSync(tmpHome, { recursive: true, force: true });
    fs.rmSync(tmpRepo, { recursive: true, force: true });
  }
});

test("CLI & MCP: dual-brain-guard doctor/init and MCP dual_brain_doctor work end-to-end", () => {
  const tmpRepo = makeTmpDir("dbg-cli-repo-");
  try {
    const docOut = execFileSync(
      process.execPath,
      [path.join(REPO_ROOT, "src", "cli.mjs"), "doctor", "--repo", tmpRepo, "--json"],
      { encoding: "utf8" },
    );
    const parsedDoc = JSON.parse(docOut);
    assert.ok(Array.isArray(parsedDoc.installedProviders));
    assert.ok(parsedDoc.commands && typeof parsedDoc.commands === "object");

    const initOut = execFileSync(
      process.execPath,
      [path.join(REPO_ROOT, "src", "cli.mjs"), "init", "--repo", tmpRepo, "--pair", "claude+codex", "--apply", "--json"],
      { encoding: "utf8" },
    );
    const parsedInit = JSON.parse(initOut);
    assert.equal(parsedInit.applied, true);
    assert.equal(parsedInit.pair, "claude+codex");
    assert.ok(fs.existsSync(path.join(tmpRepo, ".dsh", "pair.json")));
    assert.ok(fs.readFileSync(path.join(tmpRepo, "AGENTS.md"), "utf8").includes(ANTI_RECURSION_MARKER));

    // MCP server exposes dual_brain_doctor
    const mcpReq = [
      JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: {} }),
      JSON.stringify({ jsonrpc: "2.0", id: 2, method: "tools/list", params: {} }),
      JSON.stringify({
        jsonrpc: "2.0",
        id: 3,
        method: "tools/call",
        params: { name: "dual_brain_doctor", arguments: { repo: tmpRepo } },
      }),
    ].join("\n") + "\n";

    const mcpOut = execFileSync(process.execPath, [path.join(REPO_ROOT, "src", "mcp-server.mjs")], {
      input: mcpReq,
      encoding: "utf8",
    });
    const lines = mcpOut.trim().split("\n").map((l) => JSON.parse(l));
    const listRes = lines.find((m) => m.id === 2);
    assert.ok(listRes.result.tools.some((t) => t.name === "dual_brain_doctor"));
    const callRes = lines.find((m) => m.id === 3);
    const doctorPayload = JSON.parse(callRes.result.content[0].text);
    assert.ok(Array.isArray(doctorPayload.installedProviders));

    // P1 regression: symlink in AGENTS.md rejected by init --apply
    const symRepo = makeTmpDir("dbg-sym-repo-");
    const outsideFile = path.join(os.tmpdir(), `dbg-outside-${process.pid}.md`);
    try {
      fs.writeFileSync(outsideFile, "outside\n", "utf8");
      fs.symlinkSync(outsideFile, path.join(symRepo, "AGENTS.md"));
      assert.throws(
        () => runInit({ cwd: symRepo, apply: true, probeBinary: () => null }),
        /symlink detected/i,
      );
    } finally {
      fs.rmSync(symRepo, { recursive: true, force: true });
      fs.rmSync(outsideFile, { force: true });
    }

    // P1 regression: non-string MCP repo param rejected with -32602
    const badMcpOut = execFileSync(process.execPath, [path.join(REPO_ROOT, "src", "mcp-server.mjs")], {
      input:
        JSON.stringify({
          jsonrpc: "2.0",
          id: 9,
          method: "tools/call",
          params: { name: "dual_brain_doctor", arguments: { repo: 123 } },
        }) + "\n",
      encoding: "utf8",
    });
    const badRes = JSON.parse(badMcpOut.trim());
    assert.equal(badRes.error?.code, -32602);
  } finally {
    fs.rmSync(tmpRepo, { recursive: true, force: true });
  }
});
