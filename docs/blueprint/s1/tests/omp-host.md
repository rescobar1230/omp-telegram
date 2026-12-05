# Test table: seam `omp-host`

**Existing tests contradicted:** none. `lib/omp-host.ts` is new, and no as-built test fake carries `arktype` or `zod` (`sequence.md` §Seam `omp-host`: brownfield notes). Unit 01 removes or rewrites no existing test.

- Rows `OH-01`–`OH-26` live in `tests/omp-host.test.ts`. They import `adaptOmpExtensionApi`, `isOmpExtensionApi`, `isTerminalOmpAgentEnd` from `../lib/omp-host.ts`.
- Rows `OH-27`–`OH-28` are appended to `tests/index.test.ts`. They load the composition root through the `../index.ts` default export.
- Each row is one `test()` whose name starts with the row id and a space (`conventions.md` §Tests).
- Source abbreviations: `stub:<line>` is `interfaces/lib/omp-host.ts:<line>`. `S<n>` is Spec rescobar1230/omp-telegram#1 user story `<n>`. `fixture` is `tests/fixtures/omp-19.4.0-extension-events.json`. `base:` resolves against `f1720b88cadd1e5e6230523973aade7954212bfa`. `omp:` resolves against the host reference tarball `package/src/` named in `index.md`.

## Shared test fixtures (literal, defined once in `tests/omp-host.test.ts`)

Recording fake host, as `conventions.md` §Tests prescribes (`on` keeps a list, as omp does: `omp: extensibility/extensions/loader.ts:245-249`):

```ts
type Handler = (event: unknown, ctx: unknown) => unknown;
function createFakeHost(omp: boolean) {
  const registered: Array<[string, Handler]> = [];
  const registerTool = () => {};
  const host: Record<string, unknown> = {
    on(event: string, handler: Handler) { registered.push([event, handler]); },
    registerTool,
    ...(omp ? { arktype: {}, zod: {} } : {}),
  };
  // Awaits every host handler registered for `event`, in registration order; a rejection propagates.
  async function emit(event: string, payload: unknown, ctx: unknown) {
    for (const [name, handler] of registered) if (name === event) await handler(payload, ctx);
  }
  return { host, registered, emit, registerTool };
}
```

Recording Pi handlers: `calls: Array<[string, unknown, unknown]> = []` and `rec = (id) => async (event, ctx) => { calls.push([id, event, ctx]); }`.

Literal values used below:

- `CTX = { id: "ctx-1" }`
- `START = { type: "agent_start" }`
- `END = { type: "agent_end", messages: [] }` (terminal)
- `END_CONT = { type: "agent_end", messages: [], willContinue: true }`
- `END_ASYNC = { type: "agent_end", messages: [], awaitingAsyncWork: true }`
- `END_BOTH = { type: "agent_end", messages: [], willContinue: true, awaitingAsyncWork: true }`
- `SETTLED = { type: "agent_settled" }`
- **Run setup R:** `{ host, emit } = createFakeHost(true)`; `a = adaptOmpExtensionApi(host)`; then, in this order: `a.on("agent_start", rec("s1"))`, `a.on("agent_start", rec("s2"))`, `a.on("agent_end", rec("e1"))`, `a.on("agent_settled", rec("t1"))`, `a.on("agent_end", rec("e2"))`, `a.on("agent_settled", rec("t2"))`.

"Same object" below means `===` identity; "equal" means `assert.deepEqual`.

## Rows

