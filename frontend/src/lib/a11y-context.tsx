// [LAYER: UI]
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  DEFAULT_A11Y_PREFS,
  loadA11yPrefs,
  saveA11yPrefs,
  type A11yPoliteness,
  type AccessibilityPreferences,
} from "./a11y.ts";

interface AccessibilityContextValue {
  prefs: AccessibilityPreferences;
  updatePref: <K extends keyof AccessibilityPreferences>(
    key: K,
    value: AccessibilityPreferences[K],
  ) => void;
  resetPrefs: () => void;
  announce: (message: string, politeness?: A11yPoliteness) => void;
}

const AccessibilityContext = createContext<AccessibilityContextValue | null>(null);

function syncHtmlClasses(prefs: AccessibilityPreferences): void {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  root.classList.toggle("a11y-high-contrast", prefs.highContrast);
  root.classList.toggle("a11y-reduced-motion", prefs.reducedMotion);
  root.classList.toggle("a11y-text-lg", prefs.textScale === "lg");
  root.classList.toggle("a11y-text-xl", prefs.textScale === "xl");
  root.classList.toggle("a11y-text-spacing", prefs.textSpacing);
  root.classList.toggle("a11y-underline-links", prefs.underlineLinks);
}

export function AccessibilityProvider({ children }: { children: ReactNode }) {
  const [prefs, setPrefs] = useState<AccessibilityPreferences>(() => loadA11yPrefs());
  const [politeMsg, setPoliteMsg] = useState("");
  const [assertiveMsg, setAssertiveMsg] = useState("");
  const clearTimerRef = useRef<number | null>(null);

  useEffect(() => {
    syncHtmlClasses(prefs);
    saveA11yPrefs(prefs);
  }, [prefs]);

  const announce = useCallback(
    (rawMessage: string, politeness: A11yPoliteness = "polite") => {
      const trimmed = rawMessage.trim();
      if (!trimmed) return;
      if (clearTimerRef.current !== null && typeof window !== "undefined") {
        window.clearTimeout(clearTimerRef.current);
      }
      // Clear first then set on next frame so identical repeated announcements still fire
      if (politeness === "assertive") {
        setAssertiveMsg("");
        requestAnimationFrame(() => setAssertiveMsg(trimmed));
      } else {
        setPoliteMsg("");
        requestAnimationFrame(() => setPoliteMsg(trimmed));
      }
      if (typeof window !== "undefined") {
        clearTimerRef.current = window.setTimeout(() => {
          setPoliteMsg("");
          setAssertiveMsg("");
        }, 4000);
      }
    },
    [],
  );

  useEffect(() => {
    if (typeof window === "undefined") return;
    const onAnnounce = (ev: Event) => {
      const custom = ev as CustomEvent<{ message?: string; politeness?: A11yPoliteness }>;
      if (custom.detail?.message) {
        announce(custom.detail.message, custom.detail.politeness ?? "polite");
      }
    };
    window.addEventListener("galx:a11y-announce", onAnnounce);
    return () => {
      window.removeEventListener("galx:a11y-announce", onAnnounce);
    };
  }, [announce]);

  const updatePref = useCallback(
    <K extends keyof AccessibilityPreferences>(
      key: K,
      value: AccessibilityPreferences[K],
    ) => {
      setPrefs((prev) => ({ ...prev, [key]: value }));
    },
    [],
  );

  const resetPrefs = useCallback(() => {
    setPrefs({ ...DEFAULT_A11Y_PREFS });
  }, []);

  const value = useMemo<AccessibilityContextValue>(
    () => ({
      prefs,
      updatePref,
      resetPrefs,
      announce,
    }),
    [prefs, updatePref, resetPrefs, announce],
  );

  return (
    <AccessibilityContext.Provider value={value}>
      {children}
      <div
        role="status"
        aria-live="polite"
        aria-atomic="true"
        className="sr-only"
        data-a11y-live="polite"
      >
        {politeMsg}
      </div>
      <div
        role="alert"
        aria-live="assertive"
        aria-atomic="true"
        className="sr-only"
        data-a11y-live="assertive"
      >
        {assertiveMsg}
      </div>
    </AccessibilityContext.Provider>
  );
}

export function useAccessibility(): AccessibilityContextValue {
  const ctx = useContext(AccessibilityContext);
  if (ctx) return ctx;
  return {
    prefs: DEFAULT_A11Y_PREFS,
    updatePref: () => {},
    resetPrefs: () => {},
    announce: () => {},
  };
}
