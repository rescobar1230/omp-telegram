/**
 * omp host adapter for the Pi extension event contract
 * Zones: pi agent, host compatibility
 * Wraps the public ExtensionAPI under omp so registered Pi handlers receive Pi-shaped run and session events
 */

import type { ExtensionAPI } from "./pi.ts";

type EventHandler = (event: unknown, ctx: unknown) => unknown;

/** Runs every handler, records the first error, and returns it after the rest ran; the caller rethrows it. */
async function runHandlers(
  handlers: readonly EventHandler[],
  event: unknown,
  ctx: unknown,
): Promise<{ error: unknown } | undefined> {
  let failure: { error: unknown } | undefined;
  for (const handler of handlers) {
    try {
      await handler(event, ctx);
    } catch (error) {
      failure ??= { error };
    }
  }
  return failure;
}

/** omp 19.4.0 `agent_end` fields the adapter reads (`extensibility/shared-events.ts` AgentEndEvent). */
export interface OmpAgentEndEvent {
  type: "agent_end";
  messages: unknown[];
  /** The run goes on after this model loop. */
  willContinue?: boolean;
  /** The run waits for outside work before it goes on. */
  awaitingAsyncWork?: boolean;
}

/**
 * True when `api` carries omp's injected schema builders: both `arktype` and `zod` are
 * present (own or inherited) and neither is `undefined`. Pi's ExtensionAPI has neither.
 */
export function isOmpExtensionApi(api: object): boolean {
  const candidate = api as { arktype?: unknown; zod?: unknown };
  return candidate.arktype !== undefined && candidate.zod !== undefined;
}

/** True when an omp `agent_end` closes its run: neither `willContinue` nor `awaitingAsyncWork` is `true`. */
export function isTerminalOmpAgentEnd(event: OmpAgentEndEvent): boolean {
  return event.willContinue !== true && event.awaitingAsyncWork !== true;
}

/**
 * Under Pi (`isOmpExtensionApi(api)` is false) return `api` itself.
 *
 * Under omp return a new non-Proxy object whose prototype is `api`, so every member except
 * `on` reads through to the host unchanged and the host object is never mutated. Its
 * `on(event, handler)` returns `undefined`, folds omp's per-loop events into one Pi run, and
 * synthesizes the Pi events `model_select` and `session_compact_failed`, which omp never emits.
 * Every host registration the adapter makes is a method call on `api` (`this` is `api`).
 *
 * Registration:
 * - Run events (`agent_start`, `agent_end`, `agent_settled`): the first time any of these names
 *   is passed to `on`, the adapter registers exactly one host `agent_start` handler and one host
 *   `agent_end` handler; it never registers `agent_settled` on the host.
 * - `model_select`: the first time it is passed to `on`, the adapter registers the same single
 *   host `agent_start`/`agent_end` pair if not yet registered (never a second pair), plus
 *   exactly one host `turn_start` handler. `model_select` is never registered on the host.
 * - `session_compact_failed`: the first time it is passed to `on`, the adapter registers exactly
 *   one host `auto_compaction_start`, one host `auto_compaction_end`, and one host
 *   `session_before_compact` handler; that `session_before_compact` handler returns `undefined`
 *   (it never cancels a compaction). `session_compact_failed` is never registered on the host.
 * - `session_start`, `session_shutdown`: one host registration per Pi registration, wrapping
 *   that handler (below).
 * - Every other event name, including `turn_start`, `auto_compaction_start`,
 *   `auto_compaction_end`, `session_before_compact`, `ui_prompt_start` and `ui_prompt_end`:
 *   `api.on(event, handler)` once with the same handler object. The adapter never synthesizes
 *   `ui_prompt_start` or `ui_prompt_end`.
 *
 * Run folding (one run state per adapted object, initially closed):
 * - Host `agent_start` while the run is closed: open the run, then every registered
 *   `agent_start` handler runs in registration order with the unchanged event and ctx.
 *   While the run is open: no `agent_start` handler runs.
 * - Host `agent_end` that is not terminal (`isTerminalOmpAgentEnd` false): no handler runs;
 *   the run state is unchanged.
 * - Host terminal `agent_end`: close the run, then every registered `agent_end` handler runs
 *   in registration order with the unchanged event and ctx, then every registered
 *   `agent_settled` handler runs in registration order with `{ type: "agent_settled" }` and
 *   the same ctx. This holds whether the run was open or closed.
 *
 * Model sampling (one model baseline per adapted object, initially none):
 * - A ctx "has a model" when it is a non-null object whose `model` is a non-null object with a
 *   string `provider` and a string `id`. Two models are the same when `provider` and `id` are
 *   each equal (`===`); object identity and other fields do not matter.
 * - Host `agent_start` (every one, run open or closed) and host `turn_start`: when the ctx has a
 *   model and the baseline is none or not the same model, the baseline becomes `ctx.model`, then
 *   every registered `model_select` handler runs in registration order with
 *   `{ type: "model_select", model, previousModel, source: "set" }` and the same ctx, where
 *   `model` is the same object as `ctx.model` and `previousModel` is the same object as the
 *   previous baseline, or `undefined` when there was none. Otherwise no `model_select` handler
 *   runs and the baseline is unchanged.
 * - At host `agent_start`, the `model_select` handlers run before the run folding above.
 * - `session_start` sets the baseline (to `ctx.model` when the ctx has a model, else none) and
 *   `session_shutdown` sets it to none; neither runs a `model_select` handler.
 *
 * Compaction outcome (one compaction chain `{ open, reason, beforeSeen }` per adapted object,
 * initially closed):
 * - Host `auto_compaction_start` E: a closed chain opens with `reason = E.reason` and
 *   `beforeSeen = false`; an open chain (omp falling back to its next method) takes
 *   `reason = E.reason` and keeps `beforeSeen`. No Pi handler runs.
 * - Host `session_before_compact` while the chain is open: `beforeSeen = true`. While it is
 *   closed (a manual compaction): nothing. No Pi handler runs from the adapter's handler.
 * - Host `auto_compaction_end` E: the first matching rule applies; every rule except 3 closes
 *   the chain afterwards. A closed chain reads as reason none and `beforeSeen = false`.
 *   1. `E.result !== undefined`: nothing.
 *   2. `E.willRetry === true`: nothing.
 *   3. `E.errorMessage` is a string ending with
 *      `"trying the next preferred compaction method."`: nothing; the chain stays open.
 *   4. `E.aborted === true`: synthesize with `aborted: true`.
 *   5. `E.skipped === true`: synthesize with `aborted: true` when `beforeSeen`, else nothing.
 *   6. `E.errorMessage` is a string: synthesize with `aborted: false`.
 *   7. Otherwise: nothing.
 * - "Synthesize" means every registered `session_compact_failed` handler runs in registration
 *   order with the same ctx and the event
 *   `{ type: "session_compact_failed", reason, aborted, willRetry: false, fromExtension: false }`,
 *   plus `errorMessage: E.errorMessage` only when `E.errorMessage` is a string. `reason` is
 *   `"overflow"` when the chain reason is `"overflow"` or `"incomplete"`, else `"threshold"`
 *   (for `"threshold"`, `"idle"`, and none).
 * - `session_start` and `session_shutdown` close the chain.
 *
 * Session events:
 * - `session_start`: the wrapper sets the run state to closed, applies the model and
 *   compaction resets above, then calls the handler with the unchanged ctx. An event whose
 *   `reason` is not a string (absent, `null`, a number, …) reaches the handler as
 *   `{ ...event, type: "session_start", reason: "startup" }`; an event with a string `reason`
 *   is passed unchanged.
 * - `session_shutdown`: same as `session_start`, with default `reason: "quit"` and
 *   `type: "session_shutdown"`.
 *
 * Errors: every handler is awaited before the next runs. A handler that throws does not stop
 * the remaining handlers of that host event (a `model_select` handler error does not stop
 * `agent_start` forwarding); after all ran, the host handler rejects with the first error.
 */
