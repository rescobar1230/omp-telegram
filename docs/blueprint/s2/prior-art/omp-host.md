# Prior art: seam `omp-host`

Stub: `interfaces/lib/omp-host.ts`. Test table: `tests/omp-host.md` (`OH-29`–`OH-69`; Slice 1 rows `OH-01`–`OH-28` in [`../../s1/tests/omp-host.md`](../../s1/tests/omp-host.md)). Project licence for the licence gate: MIT (upstream `llblab/pi-telegram`, `index.md`). SOFA: in use, project not commercial (`index.md`). Searched on 2026-12-05.

## Scope

| Function | Row? | Reason |
| --- | --- | --- |
| `isOmpExtensionApi` | no (glue) | Two member reads compared with `undefined` (stub:19-22). A one-expression field check; `OH-01`–`OH-05` fix its behaviour. |
| `isTerminalOmpAgentEnd` | no (glue) | One boolean expression over two optional fields (stub:28). `OH-06`–`OH-09` fix its behaviour. |
| `adaptOmpExtensionApi` | yes (changed in Slice 2) | Slice 1: prototype-derived wrapper, run-state folding, ordered awaited dispatch with first-error rethrow, session event defaults. Slice 2 adds model-change detection by provider/id comparison against a baseline, and mapping a terminal `auto_compaction_end` to `session_compact_failed` through a per-chain state with a fallback filter (stub:52-142). |

The first two rows are copied verbatim from Slice 1 (`../../s1/prior-art/omp-host.md`); their `stub:` lines refer to the Slice 1 stub. Both functions are unchanged in this Slice (stub:42-50 here).

## Rows

| Function | Source | Author | Licence | Use | Traced against | Result |
| --- | --- | --- | --- | --- | --- | --- |
| `adaptOmpExtensionApi` | none | — | — | Builder keeps the Slice 1 body and private helper `runHandlers` (`base: lib/omp-host.ts:11-26`, `:84-189`) and writes the Slice 2 additions from scratch, following the stub docstring. | `OH-10`–`OH-25`, `OH-27`, `OH-28` (Slice 1); `OH-29`–`OH-69` | `none` for the Slice 2 additions: no candidate passed the test-fit gate. Candidates and queries below. |

### `adaptOmpExtensionApi`: candidates and queries (Slice 2 additions)

Source 1, standard library and pinned dependencies (`materials.md`):

- No pinned dependency (`typescript`, `@types/node`, `@earendil-works/pi-*`) exports a model-change detector or a compaction-outcome mapper. `@earendil-works/pi-coding-agent` declares only the event types the additions emit: `ModelSelectEvent` (`pi: 840-847`) and `SessionCompactFailedEvent` (`pi: 595-607`). Pi's own emitter `_emitModelSelect` (`pi-js: 1894-1903`) compares with `modelsAreEqual` and is not exported from the SDK's public surface; it emits only on `setModel`/`cycleModel`, never from sampling, so it fails `OH-36`–`OH-47` as prior art.

Source 2, project code at the base commit `f6046c2dcd283411333a4c44b7013e6aa3899c81`:

- `base: lib/model.ts:114-119` `modelsMatch(a, b)`: `!!a && !!b && a.provider === b.provider && a.id === b.id`. Traced by hand: it gives "same model" for `OH-39` (`M_A` vs `M_A2` → `true`), `OH-40` (`M_A` vs `M_B` → `false`), `OH-41` (`M_A` vs `M_C` → `false`), and `false` against a none baseline, which yields the emit `OH-36`, `OH-37`, `OH-44`, `OH-45` need. It does not check that `provider` and `id` are strings, so it accepts the malformed models of `OH-38` (`{ provider: "openai", id: 7 }` against a none baseline returns `false`, which would emit); the "has a model" guard (stub:91-92) is separate. It covers none of the registration, ordering, baseline-reset, or compaction rows. Pattern-only for the comparison: `lib/omp-host.ts` may import only types from `./pi.ts` (`OH-26`), so the body cannot call it. Not a row.
- `base: lib/bindings.ts:1842-1851` `onSessionCompactFailed` and `base: lib/lifecycle.ts:1105-1108`: the consumer of `session_compact_failed`. It reads only `event.aborted` ("Compaction cancelled." vs "Compaction failed.") after `isSessionContextActive(ctx)`. It explains why rule 5 synthesizes `aborted: true` (stub:118-119) but maps no omp event, so it fails `OH-50`–`OH-67`. Not a row.
- `base: lib/omp-host.ts:11-26` `runHandlers`: the existing private helper that runs every handler in order, keeps the first error, and returns it for the caller to rethrow. It already gives the dispatch and error isolation `OH-48` and `OH-67` need; a Builder reuses it for the `model_select` and `session_compact_failed` lists. It holds no model or chain state, so it is a building block, not a row.
- `base: lib/omp-host.ts:92-124`: the Slice 1 run-state flag (`runOpen`) opened by one host event and closed by another. The compaction chain (stub:105-128) follows the same per-adapted-object state shape. Local style only.

