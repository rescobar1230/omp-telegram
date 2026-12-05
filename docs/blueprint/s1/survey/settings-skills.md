**10-line summary**
1. **Settings normalizer fails under omp.** The omp shim returns an omp `Settings` object. That object has `flush()` but no `getEnabledModels`/`setEnabledModels` and no key-based `get`/`set`. `normalizeSettingsManager` therefore throws at `lib/pi.ts:313-316`.
2. **Fix path for settings:** use `cfgEnabledModels` from `@earendil-works/pi-coding-agent/config/model-settings`, or `lookup("enabledModels")` from `.../config/registry`. omp rewrites either import to the host's own copy. Its value is `string[]`, read with `.get(settings)` and written with `.set(settings, v)`. Use the `Settings` instance from `SettingsManager.create(cwd)` as the scope.
3. **Do not use `pi.pi.settings`.** It is the process-global settings object, not the current session's.
4. **Skills: no code change needed.** `omp plugin link` puts the package in `~/.omp/plugins/node_modules/<name>`. omp then scans `<root>/skills/*/SKILL.md`, which finds all 4 bundled skills exactly once.
5. **`pi.skills` is ignored by omp** (`./dist/skills` is never scanned). `resources_discover` is never fired either: its emitter has no caller.
6. **Drop the handoff plan to symlink skills into `~/.omp/agent/skills`.** It would create name collisions with the copies omp already finds.
7. **Native lock always refuses Bun** (`process.versions.bun` check). It only loads when `<agentDir>/telegram-kernel-cutover/` exists; without it, the plain file-lock path runs and nothing changes.
8. **When the cutover directory exists, state transactions fail under omp.** The error is `TelegramKernelBackendError` with code `kernel-backend-refused` and reason `unsupported-host`.
9. **`before_agent_start` already works.** omp passes `systemPrompt: string[]` and accepts `{systemPrompt?: string[] | string, message?}`. The Telegram hook takes its array branch and returns `[...base, suffix]`.
10. **`before_agent_start` gaps:** omp sends no `systemPromptOptions` or `messageType` and adds `reason: "prompt"|"revive"`. omp throws away the result on `revive`. No change is needed.

---

# Survey: settings, skills, native lock, before_agent_start (omp 19.4.0)

Paths starting with `omp/` mean `/tmp/omp-types/pkg/package/`.

## 1. Settings normalizer (`lib/pi.ts`)

**The port type it returns** (`lib/pi.ts:86-91`):
```ts
export interface PiSettingsManager {
  reload: () => Promise<void>;
  flush: () => Promise<void>;
  getEnabledModels: () => string[] | undefined;
  setEnabledModels: (patterns: string[] | undefined) => void;
}
```

**What it accepts from the host** (`lib/pi.ts:268-275`, `HostSettingsManager`): optional `reload`, `flush`, `getEnabledModels`, `setEnabledModels`, `get(key)`, `set(key, value)`.

**Signature:** `export function normalizeSettingsManager(manager: unknown): PiSettingsManager` (`lib/pi.ts:290`).

**Rules it enforces:**
- Throws unless `manager` is an object (`:291-293`).
- Throws unless `flush` is a function (`:295-297`).
- **Read:** uses `getEnabledModels()`; otherwise `get("enabledModels")` (`:298-303`).
- **Write:** uses `setEnabledModels(p)`; otherwise `set("enabledModels", p ?? [])` (`:304-310`).
- Throws "Host settings manager must provide enabled-model read and write capabilities." if neither read nor write exists (`:311-315`).
- `reload` is optional and skipped when missing (`:318-320`).
- `readEnabledModels` throws `TypeError` on any value that is not a string array (`:277-288`).

**Factory:** `createSettingsManager(cwd, hostFactory?)` (`lib/pi.ts:329-340`).
- `hostFactory` defaults to a lazy `import("@earendil-works/pi-coding-agent").SettingsManager`.
- It calls `normalizeSettingsManager(await factory.create(cwd))`.

**Callers:**

