/**
 * Seam tests for the omp host adapter
 * Pins host detection, terminal folding, session translation, and the import boundary
 * Zones: pi agent, host compatibility
 */

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import util from "node:util";

import type { ExtensionAPI } from "../lib/pi.ts";
import type { OmpAgentEndEvent } from "../lib/omp-host.ts";
import {
  adaptOmpExtensionApi,
  isOmpExtensionApi,
  isTerminalOmpAgentEnd,
} from "../lib/omp-host.ts";

type Handler = (event: unknown, ctx: unknown) => unknown;

function createFakeHost(omp: boolean) {
  const registered: Array<[string, Handler]> = [];
  const registerTool = () => {};
  const host: Record<string, unknown> = {
    on(event: string, handler: Handler) {
      registered.push([event, handler]);
    },
    registerTool,
    ...(omp ? { arktype: {}, zod: {} } : {}),
  };
  // Awaits every host handler registered for `event`, in registration order; a rejection propagates.
  async function emit(event: string, payload: unknown, ctx: unknown) {
    for (const [name, handler] of registered)
      if (name === event) await handler(payload, ctx);
  }
  return { host, registered, emit, registerTool };
}

const CTX = { id: "ctx-1" };
const START = { type: "agent_start" };
const END: OmpAgentEndEvent = { type: "agent_end", messages: [] };
const END_CONT: OmpAgentEndEvent = {
  type: "agent_end",
  messages: [],
  willContinue: true,
};
const END_ASYNC: OmpAgentEndEvent = {
  type: "agent_end",
  messages: [],
  awaitingAsyncWork: true,
};
const END_BOTH: OmpAgentEndEvent = {
  type: "agent_end",
  messages: [],
  willContinue: true,
  awaitingAsyncWork: true,
};
const SETTLED = { type: "agent_settled" };

function createRecorder() {
  const calls: Array<[string, unknown, unknown]> = [];
  const rec = (id: string) => async (event: unknown, ctx: unknown) => {
    calls.push([id, event, ctx]);
  };
  return { calls, rec };
}

// Run setup R: six run-event registrations in the order the test table fixes.
function createRunSetup() {
  const { host, registered, emit } = createFakeHost(true);
  const { calls, rec } = createRecorder();
  const a = adaptOmpExtensionApi(host as unknown as ExtensionAPI);
  a.on("agent_start", rec("s1"));
  a.on("agent_start", rec("s2"));
  a.on("agent_end", rec("e1"));
  a.on("agent_settled", rec("t1"));
  a.on("agent_end", rec("e2"));
  a.on("agent_settled", rec("t2"));
  return { a, calls, emit, rec, registered };
}

test("OH-01 detection: Pi shape", () => {
  assert.equal(isOmpExtensionApi(createFakeHost(false).host), false);
});

test("OH-02 detection: omp shape", () => {
  assert.equal(isOmpExtensionApi(createFakeHost(true).host), true);
});

test("OH-03 detection: only one of the two members", () => {
  assert.equal(isOmpExtensionApi({ on() {}, arktype: {} }), false);
  assert.equal(isOmpExtensionApi({ on() {}, zod: {} }), false);
});

test("OH-04 detection: undefined values", () => {
  assert.equal(
    isOmpExtensionApi({ on() {}, arktype: undefined, zod: {} }),
    false,
  );
  assert.equal(
    isOmpExtensionApi({ on() {}, arktype: {}, zod: undefined }),
    false,
  );
  assert.equal(
    isOmpExtensionApi({ on() {}, arktype: undefined, zod: undefined }),
    false,
  );
});

test("OH-05 detection: inherited members", () => {
  assert.equal(isOmpExtensionApi(Object.create({ arktype: {}, zod: {} })), true);
});

test("OH-06 terminal: no flags", () => {
  assert.equal(isTerminalOmpAgentEnd(END), true);
});

test("OH-07 terminal: willContinue", () => {
  assert.equal(isTerminalOmpAgentEnd(END_CONT), false);
});

test("OH-08 terminal: awaitingAsyncWork, and both flags", () => {
  assert.equal(isTerminalOmpAgentEnd(END_ASYNC), false);
  assert.equal(isTerminalOmpAgentEnd(END_BOTH), false);
});

test("OH-09 terminal: explicit false", () => {
  assert.equal(
    isTerminalOmpAgentEnd({
      type: "agent_end",
      messages: [],
      willContinue: false,
    }),
    true,
  );
  assert.equal(
    isTerminalOmpAgentEnd({
      type: "agent_end",
      messages: [],
      awaitingAsyncWork: false,
    }),
    true,
  );
  assert.equal(
    isTerminalOmpAgentEnd({
      type: "agent_end",
      messages: [],
      willContinue: false,
      awaitingAsyncWork: false,
    }),
    true,
  );
});

test("OH-10 Pi passthrough identity", () => {
  const { host } = createFakeHost(false);
  assert.equal(adaptOmpExtensionApi(host as unknown as ExtensionAPI), host);
});

test("OH-11 omp wrapper: prototype, non-Proxy, host unchanged, on returns undefined", () => {
  const { host, registerTool } = createFakeHost(true);
  const before = Object.getOwnPropertyNames(host).map((key) => [key, host[key]]);
  const { rec } = createRecorder();
  const a = adaptOmpExtensionApi(host as unknown as ExtensionAPI);
  const r1 = a.on("agent_start", rec("s1"));
  const r2 = a.on("session_start", rec("ss"));
  const r3 = a.on("turn_end", rec("te"));
  assert.notEqual(a, host);
  assert.equal(Object.getPrototypeOf(a), host);
  assert.equal(util.types.isProxy(a), false);
  const wrapped = a as unknown as Record<string, unknown>;
  assert.equal(wrapped.registerTool, registerTool);
  assert.equal(wrapped.arktype, host.arktype);
  assert.equal(wrapped.zod, host.zod);
  assert.equal(r1, undefined);
  assert.equal(r2, undefined);
  assert.equal(r3, undefined);
  const after = Object.getOwnPropertyNames(host).map((key) => [key, host[key]]);
  assert.deepEqual(
    after.map(([key]) => key),
    before.map(([key]) => key),
  );
  for (const [index, [key, value]] of after.entries()) {
    assert.equal(key, before[index]![0]);
    assert.equal(value, before[index]![1]);
  }
});

