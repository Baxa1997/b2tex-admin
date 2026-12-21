/**
 * One piece of work at a time per key, in this server process.
 *
 * ucode has no transactions and no "change only if still unchanged" call, so
 * two requests that read, decide and write at the same moment can both pass
 * the same check (two proposals from one factory, two winners of one tender).
 * Work that must not overlap runs through `inOrder` with a key naming what it
 * touches; work with the same key that arrives meanwhile waits its turn.
 *
 * It orders one process. With several server instances, re-check after
 * writing as well (see tenders.ts and tokens.ts, which has its own queue).
 */
import "server-only";

// Kept on `globalThis`, so every route of this server process shares one set of queues.
const store = globalThis as { __b2texQueues?: Map<string, Promise<void>> };
const queues = (store.__b2texQueues ??= new Map<string, Promise<void>>());

/** Do not call it again from inside `work` with the same key: it would wait for itself. */
export function inOrder<T>(key: string, work: () => Promise<T>): Promise<T> {
  const run = (queues.get(key) ?? Promise.resolve()).then(work);
  const settled = run.then(
    () => undefined,
    () => undefined
  );
  queues.set(key, settled);
  void settled.then(() => {
    if (queues.get(key) === settled) queues.delete(key);
  });
  return run;
}
