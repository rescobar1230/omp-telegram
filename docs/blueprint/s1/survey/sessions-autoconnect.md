**10-line summary**
1. The leader's live session list is `TelegramBusFollowerRegistry` (`lib/bus.ts:3332`, implemented at `:3400`). `list()` returns `TelegramBusFollowerView[]`, which has slot, cwd, sessionId, threadName, target and lastHeartbeatMs, but no busy state or queue count.
2. A follower is pruned when its heartbeat is older than 15 s (`lib/bus-leader.ts:99`, `:4535`). Followers send a heartbeat every 1 s (`lib/bus-follower.ts:3083`).
3. Capabilities are string constants (`lib/bus.ts:149-199`) declared in one list (`lib/extension.ts:65-89`, 22 of the 32-entry limit). The leader gates on both peers with `hasTelegramBusCapability`.
4. The template for a new follower RPC is `follower.setThreadDisplayMode`. Its path is the type at `lib/bus.ts:1020`, the parser at `:1325`, the leader handler at `lib/bus-leader.ts:3829`, and the caller at `lib/bus-follower.ts:3725`.
5. Built-in commands go through `TELEGRAM_RESERVED_COMMAND_NAMES` (`lib/commands.ts:1352`), the action table at `:2228`, the dispatch switch at `:2667`, and the handler map at `:4594-4652`. The closest model for `/sessions` is `/queue` with its `🔄 Refresh` button (`lib/menu-queue.ts:114`, `:283`).
6. To add a new callback prefix, you must update `TELEGRAM_OWNED_CALLBACK_PREFIXES` (`lib/routing.ts:1745`) and `docs/callback-namespaces.md`. The best boolean Settings toggle to copy is Draft previews (`lib/menu-settings.ts:496`, `:848`; `lib/config.ts:1013-1042`).
7. `autoConnect` would go at the top level of `TelegramConfig` (`lib/config.ts:191`). Config has no schema normalization; getters fall back to a default with `??`.
8. Automatic connect happens in `onSessionStart` (`lib/locks.ts:3248`). Today it only restores remembered bindings ("same-cwd", "exact-thread", follower restore-only). Explicit connect is a separate path (`lib/commands.ts:1106-1307` into `lib/locks.ts:2924`). AGENTS.md 4.2 forbids automatic startup from running the explicit-connect reset.
9. "Paired owner exists" means `configStore.getAllowedUserId() !== undefined` (`lib/config.ts:794`, `:1350`).
10. Busy state and queue count are computed only for the local process (`lib/status.ts:1885`; `lib/queue.ts:611`). Followers do not report them to the leader.

# Survey: `/sessions` overview and `autoConnect` (omp-telegram, base f1720b8)

## 1. Leader follower registry

### Types
- `TelegramBusInstanceRegistration` (`lib/bus.ts:556-572`) has these fields: `instanceId`, `previousInstanceId?`, `profileKey?`, `threadName?`, `slot?`, `cwd?`, `sessionId?`, `pid?`, `target?: TelegramTarget`, `busSocketPath?`, `registrationGeneration?`, `protocol?: TelegramBusProtocolIdentity`, `sessionGeneration?`, `processBirthId?`, `connectedAtMs`.
- `TelegramBusFollowerView extends TelegramBusInstanceRegistration` (`lib/bus.ts:574-578`) adds `registrationIncarnation?` (owned by the leader) and `lastHeartbeatMs`.
- **Missing fields:** there is no `displayTitle`, busy/idle flag or queue count. The display title is looked up when needed through `getFollowerDisplayTitle(follower)` (`lib/bus-leader.ts:1158-1167`). It matches the Workspace binding by target and returns `manualThreadName ?? displayTitle ?? threadName`.

