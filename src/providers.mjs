/**
 * Dual-Brain Guard — Declarative CLI Provider Adapter Registry (Zero Dependencies)
 *
 * Adding a new LLM CLI provider requires ~25 declarative lines here (read-only flags,
 * lightweight/no-plugin flags, and 3 abstract capability strata: reflex / standard / frontier).
 * No per-provider MCP adapters are required — dual-brain-guard ships ONE shared MCP server.
 */

export const PROVIDERS = Object.freeze({
  codex: Object.freeze({
    id: "codex",
    displayName: "OpenAI Codex CLI",
    family: "openai",
    binaries: ["codex"],
    baseFlags: ["exec"],
    readOnlyFlags: ["-s", "read-only", "--ephemeral"],
    lightweightFlags: ["--ignore-user-config"],
    instructionFiles: [".codex/AGENTS.md", "AGENTS.md"],
    strata: Object.freeze({
      reflex: Object.freeze({
        label: "gpt-6-luna (low)",
        flags: ["-m", "gpt-6-luna", "-c", "model_reasoning_effort=low"],
      }),
      standard: Object.freeze({
        label: "gpt-6.2-sol (high)",
        flags: ["-m", "gpt-6.2-sol", "-c", "model_reasoning_effort=high"],
      }),
      frontier: Object.freeze({
        label: "gpt-6.2-astra (high)",
        flags: ["-m", "gpt-6.2-astra", "-c", "model_reasoning_effort=high"],
      }),
    }),
  }),

  claude: Object.freeze({
    id: "claude",
    displayName: "Anthropic Claude Code CLI",
    family: "anthropic",
    binaries: ["claude"],
    readOnlyFlags: ["-p", "--permission-mode", "plan"],
    lightweightFlags: ["--strict-mcp-config"],
    instructionFiles: [".claude/CLAUDE.md", "CLAUDE.md", "AGENTS.md"],
    strata: Object.freeze({
      reflex: Object.freeze({
        label: "haiku",
        flags: ["--model", "haiku"],
      }),
      standard: Object.freeze({
        label: "sonnet",
        flags: ["--model", "sonnet"],
      }),
      frontier: Object.freeze({
        label: "opus",
        flags: ["--model", "opus"],
      }),
    }),
  }),

  dsh: Object.freeze({
    id: "dsh",
    displayName: "DeepSeek Harness CLI",
    family: "deepseek",
    binaries: ["dsh"],
    baseFlags: ["--profile", "headless"],
    readOnlyFlags: ["--permission-mode", "read-only"],
    lightweightFlags: [],
    instructionFiles: [".dsh/PROTOCOLO.md", "AGENTS.md"],
    strata: Object.freeze({
      reflex: Object.freeze({
        label: "deepseek-flash (overlays/flash.yml)",
        flags: ["--patch", "<path-to-overlays>/flash.yml"],
      }),
      standard: Object.freeze({
        label: "deepseek-v4-pro (overlays/pro.yml)",
        flags: ["--patch", "<path-to-overlays>/pro.yml"],
      }),
      frontier: Object.freeze({
        label: "deepseek-v4-pro (overlays/pro.yml)",
        flags: ["--patch", "<path-to-overlays>/pro.yml"],
      }),
    }),
  }),

  gemini: Object.freeze({
    id: "gemini",
    displayName: "Google Gemini CLI",
    family: "google",
    binaries: ["gemini"],
    readOnlyFlags: ["-p"],
    lightweightFlags: ["--approval-mode", "plan"],
    instructionFiles: [".gemini/GEMINI.md", "GEMINI.md", "AGENTS.md"],
    strata: Object.freeze({
      reflex: Object.freeze({
        label: "gemini-2.5-flash",
        flags: ["-m", "gemini-2.5-flash"],
      }),
      standard: Object.freeze({
        label: "gemini-2.5-pro",
        flags: ["-m", "gemini-2.5-pro"],
      }),
      frontier: Object.freeze({
        label: "gemini-2.5-pro",
        flags: ["-m", "gemini-2.5-pro"],
      }),
    }),
  }),

  grok: Object.freeze({
    id: "grok",
    displayName: "xAI Grok CLI (or dual-brain-audit --provider grok)",
    family: "xai",
    binaries: ["grok"],
    readOnlyFlags: ["-p"],
    lightweightFlags: [],
    instructionFiles: [".grok/AGENTS.md", "AGENTS.md"],
    strata: Object.freeze({
      reflex: Object.freeze({
        label: "grok-3-mini",
        flags: ["-m", "grok-3-mini"],
      }),
      standard: Object.freeze({
        label: "grok-3",
        flags: ["-m", "grok-3"],
      }),
      frontier: Object.freeze({
        label: "grok-3",
        flags: ["-m", "grok-3"],
      }),
    }),
  }),

  muse: Object.freeze({
    id: "muse",
    displayName: "Meta Muse Code CLI",
    family: "meta",
    binaries: ["muse"],
    baseFlags: ["exec"],
    readOnlyFlags: ["--disable-write", "--disable-shell"],
    lightweightFlags: ["--no-session-log", "--no-foreign-personal-context"],
    instructionFiles: [".muse/AGENTS.md", "AGENTS.md"],
    strata: Object.freeze({
      reflex: Object.freeze({
        label: "muse-ember-1.1 (low)",
        flags: ["--model", "muse-ember-1.1", "--reasoning-effort", "low"],
      }),
      standard: Object.freeze({
        label: "muse-ember-1.1 (high)",
        flags: ["--model", "muse-ember-1.1", "--reasoning-effort", "high"],
      }),
      frontier: Object.freeze({
        label: "muse-wonder-1.0 (high)",
        flags: ["--model", "muse-wonder-1.0", "--reasoning-effort", "high"],
      }),
    }),
  }),
});

