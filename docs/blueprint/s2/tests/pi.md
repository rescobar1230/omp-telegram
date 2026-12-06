# Test table: seam `pi`

**Existing tests contradicted:** none. `Pi context helpers expose model, idle, pending-message, and compact adapters` (base: `tests/pi.test.ts:530-556`) passes a `compact` that calls `onComplete` synchronously and returns `undefined`. The contract keeps that outcome: one `onComplete`, nothing more for a non-thenable return (stub:404-406, 416-417). The test stays unchanged and green; it was `ok` in the red-state run below. Unit 01 removes or rewrites no existing test.

- Rows `PC-01`–`PC-20` are appended, in id order, to the end of `tests/pi.test.ts`. They use the `compactExtensionContext`, `ExtensionContext`, `assert`, and `test` imports already in that file (base: `tests/pi.test.ts:7-8,12-28`). No import is added.
- Each row is one `test()` whose name starts with the row id and a space (`conventions.md` §Tests).
- Every fake ctx is a literal object cast through `unknown` to `ExtensionContext`, as the base test does (`conventions.md` §Tests).
- Source abbreviations: `stub:<line>` is `interfaces/lib/pi.ts:<line>` (the `compactExtensionContext` docstring is stub:393-424, the signature stub:425-428). `S<n>` is Spec rescobar1230/omp-telegram#1 user story `<n>`. `base:` resolves against `f6046c2dcd283411333a4c44b7013e6aa3899c81`. `omp:` resolves against the host reference tarball `package/src/` named in `index.md`. `pi:` is `node_modules/@earendil-works/pi-coding-agent/dist/core/extensions/types.d.ts`; `pi-js:` is `.../dist/core/agent-session.js`.

## Host facts the rows model

- Pi: `compact(options?: CompactOptions): void`, "Trigger compaction without awaiting completion" (`pi: 249-250`). `CompactOptions` is `{ customInstructions?, onComplete?(result), onError?(error) }` (`pi: 204-208`). Pi's implementation returns `undefined` and calls one callback later, from a detached async block (`pi-js: 2733-2744`).
- omp: `compact(instructionsOrOptions?: string | CompactOptions): Promise<void>` (`omp: extensibility/extensions/types.ts:854-855`). `CompactOptions` adds `mode` and `signal` (`omp: extensibility/extensions/types.ts:554-563`). The ctx method awaits `session.compact` with no catch (`omp: extensibility/extensions/compact-handler.ts:15-23`).
- omp throws "Compaction already in progress" and other early errors before `onError` can run (`omp: session/session-maintenance.ts:1379-1384,1446`). On a late failure it calls `onError` and then rethrows (`omp: session/session-maintenance.ts:1900-1901`).

## Shared test fixtures (literal, defined once in `tests/pi.test.ts`, above `PC-01`)

`createCompactContext` records each options object the adapter passes to `ctx.compact` and returns what the row's host function returns. `nextTurn` yields one `setImmediate` turn, after every pending microtask and the process's `unhandledRejection` dispatch.

**No-unhandled-rejection check (deterministic).** `collectUnhandledRejections(run)` adds a `process.on("unhandledRejection")` listener, runs `run`, awaits one `nextTurn()`, then removes the listener in `finally` and returns every reason it saw. Node dispatches `unhandledRejection` after the microtask queue drains and before the `setImmediate` callback runs, so a dropped host rejection is either handled or recorded by then. Rows that use it expect `[]`. The listener also stops Node's default crash, so a failing row reports through `assert` and leaves the rest of the file running.