### Registry API
- Interface: `lib/bus.ts:3332-3367`. Methods: `register`, `heartbeat`, `setThreadName`, `get`, `getByTarget`, `list`, `remove`, `clear`, `observeUnregistered`, `pruneStale`, plus the `capture*` methods.
- Implementation: `createTelegramBusFollowerRegistry` (`lib/bus.ts:3400-3554`). It is a `Map<instanceId, FollowerView>`, and `list()` returns clones (`:3527`).
- On register, any other entry with the same instanceId, profileKey or target is removed first (`:3461-3466`, overlap check `:3384-3398`).
- There is one instance per process (`lib/extension.ts:161`). The leader enumerates it through `telegramBusFollowerRegistry.list`, which is already passed to:
  - the status projection (`lib/extension.ts:751`)
  - the inbound bus projection (`:187`, `:535`, `:1398`, `:2406`)
- An existing projection that suits `/sessions`: `listTelegramThreadStatusFollowers` (`lib/threads.ts:9126-9160`). It joins followers with topic records and returns `{instanceId, cwd, lastHeartbeatMs, target, protocol, slot, threadName, status}`.
  - Its `status` field is the topic-record status (`TelegramTopicTargetStatus`, `lib/threads.ts:93-100`: active/offline/stale/…), not busy/idle.
  - `getBusFollowers()` (`lib/threads.ts:8942`) overlays the display title.
  - `/telegram-status` prints this list in `buildTelegramBusFollowerLines` (`lib/status.ts:1315-1340`).

### Staleness and liveness
- `TELEGRAM_BUS_FOLLOWER_STALE_AFTER_MS = 15_000` (`lib/bus-leader.ts:99`). It can be overridden through `deps.followerStaleAfterMs` (`:4464`).
- The prune loop runs every `followerPruneIntervalMs ?? 1000` (`:4463`) and calls `followerRegistry.pruneStale(now, staleAfterMs)` (`:4535`). The rule is `now - lastHeartbeatMs > staleAfterMs` (`lib/bus.ts:3540-3549`).
- The follower heartbeat interval is `deps.heartbeatMs ?? 1000` (`lib/bus-follower.ts:3083`). The heartbeat timeout is `TELEGRAM_BUS_LEADER_STALE_HEARTBEAT_MS = 8_000` (`lib/locks.ts:53`, `lib/bus-follower.ts:128`).
- Heartbeat handler (`lib/bus-leader.ts:4016-4062`):
  - It checks generation through `resolveRegisteredTelegramBusFollower`.
  - It updates `lastHeartbeatMs`.
  - It replies with `{displayTitle?, threadCapability?, eligibleElectionSlots}`. The follower reads these at `lib/bus-follower.ts:3197-3226`.
- Graceful exit sends `follower.disconnect` (`lib/bus-leader.ts:3971`).
- **Leader entry:** the leader is not in the registry. Its own slot, cwd, session and target come from `telegramBusLeaderState` (`lib/extension.ts:745-746`: `getLeaderIdentity`, `getLeaderTarget`). A full `/sessions` list must merge the leader row with the registry list. [INFERENCE: the exact fields of the leader identity were not read.]

### Capabilities
- Constants: `lib/bus.ts:149-199`. The protocol version is a `const` with value 3 (`:147`).
- Identity: `createTelegramBusProtocolIdentity` (`lib/bus.ts:427-448`) de-duplicates and sorts the list. It throws if there are more than 32 entries or an entry is not lowercase canonical.
- Declared capabilities: `lib/extension.ts:65-89`. There are 22 entries, so 10 are free.
- Checks:
  - `hasTelegramBusCapability(identity, cap)` (`lib/bus.ts:465-470`)
  - `hasTelegramBusSharedCapabilities(local, remote, required)` (`:477-491`)
- Registration compatibility (`getTelegramBusProtocolCompatibility`, `lib/bus.ts:493-528`) requires the same protocol version and `durable-follower-admission-v1`. Other capabilities are checked where they are used. For example:
  - The register handler checks the display mode, workspace reader, `workspace-follower-auto-connect-v1` for `follower.restoreWorkspace`, and `explicit-connect-recovery-v1` for `recoverConnection` (`lib/bus-leader.ts:3548-3603`).
  - The display mode toggle refuses if any listed follower lacks the capability (`lib/bus-leader.ts:668-689`).