| Site | Use |
|---|---|
| `scripts/build-dist.mjs:133-141` | Generated `dist/pi-telegram/index.js` passes `(cwd) => Pi.createSettingsManager(cwd, SettingsManager)`. `SettingsManager` comes from `lib/pi-host.ts:7` (`export { SettingsManager } from "@earendil-works/pi-coding-agent"`). |
| `lib/extension.ts:91-95` | Default export `(pi, createSettingsManager = Pi.createSettingsManager)`. |
| `lib/extension.ts:1216-1220` | `Menu.createTelegramModelMenuStateBuilder({ runtime, createSettingsManager, getActiveModel })`. |
| `lib/menu-model.ts:111-116` | Narrower `MenuSettingsManager`: optional `reload`/`flush`/`setEnabledModels`, required `getEnabledModels`. |
| `lib/menu-model.ts:569-580` | `await deps.createSettingsManager(ctx.cwd)`. `reloadSettings` calls `settingsManager.reload?.()`; `getConfiguredScopedModelPatterns` calls `getEnabledModels()`. |
| `lib/extension.ts:1695-1698` | `Pi.createScopedModelPatternPersister({ createSettingsManager, clearCachedModelMenuInputs })`. |
| `lib/pi.ts:342-356` | Persister: `setEnabledModels(patterns.length > 0 ? patterns : undefined)`, then `await flush()`, then clears the cache. |
| `tests/pi.test.ts:467-506` | Tests both the legacy shape (`getEnabledModels`/`setEnabledModels`) and the generic shape (`get`/`set`). The generic one expects `set:enabledModels:[]` for `undefined`. |
| `tests/pi.test.ts:459-465` | Test that the compiled entrypoint supplies the loader-mapped `SettingsManager`. |
| `tests/integration.test.ts:10699-10702`, `:12989-12991` | Mocks `createSettingsManager` to return `normalizeSettingsManager({ flush, getEnabledModels, setEnabledModels })`. |

## 2. omp settings

### Legacy shim
`omp/src/extensibility/legacy-pi-coding-agent-shim.ts:838-846`:
```ts
export const SettingsManager = {
	create(cwd?: string, agentDir?: string): Settings & LegacyShellAccessors {
		return withLegacyShellAccessors(findScopedSettings(cwd, agentDir) ?? Settings.isolated());
	},
	inMemory(): Settings & LegacyShellAccessors { ... },
} as const;
```
- It adds only `getShellPath()` and `getShellCommandPrefix()` (`:821-836`).
- `findScopedSettings` (`omp/src/config/settings.ts:4591-4612`) picks, in order:
  1. The active extension session's `Settings`, held in AsyncLocalStorage (set by `withActiveSettings`, `:4563`).
  2. The newest live instance whose `getCwd()` matches `cwd`.
  3. Otherwise `undefined`, so the shim falls back to `Settings.isolated()`. That instance is in-memory (`inMemory: true`, `:992-1000`), so writes never reach disk.
- Event handlers run inside `withActiveSettings(this.settings, …)` (`omp/src/extensibility/extensions/runner.ts:2278`). Slash commands run inside `runScoped` (`:2083`) and through `agent-session.ts:10674`.
- `[INFERENCE]` Async work started inside a handler, such as the Telegram poll loop, probably inherits that scope. Work started outside one may land in the cwd-match or isolated fallback.

**What `Settings` has** (`omp/src/config/settings.ts:787+`):
- `flush(): Promise<void>` (`:1606`)
- `reloadFromDisk(opts?)` (`:1690`)
- `getCwd()` / `getAgentDir()` (`:1936-1942`)
- `getGlobalSettings()` / `getProjectSettings()` (`:1968`, `:1989`)
- `writeValue` / `unsetGlobalValue` (`:1305`, `:1332`)

**What it does not have:** `reload`, `get(key)`, `set(key, v)`, `getEnabledModels`, `setEnabledModels`. A grep for method declarations of these names in `settings.ts` matches only the `isMirror` and `revision` getters and the proxy trap at `:4648`.

Result against the normalizer: `flush` passes the check, read and write are both `undefined`, and it throws at `lib/pi.ts:311-315`. `reload` would be silently skipped, because omp calls it `reloadFromDisk`.

