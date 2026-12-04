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

## Approval

Approved 2026-12-04 (`blueprint:approved` on #3). Approval confirms every seam in `tests/` (`omp-host`, `acceptance`) as user-confirmed, including the Spec implementation-decision changes for host detection and run folding.
