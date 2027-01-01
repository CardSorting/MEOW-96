// [LAYER: UI]
import { useEffect, useRef, type RefObject } from "react";
import { getVisibleFocusables } from "./a11y.ts";

interface BodyScrollLockState {
  count: number;
  previousOverflow: string;
}

const bodyScrollLockByElement = new WeakMap<HTMLElement, BodyScrollLockState>();

function acquireBodyLock(): () => void {
  if (typeof document === "undefined" || !document.body) return () => {};
  const body = document.body;
  let state = bodyScrollLockByElement.get(body);
  if (!state) {
    state = { count: 0, previousOverflow: body.style.overflow };
    bodyScrollLockByElement.set(body, state);
    body.style.overflow = "hidden";
  }
  state.count += 1;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    const current = bodyScrollLockByElement.get(body);
    if (!current) return;
    current.count = Math.max(0, current.count - 1);
    if (current.count === 0) {
      body.style.overflow = current.previousOverflow;
      bodyScrollLockByElement.delete(body);
    }
  };
}

interface UseFocusTrapOptions {
  active: boolean;
  onEscape?: () => void;
  initialFocusRef?: RefObject<HTMLElement | null>;
  lockScroll?: boolean;
}

export function useFocusTrap(
  containerRef: RefObject<HTMLElement | null>,
  {
    active,
    onEscape,
    initialFocusRef,
    lockScroll = true,
  }: UseFocusTrapOptions,
): void {
  const onEscapeRef = useRef(onEscape);
  onEscapeRef.current = onEscape;

  useEffect(() => {
    if (!active || typeof document === "undefined") return;
    const container = containerRef.current;
    if (!container) return;

    const triggerEl = document.activeElement as HTMLElement | null;
    const releaseLock = lockScroll ? acquireBodyLock() : () => {};

    // Move initial focus inside dialog/drawer on open
    const focusTimer = window.requestAnimationFrame(() => {
      const target =
        initialFocusRef?.current ??
        getVisibleFocusables(container)[0] ??
        container;
      if (target === container && !container.hasAttribute("tabindex")) {
        container.setAttribute("tabindex", "-1");
      }
      target?.focus?.({ preventScroll: true });
    });

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (onEscapeRef.current) {
          e.stopPropagation();
          e.preventDefault();
          onEscapeRef.current();
        }
        return;
      }
      if (e.key !== "Tab") return;

      const focusables = getVisibleFocusables(container);
      if (focusables.length === 0) {
        e.preventDefault();
        container.focus({ preventScroll: true });
        return;
      }
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const current = document.activeElement as HTMLElement | null;

      if (!current || !container.contains(current)) {
        e.preventDefault();
        (e.shiftKey ? last : first).focus();
        return;
      }
      if (e.shiftKey && current === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && current === last) {
        e.preventDefault();
        first.focus();
      }
    };

    document.addEventListener("keydown", onKeyDown, true);

    return () => {
      window.cancelAnimationFrame(focusTimer);
      document.removeEventListener("keydown", onKeyDown, true);
      releaseLock();
      if (
        triggerEl &&
        typeof triggerEl.focus === "function" &&
        triggerEl.isConnected
      ) {
        window.requestAnimationFrame(() => {
          triggerEl.focus({ preventScroll: true });
        });
      }
    };
  }, [active, containerRef, initialFocusRef, lockScroll]);
}
