**Summary (10 lines):**
1. The bridge keeps the current model in one closure (`lib/model.ts:68-75`). `get` returns the stored value, or `ctx.model` only when nothing is stored. `session_start` stores a snapshot of `ctx.model`, and shutdown stores `undefined`.
2. A Pi `model_select` stores `event.model` and refreshes status (`lib/model.ts:91-93`). Its only guard is `isActive(ctx)` (`lib/lifecycle.ts:1121-1124`). The Telegram model menu writes the store itself (`lib/menu-model.ts:1034`), so menu picks do not depend on `model_select`.
3. The in-flight switch calls `pi.setModel`, queues a control-lane continuation, then calls the `ctx.abort` captured at `agent_start`. The continuation is dispatched from the normal `agent_end` path through `sendUserMessage`. It never waits on `model_select` or `agent_settled`.
4. omp 19.4.0 sends no model event to extensions. Its internal `model_changed` "has no extension-facing hook" (`omp: session/agent-session.ts:14188-14195`). `ctx.model` is a live getter on every event, and `turn_start` `{turnIndex,timestamp}` reaches extensions.
5. Pi 1.0.0 emits `model_select` only from `setModel` ("set") and `cycleModel` ("cycle"), and only when the model actually changes. "restore" is in the type union but has no emit site. Pi never emits it as part of `session_start` or `agent_start`.
6. Under omp, the store is frozen at the `session_start` snapshot. A TUI `/model`, a retry fallback or a resume leaves the Telegram status/menu model stale until the next `session_start` or menu pick.
7. omp auto compaction always emits `auto_compaction_start` … `auto_compaction_end`, and both reach extensions. `session_before_compact` is emitted only after preparation succeeds. `session_compact` is emitted only when an entry is committed.
8. Yes: `session_before_compact` can be followed by an `auto_compaction_end` with `skipped:true` or an error and no `session_compact`. The cases are no-reduction (`:6600-6609`), experimental rollover (`:2169-2200`), veto, abort, error, handoff/snapcompact fallback and retry. `willRetry:true` appears only on a success or on a shake, and a shake never emits `session_before_compact`.
9. Under omp, every non-success outcome after `session_before_compact` leaves the bridge "in progress". Typing stays on until the 300 s fallback timer, and the user gets "Compaction started" with no terminal notice. A synthesized Pi-shaped `session_compact_failed` would release at once and send "⚠️ Compaction failed/cancelled" (only `aborted` is read).
10. omp `ctx.compact` returns `Promise<void>`. It calls `onComplete`/`onError` inside its try block, but rethrows after `onError` and throws before the try block for "already in progress". The bridge ignores the promise, so it gets an unhandled rejection and, for early throws, permanent in-progress state. omp never emits `ui_prompt_*`, so typing never pauses for TUI dialogs.

# Model status and compaction survey: omp-telegram → omp 19.4.0 (Slice 2)

Prefixes: `base:` = worktree at `f6046c2`. `omp:` = `/home/rigo/.cache/blueprint-omp-port/tmp/tmp.BPWmTmN1js/package/src`. `pi:` = `node_modules/@earendil-works/pi-coding-agent/dist/core/extensions/types.d.ts` (Pi SDK `1.0.0`). `pi-js:` = `node_modules/@earendil-works/pi-coding-agent/dist/core/agent-session.js`.

## A. Model status (stories 9–12)

### A1. Bridge read/write paths for the current model

**Store** (`base: lib/model.ts:62-76`):
```ts
let currentModel: TModel | undefined;
get: (ctx) => currentModel ?? getContextModel(ctx),
getStored: () => currentModel,
set: (model) => { currentModel = model; },
```
- `createCurrentModelRuntime` (`base: lib/model.ts:97-112`) combines the store with `setCurrentModel(model, ctx)` and `onModelSelect(event, ctx)`. Both call `setAndUpdate` (`:85-94`), which runs `deps.setCurrentModel(model)` and then `deps.updateStatus(ctx)`.
- The composition root wires it at `base: lib/extension.ts:982-985` with `getContextModel = Pi.getExtensionContextModel` (`:435`). That function is `return ctx.model;` (`base: lib/pi.ts:358-362`).

**Writers:**
| Writer | Value | Citation |
|---|---|---|
| `session_start` | Snapshot of `ctx.model`. `getCurrentModel: getContextModel` (`base: lib/extension.ts:2586`) → `currentModel: deps.getCurrentModel(ctx)` (`base: lib/queue.ts:3055`) → `buildTelegramSessionStartState(currentModel)` (`:2921-2932`, `:2956`) → `applyStartState` → `deps.setCurrentModel(state.currentTelegramModel)` (`:2801`), where `setCurrentModel: currentModelRuntime.set` (`base: lib/extension.ts:2589`) | as listed |
| `session_shutdown` | `undefined`. `buildTelegramSessionShutdownState` sets `currentTelegramModel: undefined` (`base: lib/queue.ts:2942`) → `applyShutdownState` → `setCurrentModel` (`:2810`) | as listed |
| Pi `model_select` | `event.model`, then status refresh (`base: lib/model.ts:91-93`). Wired as `onModelSelect: currentModelRuntime.onModelSelect` (`base: lib/extension.ts:3099`) | as listed |
| Telegram model-menu pick | `deps.setCurrentModel(plan.selection.model)` after `setModel` resolves to anything but `false` (`base: lib/menu-model.ts:1029-1034`). Wired to `currentModelRuntime.setCurrentModel`, which stores and refreshes status (`base: lib/routing.ts:2402`) | as listed |

