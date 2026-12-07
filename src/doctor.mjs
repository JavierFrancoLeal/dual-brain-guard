/**
 * Dual-Brain Guard — Environment Doctor & Safe Repo Initializer (Zero Dependencies)
 * Detects installed LLM CLIs, validates anti-recursion & lightweight headless audit flags,
 * and initializes <repo>/.dsh/pair.json + idempotent AGENTS.md anti-recursion guard.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  PROVIDER_IDS,
  PROVIDERS,
  buildAuditCommand,
  getProvider,
  recommendCrossFamilyPair,
} from "./providers.mjs";

export const ANTI_RECURSION_MARKER = "<!-- dual-brain-guard:anti-recursion -->";

export const ANTI_RECURSION_BLOCK = [
  ANTI_RECURSION_MARKER,
  "## Dual-Brain Headless Anti-Recursion",
  "",
  "- When invoked non-interactively as a read-only second-brain auditor (for example `codex exec -s read-only`, `claude -p --permission-mode plan`, `dsh --profile headless --permission-mode read-only`, or when `DUAL_BRAIN_ORIGIN` is set), **you are already the independent auditor**: NEVER invoke another second-brain CLI recursively and answer directly from the target files.",
  "- Prefer lightweight headless flags (`--ignore-user-config` on Codex, `--strict-mcp-config` on Claude Code) and route by capability stratum (`reflex` for prose/docs, `standard` for routine code/tests, `frontier` for security/architecture).",
  "",
].join("\n");

const ANTI_RECURSION_RE =
  /dual-brain-guard:anti-recursion|anti-recursion\s*\(headless\s+auditor|never\s+invoke\s+`?dsh`?\s+recursively|never\s+invoke\s+another\s+second-brain/i;

export function defaultProbeBinary(binName, { homeDir = os.homedir(), envPath = process.env.PATH || "" } = {}) {
  const dirs = [
    ...String(envPath).split(path.delimiter).filter(Boolean),
    path.join(homeDir, ".local", "bin"),
    "/opt/homebrew/bin",
    "/usr/local/bin",
  ];
  const seen = new Set();
  for (const dir of dirs) {
    if (seen.has(dir)) continue;
    seen.add(dir);
    const candidate = path.join(dir, binName);
    try {
      fs.accessSync(candidate, fs.constants.X_OK);
      const st = fs.statSync(candidate);
      if (st.isFile()) return candidate;
    } catch {
      // keep probing
    }
  }
  return null;
}

function readTextSafe(filePath) {
  try {
    const st = fs.lstatSync(filePath);
    if (!st.isFile() || st.isSymbolicLink()) return null;
    return fs.readFileSync(filePath, "utf8");
  } catch {
    return null;
  }
}

function assertSafeRepoTarget(repoRoot, targetPath) {
  const absRoot = path.resolve(repoRoot);
  const realRoot = fs.realpathSync(absRoot);
  const rel = path.relative(absRoot, path.resolve(targetPath));
  if (rel.startsWith("..") || path.isAbsolute(rel)) {
    throw new Error(`Refused: target escapes repository root (${targetPath})`);
  }
  const parts = rel.split(path.sep).filter(Boolean);
  let cur = realRoot;
  for (const part of parts) {
    cur = path.join(cur, part);
    try {
      const st = fs.lstatSync(cur);
      if (st.isSymbolicLink()) {
        throw new Error(`Refused: symlink detected in init target path (${cur})`);
      }
    } catch (err) {
      if (err && err.code !== "ENOENT") throw err;
    }
  }
}

function inspectCodexConfig(homeDir) {
  const cfgPath = path.join(homeDir, ".codex", "config.toml");
  const raw = readTextSafe(cfgPath);
  if (!raw) return { exists: false, path: cfgPath, heavyDefault: false };

  const modelMatch = /^\s*model\s*=\s*["']([^"']+)["']/m.exec(raw);
  const effortMatch = /^\s*model_reasoning_effort\s*=\s*["']([^"']+)["']/m.exec(raw);
  const model = modelMatch ? modelMatch[1] : null;
  const effort = effortMatch ? effortMatch[1].toLowerCase() : null;
  const heavyDefault = Boolean(
    model && /astra|terra/i.test(model) && effort && ["high", "xhigh", "max", "ultra"].includes(effort),
  );
  return { exists: true, path: cfgPath, model, effort, heavyDefault };
}

export function runDoctor({
  cwd = process.cwd(),
  homeDir = os.homedir(),
  envPath = process.env.PATH || "",
  probeBinary = null,
} = {}) {
  const probe = probeBinary || ((bin) => defaultProbeBinary(bin, { homeDir, envPath }));
  const installedProviders = [];

  for (const id of PROVIDER_IDS) {
    const provider = PROVIDERS[id];
    let resolvedPath = null;
    for (const bin of provider.binaries) {
      resolvedPath = probe(bin);
      if (resolvedPath) break;
    }
    if (resolvedPath) {
      installedProviders.push({
        id: provider.id,
        displayName: provider.displayName,
        family: provider.family,
        binaryPath: resolvedPath,
        lightweightFlags: provider.lightweightFlags,
      });
    }
  }

  const installedIds = installedProviders.map((p) => p.id);
  const recommendedPair = recommendCrossFamilyPair(installedIds);
  const warnings = [];
  const checks = [];

  if (!recommendedPair.crossFamily) {
    warnings.push({
      code: "SINGLE_FAMILY_OR_NONE",
      severity: "warn",
      message: recommendedPair.note,
    });
  } else {
    checks.push({
      code: "CROSS_FAMILY_READY",
      status: "pass",
      message: recommendedPair.note,
    });
  }

  // Check Codex heavy default if Codex is installed or config.toml exists
  const codexCfg = inspectCodexConfig(homeDir);
  if (codexCfg.exists && codexCfg.heavyDefault) {
    warnings.push({
      code: "CODEX_HEAVY_DEFAULT",
      severity: "warn",
      path: codexCfg.path,
      message: `Codex config defaults to ${codexCfg.model} (${codexCfg.effort}), which burns quota rapidly. Set model="gpt-6.2-sol", model_reasoning_effort="medium" for interactive use and pass --ignore-user-config on headless audits (cuts cold-start tokens ~58%).`,
    });
  } else if (codexCfg.exists) {
    checks.push({
      code: "CODEX_CONFIG_LIGHT",
      status: "pass",
      path: codexCfg.path,
      message: `Codex default is ${codexCfg.model || "default"} (${codexCfg.effort || "default"}).`,
    });
  }

  // Check anti-recursion guard in repo AGENTS.md and installed global instruction files
  const repoAgentsPath = path.join(cwd, "AGENTS.md");
  const repoAgentsText = readTextSafe(repoAgentsPath);
  if (repoAgentsText && ANTI_RECURSION_RE.test(repoAgentsText)) {
    checks.push({
      code: "REPO_ANTI_RECURSION",
      status: "pass",
      path: repoAgentsPath,
      message: "Repo AGENTS.md includes headless anti-recursion guard.",
    });
  } else {
    warnings.push({
      code: "MISSING_ANTI_RECURSION",
      severity: "warn",
      path: repoAgentsPath,
      message: `Headless anti-recursion guard not found in ${repoAgentsPath}. Run "dual-brain-guard init --apply" to add it (prevents recursive auditor loops).`,
    });
  }

  for (const p of installedProviders) {
    if (p.id === "codex" || p.id === "claude") {
      const globalInstr = path.join(homeDir, p.id === "codex" ? ".codex/AGENTS.md" : ".claude/CLAUDE.md");
      const text = readTextSafe(globalInstr);
      if (text && !ANTI_RECURSION_RE.test(text)) {
        warnings.push({
          code: "MISSING_ANTI_RECURSION",
          severity: "warn",
          path: globalInstr,
          message: `${globalInstr} exists without an explicit headless anti-recursion rule (may cause recursive second-brain calls).`,
        });
      }
    }
  }

  // Build ready-to-use 3-stratum commands for every installed provider
  const commands = {};
  for (const p of installedProviders) {
    commands[p.id] = {
      reflex: buildAuditCommand(p.id, "reflex", "Verify docs/links (read-only)"),
      standard: buildAuditCommand(p.id, "standard", "Audit git diff and tests (read-only)"),
      frontier: buildAuditCommand(p.id, "frontier", "Adversarial security/architecture audit (read-only)"),
    };
  }

  const pairFile = path.join(cwd, ".dsh", "pair.json");
  const activePairFile = path.join(homeDir, ".dsh", "active-pair.json");

  return {
    ok: warnings.length === 0,
    cwd,
    installedProviders,
    families: [...new Set(installedProviders.map((p) => p.family))],
    recommendedPair,
    pairConfigPresent: fs.existsSync(pairFile) || fs.existsSync(activePairFile),
    checks,
    warnings,
    commands,
  };
}

function buildPairRouting(providerIds) {
  const routing = {};
  for (const id of providerIds) {
    const p = getProvider(id);
    if (!p) continue;
    routing[id] = {
      family: p.family,
      reflex: p.strata.reflex.label,
      standard: p.strata.standard.label,
      frontier: p.strata.frontier.label,
      lightweightFlags: p.lightweightFlags,
    };
  }
  return routing;
}

export function runInit({
  cwd = process.cwd(),
  homeDir = os.homedir(),
  envPath = process.env.PATH || "",
  pair = null,
  apply = false,
  force = false,
  probeBinary = null,
} = {}) {
  const doctor = runDoctor({ cwd, homeDir, envPath, probeBinary });

  let chosenPair = pair;
  let pairProviders = [];
  if (chosenPair) {
    pairProviders = String(chosenPair)
      .split("+")
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);
    chosenPair = pairProviders.join("+");
  } else if (doctor.recommendedPair.pair) {
    chosenPair = doctor.recommendedPair.pair;
    pairProviders = doctor.recommendedPair.providers;
  } else {
    chosenPair = "claude+codex";
    pairProviders = ["claude", "codex"];
  }

  const secondBrain = pairProviders[1] || pairProviders[0] || "codex";
  const pairJsonPath = path.join(cwd, ".dsh", "pair.json");
  const agentsPath = path.join(cwd, "AGENTS.md");

  const pairPayload = {
    version: 1,
    activePair: chosenPair,
    secondBrain,
    strictProvider: false,
    routing: buildPairRouting(pairProviders),
  };

  const actions = [];

  // Plan / execute .dsh/pair.json
  const pairExists = fs.existsSync(pairJsonPath);
  if (pairExists && !force) {
    actions.push({ file: pairJsonPath, status: "exists-skipped" });
  } else if (apply) {
    assertSafeRepoTarget(cwd, pairJsonPath);
    fs.mkdirSync(path.dirname(pairJsonPath), { recursive: true });
    fs.writeFileSync(pairJsonPath, `${JSON.stringify(pairPayload, null, 2)}\n`, "utf8");
    actions.push({ file: pairJsonPath, status: pairExists ? "overwritten" : "created" });
  } else {
    actions.push({ file: pairJsonPath, status: pairExists ? "would-overwrite" : "would-create" });
  }

  // Plan / execute AGENTS.md anti-recursion block (idempotent)
  const existingAgents = readTextSafe(agentsPath);
  if (existingAgents && ANTI_RECURSION_RE.test(existingAgents)) {
    actions.push({ file: agentsPath, status: "already-present" });
  } else if (apply) {
    assertSafeRepoTarget(cwd, agentsPath);
    const nextContent = existingAgents
      ? `${existingAgents.replace(/\s*$/, "")}\n\n${ANTI_RECURSION_BLOCK}`
      : `# AGENTS.md\n\n${ANTI_RECURSION_BLOCK}`;
    fs.writeFileSync(agentsPath, nextContent, "utf8");
    actions.push({ file: agentsPath, status: existingAgents ? "appended" : "created" });
  } else {
    actions.push({ file: agentsPath, status: existingAgents ? "would-append" : "would-create" });
  }

  return {
    applied: Boolean(apply),
    pair: chosenPair,
    secondBrain,
    actions,
    pairConfig: pairPayload,
  };
}

export function formatDoctorReport(report) {
  const lines = [];
  lines.push("Dual-Brain Guard Doctor");
  lines.push("=======================");
  lines.push(
    `Installed CLIs : ${
      report.installedProviders.length > 0
        ? report.installedProviders.map((p) => `${p.id} (${p.family})`).join(", ")
        : "none detected"
    }`,
  );
  lines.push(
    `Recommended    : ${report.recommendedPair.pair || "none"} ${
      report.recommendedPair.crossFamily ? "[cross-family OK]" : "[needs 2nd family]"
    }`,
  );

  if (report.checks.length > 0) {
    lines.push("\nChecks:");
    for (const c of report.checks) lines.push(`  [PASS] ${c.code}: ${c.message}`);
  }
  if (report.warnings.length > 0) {
    lines.push("\nWarnings:");
    for (const w of report.warnings) lines.push(`  [WARN] ${w.code}: ${w.message}`);
  }
  if (Object.keys(report.commands).length > 0) {
    lines.push("\nLightweight 3-Stratum Audit Commands:");
    for (const [id, strata] of Object.entries(report.commands)) {
      lines.push(`  ${id}:`);
      lines.push(`    reflex   : ${strata.reflex}`);
      lines.push(`    standard : ${strata.standard}`);
      lines.push(`    frontier : ${strata.frontier}`);
    }
  }
  return `${lines.join("\n")}\n`;
}