export function adaptOmpExtensionApi(api: ExtensionAPI): ExtensionAPI {
  if (!isOmpExtensionApi(api)) return api;

  const runHandlersByEvent = {
    agent_start: [] as EventHandler[],
    agent_end: [] as EventHandler[],
    agent_settled: [] as EventHandler[],
  };
  let runOpen = false;
  let hostHandlersInstalled = false;

  const hostAgentStart = async (
    event: unknown,
    ctx: unknown,
  ): Promise<void> => {
    if (runOpen) return;
    runOpen = true;
    const failure = await runHandlers(
      runHandlersByEvent.agent_start,
      event,
      ctx,
    );
    if (failure) throw failure.error;
  };

  const hostAgentEnd = async (event: unknown, ctx: unknown): Promise<void> => {
    if (!isTerminalOmpAgentEnd(event as OmpAgentEndEvent)) return;
    runOpen = false;
    const endFailure = await runHandlers(
      runHandlersByEvent.agent_end,
      event,
      ctx,
    );
    const settledFailure = await runHandlers(
      runHandlersByEvent.agent_settled,
      { type: "agent_settled" },
      ctx,
    );
    const failure = endFailure ?? settledFailure;
    if (failure) throw failure.error;
  };

  // Pi's `on` overloads pin each event name, so the dynamic pass-through needs the loose signature.
  const looseHostApi = api as unknown as {
    on(event: string, handler: EventHandler): unknown;
  };

  const wrapSessionHandler = (
    type: "session_start" | "session_shutdown",
    handler: EventHandler,
  ): ((event: unknown, ctx: unknown) => Promise<void>) => {
    const defaultReason = type === "session_start" ? "startup" : "quit";
    return async (event, ctx): Promise<void> => {
      runOpen = false;
      const source = event as { reason?: unknown } | null;
      const translated =
        typeof source?.reason === "string"
          ? event
          : {
              ...(event as Record<string, unknown>),
              type,
              reason: defaultReason,
            };
      await handler(translated, ctx);
    };
  };

  // omp's `on` returns void; the Pi SDK types it as returning a disposer.
  const on = ((
    event: string,
    handler: EventHandler,
  ): void => {
    if (
      event === "agent_start" ||
      event === "agent_end" ||
      event === "agent_settled"
    ) {
      if (!hostHandlersInstalled) {
        hostHandlersInstalled = true;
        api.on("agent_start", hostAgentStart);
        api.on("agent_end", hostAgentEnd);
      }
      runHandlersByEvent[event].push(handler);
      return;
    }
    if (event === "session_start") {
      api.on(
        "session_start",
        wrapSessionHandler("session_start", handler),
      );
      return;
    }
    if (event === "session_shutdown") {
      api.on(
        "session_shutdown",
        wrapSessionHandler("session_shutdown", handler),
      );
      return;
    }
    looseHostApi.on(event, handler);
  }) as ExtensionAPI["on"];

  const wrapper = Object.create(api) as ExtensionAPI;
  wrapper.on = on;
  return wrapper;
}
