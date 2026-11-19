/**
 * The one place the app learns its own bundle is stale (session rhythm build
 * plan §5 SR0, PD-11; AC-72).
 *
 * A tab left open across a deploy still runs the OLD client code. When that
 * code calls an operation the server no longer has (`toggleAction`, the
 * pre-day/after-day mutations this module retires), Apollo's validation phase
 * never reaches a resolver — it rejects the query outright with
 * `extensions.code: "GRAPHQL_VALIDATION_FAILED"`. That is the one signal that
 * can ONLY mean "this bundle disagrees with the server", so it is the one
 * thing this store reacts to: an ordinary failed request (a flaky network, a
 * domain refusal) must not show "Tracker was updated." — that line says
 * nothing was written and the only fix is a reload, and a ordinary failure is
 * neither.
 *
 * Shaped like `authSession.ts`'s dead-session notifier for the same reason:
 * a module-level subscription rather than a hook, so `useApi` can report the
 * mismatch without needing to be inside whatever renders the banner.
 */

type Listener = () => void;

const listeners = new Set<Listener>();

/** Subscribe to "a call just failed because the server's schema has moved on". Returns an unsubscribe. */
export function onStaleBuild(fn: Listener): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** Called by the API layer when a GraphQL response carries a GRAPHQL_VALIDATION_FAILED error. */
export function notifyStaleBuild(): void {
  for (const fn of [...listeners]) fn();
}
