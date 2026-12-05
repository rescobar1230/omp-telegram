/**
 * omp host adapter for the Pi extension event contract
 * Zones: pi agent, host compatibility
 * Wraps the public ExtensionAPI under omp so registered Pi handlers receive Pi-shaped run and session events
 */

import type { ExtensionAPI } from "./pi.ts";

type EventHandler = (event: unknown, ctx: unknown) => unknown;

interface HandlerFailure {
  failed: boolean;
  error: unknown;
}

/** Runs every handler, then rethrows the first error so one failure cannot stop the rest. */
async function runHandlers(
  handlers: readonly EventHandler[],
  event: unknown,
  ctx: unknown,
  failure: HandlerFailure,
): Promise<void> {
  for (const handler of handlers) {
    try {
      await handler(event, ctx);
    } catch (error) {
      if (!failure.failed) {
        failure.failed = true;
        failure.error = error;
      }
    }
  }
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
 * `on(event, handler)` returns `undefined` and folds omp's per-loop events into one Pi run:
 *
 * - Run events (`agent_start`, `agent_end`, `agent_settled`): the first time any of these names
 *   is passed to `on`, the adapter registers exactly one host `agent_start` handler and one host
 *   `agent_end` handler; it never registers `agent_settled` on the host. One run state per
 *   adapted object, initially closed.
 *   - Host `agent_start` while the run is closed: open the run, then every registered
 *     `agent_start` handler runs in registration order with the unchanged event and ctx.
 *     While the run is open: no handler runs.
 *   - Host `agent_end` that is not terminal (`isTerminalOmpAgentEnd` false): no handler runs;
 *     the run state is unchanged.
 *   - Host terminal `agent_end`: close the run, then every registered `agent_end` handler runs
 *     in registration order with the unchanged event and ctx, then every registered
 *     `agent_settled` handler runs in registration order with `{ type: "agent_settled" }` and
 *     the same ctx. This holds whether the run was open or closed.
 *   - Every handler is awaited before the next runs. A handler that throws does not stop the
 *     remaining handlers of that host event; after all ran, the first error is rethrown.
 * - `session_start`: one host registration per Pi registration, wrapping that handler; the
 *   adapter registers no session handler of its own. The wrapper sets the run state to closed,
 *   then calls the handler with the unchanged ctx. An event whose `reason` is not a string
 *   (absent, `null`, a number, …) reaches the handler as
 *   `{ ...event, type: "session_start", reason: "startup" }`; an event with a string `reason`
 *   is passed unchanged.
 * - `session_shutdown`: same as `session_start`, with default `reason: "quit"` and
 *   `type: "session_shutdown"`.
 * - Every other event name: `api.on(event, handler)` with the same handler.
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
    const failure: HandlerFailure = { failed: false, error: undefined };
    await runHandlers(runHandlersByEvent.agent_start, event, ctx, failure);
    if (failure.failed) throw failure.error;
  };

  const hostAgentEnd = async (event: unknown, ctx: unknown): Promise<void> => {
    if (!isTerminalOmpAgentEnd(event as OmpAgentEndEvent)) return;
    runOpen = false;
    const failure: HandlerFailure = { failed: false, error: undefined };
    await runHandlers(runHandlersByEvent.agent_end, event, ctx, failure);
    await runHandlers(
      runHandlersByEvent.agent_settled,
      { type: "agent_settled" },
      ctx,
      failure,
    );
    if (failure.failed) throw failure.error;
  };

  // Pi's `on` overloads pin each event name, so the dynamic pass-through needs the loose signature.
  const registerHostHandler = api.on as unknown as (
    event: string,
    handler: EventHandler,
  ) => unknown;

  const wrapSessionHandler = (
    type: "session_start" | "session_shutdown",
    defaultReason: "startup" | "quit",
    handler: EventHandler,
  ): ((event: unknown, ctx: unknown) => Promise<void>) =>
    async (event, ctx): Promise<void> => {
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
        wrapSessionHandler("session_start", "startup", handler),
      );
      return;
    }
    if (event === "session_shutdown") {
      api.on(
        "session_shutdown",
        wrapSessionHandler("session_shutdown", "quit", handler),
      );
      return;
    }
    registerHostHandler(event, handler);
  }) as ExtensionAPI["on"];

  const wrapper = Object.create(api) as ExtensionAPI;
  wrapper.on = on;
  return wrapper;
}
