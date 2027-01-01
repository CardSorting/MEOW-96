// [LAYER: UI]
import { useEffect, useRef, useState } from "react";
import { getTurnstileConfig } from "@/api/auth";
import { useI18n } from "@/i18n/context";
import { DocumentScriptLoader } from "@/lib/bounded-cache";

declare global {
  interface Window {
    turnstile?: {
      render: (
        container: HTMLElement,
        options: {
          sitekey: string;
          action?: string;
          theme?: "light" | "dark" | "auto";
          callback?: (token: string) => void;
          "expired-callback"?: () => void;
          "error-callback"?: () => void;
        },
      ) => string;
      reset: (widgetId?: string) => void;
      remove: (widgetId?: string) => void;
    };
  }
}

const TURNSTILE_SCRIPT_SRC =
  "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

const turnstileScriptLoader = new DocumentScriptLoader<void>();

function ensureTurnstileScriptLoaded(): Promise<void> {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return Promise.resolve();
  }
  if (window.turnstile) {
    return Promise.resolve();
  }
  const doc = document;
  return turnstileScriptLoader.load(doc, () => {
    return new Promise<void>((resolve, reject) => {
      const existing = doc.querySelector<HTMLScriptElement>(
        `script[src^="https://challenges.cloudflare.com/turnstile/v0/api.js"]`,
      );
      if (existing) {
        if (window.turnstile) {
          resolve();
          return;
        }
        existing.addEventListener("load", () => resolve(), { once: true });
        existing.addEventListener(
          "error",
          () => {
            reject(new Error("Failed to load Cloudflare Turnstile script"));
          },
          { once: true },
        );
        return;
      }
      const script = doc.createElement("script");
      script.src = TURNSTILE_SCRIPT_SRC;
      script.async = true;
      script.defer = true;
      script.onload = () => resolve();
      script.onerror = () => {
        reject(new Error("Failed to load Cloudflare Turnstile script"));
      };
      doc.head.appendChild(script);
    });
  });
}

interface TurnstileWidgetProps {
  action?: string;
  theme?: "light" | "dark" | "auto";
  resetKey?: number;
  onTokenChange: (token: string | null) => void;
  onRequiredChange?: (required: boolean) => void;
  className?: string;
}

export function TurnstileWidget({
  action,
  theme = "auto",
  resetKey = 0,
  onTokenChange,
  onRequiredChange,
  className,
}: TurnstileWidgetProps) {
  const { t } = useI18n();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const widgetIdRef = useRef<string | null>(null);
  const onTokenRef = useRef(onTokenChange);
  const onRequiredRef = useRef(onRequiredChange);
  onTokenRef.current = onTokenChange;
  onRequiredRef.current = onRequiredChange;

  const [siteKey, setSiteKey] = useState<string | null>(null);
  const [loadError, setLoadError] = useState(false);

  useEffect(() => {
    let active = true;
    void getTurnstileConfig().then((cfg) => {
      if (!active) return;
      const enabled = Boolean(cfg.enabled && cfg.site_key);
      onRequiredRef.current?.(enabled);
      setSiteKey(enabled ? cfg.site_key : null);
      if (!enabled) {
        onTokenRef.current(null);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!siteKey) return;
    let cancelled = false;
    setLoadError(false);

    void ensureTurnstileScriptLoaded()
      .then(() => {
        if (cancelled || !containerRef.current || !window.turnstile) return;
        if (widgetIdRef.current) {
          try {
            window.turnstile.remove(widgetIdRef.current);
          } catch {
            // ignore cleanup errors
          }
          widgetIdRef.current = null;
        }
        widgetIdRef.current = window.turnstile.render(containerRef.current, {
          sitekey: siteKey,
          action,
          theme,
          callback: (token: string) => {
            onTokenRef.current(token);
          },
          "expired-callback": () => {
            onTokenRef.current(null);
          },
          "error-callback": () => {
            onTokenRef.current(null);
          },
        });
      })
      .catch(() => {
        if (!cancelled) {
          setLoadError(true);
          onTokenRef.current(null);
        }
      });

    return () => {
      cancelled = true;
      if (widgetIdRef.current && window.turnstile) {
        try {
          window.turnstile.remove(widgetIdRef.current);
        } catch {
          // ignore cleanup errors
        }
        widgetIdRef.current = null;
      }
    };
  }, [siteKey, action, theme]);

  useEffect(() => {
    if (resetKey === 0) return;
    onTokenRef.current(null);
    if (widgetIdRef.current && window.turnstile) {
      try {
        window.turnstile.reset(widgetIdRef.current);
      } catch {
        // ignore reset errors
      }
    }
  }, [resetKey]);

  if (!siteKey) {
    return null;
  }

  return (
    <div className={className} aria-label={t("ui.turnstile.aria")}>
      <div ref={containerRef} className="min-h-[65px]" />
      {loadError && (
        <p className="mt-1 text-xs text-red-600 dark:text-red-400">
          {t("ui.turnstile.loadError")}
        </p>
      )}
    </div>
  );
}