test("OH-12 registration: run events register one host agent_start and one host agent_end, never agent_settled", () => {
  const { a, rec, registered } = createRunSetup();
  a.on("agent_start", rec("s3"));
  a.on("agent_end", rec("e3"));
  assert.equal(registered.filter(([name]) => name === "agent_start").length, 1);
  assert.equal(registered.filter(([name]) => name === "agent_end").length, 1);
  assert.equal(
    registered.filter(([name]) => name === "agent_settled").length,
    0,
  );
  assert.equal(registered.length, 2);
});

test("OH-13 registration: agent_settled first still installs both host handlers", () => {
  const { host, registered } = createFakeHost(true);
  const { rec } = createRecorder();
  const a = adaptOmpExtensionApi(host as unknown as ExtensionAPI);
  a.on("agent_settled", rec("t1"));
  assert.deepEqual(
    registered.map(([name]) => name).sort(),
    ["agent_end", "agent_start"],
  );
});

test("OH-14 registration: other event passes through with the same handler", () => {
  const { host, registered } = createFakeHost(true);
  const { rec } = createRecorder();
  const a = adaptOmpExtensionApi(host as unknown as ExtensionAPI);
  const h = rec("te");
  a.on("turn_end", h);
  assert.equal(registered.length, 1);
  assert.equal(registered[0]![0], "turn_end");
  assert.equal(registered[0]![1], h);
});

test("OH-15 folding: first agent_start forwarded", async () => {
  const { calls, emit } = createRunSetup();
  await emit("agent_start", START, CTX);
  assert.deepEqual(calls, [
    ["s1", START, CTX],
    ["s2", START, CTX],
  ]);
  assert.equal(calls[0]![1], START);
  assert.equal(calls[1]![1], START);
  assert.equal(calls[0]![2], CTX);
  assert.equal(calls[1]![2], CTX);
});

test("OH-16 folding: agent_start while open suppressed", async () => {
  const { calls, emit } = createRunSetup();
  await emit("agent_start", START, CTX);
  await emit("agent_start", { type: "agent_start" }, CTX);
  assert.deepEqual(
    calls.map(([id]) => id),
    ["s1", "s2"],
  );
});

test("OH-17 folding: non-terminal agent_end suppressed, run stays open", async () => {
  const { calls, emit } = createRunSetup();
  await emit("agent_start", START, CTX);
  await emit("agent_end", END_CONT, CTX);
  await emit("agent_end", END_ASYNC, CTX);
  await emit("agent_end", END_BOTH, CTX);
  await emit("agent_start", START, CTX);
  assert.deepEqual(
    calls.map(([id]) => id),
    ["s1", "s2"],
  );
});

test("OH-18 folding: terminal agent_end forwards end then settled, in registration order, each awaited", async () => {
  const { host, emit } = createFakeHost(true);
  const { calls, rec } = createRecorder();
  const a = adaptOmpExtensionApi(host as unknown as ExtensionAPI);
  a.on("agent_start", rec("s1"));
  a.on("agent_start", rec("s2"));
  a.on("agent_end", async (event, ctx) => {
    await new Promise((resolve) => setTimeout(resolve, 20));
    calls.push(["e1", event, ctx]);
  });
  a.on("agent_settled", rec("t1"));
  a.on("agent_end", rec("e2"));
  a.on("agent_settled", rec("t2"));
  await emit("agent_start", START, CTX);
  await emit("agent_end", END, CTX);
  assert.deepEqual(calls, [
    ["s1", START, CTX],
    ["s2", START, CTX],
    ["e1", END, CTX],
    ["e2", END, CTX],
    ["t1", SETTLED, CTX],
    ["t2", SETTLED, CTX],
  ]);
  assert.equal(calls[2]![1], END);
  assert.equal(calls[3]![1], END);
  for (const call of calls) assert.equal(call[2], CTX);
});

test("OH-19 folding: terminal agent_end while closed still forwards", async () => {
  const { calls, emit } = createRunSetup();
  await emit("agent_end", END, CTX);
  assert.deepEqual(calls, [
    ["e1", END, CTX],
    ["e2", END, CTX],
    ["t1", SETTLED, CTX],
    ["t2", SETTLED, CTX],
  ]);
});

test("OH-20 folding: agent_start after terminal end forwarded again", async () => {
  const { calls, emit } = createRunSetup();
  await emit("agent_start", START, CTX);
  await emit("agent_end", END, CTX);
  await emit("agent_start", START, CTX);
  assert.deepEqual(
    calls.map(([id]) => id),
    ["s1", "s2", "e1", "e2", "t1", "t2", "s1", "s2"],
  );
});

test("OH-21 session_start: default reason, explicit reason unchanged", async () => {
  const { host, emit } = createFakeHost(true);
  const { calls, rec } = createRecorder();
  const a = adaptOmpExtensionApi(host as unknown as ExtensionAPI);
  a.on("session_start", rec("ss"));
  const E1 = { type: "session_start" };
  const E2 = { type: "session_start", reason: 5 };
  const E3 = { type: "session_start", reason: "reload" };
  await emit("session_start", E1, CTX);
  await emit("session_start", E2, CTX);
  await emit("session_start", E3, CTX);
  assert.deepEqual(
    calls.map(([, event]) => event),
    [
      { type: "session_start", reason: "startup" },
      { type: "session_start", reason: "startup" },
      { type: "session_start", reason: "reload" },
    ],
  );
  assert.equal(calls[2]![1], E3);
  for (const call of calls) assert.equal(call[2], CTX);
});

test("OH-22 session_shutdown: default reason, explicit reason unchanged", async () => {
  const { host, emit } = createFakeHost(true);
  const { calls, rec } = createRecorder();
  const a = adaptOmpExtensionApi(host as unknown as ExtensionAPI);
  a.on("session_shutdown", rec("sd"));
  const E1 = { type: "session_shutdown" };
  const E2 = { type: "session_shutdown", reason: null };
  const E3 = { type: "session_shutdown", reason: "resume" };
  await emit("session_shutdown", E1, CTX);
  await emit("session_shutdown", E2, CTX);
  await emit("session_shutdown", E3, CTX);
  assert.deepEqual(
    calls.map(([, event]) => event),
    [
      { type: "session_shutdown", reason: "quit" },
      { type: "session_shutdown", reason: "quit" },
      { type: "session_shutdown", reason: "resume" },
    ],
  );
  assert.equal(calls[2]![1], E3);
  for (const call of calls) assert.equal(call[2], CTX);
});

