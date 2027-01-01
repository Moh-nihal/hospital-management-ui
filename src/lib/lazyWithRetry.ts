import { lazy, type ComponentType } from "react";

const RELOAD_FLAG_KEY = "hms_chunk_reload_attempted";

/** A route chunk that has not arrived after this long is treated as failed. */
const CHUNK_LOAD_TIMEOUT_MS = 45_000;

function readReloadFlag(): boolean {
  try {
    return sessionStorage.getItem(RELOAD_FLAG_KEY) === "1";
  } catch {
    return false;
  }
}

function writeReloadFlag(value: boolean): void {
  try {
    if (value) sessionStorage.setItem(RELOAD_FLAG_KEY, "1");
    else sessionStorage.removeItem(RELOAD_FLAG_KEY);
  } catch {
    /* ignore */
  }
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = window.setTimeout(
      () => reject(new Error(`Route chunk did not load within ${ms / 1000}s`)),
      ms,
    );
    promise.then(
      (value) => {
        window.clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        window.clearTimeout(timer);
        reject(error);
      },
    );
  });
}

/**
 * `React.lazy` that recovers from stale / failed / hung chunk loads (e.g. after a redeploy
 * or a Vite dep re-optimize) by reloading the page once. A second failure is thrown so the
 * route error boundary can show a retry screen instead of an endless "Loading…".
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- mirrors React.lazy's own signature
export function lazyWithRetry<T extends ComponentType<any>>(
  factory: () => Promise<{ default: T }>,
) {
  return lazy(async () => {
    try {
      const mod = await withTimeout(factory(), CHUNK_LOAD_TIMEOUT_MS);
      writeReloadFlag(false);
      return mod;
    } catch (error) {
      if (!readReloadFlag()) {
        writeReloadFlag(true);
        window.location.reload();
        return new Promise<never>(() => {});
      }
      throw error;
    }
  });
}
