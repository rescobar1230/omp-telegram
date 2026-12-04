# Structure: Slice 1

Brownfield (PROTOCOL §18). The tree is the code at the base commit plus the files below. Every file not listed under **Owned files** is `as-built`: owned by no Unit and edited by none.

## Owned files

| Path | Owner | Status | Holds |
| --- | --- | --- | --- |
| `lib/omp-host.ts` | 01 (stub), 02 (bodies) | added | The omp host adapter: `isOmpExtensionApi`, `isTerminalOmpAgentEnd`, `adaptOmpExtensionApi`, `OmpAgentEndEvent`. Copied verbatim from `docs/blueprint/s1/interfaces/lib/omp-host.ts` by Unit 01; Unit 02 replaces the function bodies only. |
| `tests/omp-host.test.ts` | 01 | added | Test table `docs/blueprint/s1/tests/omp-host.md` rows `OH-01`–`OH-26` as `node:test` cases, one `test()` per row, named `OH-NN <row title>`. Frozen after Unit 01. |
| `tests/fixtures/omp-19.4.0-extension-events.json` | 01 | added | Copy of `docs/blueprint/s1/fixtures/tests/fixtures/omp-19.4.0-extension-events.json`. Frozen. |
| `tests/integration.test.ts` | 01 | changed | Appends acceptance rows `A-01`–`A-10` from `docs/blueprint/s1/tests/acceptance.md`, each a `test()` named `A-NN <row title>`, plus one helper `createRuntimeOmpPiHarness` (see conventions). No existing test changes. Frozen after Unit 01. |
| `tests/index.test.ts` | 01 | changed | Appends rows `OH-27`–`OH-28` (composition-root seam). No existing test changes. Frozen after Unit 01. |
| `lib/extension.ts` | 03 | changed | One change in the default export: `pi` is replaced by `OmpHost.adaptOmpExtensionApi(pi)` before its first use (base: `lib/extension.ts:95`). One added namespace import `import * as OmpHost from "./omp-host.ts";` in the existing alphabetical import block. Nothing else changes. |
| `docs/architecture.md` | 03 | changed | `### Host Compatibility Boundary` (base: `docs/architecture.md:125-133`): the `lifecycle` bullet and the closing paragraph are rewritten to describe the `omp-host` adapter; `### Domain Ownership Map` gains one `omp-host` entry. |
| `AGENTS.md` | 03 | changed | `## 5. Domain Ownership Index`: `omp-host` is added to the `pi`, `bindings` line. |
| `CHANGELOG.md` | 03 | changed | `## Unreleased` gains one `omp host` bullet (format per `AGENTS.md` §2). |
| `dist/**` | 03 | regenerated | Output of `npm run build` only; never hand-edited. |

## As-built (no owner)

`index.ts`, `api/`, `lib/` (every file except `lib/omp-host.ts` and `lib/extension.ts`), `native/`, `scripts/`, `skills/`, `tests/` (every file except the four above), `docs/` (every file except `docs/architecture.md`), `.github/`, `.agents/`, `package.json`, `package-lock.json`, `tsconfig.json`, `tsconfig.build.json`, `README.md`, `BACKLOG.md`, `LICENSE`, `OMP-PORT-HANDOFF.md`, `screenshot.png`.

## Root config files

Unchanged from the base commit; full text at `base: package.json`, `base: tsconfig.json`, `base: tsconfig.build.json`. No dependency, script, or compiler option changes in this Slice. `tsconfig.json` already includes `lib/**/*.ts` and `tests/**/*.ts`; `tsconfig.build.json` already includes `lib/**/*.ts`, so `lib/omp-host.ts` compiles into `dist/lib/omp-host.js` with no config change.

## Module boundary

`lib/omp-host.ts` imports only the type `ExtensionAPI` from `./pi.ts` (the existing Pi SDK boundary, which re-exports it). It imports no other local domain and no runtime value. Its only caller is `lib/extension.ts`. The Domain DAG stays acyclic: `omp-host → pi` (type-only), `extension → omp-host`.
