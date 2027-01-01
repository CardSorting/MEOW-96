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
import { AlertCircle, CheckCircle2, Info, X } from "lucide-react";
import { useI18n } from "@/i18n/context";

type ToastKind = "success" | "error" | "info";

interface ToastAction {
  label: string;
  onClick: () => void;
}

interface ToastItem {
  id: number;
  kind: ToastKind;
  title: string;
  description?: string;
  action?: ToastAction;
}

interface ToastContextValue {
  toast: (item: Omit<ToastItem, "id">) => void;
}

const ToastContext = createContext<ToastContextValue>({
  toast: () => {},
});

const TOAST_TTL_MS = 4500;
const MAX_TOASTS = 8;
let nextToastSeq = 1;

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const timersRef = useRef<Map<number, number>>(new Map());
  const { t } = useI18n();

  const dismiss = useCallback((id: number) => {
    const existing = timersRef.current.get(id);
    if (existing !== undefined) {
      window.clearTimeout(existing);
      timersRef.current.delete(id);
    }
    setItems((prev) => prev.filter((x) => x.id !== id));
  }, []);

  const scheduleDismiss = useCallback(
    (id: number, delay = TOAST_TTL_MS) => {
      const existing = timersRef.current.get(id);
      if (existing !== undefined) window.clearTimeout(existing);
      const timer = window.setTimeout(() => dismiss(id), delay);
      timersRef.current.set(id, timer);
    },
    [dismiss],
  );

  const pauseDismiss = useCallback((id: number) => {
    const existing = timersRef.current.get(id);
    if (existing !== undefined) {
      window.clearTimeout(existing);
      timersRef.current.delete(id);
    }
  }, []);

  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      for (const timer of timers.values()) {
        window.clearTimeout(timer);
      }
      timers.clear();
    };
  }, []);

  const toast = useCallback(
    (item: Omit<ToastItem, "id">) => {
      const id = nextToastSeq++;
      setItems((prev) => {
        const next = [...prev, { ...item, id }];
        if (next.length > MAX_TOASTS) {
          const evicted = next.splice(0, next.length - MAX_TOASTS);
          for (const old of evicted) {
            const existing = timersRef.current.get(old.id);
            if (existing !== undefined) {
              window.clearTimeout(existing);
              timersRef.current.delete(old.id);
            }
          }
        }
        return next;
      });
      scheduleDismiss(id, item.action ? 6500 : TOAST_TTL_MS);
    },
    [scheduleDismiss],
  );

  const politeItems = useMemo(() => items.filter((i) => i.kind !== "error"), [items]);
  const assertiveItems = useMemo(() => items.filter((i) => i.kind === "error"), [items]);
  const contextValue = useMemo(() => ({ toast }), [toast]);

  const renderItem = (item: ToastItem) => (
    <div
      key={item.id}
      onMouseEnter={() => pauseDismiss(item.id)}
      onMouseLeave={() => scheduleDismiss(item.id, 2500)}
      onFocus={() => pauseDismiss(item.id)}
      onBlur={() => scheduleDismiss(item.id, 2500)}
      className="pointer-events-auto flex items-start gap-2.5 rounded-xl border border-border bg-card p-3.5 shadow-lg"
    >
      {item.kind === "success" && (
        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-success" aria-hidden="true" />
      )}
      {item.kind === "error" && (
        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" aria-hidden="true" />
      )}
      {item.kind === "info" && (
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
      )}
      <div className="min-w-0 flex-1 text-xs">
        <div className="font-semibold text-foreground">{item.title}</div>
        {item.description && (
          <div className="mt-0.5 text-muted-foreground">{item.description}</div>
        )}
        {item.action && (
          <button
            type="button"
            onClick={() => {
              item.action?.onClick();
              dismiss(item.id);
            }}
            className="mt-1.5 inline-flex items-center rounded font-semibold text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
          >
            {item.action.label}
          </button>
        )}
      </div>
      <button
        type="button"
        aria-label={t("a11y.dismissNotification")}
        onClick={() => dismiss(item.id)}
        className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
      >
        <X className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
    </div>
  );

  return (
    <ToastContext.Provider value={contextValue}>
      {children}
      <div className="fixed end-4 bottom-4 z-50 flex w-full max-w-sm flex-col gap-2 pointer-events-none">
        <div role="status" aria-live="polite" aria-atomic="true" className="flex flex-col gap-2">
          {politeItems.map(renderItem)}
        </div>
        <div role="alert" aria-live="assertive" aria-atomic="true" className="flex flex-col gap-2">
          {assertiveItems.map(renderItem)}
        </div>
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  return useContext(ToastContext);
}
