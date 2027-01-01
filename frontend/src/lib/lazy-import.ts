// [LAYER: UI]
import { lazy, type ComponentType, type LazyExoticComponent } from "react";

const CHUNK_RELOAD_STORAGE_KEY = "galx:chunk-reload-at";
const CHUNK_RELOAD_COOLDOWN_MS = 15_000;

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export function isDynamicImportError(error: unknown): boolean {
  if (!error) return false;
  const name =
    typeof error === "object" && "name" in error && typeof error.name === "string"
      ? error.name
      : "";
  const message =
    typeof error === "string"
      ? error
      : typeof error === "object" && "message" in error && typeof error.message === "string"
        ? error.message
        : "";
  const combined = `${name} ${message}`;
  return (
    /Failed to fetch dynamically imported module/i.test(combined) ||
    /Importing a module script failed/i.test(combined) ||
    /error loading dynamically imported module/i.test(combined) ||
    /Unable to preload CSS/i.test(combined) ||
    /ChunkLoadError/i.test(combined)
  );
}

export function attemptStaleChunkReload(options?: {
  now?: number;
  storage?: StorageLike | null;
  reload?: () => void;
}): boolean {
  const now = options?.now ?? Date.now();
  const storage =
    options?.storage !== undefined
      ? options.storage
      : typeof window !== "undefined"
        ? window.sessionStorage
        : null;
  const reload =
    options?.reload ??
    (() => {
      if (typeof window !== "undefined") {
        window.location.reload();
      }
    });

  try {
    const raw = storage?.getItem(CHUNK_RELOAD_STORAGE_KEY);
    const lastAttempt = raw ? Number(raw) : 0;
    if (Number.isFinite(lastAttempt) && lastAttempt > 0 && now - lastAttempt < CHUNK_RELOAD_COOLDOWN_MS) {
      return false;
    }
    storage?.setItem(CHUNK_RELOAD_STORAGE_KEY, String(now));
  } catch {
    // sessionStorage may be blocked in strict private browsing; still allow one reload
  }

  reload();
  return true;
}

export function lazyWithRetry<T extends ComponentType<any>>(
  factory: () => Promise<{ default: T }>,
): LazyExoticComponent<T> {
  return lazy(async () => {
    try {
      return await factory();
    } catch (error) {
      if (isDynamicImportError(error) && attemptStaleChunkReload()) {
        return await new Promise<{ default: T }>(() => {
          // Wait for the browser reload to replace the stale document.
        });
      }
      throw error;
    }
  });
}

export function installVitePreloadRecovery(): void {
  if (typeof window === "undefined") return;
  window.addEventListener("vite:preloadError", (event) => {
    const payload: unknown = "payload" in event ? event.payload : undefined;
    if (!payload || isDynamicImportError(payload)) {
      if (attemptStaleChunkReload()) {
        event.preventDefault();
      }
    }
  });
}