test("OH-23 run state closed by session_start and by session_shutdown", async () => {
  const { a, calls, emit, rec } = createRunSetup();
  a.on("session_start", rec("ss"));
  a.on("session_shutdown", rec("sd"));
  await emit("agent_start", START, CTX);
  await emit("session_start", { type: "session_start" }, CTX);
  await emit("agent_start", START, CTX);
  await emit("session_shutdown", { type: "session_shutdown" }, CTX);
  await emit("agent_start", START, CTX);
  assert.deepEqual(
    calls.map(([id]) => id),
    ["s1", "s2", "ss", "s1", "s2", "sd", "s1", "s2"],
  );
});

test("OH-24 handler error isolation: later handlers run, first error rethrown", async () => {
  const { host, emit } = createFakeHost(true);
  const calls: Array<[string, ...unknown[]]> = [];
  const a = adaptOmpExtensionApi(host as unknown as ExtensionAPI);
  const ERR_S = new Error("s1 boom");
  const ERR_E1 = new Error("e1 boom");
  const ERR_E3 = new Error("e3 boom");
  a.on("agent_start", async () => {
    calls.push(["s1"]);
    throw ERR_S;
  });
  a.on("agent_start", async (event, ctx) => {
    calls.push(["s2", event, ctx]);
  });
  a.on("agent_end", async () => {
    calls.push(["e1"]);
    throw ERR_E1;
  });
  a.on("agent_end", async (event, ctx) => {
    calls.push(["e2", event, ctx]);
  });
  a.on("agent_end", async () => {
    calls.push(["e3"]);
    throw ERR_E3;
  });
  a.on("agent_settled", async (event, ctx) => {
    calls.push(["t1", event, ctx]);
  });
  await assert.rejects(
    emit("agent_start", START, CTX),
    (error: unknown) => error === ERR_S,
  );
  assert.deepEqual(
    calls.map(([id]) => id),
    ["s1", "s2"],
  );
  await emit("agent_start", START, CTX);
  assert.deepEqual(
    calls.map(([id]) => id),
    ["s1", "s2"],
  );
  await assert.rejects(
    emit("agent_end", END, CTX),
    (error: unknown) => error === ERR_E1,
  );
  assert.deepEqual(
    calls.map(([id]) => id),
    ["s1", "s2", "e1", "e2", "e3", "t1"],
  );
});

test("OH-25 every other fixture event passes through unchanged", () => {
  const names: string[] = JSON.parse(
    readFileSync("tests/fixtures/omp-19.4.0-extension-events.json", "utf8"),
  ).events.filter(
    (name: string) =>
      !["agent_start", "agent_end", "session_start", "session_shutdown"].includes(
        name,
      ),
  );
  const { host, registered } = createFakeHost(true);
  const { rec } = createRecorder();
  const a = adaptOmpExtensionApi(host as unknown as ExtensionAPI);
  const handlers = names.map((name) => rec(name));
  const register = a.on as unknown as (event: string, handler: Handler) => void;
  names.forEach((name, index) => register(name, handlers[index]!));
  assert.equal(names.length, 43);
  assert.equal(registered.length, 43);
  for (const [index, name] of names.entries()) {
    assert.equal(registered[index]![0], name);
    assert.equal(registered[index]![1], handlers[index]);
  }
});