**Readers** (all use `currentModelRuntime.get`, which is the stored value, or the live `ctx.model` only when the stored value is `undefined`):
- Model menu state builder (`base: lib/extension.ts:1218-1222`).
- `menuActionPorts.getActiveModel` (`:1225`).
- Telegram status HTML (`Status.createTelegramStatusHtmlBuilder`, `:1235-1239`). It uses the model for OAuth/subscription, context-window and status-line provider rows (`base: lib/status.ts:1900-1931`).
- Menu callback handler `getActiveModel` (`base: lib/routing.ts:2387`). The callback plan uses it to decide "already current → refresh-status" (`base: lib/menu-model.ts:932-944`).

**Guards before `model_select`:** `pi.on("model_select", async (event, ctx) => { if (!isActive(ctx)) return; await deps.onModelSelect(event, ctx); })` (`base: lib/lifecycle.ts:1121-1124`). `isActive` is `deps.isSessionActive?.(ctx) !== false` (`:1085-1086`). `bindings.ts` adds no other guard: `onModelSelect` arrives through the `sessionLifecycleRuntime` spread (`base: lib/bindings.ts:1278-1281`, `:1760-1762`).

**Reset:** the store is overwritten on `session_start` with a snapshot of `ctx.model`, and set to `undefined` on shutdown (table above). After `session_start` the stored value is no longer `undefined`, so `get` never falls back to the live `ctx.model` again. **[INFERENCE]** Under omp, which sends no `model_select`, the store keeps the `session_start` snapshot until a Telegram menu pick, the next `session_start` or shutdown.

### A2. Telegram model-menu selection flow (story 12)

**Docs:**
- `base: docs/architecture.md:2984-2995` ("In-Flight Model Switching"): "1. Apply the selected model immediately. 2. Queue or stage a synthetic Telegram continuation turn before aborting. 3. Abort immediately, or wait for every active tool execution to finish before aborting. 4. Dispatch the continuation in the same session context under the selected model." Pending state clears "on cancellation, new agent start, settlement, or session replacement".
- `base: AGENTS.md:110`: "Queue the synthetic control-lane continuation before aborting … Delay abort until every active tool execution settles."
- `base: README.md:138`: "Switch model or thinking level from Telegram through safe continuation flows, including an active local/TUI agent run."
- `base: docs/architecture.md:1298`: the control-lane continuation and the fallback target.

**Code path:**
1. The plan (`base: lib/menu-model.ts:931-968`) is one of:
   - Same model → `refresh-status`.
   - Busy and `!canRestartBusyRun` → "Pi is busy…".
   - Busy with active tools → `restart-after-tool`.
   - Busy with no tools → `restart-now`.
   - Idle → `mode: "idle"`.

   `canRestartBusyRun` is `!isIdle && hasAbortHandler` (`base: lib/model.ts:377-382`).
2. Execution (`base: lib/menu-model.ts:1029-1071`):
   - `const changed = await deps.setModel(plan.selection.model)`, where `setModel` is `api.setModel(model)` (`base: lib/pi.ts:253`). If it returns `false`, the answer is "Model is not available".
   - Then `deps.setCurrentModel(...)` (`:1034`) and the optional `setThinkingLevel` (`:1035-1037`).
   - `restart-after-tool` → `stagePendingModelSwitch` (`:1048-1052`).
   - `restart-now` → `restartInterruptedTelegramTurn` (`:1054-1065`).
3. Controller (`base: lib/model.ts:723-784`):
   - `restartFor` returns effects `[queueContinuation, abort]`, so the queue step comes first (`:646-653`).
   - `abort` calls `call.abort?.()`, the abort handler sampled from `deps.getAbortHandler()` (`:737-741`, `:773-781`).
   - A staged switch fires through `triggerPendingAbort` only when `activeToolExecutions === 0` and an abort handler exists (`:677-692`, `:383-395`).
4. Abort handler: `deps.setAbortHandler(ctx)` runs on every bridge `agent_start` (`base: lib/queue.ts:1734`) and stores `() => ctx.abort()` (`base: lib/runtime.ts:719-726`).
5. A staged switch is retried on each `tool_execution_end` (`base: lib/queue.ts:1774-1784`, `:1876-1878`).
6. The continuation turn is a control-lane prompt, "Continue from the last unfinished step. Model: …" (`base: lib/model.ts:397-452`). It is appended to the Telegram queue and later dispatched by the ordinary queue path with `deps.sendUserMessage(plan.item.content)` (`base: lib/queue.ts:3705`). The dispatch is triggered from the `agent_end` hook's `dispatchNextQueuedTelegramTurn` calls (e.g. `base: lib/queue.ts:2321-2344`).
7. The pending switch clears on `agent_start` (`shouldResetPendingModelSwitch: true`, `base: lib/queue.ts:1668-1690`, `:1704`) and on `session_start`/shutdown (`setPendingModelSwitch`, `:2802`, `:2811`).

