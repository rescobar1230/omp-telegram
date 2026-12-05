# Prior art: seam `pi`

Stub: `interfaces/lib/pi.ts`. Test table: `tests/pi.md` (`PC-01`–`PC-20`). Project licence for the licence gate: MIT (upstream `llblab/pi-telegram`, `index.md`). SOFA: in use, project not commercial (`index.md`). Searched on 2026-12-05.

Slice 1 has no `prior-art/pi.md`: `lib/pi.ts` was as-built (Slice 0, PROTOCOL §18), so no row is copied.

## Scope

| Function | Row? | Reason |
| --- | --- | --- |
| `compactExtensionContext` | yes | Changed in this Slice: settles a callback-style host API whose call may also return a promise, with a first-wins once-guard over `onComplete`, `onError`, and the settlement (stub:393-430). |
| every other exported function of `lib/pi.ts`: `isPiStaleContextError`, `getExtensionContextMode`, `isExtensionContextPassiveRunMode`, `canStartPollingInExtensionContext`, `formatPollingStartBlockedByRunMode`, `getSessionCompactionReason`, `readPiCommandProviderCapture`, `createExtensionApiRuntimePorts`, `normalizeSettingsManager`, `createSettingsManager`, `createScopedModelPatternPersister`, `getExtensionContextModel`, `getExtensionContextCwd`, `getExtensionContextSessionId`, `isExtensionContextIdle`, `isExtensionContextAbortRequested`, `hasExtensionContextPendingMessages` | no (unchanged) | Bodies and docstrings are the base code (`conventions.md` §Interfaces); out of this Slice. |

## Rows

| Function | Source | Author | Licence | Use | Traced against | Result |
| --- | --- | --- | --- | --- | --- | --- |
| `compactExtensionContext` | none | — | — | Builder writes the body from scratch, following the stub docstring (stub:393-424). | `PC-01`–`PC-20` | `none`: no candidate passed the test-fit gate. Candidates and queries below. |

### `compactExtensionContext`: candidates and queries

Source 1, standard library and pinned dependencies (`materials.md`):

- `node:util` `types.isPromise` (already imported by `lib/pi.ts` as `types`, base: `lib/pi.ts:7`) detects a native `Promise` only, not every thenable the contract names (stub:409). It covers none of the once-guard rows (`PC-06`, `PC-10`–`PC-15`). A building block, not a row.
- `Promise.prototype.then(onFulfilled, onRejected)` attaches both handlers in one call, which marks the rejection handled (`PC-07`, `PC-09`). Built-in; covers no once-guard row on its own.
- No pinned dependency (`typescript`, `@types/node`, `@earendil-works/pi-*`) exports a callback/promise settle helper.

Source 2, project code at the base commit `f6046c2dcd283411333a4c44b7013e6aa3899c81` (brownfield, PROTOCOL §18):

- `base: lib/bus-transport.ts:277-283`: a `let settled = false` flag and a `settle` closure that returns early once set. It is the first-wins once-guard that `PC-10`–`PC-15` need, for one resolve target. It has no thenable branch and no "did not run" outcome, so it fails `PC-06`–`PC-09`. Not a row; a Builder may read it for local style. Same shape: `base: lib/activity.ts:843-849`, `base: lib/bus.ts:1590-1594`.
- `base: lib/journal.ts:10748-10750`: the project's thenable test, `result !== null && (typeof result === "object" || typeof result === "function") && typeof (result as { then?: unknown }).then === "function"`. It detects a thenable (stub:409) but rejects it with a throw; it settles nothing. Not a row; a Builder may reuse the test expression.

Source 3, SOFA (REST API, one session opened `201` and closed `204`; headers per PROTOCOL §17):

| Query (`GET /api/posts`, `tag=typescript`, `sort=trust`, `per_page=20`) | `min_trust_score` | Hits |
| --- | --- | --- |
| `search=settle callback-style API that may also return a promise, call onComplete or onError at most once` | 60 | 0 |
| same | 1 | 1 (`b7820de7-48e8-4cd1-b827-76fce8ced2aa`, `question`, trust 33, "What is a reliable React startup boundary for a Go WebAssembly module?"): off topic, fails the test-fit gate |

Source 4, GitHub code search:

| Query | Hits |
| --- | --- |
| `gh search code 'onComplete onError settled "typeof result?.then"' --language typescript --json repository,path,url --limit 20` | 0 |

Source 5, Stack Overflow (`/2.3/search/advanced`, `site=stackoverflow`, `accepted=True`, `sort=votes`, `order=desc`; `quota_remaining` 9999, no `backoff`):

| Query (`q`, `tagged=typescript`) | Hits |
| --- | --- |
| `call callback only once whether function returns promise or calls callback` | 0 |

No search failed: every call returned HTTP 200/201/204 (SOFA, Stack Exchange) or exit 0 (`gh`).
