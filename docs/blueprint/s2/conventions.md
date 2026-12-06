# Conventions: Slice 2

Read off the as-built code and `AGENTS.md`. `AGENTS.md` at the repo root is binding; this Sheet quotes the rules a reviewer checks in this Slice. Slice 1's rules ([`../s1/conventions.md`](../s1/conventions.md)) carry over; this Sheet repeats each one that this Slice's Units touch, so a Builder reads only this file.

## Source files

- Every source `.ts` file starts with a `/** … */` header containing a `Zones:` line (`AGENTS.md` §4.1; enforced by `tests/invariants.test.ts` "Project source module headers include Domain DAG zone tags").
- Relative imports carry the `.ts` extension (`import type { ExtensionAPI } from "./pi.ts";`).
- Strict compiler options stay on, including `noUnusedLocals` and `noUnusedParameters` (`AGENTS.md` §8).
- No shared buckets (`lib/constants.ts`, `lib/types.ts`), and no new SDK value imports: "`pi` owns concrete Pi adapter contracts … Lower domain imports stay SDK-lazy" (`AGENTS.md` §4.1). `lib/omp-host.ts` imports types only, and only from `./pi.ts` (`OH-26`).
- Comments in English; comment non-obvious rationale and contracts, not names (`AGENTS.md` §7).

## Interfaces

- `interfaces/lib/omp-host.ts` and `interfaces/lib/pi.ts` are complete copies of the files on `main` at the base commit. Only docstrings change where this Slice changes behaviour; every function body is the one on `main`. Unit 01 copies them verbatim, so no test from Slice 1 or earlier breaks at the Foundation step. Units 02 and 03 change function bodies only; a change to any exported name, signature, type, or docstring fails the Deviation test (PROTOCOL §5).

## Host boundary

- "Pi integration uses public hooks and APIs." (`AGENTS.md` §6). The adapter reads only public members of the host `ExtensionAPI`, the events it delivers, and the public `ctx.model` getter; it never reads private omp modules, `process.execPath`, `process.argv`, or `process.versions` to decide anything.
- The adapter never mutates the host API object and never wraps it in a `Proxy` (base: `lib/pi.ts:148`, `lib/commands.ts:229`).
- Every host registration is a method call on the host object (`api.on(...)`), so a class-instance host whose `on` reads `this` keeps its receiver (`OH-29`; Slice 1 fix `52fdc99`).
- `ExtensionAPI.on` is typed by the Pi SDK as returning a disposer; the omp wrapper's `on` returns `undefined` (omp's `on` returns `void`: `omp: extensibility/extensions/loader.ts:245-249`).

### Allowed type assertions

Slice 1 retro finding 10 asks for a list. Type assertions (`as`) are allowed only at these host/SDK boundary sites, each with a one-line comment giving the reason:

- `lib/omp-host.ts`: reading host event payloads (`event as …`) and host ctx (`ctx as …`), which the host delivers as `unknown`; the loose dynamic `on` view of the host API; the wrapper's `on` (`as ExtensionAPI["on"]`); `Object.create(api) as ExtensionAPI`.
- `lib/pi.ts` `compactExtensionContext`: reading the return value of `ctx.compact(...)`, which Pi types as `void` and omp returns as `Promise<void>`.

No other new assertion is allowed in this Slice's Units, and no `any`.

## Errors

- Handler errors propagate to the host as rejections. Within one host event, the adapter runs every handler and then rethrows the first error (Slice 1 `OH-24`). It adds no retry, logging, or swallowing of handler errors.
- `compactExtensionContext` is the one place that handles a host promise rejection: it routes it to the caller's `onError` or, after a callback already ran, drops it (`tests/pi.md`). Routing runtime failures to diagnostics stays with the caller (base: `lib/commands.ts:2620-2631`; `AGENTS.md` §7 "Route significant runtime failures through the redacted recent-event recorder").

## Tests