**Host APIs used:** `pi.setModel`, `pi.setThinkingLevel`, `ctx.abort` (captured at `agent_start`) and `pi.sendUserMessage` (queue dispatch).

**Events waited for:**
- `tool_execution_end`, before a staged abort fires.
- `agent_end` from the aborted run, before the continuation is dispatched.
- `agent_start` clears the pending switch.
- **It never waits for `model_select` or `agent_settled`.**
- **The flow sets the current-model store itself** (`menu-model.ts:1034`).

**Tests that pin it:**
- `base: tests/model.test.ts`:
  - store/runtime: `:74`, `:90`, `:111`
  - switch rules/machine/controller: `:214`, `:238`, `:289`, `:302`, `:315`, `:326`, `:368`, `:449`, `:470`, `:491`, `:521`, `:550`, `:591`, `:614`
- `base: tests/menu.test.ts`:
  - "…model callback plans for paging, page menu, selection, and restart modes" (`:544`)
  - "…execute model callback actions across update, switch, and restart paths" (`:1378`)
  - busy paths (`:898`)
- `base: tests/integration.test.ts`:
  - "opens immediate model menu before queued prompt after agent end" (`:19359`)
  - "applies idle model picks immediately and refreshes status" (`:20389`)
  - "switches a local run in flight and continues in the model-menu target" (`:20517`). It asserts `setModels`, waits for `aborted`, then after `agent_end{stopReason:"aborted"}` waits for "dispatch:[telegram] Continue from the last unfinished step. Model: anthropic/claude-b" (`:20620-20652`).
  - "preserves long-session queue through abort, next, and model switch" (`:20661`)
  - "delays model-switch abort until the active tool finishes" (`:20882`, asserts at `:21012-21030`)
- The integration harness's fake `setModel` only records the call. It emits no `model_select` (`:20402-20404`, `:20531-20533`).

### A3. omp `setModel`, model events, `ctx.model`, `turn_start`

**`setModel`:**
- Signature: `setModel(model: Model): Promise<boolean>`, "Returns false if no API key available" (`omp: extensibility/extensions/types.ts:2267-2268`). Loader: `return this.runtime.setModel(model)` (`omp: extensibility/extensions/loader.ts:445-446`).
- Bound at `runner.initialize` (`omp: extensibility/extensions/runner.ts:1002`). The implementations are:
  - `runExtensionSetModel`: `getApiKey`, then `false` or `await session.setModel(model); return true` (`omp: extensibility/extensions/compact-handler.ts:30-35`). Print/RPC wiring at `omp: modes/runtime-init.ts:132`.
  - TUI equivalent: `omp: modes/controllers/extension-ui-controller.ts:336-340`.
  - ACP: `omp: modes/acp/acp-agent.ts:3296-3302`.
- `AgentSession.setModel` → `ModelControls.setModel` (`omp: session/agent-session.ts:13487-13497`, `omp: session/model-controls.ts:283-319`) → `#setModelWithProviderSessionReset` → `this.agent.setModel(model)` (`omp: session/agent-session.ts:14168-14180`).

**No model event reaches extensions:**
- The only change notification is the internal `this.#emit({ type: "model_changed" })` (`omp: session/agent-session.ts:14194-14195`). Its comment reads: "`model_changed` has no extension-facing hook (`#emitExtensionEvent` never maps it)" (`:14190-14191`).
- `extensionEventFromSessionEvent` has no `model_changed` case and returns `null` by default (`omp: extensibility/extensions/lifecycle-mirror.ts:233-234`).
- `grep model_select` over `omp:` finds no match.
- Retry fallback is visible to extensions only as `retry_fallback_applied {from,to,role,reason?}` (`omp: extensibility/shared-events.ts:335-342`, mirror `lifecycle-mirror.ts:213-220`, `on` overload `omp: extensibility/extensions/types.ts:2015`).

**`ctx.model` is live:**
- `get model() { return getModel(); }` (`omp: extensibility/extensions/runner.ts:2132-2134`), with `const getModel = model ? () => model : this.#getModel;` (`:2112`). Print/RPC supplies `getModel: () => session.model` (`omp: modes/runtime-init.ts:144`).
- Handler contexts use prototype delegation so that "a handler calling `pi.setModel()` and then reading `ctx.model`" does not see a stale value (`omp: extensibility/extensions/runner.ts:332-345`).
- So the ctx of `session_start`, `agent_start`, `turn_start` and every other generic emit returns the current model at read time. The exceptions are `before_provider_request`/`after_provider_response`, which pin the request model (Slice 1 §4).

**`turn_start`:**
- `on(event: "turn_start", …)` (`omp: extensibility/extensions/types.ts:1999`). Payload `{type:"turn_start", turnIndex, timestamp}` (`omp: extensibility/shared-events.ts:270-274`).
- Path: agent events → `#emitSessionEvent(displayEvent)` (`omp: session/agent-session.ts:5318`) → `#emitExtensionEvent`. That function returns early only for `agent_end`/`agent_pause` or when there is no handler (`:6618-6635`). It then maps with `{ type: "turn_start", turnIndex, timestamp: Date.now() }` (`omp: extensibility/extensions/lifecycle-mirror.ts:129-130`).
- `turn_start` is also in the repo's omp event fixture (`base: tests/fixtures/omp-19.4.0-extension-events.json:20`).

