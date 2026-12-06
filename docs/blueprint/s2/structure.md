# Structure: Slice 2

Brownfield (PROTOCOL §18). The tree is the code on `main` at the base commit `f6046c2` plus the changes below. Every file not listed under **Owned files** is `as-built`: owned by no Unit and edited by none.

## Owned files

| Path | Owner | Status | Holds |
| --- | --- | --- | --- |
| `lib/omp-host.ts` | 01 (stub copy), 02 (bodies) | changed | The omp host adapter. Unit 01 copies `docs/blueprint/s2/interfaces/lib/omp-host.ts` verbatim (the Slice 1 code with the Slice 2 docstring); Unit 02 changes function bodies and private helpers only, to add `model_select` and `session_compact_failed` synthesis. |
| `lib/pi.ts` | 01 (stub copy), 03 (body) | changed | The Pi SDK boundary. Unit 01 copies `docs/blueprint/s2/interfaces/lib/pi.ts` verbatim (the base file with the new `compactExtensionContext` docstring); Unit 03 changes the `compactExtensionContext` body only. |
| `tests/omp-host.test.ts` | 01 | changed | Appends rows `OH-29` and `OH-31`–`OH-69` from `docs/blueprint/s2/tests/omp-host.md`, one `test()` per row. No existing test changes. Frozen after Unit 01. |
| `tests/pi.test.ts` | 01 | changed | Appends rows `PC-01`–`PC-20` from `docs/blueprint/s2/tests/pi.md`. No existing test changes. Frozen after Unit 01. |
| `tests/index.test.ts` | 01 | changed | Removes the test `OH-27` (base: `tests/index.test.ts:167-196`) and appends `OH-30`, which re-expresses it. The helper `createIndexListApiHarness` stays. No other change. Frozen after Unit 01. |
| `tests/integration.test.ts` | 01 | changed | Inserts acceptance rows `A-11`–`A-30` from `docs/blueprint/s2/tests/acceptance.md` before `A-09` (`sequence.md` §Seams placement rule). No helper is added and no existing test changes. Frozen after Unit 01. |
| `docs/architecture.md` | 04 | changed | `### Host Compatibility Boundary` (base: `docs/architecture.md:126-134`): the `omp-host` bullet gains the `model_select` and `session_compact_failed` synthesis and the `ui_prompt_*` gap; the `pi` bullet gains one sentence on `compactExtensionContext` settling omp's returned promise. The sentence "adds no handler catch-all" (base: `docs/architecture.md:134`) is replaced by the wording of `OH-24`: "runs every handler of a host event and rethrows the first error" (Slice 1 retro finding 12). |
| `CHANGELOG.md` | 04 | changed | `## Unreleased` gains one bullet labelled `` `omp host` `` for model status and compaction outcomes (format per `AGENTS.md` §2), or extends the existing `omp host` bullet while it stays within 512 characters. |
| `dist/**` | 04 | regenerated | Output of `npm run build` only; never hand-edited. |

## As-built (no owner)

`index.ts`, `api/`, `lib/` (every file except `lib/omp-host.ts` and `lib/pi.ts`), `native/`, `scripts/`, `skills/`, `tests/` (every file except the four above; `tests/fixtures/` included), `docs/` (every file except `docs/architecture.md` and `docs/blueprint/s2/`), `.github/`, `.agents/`, `package.json`, `package-lock.json`, `tsconfig.json`, `tsconfig.build.json`, `README.md`, `AGENTS.md`, `BACKLOG.md`, `LICENSE`, `OMP-PORT-HANDOFF.md`, `screenshot.png`.

## Root config files

Unchanged from the base commit; full text at `base: package.json`, `base: tsconfig.json`, `base: tsconfig.build.json`. No dependency, script, or compiler option changes in this Slice. No lockfile change.

## Module boundary

Unchanged from Slice 1. `lib/omp-host.ts` imports only the type `ExtensionAPI` from `./pi.ts`; its only caller is `lib/extension.ts`. `lib/pi.ts` keeps its existing imports; `compactExtensionContext` stays its only change. The Domain DAG stays acyclic: `omp-host → pi` (type-only), `extension → omp-host`, `extension → pi`.
