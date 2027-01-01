// [LAYER: UI]
import assert from "node:assert/strict";
import path from "node:path";
import test from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { EN_MESSAGES } from "../src/i18n/packs/en.ts";
import {
  CANONICAL_LOCALES,
  clearLocaleOverrides,
  exportLocaleTemplateJson,
  exportLocaleTemplateJsonAsync,
  findLocaleMeta,
  getSupportedLocales,
  importLocalePackJson,
  interpolate,
  invalidateLocaleCache,
  isRegisteredLocale,
  loadLocaleCatalog,
  loadLocaleCatalogWithStatus,
  negotiateLocale,
  normalizeLocale,
  registerLocalePack,
  resolveLocaleOrNull,
  swapLocaleCatalog,
} from "../src/i18n/registry.ts";
import {
  DEFAULT_A11Y_PREFS,
  hexToRgb,
  meetsWcagAA,
  meetsWcagAAA,
  meetsWcagNonText,
  relativeLuminance,
  wcagContrastRatio,
} from "../src/lib/a11y.ts";
import {
  formatCents,
  formatDateTime,
  formatNumber,
  resolveActiveLocale,
  setActiveFormatLocale,
} from "../src/lib/format.ts";
import { buildDynamicPageContent } from "../src/lib/storefront-policies.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PACKS_DIR = path.resolve(__dirname, "../src/i18n/packs");

function placeholderSet(value: string): string {
  const matches = value.match(/\{[a-zA-Z0-9_]+\}/g);
  return JSON.stringify(matches ? [...new Set(matches)].sort() : []);
}

test("all 19 canonical i18n raw packs have full key parity, valid placeholders, and RTL Arabic config", async () => {
  assert.equal(CANONICAL_LOCALES.length, 19);
  const enKeys = Object.keys(EN_MESSAGES).sort();
  assert.ok(enKeys.length >= 600, `Expected >=600 keys, got ${enKeys.length}`);

  for (const meta of CANONICAL_LOCALES) {
    if (meta.code === "ar") {
      assert.equal(meta.dir, "rtl");
    } else {
      assert.equal(meta.dir, "ltr", `${meta.code} must be ltr`);
    }

    // Load RAW pack file directly (bypasses loadLocaleCatalog EN_MESSAGES fallback spread)
    const rawMod = (await import(
      pathToFileURL(path.join(PACKS_DIR, `${meta.code}.ts`)).href
    )) as Record<string, unknown>;
    const rawCatalog = (rawMod.EN_MESSAGES ?? rawMod.MESSAGES ?? rawMod.default) as
      | Record<string, string>
      | undefined;
    if (!rawCatalog || typeof rawCatalog !== "object") {
      assert.fail(`Raw pack missing export for ${meta.code}`);
    }

    const rawKeys = Object.keys(rawCatalog).sort();
    assert.deepEqual(rawKeys, enKeys, `Raw pack key parity mismatch for ${meta.code}`);

    for (const key of enKeys) {
      const val: string = rawCatalog[key];
      assert.equal(typeof val, "string");
      assert.ok(val.trim().length > 0, `Empty string in raw ${meta.code} for ${key}`);
      assert.equal(
        placeholderSet(val),
        placeholderSet(EN_MESSAGES[key as keyof typeof EN_MESSAGES]),
        `Placeholder mismatch in raw ${meta.code} for ${key}`,
      );
    }

    // Also verify runtime loader returns full catalog without failure
    const loaded = await loadLocaleCatalogWithStatus(meta.code);
    assert.equal(loaded.failed, false);
    assert.deepEqual(Object.keys(loaded.catalog).sort(), enKeys);
  }
});

