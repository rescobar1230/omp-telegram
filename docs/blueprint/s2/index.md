# Blueprint s2: Adapter: model status and compaction outcomes

- **Spec:** rescobar1230/omp-telegram#1 (body and comments)
- **Slice plan:** [`docs/blueprint/slice-plan.md`](../slice-plan.md), issue #2
- **Blueprint issue:** #4
- **Predecessor:** Slice 1, Blueprint #3 (closed), merged by PR #14 at `f6046c2`. Slice 1 Sheets: [`docs/blueprint/s1/`](../s1/index.md).
- **Mode:** brownfield (PROTOCOL §18), Next Slice, N = 2.
- **Base commit:** `f6046c2dcd283411333a4c44b7013e6aa3899c81` (`main`). `base:` citations in this Slice resolve against it.
- **Upstream:** `llblab/pi-telegram`, fork point `d42882d243eae7270879f40ae44a60a20d7a0d14`, licence MIT. MIT is the project licence for PROTOCOL §17.
- **Reference source:** none (brownfield).
- **Host reference (read-only, not a Reference source):** `@oh-my-pi/pi-coding-agent@19.4.0` npm tarball, shasum `999bec8661576423851c01903dc15dd8df62195a`, unpacked by `npm pack @oh-my-pi/pi-coding-agent@19.4.0 && tar -xzf oh-my-pi-pi-coding-agent-19.4.0.tgz`. Citations `omp: <path>:<line>` resolve against its `package/src/`.
- **Pi SDK reference:** `@earendil-works/pi-coding-agent@1.0.0` as installed by `npm ci`. Citations `pi: <line>` resolve against `node_modules/@earendil-works/pi-coding-agent/dist/core/extensions/types.d.ts`; `pi-js: <line>` against `node_modules/@earendil-works/pi-coding-agent/dist/core/agent-session.js`.
- **SOFA:** in use (preflight session opened and closed, 201/204, 2026-12-05). The project is not commercial.
- **Survey:** [`survey/model-compaction.md`](survey/model-compaction.md). Slice 1 survey: [`../s1/survey/`](../s1/survey/event-boundary.md).

## Stories in this Slice

Spec #1 stories 9, 10, 11, 12, 17, 18, 19, 20, 21, 22, 40.

## Units

| Unit | Title |
| --- | --- |
| #15 (01) | Foundation: changed stubs, re-expressed and failing tests |
| #16 (02) | omp-host module |
| #17 (03) | pi compact adapter |
| #18 (04) | Assembly: docs and generated dist |

## Sheets

- [`structure.md`](structure.md)
- [`materials.md`](materials.md)
- [`conventions.md`](conventions.md)
- [`sequence.md`](sequence.md)
- [`interfaces/lib/omp-host.ts`](interfaces/lib/omp-host.ts)
- [`interfaces/lib/pi.ts`](interfaces/lib/pi.ts)
- [`tests/omp-host.md`](tests/omp-host.md)
- [`tests/pi.md`](tests/pi.md)
- [`tests/acceptance.md`](tests/acceptance.md)
- [`prior-art/omp-host.md`](prior-art/omp-host.md)
- [`prior-art/pi.md`](prior-art/pi.md)

## Amendment log

- **A4 (Slice plan, Slice 2 modules), approved 2026-12-05:** `lib/pi.ts` (the `compactExtensionContext` body only) is added to Slice 2's changed modules. Reason: story 22 (manual `/compact` reports success and failure) needs the bridge to settle the promise omp's `ctx.compact` returns (`omp: extensibility/extensions/types.ts:854-855`); a rejection is otherwise unhandled, and a refusal before `onError` leaves compaction marked running ([`survey/model-compaction.md`](survey/model-compaction.md) §B8). `lib/pi.ts` already owns that call (base: `lib/pi.ts:393-398`). In effect since the Blueprint s2 issue (#4) carries `blueprint:approved`.
- **A5 (Work order 01 completion commands), approved 2026-12-06:** `npm run build:check` is dropped from Unit 01's completion commands (question #19, answer option 1). Reason: Unit 01 copies the stubs verbatim, and the changed `adaptOmpExtensionApi` docstring in `interfaces/lib/omp-host.ts` is emitted into `dist/lib/omp-host.d.ts`, so after Unit 01 `npm run build:check` fails with `dist/lib/omp-host.d.ts is stale`. `dist/**` belongs to Unit 04 ([`structure.md`](structure.md) owned-files row `dist/**`; [`sequence.md`](sequence.md) Unit 04 row), so Unit 01 cannot regenerate it. The integration branch therefore carries a stale `dist/` from Unit 01's merge until Unit 04's merge. Unit 04 keeps `npm run build` and `npm run build:check` in its completion commands. No test, owned-file, or sequence change.

## Approval

Approved 2026-12-05 (`blueprint:approved` on #4), as drafted, with no Override: every Decision register entry D2-01–D2-26, including the Spec implementation-decision refinements D2-05 (`model_select` synthesis), D2-08 (`session_compact_failed` synthesis, skip after before-compact reported as cancelled), D2-11 with Amendment A4 (`lib/pi.ts` added), and D2-26 (sharded gate in place of `npm test`). Approval confirms every seam in `tests/` (`omp-host`, `pi`, `acceptance`) as user-confirmed.