### A4. Pi `model_select`

- Type (`pi: :840-847`):
  ```ts
  export type ModelSelectSource = "set" | "cycle" | "restore";
  export interface ModelSelectEvent { type: "model_select"; model: Model<any>; previousModel: Model<any> | undefined; source: ModelSelectSource; }
  ```
- `ExtensionAPI.setModel(model): Promise<boolean>` (`pi: :1253`). The action returns `false` without auth, otherwise `await this.setModel(model); return true` (`pi-js: :2707-2711`).
- Emit sites: `_emitModelSelect` returns early when `modelsAreEqual(previousModel, nextModel)`, otherwise awaits `emit({type:"model_select", model, previousModel, source})` (`pi-js: :1894-1903`). Callers:
  - `setModel` → "set", as its last awaited step after `agent.state.model = model` (`pi-js: :1910-1926`)
  - `cycleModel` → "cycle" (`:1980`, `:2004`)

  The bundled chunk has the same three call sites. Neither the core JS nor the bundle passes `"restore"`.
- Relative to `session_start`: `session_start` is emitted from `_sessionStartEvent` during extension binding (`pi-js: :2582`), and no `model_select` goes with it. Relative to `agent_start`: `agent_start` is emitted from agent events (`pi-js: :866-868`), and no `model_select` goes with it either. **[INFERENCE]** `model_select` comes only from an explicit set or cycle, at any time. It is delivered before `pi.setModel` resolves. For a Telegram menu pick this means `model_select` stores the model first and then `menu-model.ts:1034` stores it again.

### A5. `turn_start` registration and the OH-27 list

- `turn_start` has no registration in `base: lib/` (grep finds no match). Slice 1 §1 agrees.
- OH-27 (`base: tests/index.test.ts:167-196`) pins the sorted host registrations under an omp-shaped fake, with `resources_discover` filtered out: `agent_end`, `agent_start`, `before_agent_start`, `input`, `message_end`, `message_start`, `message_update`, `model_select`, `session_before_compact`, `session_compact`, `session_compact_failed`, `session_shutdown`, `session_start`, `tool_execution_end`, `tool_execution_start`, `tool_execution_update`, `turn_end`, `ui_prompt_end`, `ui_prompt_start`.
- `agent_settled` is absent because the adapter never registers it on the host (`base: lib/omp-host.ts:156-167`). `model_select`, `session_compact_failed` and `ui_prompt_*` reach the host unchanged (`:183`), and omp never emits them.
- OH-28 (`:198-228`) pins the ordered Pi list, which is the same set plus `agent_settled`.

## B. Compaction (stories 17–22)

### B6. omp auto compaction event sequences

Notes that apply to every row:
- `#emitLifecycleEvent` → `host.emitSessionEvent` (`omp: session/session-maintenance.ts:865-866`) → `#emitExtensionEvent`. `auto_compaction_start`/`_end` are mapped to extensions (`omp: extensibility/extensions/lifecycle-mirror.ts:184-196`) and are typed `on` events (`omp: extensibility/extensions/types.ts:2011-2012`). Fields: start `{reason: "threshold"|"overflow"|"idle"|"incomplete", action}`; end `{action, result, aborted, willRetry, errorMessage?, skipped?}` (`omp: extensibility/shared-events.ts:289-304`).
- `session_before_compact` is emitted only `if (this.#host.extensionRunner?.hasHandlers("session_before_compact"))`. The bridge registers it, so under the bridge it is always emitted on paths that reach it. Its payload is `{preparation, branchEntries, customInstructions, signal}`, with no `reason` or `willRetry`.
- `session_compact` comes only from `#commitCompactionEntry` (`omp: session/session-maintenance.ts:3030-3045`; detached when `detachExtensionEmit`) and from the snapcompact frame-rescue rebuild (`:5250-5256`).
- Speculative/bridge compaction is disabled while any `session_before_compact` handler exists (`:2545`, `:2628`, `:2713`, `:2961`). The armed-spec path (`:5819-5866`) therefore cannot run under the bridge.
- Fallbacks to the next method call `runAutoCompaction` again (`:5791`, `:6127`, `:6327`, `:6613`, `:6688`). Each call emits a fresh `auto_compaction_start` (`:5817-5818`) and, if it reaches the hook again, another `session_before_compact`.

`runAutoCompaction` (`omp: session/session-maintenance.ts:5644-6710`), ordinary methods (`context-full`, `handoff`, `snapcompact`, `remote`):