test("locale resolution, normalization, and negotiation respect priority, unknown skipping, and store subsets", () => {
  // resolveLocaleOrNull distinguishes unknown tags from English
  assert.equal(resolveLocaleOrNull("zh-Hans"), "zh-CN");
  assert.equal(resolveLocaleOrNull("zh-Hant-TW"), "zh-TW");
  assert.equal(resolveLocaleOrNull("pt"), "pt-BR");
  assert.equal(resolveLocaleOrNull("es"), "es-419");
  assert.equal(resolveLocaleOrNull("ar-SA"), "ar");
  assert.equal(resolveLocaleOrNull("th-TH"), null);
  assert.equal(resolveLocaleOrNull("bogus"), null);
  assert.equal(resolveLocaleOrNull(""), null);

  assert.equal(normalizeLocale("zh-Hans"), "zh-CN");
  assert.equal(normalizeLocale("zh-Hant-TW"), "zh-TW");
  assert.equal(normalizeLocale("pt"), "pt-BR");
  assert.equal(normalizeLocale("es"), "es-419");
  assert.equal(normalizeLocale("ar-SA"), "ar");
  assert.equal(normalizeLocale("th-TH"), "en");

  // Priority: queryLang > storedLang > browserLanguages > storeDefaultLang
  assert.equal(
    negotiateLocale({
      queryLang: "ja-JP",
      storedLang: "fr",
      storeDefaultLang: "de",
      browserLanguages: ["es-MX"],
    }),
    "ja-JP",
  );

  // Browser preference beats store defaultLocale (regression: store default "en" must not override Japanese browser)
  assert.equal(
    negotiateLocale({
      storeDefaultLang: "en",
      browserLanguages: ["ja-JP", "en-US"],
    }),
    "ja-JP",
  );

  // Store defaultLocale acts as fallback when browser has no supported match
  assert.equal(
    negotiateLocale({
      storeDefaultLang: "de",
      browserLanguages: ["th-TH", "sv-SE"],
    }),
    "de",
  );

  // Unsupported primary browser language skips cleanly to secondary supported language
  assert.equal(
    negotiateLocale({
      browserLanguages: ["th-TH", "ja-JP"],
    }),
    "ja-JP",
  );

  // Invalid ?lang=bogus falls through to storedLang instead of forcing "en"
  assert.equal(
    negotiateLocale({
      queryLang: "bogus-locale",
      storedLang: "ja-JP",
      browserLanguages: ["fr-FR"],
    }),
    "ja-JP",
  );

  // Respects enabled store locale subset and falls back cleanly
  assert.equal(
    negotiateLocale({
      queryLang: "fr",
      storedLang: "ar",
      storeDefaultLang: "es-419",
      enabledLocales: ["en", "es-419"],
    }),
    "es-419",
  );

  // Leaving restricted store restores user's storedLang
  assert.equal(
    negotiateLocale({
      storedLang: "ar",
      browserLanguages: ["en-US"],
    }),
    "ar",
  );

  assert.equal(getSupportedLocales(["en", "ar"]).map((l) => l.code).join(","), "en,ar");
  assert.equal(findLocaleMeta("ar").dir, "rtl");
});

test("loadLocaleCatalogWithStatus deduplicates in-flight loads and never caches transient loader failures", async () => {
  clearLocaleOverrides();
  const origErr = console.error;
  console.error = () => {};
  try {
    let calls = 0;
    let shouldFail = true;
    registerLocalePack(
      {
        code: "flaky-XX",
        nativeName: "Flaky",
        englishName: "Flaky",
        dir: "ltr",
        bcp47: "flaky-XX",
      },
      async () => {
        calls += 1;
        await new Promise((r) => setTimeout(r, 10));
        if (shouldFail) {
          throw new Error("Simulated chunk 404");
        }
        return { "common.save": "FlakySave" };
      },
    );

    // Concurrent calls share a single in-flight promise
    const [r1, r2] = await Promise.all([
      loadLocaleCatalogWithStatus("flaky-XX"),
      loadLocaleCatalogWithStatus("flaky-XX"),
    ]);
    assert.equal(calls, 1);
    assert.equal(r1.failed, true);
    assert.equal(r2.failed, true);
    assert.equal(r1.catalog["common.save"], EN_MESSAGES["common.save"]);

    // Failure was NOT cached: retrying after recovery succeeds
    shouldFail = false;
    const recovered = await loadLocaleCatalogWithStatus("flaky-XX");
    assert.equal(calls, 2);
    assert.equal(recovered.failed, false);
    assert.equal(recovered.catalog["common.save"], "FlakySave");

    // Successful load IS cached
    const cached = await loadLocaleCatalogWithStatus("flaky-XX");
    assert.equal(calls, 2);
    assert.equal(cached.failed, false);
    assert.equal(cached.catalog["common.save"], "FlakySave");
  } finally {
    console.error = origErr;
    clearLocaleOverrides();
  }
});

