# AGENTS.md

<!-- dual-brain-guard:anti-recursion -->
## Dual-Brain Headless Anti-Recursion

- When invoked non-interactively as a read-only second-brain auditor (for example `codex exec -s read-only`, `claude -p --permission-mode plan`, `dsh --profile headless --permission-mode read-only`, or when `DUAL_BRAIN_ORIGIN` is set), **you are already the independent auditor**: NEVER invoke another second-brain CLI recursively and answer directly from the target files.
- Prefer lightweight headless flags (`--ignore-user-config` on Codex, `--strict-mcp-config` on Claude Code) and route by capability stratum (`reflex` for prose/docs, `standard` for routine code/tests, `frontier` for security/architecture).
