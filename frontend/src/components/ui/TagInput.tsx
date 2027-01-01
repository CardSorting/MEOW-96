// [LAYER: UI]
import { useMemo, useRef, useState, type ClipboardEvent, type KeyboardEvent } from "react";
import { Hash, Plus, Sparkles, X } from "lucide-react";
import { useI18n } from "@/i18n/context";
import { cn } from "@/lib/format";
import {
  ALL_CURATED_TAGS,
  MAX_PRODUCT_TAGS,
  normalizeTag,
  normalizeTags,
  parseTagInputString,
  suggestTagsFromText,
} from "@/lib/tags";

interface TagInputProps {
  id?: string;
  label?: string;
  hint?: string;
  value: string[];
  onChange: (next: string[]) => void;
  /** Existing tags from the merchant's store (shown first in autocomplete for consistency). */
  storeTags?: string[];
  /** Optional text (e.g. title + summary + category) used by the one-click Auto-suggest button. */
  autoSuggestSource?: { text: string; category?: string };
  maxTags?: number;
  placeholder?: string;
  compact?: boolean;
  disabled?: boolean;
}

/**
 * Shopify-style approachable tag input with chip editing, paste-to-split,
 * store + curated autocomplete, and one-click auto-suggest for non-technical merchants.
 */
export function TagInput({
  id,
  label,
  hint,
  value,
  onChange,
  storeTags = [],
  autoSuggestSource,
  maxTags = MAX_PRODUCT_TAGS,
  placeholder = "e.g. limited-edition, gift-idea, lo-fi…",
  compact = false,
  disabled = false,
}: TagInputProps) {
  const { t } = useI18n();
  const resolvedLabel = label ?? t("ui.tags.label");
  const resolvedHint = hint ?? t("ui.tags.hint");
  const [draft, setDraft] = useState("");
  const [open, setOpen] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const normalized = useMemo(() => normalizeTags(value, maxTags), [value, maxTags]);
  const atLimit = normalized.length >= maxTags;

  const suggestions = useMemo(() => {
    const pool = Array.from(new Set([...storeTags, ...ALL_CURATED_TAGS]));
    const q = draft.trim().replace(/^#+/, "").toLowerCase();
    return pool
      .filter((t) => !normalized.includes(t))
      .filter((t) => (!q ? true : t.includes(q)))
      .slice(0, compact ? 6 : 10);
  }, [storeTags, draft, normalized, compact]);

  const autoSuggestions = useMemo(() => {
    if (!autoSuggestSource?.text.trim()) return [];
    return suggestTagsFromText(
      autoSuggestSource.text,
      autoSuggestSource.category,
      normalized,
      5,
    );
  }, [autoSuggestSource, normalized]);

  function addRawTags(rawList: string[]) {
    if (disabled) return;
    const next = normalizeTags([...normalized, ...rawList], maxTags);
    onChange(next);
  }

  function commitDraft() {
    if (!draft.trim()) return;
    const parsed = parseTagInputString(draft, maxTags);
    if (parsed.length > 0) {
      addRawTags(parsed);
    }
    setDraft("");
  }

  function removeTag(tag: string) {
    if (disabled) return;
    onChange(normalized.filter((t) => t !== tag));
  }

  function handleKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Enter" || e.key === ",") {
      e.preventDefault();
      commitDraft();
      return;
    }
    if (e.key === "Backspace" && !draft && normalized.length > 0) {
      e.preventDefault();
      removeTag(normalized[normalized.length - 1]);
      return;
    }
    if (e.key === "Escape") {
      setOpen(false);
    }
  }

  function handlePaste(e: ClipboardEvent<HTMLInputElement>) {
    const pasted = e.clipboardData.getData("text");
    if (pasted.includes(",") || pasted.includes("\n") || pasted.includes(";")) {
      e.preventDefault();
      addRawTags(parseTagInputString(pasted, maxTags));
      setDraft("");
    }
  }

  const canCreateCustom =
    Boolean(draft.trim()) &&
    Boolean(normalizeTag(draft)) &&
    !normalized.includes(normalizeTag(draft) ?? "");

  return (
    <div className="space-y-1.5">
      {!compact && (
        <div className="flex items-center justify-between gap-2">
          <label htmlFor={id} className="text-xs font-medium text-foreground">
            {resolvedLabel}
          </label>
          <span className="font-mono text-[10px] text-muted-foreground">
            {normalized.length} / {maxTags}
          </span>
        </div>
      )}

      <div
        onClick={() => inputRef.current?.focus()}
        className={cn(
          "relative flex min-h-10 flex-wrap items-center gap-1.5 rounded-lg border border-input bg-background px-2.5 py-1.5 text-xs transition-colors focus-within:border-primary focus-within:ring-2 focus-within:ring-ring/30",
          compact && "min-h-8 py-1",
          disabled && "opacity-60 pointer-events-none",
        )}
      >
        {normalized.map((tag) => (
          <span
            key={tag}
            className="inline-flex items-center gap-1 rounded-full border border-primary/25 bg-accent px-2 py-0.5 font-mono text-[11px] font-medium text-accent-foreground"
          >
            <Hash className="h-2.5 w-2.5 opacity-70" aria-hidden="true" />
            {tag}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                removeTag(tag);
              }}
              aria-label={t("ui.tags.removeAria", { tag })}
              className="ms-0.5 inline-flex h-6 w-6 items-center justify-center rounded-full hover:bg-primary/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
            >
              <X className="h-3 w-3" aria-hidden="true" />
            </button>
          </span>
        ))}

        {!atLimit && (
          <input
            ref={inputRef}
            id={id}
            type="text"
            value={draft}
            disabled={disabled}
            onFocus={() => setOpen(true)}
            onBlur={() => {
              window.setTimeout(() => setOpen(false), 150);
            }}
            onChange={(e) => {
              setDraft(e.target.value);
              setOpen(true);
            }}
            onKeyDown={handleKeyDown}
            onPaste={handlePaste}
            placeholder={normalized.length === 0 ? placeholder : t("ui.tags.addAnother")}
            className="min-w-[120px] flex-1 rounded bg-transparent py-0.5 text-xs text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
          />
        )}

        {canCreateCustom && !atLimit && (
          <button
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              commitDraft();
            }}
            className="inline-flex items-center gap-1 rounded-md bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary hover:bg-primary/20 cursor-pointer"
          >
            <Plus className="h-3 w-3" aria-hidden="true" />
            +#{normalizeTag(draft)}
          </button>
        )}
      </div>

      {/* Live Autocomplete Popover */}
      {open && !atLimit && suggestions.length > 0 && (
        <div className="rounded-xl border border-border bg-card p-2 shadow-sm">
          <div className="mb-1.5 flex items-center justify-between px-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
            <span>{draft.trim() ? t("ui.tags.matching") : t("ui.tags.popular")}</span>
            <span>{t("ui.tags.clickToAdd")}</span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {suggestions.map((tag) => (
              <button
                key={tag}
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  addRawTags([tag]);
                  setDraft("");
                }}
                className="inline-flex items-center gap-1 rounded-full border border-border bg-background px-2.5 py-0.5 font-mono text-[11px] text-foreground transition-colors hover:border-primary/50 hover:bg-accent hover:text-accent-foreground cursor-pointer"
              >
                <Plus className="h-2.5 w-2.5 text-primary" aria-hidden="true" />#{tag}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* One-Click Auto-Suggest Strip */}
      {!atLimit && autoSuggestions.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-muted-foreground">
            <Sparkles className="h-3 w-3 text-primary" aria-hidden="true" />
            {t("ui.tags.suggested")}
          </span>
          {autoSuggestions.map((tag) => (
            <button
              key={tag}
              type="button"
              onClick={() => addRawTags([tag])}
              className="rounded-full border border-dashed border-primary/40 bg-primary/5 px-2 py-0.5 font-mono text-[10px] font-medium text-primary hover:bg-primary/15 cursor-pointer"
            >
              + #{tag}
            </button>
          ))}
          {autoSuggestions.length > 1 && (
            <button
              type="button"
              onClick={() => addRawTags(autoSuggestions)}
              className="text-[11px] font-medium text-primary hover:underline cursor-pointer"
            >
              {t("ui.tags.addAll")}
            </button>
          )}
        </div>
      )}

      {!compact && resolvedHint && <p className="text-[11px] text-muted-foreground">{resolvedHint}</p>}
    </div>
  );
}