```ts
type CompactCallbacks = NonNullable<Parameters<ExtensionContext["compact"]>[0]>;
type CompactEvent = ["complete", unknown] | ["error", Error];

const COMPACT_RESULT = {
  summary: "kept",
  firstKeptEntryId: "entry-1",
  tokensBefore: 1000,
};
const COMPACT_ERROR = new Error("Compaction already in progress");
const LATE_ERROR = new Error("late host error");

function createCompactRecorder(extra: Record<string, unknown> = {}) {
  const events: CompactEvent[] = [];
  const callbacks = {
    ...extra,
    onComplete: (result: unknown) => {
      events.push(["complete", result]);
    },
    onError: (error: Error) => {
      events.push(["error", error]);
    },
  } as unknown as CompactCallbacks;
  return { events, callbacks };
}

function createCompactContext(compact: (options: CompactCallbacks) => unknown) {
  const calls: CompactCallbacks[] = [];
  const ctx = {
    compact: (options: CompactCallbacks) => {
      calls.push(options);
      return compact(options);
    },
  } as unknown as ExtensionContext;
  return { ctx, calls };
}

function nextTurn(): Promise<void> {
  const { promise, resolve } = Promise.withResolvers<void>();
  setImmediate(resolve);
  return promise;
}

// Records every unhandled rejection raised while `run` executes and during one
// following setImmediate turn; the listener is removed before returning.
async function collectUnhandledRejections(
  run: () => void | Promise<void>,
): Promise<unknown[]> {
  const reasons: unknown[] = [];
  const listener = (reason: unknown) => {
    reasons.push(reason);
  };
  process.on("unhandledRejection", listener);
  try {
    await run();
    await nextTurn();
  } finally {
    process.off("unhandledRejection", listener);
  }
  return reasons;
}
```

Notation in the table: `rec = createCompactRecorder()`; `c = createCompactContext(fn)`; `call` is `compactExtensionContext(c.ctx, rec.callbacks)`; `U(call)` is `await collectUnhandledRejections(() => { call; })`. `events` is `rec.events`. "Fulfils" and "rejects" mean `fn` is an `async` function, so `ctx.compact` returns a `Promise` as omp's does. Each Expected cell is checked with `assert.equal` on `events.length`, on `events[i][0]`, and on `events[i][1]` by identity (`===`), unless the cell says otherwise.

## Rows

