import test from "node:test";
import assert from "node:assert/strict";
import { createInitialState, classifyToolOutcome, evaluateCommitGate, DELEGATION_TOOLS } from "../src/core.mjs";
import { installDshGuard } from "../src/adapters/dsh.mjs";

test("DSH v0.2.3 compat: subagent_oar delegation is tracked as a mutation and blocks unaudited commit", () => {
  assert.equal(DELEGATION_TOOLS.has("subagent_oar"), true);

  const state = createInitialState();
  classifyToolOutcome(
    { name: "subagent_oar", arguments: { cli: "codex", prompt: "refactor parser" } },
    { isError: false, text: "completed" },
    state,
  );
  assert.ok(state.lastMutationSeq > 0);
  const gate = evaluateCommitGate(state, "bash", { command: "git commit -m 'update'" });
  assert.equal(gate.decision, "block");
});

test("DSH v0.2.3 compat: installDshGuard detects subagents under SessionData split (sessionData.header & session.data.header)", () => {
  const makeMockAgent = (sessionProps) => {
    let hooksRegistered = 0;
    return {
      ...sessionProps,
      ctx: {
        on() {
          hooksRegistered += 1;
          return () => {};
        },
      },
      getHooksCount: () => hooksRegistered,
    };
  };

  // Legacy 0.2.2 subagent descriptor
  const legacySub = makeMockAgent({ session: { header: { origin: "subagent" } } });
  installDshGuard(legacySub, { env: {} });
  assert.equal(legacySub.getHooksCount(), 0);

  // DSH 0.2.3-alpha.4 SessionData split descriptors
  const splitSubA = makeMockAgent({ sessionData: { header: { origin: "subagent" } } });
  installDshGuard(splitSubA, { env: {} });
  assert.equal(splitSubA.getHooksCount(), 0);

  const splitSubB = makeMockAgent({ session: { data: { header: { parentSession: "root-123" } } } });
  installDshGuard(splitSubB, { env: {} });
  assert.equal(splitSubB.getHooksCount(), 0);

  // Primary root agent still attaches all 4 hooks
  const rootAgent = makeMockAgent({ sessionData: { header: { origin: "user" } } });
  installDshGuard(rootAgent, { env: {} });
  assert.equal(rootAgent.getHooksCount(), 4);
});