### Registry
- `lookup(id: string): AnySetting | undefined` (`omp/src/config/registry.ts:882-884`). `AnySetting = Setting<unknown>` (`:862`).
- **Handle methods:**
  - `get(scope: ScopeLike): T` (`:280`; `Setting` overrides it at `:596`)
  - `set(scope, value)`: writes the **global** layer; `undefined` calls `unsetGlobalValue` (`:775-778`)
  - `unset(scope)` (`:794`)
  - `setMember(scope, item, {member})` (`:814`)
  - `override(scope, value)`: runtime only, not persisted (`:785`)
  - `listen(scope, cb)` (`:313`)
- **Scope type:** `export type ScopeLike = Settings | SettingsScope` (`:233`). `SettingsScope` is `{ readonly settings: Settings; addDisposer?(...) }` (`:226-231`). `settingsOf` unwraps `.settings` (`:235-237`).
- **`cfgEnabledModels`** (`omp/src/config/model-settings.ts:107-112`):
  ```ts
  export const cfgEnabledModels = register({
  	id: "enabledModels",
  	type: "array",
  	default: EMPTY_STRING_ARRAY,
  	pathScoped: { valuesKey: "models" },
  });
  ```
  - The value type is `string[]`; the default is `[]` (`EMPTY_STRING_ARRAY: string[]`, `:32`).
  - Path-scoped entries `{ path…, models: [...] }` are resolved against the instance cwd when read (`settings.ts:679-707`).
  - `get` never returns `undefined`: "unset" reads as `[]`.

### Can an extension import the registry?
- **Package exports:** `"./config/*"` maps to `./src/config/*.ts` (`omp/package.json`, exports block). So `@oh-my-pi/pi-coding-agent/config/registry` and `.../config/model-settings` are public.
- **Import rewrite:** `legacy-pi-compat.ts` treats the `oh-my-pi`, `mariozechner` and `earendil-works` scopes as aliases (`:877`) for `pi-coding-agent` (`:884`). `remapLegacyPiSpecifier` (`:1190-1202`) rewrites `@earendil-works/pi-coding-agent/config/model-settings` to `@oh-my-pi/pi-coding-agent/config/model-settings`.
- **Root import:** only the package root is overridden, to the shim (`:1157`). Subpaths resolve to the host's copy (`:1223-1229`).
- **Compiled binary:** `scripts/legacy-pi-virtual-module.ts:180-262` expands non-root wildcard exports such as `config/*` into bundled module keys, so the subpath works in a compiled binary too.
- **Same instance, no duplicate registration.** The host's module instance is used, so `register()` does not throw "registered twice" (`registry.ts:874`).
- **Typecheck caveat `[INFERENCE]`:** the Pi peer package `@earendil-works/pi-coding-agent` probably lacks this subpath. A typecheck shim or a dynamic import will likely be needed.

### Where to get the scope
- `ExtensionAPI.pi: typeof PiCodingAgent` (`types.ts:1949`) is the package root index. That index exports `{ Settings, settings }` (`omp/src/index.ts:29`), and `settings` is the **global singleton proxy** (`settings.ts:4647-4666`), not the session's. `ExtensionAPI` and `ctx` have no per-session settings field (grep for `settings:` in `types.ts` found none).
- Recommended scope: the `Settings` returned by the shim's `SettingsManager.create(ctx.cwd)`, which the code already obtains through `lib/pi-host.ts`.

Mapping to the normalizer:

| Normalizer op | omp equivalent |
|---|---|
| read | `cfg.get(s)` (returns `[]`, not `undefined`) |
| write | `cfg.set(s, patterns ?? undefined)`; `undefined` removes the global key |
| reload | `s.reloadFromDisk()` |
| flush | `s.flush()` |

## 3. Skills

**Repo side:**
- `lib/skills.ts:58-70` registers `resources_discover`, returning `skillPaths: [<pkgRoot>/skills]`. It does this **only** when `isRawTelegramExtensionCheckout` is true, i.e. the package's parent directory is `<agentDir>/extensions` or `<cwd>/.pi/extensions` (`:40-51`). It is called at `lib/extension.ts:95`.
- `package.json` declares `"pi": { "extensions": ["./dist/pi-telegram/index.js"], "skills": ["./dist/skills"] }`.
- `scripts/build-dist.mjs:147` copies `skills/` into `dist/skills/`.
- Source `skills/` holds `telegram-bridge`, `show-me`, `generated-control-surface` and `generative-apps`. Each has `name` and `description` frontmatter.

