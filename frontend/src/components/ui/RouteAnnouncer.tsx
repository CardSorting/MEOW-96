// [LAYER: UI]
import { useEffect, useRef } from "react";
import { useLocation } from "react-router-dom";
import { useI18n } from "@/i18n/context";
import { useAccessibility } from "@/lib/a11y-context";

export function RouteAnnouncer() {
  const { pathname } = useLocation();
  const { announce } = useAccessibility();
  const { t } = useI18n();
  const isFirstRender = useRef(true);
  const tRef = useRef(t);
  const announceRef = useRef(announce);
  tRef.current = t;
  announceRef.current = announce;

  useEffect(() => {
    if (isFirstRender.current) {
      isFirstRender.current = false;
      return;
    }
    const timer = window.requestAnimationFrame(() => {
      const heading =
        document.querySelector<HTMLElement>("main h1") ??
        document.querySelector<HTMLElement>("h1");
      const pageTitle = heading?.textContent?.trim() || document.title || pathname;
      announceRef.current(tRef.current("a11y.routeChanged", { title: pageTitle }), "polite");

      const mainEl = document.getElementById("main-content");
      if (mainEl) {
        if (!mainEl.hasAttribute("tabindex")) {
          mainEl.setAttribute("tabindex", "-1");
        }
        mainEl.focus({ preventScroll: true });
      }
    });
    return () => window.cancelAnimationFrame(timer);
  }, [pathname]);

  return null;
}
