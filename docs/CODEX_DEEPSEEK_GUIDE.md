# Pairing Codex with DeepSeek Harness

Dual-Brain Guard 1.2.0. Prices checked December 4, 2026.

Codex and DeepSeek Harness (DSH) run models and give them access to tools. When assigning a task, ask what the model costs, what evidence it can inspect, and how the result will be tested. In this pilot, Codex owns the working tree and DSH provides an independent, read-only review. Both models can agree on a mistake. Keep a reproducible acceptance test.

## What does a second opinion cost?

The first three price columns show USD per million text tokens. The last column prices a request with 20,000 uncached input tokens and 2,000 output tokens. DeepSeek ranges span off-peak and peak rates. OpenAI figures use Standard API rates. Check which model and billing method your Codex session uses.

| Model | Uncached input | Cached input | Output | Example request |
|---|---:|---:|---:|---:|
| DeepSeek Flash | 0.15–0.30 | 0.003–0.006 | 0.60–1.20 | 0.0042–0.0084 |
| DeepSeek V4 Pro | 0.66–1.32 | 0.022–0.044 | 1.98–3.96 | 0.01716–0.03432 |
| GPT-6.2 Sol | 2.00 | 0.10 | 10.00 | 0.0600 |
| GPT-6.2 Astra | 8.00 | 0.40 | 40.00 | 0.2400 |

In this example, Flash costs about 7–14% of a Sol call. Adding Flash to the same Sol run raises the total to $0.0642–$0.0684. The pair saves money when it avoids rework or replaces a more expensive operation. If your ChatGPT plan covers the Codex call, an extra DeepSeek call can increase your bill while preserving your Codex allowance. Count retries, tool charges, and actual billable tokens when comparing workflows. [DeepSeek pricing](https://api-docs.deepseek.com/quick_start/pricing/) · [OpenAI API pricing](https://developers.openai.com/api/docs/pricing) · [Codex plans and billing](https://developers.openai.com/codex/pricing/)

## How to divide the work

| Choice | When to use it | What limits its value |
|---|---|---|
| Codex as editor | Trace a call across files, apply a patch, run a test, and inspect the final diff. A single editor avoids competing writes. | Results depend on repository access, permissions, and tools. A simulated test can pass while the installed app runs a different file. Repeating a full review after each step consumes additional tokens. |
| DSH with Flash as first reviewer | Ask for an edge case, check a formula, or review a small change against an explicit requirement. Flash has the lowest price in the table and supports vision and tool calls. | The pilot's initial hook sends only a task category. Flash can suggest a check, but a repository-specific diagnosis requires evidence. The pilot's text adapter does not send images. |
| DSH with Pro for a disputed finding | Supply the requirement, authorized evidence, and an unresolved question when Flash and the local test disagree. | Pro costs more than Flash and its model listing specifies text input without vision. Measure whether the extra call improves results on your workload. |
| Sol or Astra in Codex | Start with Sol as a cost baseline. Try Astra on cases Sol leaves unresolved, using the same tests. | Astra costs four times as much as Sol at the example token volume. Track whether it improves acceptance or reduces retries enough to justify the difference. |

Model capabilities come from provider documentation. The role assignments are engineering recommendations. The pilot did not benchmark comparative reasoning quality, latency, or debugging ability. [DeepSeek models](https://api-docs.deepseek.com/quick_start/pricing/) · [OpenAI models](https://developers.openai.com/api/docs/models) · [DeepSeek Harness](https://www.deepseek.com/harness/en/)

## Automatic collaboration in the pilot

1. **At the start of a turn**, a Codex project hook on `UserPromptSubmit` classifies the task locally. Flash receives one of five generic categories and suggests a next step. Codex evaluates that suggestion against local evidence. The original prompt and project files stay on the machine during this step.
2. **During editing**, Codex records the reason for the change, affected paths, and acceptance test. If DSH proposes a hypothesis, try to disprove it with a local test.
3. **For review**, Codex prepares a synthetic case or material explicitly authorized for DSH. A read-only headless request returns evidence and a final line of either `VERDICT: PASS` or `VERDICT: BLOCK`. DSH can exit with code zero for either verdict. Parse the final line and leave the review pending if the response is incomplete.
4. **At handoff**, record the decision ID, author, rationale, review material and its SHA-256 digest, test result, and verdict. A subsequent observed edit invalidates the review. If the models disagree, preserve the counterexample and the reproducible test result.

This repository ships the base Codex hook adapter. The category-based consultation and review receipts were tested as local pilot extensions. To reproduce the setup, add the initial hook, configure an authenticated DSH headless profile, review the definitions in `/hooks`, and verify that Codex loads them for the project. Confirm headless authentication separately from desktop sign-in. [Codex adapter](../src/adapters/codex.hooks.json) · [Hook trust](https://developers.openai.com/codex/hooks/) · [DSH CLI](https://github.com/deepseek-ai/deepseek-harness/blob/master/docs/cli-help.md)

## What the pilot demonstrated

DeepSeek reviewed a function intended to double an integer. It correctly reported that the proposed implementation returned 5 for input 3, issued BLOCK, and approved the correction that returned 6. With simulated Codex events, the guard blocked a commit attempt after BLOCK, allowed it after PASS, and blocked it again after another edit. A synthetic start event also elicited a real Flash suggestion. The receipt identifies the material submitted. Binding its digest to the exact staged Git contents at commit time remains open.

## Measure cost per accepted task

Select historical tasks with checkable outcomes. Alternate between Codex alone, DSH alone, and the pair, starting from the same revision with the same permissions and budget. Include correct changes to measure false blocks. Record model IDs and versions, reasoning effort, held-out test results, missed defects, total cost including retries, elapsed time, and human review minutes. Divide total spend by the number of tasks meeting the same acceptance criterion. Use those results to decide which tasks benefit from paying for two models.