### Adding a follower to leader RPC: worked example `follower.setThreadDisplayMode`
1. **Envelope type:** a union arm in `TelegramBusEnvelope` (`lib/bus.ts:1020-1026`): `{kind, requestId, instanceId, registrationGeneration, mode}`.
2. **Wire parser:** `parseTelegramBusEnvelope` switch, `case "follower.setThreadDisplayMode"` (`lib/bus.ts:1325-1343`). It checks every field strictly. An unknown kind returns `undefined` and is rejected.
3. **Leader handler:** `createTelegramBusLeaderEnvelopeHandler` switch (`lib/bus-leader.ts:3829-3880`). It:
   - fences the epoch and registration generation with `current()`
   - requires the capability on both the leader protocol and `follower.protocol`
   - calls `deps.applyThreadDisplayMode`
   - replies `{kind:"bus.ack", ok, result:{mode}}`
   - rejects through `rejectTelegramBusRequest`

   The deps interface is `TelegramBusLeaderEnvelopeHandlerDeps` (`lib/bus-leader.ts:3068-3160`).
4. **Follower caller:** in the registration runtime, `setThreadDisplayMode(mode)` (`lib/bus-follower.ts:3725-3784`). It:
   - requires an active socket, generation and `registrationState.isRegistered()`
   - checks the capability locally and against `registrationState.getLeaderProtocol()`
   - calls `sendTelegramBusLocalEnvelope({socketPath, timeoutMs: registrationTimeoutMs, envelope: {..., auth}})`
   - checks generation again after the await
   - validates `response.result`

   It is exposed on the runtime interface at `lib/bus-follower.ts:223`.
5. **Composition:** `lib/extension.ts:1286-1289`. The function uses `telegramBusLeaderRuntime.setThreadDisplayMode` when this process leads, and `telegramBusFollowerRegistration.setThreadDisplayMode` otherwise.

AGENTS.md 4.2 (line 84) says only `follower.register`, `follower.restoreWorkspace` and `bus.probe` are bootstrap requests. Every other request needs exact live-registry generation authority. A new `follower.listSessions` must therefore use the same `resolveRegisteredTelegramBusFollower` check as the heartbeat (`lib/bus-leader.ts:4017-4023`).

## 2. Telegram commands and menus

### Parse and dispatch chain
1. `parseTelegramCommand(text)` (`lib/commands.ts:2109`).
2. Reserved names: `TELEGRAM_RESERVED_COMMAND_NAMES` (`lib/commands.ts:1352-1368`), with the type `TelegramReservedCommandName` (`:1370`). `getTelegramReservedCommandNames()` (`:624`) adds extension names.
3. Action union `TelegramCommandAction` (`lib/commands.ts:1393-1410`), table `TELEGRAM_COMMAND_ACTIONS` (`:2228-2244`, `satisfies Record<TelegramReservedCommandName, …>`, so a new name must be added there), and `buildTelegramCommandAction` (`:2246`).
4. Handler deps `TelegramCommandActionDeps` (`lib/commands.ts:1412-1432`). The switch is `executeTelegramCommandAction` (`:2667-2721`).
5. Handler map in `handleTelegramCommandRuntime` (`lib/commands.ts:4594-4652`). Menu commands use `scheduleTelegramCommandEffect(ctx, "<name>", "menu-render", deps, () => deps.openXMenu(msg, ctx), assertExecutionCurrentFor(msg))`. See `handleQueue` at `:4594`, `handleStatus` at `:4607`, `handleSettings` at `:4642`.
6. Command list (`lib/commands.ts`):
   - Native bot menu: `TELEGRAM_BUILTIN_BOT_COMMANDS` (`:548-600`).
   - Full catalogue and emoji extras: `TELEGRAM_SLASH_CATALOGUE_BUILTINS` / `_EXTRAS` (`:2149-2162`).
   - Emoji map: `TELEGRAM_COMMAND_EMOJI` (`:464-479`).
