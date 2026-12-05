"use client";

/**
 * A localStorage value as an external store for useSyncExternalStore:
 * no setState-in-effect, no hydration mismatch (server snapshot = fallback),
 * and every component reading the key stays in sync.
 */
export function localStore<T>(key: string, fallback: T) {
  const listeners = new Set<() => void>();
  let cachedRaw: string | null | undefined;
  let cachedValue: T = fallback;

  function get(): T {
    let raw: string | null = null;
    try {
      raw = window.localStorage.getItem(key);
    } catch {
      return cachedValue;
    }
    if (raw !== cachedRaw) {
      cachedRaw = raw;
      try {
        cachedValue = raw === null ? fallback : (JSON.parse(raw) as T);
      } catch {
        cachedValue = fallback;
      }
    }
    return cachedValue;
  }

  function set(value: T) {
    cachedValue = value;
    try {
      cachedRaw = JSON.stringify(value);
      window.localStorage.setItem(key, cachedRaw);
    } catch {
      // Private mode: keep the in-memory value for this visit.
    }
    for (const l of listeners) l();
  }

  function subscribe(listener: () => void) {
    listeners.add(listener);
    const onStorage = (e: StorageEvent) => {
      if (e.key === key) listener();
    };
    window.addEventListener("storage", onStorage);
    return () => {
      listeners.delete(listener);
      window.removeEventListener("storage", onStorage);
    };
  }

  return { get, set, subscribe, getServer: () => fallback };
}