**How omp finds them:**
- **No `resources_discover` event.** `ExtensionRunner.emitResourcesDiscover` (`runner.ts:2745-2788`) has no caller anywhere in `omp/src`; a grep found only its definition.
- **`pi.skills` is ignored.** `PluginManifest` (`omp/src/extensibility/plugins/types.ts:27-50`) has no `skills` field; the manifest is `pkg.omp || pkg.pi` (`loader.ts:202`). `./dist/skills` is never scanned.
- **The `omp-plugins` provider loads skills from a package root.**
  - `loadSkills` (`omp/src/discovery/omp-plugins.ts:68-82`) runs `scanSkillsFromDir({ dir: path.join(root.path, "skills"), requireDescription: true, pluginName: root.name })`.
  - The roots come from `allowedRoots(ctx, "skills")` (`:58-62`). That calls `listOmpExtensionRoots` filtered by `legacyProviderAllowed`, which returns true when there is no root `plugin.json` (`agent-plugin-format.ts:546-551`, `:502-511`). This repo has no `plugin.json`, `.omp-plugin` or `.claude-plugin`.
  - `listOmpExtensionRoots` (`omp-extension-roots.ts:260-344`) combines three sources: explicit/CLI `-e` roots, the configured `extensions:` setting, and installed plugins. It drops duplicates by path, first seen wins.
- **Linked packages qualify.**
  - `PluginManager.link` symlinks the repo to `getPluginsNodeModules()/<pkg.name>` and records it in `omp-plugins.lock.json` (`manager.ts:903-944`).
  - `collectPluginsAtRoot` keeps lockfile-only entries when they are symlinks and the package has an `omp`/`pi` manifest (`loader.ts:142-208`).
  - `listInstalledPluginRoots` returns `plugin.path` = `~/.omp/plugins/node_modules/@llblab/pi-telegram` (`omp-extension-roots.ts:367-388`).
  - `scanSkillsFromDir` reads `<dir>/<name>/SKILL.md`, following symlinked directories (`helpers.ts:380-445`).
- Skill capability dedup key is `skill.name` (`omp/src/capability/skill.ts:62`). The native omp provider has priority 100, ahead of `omp-plugins` at 90 (`omp-plugins.ts:50`).

**Conclusion:** No change is needed. With `omp plugin link ~/projects/omp-telegram`, the 4 skills load once from source `skills/`. `registerTelegramSkillDiscovery` stays inert: the linked root is not under `extensions/`, and the event never fires anyway.
- **Do not** symlink into `~/.omp/agent/skills` as the handoff suggests. That creates same-name copies, and the native provider would shadow the plugin copies.
- **Do not** also list the repo in `extensions:`. Its path differs from the `node_modules` symlink, so both roots get scanned. `[INFERENCE]` The name dedup probably collapses the copies, but it may report collisions.
- **Optional cleanup:** `pi.skills` and `dist/skills` only matter for Pi; omp needs neither.

## 4. Native lock loading (`lib/locks.ts`)

- `loadTelegramFileTransactionKernelBackend()` (`:815-879`):
  - **Host gate (`:823-835`):** rejects when `process.release.name !== "node"`, or when `process.versions.electron` or **`process.versions.bun`** is set, or on non-x64, Node < 22.19, N-API < 8, or glibc < 2.28. Rejection throws `TelegramKernelBackendError("unsupported-host")`.
  - **Asset path (`:839-840`):** `../../native/` from `dist/lib/locks.js`, otherwise `../native/`.
  - **Catalog and image checks:** reads `catalog.json`, then `prebuilds/<platform>-x64/manifest.json`, then the image `<sha256>.node`, all size-bounded and hash-checked (`:841-863`).
  - **Load (`:866`):** `createRequire(import.meta.url)(binaryPath)`, followed by an export/ABI check.
  - **Failure (`:878`):** `TelegramKernelBackendError(loading ? "load-failed" : "invalid-distribution", { cause })`.