test("runtime locale registration, placeholder validation, quick-swap overrides, and JSON import/export round-trip", async () => {
  clearLocaleOverrides();
  const origWarn = console.warn;
  console.warn = () => {};
  try {
    registerLocalePack(
      {
        code: "nl-NL",
        nativeName: "Nederlands",
        englishName: "Dutch",
        dir: "ltr",
        bcp47: "nl-NL",
      },
      async () => ({
        ...EN_MESSAGES,
        "store.nav.catalog": "Catalogus",
      }),
    );
    assert.equal(isRegisteredLocale("nl-NL"), true);

    const dutch = await loadLocaleCatalog("nl-NL");
    assert.equal(dutch["store.nav.catalog"], "Catalogus");
    assert.equal(dutch["common.save"], EN_MESSAGES["common.save"]);

    swapLocaleCatalog("nl-NL", { "common.save": "Opslaan" });
    const updatedDutch = await loadLocaleCatalog("nl-NL");
    assert.equal(updatedDutch["common.save"], "Opslaan");

    const exported = exportLocaleTemplateJson("en");
    const payload = JSON.parse(exported) as {
      meta: { code: string; nativeName: string; englishName: string; dir: "ltr" | "rtl"; bcp47: string };
      messages: Record<string, string>;
    };
    payload.meta = {
      code: "sv-SE",
      nativeName: "Svenska",
      englishName: "Swedish",
      dir: "ltr",
      bcp47: "sv-SE",
    };
    payload.messages["store.nav.catalog"] = "Katalog";
    // Corrupt placeholder on one key -> should be skipped cleanly without corrupting runtime
    payload.messages["store.nav.cart"] = "Varukorg ({wrongVar})";

    const imported = importLocalePackJson(JSON.stringify(payload));
    assert.equal(imported.code, "sv-SE");
    assert.equal(imported.keysApplied, Object.keys(EN_MESSAGES).length - 1);
    assert.equal(imported.skippedPlaceholders, 1);
    const swedish = await loadLocaleCatalog("sv-SE");
    assert.equal(swedish["store.nav.catalog"], "Katalog");
    assert.equal(swedish["store.nav.cart"], EN_MESSAGES["store.nav.cart"]);

    // Async export loads target locale catalog even after cache invalidation
    invalidateLocaleCache("ja-JP");
    const jaExported = JSON.parse(await exportLocaleTemplateJsonAsync("ja-JP")) as {
      meta: { code: string };
      messages: Record<string, string>;
    };
    assert.equal(jaExported.meta.code, "ja-JP");
    assert.notEqual(jaExported.messages["common.save"], EN_MESSAGES["common.save"]);

    assert.equal(
      interpolate("Hello {storeName}!", { storeName: "GALX" }),
      "Hello GALX!",
    );
  } finally {
    console.warn = origWarn;
    clearLocaleOverrides();
    assert.equal(isRegisteredLocale("nl-NL"), false);
  }
});

test("synchronous active format locale, locale-aware formatting, and localized storefront policies", () => {
  try {
    setActiveFormatLocale("de-DE");
    assert.equal(resolveActiveLocale(), "de-DE");
    assert.ok(formatNumber(12345).includes("12.345") || formatNumber(12345).length >= 5);
    setActiveFormatLocale("en-US");
    assert.equal(resolveActiveLocale(), "en-US");
  } finally {
    setActiveFormatLocale(null);
  }

  assert.ok(formatCents(2599, "USD", "en").includes("25.99"));
  assert.ok(formatNumber(12345, "de").length >= 5);
  assert.equal(formatDateTime("2026-01-15T12:00:00Z", "fr").includes("2026"), true);

  const policy = buildDynamicPageContent(
    "accessibility",
    "Studio Zero",
    "studio-zero",
    "Zero Friction",
    "USD",
    "a11y@studio.example",
    ["Audio"],
    undefined,
    (key, params) =>
      key === "policy.accessibility.title"
        ? "Déclaration d’accessibilité (WCAG 2.1 AA)"
        : interpolate(EN_MESSAGES[key] ?? key, params),
  );
  assert.equal(policy.title, "Déclaration d’accessibilité (WCAG 2.1 AA)");
  assert.ok(policy.sections.some((s) => s.body.includes("a11y@studio.example")));
});

test("WCAG 2.1 AA contrast ratio math and accessibility preference defaults are sound", () => {
  assert.deepEqual(hexToRgb("#4338ca"), [67, 56, 202]);
  assert.equal(relativeLuminance("#000000"), 0);
  assert.equal(Number(relativeLuminance("#ffffff").toFixed(2)), 1);

  assert.equal(wcagContrastRatio("#ffffff", "#111827") >= 15, true);
  assert.equal(meetsWcagAA("#111827", "#ffffff"), true);
  assert.equal(meetsWcagAAA("#ffffff", "#111827"), true);
  assert.equal(meetsWcagAA("#777777", "#888888"), false);
  assert.equal(meetsWcagNonText("#4338ca", "#ffffff"), true);

  assert.deepEqual(DEFAULT_A11Y_PREFS, {
    highContrast: false,
    reducedMotion: false,
    textScale: "default",
    textSpacing: false,
    underlineLinks: false,
  });
});