| Outcome | Ordered extension events | Citation |
|---|---|---|
| Disabled / no method / fixed-context dead end | none | `:5687-5693`, `:5758-5762` |
| Skip: no model | `auto_compaction_start` → `auto_compaction_end{skipped:true, aborted:false, willRetry:false}` | `:5868-5881` |
| Skip: no available models | start → end`{skipped:true}` | `:5884-5897` |
| Nothing to prepare (rescue runs) | start → [frame rescue may emit `session_compact`, `:5251`] → end`{result: rescue or undefined, skipped: frameRescueResult===undefined}`. No `session_before_compact` | `:5903-6037` |
| Veto (`session_before_compact` returns `cancel`) | start → `session_before_compact` → end`{aborted:true, willRetry:false}` | `:6046-6071` |
| Handoff aborted | start → before → end`{aborted:true}` | `:6099-6111` |
| Handoff returned no document | start → before → end`{errorMessage:"…trying the next preferred…"}` → recursive (start → before → …) | `:6112-6130` |
| Snapcompact blocker | start → before → end`{errorMessage}` → recursive | `:6314-6330` |
| Would not reduce context | start → before → end`{skipped: !laterMethodUsable, errorMessage}` → recursive, or return | `:6585-6618` |
| Success | start → before → `session_compact` (from `#commitCompactionEntry`, `:6758-6771`) → end`{result, aborted:false, willRetry}` | `:6626-6650`, `:6719-6876` |
| Aborted before commit | start → before → end`{aborted:true}` | `:6743-6755` (commit tail), `:6651-6663` (catch) |
| Error, later method left | start → before (if reached) → end`{errorMessage:"…; trying the next preferred compaction method."}` → recursive | `:6672-6691` |
| Error, final | start → before (if reached) → end`{aborted:false, willRetry:false, errorMessage:"Auto-compaction failed: …" / "Context overflow recovery failed: …"}` | `:6665-6703` |

Shake (`#runAutoShake`, `omp: session/session-maintenance.ts:6930-7087`): start`{action:"shake"}` → end. It **never emits `session_before_compact` or `session_compact`** (no matches in `:1082-1370` or `:6930-7087`). Outcomes:
- aborted: `:6948-6959`
- fallback with `skipped: !reclaimed` and `errorMessage`: `:6997-7013`
- success with `{willRetry, skipped: !reclaimed}`: `:7015-7025`
- abort/error in the catch: `:7058-7086`

Experimental context rollover (`#runExperimentalContextRollover`, `:2092-2326`):
1. start (`:2126`)
2. abort check → end`{aborted:true}` (`:2127-2140`)
3. `session_before_compact` (`:2143-2150`); a veto → end`{aborted:true}` (`:2151-2162`)
4. end`{aborted|skipped: !aborted}` with no `session_compact` (`:2169-2181`, `:2186-2220`)
5. commit (`:2245`) → `session_compact` → end`{result, willRetry}` (`:2262-2270`)
6. on error: end`{aborted, errorMessage}` (`:2300-2310`)

Overflow and incomplete recovery call `runAutoCompaction(reason, true, …)` (`omp: session/turn-recovery.ts:1499`). That is the only path with `willRetry` input `true`. Every failure path still emits `willRetry:false`.

**Answers:**
- **Yes**, `session_before_compact` can be followed by an `auto_compaction_end` with `skipped:true` and no `session_compact`: no-reduction with no usable later method (`:6600-6609`), and rollover (`:2169-2200`).
- It can also be followed by `aborted:true` or `errorMessage` with no `session_compact` (veto, abort, error, handoff, snapcompact rows).
- `willRetry:true` with no `session_compact` happens only on shake success, and that path has no `session_before_compact`.
- After `session_before_compact`, `willRetry:true` comes only on the success event, after `session_compact`.
- `auto_compaction_end` **is** emitted to extensions (mirror `:186-196`).

### B7. Bridge compaction observer and bindings

**Handlers** (`base: lib/bindings.ts:1818-1851`):
- `onSessionBeforeCompact`:
  - `shouldNotify = !(lifecycle.isCompactionInProgress?.() ?? false)`. If true, it sets `observedAutomaticCompaction = true`.
  - Calls `activityRuntime.onCompactionStart(Pi.getSessionCompactionReason(event))`. That is `"unknown"` under omp, which has no `reason`.
  - Calls `compactionObserver.onSessionBeforeCompact`.
  - Sends `TELEGRAM_COMPACTION_STARTED_MARKDOWN` = `**🗜 Compaction started.**` (`base: lib/commands.ts:543`) when `shouldNotify`.
- `onSessionCompact`: `activityRuntime.onCompactionEnd`, then `compactionObserver.onSessionCompact`. If `observedAutomaticCompaction` is set, it clears it and sends `**✅ Compaction completed.**` (`base: lib/commands.ts:544-545`).
- `onSessionCompactFailed`: `shouldNotify = observedAutomaticCompaction`, then `compactionObserver.onSessionCompactFailed`. If `shouldNotify`, it sends `event.aborted ? "**⚠️ Compaction cancelled.**" : "**⚠️ Compaction failed.**"`. **Only `aborted` is read.** It does not clear `observedAutomaticCompaction`; `onCompactionAbandoned` clears it instead (`:1743-1746`).
- Notices go through `scheduleActiveTurnDelivery` and are dropped when the ctx is inactive or the authority/turn transport is gone (`:1705-1732`).
- Lifecycle guards: `isActive(ctx)` (`base: lib/lifecycle.ts:1097-1108`), plus the `isSessionContextActive` re-checks in each handler.

