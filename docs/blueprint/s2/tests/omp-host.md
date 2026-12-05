# Test table: seam `omp-host`

**Existing tests contradicted:** `OH-27` (`base: tests/index.test.ts:167-196`). Its sorted host-registration list holds `model_select` and `session_compact_failed`, which the adapter no longer registers on the host (stub:65-71). Unit 01 removes `OH-27`; `OH-30` re-expresses it (S9, S17). Every other Slice 1 row (`OH-01`–`OH-26`, `OH-28`) stays unchanged and green.

- Rows `OH-29` and `OH-31`–`OH-69` are appended, in id order, to `tests/omp-host.test.ts`. They import `adaptOmpExtensionApi` from `../lib/omp-host.ts`, as the Slice 1 rows there do.
- Row `OH-30` is appended to `tests/index.test.ts`, after `OH-28`. It loads the composition root through the `../index.ts` default export and uses `createIndexListApiHarness` (`base: tests/index.test.ts:141-165`).
- Each row is one `test()` whose name starts with the row id and a space (`conventions.md` §Tests).
- Source abbreviations: `stub:<line>` is `interfaces/lib/omp-host.ts:<line>` in this Slice. `S<n>` is Spec rescobar1230/omp-telegram#1 user story `<n>`; `S:<heading>` is its Implementation Decisions bullet of that name. `base:` resolves against `f6046c2dcd283411333a4c44b7013e6aa3899c81`. `omp:` resolves against the host reference tarball `package/src/` named in `index.md`. `pi:` resolves against `node_modules/@earendil-works/pi-coding-agent/dist/core/extensions/types.d.ts`.

## Shared test fixtures (literal, defined once in `tests/omp-host.test.ts`)

Reused unchanged from the base file (`base: tests/omp-host.test.ts:20-81`): `Handler`, `createFakeHost(omp)` (returns `{ host, registered, emit, registerTool }`), `CTX = { id: "ctx-1" }`, `START = { type: "agent_start" }`, `END = { type: "agent_end", messages: [] }`, `createRecorder()` (returns `{ calls, rec }`, where `rec(id)` pushes `[id, event, ctx]`).

New, defined once after the last Slice 1 row:

```ts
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
```