- Runner: `node:test` with `node:assert/strict`; no framework.
- One `test()` per test-table row; the test name starts with the row id and a space (`OH-31 …`, `PC-04 …`, `A-12 …`), so `--test-name-pattern='^OH-31 '` selects one row.
- New rows are appended at the end of their file, in id order, except new `A-` rows (`sequence.md` §Seams, "Placement of new `A-` rows").
- `tests/omp-host.test.ts` drives `adaptOmpExtensionApi` against the recording fake host `createFakeHost` already defined in that file (base: `tests/omp-host.test.ts:22-37`): an object with `arktype` and `zod` set to `{}` (omp) or without them (Pi), and an `on(event, handler)` that pushes `[event, handler]` into a list, as omp does (`omp: extensibility/extensions/loader.ts:245-249`). New rows reuse it and the literals defined there (`CTX`, `START`, `END`, …). The receiver rows `OH-29` and `OH-31` use the class-instance host `FakeOmpHost`, and rows register names the Pi overloads do not list through `onLoose`; both are test-local helpers defined once in `tests/omp-host.test.ts` as `tests/omp-host.md` §Shared test fixtures gives them.
- `tests/pi.test.ts` rows call `compactExtensionContext` with a literal fake ctx cast through `unknown` to `ExtensionContext`, as the base test does (base: `tests/pi.test.ts:530-556`).
- Acceptance rows in `tests/integration.test.ts` load the extension through `createRuntimeOmpPiHarness` (base: `tests/integration.test.ts:21043-21087`) and drive it only through its `emit(event, payload, ctx)`. They reuse the file's existing helpers (`createRuntimeTelegramConfigFixture`, `createRuntimeExtensionContext`, `createRuntimeModelContext`, `createRuntimeModel`, `createRuntimeDeferredResponse`, `getRuntimeHarnessMessageText`, the `RuntimeHarnessMessage` type, `setTestFetch`, `getRuntimeTelegramApiMethod`, `getRuntimeTelegramApiText`, `createRuntimeTelegramApiResponse`, `parseJsonRequestBody`, `waitForRuntimeState`, `waitForCondition`, `waitForTimeout`, `writeRuntimeTelegramLocks`) and add no helper.
- Acceptance rows use the file's local `test(name, fn, timeoutMs)` wrapper, so integration sharding applies (base: `tests/integration.test.ts:101-107`).
- Every new `A-` row ends with `session_shutdown` in a `finally` block, as `A-01` does (base: `tests/integration.test.ts:21170-21175`).
- No test reads the network, the real `~/.omp`, or a real bot. No test uses a fake timer library. Waits for a condition use `waitForRuntimeState` or `waitForCondition(predicate, ms, t.signal)`; fixed-length and negative waits ("wait 300 ms", "nothing within 200 ms") use `waitForTimeout`, as `A-03` does.

## Docs

- `CHANGELOG.md` bullet format: "A release has at most eight outcome bullets of at most 512 characters, each beginning with an inline-code domain label and colon." (`AGENTS.md` §2).
- Markdown lists have no blank lines between items (`AGENTS.md` §7).

## Prior art attribution

- Copied code carries `// Adapted from <url> (<licence>), <author>` on the line above it; GitHub URLs pinned to a commit SHA, Stack Overflow URLs to the answer id.

## Divergence policy (fork of `llblab/pi-telegram`)

- New behaviour lives in new files by default (`lib/omp-host.ts`, `tests/omp-host.test.ts`).
- Upstream files a Unit may change in this Slice (hook points): `lib/pi.ts` (the `compactExtensionContext` body and its docstring only), `tests/pi.test.ts`, `tests/integration.test.ts` (appended tests only), `tests/index.test.ts` (the `OH-27` removal and the appended `OH-30` only), `docs/architecture.md`, `CHANGELOG.md`, and generated `dist/**` (regenerated by `npm run build` only; `AGENTS.md` §8 requires the committed `dist/` to stay in sync, which holds from Unit 04's merge on: Units 01–03 leave `dist/` as on the base commit, per Amendment A5 in `index.md`). No other upstream file changes.
