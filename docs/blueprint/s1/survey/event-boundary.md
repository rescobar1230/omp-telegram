**Summary (10 lines):**
1. All Pi event registrations are in `lib/lifecycle.ts:1081-1175` (22 events), plus `resources_discover` at `lib/skills.ts:66`. The ones omp 19.4.0 never emits are `agent_settled`, `model_select`, `session_compact_failed`, `ui_prompt_*` and `resources_discover`.
2. The payload fields the bridge actually reads: `reason` and `targetSessionFile` on session events, `aborted` on compaction failure, `model` on model select, `messages` on agent end, and `reason` on compaction events.
3. The earliest point to install a wrapper is `lib/extension.ts:95`. A cleaner alternative is the generated entry in `scripts/build-dist.mjs:140-151`, which covers only the dist build.
4. `lib/paths.ts:37-50` detects omp inline. It has no exported `isOmp` function.
5. In omp, `session_start` and `session_shutdown` have no fields, `/new`, `/resume` and `/fork` send `session_switch` instead, `auto_compaction_end` reports failures, and `session_compact` does fire for auto compaction.
6. omp's `on` adds handlers to a list, so one event can have several handlers. Return values only count for the `before`/`stop` events and a few others.
7. A terminal `agent_end` closes the run. A later `agent_end` can arrive only after a new `agent_start`, and a late one from the previous model loop carries `willContinue: true`.
8. A run dropped by a session transition (`/new`, `/resume`, `/fork`) or by dispose ends without any `agent_end`, so a synthesized `agent_settled` would never fire for it.
9. omp keeps one `SessionManager` object across switches and builds a new ctx object for every event. The bridge's context store keys on `ctx.sessionManager`, so an old session's ctx still counts as current after a switch.
10. The three test harnesses fake `on` with `Map.set`, so only the last handler per event is kept. An adapter that registers several handlers on one omp event would break under them.

# Pi event boundary survey: omp-telegram → omp 19.4.0

Base repo: `~/projects/omp-telegram`. omp source: `/tmp/omp-types/pkg/package/src` (abbreviated `OMP/` below). Pi types: `node_modules/@earendil-works/pi-coding-agent/dist/core/extensions/types.d.ts` (abbreviated `PI.d.ts`).

## 1. Every `pi.on(...)` registration

All registrations except one are in `registerTelegramLifecycleHooks` (`lib/lifecycle.ts:1081-1175`). It is called once, from `lib/bindings.ts:~1763` inside `registerTelegramLifecycleRuntimeHooks`. Every handler except `session_start`, `session_shutdown` and `before_agent_start` first checks `isActive(ctx)`, which is `deps.isSessionActive?.(ctx) !== false` (`lifecycle.ts:1085-1086`). That check maps to `telegramSessionContextStore.isCurrent(ctx)` (`extension.ts:~3143`).