Model literals (shape: `pi: 840-847` `ModelSelectEvent`; a ctx carries `model` as omp's live getter returns it, `omp: extensibility/extensions/runner.ts:2132-2134`):

- `M_A = { provider: "openai", id: "gpt-a" }`
- `M_A2 = { provider: "openai", id: "gpt-a", name: "GPT A copy" }` (same model as `M_A`, another object)
- `M_B = { provider: "openai", id: "gpt-b" }` (id change)
- `M_C = { provider: "anthropic", id: "gpt-a" }` (provider change)
- `CTX_A = { id: "ctx-a", model: M_A }`, `CTX_A2 = { id: "ctx-a2", model: M_A2 }`, `CTX_B = { id: "ctx-b", model: M_B }`, `CTX_C = { id: "ctx-c", model: M_C }`
- `TURN = { type: "turn_start", turnIndex: 0, timestamp: 1 }` (`omp: extensibility/shared-events.ts:270-274`)
- `ms(model, previousModel) = { type: "model_select", model, previousModel, source: "set" }`

Compaction literals (shapes: `omp: extensibility/shared-events.ts:284-304`; `result` shape: `omp: modes/rpc/wire/rpc-wire.generated.ts:595-603`; messages verbatim from `omp: session/session-maintenance.ts`):

- `ACS(reason, action = "context-full") = { type: "auto_compaction_start", reason, action }` (`:5817`)
- `BEFORE = { type: "session_before_compact" }`
- `ACE = { type: "auto_compaction_end", result: undefined, aborted: false, willRetry: false }`
- `END_OK = { ...ACE, action: "context-full", result: { summary: "s", firstKeptEntryId: "e-1", tokensBefore: 1000 } }` (success, `:6626-6650`)
- `END_RETRY = { ...ACE, action: "shake", willRetry: true, skipped: false }` (shake success, `:7015-7025`)
- `END_FALLBACK = { ...ACE, action: "context-full", errorMessage: "Context overflow recovery failed: boom; trying the next preferred compaction method." }` (`:6667-6668`, `:6684`)
- `END_HANDOFF_FALLBACK = { ...ACE, action: "handoff", errorMessage: "Auto-handoff returned no document; trying the next preferred compaction method." }` (`:6123`)
- `END_NOREDUCE_NEXT = { ...ACE, action: "context-full", skipped: false, errorMessage: "context-full compaction would not reduce context; trying the next preferred compaction method." }` (`:6597`, `:6607`)
- `END_NOREDUCE_FINAL = { ...ACE, action: "context-full", skipped: true, errorMessage: "context-full compaction would not reduce context." }` (`:6598`, `:6607`)
- `END_SHAKE_FALLBACK = { ...ACE, action: "shake", skipped: true, errorMessage: "Auto-shake found nothing eligible to drop; trying the next preferred compaction method." }` (`:7000`, `:7008`)
- `END_ABORT = { ...ACE, action: "context-full", aborted: true }` (`:6651-6663`)
- `END_ABORT_MSG = { ...ACE, action: "context-full", aborted: true, errorMessage: "This operation was aborted" }` (rollover catch, `:2300-2310`)
- `END_SKIP = { ...ACE, action: "context-full", skipped: true }` (no model, `:5868-5881`)
- `END_FAIL = { ...ACE, action: "context-full", errorMessage: "Auto-compaction failed: boom" }` (final error, `:6671`, `:6694-6703`)
- `END_FAIL_OVF = { ...ACE, action: "handoff", errorMessage: "Context overflow recovery failed: boom" }` (`:6668`)
- `END_BARE = { ...ACE, action: "context-full" }` (no flag, no message, no result; stub:121)
- `failed(reason, aborted, errorMessage?) = { type: "session_compact_failed", reason, aborted, willRetry: false, fromExtension: false }`, plus `errorMessage` only when the third argument is given (`pi: 595-607` `SessionCompactFailedEvent`; stub:122-127)

Setups:

- **Setup M:** `{ host, registered, emit } = createFakeHost(true)`; `{ calls, rec } = createRecorder()`; `a = adaptOmpExtensionApi(host)`; in order: `onLoose(a, "model_select", rec("m1"))`, `onLoose(a, "model_select", rec("m2"))`, `a.on("agent_start", rec("s1"))`, `a.on("session_start", rec("ss"))`, `a.on("session_shutdown", rec("sd"))`.
- **Setup C:** `{ host, registered, emit } = createFakeHost(true)`; `{ calls, rec } = createRecorder()`; `a = adaptOmpExtensionApi(host)`; in order: `onLoose(a, "session_compact_failed", rec("f1"))`, `onLoose(a, "session_compact_failed", rec("f2"))`.

"Same object" means `===` identity; "equals" means `assert.deepEqual`. "Has no own `errorMessage`" means `Object.hasOwn(event, "errorMessage") === false`.

## Rows

| Id | Title | Input (literal) | Expected (literal) | Source | Stories |
| --- | --- | --- | --- | --- | --- |
| OH-29 | class-instance host keeps its receiver for the Slice 1 registrations (regression pin) | `host = new FakeOmpHost()`; `a = adaptOmpExtensionApi(host)`; in order: `a.on("agent_start", rec("s1"))`, `a.on("agent_settled", rec("t1"))`, `a.on("session_start", rec("ss"))`, `a.on("session_shutdown", rec("sd"))`, `onLoose(a, "turn_end", rec("te"))` | No call throws; `host.registered.map(([n]) => n)` equals `["agent_start", "agent_end", "session_start", "session_shutdown", "turn_end"]`. | stub:59; stub:62-64; stub:72-76; Slice 1 fix `52fdc99` | 39 |
| OH-30 | composition root under an omp-shaped fake registers the Slice 2 adapter handlers (replaces `OH-27`) | In `tests/index.test.ts`: `harness = createIndexListApiHarness(true)`; `telegramExtension(harness.api)` | `harness.registered.map(([n]) => n).filter((n) => n !== "resources_discover").sort()` equals `["agent_end", "agent_start", "auto_compaction_end", "auto_compaction_start", "before_agent_start", "input", "message_end", "message_start", "message_update", "session_before_compact", "session_before_compact", "session_compact", "session_shutdown", "session_start", "tool_execution_end", "tool_execution_start", "tool_execution_update", "turn_end", "turn_start", "ui_prompt_end", "ui_prompt_start"]` (21 names). Derived from the `OH-27` list (`base: tests/index.test.ts:175-195`): `model_select` and `session_compact_failed` removed (stub:67, stub:71); `turn_start` added (stub:67); `auto_compaction_start`, `auto_compaction_end` and a second `session_before_compact` (the adapter's, beside the bridge's pass-through) added (stub:68-71, stub:74-76). | `base: tests/index.test.ts:167-196`; stub:65-76 | 9, 17, 40 |
| OH-31 | class-instance host receives the Slice 2 adapter registrations | `host = new FakeOmpHost()`; `a = adaptOmpExtensionApi(host)`; `onLoose(a, "model_select", rec("m1"))`; `onLoose(a, "session_compact_failed", rec("f1"))` | No call throws; `host.registered.map(([n]) => n).sort()` equals `["agent_end", "agent_start", "auto_compaction_end", "auto_compaction_start", "session_before_compact", "turn_start"]`. | stub:59; stub:65-71 | 9, 17 |
| OH-32 | `model_select` registers the run pair and `turn_start`, never `model_select` | `{ host, registered, emit } = createFakeHost(true)`; `a = adaptOmpExtensionApi(host)`; `onLoose(a, "model_select", rec("m1"))`; `await emit("model_select", ms(M_A, undefined), CTX_A)` | `registered.map(([n]) => n).sort()` equals `["agent_end", "agent_start", "turn_start"]`; `calls.length === 0`. | stub:65-67 | 9 |
| OH-33 | run pair and `turn_start` registered once in any order | (a) `a1` over `createFakeHost(true)`: `a1.on("agent_start", rec("s1"))`, `a1.on("agent_end", rec("e1"))`, `onLoose(a1, "model_select", rec("m1"))`, `onLoose(a1, "model_select", rec("m2"))`, `a1.on("agent_settled", rec("t1"))`; (b) `a2` over a fresh `createFakeHost(true)`: `onLoose(a2, "model_select", rec("m1"))`, `a2.on("agent_start", rec("s1"))`, `a2.on("agent_settled", rec("t1"))`, `onLoose(a2, "model_select", rec("m2"))` | (a) and (b): `registered.map(([n]) => n).sort()` equals `["agent_end", "agent_start", "turn_start"]`. | stub:62-67 ("never a second pair") | 9, 11 |
| OH-34 | `session_compact_failed` registers three handlers once, never itself | `{ host, registered, emit } = createFakeHost(true)`; `a = adaptOmpExtensionApi(host)`; `onLoose(a, "session_compact_failed", rec("f1"))`; `onLoose(a, "session_compact_failed", rec("f2"))`; `h = registered.find(([n]) => n === "session_before_compact")[1]`; `r = await h(BEFORE, CTX)`; `await emit("session_compact_failed", failed("threshold", false, "x"), CTX)` | `registered.map(([n]) => n).sort()` equals `["auto_compaction_end", "auto_compaction_start", "session_before_compact"]`; `r === undefined`; `calls.length === 0`. | stub:68-71 | 17, 19 |
| OH-35 | Pi `turn_start`, `auto_compaction_*`, `session_before_compact`, `ui_prompt_*` pass through | `{ host, registered } = createFakeHost(true)`; `a = adaptOmpExtensionApi(host)`; `names = ["turn_start", "auto_compaction_start", "auto_compaction_end", "session_before_compact", "ui_prompt_start", "ui_prompt_end"]`; `handlers = names.map((n) => rec(n))`; `names.forEach((n, i) => onLoose(a, n, handlers[i]))`; then `onLoose(a, "model_select", rec("m1"))`; `onLoose(a, "session_compact_failed", rec("f1"))` | `registered.length === 12`; for every `i < 6`, `registered[i][0] === names[i]` and `registered[i][1] === handlers[i]`; each of `handlers` appears in `registered` exactly once; no entry is named `model_select`, `session_compact_failed` or `agent_settled`. | stub:74-76; stub:65-71 | 9, 17, 40 |
| OH-36 | first `agent_start` with a model: `model_select` first, then `agent_start` | Setup M; `await emit("agent_start", START, CTX_A)` | `calls` equals `[["m1", ms(M_A, undefined), CTX_A], ["m2", ms(M_A, undefined), CTX_A], ["s1", START, CTX_A]]`; `calls[0][1].model === M_A`; `calls[1][1].model === M_A`; `calls[0][2] === CTX_A`; `calls[2][1] === START`. | stub:94-101; pi: 840-847 | 9 |
| OH-37 | ctx without a model emits nothing and keeps the baseline | Setup M; emit `agent_start` `START` with `CTX`; `turn_start` `TURN` with `CTX`; `turn_start` `TURN` with `CTX_A` | After the first two: `calls.map(([id]) => id)` equals `["s1"]`. After the third: `calls.slice(1)` equals `[["m1", ms(M_A, undefined), CTX_A], ["m2", ms(M_A, undefined), CTX_A]]`. | stub:91-92; stub:99-100 | 9, 11 |
| OH-38 | malformed model emits nothing and keeps the baseline | Setup M; emit `turn_start` `TURN` with each ctx in order: `null`, `{ model: null }`, `{ model: "openai/gpt-a" }`, `{ model: { provider: "openai" } }`, `{ model: { provider: "openai", id: 7 } }`, `{ model: { provider: 1, id: "gpt-a" } }`; then `turn_start` `TURN` with `CTX_A` | After the six: `calls.length === 0`. After `CTX_A`: `calls` equals `[["m1", ms(M_A, undefined), CTX_A], ["m2", ms(M_A, undefined), CTX_A]]` (`previousModel` is `undefined`: the baseline stayed none). | stub:91-92; stub:99-100 | 9, 11 |
| OH-39 | same provider and id in another object is not a change | Setup M; emit `turn_start` `TURN` with `CTX_A`; `turn_start` `TURN` with `CTX_A2`; `agent_start` `START` with `CTX_A2` | `calls.map(([id]) => id)` equals `["m1", "m2", "s1"]`. | stub:92-93; S:`model_select` synthesis | 11 |
| OH-40 | id change emits `model_select` with the previous model | Setup M; emit `turn_start` `TURN` with `CTX_A`, then with `CTX_B` | `calls.slice(2)` equals `[["m1", ms(M_B, M_A), CTX_B], ["m2", ms(M_B, M_A), CTX_B]]`; `calls[2][1].model === M_B`; `calls[2][1].previousModel === M_A`. | stub:94-99 | 9, 10 |
| OH-41 | provider change emits `model_select` with the previous model | Setup M; emit `turn_start` `TURN` with `CTX_A`, then with `CTX_C` | `calls.slice(2)` equals `[["m1", ms(M_C, M_A), CTX_C], ["m2", ms(M_C, M_A), CTX_C]]`. | stub:92-99 | 9, 10 |
| OH-42 | `previousModel` is the baseline object; an equal model does not replace it | Setup M; emit `turn_start` `TURN` with `CTX_A`, `CTX_A2`, `CTX_B` in order | `calls.map(([id]) => id)` equals `["m1", "m2", "m1", "m2"]`; `calls[2][1].previousModel === M_A` (not `M_A2`). | stub:94-100 | 10, 11 |
| OH-43 | `session_start` sets the baseline and emits no `model_select` | Setup M; emit `session_start` `{ type: "session_start" }` with `CTX_A`; `agent_start` `START` with `CTX_A`; `turn_start` `TURN` with `CTX_B` | `calls.map(([id]) => id)` equals `["ss", "s1", "m1", "m2"]`; `calls[2][1]` equals `ms(M_B, M_A)`; `calls[2][1].previousModel === M_A`. | stub:102-103 | 10, 11 |
| OH-44 | `session_start` without a model clears the baseline | Setup M; emit `turn_start` `TURN` with `CTX_A`; `session_start` `{ type: "session_start" }` with `CTX`; `turn_start` `TURN` with `CTX_A` | `calls.map(([id]) => id)` equals `["m1", "m2", "ss", "m1", "m2"]`; `calls[3][1]` equals `ms(M_A, undefined)`. | stub:102 ("else none") | 10 |
| OH-45 | `session_shutdown` clears the baseline and emits no `model_select` | Setup M; emit `turn_start` `TURN` with `CTX_A`; `session_shutdown` `{ type: "session_shutdown" }` with `CTX_B`; `turn_start` `TURN` with `CTX_A` | `calls.map(([id]) => id)` equals `["m1", "m2", "sd", "m1", "m2"]`; `calls[3][1]` equals `ms(M_A, undefined)`. | stub:102-103 | 10 |
| OH-46 | `agent_start` that folding suppresses still samples | Setup M; emit `agent_start` `START` with `CTX_A`, then `agent_start` `START` with `CTX_B` (run still open) | `calls.map(([id]) => id)` equals `["m1", "m2", "s1", "m1", "m2"]`; `calls[3][1]` equals `ms(M_B, M_A)`. | stub:94 ("every one, run open or closed"); stub:80-82 | 9, 10 |
| OH-47 | `model_select` alone samples at `agent_start` and `turn_start` | `{ host, emit } = createFakeHost(true)`; `a = adaptOmpExtensionApi(host)`; `onLoose(a, "model_select", rec("m1"))`; emit `agent_start` `START` with `CTX_A`; `agent_end` `END` with `CTX_A`; `turn_start` `TURN` with `CTX_B` | `calls` equals `[["m1", ms(M_A, undefined), CTX_A], ["m1", ms(M_B, M_A), CTX_B]]`. | stub:65-67; stub:94-100 | 9, 10 |
| OH-48 | `model_select` handler errors isolated; first rethrown | `{ host, emit } = createFakeHost(true)`; `a = adaptOmpExtensionApi(host)`; `ERR_M = new Error("m1 boom")`; `ERR_S = new Error("s1 boom")`; in order: `onLoose(a, "model_select", async () => { log.push("m1"); throw ERR_M; })`, `onLoose(a, "model_select", async () => { log.push("m2"); })`, `a.on("agent_start", async () => { log.push("s1"); throw ERR_S; })`; then (a) `emit("agent_start", START, CTX_A)`; (b) `emit("turn_start", TURN, CTX_B)`; (c) `emit("turn_start", TURN, CTX_B)` | (a) rejects with the same object as `ERR_M`; `log` equals `["m1", "m2", "s1"]`. (b) rejects with the same object as `ERR_M`; `log` equals `["m1", "m2", "s1", "m1", "m2"]`. (c) resolves; `log` unchanged (the baseline moved to `M_B` in (b)). | stub:139-141; stub:94-101 | 9 |
| OH-49 | Pi `turn_start` handler gets the unchanged host event beside sampling | `{ host, emit } = createFakeHost(true)`; `a = adaptOmpExtensionApi(host)`; `onLoose(a, "turn_start", rec("ts"))`; `onLoose(a, "model_select", rec("m1"))`; `await emit("turn_start", TURN, CTX_A)` | `calls` equals `[["ts", TURN, CTX_A], ["m1", ms(M_A, undefined), CTX_A]]`; `calls[0][1] === TURN`. | stub:74-76; stub:94-100 | 9 |
| OH-50 | rule 1: success synthesizes nothing and closes the chain | Setup C; emit `auto_compaction_start` `ACS("overflow")`; `session_before_compact` `BEFORE`; `auto_compaction_end` `END_OK`; then `auto_compaction_end` `END_FAIL` (all with `CTX`) | After `END_OK`: `calls.length === 0`. After `END_FAIL`: `calls` equals `[["f1", failed("threshold", false, "Auto-compaction failed: boom"), CTX], ["f2", failed("threshold", false, "Auto-compaction failed: boom"), CTX]]` (reason `threshold`: the chain closed, so the overflow reason is gone). | stub:112-114; stub:126-127 | 19, 20 |
| OH-51 | rule 2: `willRetry` synthesizes nothing and closes the chain | Setup C; emit `auto_compaction_start` `ACS("overflow", "shake")`; `auto_compaction_end` `END_RETRY`; then `auto_compaction_end` `END_FAIL` | After `END_RETRY`: `calls.length === 0`. After `END_FAIL`: `calls.map(([, e]) => e.reason)` equals `["threshold", "threshold"]`. | stub:112-115; omp: `session/session-maintenance.ts:7015-7025` | 20 |
| OH-52 | rule 3: fallback keeps the chain open; a later success synthesizes nothing | Setup C; emit `ACS("overflow", "handoff")`; `BEFORE`; `END_HANDOFF_FALLBACK`; `ACS("overflow", "context-full")`; `BEFORE`; `END_OK`; then `END_FAIL` | After `END_OK`: `calls.length === 0`. After `END_FAIL`: `calls.map(([, e]) => e.reason)` equals `["threshold", "threshold"]` (the success closed the chain). | stub:116-117; omp: `session/session-maintenance.ts:6115-6130` | 20 |
| OH-53 | fallback chain ending in a final error synthesizes once | Setup C; emit `ACS("overflow", "context-full")`; `BEFORE`; `END_FALLBACK`; `ACS("overflow", "handoff")`; `BEFORE`; `END_FAIL_OVF` | `calls` equals `[["f1", failed("overflow", false, "Context overflow recovery failed: boom"), CTX], ["f2", failed("overflow", false, "Context overflow recovery failed: boom"), CTX]]`. | stub:116-117; stub:120; stub:122-127; omp: `session/session-maintenance.ts:6672-6703` | 17, 20, 21 |
| OH-54 | rule 3 wins over `skipped`: a skipped fallback end keeps the chain open | Setup C; emit `ACS("threshold", "context-full")`; `BEFORE`; `END_NOREDUCE_NEXT`; `ACS("threshold", "shake")`; `END_SHAKE_FALLBACK`; then `ACS("threshold", "handoff")`; `END_FAIL` | After `END_SHAKE_FALLBACK`: `calls.length === 0`. After `END_FAIL`: `calls.map(([id]) => id)` equals `["f1", "f2"]`; `calls[0][1]` equals `failed("threshold", false, "Auto-compaction failed: boom")`. | stub:112-117 (rule 3 before rule 5); omp: `session/session-maintenance.ts:6997-7013` | 19, 20 |
| OH-55 | before-compact seen in the first method, skipped in the last: cancelled | Setup C; emit `ACS("threshold", "context-full")`; `BEFORE`; `END_NOREDUCE_NEXT`; `ACS("threshold", "snapcompact")`; `auto_compaction_end` `{ ...END_SKIP, action: "snapcompact" }` | `calls` equals `[["f1", failed("threshold", true), CTX], ["f2", failed("threshold", true), CTX]]`; `calls[0][1]` has no own `errorMessage`. | stub:107-109 ("keeps `beforeSeen`"); stub:119; stub:125 | 18, 19, 21 |
| OH-56 | rule 4: aborted end synthesizes `aborted: true` without `errorMessage` | Setup C; emit `ACS("threshold")`; `BEFORE`; `END_ABORT` | `calls` equals `[["f1", failed("threshold", true), CTX], ["f2", failed("threshold", true), CTX]]`; `calls[0][1]` has no own `errorMessage`. | stub:118; stub:122-125; omp: `session/session-maintenance.ts:6651-6663` | 18, 21 |
| OH-57 | rule 4: aborted end with `errorMessage` carries it | Setup C; emit `ACS("overflow")`; `END_ABORT_MSG` | `calls` equals `[["f1", failed("overflow", true, "This operation was aborted"), CTX], ["f2", failed("overflow", true, "This operation was aborted"), CTX]]`. | stub:118; stub:125; omp: `session/session-maintenance.ts:2300-2310` | 18 |
| OH-58 | rule 5: skipped after before-compact synthesizes cancelled | Setup C; emit `ACS("threshold")`; `BEFORE`; `END_SKIP` | `calls` equals `[["f1", failed("threshold", true), CTX], ["f2", failed("threshold", true), CTX]]`. | stub:110; stub:119 | 18, 19, 21 |
| OH-59 | rule 5: skipped without before-compact synthesizes nothing and closes the chain | Setup C; emit `ACS("overflow")`; `END_SKIP`; then `END_FAIL` | After `END_SKIP`: `calls.length === 0`. After `END_FAIL`: `calls.map(([, e]) => e.reason)` equals `["threshold", "threshold"]`. | stub:119; stub:112-113; omp: `session/session-maintenance.ts:5868-5881` | 19 |
| OH-60 | rule 5 wins over `errorMessage`: final no-reduction end is cancelled | Setup C; emit `ACS("idle")`; `BEFORE`; `END_NOREDUCE_FINAL` | `calls` equals `[["f1", failed("threshold", true, "context-full compaction would not reduce context."), CTX], ["f2", failed("threshold", true, "context-full compaction would not reduce context."), CTX]]`. | stub:119-120 (rule 5 before rule 6); stub:125-127; omp: `session/session-maintenance.ts:6598`, `:6607` | 19, 21 |
| OH-61 | rule 6: final error synthesizes a failure | Setup C; emit `ACS("threshold")`; `END_FAIL` | `calls` equals `[["f1", failed("threshold", false, "Auto-compaction failed: boom"), CTX], ["f2", failed("threshold", false, "Auto-compaction failed: boom"), CTX]]`. | stub:120; stub:122-127; omp: `session/session-maintenance.ts:6694-6703` | 17, 21 |
| OH-62 | rule 7: bare end synthesizes nothing and closes the chain | Setup C; emit `ACS("overflow")`; `BEFORE`; `END_BARE`; then `END_FAIL` | After `END_BARE`: `calls.length === 0`. After `END_FAIL`: `calls.map(([, e]) => e.reason)` equals `["threshold", "threshold"]`. | stub:112-113; stub:121 | 19 |
| OH-63 | reason mapping for every omp reason and for no prior start | Setup C; for `r` of `["threshold", "overflow", "idle", "incomplete"]`: emit `ACS(r)`, then `END_FAIL`; then `END_FAIL` once more with no start | `calls.filter(([id]) => id === "f1").map(([, e]) => e.reason)` equals `["threshold", "overflow", "threshold", "overflow", "threshold"]`. | stub:113; stub:125-127; omp: `extensibility/shared-events.ts:290`; pi: 598 | 17 |
| OH-64 | `session_start` closes the chain | Setup C, then `a.on("session_start", rec("ss"))`; emit `ACS("overflow")`; `BEFORE`; `session_start` `{ type: "session_start" }`; `END_SKIP`; `ACS("overflow")`; `session_start` `{ type: "session_start" }`; `END_FAIL` | `calls.map(([id]) => id)` equals `["ss", "ss", "f1", "f2"]`; `calls[2][1]` equals `failed("threshold", false, "Auto-compaction failed: boom")`. | stub:128; stub:131-132 | 19, 21 |
| OH-65 | `session_shutdown` closes the chain | Setup C, then `a.on("session_shutdown", rec("sd"))`; emit `ACS("overflow")`; `BEFORE`; `session_shutdown` `{ type: "session_shutdown" }`; `END_SKIP`; `ACS("overflow")`; `session_shutdown` `{ type: "session_shutdown" }`; `END_FAIL` | `calls.map(([id]) => id)` equals `["sd", "sd", "f1", "f2"]`; `calls[2][1]` equals `failed("threshold", false, "Auto-compaction failed: boom")`. | stub:128; stub:136-137 | 19, 21 |
| OH-66 | before-compact outside a chain is not remembered | Setup C; emit `BEFORE`; `END_SKIP`; `BEFORE`; `ACS("threshold")`; `END_SKIP`; then `ACS("overflow")`; `BEFORE`; `END_SKIP` | After the first five: `calls.length === 0`. After the last three: `calls` equals `[["f1", failed("overflow", true), CTX], ["f2", failed("overflow", true), CTX]]`. | stub:107-108 ("`beforeSeen = false`"); stub:110-111 | 19, 22 |
| OH-67 | `session_compact_failed` handler errors isolated; first rethrown | `{ host, emit } = createFakeHost(true)`; `a = adaptOmpExtensionApi(host)`; `ERR_F1 = new Error("f1 boom")`; `ERR_F3 = new Error("f3 boom")`; in order: `onLoose(a, "session_compact_failed", async (e, c) => { log.push(["f1", e, c]); throw ERR_F1; })`, `onLoose(a, "session_compact_failed", async (e, c) => { log.push(["f2", e, c]); })`, `onLoose(a, "session_compact_failed", async (e, c) => { log.push(["f3", e, c]); throw ERR_F3; })`; emit `ACS("overflow")`; then `emit("auto_compaction_end", END_FAIL_OVF, CTX)` | The second emit rejects with the same object as `ERR_F1`; `log.map(([id]) => id)` equals `["f1", "f2", "f3"]`; `log[1][2] === CTX`; `log[1][1]` equals `failed("overflow", false, "Context overflow recovery failed: boom")`. | stub:122-123; stub:139-141 | 17 |
| OH-68 | `ui_prompt_start` / `ui_prompt_end` never synthesized | `{ host, emit, registered } = createFakeHost(true)`; `a = adaptOmpExtensionApi(host)`; `us = rec("us")`; `ue = rec("ue")`; in order: `onLoose(a, "ui_prompt_start", us)`, `onLoose(a, "ui_prompt_end", ue)`, `a.on("agent_start", rec("s1"))`, `a.on("agent_end", rec("e1"))`, `a.on("session_start", rec("ss"))`, `a.on("session_shutdown", rec("sd"))`, `onLoose(a, "model_select", rec("m1"))`, `onLoose(a, "session_compact_failed", rec("f1"))`; emit in order: `session_start` `{ type: "session_start" }` with `CTX_A`; `agent_start` `START` with `CTX_A`; `turn_start` `TURN` with `CTX_B`; `ACS("threshold")`, `BEFORE`, `END_ABORT` with `CTX_B`; `agent_end` `END` with `CTX_B`; `session_shutdown` `{ type: "session_shutdown" }` with `CTX_B` | No `calls` entry has id `"us"` or `"ue"`; `registered.filter(([n]) => n === "ui_prompt_start" \|\| n === "ui_prompt_end")` equals `[["ui_prompt_start", us], ["ui_prompt_end", ue]]` with the same handler objects. | S40; S:UI prompt events; stub:76-77; omp: no `ui_prompt` match in `package/src` | 40 |
| OH-69 | Pi `session_before_compact` and `auto_compaction_end` handlers get the unchanged events beside synthesis | `{ host, emit } = createFakeHost(true)`; `a = adaptOmpExtensionApi(host)`; in order: `onLoose(a, "session_before_compact", rec("pb"))`, `onLoose(a, "auto_compaction_end", rec("pe"))`, `onLoose(a, "session_compact_failed", rec("f1"))`; emit `ACS("threshold")`; `BEFORE`; `END_ABORT` (all with `CTX`) | `calls` equals `[["pb", BEFORE, CTX], ["pe", END_ABORT, CTX], ["f1", failed("threshold", true), CTX]]`; `calls[0][1] === BEFORE`; `calls[1][1] === END_ABORT`. | stub:74-76; stub:110-111 ("Pi `session_before_compact` registrations are separate"); stub:118 | 18, 21 |

`OH-27` is removed by Unit 01 (`base: tests/index.test.ts:167-196`); `OH-30` replaces it.

## Passes at red state

Observed on 2026-12-05 in a scratch copy of the draft scaffold (base `f6046c2` plus this Slice's stub, Node 22.19.0): every row above written as a `node:test` test, then `tests/omp-host.test.ts` and `tests/index.test.ts` run with the single-file command (`materials.md` §Commands). All Slice 1 rows (`OH-01`–`OH-26`, `OH-28`) and the other `tests/index.test.ts` tests stayed `ok`.

| Id | Observed | Reason |
| --- | --- | --- |
| OH-29 | `ok` | Regression pin: the code on `main` already registers run, session and pass-through names with `api` as receiver (Slice 1 fix `52fdc99`). |
| OH-68 | `ok` | Contract outcome the base code already meets: it never synthesizes `ui_prompt_*` and passes both names through (`base: lib/omp-host.ts:183`). Kept as a pin that the Slice 2 synthesis adds no `ui_prompt_*` events (S40). |

Every other new row (`OH-30`, `OH-31`–`OH-67`, `OH-69`) was `not ok` with an assertion failure (`OH-48`: missing expected rejection).

## Story coverage

| Story | Rows |
| --- | --- |
| 9 | OH-30, OH-31, OH-32, OH-33, OH-35, OH-36, OH-37, OH-38, OH-40, OH-41, OH-46, OH-47, OH-48, OH-49 |
| 10 | OH-40, OH-41, OH-42, OH-43, OH-44, OH-45, OH-46, OH-47 |
| 11 | OH-33, OH-37, OH-38, OH-39, OH-42, OH-43 |
| 12 | none at this seam: the in-flight switch never reads `model_select` (`survey/model-compaction.md` §A2); `A-14` in `tests/acceptance.md` pins it end to end |
| 17 | OH-30, OH-31, OH-34, OH-35, OH-53, OH-61, OH-63, OH-67 |
| 18 | OH-55, OH-56, OH-57, OH-58, OH-69 |
| 19 | OH-34, OH-50, OH-54, OH-55, OH-58, OH-59, OH-60, OH-62, OH-64, OH-65, OH-66 |
| 20 | OH-50, OH-51, OH-52, OH-53, OH-54 |
| 21 | OH-53, OH-55, OH-56, OH-58, OH-60, OH-61, OH-64, OH-65, OH-69 |
| 40 | OH-30, OH-35, OH-68 |