**Observer machine** (`base: lib/lifecycle.ts:820-891`, shell `:897-997`):
- `beforeCompact` → `setInProgress(true)`, `startTyping`, `updateStatus`, cancel the old timer, `armTimer(observation)` (`:838-849`).
- `typingStarted` → `typingOwned ||= started` (`:851-855`). `started` is `result !== false` from `startAgentActivityTypingLoop` (`:919-925`). That loop returns `false` while a UI prompt is active, when there is no activity permission, or when an equal owner already runs (`base: lib/bindings.ts:1683-1694`; `ensure` owner check at `base: lib/runtime.ts:428-436`).
- `compacted` → cancel the timer, `setInProgress(false)`, `stopTyping` only if owned, `updateStatus`, `requestDispatch` (`:856-860`).
- `compactFailed` → the same plus `abandoned` (→ `onCompactionAbandoned`) before `requestDispatch` (`:861-868`).
- `timerFired`:
  - Ignored for a stale observation (`:870-871`).
  - For an inactive ctx, it consumes the observation and does nothing else (`:873-874`).
  - Otherwise it runs the release, `recordTimeout` ("Compaction observer timed out", `:951-956`) and `requestDispatch`. **No `abandoned` and no notice** (`:875-881`).
- `shutdown` → cancel the timer, stop typing only if owned (`:882-889`).
- Timer: `timeoutMs ?? 300_000`, unref'd (`:900`, `:933-945`).
- The `onSessionShutdown` binding also resets `observedAutomaticCompaction` (`base: lib/bindings.ts:1796`) and calls `compactionObserver.onSessionShutdown()` (`:1799`).

**Typing:**
- It starts on `session_before_compact` when no UI prompt is active and agent activity is allowed.
- It stops on `session_compact`/`session_compact_failed`/the timer, but only when the observer owns the loop. A loop the agent already owned (for example a mid-run compaction) is kept (`base: AGENTS.md:115`).
- While `compactionInProgress` is true, the queue does not dispatch (`base: lib/queue.ts:1288-1297`).

**Under omp today:**
| omp outcome (B6) | Bridge behaviour today |
|---|---|
| Success | Correct. Started → completed notices, typing released, dispatch requested |
| No-model / no-candidates / shake / nothing-to-prepare skips | Nothing (no `session_before_compact`). A frame-rescue `session_compact` with no observation runs a harmless release with no notice (`observedAutomaticCompaction` is false) |
| Veto, abort, error, no-reduction, rollover skip (all after `session_before_compact`) | Sends "🗜 Compaction started." Then stays `compactionInProgress=true` with typing on (if owned) and the queue blocked, for **300 s** until `timerFired`. The timer releases without any terminal notice and without `onCompactionAbandoned`, so `observedAutomaticCompaction` stays `true` and the activity compaction state stays open |
| Fallback to the next method (after an end with `errorMessage`) | The second `session_before_compact` finds in-progress already true, so no second "started" notice is sent. The observer re-arms the timer (`:846-848`). The final outcome then follows the rows above |
| Success with `willRetry` | Same as success. The bridge reads no `willRetry` |

**[INFERENCE]** Leftover `observedAutomaticCompaction=true` after a timeout means a later unrelated `session_compact` sends "✅ Compaction completed." That includes a manual compaction, because the manual path sets in-progress before the hook.

**If a Pi-shaped `session_compact_failed` were emitted after the omp `auto_compaction_end` failure:** the observer runs `compactFailed` at once. That means cancel the timer, `setInProgress(false)`, stop typing if owned, `updateStatus`, `onCompactionAbandoned` (resets the flag and the activity), then request dispatch. The bridge also sends "⚠️ Compaction cancelled." if `aborted`, otherwise "⚠️ Compaction failed.". This is pinned by `base: tests/lifecycle.test.ts:936-987` and `base: tests/integration.test.ts:19663-19720`.

### B8. Manual `/compact` (story 22)

**Bridge path:**
- The command `compact` opens a confirmation (`base: lib/commands.ts:2231`, `:2529-2535`, `:4606`).
- Confirm → edit to "Compaction started." → `runCompact` (`:2538-2557`) → `handleTelegramCompactCommand` with `suppressStartNotice: true` (`base: lib/routing.ts:7796-7832`).
- `handleTelegramCompactCommand` (`base: lib/commands.ts:2593-2655`):
  - Busy guard.
  - `setCompactionInProgress(true)`, `updateStatus`, `startTypingLoop`.
  - `deps.compact({ onComplete, onError })` inside a synchronous `try`. The return value is **discarded** (`:2609-2632`).
  - `onComplete`: stop typing, clear the flag, status, dispatch the next turn, send "✅ Compaction completed." (HTML, `:2539-2542`).
  - `onError`: the same, plus `recordRuntimeEvent("compact")` and "⚠️ Compaction failed! …" (`:2620-2631`, formatter `:2090-`).
  - The `catch` only handles a synchronous throw (`:2633-2646`).
- `deps.compact` → `Pi.compactExtensionContext(ctx, callbacks)` → `return ctx.compact(callbacks)` (`base: lib/pi.ts:393-398`), typed with Pi's `void` return. The port type is `compact: (callbacks) => void` (`base: lib/commands.ts:1483-1486`).
- Because the in-progress flag is already set when the hook fires, `session_before_compact` sends no automatic notice (`shouldNotify` is false).

