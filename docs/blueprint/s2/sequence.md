# Construction sequence: Slice 2

## Units

| Unit | Title | Owns | Blocked by |
| --- | --- | --- | --- |
| 01 | Foundation: changed stubs, re-expressed and failing tests | `lib/omp-host.ts` and `lib/pi.ts` (verbatim stub copies), appended tests in `tests/omp-host.test.ts`, `tests/pi.test.ts`, `tests/integration.test.ts`, and in `tests/index.test.ts` the removal of `OH-27` plus the appended `OH-30` | none |
| 02 | omp-host module | `lib/omp-host.ts` (function bodies only) | 01 |
| 03 | pi compact adapter | `lib/pi.ts` (the `compactExtensionContext` body only) | 01 |
| 04 | Assembly: docs and generated dist | `docs/architecture.md`, `CHANGELOG.md`, `dist/**` (regenerated) | 02, 03 |

Edges: 01 → 02, 01 → 03, 02 → 04, 03 → 04. Units 02 and 03 run concurrently; their owned files are disjoint. The sequence is acyclic.

Brownfield ownership: Unit 01 copies the two changed stubs. Each stub keeps the function bodies on `main` at `f6046c2` and changes only docstrings (`conventions.md` §Interfaces). Units 02 and 03 then change function bodies only. No Unit changes `lib/extension.ts` or `lib/lifecycle.ts`: the lifecycle hooks already register `model_select` and `session_compact_failed` (base: `lib/lifecycle.ts:1105`, `lib/lifecycle.ts:1121`), and the composition root already installs the adapter (base: `lib/extension.ts:95`).

## Seams

| Seam | Interfaces | Row ids | Stories | Fixtures read | Fixtures authored | Shared types imported |
| --- | --- | --- | --- | --- | --- | --- |
| `omp-host` | `interfaces/lib/omp-host.ts` | `OH-29`–`OH-69`. `OH-29` and `OH-31`–`OH-69` are appended to `tests/omp-host.test.ts`; `OH-30` (composition-root row) is appended to `tests/index.test.ts`. `OH-29` is the class-instance receiver row; `OH-30` re-expresses `OH-27`. Ids the table does not use stay unused. | 9, 10, 11, 12, 17, 18, 19, 20, 21, 40 | `tests/fixtures/omp-19.4.0-extension-events.json` | none | `ExtensionAPI` from `lib/pi.ts` (type only, as in Slice 1) |
| `pi` | `interfaces/lib/pi.ts` | `PC-01`–`PC-20`, appended to `tests/pi.test.ts`. Ids the table does not use stay unused. | 22; Slice 1 story 38 as a regression constraint (the Pi path stays unchanged) | none | none | `ExtensionContext` from `@earendil-works/pi-coding-agent` (already imported by `lib/pi.ts`) |
| `acceptance` (Manager) | none | `A-11`–`A-30` in `tests/integration.test.ts`. Ids the Sheet does not use stay unused. | 9, 10, 11, 12, 17, 18, 19, 20, 21, 22, 40 | none | none | the as-built helpers and `createRuntimeOmpPiHarness` (`conventions.md` §Tests) |

**Placement of new `A-` rows:** each new row is inserted, in id order, immediately before the line that starts `test("A-09 bare omp exit preserves and bare start restores the Thread"` in `tests/integration.test.ts`. `A-09` therefore stays the last `A-` row in the file (Slice 1 Unit 01 Deviation 1: a failing `A-09` leaves the runtime singleton polling).

### Seam `omp-host`: brownfield notes

- **Changed stub:** `interfaces/lib/omp-host.ts`. Every Slice 1 export keeps its name and signature. The `adaptOmpExtensionApi` docstring gains the Slice 2 rules for `model_select` and `session_compact_failed`.
- **Existing tests a changed stub contradicts:** `OH-27` (base: `tests/index.test.ts:167-196`). Its sorted host-registration list contains `model_select` and `session_compact_failed`. After this Slice the host receives `turn_start`, `auto_compaction_start`, `auto_compaction_end` and a second `session_before_compact` from the adapter instead. Unit 01 removes `OH-27`; `OH-30` re-expresses it. Every other Slice 1 row (`OH-01`–`OH-26`, `OH-28`, `A-01`–`A-10`) stays unchanged and green.
- **As-built behaviour to characterize:** the host method receiver. `OH-29` drives `adaptOmpExtensionApi` with a class-instance host whose `on` reads `this` (Slice 1 retro finding 1; fixed in `52fdc99`). It is a regression pin: the code on `main` already passes it, so it is `ok` at the red-state check.
- **Row classes the table must cover:**
  - registration: `model_select` installs the run pair once plus one host `turn_start`; `session_compact_failed` installs one host `auto_compaction_start`, one host `auto_compaction_end` and one host `session_before_compact`; neither Pi name reaches the host; Pi `turn_start`, `auto_compaction_*`, `session_before_compact` and `ui_prompt_*` pass through.
  - model sampling: ctx with a model, without one, with a malformed one; same provider and id in a different object; provider change; id change; baseline set by `session_start`, cleared by `session_shutdown`; sampled at every host `agent_start`, including one that folding suppresses; sampled at `turn_start`; `model_select` handlers run before `agent_start` handlers; payload fields and identities; registration order; error isolation.
  - compaction outcome: each `auto_compaction_end` rule 1–7 in the stub docstring; the reason mapping for all four omp reasons and for no chain; a fallback chain then success; a fallback chain then final failure; a chain whose `session_before_compact` came in an earlier method; the chain closed by `session_start` and by `session_shutdown`; payload with and without `errorMessage`; registration order; error isolation.
  - `ui_prompt_*` is never synthesized.
- **Characterization rows:** `OH-29` (regression pin). `OH-68` also passes at red state: the base code already never synthesizes `ui_prompt_*`. Every other new `OH-` row starts failing (observed; `tests/omp-host.md` §Passes at red state).

### Seam `pi`: brownfield notes

- **Changed stub:** `interfaces/lib/pi.ts`. Only the `compactExtensionContext` docstring changes; its signature stays `(ctx, callbacks) => void`, typed with Pi's `ExtensionContext["compact"]`.
- **Existing tests a changed stub contradicts:** none. `base: tests/pi.test.ts:530-556` calls `compactExtensionContext` with a `compact` that calls `onComplete` synchronously and returns `undefined`; the new contract keeps that outcome.
- **As-built behaviour to characterize:** the Pi shape (`compact` returns `undefined` after calling one callback) and a synchronous throw propagating to the caller.
- **Row classes the table must cover:** a non-thenable return with each callback; a thenable that fulfils after `onComplete`, after `onError`, or with no callback; one that rejects after `onError` (no unhandled rejection, `onError` once) or before any callback (`onError` gets the same error object); the host calling a callback twice or calling both (first wins); a late callback after settlement; a synchronous throw; other own fields of `callbacks` reaching `ctx.compact`; `ctx.compact` called exactly once; return value `undefined`.
- **Characterization rows:** `PC-01`, `PC-02`, `PC-03`, `PC-16`, `PC-20` (Pi shape, synchronous throw). `PC-04`, `PC-05`, `PC-17`, `PC-18` also pass at red state: the base code already meets those contract outcomes. Every other `PC-` row starts failing (observed; `tests/pi.md` §Passes at red state).