- **Error class (`:779-787`):** `code = "kernel-backend-refused"`; `reason` is `unsupported-host`, `invalid-distribution` or `load-failed`; message `Telegram kernel backend ${reason}.`. Nothing falls back, retries or recompiles (`docs/architecture.md:535`).
- **Reached only through cutover.** The only caller is `getOptions()` inside `createTelegramRuntimeStateCutover` (`:1303-1306`).
  - `runFor` takes the plain path, `withTelegramRuntimeStateTransaction` (no kernel), while `<agentDir>/telegram-kernel-cutover/` is absent (`:1318-1324`). Plain `withTelegramFileTransaction` with no kernel calls `withLegacyFileTransaction` (`:1192`).
  - That directory is created only by `prepareTelegramRuntimeStateColdCutover` (`:1402-1420`; `scripts/prepare-cold-cutover.mjs`).
  - Runtime entry: `lib/extension.ts:128` calls `createTelegramRuntimeStateAccess`.
- **Under omp (Bun `[INFERENCE]`, since omp uses `Bun.*` throughout `legacy-pi-compat.ts`):**
  - **No cutover directory:** no native load happens and nothing changes.
  - **Cutover directory exists:** every runtime state transaction throws `TelegramKernelBackendError` with reason `unsupported-host`, which breaks `/telegram-connect`. Bun sets `process.versions.bun`, so it is refused before `createRequire` runs.

## 5. `before_agent_start` (`lib/prompts.ts`, `lib/lifecycle.ts`)

**Telegram side:**
- **Types (`lib/prompts.ts:159-178`):**
  - `TelegramSystemPrompt = string | string[]`.
  - The event type makes `messageType`, `prompt` and `systemPrompt` optional or nullable.
  - Results are `{ systemPrompt: TelegramSystemPrompt }`, or the proactive form `{ message?, systemPrompt? }`.
- **Registration (`lib/lifecycle.ts:1112-1120`):** uses `pi.on.bind(pi)` cast to accept the array form. The return type is `{ systemPrompt?: string | string[]; message? }` or `undefined` (`:63-71`).
- **Proactive hook flow (`lib/prompts.ts:290-318`):**
  1. If the event has `systemPromptOptions.sections`, it writes the Telegram section and returns only `{ message: { customType: "telegram-turn", content, display: false } }` (`:263-287`, `:301-306`).
  2. Otherwise, when not available, it strips Telegram tool metadata from the prompt (`:307-311`).
  3. When available, it builds `[...base, local + turnSuffix]` for arrays (`:209-213`).
  - `overrideSystemPromptIfChanged` returns `undefined` when the array is unchanged, compared element by element (`:184-195`).

**omp side:**
- **Event (`omp/src/extensibility/extensions/types.ts:1249-1257`):** `{ type, reason: "prompt" | "revive", prompt: string, images?, systemPrompt: string[] }`. It has no `systemPromptOptions` and no `messageType`.
- **Result (`:1798-1802`):** `{ message?: CustomMessagePayload; systemPrompt?: string[] }`.
  - `CustomMessagePayload` is a string or a partial of `customType`, `content`, `display`, `details`, `attribution`, `excludeFromContext` (`omp/src/session/transcript/messages.ts:58-67`).
- **Runner (`runner.ts:2980-3033`):** chains handlers in order and collects `message`s. It also accepts a string `systemPrompt`, wrapping it as `[s]`.
- **Pi, for comparison** (`node_modules/@earendil-works/pi-coding-agent/dist/core/extensions/types.d.ts:694-703`, `:1082-1086`): `systemPrompt: string` plus `systemPromptOptions`; the result's `systemPrompt?` is a `string`.

**Verdict: compatible.**
- Under omp `applyTelegramPromptSections` returns false, because `options` is undefined (`prompts.ts:269`). The array branch then returns `{ systemPrompt: string[] }`, which matches omp's type.
- `messageType` is undefined, so `prompt` is used for Telegram-turn detection; that is correct.
- With `reason: "revive"`, `prompt` is `""` and omp discards the result. This is harmless.
- `[INFERENCE]` When Telegram is available, the override is sent every turn because the suffix differs from the incoming prompt. omp treats it as the "Replace policy for the next request and its continuations" (`types.ts:1800`).