**Pi:**
- `compact(options?: CompactOptions): void` ("Trigger compaction without awaiting completion", `pi: :249-250`). `CompactOptions {customInstructions?, onComplete?, onError?}` (`pi: :204-208`).
- The implementation is `void (async () => { try { … onComplete } catch { onError } })()`, so it never rejects (`pi-js: :2733-2743`).
- The Pi manual path emits `session_compact_failed{reason:"manual"…}` on failure (`pi-js: :2246-2252`).

**omp:**
- `compact(instructionsOrOptions?: string | CompactOptions): Promise<void>` (`omp: extensibility/extensions/types.ts:854-855`). `CompactOptions {onComplete?, onError?, mode?, signal?, …}` (`:554-`).
- Runner: `compact: instructionsOrOptions => this.#compactFn(instructionsOrOptions)` (`omp: extensibility/extensions/runner.ts:2123`). The command-context action overrides the context action when present (`:1029`, `:1043`).
- Wiring by mode:
  - print/RPC: `runExtensionCompact(session, …)` for both context and command actions (`omp: modes/runtime-init.ts:152`, `:207`). It awaits `session.compact(instructions, options)` with no catch (`omp: extensibility/extensions/compact-handler.ts:15-23`).
  - ACP: the same (`omp: modes/acp/acp-agent.ts:3324`, `:3351`).
  - TUI: the command action is `this.ctx.executeCompaction(instructionsOrOptions, false)` (`omp: modes/controllers/extension-ui-controller.ts:414-416`). It catches every `session.compact` error (`omp: modes/controllers/command-controller.ts:2295-2319`), and it returns `"failed"` without calling anything when `session.isBackgroundCompacting` (`:2267-2270`).
- `SessionMaintenance.compact` (`omp: session/session-maintenance.ts:1369-1944`):
  - **Throws before its `try`, without `onError`:** "Compaction already in progress" (`:1379-1384`), background no-op (`:1385-1387`), focus rejection (`:1395-1397`), pre-aborted signal (`:1446`).
  - Inside the `try`: `onComplete` (`:1500`, `:1866`). A failure, including "No model selected" (`:1491`), "Nothing to compact" (`:1600`) or a hook cancel (`:1617-1619`), calls `options?.onError?.(err); throw error;` (`:1900-1901`). The fallback recursion passes the same options, so `onError` runs once, in the innermost pass (`:1884-1898`).
  - The foreground pass also aborts the live turn (`:1473-1480`).
- **Unhandled-rejection risk** (print/RPC/ACP): the promise rejects after `onError`, and the bridge drops it. omp installs a process `unhandledRejection` handler that rethrows when it is the only listener (in `dist/cli.js`, function `NDe`: `if(Tti(n)||process.listenerCount("unhandledRejection")>1)return;throw n`). **[INFERENCE]** A failed Telegram `/compact` in print/RPC mode can crash the process. In TUI mode `executeCompaction` swallows the error.
- **Stuck state:** an early throw (for example a second `/compact` while an auto compaction runs) never calls `onError`. The bridge keeps `compactionInProgress=true` with typing on. No observer timer is armed, because no `session_before_compact` fired. **[INFERENCE]** This lasts until the next `session_compact`/timer/shutdown.
- **Events a manual compaction emits:** `manual_compaction_start` (`:1484-1487`), `session_before_compact` (`:1608-1615`), `session_compact` via `#commitCompactionEntry` (`:1838-1851`), and `manual_compaction_end` (`:1903-1910`, `:1946-1963`). The `manual_compaction_*` events are not mapped to extensions (mirror default `null`, `omp: extensibility/extensions/lifecycle-mirror.ts:233-234`). **A manual compaction emits no `auto_compaction_*`.**

### B9. Tests that pin compaction behaviour

- `base: tests/lifecycle.test.ts`:
  - "Compaction observer mirrors active work with native typing" (`:829`)
  - "…keeps native typing for non-turn compaction" (`:880`)
  - "…settles immediately on the native failure event" (`:936`)
  - "…sends native typing only to the resolved thread" (`:989`)
  - "…preserves an existing agent typing loop" (`:1021`)
  - "…keeps ownership of its own typing loop across a repeated start" (`:1050`)
  - "…machine stops only a loop it owns and releases on every terminal path" (`:1092`)
  - "…machine fences timers by observation and by context" (`:1108`)
  - "…unrefs fallback timers when supported" (`:1121`)
  - "…stops typing on timeout and shutdown" (`:1142`)
  - "Superseded compaction timeout cannot release the current observation" (`:1198`)
  - "Stale compaction completion cannot cancel the replacement context timeout" (`:1223`)
  - Registration order including `session_compact_failed` (`:1319`, list `:1385-1406`, call `:1425`)
- `base: tests/bindings.test.ts`:
  - "Lifecycle binding drains diagnostics before quit cleanup…" (`:1874`; `session_before_compact` at `:2019`)
  - "Lifecycle binding routes native typing, previews, and normalized activity" (`:2103`). It covers mid-run and post-run `session_before_compact`/`session_compact` with a UI prompt in between. Expected events are at `:2345-2373`, including "activity:compact-start:unknown" and the started/completed notices.