| Id | Title | Input (literal) | Expected (literal) | Source | Stories |
| --- | --- | --- | --- | --- | --- |
| PC-01 | Pi shape: synchronous `onComplete` | `fn = (o) => { o.onComplete?.(COMPACT_RESULT); return undefined; }`; `call` | `events` is `[["complete", COMPACT_RESULT]]` | stub:401-402, 416-417; `pi: 206, 249-250`; base: `lib/pi.ts:393-398` (characterization) | 38 |
| PC-02 | Pi shape: synchronous `onError` | `fn = (o) => { o.onError?.(COMPACT_ERROR); return undefined; }`; `call` | `events` is `[["error", COMPACT_ERROR]]` | stub:401-402, 416-417; `pi: 207, 249-250`; base: `lib/pi.ts:393-398` (characterization) | 38 |
| PC-03 | Pi shape: deferred `onComplete` after an `undefined` return | `fn = (o) => { setImmediate(() => o.onComplete?.(COMPACT_RESULT)); return undefined; }`; `call`; check; `await nextTurn()` twice; check | first check: `events` is `[]`; second: `[["complete", COMPACT_RESULT]]` | stub:404-406, 416-417; `pi-js: 2733-2744` (Pi calls the callback later and returns `undefined`); base: `lib/pi.ts:393-398` (characterization) | 38 |
| PC-04 | omp shape: fulfils after `onComplete` | `fn = async (o) => { o.onComplete?.(COMPACT_RESULT); }`; `unhandled = U(call)` | `events` is `[["complete", COMPACT_RESULT]]`; `unhandled` is `[]` | stub:415; `omp: extensibility/extensions/types.ts:854-855` | 22 |
| PC-05 | omp shape: fulfils after `onError` | `fn = async (o) => { o.onError?.(COMPACT_ERROR); }`; `unhandled = U(call)` | `events` is `[["error", COMPACT_ERROR]]`; `unhandled` is `[]` | stub:415 | 22 |
| PC-06 | omp shape: fulfils with no callback | `fn = async () => {}`; `call`; `await nextTurn()` | `events.length` is `1`; `events[0][0]` is `"error"`; `events[0][1] instanceof Error`; `events[0][1].message` is `"Compaction did not run."` | stub:413-414 | 22 |
| PC-07 | omp shape: rejects after `onError` | `fn = async (o) => { o.onError?.(COMPACT_ERROR); throw COMPACT_ERROR; }`; `unhandled = U(call)` | `events` is `[["error", COMPACT_ERROR]]` (`onError` once); `unhandled` is `[]` | stub:404-406, 411-412; `omp: session/session-maintenance.ts:1900-1901` (`onError` then rethrow); `omp: extensibility/extensions/compact-handler.ts:15-23` (no catch) | 22 |
| PC-08 | omp shape: rejects before any callback | `fn = async () => { throw COMPACT_ERROR; }`; `unhandled = U(call)` | `events` is `[["error", COMPACT_ERROR]]`, same object; `unhandled` is `[]` | stub:409-410; `omp: session/session-maintenance.ts:1379-1384,1446` (throws before `onError` can run) | 22 |
| PC-09 | omp shape: rejects after `onComplete` | `fn = async (o) => { o.onComplete?.(COMPACT_RESULT); throw COMPACT_ERROR; }`; `unhandled = U(call)` | `events` is `[["complete", COMPACT_RESULT]]`; `unhandled` is `[]` | stub:404-406, 411-412 | 22 |
| PC-10 | host calls `onComplete` twice | `second = { summary: "second" }`; `fn = (o) => { o.onComplete?.(COMPACT_RESULT); o.onComplete?.(second); return undefined; }`; `call` | `events` is `[["complete", COMPACT_RESULT]]` | stub:404-406 (first wins) | 22 |
| PC-11 | host calls `onError` twice | `fn = (o) => { o.onError?.(COMPACT_ERROR); o.onError?.(LATE_ERROR); return undefined; }`; `call` | `events` is `[["error", COMPACT_ERROR]]` | stub:404-406 | 22 |
| PC-12 | host calls `onComplete` then `onError` | `fn = (o) => { o.onComplete?.(COMPACT_RESULT); o.onError?.(COMPACT_ERROR); return undefined; }`; `call` | `events` is `[["complete", COMPACT_RESULT]]` | stub:404-406 | 22 |
| PC-13 | host calls `onError` then `onComplete` | `fn = (o) => { o.onError?.(COMPACT_ERROR); o.onComplete?.(COMPACT_RESULT); return undefined; }`; `call` | `events` is `[["error", COMPACT_ERROR]]` | stub:404-406 | 22 |
| PC-14 | late `onComplete` after a no-callback fulfilment | `fn = async () => {}`; `call`; `await nextTurn()`; `c.calls[0].onComplete?.(COMPACT_RESULT)` | `events.length` is `1`; `events[0][0]` is `"error"`; `events[0][1].message` is `"Compaction did not run."` | stub:404-406, 413-414 (later host calls are ignored) | 22 |
| PC-15 | late `onError` after a rejection settled the caller | `fn = async () => { throw COMPACT_ERROR; }`; `unhandled = U(call)`; `c.calls[0].onError?.(LATE_ERROR)` | `events` is `[["error", COMPACT_ERROR]]`; `unhandled` is `[]` | stub:404-406, 409-410 | 22 |
| PC-16 | synchronous throw from `ctx.compact` | `fn = () => { throw COMPACT_ERROR; }`; `assert.throws(() => call, (e) => e === COMPACT_ERROR)`; `await nextTurn()` | the throw reaches the caller as the same object; `events` is `[]` | stub:421-422; base: `lib/pi.ts:393-398` (characterization) | 22, 38 |
| PC-17 | other own fields reach `ctx.compact` | `signal = new AbortController().signal`; `rec = createCompactRecorder({ customInstructions: "keep open todos", mode: "snapcompact", signal })`; `fn = () => undefined`; `call`; `o = c.calls[0]` | `o.customInstructions` is `"keep open todos"`; `o.mode` is `"snapcompact"`; `o.signal === signal`; `typeof o.onComplete` and `typeof o.onError` are `"function"` | stub:399-401; `pi: 205`; `omp: extensibility/extensions/types.ts:554-563` (`mode`, `signal`) | 22, 38 |
| PC-18 | `ctx.compact` called exactly once | (a) Pi: `fn = (o) => { o.onComplete?.(COMPACT_RESULT); return undefined; }`; (b) omp: `fn = async (o) => { o.onComplete?.(COMPACT_RESULT); }`; `call` each with a fresh recorder; `await nextTurn()` | (a) `c.calls.length` is `1`; (b) `c.calls.length` is `1` | stub:399 | 22, 38 |
| PC-19 | omp shape: return value | `fn = async (o) => { o.onComplete?.(COMPACT_RESULT); }`; `returned: unknown = call`; `await nextTurn()` | `returned` is `undefined` | stub:419, 425-428; `pi: 249-250` (`void`) | 22 |
| PC-20 | Pi shape: return value | `fn = (o) => { o.onComplete?.(COMPACT_RESULT); return undefined; }`; `returned: unknown = call` | `returned` is `undefined` | stub:419; `pi: 249-250`; base: `lib/pi.ts:393-398` (characterization) | 38 |