| Event | Registered at | Implemented in | Payload fields read | Emitted by omp 19.4? |
|---|---|---|---|---|
| `resources_discover` | `lib/skills.ts:66` (only in a raw checkout, `skills.ts:63`) | returns `{skillPaths}` | none | Declared at `OMP/extensibility/extensions/types.ts:1955`; the handoff says it is never emitted |
| `input` | `lifecycle.ts:1087` | `bindings.ts:~1769` | `event.source` (`bindings.ts:1770`) | yes (`types.ts:2022`) |
| `session_start` | `lifecycle.ts:1091` | `bindings.ts:~1772` → `lifecycle.ts:664` → `connection.prepare` | `event.reason` (`lifecycle.ts:256`, `:258`). `ctx.sessionManager.getSessionFile()` when the reason is new/resume/fork/reload (`lifecycle.ts:211-217`, `:258-260`) | yes, but with **no fields** (`OMP/extensibility/shared-events.ts:35-37`) |
| `session_shutdown` | `lifecycle.ts:1094` | `bindings.ts:~1781`, `lifecycle.ts:~705` | `event.reason` (`bindings.ts:1803` checks `"quit"`; `lifecycle.ts:709` checks `!== "resume"`; `:711` checks `"quit"`; `:243`, `:247`). `event.targetSessionFile` (`lifecycle.ts:244-245`) | yes, **no fields** (`shared-events.ts:122-124`) |
| `session_before_compact` | `lifecycle.ts:1097` | `bindings.ts:1818` | `event.reason` through `Pi.getSessionCompactionReason` (`lib/pi.ts:135-145`; anything except manual/threshold/overflow becomes `"unknown"`) | yes; it has no `reason` field (`shared-events.ts:87-97`) |
| `session_compact` | `lifecycle.ts:1101` | `bindings.ts:1830` | `event.reason` through `getSessionCompactionReason` | yes; no `reason` field (`shared-events.ts:107-112`) |
| `session_compact_failed` | `lifecycle.ts:1105` | `bindings.ts:1842` | `event.aborted` (`bindings.ts:1847`). The Pi type also defines `reason`, `errorMessage`, `willRetry` and `fromExtension` (`PI.d.ts:595-607`) | **no** (no match for it anywhere in `OMP/`) |
| `before_agent_start` | `lifecycle.ts:~1118`, via `pi.on.bind(pi)` cast at `:1110-1117` | `Prompts.createTelegramProactiveBeforeAgentStartHook` (`bindings.ts:~1980`) | returns ordered system prompt blocks | yes (`types.ts:1991`) |
| `model_select` | `lifecycle.ts:1121` | `currentModelRuntime.onModelSelect` (`extension.ts:~3096`) → `lib/model.ts:91-93` | `event.model` (`model.ts:92`). Pi also has `previousModel` and `source` (`PI.d.ts:842-847`); the bridge does not read them | **no** (no match in `OMP/`) |
| `agent_start` | `lifecycle.ts:1125` | `bindings.ts:1852` | none | yes, `{type}` only (`shared-events.ts:247-249`) |
| `turn_end` (only when `deps.onTurnEnd` is set) | `lifecycle.ts:1130` | `bindings.ts:1764-1767` (steer) | `event.entries`; returns `{entries, continue}` | yes, but the omp shape is `{turnIndex, message, toolResults}` (`shared-events.ts:277-282`). There is no `entries` field and the return value is ignored (see §4) |
| `tool_execution_start` | `lifecycle.ts:1135` | `bindings.ts:~1865` | `toolCallId`, `toolName`, `args` | yes |
| `tool_execution_update` | `lifecycle.ts:1139` | `bindings.ts:~1874` | `toolCallId`, `toolName`, `partialResult` | yes |
| `tool_execution_end` | `lifecycle.ts:1143` | `bindings.ts:~1882` | `toolCallId`, `toolName`, `result`, `isError` | yes |
| `message_start` | `lifecycle.ts:1147` | `bindings.ts:1891` | `event.message.role` (`:1893`) | yes |
| `message_update` | `lifecycle.ts:1151` | `bindings.ts:~1905` | `event.assistantMessageEvent` | yes |
| `message_end` | `lifecycle.ts:1155` | `bindings.ts:~1913` | `event.message.role` and `event.message.stopReason` (`:1915-1923`) | yes |
| `ui_prompt_start` | `lifecycle.ts:1159` | `bindings.ts:~1937` | `event.kind`, `event.title` | **no** |
| `ui_prompt_end` | `lifecycle.ts:1163` | `bindings.ts:~1944` | none | **no** |
| `agent_end` | `lifecycle.ts:1167` | `bindings.ts:1953` → `lib/queue.ts:1822-1838` | `event.messages` (`queue.ts:1824`, `:2191`). **The bridge never reads `willContinue` or `awaitingAsyncWork`** (no match in `lib/`) | yes, once per model loop (§5) |
| `agent_settled` | `lifecycle.ts:1171` | `bindings.ts:1966` → `queue.ts:1844-1854` (finalizes a retained error turn) | none | **no** |

Other notes:
- `previousSessionFile` is never read in `lib/` (no match). The reason sets that drive connection handoff are in `lifecycle.ts:188-199`: replacement = resume/new/fork/reload; named replacement = new/fork/reload.
- `lib/extension.ts:229` reads `event.reason` of a journal recovery event. It is not a Pi event.
- `ctx.model` is read through `Pi.getExtensionContextModel` (`lib/pi.ts:358-362`). The current-model store falls back to it when nothing has been stored yet: `get: (ctx) => currentModel ?? getContextModel(ctx)` (`lib/model.ts:~75`).

## 2. Composition root and dist entry