7. Routing classifiers that must learn a new menu command:
   - `classifyStagedMenu` (`lib/routing.ts:3199-3204`: status/model/thinking/queue → "menu")
   - `prepareSelectedMenuCommand` allow-list (`lib/commands.ts:4140`)
   - `prepareSelectedPlan` (`:3600`)

   These cover the live-rebind and held-command paths. Held menu aliases are gated by `getTelegramBusHeldCommandCapabilities` (`lib/bus.ts:200-204`).
8. **Where a command runs:** before running a command, the leader looks up which process owns the target. It uses `getTelegramFollowerTargetOwnership` (`lib/bus.ts:600-645`, called from `lib/routing.ts:1283` and `lib/updates.ts:1664`). Updates in a follower's Thread are forwarded with `leader.forwardMessage` / `leader.forwardCallback`.
   - [INFERENCE: so `/sessions` typed in a follower's Thread runs on the follower, which has no registry. It needs either a `follower.listSessions` RPC or a leader-only reply.]

### Menu sections, buttons and callback namespaces
- Owned prefixes: `TELEGRAM_OWNED_CALLBACK_PREFIXES` (`lib/routing.ts:1745-1759`). A new `sessions:` prefix must be added here. Otherwise the fallback at `:7850` turns the callback into a `[callback] …` prompt.
- Callback chain (`lib/routing.ts:7839-7848`): compact → `queueMenuCallbackHandler` → `settingsMenuCallbackHandler` → fallback. Both handlers are wired at `lib/extension.ts:1627-1629`.
- Main/status menu: `handleTelegramMenuCallbackRuntime` (`lib/menu.ts:405`) handles `menu:back` and `section:`. `menu:model|thinking|settings` and `status:*` are handled at `lib/menu-status.ts:58-111`.
- Main-menu keyboard: `buildStatusReplyMarkup` (`lib/menu-status.ts:114-169`) builds Model → Thinking → `⌛/⏳ Queue: N` (`menu:queue`) → pending cancellations → extension section rows → `⚙️ Settings`. A `Sessions: N` row would go here.
- Extension sections are an alternative path: `docs/sections.md`, plus `getTelegramSectionMainMenuRows` and `section:<token>:<action>` (`lib/menu.ts:428-480`).
- `docs/callback-namespaces.md:23` lists the reserved prefixes. A new owned prefix must be listed there (`docs/ui-style.md` last line).
- Emoji registry (`docs/ui-style.md` "Domain Markers"):
  - `📊` = status/overview
  - `🔄` = refresh
  - `🧵` = thread/session row
  - `📡` = transport
  - `⏳` / `⌛` = busy / idle
  - Submenus start with `⬆️ Main menu`. Navigation answers without a toast.

### Closest model for `/sessions` with a refresh button: `/queue`
- Command: `handleQueue` (`lib/commands.ts:4594-4603`) calls `deps.openQueueMenu`.
- Keyboard: `buildTelegramQueueMenuReplyMarkup` (`lib/menu-queue.ts:103-130`). Row 1 is `⬆️ Main menu` (`menu:back`). Then comes the refresh row `{text:"🔄 Refresh", callback_data:"queue:refresh[:i]"}` (`:110-114`), then one row per item.
- Callback handling: the main-menu entry is `menu:queue` / `status:queue` (`lib/menu-queue.ts:795-813`). The refresh callback is matched by `/^queue:refresh(?::(\d+))?$/` (`:283-293`) and edits the message in place through `updateTelegramQueueMenuList`.
- The runtime is `MenuQueue.createTelegramQueueMenuRuntime` (`lib/extension.ts:1269`).

## 3. Config

- Schema: `TelegramConfig` (`lib/config.ts:191-233`). Shared settings sit at the top level: `assistant{draftPreviews,rendering,activity,timeInjection}`, `voice`, `time`, `threads{automaticCleanup?, displayMode?}`, `profiles`.
  - `TelegramBotProfile` (`:247-252`) holds per-profile identity and owner only. The comment at `:241-246` says shared settings never go into profiles.
  - `autoConnect` belongs at the top level (for example `connection.autoConnect` or `threads.autoConnect`). [INFERENCE: naming choice.]
- Normalization: there is no schema validation. `readTelegramConfig` does `JSON.parse` (`lib/config.ts:403-445`) and moves invalid files aside. `normalizeTelegramDefaultProfileConfig` (`:577-628`) only moves the legacy root identity and drops retired `proactivePush`. Typed getters fall back to defaults:
  - `resolveTelegramThreadDisplayMode` (`:149-156`, invalid → "letters")
  - `createTelegramAutomaticThreadCleanupChecker` (`:1261`, `?? true`)
  - Draft previews (`:1013-1024`, legacy keys → `true`)
- Persistence: `configStore.persist(config, {isCurrent?})` writes atomically inside a file transaction (temp file then rename, mode 0600, `:497-517`). It merges deltas against the latest disk state (`mergeTelegramConfigDelta`, `:449-482`). Setters call `loadLatestTelegramConfig`, then `configStore.set`, then `persist` (draft previews `:1027-1042`, cleanup `:1281-1293`). The fenced variant is `setTelegramThreadDisplayMode` (`:158-186`).
- Controls bundle: `createTelegramConfigControls` (`lib/config.ts:1295-1325`) is spread into the settings runtime at `lib/extension.ts:1306` (`...configControls`).
- **Closest boolean toggle: Draft previews.**
  - State/mutation deps: `areDraftPreviewsEnabled` / `setDraftPreviewsEnabled` (`lib/menu-settings.ts:32`, `:43`).
  - List row: `📝 Draft previews: on|off` → `settings:open:draft-previews` (`:363-366`).
  - Detail card text: `buildDraftPreviewsSettingsText` (`:254-263`).
  - On/Off pair: `buildDraftPreviewsSettingsReplyMarkup` (`:496-514`), `🟢 On`/`⚫️ Off` and `⚫️ On`/`🟡 Off`, with `⬆️ Back` → `settings:list`.
  - Open callback `:777-783`. Set callback `:847-861` (`setDraftPreviewsEnabled`, re-render, toast `Draft previews enabled|disabled`).
  - Runtime wiring `:981`, `:1066`.
  - The automatic-cleanup toggle (`:465-494`) follows the same pattern under `threads.*`.
- Tests: `tests/menu-settings.test.ts`
  - `:179` "Draft preview settings identify on as the default…"
  - `:188` "Settings menu text and reply markup expose built-in controls" (asserts `settings:open:draft-previews` at `:203`)
  - `:311` "Settings callback action mutates live settings…"
  - `:457` runtime test
- Config tests: `tests/config.test.ts`
  - `:120` "Thread display mode is shared top-level config, never profile state"
  - `:827` "settings setters reload before scoped writes"
  - `:952` draft previews default

## 4. Startup connect

- **`/telegram-connect`** (`lib/commands.ts:1106-1307`):
  1. Checks the session and context generation (`isCurrent`).
  2. Parses `--name`.
  3. Activates a profile (default or the one selected in the UI, `:1185-1235`).
  4. Checks `hasBotToken`.
  5. Calls `deps.startPolling(ctx, {forceFreshLeaderThread:true, assertAuthority})` (`:1263`). If `canTakeover`, it asks for confirmation and retries with `force:true`.
  6. On success, calls `queueAgentConnectionContext(true)`.
- **Locked start** (`lib/locks.ts:2924-…`): `prepareConnection` (the explicit-connect damaged-state reset) runs only when `!options.election` (`:3012`). It then tries `lock.acquire`.
  - If another live owner holds the lock, it registers as a follower through `registerFollower(ctx, owner, {recoverConnection: forceFreshLeaderThread ? true : undefined, readiness})` (`:3065-3071`).
  - `recoverConnection` becomes the `follower.register.recoverConnection` flag gated by `explicit-connect-recovery-v1` (`lib/bus-leader.ts:3569-3570`).
- **Automatic restore at `session_start`:** Pi's `session_start` hook (`lib/lifecycle.ts:1091`) reaches `lockedPollingRuntime.onSessionStart` (`lib/locks.ts:3248-3363`).
  - `automaticStartup = "same-cwd"` when the lock is stale with the same cwd (`:3255`).
  - `automaticStartup = "exact-thread"` when a sessionId exists, `canAutoStartSession` is set, and the lock is inactive or stale (`:3256-3257`).
  - `canRestoreRememberedFollower = state.kind === "active-elsewhere" && restoreFollowerWithOwner` (`:3261-3263`).
  - If none of these apply, it returns without doing anything (`:3264-3271`).
  - The follower path calls `restoreFollowerWithOwner(ctx, state.lock)` (`:3292-3313`). That goes through `threadAwarePollingPorts.restoreFollowerWithOwner` (`lib/polling.ts:1338-1364`), which requires `threadMode === "enabled"` and `hasRememberedWorkspaceBinding(ctx)`. Then it calls `registerWithLeader(ctx, owner, {restoreWorkspace:true})` (`lib/extension.ts:2456-2460`), which sends `follower.restoreWorkspace` and is gated by `workspace-follower-auto-connect-v1`.
  - The leader path calls `canAutoStartSession` (`lib/polling.ts:1369-1374`), which requires a remembered binding. Then it calls `lock.acquire({automaticResume:true})` and `runOwnedPollingStart(ctx,{automaticStartup})` (`lib/locks.ts:3316-3346`).
  - `startPolling` refuses automatic startup without a remembered binding (`lib/polling.ts:1204-1209`). Downstream, `sync.ts:850-869` sets `existingBindingOnly: !!automaticStartup`.
- **Documented gates:**
  - AGENTS.md 4.2 (line 80): explicit `/telegram-connect` alone grants the reset of untargeted Thread-creation metadata and the damaged-state reset. "Automatic startup/re-registration and Restore-only admission cannot grant that reset."
  - AGENTS.md line 83: how an instance came online may decide only "online + which binding/slot/target". Only the connect-time gates may observe it: remembered-binding restore admission, restore/recovery envelope flags, capability negotiation, and predecessor handoff.
  - `docs/multi-instance-bus.md:92`: only a manual `follower.register` carries `recoverConnection`.
  - `docs/multi-instance-bus.md:229`: startup restore is restore-only and must not allocate a fresh binding.
  - `docs/architecture.md:1217`: same rule as `:92`.
- **Where an `autoConnect` hook belongs:**
  - [INFERENCE] In `createTelegramLockedPollingRuntime.onSessionStart` (`lib/locks.ts:3248`), as a new branch when none of the existing restore conditions apply and the config flag is on. It would call the same `start(ctx, {})` path without `forceFreshLeaderThread`, so `recoverConnection` stays absent.
  - It must not run `prepareConnection` and must not carry `recoverConnection`. In `start`, `prepareConnection` runs whenever `!options.election`, so an auto-connect variant needs its own option to skip it.
  - It must still allocate a fresh binding. That conflicts with the documented "restore-only" startup rule (`docs/multi-instance-bus.md:229`), so the docs must change explicitly.
  - Note: `canAutoStartSession`, `hasBotToken` and `captureConfigScope` are already deps there.
- **"Paired owner exists" check:**
  - `configStore.getAllowedUserId()`, which returns `getEffectiveConfig().allowedUserId` (`lib/config.ts:794`).
  - `getTelegramAuthorizationState` (`:1350-1361`): `undefined` means "pair".
  - Status projection: `paired: !!config.allowedUserId` (`lib/status.ts:819`).
  - Automatic Workspace recovery already requires `target.chatId === getAllowedUserId()` (`lib/sync.ts:986`).

## 5. Per-session status

- Idle/busy:
  - `Pi.isExtensionContextIdle` is aliased as `isIdle` (`lib/extension.ts:434`).
  - The status HTML summary: compacting → pending → active → idle (`buildStatusSummary`, `lib/status.ts:1885-1891`).
  - The status-bar phase uses `getTelegramStatusBarProcessingStatus` (`lib/status.ts:1221-1231`): model / active / dispatching / queued.
- Queue count:
  - `Queue.createTelegramQueueItemCountGetter` (`lib/queue.ts:611-615`) counts items that are not skipped and not steer-attempted (`countExecutableTelegramQueueItems`, `:604-609`).
  - Wired as `getQueueItemCount` (`lib/extension.ts:1209`).
  - The status bar's `queuedItemCount` excludes the pending dispatch head (`lib/status.ts:800-806`).
- **Followers do not report these to the leader.** The heartbeat envelope carries only `instanceId`, `registrationGeneration` and `sentAtMs` (`lib/bus.ts:1006-1012`). The registry view has no busy or queue fields. The `status` in `/telegram-status` follower lines is the topic-record status (`lib/threads.ts:9156`).
- To report them, either:
  - extend the heartbeat envelope with optional `{busy, queued}` behind a new capability. Its parser is strict (`parseFollowerPresenceEnvelope`, `lib/bus.ts:3622-3638`), so the parser and the registry `heartbeat` must change; or
  - have the leader query each follower over a leader→follower RPC. [INFERENCE: design options.]

## 6. Tests

- `tests/bus-leader.test.ts`
  - Helper wrappers that inject `TEST_BUS_PROTOCOL_IDENTITY` (`:342-350`): `createTelegramBusLeaderEnvelopeHandler` (`:352`) and `createTelegramBusLeaderRuntime` (`:391`).
  - `:3360` "Bus leader envelope handler registers and heartbeats followers": register then heartbeat, asserts the `registry.get` shape and `eligibleElectionSlots`.
  - `:3735` display-mode capability gating.
  - `:3959` heartbeat relay of thread capability.
  - `:3978` unknown heartbeat rejection.
  - `:5892` display titles through heartbeat ACKs.
  - `:7152`, `:7178`, `:7218` stale tolerance and pruning.
  - `:8024` stop clears the registry.
- `tests/bus-follower.test.ts`
  - `:2747` "Native registration carries explicit connect recovery but never adds it to restore-only or automatic registration".
  - `:2777` restore-only exits quietly without a remembered Workspace.
- `tests/locks.test.ts`
  - `:4400` auto-start only from an owned lock.
  - `:4436` "auto-connects a remembered follower under a live leader" (`createTempLockPath`, `createTelegramLockRuntime`).
  - `:4486` refused restore.
  - `:4516` auto-start does not block session init.
- `tests/polling.test.ts:1283`: "Thread-aware polling auto-restores followers only for remembered Workspaces".
- `tests/integration.test.ts`
  - Helpers: `createRuntimePiHarness` (`:6203`), `createRuntimeTelegramConfigFixture` (`:5925`), `createRuntimeExtensionContext` (`:6089`), `createRuntimeTelegramApiResponse` (`:6071`), `createRuntimeDeferredResponse` (`:6063`), `setTestFetch` (from `tests/fixtures/shared.ts`), `waitForCondition` (`:5830`).
  - `:7265` "Graceful follower disconnect persists intent and deletes through its live leader": a real `Bus.createTelegramBusLocalServer` plus `BusLeader.createTelegramBusLeaderEnvelopeHandler`.
  - `:19231` "Extension runtime handles immediate status before queued prompt after agent end": the full `session_start` → `telegram-connect` → `/status` update flow (`:19313`).
- `tests/commands.test.ts`
  - `:352` bot command definitions.
  - `:1798` slash parsing.
  - `:2047` and `:6797` iterate over `TELEGRAM_RESERVED_COMMAND_NAMES`, so a new name affects them.
  - `:6774` slash discovery.
- `tests/routing.test.ts:4588`: unknown slash commands are answered with the catalogue.
- `tests/menu-settings.test.ts`: see §3.