// [LAYER: UI]
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import {
  attemptStaleChunkReload,
  isDynamicImportError,
  type StorageLike,
} from "../src/lib/lazy-import.ts";

function makeMemoryStorage(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem(key: string) {
      return map.get(key) ?? null;
    },
    setItem(key: string, value: string) {
      map.set(key, value);
    },
  };
}

test("isDynamicImportError detects stale Vite dynamic-import failures across browsers", () => {
  assert.equal(
    isDynamicImportError(
      new TypeError(
        "Failed to fetch dynamically imported module: https://galx.ai/assets/StorefrontConfigPage-FcNH-ivk.js",
      ),
    ),
    true,
  );
  assert.equal(isDynamicImportError(new Error("Importing a module script failed.")), true);
  assert.equal(
    isDynamicImportError(new Error("error loading dynamically imported module: /assets/x.js")),
    true,
  );
  assert.equal(
    isDynamicImportError(new Error("Unable to preload CSS for /assets/StorefrontConfigPage.css")),
    true,
  );
  const chunkErr = new Error("Loading chunk 42 failed");
  chunkErr.name = "ChunkLoadError";
  assert.equal(isDynamicImportError(chunkErr), true);

  assert.equal(isDynamicImportError(new Error("Network timeout")), false);
  assert.equal(isDynamicImportError(null), false);
});

test("attemptStaleChunkReload reloads once and prevents infinite reload loops within cooldown", () => {
  const storage = makeMemoryStorage();
  let reloads = 0;
  const reload = () => {
    reloads += 1;
  };

  assert.equal(attemptStaleChunkReload({ now: 1_000, storage, reload }), true);
  assert.equal(reloads, 1);

  // Within 15s cooldown: should not reload again
  assert.equal(attemptStaleChunkReload({ now: 5_000, storage, reload }), false);
  assert.equal(reloads, 1);

  // After cooldown elapses: allows a fresh reload
  assert.equal(attemptStaleChunkReload({ now: 20_000, storage, reload }), true);
  assert.equal(reloads, 2);
});

test("console sidebars do not expose broken storefront theme links or theme subtitles", () => {
  const breakdownsSrc = fs.readFileSync(
    path.resolve(import.meta.dirname, "../src/layouts/consoleSidebarBreakdowns.ts"),
    "utf8",
  );
  const rightSidebarSrc = fs.readFileSync(
    path.resolve(import.meta.dirname, "../src/layouts/ConsoleRightSidebar.tsx"),
    "utf8",
  );

  assert.equal(/Storefront & Theme/i.test(breakdownsSrc), false);
  assert.equal(/Storefront Theme/i.test(breakdownsSrc), false);
  assert.equal(/\btheme\b/i.test(breakdownsSrc), false);
  assert.equal(/theme_binding|ui\.theme\.label/i.test(rightSidebarSrc), false);
});