**Default export** (`lib/extension.ts:91-94`):
```ts
export default function (
  pi: Pi.ExtensionAPI,
  createSettingsManager: typeof Pi.createSettingsManager = Pi.createSettingsManager,
) {
```
`index.ts:7` re-exports it as `export { default } from "./lib/extension.ts";`.

**How `pi` is passed along:**
- `extension.ts:95`: `Skills.registerTelegramSkillDiscovery(pi)`. This is the **first use of `pi`**.
- `extension.ts:96`: `Pi.createExtensionApiRuntimePorts(pi)`. These are closures over `api.*` (`lib/pi.ts:221-260`). They are called without the second argument (`commandProvider`), so the `types.isProxy` refusal at `pi.ts:238-243` does not apply, and a Proxy or wrapper object is accepted. **[INFERENCE]** No other call site passes `true`; grep found only this one.
- `extension.ts:~2849`: `Bindings.registerTelegramCommandsAndTools({ pi, ... })` registers commands and tools.
- `extension.ts:~3093`: `Bindings.registerTelegramLifecycleRuntimeHooks({ pi, ... })` → `bindings.ts:~1763` `Lifecycle.registerTelegramLifecycleHooks(pi, {...})`. This is where every `pi.on` registration happens.
- `lifecycle.ts:1110`: `pi.on.bind(pi)`. A wrapper's `on` must survive `.bind`.

**Context store:**
- Created at `extension.ts:296-301`:
  ```ts
  Lifecycle.createTelegramSessionContextStore<Pi.ExtensionContext>({
    getIdentity(ctx) { return ctx.sessionManager ?? ctx.cwd; },
  });
  ```
- Store implementation: `lifecycle.ts:396-461`. `set` bumps `generation` and stores the identity (`:436-442`). `isCurrent` compares identity and generation (`:427-435`).
- `set` is called only from the generation fence, `onSessionStart` → `store.set(ctx)` (`lifecycle.ts:502-517`, specifically `:508`). `clear` runs on shutdown (`:515`).
- The assembly that is fenced is built at `lifecycle.ts:739`.

**Earliest point to install a wrapper:** `extension.ts:94-95`, before `registerTelegramSkillDiscovery(pi)`. Replacing `pi` there with a wrapped API covers every registration. The other option is the generated entry (below), which wraps outside `lib/` but only for the dist build. Tests import `../index.ts` directly.

**`scripts/build-dist.mjs:140-151`** writes `dist/pi-telegram/index.js`:
```js
import extension from "../index.js";
import { SettingsManager } from "../lib/pi-host.js";
import * as Pi from "../lib/pi.js";
export default function (pi) {
  return extension(pi, (cwd) => Pi.createSettingsManager(cwd, SettingsManager));
}
```
`lib/pi-host.ts:7` is just `export { SettingsManager } from "@earendil-works/pi-coding-agent";`. It is only referenced by this generated entry, and it supplies the second `createSettingsManager` argument. The script syntax-checks the entry at `build-dist.mjs:160` (`node --check`).

## 3. Host detection (`lib/paths.ts:37-50`)

```ts
export function resolveAgentDir(input: TelegramAgentDirResolutionInput = {}): string {
  const env = input.env ?? process.env;
  if (env.PI_CODING_AGENT_DIR) return resolve(env.PI_CODING_AGENT_DIR);
  const execPath = input.execPath ?? process.execPath;
  const argv = input.argv ?? process.argv;
  const execBasename = execPath.toLowerCase().split(/[\\/]/u).pop() ?? "";
  const argv1Last = (argv[1] ?? "").toLowerCase().split(/[\\/]/u).pop() ?? "";
  if (execBasename.startsWith("omp") || argv1Last.startsWith("omp")) {
    return join(homedir(), ".omp", "agent");
  }
  return join(homedir(), ".pi", "agent");
}
```
- The input type is at `paths.ts:22-26` (`env`, `execPath`, `argv`), so tests can inject values.
- **There is no exported `isOmp` or host-detection function.** The check is inline, and `PI_CODING_AGENT_DIR` short-circuits before it runs. A reusable predicate would have to be extracted from lines 42-46.
- **[INFERENCE]** A structural alternative: omp's `ExtensionAPI` has members Pi lacks (for example the `pi`, `typebox`, `arktype` and `zod` injected getters at `OMP/extensibility/extensions/types.ts:~1940-1950`, and `loader.ts:224`).

