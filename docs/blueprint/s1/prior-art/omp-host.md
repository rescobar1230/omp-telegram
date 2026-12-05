# Prior art: seam `omp-host`

Stub: `interfaces/lib/omp-host.ts`. Test table: `tests/omp-host.md` (`OH-01`–`OH-28`). Project licence for the licence gate: MIT (upstream `llblab/pi-telegram`, `index.md`). SOFA: in use, project not commercial (`index.md`). Searched on 2026-12-04.

## Scope

| Function | Row? | Reason |
| --- | --- | --- |
| `isOmpExtensionApi` | no (glue) | Two member reads compared with `undefined` (stub:19-22). A one-expression field check; `OH-01`–`OH-05` fix its behaviour. |
| `isTerminalOmpAgentEnd` | no (glue) | One boolean expression over two optional fields (stub:28). `OH-06`–`OH-09` fix its behaviour. |
| `adaptOmpExtensionApi` | yes | Prototype-derived wrapper, run-state folding, ordered awaited dispatch with first-error rethrow, session event defaults (stub:34-65). |

## Rows

| Function | Source | Author | Licence | Use | Traced against | Result |
| --- | --- | --- | --- | --- | --- | --- |
| `adaptOmpExtensionApi` | none | — | — | Builder writes the body from scratch, following the stub docstring. | `OH-10`–`OH-25`, `OH-27`, `OH-28` | `none`: no candidate passed the test-fit gate. Candidates and queries below. |

### `adaptOmpExtensionApi`: candidates and queries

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
