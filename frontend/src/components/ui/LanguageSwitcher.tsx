// [LAYER: UI]
import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import { Check, ChevronDown, Globe, Search } from "lucide-react";
import { useI18n } from "@/i18n/context";
import { cn } from "@/lib/format";

interface LanguageSwitcherProps {
  compact?: boolean;
  align?: "start" | "end";
  className?: string;
}

function handleSwitcherKeyDown(
  e: KeyboardEvent,
  opts: {
    open: boolean;
    count: number;
    activeIndex: number;
    isButtonTarget: boolean;
    onOpen: () => void;
    onClose: () => void;
    onSelectActive: () => void;
    setActiveIndex: (fn: (prev: number) => number) => void;
  },
) {
  if (!opts.open) {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      opts.onOpen();
    }
    return;
  }
  if (e.key === "Escape") {
    e.preventDefault();
    e.stopPropagation();
    opts.onClose();
    return;
  }
  if (opts.count === 0) return;

  if (e.key === "ArrowDown") {
    e.preventDefault();
    opts.setActiveIndex((prev) => (prev + 1) % opts.count);
  } else if (e.key === "ArrowUp") {
    e.preventDefault();
    opts.setActiveIndex((prev) => (prev - 1 + opts.count) % opts.count);
  } else if (e.key === "Home") {
    e.preventDefault();
    opts.setActiveIndex(() => 0);
  } else if (e.key === "End") {
    e.preventDefault();
    opts.setActiveIndex(() => opts.count - 1);
  } else if (e.key === "Enter" && !opts.isButtonTarget) {
    e.preventDefault();
    opts.onSelectActive();
  }
}

export function LanguageSwitcher({
  compact = false,
  align = "end",
  className,
}: LanguageSwitcherProps) {
  const { locale, meta, locales, setLocale, t } = useI18n();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);

  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const listId = useId();
  const searchId = useId();

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return locales;
    return locales.filter(
      (item) =>
        item.nativeName.toLowerCase().includes(q) ||
        item.englishName.toLowerCase().includes(q) ||
        item.code.toLowerCase().includes(q),
    );
  }, [locales, query]);

  useEffect(() => {
    if (!open) return;
    const selectedIdx = filtered.findIndex((item) => item.code === locale);
    setActiveIndex(selectedIdx >= 0 ? selectedIdx : 0);
  }, [open, filtered, locale]);

  useEffect(() => {
    if (!open) return;
    const timer = window.requestAnimationFrame(() => {
      searchRef.current?.focus();
    });
    const onPointerDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onPointerDown);
    return () => {
      window.cancelAnimationFrame(timer);
      document.removeEventListener("mousedown", onPointerDown);
    };
  }, [open]);

  function closeAndRestore() {
    setOpen(false);
    setQuery("");
    window.requestAnimationFrame(() => buttonRef.current?.focus());
  }

  function selectCode(code: string) {
    setLocale(code);
    closeAndRestore();
  }

  function onKeyDown(e: KeyboardEvent) {
    handleSwitcherKeyDown(e, {
      open,
      count: filtered.length,
      activeIndex,
      isButtonTarget: e.target === buttonRef.current,
      onOpen: () => setOpen(true),
      onClose: closeAndRestore,
      onSelectActive: () => {
        const chosen = filtered[activeIndex];
        if (chosen) selectCode(chosen.code);
      },
      setActiveIndex,
    });
  }

  const activeOptionId = filtered[activeIndex]
    ? `${listId}-opt-${filtered[activeIndex].code}`
    : undefined;

  return (
    <div
      ref={rootRef}
      className={cn("relative inline-block", className)}
      onKeyDown={onKeyDown}
    >
      <button
        ref={buttonRef}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-label={t("lang.switcherAria", { language: meta.nativeName })}
        onClick={() => setOpen((v) => !v)}
        className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border bg-card px-2.5 text-xs font-medium text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <Globe className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
        <span lang={meta.bcp47} dir={meta.dir}>
          {compact ? meta.code.toUpperCase() : meta.nativeName}
        </span>
        <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
      </button>

      {open && (
        <div
          className={cn(
            "absolute top-full z-50 mt-1.5 w-72 rounded-xl border border-border bg-popover p-2 text-popover-foreground shadow-xl",
            align === "start" ? "start-0" : "end-0",
          )}
        >
          <div className="relative mb-2">
            <label htmlFor={searchId} className="sr-only">
              {t("lang.searchPlaceholder")}
            </label>
            <Search
              className="pointer-events-none absolute start-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground"
              aria-hidden="true"
            />
            <input
              ref={searchRef}
              id={searchId}
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t("lang.searchPlaceholder")}
              aria-label={t("lang.searchPlaceholder")}
              aria-controls={listId}
              aria-activedescendant={activeOptionId}
              className="h-8 w-full rounded-md border border-input bg-card ps-8 pe-2.5 text-xs text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
          </div>

          <ul
            id={listId}
            role="listbox"
            aria-label={t("lang.switcherLabel")}
            className="max-h-64 space-y-0.5 overflow-y-auto"
          >
            {filtered.length === 0 ? (
              <li className="px-2.5 py-3 text-center text-xs text-muted-foreground">
                {t("lang.noMatches")}
              </li>
            ) : (
              filtered.map((item, idx) => {
                const isSelected = item.code === locale;
                const isActive = idx === activeIndex;
                return (
                  <li
                    key={item.code}
                    id={`${listId}-opt-${item.code}`}
                    role="option"
                    aria-selected={isSelected}
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={() => selectCode(item.code)}
                    className={cn(
                      "flex cursor-pointer items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-xs transition-colors",
                      isSelected
                        ? "bg-accent font-semibold text-accent-foreground"
                        : isActive
                          ? "bg-muted text-foreground"
                          : "text-foreground hover:bg-muted/70",
                    )}
                  >
                    <span className="min-w-0 flex-1 truncate">
                      <span lang={item.bcp47} dir={item.dir} className="block truncate">
                        {item.nativeName}
                      </span>
                      <span className="block truncate text-[11px] font-normal text-muted-foreground">
                        {item.englishName} · {item.code}
                      </span>
                    </span>
                    <span className="flex shrink-0 items-center gap-1">
                      {item.dir === "rtl" && (
                        <span className="rounded border border-border px-1 py-0.5 text-[10px] font-semibold">
                          {t("lang.rtlBadge")}
                        </span>
                      )}
                      {isSelected && <Check className="h-3.5 w-3.5 text-primary" aria-hidden="true" />}
                    </span>
                  </li>
                );
              })
            )}
          </ul>
        </div>
      )}
    </div>
  );
}
