# Slice plan: run pi-telegram under omp 19.4.0

- **Spec:** rescobar1230/omp-telegram#1 (59 active stories, none superseded).
- **Mode:** brownfield (PROTOCOL §18). As-built code on `main` is Slice 0.
- **Base commit:** `f1720b88cadd1e5e6230523973aade7954212bfa` (`main`).
- **Upstream:** `llblab/pi-telegram`, fork point `d42882d243eae7270879f40ae44a60a20d7a0d14`, licence MIT.
- **Survey:** `/home/rigo/.omp/agent/coordination/blueprint-omp-port-s1/survey/` (`event-boundary.md`, `settings-skills.md`, `sessions-autoconnect.md`).

## Slices

| Slice | Title | Stories | Modules (changed / added) | Why this position |
| --- | --- | --- | --- | --- |
| 1 | omp host adapter: turn settlement and process lifecycle | 1–8, 26, 27, 38, 39 | added `lib/omp-host.ts`; changed `lib/extension.ts` (adapter install point), `lib/paths.ts` (exported host predicate), `tests/index.test.ts` | Every later Slice depends on the adapter and its host detection. Without `agent_settled`, no Telegram turn finishes under omp, so nothing else is observable. |
| 2 | Adapter: model status and compaction outcomes | 9–12, 17–22, 40 | changed `lib/omp-host.ts` | Adds the remaining synthesized events on the Slice 1 adapter. Needs turn settlement (Slice 1) for model-menu stop/continue and compaction-after-turn flows. |
| 3 | Session switch translation and omp settings | 13–16, 23–25, 28, 29, 37 | changed `lib/omp-host.ts`, `lib/pi.ts` (settings normalizer omp branch), `scripts/build-dist.mjs` (generated entry), `lib/menu-model.ts` (read-only consumer, no change expected) | `/new`, `/resume`, `/fork` rely on the Slice 1 lifecycle defaults. Telegram `/new` (29) needs both settlement and switch translation. Settings ride along: same host boundary, no dependency on Slices 4–6. |
| 4 | Live install, native lock, skills, Threaded Mode acceptance | 30–36, 41–43 | changed `docs/` (omp install notes); no `lib/` change expected | Credential-bearing (real bot token, phone) and highest uncertainty, so it gets its own later Slice. Needs the full adapter (Slices 1–3) before live checks mean anything. |
| 5 | Telegram `/sessions` overview | 44–51 | changed `lib/bus.ts`, `lib/bus-leader.ts`, `lib/bus-follower.ts`, `lib/commands.ts`, `lib/routing.ts`, `lib/menu-status.ts`, `lib/extension.ts`; added `lib/menu-sessions.ts`; docs `docs/callback-namespaces.md`, `docs/public-api.md`, `docs/multi-instance-bus.md` | A new feature on top of a working multi-session port (Slice 4 proves Threaded Mode under omp). |
| 6 | `autoConnect` startup | 52–59 | changed `lib/config.ts`, `lib/locks.ts`, `lib/polling.ts`, `lib/menu-settings.ts`, `lib/extension.ts`; docs `docs/public-api.md`, `docs/multi-instance-bus.md`, `docs/architecture.md` | Changes startup admission rules. Kept last so `/sessions` (Slice 5) can show auto-connected sessions, and so the admission change lands after the port is proven. |

Every active story sits in exactly one Slice: 12 + 11 + 10 + 10 + 8 + 8 = 59.

## Decision register (Slice plan)

| # | Choice | Rationale | Rejected alternative | Standing preferences |
| --- | --- | --- | --- | --- |
| P1 | Slice 1 is the adapter core (settlement and process start/exit), not a thin end-to-end skeleton. | Brownfield: the product already runs under Pi; under omp every Telegram turn stalls without `agent_settled`, so every other story depends on Slice 1. | Walking-skeleton Slice touching all modules thinly. | Not covered (brownfield, §13). |
| P2 | Story 39 (public omp boundary only) is in Slice 1. | It constrains the adapter's design from its first line; later Slices inherit it. | Put it in Slice 4 as a review-only story. | Not covered. |
| P3 | Story 28 (old-session callbacks ignored) is in Slice 3 with the switch stories, not Slice 1. | The survey shows omp reuses one `SessionManager` across `session_switch` and never re-emits `session_start` (event-boundary.md §6), so the fix is the switch translation itself. | Slice 1, with a separate store-identity change. | Not covered. |
| P4 | Story 37 (`before_agent_start`) is a characterization in Slice 3, not a change. | The survey found it already compatible: omp passes `systemPrompt: string[]` and the bridge's array branch returns `string[]` (settings-skills.md §5). | Treat it as a change in Slice 1. | Not covered. |
| P5 | Stories 30–36 and 41–43 form one live-acceptance Slice (4) with mostly manual rows. | The survey found no code change needed: `omp plugin link` exposes `skills/*` once through omp's plugin sub-discovery. The native lock refuses Bun, but only after an explicit cold cutover; otherwise the plain file lock runs (settings-skills.md §3–4). What remains is live proof with a real bot. | Spread them across Slices 1–3. | Not covered. |
| P6 | Drop the handoff's plan to symlink skills into `~/.omp/agent/skills`. | It would create same-name duplicates that shadow the plugin copies, which contradicts story 32. | Keep the symlink. | Not covered. |
| P7 | `/sessions` (Slice 5) adds follower busy/queue reporting behind a new bus capability. | Followers do not report busy state or queue count today; the heartbeat carries only identity and timestamps (sessions-autoconnect.md §5). Story 45 needs both. | Show only slot, title, and cwd. | Not covered. |
| P8 | `autoConnect` (Slice 6) amends the documented restore-only startup rule. | `docs/multi-instance-bus.md` says startup restore must not allocate a fresh binding; story 52 requires exactly that for a new session. It still never grants the explicit-connect reset (AGENTS.md §4.2). | Limit `autoConnect` to remembered bindings, which already work. | Not covered. |
| P9 | Out-of-plan risk, recorded for the Spec owner: omp ignores `turn_end` return values. | The bridge's experimental Steer insertion returns `{entries, continue}` from `turn_end`; omp dispatches `turn_end` through its generic emit and ignores results (event-boundary.md §4). No Spec story covers Steer, so no Slice owns it. | Add a story to an existing Slice without a Spec amendment. | Not covered. |
| P10 | SOFA in use. | `SOFA_API_KEY` session opened and closed (201/204) at preflight; the Spec does not mark the project commercial. | Skip SOFA. | Follows protocol. |
