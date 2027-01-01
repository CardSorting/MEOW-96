// [LAYER: UI]
import { useMemo, useState } from "react";
import { ChevronDown, ChevronUp, MessageSquare, Search } from "lucide-react";
import { Link } from "react-router-dom";
import { useI18n } from "@/i18n/context";
import { ROUTES } from "@/lib/routes";
import {
  buildMessengerFaqItems,
  filterMessengerFaqs,
  type MessengerFaqItem,
} from "@/lib/messenger-widget";

interface StoreMessengerHelpTabProps {
  slug: string;
  storeName: string;
  supportEmail?: string;
  initialQuery?: string;
  onAskTeam: (question?: string) => void;
}

function resolveActionPath(slug: string, kind: MessengerFaqItem["actionKind"]): string | null {
  switch (kind) {
    case "track":
      return ROUTES.storeTrack(slug);
    case "cart":
      return ROUTES.storeCart(slug);
    case "account":
      return ROUTES.storeAccount(slug);
    case "messages":
      return ROUTES.storeMessages(slug);
    default:
      return null;
  }
}

export function StoreMessengerHelpTab({
  slug,
  storeName,
  supportEmail,
  initialQuery = "",
  onAskTeam,
}: StoreMessengerHelpTabProps) {
  const { t } = useI18n();
  const [query, setQuery] = useState(initialQuery);
  const [openId, setOpenId] = useState<string | null>("faq-track-order");

  const allItems = useMemo(
    () => buildMessengerFaqItems(storeName, supportEmail),
    [storeName, supportEmail],
  );
  const filtered = useMemo(() => filterMessengerFaqs(allItems, query), [allItems, query]);

  return (
    <div className="flex min-h-[320px] flex-1 flex-col sm:h-[390px] sm:flex-none">
      <div className="border-b border-border p-3">
        <label htmlFor="store-messenger-faq-search" className="sr-only">
          {t("store.kb.searchLabel")}
        </label>
        <div className="relative">
          <Search
            className="pointer-events-none absolute top-3 start-3 h-3.5 w-3.5 text-muted-foreground sm:top-2.5"
            aria-hidden="true"
          />
          <input
            id="store-messenger-faq-search"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t("store.kb.searchPlaceholder")}
            className="h-10 w-full rounded-lg border border-border bg-background ps-8 pe-3 text-base text-foreground placeholder:text-muted-foreground sm:h-9 sm:text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
        </div>
      </div>

      <div className="flex-1 space-y-2 overflow-y-auto p-3">
        {filtered.length === 0 ? (
          <div className="rounded-xl border border-border bg-muted/30 p-5 text-center text-xs text-muted-foreground">
            <p>{t("store.kb.noResults")}</p>
            <button
              type="button"
              onClick={() => onAskTeam()}
              className="mt-2.5 inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground hover:opacity-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
              {t("store.footer.contactSupport")}
            </button>
          </div>
        ) : (
          filtered.map((item) => {
            const expanded = openId === item.id;
            const actionHref = resolveActionPath(slug, item.actionKind);
            return (
              <div
                key={item.id}
                className="overflow-hidden rounded-xl border border-border bg-card"
              >
                <button
                  type="button"
                  aria-expanded={expanded}
                  onClick={() => setOpenId(expanded ? null : item.id)}
                  className="flex w-full cursor-pointer items-center justify-between gap-2 px-3 py-2.5 text-start text-xs font-medium text-foreground hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <div>
                    <div className="text-[10px] font-semibold uppercase tracking-wide text-primary">
                      {item.category}
                    </div>
                    <div className="mt-0.5">{item.question}</div>
                  </div>
                  {expanded ? (
                    <ChevronUp className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                  ) : (
                    <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                  )}
                </button>
                {expanded && (
                  <div className="space-y-2 border-t border-border bg-muted/20 px-3 py-2.5 text-xs leading-relaxed text-muted-foreground">
                    <p>{item.answer}</p>
                    {actionHref && item.actionLabel && (
                      <Link
                        to={actionHref}
                        className="inline-flex items-center font-semibold text-primary hover:underline"
                      >
                        {item.actionLabel} →
                      </Link>
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      <div className="border-t border-border bg-card px-3 py-2.5">
        <button
          type="button"
          onClick={() => onAskTeam()}
          className="flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-border bg-background px-3 py-2 text-xs font-medium text-foreground hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <MessageSquare className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
          {t("store.ext.kb.stillNeedHelp")}
        </button>
      </div>
    </div>
  );
}
