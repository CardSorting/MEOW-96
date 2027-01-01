// [LAYER: UI]
import { useState, type FormEvent } from "react";
import {
  ArrowRight,
  HelpCircle,
  MessageSquare,
  PackageSearch,
  Search,
  ShoppingBag,
  Sparkles,
} from "lucide-react";
import { Link } from "react-router-dom";
import { useI18n } from "@/i18n/context";
import { ROUTES } from "@/lib/routes";
import {
  formatContextSummary,
  type MessengerOrderContext,
} from "@/lib/messenger-widget";

interface StoreMessengerHomeTabProps {
  slug: string;
  storeName: string;
  welcomeMessage: string;
  presenceLabel: string;
  presenceDotClass: string;
  replyEstimate: string;
  context?: MessengerOrderContext;
  unreadCount: number;
  onStartChat: (prefill?: string) => void;
  onSearchHelp: (query: string) => void;
}

export function StoreMessengerHomeTab({
  slug,
  storeName,
  welcomeMessage,
  presenceLabel,
  presenceDotClass,
  replyEstimate,
  context,
  unreadCount,
  onStartChat,
  onSearchHelp,
}: StoreMessengerHomeTabProps) {
  const { t } = useI18n();
  const [helpQuery, setHelpQuery] = useState("");
  const contextLine = formatContextSummary(context);

  function handleSearchSubmit(e: FormEvent) {
    e.preventDefault();
    onSearchHelp(helpQuery.trim());
  }

  return (
    <div className="space-y-3.5 p-4">
      <div className="rounded-xl border border-border bg-gradient-to-br from-primary/10 via-card to-card p-3.5">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-foreground">
            <span
              className={`h-2 w-2 rounded-full ${presenceDotClass}`}
              aria-hidden="true"
            />
            {presenceLabel}
          </span>
          <span className="text-[11px] text-muted-foreground">{replyEstimate}</span>
        </div>
        <h3 className="mt-2 text-sm font-semibold text-foreground">
          {t("store.ext.messenger.welcomeHeading", { storeName })}
        </h3>
        <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
          {welcomeMessage}
        </p>

        {contextLine && (
          <div className="mt-2.5 flex items-center gap-1.5 rounded-lg border border-primary/25 bg-primary/5 px-2.5 py-1.5 text-[11px] font-medium text-foreground">
            <Sparkles className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
            <span className="truncate">{contextLine}</span>
          </div>
        )}
      </div>

      <button
        type="button"
        onClick={() => onStartChat()}
        className="flex w-full cursor-pointer items-center justify-between gap-3 rounded-xl border border-primary/30 bg-primary px-3.5 py-3 text-start text-primary-foreground shadow-sm transition-opacity hover:opacity-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none"
      >
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-xs font-semibold">
            <MessageSquare className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{t("store.messages.sendBtn")}</span>
            {unreadCount > 0 && (
              <span className="rounded-full bg-primary-foreground/20 px-1.5 py-0.5 text-[10px]">
                {unreadCount}
              </span>
            )}
          </div>
          <div className="mt-0.5 text-[11px] opacity-90">{replyEstimate}</div>
        </div>
        <ArrowRight className="h-4 w-4 shrink-0 rtl:rotate-180" aria-hidden="true" />
      </button>

      <form onSubmit={handleSearchSubmit} className="space-y-1.5">
        <label htmlFor="store-messenger-home-search" className="sr-only">
          {t("store.kb.searchLabel")}
        </label>
        <div className="relative">
          <Search
            className="pointer-events-none absolute top-3 start-3 h-3.5 w-3.5 text-muted-foreground sm:top-2.5"
            aria-hidden="true"
          />
          <input
            id="store-messenger-home-search"
            type="search"
            value={helpQuery}
            onChange={(e) => setHelpQuery(e.target.value)}
            placeholder={t("store.kb.searchPlaceholder")}
            className="h-10 w-full rounded-lg border border-border bg-background ps-8 pe-3 text-base text-foreground placeholder:text-muted-foreground sm:h-9 sm:text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
        </div>
      </form>

      <div className="space-y-1.5">
        <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
          {t("store.bio.quickLinks")}
        </div>
        <div className="grid grid-cols-1 gap-1.5">
          <Link
            to={ROUTES.storeTrack(slug)}
            className="flex items-center justify-between rounded-lg border border-border bg-card px-3 py-2 text-xs font-medium text-foreground transition-colors hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none"
          >
            <span className="flex items-center gap-2">
              <PackageSearch className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
              {t("store.kb.orderLookupBtn")}
            </span>
            <ArrowRight className="h-3.5 w-3.5 text-muted-foreground rtl:rotate-180" aria-hidden="true" />
          </Link>
          <button
            type="button"
            onClick={() => onStartChat()}
            className="flex w-full cursor-pointer items-center justify-between rounded-lg border border-border bg-card px-3 py-2 text-start text-xs font-medium text-foreground transition-colors hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none"
          >
            <span className="flex items-center gap-2">
              <ShoppingBag className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
              {t("store.ext.messenger.askOrder")}
            </span>
            <ArrowRight className="h-3.5 w-3.5 text-muted-foreground rtl:rotate-180" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => onSearchHelp("")}
            className="flex w-full cursor-pointer items-center justify-between rounded-lg border border-border bg-card px-3 py-2 text-start text-xs font-medium text-foreground transition-colors hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none"
          >
            <span className="flex items-center gap-2">
              <HelpCircle className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
              {t("store.footer.supportKb")}
            </span>
            <ArrowRight className="h-3.5 w-3.5 text-muted-foreground rtl:rotate-180" aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  );
}