## 4. omp 19.4.0 event payloads and dispatch

From `OMP/extensibility/shared-events.ts`:

| Event | Fields | Line |
|---|---|---|
| `session_start` | `{type}` only | `:35-37` |
| `session_before_switch` | `reason: "new"\|"resume"\|"fork"`, `targetSessionFile?` (resume only) | `:40-46` |
| `session_switch` | `reason: "new"\|"resume"\|"fork"`, `previousSessionFile: string\|undefined` | `:49-55` |
| `session_shutdown` | `{type}` only | `:122-124` |
| `session_before_compact` | `preparation`, `branchEntries`, `customInstructions?`, `signal`. **No `reason` or `willRetry`** (Pi has both, `PI.d.ts:573-583`) | `:87-97` |
| `session_compact` | `compactionEntry`, `fromExtension`. **No `reason` or `willRetry`** | `:107-112` |
| `agent_start` | `{type}` | `:247-249` |
| `agent_end` | `messages`, `willContinue?`, `awaitingAsyncWork?` | `:252-266` |
| `turn_start` | `turnIndex`, `timestamp` | `:270-274` |
| `turn_end` | `turnIndex`, `message`, `toolResults` | `:277-282` |
| `auto_compaction_start` | `reason: "threshold"\|"overflow"\|"idle"\|"incomplete"`, `action` | `:288-292` |
| `auto_compaction_end` | `action`, `result`, `aborted`, `willRetry`, `errorMessage?`, `skipped?` | `:295-304` |

- Mapping into extension events: `OMP/extensibility/extensions/lifecycle-mirror.ts:184-196`, and `turn_start` at `:129-130`.
- Other omp-only session events: `session_clear` (`:58`), `session_branch` (`:80-84`, which also has `previousSessionFile`), and `session_before_shutdown` (`:115-119`).
- **Not present anywhere in `OMP/`:** `model_select`, `agent_settled`, `session_compact_failed`, `ui_prompt_start` (grep returned no matches).

**Emit sites:**
- `session_start`: `OMP/modes/runtime-init.ts:214`, `modes/acp/acp-agent.ts:3356`, and `modes/controllers/extension-ui-controller.ts:438`. Each emits only `{type:"session_start"}`.
- `session_switch`: after `/new` at `OMP/session/agent-session.ts:13278-13285`, after fork at `:13408-13415`, after resume at `:15190-15197`.
- `session_before_switch`: `:13168-13178` (new), `:13348-13355` (fork), `:15020-15031` (resume, with `targetSessionFile: sessionPath`).
- **No `session_shutdown` is emitted on a switch.** `session_shutdown` comes only from `emitSessionShutdownEvent` (`runner.ts:539-551`), called during dispose (`agent-session.ts:7468`).

**`session_compact` for auto compaction: yes.**
- `#commitAutoCompactionResult` (`OMP/session/session-maintenance.ts:6719-6771`) calls `#commitCompactionEntry` with `advisorResetReason: "auto-compaction"` (`:6769`).
- `#commitCompactionEntry` emits `{type:"session_compact", compactionEntry, fromExtension}` (`:3031-3045`). That emit is detached (not awaited) when `detachExtensionEmit` is set (`:3036-3041`).
- An aborted auto compaction emits `auto_compaction_end{aborted:true}` and no `session_compact` (`:6745-6757`).
- Auto compaction also emits `session_before_compact` (`:6046-6053`; also `:2143-2150`, `:1608-1612`). A veto turns into `auto_compaction_end` (`:6061`).
- The rescue path also emits `session_compact` (`:5251-5256`).

**Where `ctx.model` comes from:**
- `ExtensionContext.model: Model | undefined` (`OMP/extensibility/extensions/types.ts:867`).
- It is a live getter: `get model() { return getModel(); }` (`runner.ts:2132-2134`). `getModel` is the runner's live `#getModel` unless a fixed model is passed (`runner.ts:2116`; `before_provider_request` and `after_provider_response` pass `model`, `:2924` and `:2961`).
- So `ctx.model` is current on every event (agent_start, turn_start, session_switch, …).