- `base: tests/integration.test.ts`:
  - "keeps queued turns blocked until compaction settles" (`:19495`). Manual `/compact`, `compactHooks.onError` → "⚠️ Compaction failed! This operation was aborted." (`:19643-19654`).
  - "retains ${completed|failed|cancelled|shutdown} compaction notice authority after observer timeout" (`:19663-19720`). It fires the 300 s timer, then `session_compact`/`session_compact_failed{aborted, reason, willRetry, fromExtension}`.
  - "compaction notices cannot overtake a pending local final delivery" (`:19722`).
  - "delivers the final answer before observed auto-compaction notices…" (`:19795-19796`). It includes `session_compact_failed` at `:19897`.
  - Real-SDK settlement matrix with "manual-compaction", "manual-compaction-observer-timeout", "auto-threshold", "auto-overflow", "auto-overflow-observer-timeout" (`:10292`).

## C. Typing during TUI dialogs (story 40)

### C10. `ui_prompt_start` / `ui_prompt_end`

- Registration: `base: lib/lifecycle.ts:1159-1166`, guarded by `isActive`.
- `onUiPromptStart` (`base: lib/bindings.ts:1937-1943`): `uiPromptActive = true; typing.stop();`, `activityRuntime.onUiPromptStart(event.kind, event.title)`, `updateStatus(ctx)`.
- `onUiPromptEnd` (`:1944-1952`): `uiPromptActive = false`, `activityRuntime.onUiPromptEnd()`, and `startAgentActivityTypingLoop(ctx)` if `agentWorkActive || lifecycle.isCompactionInProgress()`, then `updateStatus`.
- While `uiPromptActive` is set, `startAgentActivityTypingLoop` and `startActiveTurnTypingLoop` do nothing (`:1682-1702`). The flag resets on shutdown (`:1798`).
- Pi payload: `{reason:"ui_prompt", kind: "select"|"confirm"|"input"|"editor"|"custom", title?}` (`pi: :765-777`).
- Policy: "Extension-owned blocking UI prompts pause it and completion resumes it while either work owner remains active" (`base: AGENTS.md:115`).
- Pinned by `base: tests/bindings.test.ts:2244-2251` and `:2331-2338` (expected `activity:ui-start` / `activity:ui-end` / typing resume, `:2348-2370`), and by `base: tests/lifecycle.test.ts:1456`.
- **omp never emits them:** `grep -rn "ui_prompt" omp:` finds no match. omp's own dialogs use the internal `holdBlockedStatus` (`omp: utils/run-status.ts:159-169`, used from `omp: modes/controllers/extension-ui-controller.ts:77`, `:535`). It is not an extension event.
- **[INFERENCE]** Under omp, `uiPromptActive` stays `false`, so Telegram typing continues through TUI dialogs.

## Implications for the adapter [INFERENCE]

1. Under omp, `model_select` can only be synthesized from an observed change in `ctx.model`, compared with the last model the adapter saw. The live getter makes `agent_start`/`turn_start` ctxs good sampling points. `previousModel` comes from the last observation. `source` cannot be "cycle" vs "set"; "set" is the safe value. A Telegram menu pick needs no synthesis, because the menu writes the store directly.
2. Sampling only at `agent_start` misses TUI `/model` changes made while idle, and the change inside a run that a retry fallback makes. Registering `turn_start` (and possibly `retry_fallback_applied`) would catch changes inside a run. Any such registration changes the OH-27 list.
3. Sampling at `session_start`/`session_switch` must not emit `model_select` before the bridge's own `session_start` snapshot. Otherwise the order differs from Pi, which never emits `model_select` at startup.
4. `session_compact_failed` can be synthesized from omp `auto_compaction_end` with `result === undefined` and not `skipped`: `aborted` passes through, `errorMessage` passes through, `willRetry:false`, `reason` from the paired `auto_compaction_start` (mapping "idle"/"incomplete" needs a decision), and `fromExtension:false`. Only after a `session_before_compact` in the same attempt is it observable to the bridge.
5. `auto_compaction_end{skipped:true}` that follows a `session_before_compact` also needs a terminal signal. Without one, the bridge waits 300 s. Pi has no "skipped" event, so the choice is either `session_compact_failed{aborted:false}` (notice "failed") or an adapter-local release.
6. Fallback chains emit an intermediate `auto_compaction_end{errorMessage:"…trying the next preferred…"}` followed by a new `auto_compaction_start`. Synthesizing a failure on every `auto_compaction_end` would close the observer too early and send a false "failed" notice.
7. Manual `/compact` under omp emits no `auto_compaction_*`. Its terminal signal is the `onComplete`/`onError` callbacks plus the returned promise. The adapter (or `Pi.compactExtensionContext`) has to attach a rejection handler to that promise. It must also turn early throws, which come without `onError`, into an `onError` call so that `compactionInProgress` does not stick.
8. A synthesized `session_compact_failed` must go through the adapter's own host `auto_compaction_end`/`auto_compaction_start` registrations. That adds names to the OH-27 list. Under the existing `Map.set` test fakes, a handler registered twice on one event keeps only the last one (Slice 1 §7).