export const PROVIDER_IDS = Object.freeze(Object.keys(PROVIDERS));

export function getProvider(id) {
  if (!id) return null;
  return PROVIDERS[String(id).trim().toLowerCase()] || null;
}

export function buildAuditCommand(providerId, stratum = "standard", prompt = "<audit-prompt>") {
  const provider = getProvider(providerId);
  if (!provider) {
    throw new Error(`Unknown provider: ${providerId}`);
  }
  const tier = provider.strata[stratum] || provider.strata.standard;
  const bin = provider.binaries[0];
  const parts = [
    bin,
    ...(provider.baseFlags || []),
    ...tier.flags,
    ...provider.lightweightFlags,
    ...provider.readOnlyFlags,
    JSON.stringify(prompt),
  ];
  return parts.join(" ");
}

export function recommendCrossFamilyPair(installedIds) {
  const unique = [];
  const seen = new Set();
  for (const raw of installedIds || []) {
    const p = getProvider(raw);
    if (p && !seen.has(p.id)) {
      seen.add(p.id);
      unique.push(p);
    }
  }
  unique.sort((a, b) => a.id.localeCompare(b.id));

  for (let i = 0; i < unique.length; i += 1) {
    for (let j = i + 1; j < unique.length; j += 1) {
      if (unique[i].family !== unique[j].family) {
        return {
          crossFamily: true,
          pair: `${unique[i].id}+${unique[j].id}`,
          providers: [unique[i].id, unique[j].id],
          families: [unique[i].family, unique[j].family],
          note: `Independent cross-family pair ready (${unique[i].family} + ${unique[j].family}).`,
        };
      }
    }
  }

  return {
    crossFamily: false,
    pair: unique.length === 1 ? `${unique[0].id}+openai-compatible` : null,
    providers: unique.map((p) => p.id),
    families: [...new Set(unique.map((p) => p.family))],
    note: "Install a second distinct model family CLI (codex, claude, dsh, gemini, grok) or use dual-brain-audit (OpenAI-compatible endpoint) for independent cross-family auditing.",
  };
}
