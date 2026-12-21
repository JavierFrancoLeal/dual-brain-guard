---
tier: 3
schema: case-law-v1
purpose: Cold Case-Law Archive & Open Symptoms Radar for Dual-Brain Guard (NEVER auto-loaded; query via grep on failure)
total_cases: 4
open_symptoms: 1
tags:
  - dsh-hooks
  - node-zlib
  - ledger-sync
  - audit-output
error_strings:
  - "isRealDshAudit"
  - "zstdDecompressSync"
  - "LAST_TURN"
  - "You are not logged into Antigravity"
---

# Dual-Brain Guard — Cold Case-Law Archive (`CASE-001`, `CASE-100`, `CASE-107`, `CASE-110`) & Open Symptoms Radar

---

## Compiled Cases (`status: compiled` — enforced mechanically in Tier 2, `0 tok` prose overhead)

- **CASE-001** `[audit-output]` · `status: compiled` · **Home:** `src/core.mjs`, `test/dual-brain-guard.test.mjs`
  - **Trigger:** An Antigravity desktop authentication incident exposed a risk in the review pipeline. Local fixtures showed that exit-zero shell responses with empty output or an authentication diagnostic could advance the successful audit sequence after an edit. The live incident did not exhibit an exit-zero audit.
  - **Fix:** Require review output from shell auditors. Require an affirmative verdict and findings from Antigravity CLI, including responses carried in its successful JSON envelope. Diagnostics remain separate from the verdict, and failed attempts preserve the post-edit commit gate.
  - **Evidence:** The new regression assertions failed on the untouched classifier and pass with the fix. They cover prior audit state, rejected results, valid retry, and compatibility with native Codex review text.
- **CASE-100** `[node-zlib]` · `vendor-quirk` · `status: compiled` · **Home:** `UPSTREAM_NODEJS_ZSTD_MULTIFRAME_ARTICLE.md` (EOF coverage assert)
  - **Root cause:** Node.js `<= v24.21.0` `zlib.zstdDecompressSync` / `createZstdDecompress` silently stopped after Frame #1 on RFC 8878 multi-frame concatenated `.zstd` logs (`99.98%` silent loss across 237 DSH sessions).
  - **Fix:** Upgrade to Node.js `>= v24.22.0` (`nodejs/node#65865`) or scan frame boundaries with explicit EOF byte-coverage assertions.
- **CASE-107** `[dsh-hooks]` · `class-pattern` · `status: compiled` · **Home:** `src/core.mjs`, `test/dual-brain-guard.test.mjs`
  - **Root cause:** Quoted `--patch`/`--profile` strings bypassed `isRealDshAudit()`, and `\s*` inside negative lookahead `(?!\s*\/dev\/null\b)` caused regex backtracking edge cases in shell tamper guards.
  - **Fix:** Enforced shell-aware parsing + deterministic adversarial bypass test suite (`10/10` tests).

---

## Open Symptoms Radar (`status: open` — unresolved mysteries indexed for future serendipity/transferability)

- **CASE-110** `[ledger-sync]` · `status: open` · **Observed:** Both `~/.dsh/dialogue.md` (`LAST_TURN: #28` vs `#40`) and `lsq-bridge/.dsh/dialogue.md` (`LAST_TURN: #6` vs `#48`) drifted when turns were appended in mixed heading formats.
  - **Hypotheses:** Manual/semi-automated appends update the tail without atomically rewriting the top `LAST_TURN:` header.
  - **Trigger to close:** Add a deterministic `verify-ledger-header` check asserting `LAST_TURN == max(turn_id)`.