**How handlers are dispatched:**
- Signature: `on(event: "<name>", handler: ExtensionHandler<E, R>): void` (`types.ts:1955-2032`), with `ExtensionHandler<E,R> = (event: E, ctx: ExtensionContext) => Promise<R|void>|R|void` (`types.ts:1903`).
- The implementation appends to a list (`OMP/extensibility/extensions/loader.ts:245-249`):
  ```ts
  on<F extends HandlerFn>(event: string, handler: F): void {
      const list = this.extension.handlers.get(event) ?? [];
      list.push(handler);
      this.extension.handlers.set(event, list);
  }
  ```
  **One event can have many handlers.** API methods are bound to the instance (`loader.ts:233-243`), so a detached `pi.on` works.
- Generic `emit` (`runner.ts:2348-2357` → `#emitTo` `:2364-2443`): for each extension, then each handler in order, it awaits `#runHandlerWithTimeout`.
  - Return values are honored only for `session_before_*` (a `cancel` short-circuits, `:2406-2411`), `session.compacting` (`:2413-2415`) and `session_stop` (`:2417-2433`).
  - Dedicated emitters cover `before_agent_start`, `context`, `input`, `tool_call`, `tool_result`, `resources_discover` and others (`:2993`, `:2837`, `:2800`, `:2674`, `:2601`, `:2759`).
  - **`turn_end` goes through the generic emit, so its return value is ignored.** **[INFERENCE]** The bridge's steer `{entries, continue}` from `turn_end` has no effect under omp.
- A new ctx is created per emit (`ctx ??= this.createContext()`, `:2376`, `:2403`). **The ctx object identity differs on every event.**
- Per-extension delivery is serialized in emission order (`#reserveDeliveryTurns`, `:2463-2496`).
- Timeouts: 30 s per handler (`EXTENSION_HANDLER_TIMEOUT_MS`, `runner.ts:163`); 2 s for `session_shutdown`, whose handlers run in parallel (`:187`, `:2370-2382`).

## 5. Can another `agent_end` follow a terminal one in the same run?

**No, not within one run.** A terminal `agent_end` closes the run. Every later `agent_end` belongs to a new run that opens with `agent_start`. The exception is a late loop end from the previous loop, which always carries `willContinue`. Evidence from `OMP/session/agent-session.ts`:

- `#notifyExtensionsLoopEnd` (`:6470-6482`) builds every extension `agent_end`. A terminal one is sent only when `pause` is undefined:
  ```ts
  type: "agent_end",
  messages: [...messages],
  ...(pause ? { willContinue: true } : {}),
  ...(pause?.awaiting ? { awaitingAsyncWork: true } : {}),
  ```
- The only call without `pause` is in `#checkRun`, after `#closeRun()` (`:6534-6542`):
  ```ts
  const end = this.#loopEnd;
  this.#closeRun();
  ...
  void this.#notifyExtensionsLoopEnd(end.activeMessages);
  ```
- `#checkRun` returns at once if no run is active: `if (!this.#runActive || this.#isDisposed) return;` (`:6509`). `#closeRun` sets `#runActive = false; #loopEnd = undefined` (`:6553-6560`). A second terminal end therefore needs `#openRun()`, which `agent_start` processing does (`:5115-5122`, which also runs `this.#runEpoch++`) and `#endLoop` does (`:6440`).
- A late loop end from an older epoch is always sent as a pause (`:6432-6435`):
  ```ts
  if (loopEpoch !== this.#runEpoch) {
      void this.#notifyExtensionsLoopEnd(activeMessages, { awaiting: false });
      return;
  }
  ```
  So after a newer `agent_start`, a stale `agent_end{willContinue:true}` can arrive. It is never a terminal one.
- Pauses: `#pauseLoop` → `{awaiting}` (`:6455-6463`); `#wakeSources()` → `awaitingAsyncWork:true` (`:6528-6531`).

**Runs abandoned without a terminal `agent_end`:**
- `#cancelOwnAsyncJobs` calls `if (this.#runActive) this.#closeRun();` (`:3897`). The comment at `:3893-3894` says the transition "closes without `agent_end`". This runs on `/new` (`:13183`) and on resume to a different session (`:15187`).
- `beginDispose` does the same (`:7277`).

So a synthesized `agent_settled` keyed on a terminal `agent_end` never fires for a run that a switch or dispose abandons.

Delivery notes:
- `#notifyExtensionsLoopEnd` is fire-and-forget (`void`) and is not awaited by `#checkRun`. Per-extension ordering still comes from the delivery queue (§4).
- If the loop ended while the agent was detached, `#checkRun` makes up an end event with `messages: []` (`:6513-6519`). The extension `agent_end` still carries `activeMessages`.