Source 3, SOFA (REST API, one session opened `201` and closed `204`; headers per PROTOCOL §17):

| Query (`GET /api/posts`, `tag=typescript`, `sort=trust`, `per_page=20`) | `min_trust_score` | Hits |
| --- | --- | --- |
| `search=synthesize model change event by comparing provider and id, and map terminal compaction end event to failure event skipping fallback attempts` | 60 | 0 |
| same | 1 | 0 |

Source 4, GitHub code search:

| Query | Hits |
| --- | --- |
| `gh search code 'auto_compaction_end session_compact_failed' --language typescript --json repository,path,url --limit 20` | 0 |

Source 5, Stack Overflow (`/2.3/search/advanced`, `site=stackoverflow`, `accepted=True`, `sort=votes`, `order=desc`, with `key`; `quota_remaining` 9998, no `backoff`):

| Query (`q`, `tagged=typescript`) | Hits |
| --- | --- |
| `detect model change by comparing previous value emit event only when changed` | 0 |

No search failed: every call returned HTTP 200 (SOFA, Stack Exchange) or exit 0 (`gh`). No fetched snippet was run.

### `adaptOmpExtensionApi`: Slice 1 candidates and queries (copied verbatim from Slice 1)

Source 1, standard library and pinned dependencies (`materials.md`):

- `Object.create(api)` (ECMAScript built-in) gives the prototype read-through and the unmutated host that `OH-10` and `OH-11` need. A body would call it. It covers none of the folding, ordering, or error rows (`OH-12`–`OH-25`), so it fails the test-fit gate as prior art for the whole function. It is a building block, not a row.
- No pinned dependency (`typescript`, `@types/node`, `@earendil-works/pi-*`, `materials.md`) exports an event-folding or handler-list adapter. `@earendil-works/pi-coding-agent` types `ExtensionAPI.on` only.

Source 2, project code at the base commit `f1720b88cadd1e5e6230523973aade7954212bfa` (brownfield, PROTOCOL §18):

- `base: lib/pi.ts:221-261` `createExtensionApiRuntimePorts`: a closure-per-member wrapper over `api`. It returns a new plain object, not one whose prototype is `api`, and it does not wrap `on`. It fails `OH-11` (`Object.getPrototypeOf(a) === host`) and every folding row.
- `base: lib/lifecycle.ts:1081-1175` `registerTelegramLifecycleHooks`: registers one guarded handler per Pi event on `pi.on`. It forwards each host event to one dependency callback; it holds no run state and keeps no handler list. It fails `OH-12` and `OH-15`–`OH-24`.
- `base: lib/threads.ts:5487-5495`: captures an error as `{ error }` and rethrows it after a follow-up step. It shows the project's "hold the first failure, finish, then rethrow" shape that `OH-24` needs, for one call only. Not a row; a Builder may read it for local style.

Source 3, SOFA (REST API, one session opened `201` and closed `204`; headers per PROTOCOL §17):

| Query (`GET /api/posts`, `tag=typescript`, `sort=trust`, `per_page=20`) | `min_trust_score` | Hits |
| --- | --- | --- |
| `search=wrap event emitter on() to coalesce repeated start/end events into one run, Object.create prototype wrapper` | 60 | 0 |
| same | 1 | 0 |

Source 4, GitHub code search:

| Query | Hits |
| --- | --- |
| `gh search code 'willContinue awaitingAsyncWork agent_end agent_settled' --language typescript --json repository,path,url --limit 20` | 0 |

Source 5, Stack Overflow (`/2.3/search/advanced`, `site=stackoverflow`, `accepted=True`, `sort=votes`, `order=desc`, with `key`; `quota_remaining` 9999, no `backoff`):

| Query (`q`, `tagged=typescript`) | Hits |
| --- | --- |
| `wrap event emitter on method coalesce events without mutating object` | 0 |

No search failed: every call returned HTTP 200 (SOFA, Stack Exchange) or exit 0 (`gh`).