test("OH-26 import boundary: types only, from ./pi.ts only", () => {
  const source = readFileSync("lib/omp-host.ts", "utf8");
  const specifiers = new Set<string>();
  for (const match of source.matchAll(/from\s+["']([^"']+)["']/g))
    specifiers.add(match[1] ?? "");
  for (const match of source.matchAll(/import\s+["']([^"']+)["']/g))
    specifiers.add(match[1] ?? "");
  for (const match of source.matchAll(/import\s*\(\s*["']([^"']+)["']/g))
    specifiers.add(match[1] ?? "");
  const statements =
    source.match(/^[ \t]*(?:import|export)\b[^;]*\bfrom\s+["'][^"']+["']/gm) ?? [];
  assert.deepEqual([...specifiers], ["./pi.ts"]);
  assert.equal(statements.length, 1);
  assert.equal(statements[0]!.startsWith("import type "), true);
  assert.equal(/\brequire\s*\(/.test(source), false);
  assert.equal(/process\.(?:execPath|argv|versions)/.test(source), false);
});

// A host whose `on` reads `this`, as omp's ExtensionAPI class does (omp: extensibility/extensions/loader.ts:245-249).
class FakeOmpHost {
  readonly registered: Array<[string, Handler]> = [];
  readonly arktype = {};
  readonly zod = {};
  on(event: string, handler: Handler): void {
    this.registered.push([event, handler]);
  }
}

// Registers a name the Pi overloads do not list, keeping `a` as the receiver (same cast as OH-25).
function onLoose(a: ExtensionAPI, event: string, handler: Handler): void {
  const register = a.on as unknown as (event: string, handler: Handler) => void;
  register.call(a, event, handler);
}

const M_A = { provider: "openai", id: "gpt-a" };
const M_A2 = { provider: "openai", id: "gpt-a", name: "GPT A copy" };
const M_B = { provider: "openai", id: "gpt-b" };
const M_C = { provider: "anthropic", id: "gpt-a" };
const CTX_A = { id: "ctx-a", model: M_A };
const CTX_A2 = { id: "ctx-a2", model: M_A2 };
const CTX_B = { id: "ctx-b", model: M_B };
const CTX_C = { id: "ctx-c", model: M_C };
const TURN = { type: "turn_start", turnIndex: 0, timestamp: 1 };

function ms(model: unknown, previousModel: unknown) {
  return { type: "model_select", model, previousModel, source: "set" };
}

function ACS(reason: string, action = "context-full") {
  return { type: "auto_compaction_start", reason, action };
}

const BEFORE = { type: "session_before_compact" };
const ACE = {
  type: "auto_compaction_end",
  result: undefined,
  aborted: false,
  willRetry: false,
};
const END_OK = {
  ...ACE,
  action: "context-full",
  result: { summary: "s", firstKeptEntryId: "e-1", tokensBefore: 1000 },
};
const END_RETRY = {
  ...ACE,
  action: "shake",
  willRetry: true,
  skipped: false,
};
const END_FALLBACK = {
  ...ACE,
  action: "context-full",
  errorMessage:
    "Context overflow recovery failed: boom; trying the next preferred compaction method.",
};
const END_HANDOFF_FALLBACK = {
  ...ACE,
  action: "handoff",
  errorMessage:
    "Auto-handoff returned no document; trying the next preferred compaction method.",
};
const END_NOREDUCE_NEXT = {
  ...ACE,
  action: "context-full",
  skipped: false,
  errorMessage:
    "context-full compaction would not reduce context; trying the next preferred compaction method.",
};
const END_NOREDUCE_FINAL = {
  ...ACE,
  action: "context-full",
  skipped: true,
  errorMessage: "context-full compaction would not reduce context.",
};
const END_SHAKE_FALLBACK = {
  ...ACE,
  action: "shake",
  skipped: true,
  errorMessage:
    "Auto-shake found nothing eligible to drop; trying the next preferred compaction method.",
};
const END_ABORT = { ...ACE, action: "context-full", aborted: true };
const END_ABORT_MSG = {
  ...ACE,
  action: "context-full",
  aborted: true,
  errorMessage: "This operation was aborted",
};
const END_SKIP = { ...ACE, action: "context-full", skipped: true };
const END_FAIL = {
  ...ACE,
  action: "context-full",
  errorMessage: "Auto-compaction failed: boom",
};
const END_FAIL_OVF = {
  ...ACE,
  action: "handoff",
  errorMessage: "Context overflow recovery failed: boom",
};
const END_BARE = { ...ACE, action: "context-full" };

function fieldOf(event: unknown, key: string): unknown {
  return Reflect.get(Object(event), key);
}

function failed(reason: string, aborted: boolean, errorMessage?: string) {
  return {
    type: "session_compact_failed",
    reason,
    aborted,
    willRetry: false,
    fromExtension: false,
    ...(errorMessage === undefined ? {} : { errorMessage }),
  };
}

// Setup M: model sampling handlers and the session wrappers, in the order the test table fixes.
function createModelSetup() {
  const { host, registered, emit } = createFakeHost(true);
  const { calls, rec } = createRecorder();
  const a = adaptOmpExtensionApi(host as unknown as ExtensionAPI);
  onLoose(a, "model_select", rec("m1"));
  onLoose(a, "model_select", rec("m2"));
  a.on("agent_start", rec("s1"));
  a.on("session_start", rec("ss"));
  a.on("session_shutdown", rec("sd"));
  return { host, registered, emit, calls, rec, a };
}

// Setup C: compaction failure handlers and the adapter's chain tracking.
function createCompactionSetup() {
  const { host, registered, emit } = createFakeHost(true);
  const { calls, rec } = createRecorder();
  const a = adaptOmpExtensionApi(host as unknown as ExtensionAPI);
  onLoose(a, "session_compact_failed", rec("f1"));
  onLoose(a, "session_compact_failed", rec("f2"));
  return { host, registered, emit, calls, rec, a };
}

test("OH-29 class-instance host keeps its receiver for the Slice 1 registrations (regression pin)", () => {
  const host = new FakeOmpHost();
  const a = adaptOmpExtensionApi(host as unknown as ExtensionAPI);
  const { rec } = createRecorder();
  assert.doesNotThrow(() => {
    a.on("agent_start", rec("s1"));
    a.on("agent_settled", rec("t1"));
    a.on("session_start", rec("ss"));
    a.on("session_shutdown", rec("sd"));
    onLoose(a, "turn_end", rec("te"));
  });
  assert.deepEqual(
    host.registered.map(([name]) => name),
    ["agent_start", "agent_end", "session_start", "session_shutdown", "turn_end"],
  );
});

test("OH-31 class-instance host receives the Slice 2 adapter registrations", () => {
  const host = new FakeOmpHost();
  const a = adaptOmpExtensionApi(host as unknown as ExtensionAPI);
  const { rec } = createRecorder();
  assert.doesNotThrow(() => {
    onLoose(a, "model_select", rec("m1"));
    onLoose(a, "session_compact_failed", rec("f1"));
  });
  assert.deepEqual(host.registered.map(([name]) => name).sort(), [
    "agent_end",
    "agent_start",
    "auto_compaction_end",
    "auto_compaction_start",
    "session_before_compact",
    "turn_start",
  ]);
});

test("OH-32 `model_select` registers the run pair and `turn_start`, never `model_select`", async () => {
  const { host, registered, emit } = createFakeHost(true);
  const { calls, rec } = createRecorder();
  const a = adaptOmpExtensionApi(host as unknown as ExtensionAPI);
  onLoose(a, "model_select", rec("m1"));
  await emit("model_select", ms(M_A, undefined), CTX_A);
  assert.deepEqual(registered.map(([name]) => name).sort(), [
    "agent_end",
    "agent_start",
    "turn_start",
  ]);
  assert.equal(calls.length, 0);
});

test("OH-33 run pair and `turn_start` registered once in any order", () => {
  const first = createFakeHost(true);
  const firstRecorder = createRecorder();
  const a1 = adaptOmpExtensionApi(first.host as unknown as ExtensionAPI);
  a1.on("agent_start", firstRecorder.rec("s1"));
  a1.on("agent_end", firstRecorder.rec("e1"));
  onLoose(a1, "model_select", firstRecorder.rec("m1"));
  onLoose(a1, "model_select", firstRecorder.rec("m2"));
  a1.on("agent_settled", firstRecorder.rec("t1"));
  assert.deepEqual(first.registered.map(([name]) => name).sort(), [
    "agent_end",
    "agent_start",
    "turn_start",
  ]);

  const second = createFakeHost(true);
  const secondRecorder = createRecorder();
  const a2 = adaptOmpExtensionApi(second.host as unknown as ExtensionAPI);
  onLoose(a2, "model_select", secondRecorder.rec("m1"));
  a2.on("agent_start", secondRecorder.rec("s1"));
  a2.on("agent_settled", secondRecorder.rec("t1"));
  onLoose(a2, "model_select", secondRecorder.rec("m2"));
  assert.deepEqual(second.registered.map(([name]) => name).sort(), [
    "agent_end",
    "agent_start",
    "turn_start",
  ]);
});

test("OH-34 `session_compact_failed` registers three handlers once, never itself", async () => {
  const { host, registered, emit } = createFakeHost(true);
  const { calls, rec } = createRecorder();
  const a = adaptOmpExtensionApi(host as unknown as ExtensionAPI);
  onLoose(a, "session_compact_failed", rec("f1"));
  onLoose(a, "session_compact_failed", rec("f2"));
  const entry = registered.find(([name]) => name === "session_before_compact");
  assert.ok(entry, "expected a host session_before_compact handler");
  const r = await entry[1](BEFORE, CTX);
  await emit("session_compact_failed", failed("threshold", false, "x"), CTX);
  assert.deepEqual(registered.map(([name]) => name).sort(), [
    "auto_compaction_end",
    "auto_compaction_start",
    "session_before_compact",
  ]);
  assert.equal(r, undefined);
  assert.equal(calls.length, 0);
});

test("OH-35 Pi `turn_start`, `auto_compaction_*`, `session_before_compact`, `ui_prompt_*` pass through", () => {
  const { host, registered } = createFakeHost(true);
  const { rec } = createRecorder();
  const a = adaptOmpExtensionApi(host as unknown as ExtensionAPI);
  const names = [
    "turn_start",
    "auto_compaction_start",
    "auto_compaction_end",
    "session_before_compact",
    "ui_prompt_start",
    "ui_prompt_end",
  ];
  const handlers = names.map((name) => rec(name));
  names.forEach((name, index) => onLoose(a, name, handlers[index]!));
  onLoose(a, "model_select", rec("m1"));
  onLoose(a, "session_compact_failed", rec("f1"));
  assert.equal(registered.length, 12);
  for (let index = 0; index < 6; index++) {
    assert.equal(registered[index]![0], names[index]);
    assert.equal(registered[index]![1], handlers[index]);
  }
  for (const handler of handlers)
    assert.equal(
      registered.filter(([, registeredHandler]) => registeredHandler === handler)
        .length,
      1,
    );
  for (const name of ["model_select", "session_compact_failed", "agent_settled"])
    assert.equal(registered.some(([registeredName]) => registeredName === name), false);
});

test("OH-36 first `agent_start` with a model: `model_select` first, then `agent_start`", async () => {
  const { calls, emit } = createModelSetup();
  await emit("agent_start", START, CTX_A);
  assert.deepEqual(calls, [
    ["m1", ms(M_A, undefined), CTX_A],
    ["m2", ms(M_A, undefined), CTX_A],
    ["s1", START, CTX_A],
  ]);
  assert.equal(fieldOf(calls[0]![1], "model"), M_A);
  assert.equal(fieldOf(calls[1]![1], "model"), M_A);
  assert.equal(calls[0]![2], CTX_A);
  assert.equal(calls[2]![1], START);
});

test("OH-37 ctx without a model emits nothing and keeps the baseline", async () => {
  const { calls, emit } = createModelSetup();
  await emit("agent_start", START, CTX);
  await emit("turn_start", TURN, CTX);
  assert.deepEqual(calls.map(([id]) => id), ["s1"]);
  await emit("turn_start", TURN, CTX_A);
  assert.deepEqual(calls.slice(1), [
    ["m1", ms(M_A, undefined), CTX_A],
    ["m2", ms(M_A, undefined), CTX_A],
  ]);
});

test("OH-38 malformed model emits nothing and keeps the baseline", async () => {
  const { calls, emit } = createModelSetup();
  for (const ctx of [
    null,
    { model: null },
    { model: "openai/gpt-a" },
    { model: { provider: "openai" } },
    { model: { provider: "openai", id: 7 } },
    { model: { provider: 1, id: "gpt-a" } },
  ])
    await emit("turn_start", TURN, ctx);
  assert.equal(calls.length, 0);
  await emit("turn_start", TURN, CTX_A);
  assert.deepEqual(calls, [
    ["m1", ms(M_A, undefined), CTX_A],
    ["m2", ms(M_A, undefined), CTX_A],
  ]);
});

test("OH-39 same provider and id in another object is not a change", async () => {
  const { calls, emit } = createModelSetup();
  await emit("turn_start", TURN, CTX_A);
  await emit("turn_start", TURN, CTX_A2);
  await emit("agent_start", START, CTX_A2);
  assert.deepEqual(calls.map(([id]) => id), ["m1", "m2", "s1"]);
});

test("OH-40 id change emits `model_select` with the previous model", async () => {
  const { calls, emit } = createModelSetup();
  await emit("turn_start", TURN, CTX_A);
  await emit("turn_start", TURN, CTX_B);
  assert.deepEqual(calls.slice(2), [
    ["m1", ms(M_B, M_A), CTX_B],
    ["m2", ms(M_B, M_A), CTX_B],
  ]);
  assert.equal(fieldOf(calls[2]![1], "model"), M_B);
  assert.equal(fieldOf(calls[2]![1], "previousModel"), M_A);
});

test("OH-41 provider change emits `model_select` with the previous model", async () => {
  const { calls, emit } = createModelSetup();
  await emit("turn_start", TURN, CTX_A);
  await emit("turn_start", TURN, CTX_C);
  assert.deepEqual(calls.slice(2), [
    ["m1", ms(M_C, M_A), CTX_C],
    ["m2", ms(M_C, M_A), CTX_C],
  ]);
});

test("OH-42 `previousModel` is the baseline object; an equal model does not replace it", async () => {
  const { calls, emit } = createModelSetup();
  await emit("turn_start", TURN, CTX_A);
  await emit("turn_start", TURN, CTX_A2);
  await emit("turn_start", TURN, CTX_B);
  assert.deepEqual(calls.map(([id]) => id), ["m1", "m2", "m1", "m2"]);
  assert.equal(fieldOf(calls[2]![1], "previousModel"), M_A);
});

test("OH-43 `session_start` sets the baseline and emits no `model_select`", async () => {
  const { calls, emit } = createModelSetup();
  await emit("session_start", { type: "session_start" }, CTX_A);
  await emit("agent_start", START, CTX_A);
  await emit("turn_start", TURN, CTX_B);
  assert.deepEqual(calls.map(([id]) => id), ["ss", "s1", "m1", "m2"]);
  assert.deepEqual(calls[2]![1], ms(M_B, M_A));
  assert.equal(fieldOf(calls[2]![1], "previousModel"), M_A);
});

test("OH-44 `session_start` without a model clears the baseline", async () => {
  const { calls, emit } = createModelSetup();
  await emit("turn_start", TURN, CTX_A);
  await emit("session_start", { type: "session_start" }, CTX);
  await emit("turn_start", TURN, CTX_A);
  assert.deepEqual(calls.map(([id]) => id), ["m1", "m2", "ss", "m1", "m2"]);
  assert.deepEqual(calls[3]![1], ms(M_A, undefined));
});

test("OH-45 `session_shutdown` clears the baseline and emits no `model_select`", async () => {
  const { calls, emit } = createModelSetup();
  await emit("turn_start", TURN, CTX_A);
  await emit("session_shutdown", { type: "session_shutdown" }, CTX_B);
  await emit("turn_start", TURN, CTX_A);
  assert.deepEqual(calls.map(([id]) => id), ["m1", "m2", "sd", "m1", "m2"]);
  assert.deepEqual(calls[3]![1], ms(M_A, undefined));
});

test("OH-46 `agent_start` that folding suppresses still samples", async () => {
  const { calls, emit } = createModelSetup();
  await emit("agent_start", START, CTX_A);
  await emit("agent_start", START, CTX_B);
  assert.deepEqual(calls.map(([id]) => id), ["m1", "m2", "s1", "m1", "m2"]);
  assert.deepEqual(calls[3]![1], ms(M_B, M_A));
});

test("OH-47 `model_select` alone samples at `agent_start` and `turn_start`", async () => {
  const { host, emit } = createFakeHost(true);
  const { calls, rec } = createRecorder();
  const a = adaptOmpExtensionApi(host as unknown as ExtensionAPI);
  onLoose(a, "model_select", rec("m1"));
  await emit("agent_start", START, CTX_A);
  await emit("agent_end", END, CTX_A);
  await emit("turn_start", TURN, CTX_B);
  assert.deepEqual(calls, [
    ["m1", ms(M_A, undefined), CTX_A],
    ["m1", ms(M_B, M_A), CTX_B],
  ]);
});

test("OH-48 `model_select` handler errors isolated; first rethrown", async () => {
  const { host, emit } = createFakeHost(true);
  const a = adaptOmpExtensionApi(host as unknown as ExtensionAPI);
  const log: string[] = [];
  const ERR_M = new Error("m1 boom");
  const ERR_S = new Error("s1 boom");
  onLoose(a, "model_select", async () => {
    log.push("m1");
    throw ERR_M;
  });
  onLoose(a, "model_select", async () => {
    log.push("m2");
  });
  a.on("agent_start", async () => {
    log.push("s1");
    throw ERR_S;
  });
  await assert.rejects(
    emit("agent_start", START, CTX_A),
    (error: unknown) => error === ERR_M,
  );
  assert.deepEqual(log, ["m1", "m2", "s1"]);
  await assert.rejects(
    emit("turn_start", TURN, CTX_B),
    (error: unknown) => error === ERR_M,
  );
  assert.deepEqual(log, ["m1", "m2", "s1", "m1", "m2"]);
  await emit("turn_start", TURN, CTX_B);
  assert.deepEqual(log, ["m1", "m2", "s1", "m1", "m2"]);
});

test("OH-49 Pi `turn_start` handler gets the unchanged host event beside sampling", async () => {
  const { host, emit } = createFakeHost(true);
  const { calls, rec } = createRecorder();
  const a = adaptOmpExtensionApi(host as unknown as ExtensionAPI);
  onLoose(a, "turn_start", rec("ts"));
  onLoose(a, "model_select", rec("m1"));
  await emit("turn_start", TURN, CTX_A);
  assert.deepEqual(calls, [
    ["ts", TURN, CTX_A],
    ["m1", ms(M_A, undefined), CTX_A],
  ]);
  assert.equal(calls[0]![1], TURN);
});

test("OH-50 rule 1: success synthesizes nothing and closes the chain", async () => {
  const { calls, emit } = createCompactionSetup();
  await emit("auto_compaction_start", ACS("overflow"), CTX);
  await emit("session_before_compact", BEFORE, CTX);
  await emit("auto_compaction_end", END_OK, CTX);
  assert.equal(calls.length, 0);
  await emit("auto_compaction_end", END_FAIL, CTX);
  assert.deepEqual(calls, [
    ["f1", failed("threshold", false, "Auto-compaction failed: boom"), CTX],
    ["f2", failed("threshold", false, "Auto-compaction failed: boom"), CTX],
  ]);
});

test("OH-51 rule 2: `willRetry` synthesizes nothing and closes the chain", async () => {
  const { calls, emit } = createCompactionSetup();
  await emit("auto_compaction_start", ACS("overflow", "shake"), CTX);
  await emit("auto_compaction_end", END_RETRY, CTX);
  assert.equal(calls.length, 0);
  await emit("auto_compaction_end", END_FAIL, CTX);
  assert.deepEqual(
    calls.map(([, event]) => fieldOf(event, "reason")),
    ["threshold", "threshold"],
  );
});

test("OH-52 rule 3: fallback keeps the chain open; a later success synthesizes nothing", async () => {
  const { calls, emit } = createCompactionSetup();
  await emit("auto_compaction_start", ACS("overflow", "handoff"), CTX);
  await emit("session_before_compact", BEFORE, CTX);
  await emit("auto_compaction_end", END_HANDOFF_FALLBACK, CTX);
  await emit("auto_compaction_start", ACS("overflow", "context-full"), CTX);
  await emit("session_before_compact", BEFORE, CTX);
  await emit("auto_compaction_end", END_OK, CTX);
  assert.equal(calls.length, 0);
  await emit("auto_compaction_end", END_FAIL, CTX);
  assert.deepEqual(
    calls.map(([, event]) => fieldOf(event, "reason")),
    ["threshold", "threshold"],
  );
});

test("OH-53 fallback chain ending in a final error synthesizes once", async () => {
  const { calls, emit } = createCompactionSetup();
  await emit("auto_compaction_start", ACS("overflow", "context-full"), CTX);
  await emit("session_before_compact", BEFORE, CTX);
  await emit("auto_compaction_end", END_FALLBACK, CTX);
  await emit("auto_compaction_start", ACS("overflow", "handoff"), CTX);
  await emit("session_before_compact", BEFORE, CTX);
  await emit("auto_compaction_end", END_FAIL_OVF, CTX);
  assert.deepEqual(calls, [
    [
      "f1",
      failed("overflow", false, "Context overflow recovery failed: boom"),
      CTX,
    ],
    [
      "f2",
      failed("overflow", false, "Context overflow recovery failed: boom"),
      CTX,
    ],
  ]);
});

test("OH-54 rule 3 wins over `skipped`: a skipped fallback end keeps the chain open", async () => {
  const { calls, emit } = createCompactionSetup();
  await emit("auto_compaction_start", ACS("threshold", "context-full"), CTX);
  await emit("session_before_compact", BEFORE, CTX);
  await emit("auto_compaction_end", END_NOREDUCE_NEXT, CTX);
  await emit("auto_compaction_start", ACS("threshold", "shake"), CTX);
  await emit("auto_compaction_end", END_SHAKE_FALLBACK, CTX);
  assert.equal(calls.length, 0);
  await emit("auto_compaction_start", ACS("threshold", "handoff"), CTX);
  await emit("auto_compaction_end", END_FAIL, CTX);
  assert.deepEqual(calls.map(([id]) => id), ["f1", "f2"]);
  assert.deepEqual(
    calls[0]![1],
    failed("threshold", false, "Auto-compaction failed: boom"),
  );
});

test("OH-55 before-compact seen in the first method, skipped in the last: cancelled", async () => {
  const { calls, emit } = createCompactionSetup();
  await emit("auto_compaction_start", ACS("threshold", "context-full"), CTX);
  await emit("session_before_compact", BEFORE, CTX);
  await emit("auto_compaction_end", END_NOREDUCE_NEXT, CTX);
  await emit("auto_compaction_start", ACS("threshold", "snapcompact"), CTX);
  await emit(
    "auto_compaction_end",
    { ...END_SKIP, action: "snapcompact" },
    CTX,
  );
  assert.deepEqual(calls, [
    ["f1", failed("threshold", true), CTX],
    ["f2", failed("threshold", true), CTX],
  ]);
  const failure = calls[0]![1];
  assert.equal(
    typeof failure === "object" &&
      failure !== null &&
      Object.hasOwn(failure, "errorMessage"),
    false,
  );
});

test("OH-56 rule 4: aborted end synthesizes `aborted: true` without `errorMessage`", async () => {
  const { calls, emit } = createCompactionSetup();
  await emit("auto_compaction_start", ACS("threshold"), CTX);
  await emit("session_before_compact", BEFORE, CTX);
  await emit("auto_compaction_end", END_ABORT, CTX);
  assert.deepEqual(calls, [
    ["f1", failed("threshold", true), CTX],
    ["f2", failed("threshold", true), CTX],
  ]);
  const failure = calls[0]![1];
  assert.equal(
    typeof failure === "object" &&
      failure !== null &&
      Object.hasOwn(failure, "errorMessage"),
    false,
  );
});

test("OH-57 rule 4: aborted end with `errorMessage` carries it", async () => {
  const { calls, emit } = createCompactionSetup();
  await emit("auto_compaction_start", ACS("overflow"), CTX);
  await emit("auto_compaction_end", END_ABORT_MSG, CTX);
  assert.deepEqual(calls, [
    ["f1", failed("overflow", true, "This operation was aborted"), CTX],
    ["f2", failed("overflow", true, "This operation was aborted"), CTX],
  ]);
});

test("OH-58 rule 5: skipped after before-compact synthesizes cancelled", async () => {
  const { calls, emit } = createCompactionSetup();
  await emit("auto_compaction_start", ACS("threshold"), CTX);
  await emit("session_before_compact", BEFORE, CTX);
  await emit("auto_compaction_end", END_SKIP, CTX);
  assert.deepEqual(calls, [
    ["f1", failed("threshold", true), CTX],
    ["f2", failed("threshold", true), CTX],
  ]);
});

test("OH-59 rule 5: skipped without before-compact synthesizes nothing and closes the chain", async () => {
  const { calls, emit } = createCompactionSetup();
  await emit("auto_compaction_start", ACS("overflow"), CTX);
  await emit("auto_compaction_end", END_SKIP, CTX);
  assert.equal(calls.length, 0);
  await emit("auto_compaction_end", END_FAIL, CTX);
  assert.deepEqual(
    calls.map(([, event]) => fieldOf(event, "reason")),
    ["threshold", "threshold"],
  );
});

test("OH-60 rule 5 wins over `errorMessage`: final no-reduction end is cancelled", async () => {
  const { calls, emit } = createCompactionSetup();
  await emit("auto_compaction_start", ACS("idle"), CTX);
  await emit("session_before_compact", BEFORE, CTX);
  await emit("auto_compaction_end", END_NOREDUCE_FINAL, CTX);
  assert.deepEqual(calls, [
    [
      "f1",
      failed("threshold", true, "context-full compaction would not reduce context."),
      CTX,
    ],
    [
      "f2",
      failed("threshold", true, "context-full compaction would not reduce context."),
      CTX,
    ],
  ]);
});

test("OH-61 rule 6: final error synthesizes a failure", async () => {
  const { calls, emit } = createCompactionSetup();
  await emit("auto_compaction_start", ACS("threshold"), CTX);
  await emit("auto_compaction_end", END_FAIL, CTX);
  assert.deepEqual(calls, [
    ["f1", failed("threshold", false, "Auto-compaction failed: boom"), CTX],
    ["f2", failed("threshold", false, "Auto-compaction failed: boom"), CTX],
  ]);
});

test("OH-62 rule 7: bare end synthesizes nothing and closes the chain", async () => {
  const { calls, emit } = createCompactionSetup();
  await emit("auto_compaction_start", ACS("overflow"), CTX);
  await emit("session_before_compact", BEFORE, CTX);
  await emit("auto_compaction_end", END_BARE, CTX);
  assert.equal(calls.length, 0);
  await emit("auto_compaction_end", END_FAIL, CTX);
  assert.deepEqual(
    calls.map(([, event]) => fieldOf(event, "reason")),
    ["threshold", "threshold"],
  );
});

test("OH-63 reason mapping for every omp reason and for no prior start", async () => {
  const { calls, emit } = createCompactionSetup();
  for (const reason of ["threshold", "overflow", "idle", "incomplete"]) {
    await emit("auto_compaction_start", ACS(reason), CTX);
    await emit("auto_compaction_end", END_FAIL, CTX);
  }
  await emit("auto_compaction_end", END_FAIL, CTX);
  assert.deepEqual(
    calls
      .filter(([id]) => id === "f1")
      .map(([, event]) => fieldOf(event, "reason")),
    ["threshold", "overflow", "threshold", "overflow", "threshold"],
  );
});

test("OH-64 `session_start` closes the chain", async () => {
  const { a, calls, emit, rec } = createCompactionSetup();
  a.on("session_start", rec("ss"));
  await emit("auto_compaction_start", ACS("overflow"), CTX);
  await emit("session_before_compact", BEFORE, CTX);
  await emit("session_start", { type: "session_start" }, CTX);
  await emit("auto_compaction_end", END_SKIP, CTX);
  await emit("auto_compaction_start", ACS("overflow"), CTX);
  await emit("session_start", { type: "session_start" }, CTX);
  await emit("auto_compaction_end", END_FAIL, CTX);
  assert.deepEqual(calls.map(([id]) => id), ["ss", "ss", "f1", "f2"]);
  assert.deepEqual(
    calls[2]![1],
    failed("threshold", false, "Auto-compaction failed: boom"),
  );
});

test("OH-65 `session_shutdown` closes the chain", async () => {
  const { a, calls, emit, rec } = createCompactionSetup();
  a.on("session_shutdown", rec("sd"));
  await emit("auto_compaction_start", ACS("overflow"), CTX);
  await emit("session_before_compact", BEFORE, CTX);
  await emit("session_shutdown", { type: "session_shutdown" }, CTX);
  await emit("auto_compaction_end", END_SKIP, CTX);
  await emit("auto_compaction_start", ACS("overflow"), CTX);
  await emit("session_shutdown", { type: "session_shutdown" }, CTX);
  await emit("auto_compaction_end", END_FAIL, CTX);
  assert.deepEqual(calls.map(([id]) => id), ["sd", "sd", "f1", "f2"]);
  assert.deepEqual(
    calls[2]![1],
    failed("threshold", false, "Auto-compaction failed: boom"),
  );
});

test("OH-66 before-compact outside a chain is not remembered", async () => {
  const { calls, emit } = createCompactionSetup();
  await emit("session_before_compact", BEFORE, CTX);
  await emit("auto_compaction_end", END_SKIP, CTX);
  await emit("session_before_compact", BEFORE, CTX);
  await emit("auto_compaction_start", ACS("threshold"), CTX);
  await emit("auto_compaction_end", END_SKIP, CTX);
  assert.equal(calls.length, 0);
  await emit("auto_compaction_start", ACS("overflow"), CTX);
  await emit("session_before_compact", BEFORE, CTX);
  await emit("auto_compaction_end", END_SKIP, CTX);
  assert.deepEqual(calls, [
    ["f1", failed("overflow", true), CTX],
    ["f2", failed("overflow", true), CTX],
  ]);
});

test("OH-67 `session_compact_failed` handler errors isolated; first rethrown", async () => {
  const { host, emit } = createFakeHost(true);
  const a = adaptOmpExtensionApi(host as unknown as ExtensionAPI);
  const log: Array<[string, unknown, unknown]> = [];
  const ERR_F1 = new Error("f1 boom");
  const ERR_F3 = new Error("f3 boom");
  onLoose(a, "session_compact_failed", async (event, ctx) => {
    log.push(["f1", event, ctx]);
    throw ERR_F1;
  });
  onLoose(a, "session_compact_failed", async (event, ctx) => {
    log.push(["f2", event, ctx]);
  });
  onLoose(a, "session_compact_failed", async (event, ctx) => {
    log.push(["f3", event, ctx]);
    throw ERR_F3;
  });
  await emit("auto_compaction_start", ACS("overflow"), CTX);
  await assert.rejects(
    emit("auto_compaction_end", END_FAIL_OVF, CTX),
    (error: unknown) => error === ERR_F1,
  );
  assert.deepEqual(log.map(([id]) => id), ["f1", "f2", "f3"]);
  assert.equal(log[1]![2], CTX);
  assert.deepEqual(
    log[1]![1],
    failed("overflow", false, "Context overflow recovery failed: boom"),
  );
});

test("OH-68 `ui_prompt_start` / `ui_prompt_end` never synthesized", async () => {
  const { host, emit, registered } = createFakeHost(true);
  const { calls, rec } = createRecorder();
  const a = adaptOmpExtensionApi(host as unknown as ExtensionAPI);
  const us = rec("us");
  const ue = rec("ue");
  onLoose(a, "ui_prompt_start", us);
  onLoose(a, "ui_prompt_end", ue);
  a.on("agent_start", rec("s1"));
  a.on("agent_end", rec("e1"));
  a.on("session_start", rec("ss"));
  a.on("session_shutdown", rec("sd"));
  onLoose(a, "model_select", rec("m1"));
  onLoose(a, "session_compact_failed", rec("f1"));
  await emit("session_start", { type: "session_start" }, CTX_A);
  await emit("agent_start", START, CTX_A);
  await emit("turn_start", TURN, CTX_B);
  await emit("auto_compaction_start", ACS("threshold"), CTX_B);
  await emit("session_before_compact", BEFORE, CTX_B);
  await emit("auto_compaction_end", END_ABORT, CTX_B);
  await emit("agent_end", END, CTX_B);
  await emit("session_shutdown", { type: "session_shutdown" }, CTX_B);
  assert.equal(calls.some(([id]) => id === "us" || id === "ue"), false);
  assert.deepEqual(
    registered.filter(
      ([name]) => name === "ui_prompt_start" || name === "ui_prompt_end",
    ),
    [
      ["ui_prompt_start", us],
      ["ui_prompt_end", ue],
    ],
  );
});

test("OH-69 Pi `session_before_compact` and `auto_compaction_end` handlers get the unchanged events beside synthesis", async () => {
  const { host, emit } = createFakeHost(true);
  const { calls, rec } = createRecorder();
  const a = adaptOmpExtensionApi(host as unknown as ExtensionAPI);
  onLoose(a, "session_before_compact", rec("pb"));
  onLoose(a, "auto_compaction_end", rec("pe"));
  onLoose(a, "session_compact_failed", rec("f1"));
  await emit("auto_compaction_start", ACS("threshold"), CTX);
  await emit("session_before_compact", BEFORE, CTX);
  await emit("auto_compaction_end", END_ABORT, CTX);
  assert.deepEqual(calls, [
    ["pb", BEFORE, CTX],
    ["pe", END_ABORT, CTX],
    ["f1", failed("threshold", true), CTX],
  ]);
  assert.equal(calls[0]![1], BEFORE);
  assert.equal(calls[1]![1], END_ABORT);
});