## 6. Is one SessionManager or context object reused across `session_switch`?

**The same SessionManager is reused. The ctx object is new on every event.**
- `AgentSession.sessionManager` is `readonly` (`agent-session.ts:1072`) and assigned once (`:2283`).
- `/new` mutates it in place: `await this.sessionManager.newSession({...})` (`:13204-13207`). `SessionManager.newSession` resets internal state (`OMP/session/session-manager.ts:2794-2799`).
- Resume calls `await this.sessionManager.setSessionFile(sessionPath)` (`agent-session.ts:15116`), which mutates in place (`session-manager.ts:2687-2702`).
- The extension runner holds `private readonly sessionManager: SessionManager` (`runner.ts:916`), and each ctx gets `sessionManager: this.sessionManager` (`runner.ts:2128`).
- The runner itself is reused: the switch is emitted through the same `this.#extensionRunner` (`:13279`, `:15191`).

Effect on the bridge: the store identity `ctx.sessionManager ?? ctx.cwd` (`extension.ts:298-300`) is the same object before and after a switch. With no new `session_start`, the generation never bumps, so contexts from the old session pass `isCurrent`. Calling `set`/`clear` on `session_switch` would bump the generation (`lifecycle.ts:436-459`).

`getSessionId()` and `getSessionFile()` on that manager return the new session's values after the switch. **[INFERENCE]** This follows from the in-place mutation.

## 7. Test harnesses that drive the default export with a fake ExtensionAPI

| File | Helper | Line | What it fakes |
|---|---|---|---|
| `tests/index.test.ts` | `createIndexApiHarness()` | `:27-50` | `on` (stores in `Map<string, handler>` with **`handlers.set`, so the last handler wins**), `registerTool`, `getActiveTools`/`setActiveTools`, `registerCommand`. Returns `{tools, commands, handlers, api}` |
| | `getRequiredIndexHandler(handlers, name)` | `:52-59` | asserts the handler exists |
| | `createIndexExtensionContext()` | `:61-63` | `{}` cast to `ExtensionContext` |
| | test "wires domain bindings" | `:69-111` | **pins the exact ordered list of registered event names** at `:88-110`. An omp adapter that registers different or extra events changes this list |
| `tests/lifecycle.test.ts` | `createLifecycleApiHarness()` | `:405-413` | `on` only (Map `set`, last wins) |
| | `getRequiredLifecycleHandler()` | `:415-422` | asserts the handler exists |
| | `createLifecycleContext()` | `:424-426` | `{}` ctx |
| | uses | `:1320-1462` | drives `registerTelegramLifecycleHooks` directly with every event, `agent_settled` included (`:1462`) |
| | `runCompactionObserver(events)` | `:1081` | compaction observer driver |
| | generation fence test | `:428-450` | `createTelegramSessionContextStore` and `createTelegramSessionGenerationFence` with `{cwd}`-only contexts |
| `tests/integration.test.ts` | `createRuntimePiHarness(options)` | `:6203-6243` | `on` (Map `set`, last wins), `registerCommand`, `registerTool`, `get`/`setActiveTools`, `sendMessage`, `sendUserMessage`, `getCommands`, `getThinkingLevel`, optional `setModel`/`setThinkingLevel`. Returns `{handlers, commands, tools, pi, getActiveTools}` |
| | `createRuntimeExtensionContext(overrides)` | `:6089-6110` | ctx with `hasUI`, `cwd`, `model: undefined`, `signal`, a per-call unique `sessionManager: { getSessionId }`, `ui.{theme.fg, setStatus, notify}`, `isIdle`, `hasPendingMessages`, `abort` |
| | `createRuntimeModelContext(opts)` | `:6135-` | ctx with a model and available models |
| | extension load | `:93`, `:4923` | `runtimeTelegramExtension = (await import("../index.ts")).default`; also `(await import("../lib/extension.ts")).default(pi)` at `:8976` |
| | call pattern | e.g. `:7628`, `:10232` | `extension(pi); await handlers.get("session_start")({}, ctx); await commands.get("telegram-connect").handler("", ctx)` |

All three fakes keep one handler per event name (`Map.set`). Real omp keeps a list (`loader.ts:245-249`).