// [LAYER: UI]
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import {
  Bookmark,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  List,
  Lock,
  Minus,
  Plus,
  X,
} from "lucide-react";
import {
  fetchEbookFileBlobUrl,
  getEbookChapter,
  getEbookManifest,
  saveEbookProgress,
  type EbookChapterResponse,
  type EbookRecord,
} from "@/api/ebooks";
import { ApiError } from "@/api/http";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { useI18n } from "@/i18n/context";
import { useAccessibility } from "@/lib/a11y-context";
import { useFocusTrap } from "@/lib/use-focus-trap";

interface EbookReaderProps {
  open: boolean;
  onClose: () => void;
  slug: string;
  ebook: EbookRecord;
  downloadToken?: string;
  isMerchant?: boolean;
  onRequestPurchase?: (productId: string) => void;
}

const THEME_STYLES: Record<string, { bg: string; fg: string; link: string }> = {
  light: { bg: "#ffffff", fg: "#18181b", link: "#2563eb" },
  sepia: { bg: "#f6efe2", fg: "#3d2f22", link: "#9a4c1d" },
  dark: { bg: "#121318", fg: "#e4e4e7", link: "#60a5fa" },
};

export function EbookReader({
  open,
  onClose,
  slug,
  ebook,
  downloadToken,
  isMerchant = false,
  onRequestPurchase,
}: EbookReaderProps) {
  const { toast } = useToast();
  const { t, meta, dir } = useI18n();
  const { announce } = useAccessibility();
  const readerRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  useFocusTrap(readerRef, { active: open, onEscape: onClose });
  const [unlocked, setUnlocked] = useState(ebook.isFree || isMerchant);
  const [allowDownload, setAllowDownload] = useState(isMerchant || ebook.allowDownload);
  const [tocOpen, setTocOpen] = useState(false);

  // EPUB state
  const [chapterIdx, setChapterIdx] = useState(0);
  const [chapterData, setChapterData] = useState<EbookChapterResponse | null>(null);
  const [chapterLocked, setChapterLocked] = useState(false);
  const [theme, setTheme] = useState<"light" | "sepia" | "dark">("light");
  const [fontSize, setFontSize] = useState(17);
  const [serif, setSerif] = useState(true);
  const [bookmarks, setBookmarks] = useState<string[]>([]);

  // PDF state
  const [pdfBlobUrl, setPdfBlobUrl] = useState<string>("");
  const [pdfPage, setPdfPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [downloading, setDownloading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [manifestReady, setManifestReady] = useState(false);
  const chapterCacheRef = useRef<Map<string, EbookChapterResponse>>(new Map());

  const totalChapters = Math.max(ebook.chapters.length, 1);

  const persistProgress = useCallback(
    (nextCh: number, nextPage: number, nextBm: string[], nextTheme: string, nextFont: number) => {
      if (isMerchant) return;
      const pct =
        ebook.format === "epub"
          ? Math.min(100, Math.round(((nextCh + 1) / totalChapters) * 100))
          : Math.min(100, Math.round((nextPage / Math.max(ebook.pageCount, 1)) * 100));
      void saveEbookProgress(slug, ebook.ebookId, {
        chapterIndex: nextCh,
        pdfPage: nextPage,
        percent: pct,
        bookmarks: nextBm,
        readerTheme: nextTheme,
        fontSizePx: nextFont,
      }).catch(() => {
        // Ignore progress errors for anonymous guests without a viewer token
      });
    },
    [ebook.ebookId, ebook.format, ebook.pageCount, isMerchant, slug, totalChapters],
  );

  useEffect(() => {
    if (!open) {
      setManifestReady(false);
      return;
    }
    let cancelled = false;
    setManifestReady(false);
    setLoading(true);
    setErrorMsg(null);
    setChapterLocked(false);

    getEbookManifest(slug, ebook.ebookId, isMerchant)
      .then((manifest) => {
        if (cancelled) return;
        setUnlocked(manifest.unlocked);
        setAllowDownload(manifest.allowDownload);
        const saved = manifest.savedProgress;
        if (saved) {
          setChapterIdx(Math.min(saved.chapterIndex, Math.max(manifest.ebook.chapters.length - 1, 0)));
          setPdfPage(Math.max(1, saved.pdfPage));
          setBookmarks(saved.bookmarks ?? []);
          if (saved.readerTheme === "sepia" || saved.readerTheme === "dark") {
            setTheme(saved.readerTheme);
          }
          setFontSize(saved.fontSizePx || 17);
        } else {
          setChapterIdx(0);
          setPdfPage(1);
          setBookmarks([]);
        }
        setManifestReady(true);
      })
      .catch((err) => {
        if (!cancelled) {
          setErrorMsg(err instanceof Error ? err.message : "Failed to load manifest");
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [ebook.ebookId, isMerchant, open, slug]);

  // Load current EPUB chapter (cached per book/chapter)
  useEffect(() => {
    if (!open || ebook.format !== "epub" || !manifestReady) return;
    const cacheKey = `${slug}::${ebook.ebookId}::${chapterIdx}::${isMerchant}`;
    const cached = chapterCacheRef.current.get(cacheKey);
    if (cached) {
      setChapterData(cached);
      setErrorMsg(null);
      setChapterLocked(false);
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setErrorMsg(null);
    setChapterLocked(false);
    getEbookChapter(slug, ebook.ebookId, chapterIdx, isMerchant)
      .then((ch) => {
        if (cancelled) return;
        if (chapterCacheRef.current.size >= 32) {
          const oldest = chapterCacheRef.current.keys().next().value;
          if (oldest !== undefined) chapterCacheRef.current.delete(oldest);
        }
        chapterCacheRef.current.set(cacheKey, ch);
        setChapterData(ch);
        setLoading(false);
      })
      .catch((err) => {
        if (cancelled) return;
        setLoading(false);
        if (err instanceof ApiError && err.status === 403) {
          setChapterLocked(true);
        } else {
          setErrorMsg(err instanceof Error ? err.message : "Failed to load chapter");
        }
      });

    return () => {
      cancelled = true;
    };
  }, [chapterIdx, ebook.ebookId, ebook.format, isMerchant, manifestReady, open, slug]);

  // Stream PDF blob only once per open/book/token
  useEffect(() => {
    setPdfBlobUrl("");
    if (!open || ebook.format !== "pdf") return;
    let cancelled = false;
    let activeBlob = "";
    setLoading(true);
    setErrorMsg(null);
    fetchEbookFileBlobUrl(slug, ebook.ebookId, { downloadToken, useMerchantAuth: isMerchant })
      .then((url) => {
        if (cancelled) {
          URL.revokeObjectURL(url);
          return;
        }
        activeBlob = url;
        setPdfBlobUrl(url);
        setLoading(false);
      })
      .catch((err) => {
        if (cancelled) return;
        setPdfBlobUrl("");
        setLoading(false);
        setErrorMsg(err instanceof Error ? err.message : "Purchase required to view full PDF");
      });

    return () => {
      cancelled = true;
      if (activeBlob) URL.revokeObjectURL(activeBlob);
    };
  }, [downloadToken, ebook.ebookId, ebook.format, isMerchant, open, slug]);

  // Keyboard shortcuts
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (ebook.format === "epub" && e.key === "ArrowRight" && chapterIdx + 1 < totalChapters) {
        const next = chapterIdx + 1;
        setChapterIdx(next);
        persistProgress(next, pdfPage, bookmarks, theme, fontSize);
        announce(t("store.ebooks.chapterProgress", { current: next + 1, total: totalChapters }));
      } else if (ebook.format === "epub" && e.key === "ArrowLeft" && chapterIdx > 0) {
        const prev = chapterIdx - 1;
        setChapterIdx(prev);
        persistProgress(prev, pdfPage, bookmarks, theme, fontSize);
        announce(t("store.ebooks.chapterProgress", { current: prev + 1, total: totalChapters }));
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [announce, bookmarks, chapterIdx, ebook.format, fontSize, onClose, open, pdfPage, persistProgress, t, theme, totalChapters]);

  const epubSrcDoc = useMemo(() => {
    if (!chapterData) return "";
    const colors = THEME_STYLES[theme] ?? THEME_STYLES.light;
    const family = serif ? "Georgia, 'Times New Roman', serif" : "system-ui, -apple-system, sans-serif";
    return `<!doctype html><html lang="${meta.bcp47}" dir="${dir}"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:;"><style>
      body{background:${colors.bg};color:${colors.fg};font-family:${family};font-size:${fontSize}px;line-height:1.72;max-width:44rem;margin:0 auto;padding:2rem 1.5rem 4rem;}
      a{color:${colors.link};}img{max-width:100%;height:auto;border-radius:6px;}h1,h2,h3{line-height:1.25;}
      ${chapterData.css}
    </style></head><body>${chapterData.html}</body></html>`;
  }, [chapterData, dir, fontSize, meta.bcp47, serif, theme]);

  if (!open) return null;

  const bmKey = ebook.format === "epub" ? `ch:${chapterIdx + 1}` : `page:${pdfPage}`;
  const isBookmarked = bookmarks.includes(bmKey);

  function toggleBookmark() {
    const next = isBookmarked ? bookmarks.filter((b) => b !== bmKey) : [bmKey, ...bookmarks];
    setBookmarks(next);
    persistProgress(chapterIdx, pdfPage, next, theme, fontSize);
    toast({ kind: "info", title: isBookmarked ? "Bookmark removed" : `Bookmarked ${bmKey}` });
  }

  return (
    <div
      ref={readerRef}
      tabIndex={-1}
      className="fixed inset-0 z-50 flex flex-col bg-background focus-visible:outline-none"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
    >
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-card px-4 py-2.5 text-xs">
        <div className="flex items-center gap-2 min-w-0">
          {ebook.format === "epub" && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              aria-expanded={tocOpen}
              onClick={() => setTocOpen((v) => !v)}
            >
              <List className="h-3.5 w-3.5" aria-hidden="true" />
              {t("store.ebooks.contents")}
            </Button>
          )}
          <BookOpen className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
          <h2 id={titleId} className="truncate font-semibold text-foreground">
            {ebook.title}
          </h2>
          <Badge tone="neutral">{ebook.format.toUpperCase()}</Badge>
          {!unlocked && (
            <Badge tone="warning">
              {t("store.ebooks.preview")} ({ebook.previewChapters})
            </Badge>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {ebook.format === "epub" && (
            <>
              {(["light", "sepia", "dark"] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => {
                    setTheme(t);
                    persistProgress(chapterIdx, pdfPage, bookmarks, t, fontSize);
                  }}
                  className={`rounded-md border px-2 py-1 capitalize ${
                    theme === t ? "border-primary bg-primary/10 font-semibold" : "border-border"
                  }`}
                >
                  {t}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setSerif((s) => !s)}
                className="rounded-md border border-border px-2 py-1"
              >
                {serif ? "Serif" : "Sans"}
              </button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                aria-label={t("store.ebooks.decreaseFont")}
                onClick={() => setFontSize((f) => Math.max(13, f - 1))}
              >
                <Minus className="h-3 w-3" aria-hidden="true" />
              </Button>
              <span className="w-8 text-center font-mono">{fontSize}px</span>
              <Button
                type="button"
                size="sm"
                variant="outline"
                aria-label={t("store.ebooks.increaseFont")}
                onClick={() => setFontSize((f) => Math.min(26, f + 1))}
              >
                <Plus className="h-3 w-3" aria-hidden="true" />
              </Button>
            </>
          )}

          {ebook.format === "pdf" && pdfBlobUrl && (
            <>
              <label className="inline-flex items-center gap-1">
                <span>{t("store.ebooks.pageLabel")}</span>
                <input
                  type="number"
                  aria-label={t("store.ebooks.pageLabel")}
                  min={1}
                  max={Math.max(ebook.pageCount, 1)}
                  value={pdfPage}
                  onChange={(e) => {
                    const p = Math.max(1, Number.parseInt(e.target.value || "1", 10) || 1);
                    setPdfPage(p);
                    persistProgress(chapterIdx, p, bookmarks, theme, fontSize);
                  }}
                  className="h-7 w-14 rounded border border-input bg-background px-1.5 text-center font-mono"
                />
              </label>
              <a
                href={pdfBlobUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-8 items-center gap-1 rounded-md border border-border px-2.5 font-medium hover:bg-muted"
              >
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                {t("store.ebooks.openTab")}
              </a>
            </>
          )}

          <Button
            type="button"
            size="sm"
            variant={isBookmarked ? "primary" : "outline"}
            aria-pressed={isBookmarked}
            onClick={toggleBookmark}
          >
            <Bookmark className="h-3.5 w-3.5" aria-hidden="true" />
            {isBookmarked ? t("store.ebooks.bookmarked") : t("store.ebooks.bookmark")}
          </Button>

          {allowDownload && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              loading={downloading}
              onClick={async () => {
                setDownloading(true);
                try {
                  const blobUrl = await fetchEbookFileBlobUrl(slug, ebook.ebookId, {
                    downloadToken,
                    useMerchantAuth: isMerchant,
                    download: true,
                  });
                  const a = document.createElement("a");
                  a.href = blobUrl;
                  a.download =
                    ebook.filename ||
                    `${ebook.title || ebook.ebookId}.${ebook.format === "epub" ? "epub" : "pdf"}`;
                  document.body.appendChild(a);
                  a.click();
                  a.remove();
                  window.setTimeout(() => URL.revokeObjectURL(blobUrl), 1_000);
                } catch (err) {
                  toast({
                    kind: "error",
                    title: "Download failed",
                    description: err instanceof Error ? err.message : "Unable to download eBook.",
                  });
                } finally {
                  setDownloading(false);
                }
              }}
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              {t("common.download")}
            </Button>
          )}

          <Button
            type="button"
            size="sm"
            variant="ghost"
            aria-label={t("store.ebooks.closeReader")}
            onClick={onClose}
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </Button>
        </div>
      </header>

      <div className="relative flex flex-1 min-h-0">
        {tocOpen && ebook.format === "epub" && (
          <aside
            aria-label={t("store.ebooks.tocTitle")}
            className="w-64 shrink-0 overflow-y-auto border-e border-border bg-card p-3 space-y-1 text-xs"
          >
            <div className="mb-2 font-semibold text-foreground">{t("store.ebooks.tocTitle")}</div>
            {ebook.chapters.map((ch) => {
              const locked = !unlocked && ch.index >= ebook.previewChapters;
              const current = ch.index === chapterIdx;
              return (
                <button
                  key={ch.id || ch.index}
                  type="button"
                  aria-current={current ? "page" : undefined}
                  onClick={() => {
                    setChapterIdx(ch.index);
                    persistProgress(ch.index, pdfPage, bookmarks, theme, fontSize);
                    announce(
                      t("store.ebooks.chapterProgress", {
                        current: ch.index + 1,
                        total: totalChapters,
                      }),
                    );
                  }}
                  className={`flex w-full items-center justify-between gap-2 rounded-md px-2.5 py-2 text-start transition ${
                    current
                      ? "bg-primary/10 font-semibold text-primary"
                      : "hover:bg-muted text-foreground"
                  }`}
                >
                  <span className="truncate">{ch.title}</span>
                  {locked && <Lock className="h-3 w-3 shrink-0 text-amber-600" aria-hidden="true" />}
                </button>
              );
            })}
            {bookmarks.length > 0 && (
              <div className="pt-3 border-t border-border mt-3 space-y-1">
                <div className="font-semibold text-muted-foreground">Bookmarks</div>
                <div className="flex flex-wrap gap-1">
                  {bookmarks.map((bm) => (
                    <Badge key={bm} tone="neutral">
                      {bm}
                    </Badge>
                  ))}
                </div>
              </div>
            )}
          </aside>
        )}

        <div className="flex-1 min-w-0 bg-muted/20 flex flex-col">
          {loading ? (
            <div className="flex flex-1 items-center justify-center text-xs text-muted-foreground">
              Loading {ebook.format.toUpperCase()} content from GALX CDN...
            </div>
          ) : chapterLocked ? (
            <div className="flex flex-1 items-center justify-center p-6">
              <div className="max-w-md space-y-4 rounded-2xl border border-border bg-card p-6 text-center shadow-sm">
                <Lock className="mx-auto h-8 w-8 text-amber-600" aria-hidden="true" />
                <h2 className="text-base font-semibold">Sample Preview Ended</h2>
                <p className="text-xs text-muted-foreground">
                  Chapters 1–{ebook.previewChapters} are free to preview. Purchase the full edition
                  to unlock all {totalChapters} chapters.
                </p>
                {ebook.productId && onRequestPurchase && (
                  <Button
                    type="button"
                    onClick={() => {
                      onClose();
                      onRequestPurchase(ebook.productId!);
                    }}
                  >
                    Purchase Full eBook
                  </Button>
                )}
              </div>
            </div>
          ) : errorMsg ? (
            <div className="flex flex-1 items-center justify-center p-6">
              <div className="max-w-md space-y-3 rounded-2xl border border-border bg-card p-6 text-center text-xs">
                <div className="font-semibold text-destructive">{errorMsg}</div>
                {ebook.productId && onRequestPurchase && !unlocked && (
                  <Button
                    type="button"
                    onClick={() => {
                      onClose();
                      onRequestPurchase(ebook.productId!);
                    }}
                  >
                    Unlock eBook
                  </Button>
                )}
              </div>
            </div>
          ) : ebook.format === "epub" ? (
            <iframe
              sandbox=""
              title={`${ebook.title} — ${chapterData?.title ?? "Chapter"}`}
              srcDoc={epubSrcDoc}
              className="h-full w-full flex-1 border-0"
            />
          ) : (
            <iframe
              title={ebook.title}
              src={pdfBlobUrl ? `${pdfBlobUrl}#page=${pdfPage}` : undefined}
              className="h-full w-full flex-1 border-0 bg-zinc-900"
            />
          )}
        </div>
      </div>

      {ebook.format === "epub" && (
        <footer className="flex items-center justify-between border-t border-border bg-card px-4 py-2 text-xs">
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={chapterIdx <= 0}
            onClick={() => {
              const prev = Math.max(0, chapterIdx - 1);
              setChapterIdx(prev);
              persistProgress(prev, pdfPage, bookmarks, theme, fontSize);
              announce(
                t("store.ebooks.chapterProgress", {
                  current: prev + 1,
                  total: totalChapters,
                }),
              );
            }}
          >
            <ChevronLeft className="h-3.5 w-3.5 rtl:rotate-180" aria-hidden="true" />
            {t("store.ebooks.prevChapter")}
          </Button>
          <span className="text-muted-foreground">
            {t("store.ebooks.chapterProgress", {
              current: chapterIdx + 1,
              total: totalChapters,
            })}
          </span>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={chapterIdx + 1 >= totalChapters}
            onClick={() => {
              const next = Math.min(totalChapters - 1, chapterIdx + 1);
              setChapterIdx(next);
              persistProgress(next, pdfPage, bookmarks, theme, fontSize);
              announce(
                t("store.ebooks.chapterProgress", {
                  current: next + 1,
                  total: totalChapters,
                }),
              );
            }}
          >
            {t("store.ebooks.nextChapter")}
            <ChevronRight className="h-3.5 w-3.5 rtl:rotate-180" aria-hidden="true" />
          </Button>
        </footer>
      )}
    </div>
  );
}
