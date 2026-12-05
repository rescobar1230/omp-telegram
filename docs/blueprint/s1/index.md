# Blueprint s1: omp host adapter: turn settlement and process lifecycle

- **Spec:** rescobar1230/omp-telegram#1
- **Slice plan:** [`docs/blueprint/slice-plan.md`](../slice-plan.md), issue #2
- **Blueprint issue:** #3
- **Mode:** brownfield (PROTOCOL §18). Slice 0 is the as-built code on `main`.
- **Base commit:** `f1720b88cadd1e5e6230523973aade7954212bfa` (`main`)
- **Upstream:** `llblab/pi-telegram`, fork point `d42882d243eae7270879f40ae44a60a20d7a0d14`, licence MIT. MIT is the project licence for PROTOCOL §17.
- **Reference source:** none (brownfield; `base:` citations resolve against the base commit).
- **Host reference (read-only, not a Reference source):** `@oh-my-pi/pi-coding-agent@19.4.0` npm tarball, shasum `999bec8661576423851c01903dc15dd8df62195a`, unpacked by `npm pack @oh-my-pi/pi-coding-agent@19.4.0 && tar -xzf oh-my-pi-pi-coding-agent-19.4.0.tgz`. Citations `omp: <path>:<line>` resolve against its `package/src/`.
- **SOFA:** in use (preflight session opened and closed, 201/204). Project is not commercial.
- **Survey:** `docs/blueprint/s1/survey/` (`event-boundary.md`, `settings-skills.md`, `sessions-autoconnect.md`)

## Stories in this Slice

Spec #1 stories 1, 2, 3, 4, 5, 6, 7, 8, 26, 27, 38, 39.

## Units

| Unit | Title |
| --- | --- |
| 01 | Foundation: stubs, fixture, re-expressed tests, failing tests |
| 02 | omp-host module |
| 03 | Assembly: adapter install in the composition root, docs |

## Sheets

- [`structure.md`](structure.md)
- [`materials.md`](materials.md)
- [`conventions.md`](conventions.md)
- [`sequence.md`](sequence.md)
- [`interfaces/lib/omp-host.ts`](interfaces/lib/omp-host.ts)
- [`tests/omp-host.md`](tests/omp-host.md)
- [`tests/acceptance.md`](tests/acceptance.md)
- [`prior-art/omp-host.md`](prior-art/omp-host.md)
- `fixtures/tests/fixtures/omp-19.4.0-extension-events.json`

## Amendment log

- **A1 (Slice plan, Slice 1 modules), approved 2026-12-04:** `lib/paths.ts` removed from Slice 1's changed modules; `tests/integration.test.ts` added. Reason: host detection is structural (`interfaces/lib/omp-host.ts` `isOmpExtensionApi`), so no exported path predicate is needed. This changes Spec #1's implementation decision "Detection reuses the existing agent-dir resolution". It takes effect only when the Blueprint s1 issue carries `blueprint:approved`; on an override restoring agent-dir detection, `lib/paths.ts` returns to Slice 1.
- **A2 (`tests/omp-host.md` `OH-26`; `sequence.md` §Seam `omp-host`; `materials.md` red-state check), 2026-12-04:** the `OH-26` statements regex changes from `/^\s*(?:import|export)\b[^;]*\bfrom\s+["'][^"']+["']/gm` to `/^[ \t]*(?:import|export)\b[^;]*\bfrom\s+["'][^"']+["']/gm`. Reason: with the `m` flag, `^\s*` matches across the blank line before the stub's import, so `statements[0]` began with `\n` and could never start with `import type `. `OH-26` reads only the verbatim stub's source text, so it passes at the red-state check; `sequence.md` and `materials.md` list it with the characterization rows `OH-28` and `A-10` as a row that is `ok` at red state. Question rescobar1230/omp-telegram#12, answered option 1.
- **A3 (`sequence.md` §Seam `omp-host`; `materials.md` red-state check), 2026-12-04:** acceptance rows `A-01`, `A-03`, `A-04`, `A-06`, `A-07` are listed as regression pins that pass at the red-state check. Reason: on Unit 01's candidate `9624ac9`, the Work order #9 red command gave `ok` for these five rows as drafted; the as-built runtime already produces their expected outcomes under omp-shaped events without the adapter (base-owned `agent_end` reset, stop/abort, and dispatch-guard paths). No test changes. Stories 1, 4, 5, and 7 then have no failing end-to-end tracer (story 8 keeps `A-08`); the run folding they rely on is proved at the seam by `OH-12`–`OH-24`, and `A-02`, `A-05`, `A-08`, `A-09` stay red. Question rescobar1230/omp-telegram#13, answered option 1.

## Approval

Approved 2026-12-04 (`blueprint:approved` on #3). Approval confirms every seam in `tests/` (`omp-host`, `acceptance`) as user-confirmed, including the Spec implementation-decision changes for host detection and run folding.