| Id | Title | Input (literal) | Expected (literal) | Source | Stories |
| --- | --- | --- | --- | --- | --- |
| OH-01 | detection: Pi shape | `isOmpExtensionApi(createFakeHost(false).host)` | `false` | stub:20-21 ("Pi's ExtensionAPI has neither") | 38 |
| OH-02 | detection: omp shape | `isOmpExtensionApi(createFakeHost(true).host)` | `true` | stub:20-21; omp: `extensibility/extensions/loader.ts:214-215` (`readonly arktype = type; readonly zod = zod;`) | 1, 39 |
| OH-03 | detection: only one of the two members | (a) `isOmpExtensionApi({ on() {}, arktype: {} })`; (b) `isOmpExtensionApi({ on() {}, zod: {} })` | (a) `false`; (b) `false` | stub:20 ("both `arktype` and `zod` are present") | 38 |
| OH-04 | detection: `undefined` values | (a) `isOmpExtensionApi({ on() {}, arktype: undefined, zod: {} })`; (b) `isOmpExtensionApi({ on() {}, arktype: {}, zod: undefined })`; (c) `isOmpExtensionApi({ on() {}, arktype: undefined, zod: undefined })` | (a) `false`; (b) `false`; (c) `false` | stub:21 ("neither is `undefined`") | 38 |
| OH-05 | detection: inherited members | `isOmpExtensionApi(Object.create({ arktype: {}, zod: {} }))` | `true` | stub:20 ("present (own or inherited)") | 1, 39 |
| OH-06 | terminal: no flags | `isTerminalOmpAgentEnd(END)` | `true` | stub:28 | 1, 7 |
| OH-07 | terminal: `willContinue` | `isTerminalOmpAgentEnd(END_CONT)` | `false` | stub:28; omp: `extensibility/shared-events.ts:255-260` | 2 |
| OH-08 | terminal: `awaitingAsyncWork`, and both flags | (a) `isTerminalOmpAgentEnd(END_ASYNC)`; (b) `isTerminalOmpAgentEnd(END_BOTH)` | (a) `false`; (b) `false` | stub:28; omp: `extensibility/shared-events.ts:261-266` | 3 |
| OH-09 | terminal: explicit `false` | (a) `isTerminalOmpAgentEnd({ type: "agent_end", messages: [], willContinue: false })`; (b) `isTerminalOmpAgentEnd({ type: "agent_end", messages: [], awaitingAsyncWork: false })`; (c) `isTerminalOmpAgentEnd({ type: "agent_end", messages: [], willContinue: false, awaitingAsyncWork: false })` | (a) `true`; (b) `true`; (c) `true` | stub:28 ("neither … is `true`") | 1, 7 |
| OH-10 | Pi passthrough identity | `{ host } = createFakeHost(false)`; `adaptOmpExtensionApi(host)` | Returns the same object as `host` (`=== host`). | stub:35 | 38 |
| OH-11 | omp wrapper: prototype, non-Proxy, host unchanged, `on` returns `undefined` | `{ host, registerTool } = createFakeHost(true)`; `before = Object.getOwnPropertyNames(host).map((k) => [k, host[k]])`; `a = adaptOmpExtensionApi(host)`; `r1 = a.on("agent_start", rec("s1"))`; `r2 = a.on("session_start", rec("ss"))`; `r3 = a.on("turn_end", rec("te"))` | `a !== host`; `Object.getPrototypeOf(a) === host`; `util.types.isProxy(a) === false`; `a.registerTool === registerTool`; `a.arktype === host.arktype`; `a.zod === host.zod`; `r1`, `r2`, `r3` are each `undefined`; `Object.getOwnPropertyNames(host).map((k) => [k, host[k]])` equals `before` with each value the same object as before. | stub:37-39; conventions.md:18 (non-Proxy, never mutated) | 39 |
| OH-12 | registration: run events register one host `agent_start` and one host `agent_end`, never `agent_settled` | Run setup R (six run-event registrations), then `a.on("agent_start", rec("s3"))` and `a.on("agent_end", rec("e3"))` | `registered.filter(([n]) => n === "agent_start").length === 1`; `registered.filter(([n]) => n === "agent_end").length === 1`; `registered.filter(([n]) => n === "agent_settled").length === 0`; `registered.length === 2`. | stub:41-43 | 7 |
| OH-13 | registration: `agent_settled` first still installs both host handlers | `{ host, registered } = createFakeHost(true)`; `a = adaptOmpExtensionApi(host)`; `a.on("agent_settled", rec("t1"))` | `registered.map(([n]) => n).sort()` equals `["agent_end", "agent_start"]`. | stub:41-43 ("the first time any of these names is passed to `on`") | 7 |
| OH-14 | registration: other event passes through with the same handler | `{ host, registered } = createFakeHost(true)`; `a = adaptOmpExtensionApi(host)`; `h = rec("te")`; `a.on("turn_end", h)` | `registered.length === 1`; `registered[0][0] === "turn_end"`; `registered[0][1] === h`. | stub:64 | 39 |
| OH-15 | folding: first `agent_start` forwarded | Run setup R; `await emit("agent_start", START, CTX)` | `calls` equals `[["s1", START, CTX], ["s2", START, CTX]]`; in each entry the event is the same object as `START` and the ctx is the same object as `CTX`. | stub:45-46 | 1, 7 |
| OH-16 | folding: `agent_start` while open suppressed | Run setup R; `await emit("agent_start", START, CTX)`; `await emit("agent_start", { type: "agent_start" }, CTX)` | `calls.map(([id]) => id)` equals `["s1", "s2"]`. | stub:47 | 7 |
| OH-17 | folding: non-terminal `agent_end` suppressed, run stays open | Run setup R; `await emit("agent_start", START, CTX)`; `await emit("agent_end", END_CONT, CTX)`; `await emit("agent_end", END_ASYNC, CTX)`; `await emit("agent_end", END_BOTH, CTX)`; `await emit("agent_start", START, CTX)` | `calls.map(([id]) => id)` equals `["s1", "s2"]` (no end or settled handler ran; the last start found the run still open). | stub:47-49 | 2, 3, 7 |
| OH-18 | folding: terminal `agent_end` forwards end then settled, in registration order, each awaited | Run setup R, except `e1` is `async (event, ctx) => { await new Promise((r) => setTimeout(r, 20)); calls.push(["e1", event, ctx]); }`; `await emit("agent_start", START, CTX)`; `await emit("agent_end", END, CTX)` | `calls` equals `[["s1", START, CTX], ["s2", START, CTX], ["e1", END, CTX], ["e2", END, CTX], ["t1", SETTLED, CTX], ["t2", SETTLED, CTX]]`; the `e1`/`e2` events are the same object as `END`; every ctx is the same object as `CTX`. | stub:50-54 | 1, 7 |
| OH-19 | folding: terminal `agent_end` while closed still forwards | Run setup R; `await emit("agent_end", END, CTX)` (no prior `agent_start`) | `calls` equals `[["e1", END, CTX], ["e2", END, CTX], ["t1", SETTLED, CTX], ["t2", SETTLED, CTX]]`. | stub:53 ("whether the run was open or closed") | 1, 7 |
| OH-20 | folding: `agent_start` after terminal end forwarded again | Run setup R; `await emit("agent_start", START, CTX)`; `await emit("agent_end", END, CTX)`; `await emit("agent_start", START, CTX)` | `calls.map(([id]) => id)` equals `["s1", "s2", "e1", "e2", "t1", "t2", "s1", "s2"]`. | stub:45-46, stub:50 ("close the run") | 7 |
| OH-21 | `session_start`: default reason, explicit reason unchanged | `{ host, emit } = createFakeHost(true)`; `a = adaptOmpExtensionApi(host)`; `a.on("session_start", rec("ss"))`; `E1 = { type: "session_start" }`; `E2 = { type: "session_start", reason: 5 }`; `E3 = { type: "session_start", reason: "reload" }`; `await emit("session_start", E1, CTX)`; `await emit("session_start", E2, CTX)`; `await emit("session_start", E3, CTX)` | `calls.map(([, e]) => e)` equals `[{ type: "session_start", reason: "startup" }, { type: "session_start", reason: "startup" }, { type: "session_start", reason: "reload" }]`; `calls[2][1] === E3`; every `calls[i][2] === CTX`. | stub:56-61; omp: `extensibility/shared-events.ts:35-37` (`session_start` has no fields) | 26 |
| OH-22 | `session_shutdown`: default reason, explicit reason unchanged | `{ host, emit } = createFakeHost(true)`; `a = adaptOmpExtensionApi(host)`; `a.on("session_shutdown", rec("sd"))`; `E1 = { type: "session_shutdown" }`; `E2 = { type: "session_shutdown", reason: null }`; `E3 = { type: "session_shutdown", reason: "resume" }`; emit `E1`, `E2`, `E3` in order with `CTX` | `calls.map(([, e]) => e)` equals `[{ type: "session_shutdown", reason: "quit" }, { type: "session_shutdown", reason: "quit" }, { type: "session_shutdown", reason: "resume" }]`; `calls[2][1] === E3`; every `calls[i][2] === CTX`. | stub:56-63; omp: `extensibility/shared-events.ts:122-124` (`session_shutdown` has no fields) | 27 |
| OH-23 | run state closed by `session_start` and by `session_shutdown` | Run setup R, then `a.on("session_start", rec("ss"))`, `a.on("session_shutdown", rec("sd"))`; emit with `CTX`, in order: `agent_start` `START`; `session_start` `{ type: "session_start" }`; `agent_start` `START`; `session_shutdown` `{ type: "session_shutdown" }`; `agent_start` `START` | `calls.map(([id]) => id)` equals `["s1", "s2", "ss", "s1", "s2", "sd", "s1", "s2"]`. | stub:57-58 ("The wrapper sets the run state to closed"), stub:62-63, stub:45-46 | 7, 26, 27 |
| OH-24 | handler error isolation: later handlers run, first error rethrown | `{ host, emit } = createFakeHost(true)`; `a = adaptOmpExtensionApi(host)`; `ERR_S = new Error("s1 boom")`; `ERR_E1 = new Error("e1 boom")`; `ERR_E3 = new Error("e3 boom")`; register in order: `a.on("agent_start", async () => { calls.push(["s1"]); throw ERR_S; })`, `a.on("agent_start", rec("s2"))`, `a.on("agent_end", async () => { calls.push(["e1"]); throw ERR_E1; })`, `a.on("agent_end", rec("e2"))`, `a.on("agent_end", async () => { calls.push(["e3"]); throw ERR_E3; })`, `a.on("agent_settled", rec("t1"))`; then (a) `emit("agent_start", START, CTX)`; (b) `emit("agent_start", START, CTX)`; (c) `emit("agent_end", END, CTX)` | (a) rejects with the same object as `ERR_S` (message `"s1 boom"`); (b) resolves; (c) rejects with the same object as `ERR_E1` (message `"e1 boom"`); `calls.map(([id]) => id)` equals `["s1", "s2", "e1", "e2", "e3", "t1"]` ((b) ran no handler: the run opened before (a)'s handlers ran). | stub:54-55; stub:45 ("open the run, then every … handler runs"); conventions.md:22 (errors propagate to the host as rejections) | 7 |
| OH-25 | every other fixture event passes through unchanged | `names = JSON.parse(readFileSync("tests/fixtures/omp-19.4.0-extension-events.json", "utf8")).events.filter((n) => !["agent_start", "agent_end", "session_start", "session_shutdown"].includes(n))`; `{ host, registered } = createFakeHost(true)`; `a = adaptOmpExtensionApi(host)`; `handlers = names.map((n) => rec(n))`; `names.forEach((n, i) => a.on(n, handlers[i]))` | `names.length === 43`; `registered.length === 43`; for every `i`, `registered[i][0] === names[i]` and `registered[i][1] === handlers[i]`. (The fixture holds 47 names. `agent_settled` is not among them: omp 19.4.0 declares no such event. The four excluded names are the translated names the fixture holds.) | stub:64; fixture | 39 |
| OH-26 | import boundary: types only, from `./pi.ts` only | `source = readFileSync("lib/omp-host.ts", "utf8")`; `specifiers` = every capture of `/from\s+["']([^"']+)["']/g`, `/import\s+["']([^"']+)["']/g`, `/import\s*\(\s*["']([^"']+)["']/g` over `source` (the parser at `base: tests/invariants.test.ts:1049-1061`); `statements = source.match(/^[ \t]*(?:import\|export)\b[^;]*\bfrom\s+["'][^"']+["']/gm) ?? []` | `specifiers` equals `["./pi.ts"]`; `statements.length === 1` and `statements[0]` starts with `import type `; `/\brequire\s*\(/.test(source) === false`; `/process\.(?:execPath\|argv\|versions)/.test(source) === false`. | S39; stub:7 (the only import is `import type { ExtensionAPI } from "./pi.ts";`); conventions.md:12, conventions.md:17; prior art for the parser: `base: tests/invariants.test.ts:1122-1135`; statements regex amended by `index.md` Amendment A2 | 39 |
| OH-27 | composition root under an omp-shaped fake | In `tests/index.test.ts`: a fake like `createIndexApiHarness` (`base: tests/index.test.ts:27-50`) except `on: (event, handler) => { registered.push([event, handler]); }` keeps a list, and the api also has `arktype: {}` and `zod: {}`; `telegramExtension(api)` | `registered.map(([n]) => n).filter((n) => n !== "resources_discover").sort()` equals `["agent_end", "agent_start", "before_agent_start", "input", "message_end", "message_start", "message_update", "model_select", "session_before_compact", "session_compact", "session_compact_failed", "session_shutdown", "session_start", "tool_execution_end", "tool_execution_start", "tool_execution_update", "turn_end", "ui_prompt_end", "ui_prompt_start"]` (19 names, each exactly once; no `agent_settled`). | stub:41-43 (one host `agent_start`, one host `agent_end`, never `agent_settled`); stub:56-57 (no session handler of the adapter's own); stub:64 (other names once each); base name set: `base: tests/index.test.ts:87-108` | 1, 7, 26, 27 |
| OH-28 | composition root under a Pi-shaped fake keeps the base list (characterization) | In `tests/index.test.ts`: the same list-keeping fake as OH-27 but without `arktype` and `zod`; `telegramExtension(api)` | `registered.map(([n]) => n).filter((n) => n !== "resources_discover")` equals, in order, `["input", "session_start", "session_shutdown", "session_before_compact", "session_compact", "session_compact_failed", "before_agent_start", "model_select", "agent_start", "turn_end", "tool_execution_start", "tool_execution_update", "tool_execution_end", "message_start", "message_update", "message_end", "ui_prompt_start", "ui_prompt_end", "agent_end", "agent_settled"]` (20 entries, so no name registered twice). | `base: tests/index.test.ts:85-109`; as-built output of the same list-keeping fake at the base commit, run during drafting, matches it exactly | 38 |

## Story coverage

| Story | Rows |
| --- | --- |
| 1 | OH-02, OH-05, OH-06, OH-09, OH-15, OH-18, OH-19, OH-27 |
| 2 | OH-07, OH-17 |
| 3 | OH-08, OH-17 |
| 7 | OH-06, OH-09, OH-12, OH-13, OH-15–OH-20, OH-23, OH-24, OH-27 |
| 26 | OH-21, OH-23, OH-27 |
| 27 | OH-22, OH-23, OH-27 |
| 38 | OH-01, OH-03, OH-04, OH-10, OH-28 |
| 39 | OH-02, OH-05, OH-11, OH-14, OH-25, OH-26 |
