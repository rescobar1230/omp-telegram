# Construction sequence: Slice 1

## Units

| Unit | Title | Owns | Blocked by |
| --- | --- | --- | --- |
| 01 | Foundation: stubs, fixture, re-expressed tests, failing tests | `lib/omp-host.ts` (stub copy), `tests/omp-host.test.ts`, `tests/fixtures/omp-19.4.0-extension-events.json`, appended tests in `tests/integration.test.ts` and `tests/index.test.ts` | none |
| 02 | omp-host module | `lib/omp-host.ts` (function bodies only) | 01 |
| 03 | Assembly: adapter install in the composition root, docs | `lib/extension.ts`, `docs/architecture.md`, `AGENTS.md`, `CHANGELOG.md`, `dist/**` (regenerated) | 02 |

Edges: 01 → 02 → 03. No two Units run concurrently; the sequence is a chain.

Brownfield ownership: the Foundation unit writes the `lib/omp-host.ts` stub; Unit 02 owns that file afterwards and changes function bodies only. No existing test contradicts a changed stub (see Seams), so Unit 01 removes or rewrites no existing test.

## Seams

| Seam | Interfaces | Row ids | Stories | Fixtures read | Fixtures authored | Shared types imported |
| --- | --- | --- | --- | --- | --- | --- |
| `omp-host` | `interfaces/lib/omp-host.ts` | `OH-01`–`OH-28`. `OH-01`–`OH-26` live in `tests/omp-host.test.ts`; `OH-27`–`OH-28` (composition-root rows) are appended to `tests/index.test.ts`. | 1, 2, 3, 7, 26, 27, 38, 39 | `tests/fixtures/omp-19.4.0-extension-events.json` | none beyond the Lead-authored events fixture | `ExtensionAPI`, `ExtensionContext` from `lib/pi.ts` |
| `acceptance` (Lead) | none | `A-01`–`A-10` in `tests/integration.test.ts` | 1–8, 26, 27, 38 | none | none | as-built test helpers listed in `conventions.md` |

### Seam `omp-host`: brownfield notes

- **Existing tests a changed stub contradicts:** none. `lib/omp-host.ts` is new. `lib/extension.ts` changes only by wrapping `pi` with `adaptOmpExtensionApi`, which returns `pi` itself when `isOmpExtensionApi(pi)` is false. No as-built test fake carries `arktype` or `zod` (base: `rg '"(arktype|zod)"' lib tests` has no match), so every existing test keeps its Pi path.
- **As-built behaviour to characterize:** the ordered handler-name list the composition root registers under Pi (base: `tests/index.test.ts:85-110`) stays exact; `OH-28` re-asserts it through a fake Pi API without `arktype`/`zod`, citing `base: tests/index.test.ts:85`.
- **Row classes the table must cover:** host detection (Pi shape, omp shape, only one of the two members, `undefined` values, inherited members); terminal predicate (no flags, `willContinue`, `awaitingAsyncWork`, both, explicit `false`); Pi passthrough identity; omp wrapper prototype, non-Proxy, host not mutated, `on` returns `undefined`; host registration counts (one `agent_start` and one `agent_end` for any number of run-event registrations, none for `agent_settled`, passthrough for other events with the same handler object); run folding (first start forwarded, start while open suppressed, non-terminal end suppressed, terminal end forwards end then settled in registration order, terminal end while closed still forwards, start after terminal end forwarded again); `session_start`/`session_shutdown` default reasons, explicit reasons unchanged, run state closed by both; handler error isolation (later handlers still run, first error rethrown); every event name in the events fixture other than the four translated names it holds (`agent_start`, `agent_end`, `session_start`, `session_shutdown`; `agent_settled` is not in the fixture) passes through unchanged; import boundary (`lib/omp-host.ts` imports only types from `./pi.ts`; repo prior art: `tests/invariants.test.ts` import-boundary tests); composition root under an omp-shaped fake registers host `agent_start` and `agent_end` once each and never `agent_settled` (`OH-27`); composition root under Pi keeps the base list (`OH-28`).
- **Characterization rows:** `OH-28` and `A-10` pin as-built Pi behaviour and pass at the red-state check. **Static row:** `OH-26` reads only the source text of the verbatim stub `lib/omp-host.ts`, so it also passes at the red-state check (Amendment A2). **Regression pins:** `A-01`, `A-03`, `A-04`, `A-06`, `A-07` pin their stories (1, 4, 5, 7, 8) end to end under omp events; the as-built runtime already meets them without the adapter, so they also pass at the red-state check (Amendment A3). Every other `OH-` and `A-` row starts failing.
