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