`COMPACT_RESULT` is passed to `onComplete` as `COMPACT_RESULT as never`, because the fixture is not a full `CompactionResult`; the adapter only passes it through (stub:401-402).

## Row classes (`sequence.md` §Seam `pi`: brownfield notes)

| Class | Rows |
| --- | --- |
| non-thenable return with each callback | PC-01, PC-02, PC-03 |
| thenable fulfils after `onComplete`, after `onError`, with no callback | PC-04, PC-05, PC-06 |
| thenable rejects after `onError` (no unhandled rejection, `onError` once) | PC-07 (also PC-09, after `onComplete`) |
| thenable rejects before any callback (same error object) | PC-08 |
| host calls a callback twice, or calls both (first wins) | PC-10, PC-11, PC-12, PC-13 |
| late callback after settlement | PC-14, PC-15 |
| synchronous throw | PC-16 |
| other own fields of `callbacks` reach `ctx.compact` | PC-17 |
| `ctx.compact` called exactly once | PC-18 |
| return value `undefined` | PC-19, PC-20 |

## Red-state run

Observed on a scratch copy of the base commit with the stub at `lib/pi.ts` and these rows appended to `tests/pi.test.ts`, run with `node --experimental-strip-types --import ./tests/fixtures/canonical-tmpdir.ts --test --test-reporter=tap tests/pi.test.ts` (Node 22.19.0): `# tests 79`, `# pass 68`, `# fail 11`. Every one of the 59 base tests is `ok`, including base: `tests/pi.test.ts:530-556`. `npx tsc --noEmit` reports no error with the rows in place.

| Id | Observed |
| --- | --- |
| PC-01 | ok |
| PC-02 | ok |
| PC-03 | ok |
| PC-04 | ok |
| PC-05 | ok |
| PC-06 | not ok |
| PC-07 | not ok |
| PC-08 | not ok |
| PC-09 | not ok |
| PC-10 | not ok |
| PC-11 | not ok |
| PC-12 | not ok |
| PC-13 | not ok |
| PC-14 | not ok |
| PC-15 | not ok |
| PC-16 | ok |
| PC-17 | ok |
| PC-18 | ok |
| PC-19 | not ok |
| PC-20 | ok |

## Passes at red state

| Id | Reason |
| --- | --- |
| PC-01 | Characterization: the Pi path is unchanged (S38); base returns `ctx.compact(callbacks)`, so the host's single synchronous call reaches the caller once. |
| PC-02 | Characterization, as `PC-01`, for `onError`. |
| PC-03 | Characterization: Pi's deferred-callback shape (`pi-js: 2733-2744`); base passes the caller's callbacks straight through. |
| PC-04 | Contract outcome base already meets: the host promise fulfils, so returning it creates no rejection, and the host calls `onComplete` once. |
| PC-05 | Contract outcome base already meets, as `PC-04`, for `onError`. |
| PC-16 | Characterization: base calls `ctx.compact` with no `try`, so the synchronous throw reaches the caller unchanged. |
| PC-17 | Contract outcome base already meets: base passes the caller's own object, so every own field arrives and both callbacks are functions. The row pins that the new guards keep the fields. |
| PC-18 | Contract outcome base already meets: base calls `ctx.compact` once. Regression pin for the new body. |
| PC-20 | Characterization: under Pi `ctx.compact` returns `undefined`, so base returns `undefined`. |

## Story coverage

| Story | Rows |
| --- | --- |
| 22 | PC-04–PC-19 (seam pins only; the consumer outcome of manual `/compact` lives in `tests/acceptance.md`) |
| 38 | PC-01, PC-02, PC-03, PC-16, PC-17, PC-18, PC-20 |
