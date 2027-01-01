// [LAYER: UI]
import { useState, type FormEvent } from "react";
import { PackagePlus, Trash2 } from "lucide-react";
import { ChatItemPickerModal } from "@/components/console/ChatItemPickerModal";
import { Button } from "@/components/ui/Button";
import { Field, Input, Select, Textarea } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { useI18n } from "@/i18n/context";
import { DM_PPV_PRESETS_CENTS, parseDollarsToCents } from "@/lib/digital-listing";
import type { DirectMessageRecord, ReportCategory } from "@/types/galx";

export function ReportCustomerModal({
  open,
  onClose,
  customerName,
  busy,
  onSubmit,
}: {
  open: boolean;
  onClose: () => void;
  customerName: string;
  busy: boolean;
  onSubmit: (payload: {
    category: ReportCategory;
    summary: string;
    details: string;
    alsoBlockTarget: boolean;
  }) => Promise<void>;
}) {
  const { t } = useI18n();
  const [category, setCategory] = useState<ReportCategory>("harassment_abuse");
  const [summary, setSummary] = useState("");
  const [details, setDetails] = useState("");
  const [alsoBlockTarget, setAlsoBlockTarget] = useState(true);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    await onSubmit({ category, summary, details, alsoBlockTarget });
    setSummary("");
    setDetails("");
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t("ui.dmModal.reportTitle", { name: customerName })}
      description={t("ui.dmModal.reportDesc")}
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3 text-xs">
        <Field label={t("ui.dmModal.category")} htmlFor="mrep-cat">
          <Select
            id="mrep-cat"
            value={category}
            onChange={(e) => setCategory(e.target.value as ReportCategory)}
          >
            <option value="harassment_abuse">{t("report.cat.harassment_abuse.label")}</option>
            <option value="direct_message_abuse">{t("report.cat.direct_message_abuse.label")}</option>
            <option value="privacy_doxxing">{t("report.cat.privacy_doxxing.label")}</option>
            <option value="spam_scam">{t("report.cat.spam_scam.label")}</option>
            <option value="impersonation">{t("report.cat.impersonation.label")}</option>
            <option value="other">{t("report.cat.other.label")}</option>
          </Select>
        </Field>
        <Field label={t("report.summaryLabel")} htmlFor="mrep-sum">
          <Input
            id="mrep-sum"
            required
            minLength={5}
            maxLength={160}
            value={summary}
            onChange={(e) => setSummary(e.target.value)}
            placeholder={t("report.summaryPlaceholder")}
          />
        </Field>
        <Field label={t("report.detailsLabel", { count: details.length })} htmlFor="mrep-det">
          <Textarea
            id="mrep-det"
            required
            minLength={10}
            maxLength={3000}
            rows={3}
            value={details}
            onChange={(e) => setDetails(e.target.value)}
            placeholder={t("report.detailsPlaceholder")}
          />
        </Field>
        <label className="flex items-center gap-2 cursor-pointer">
          <input
            type="checkbox"
            checked={alsoBlockTarget}
            onChange={(e) => setAlsoBlockTarget(e.target.checked)}
          />
          <span>{t("ui.dmModal.alsoBlock")}</span>
        </label>
        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="outline" size="sm" onClick={onClose}>
            {t("common.cancel")}
          </Button>
          <Button type="submit" size="sm" loading={busy}>
            {t("report.submitBtn")}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

export function BroadcastDmModal({
  open,
  onClose,
  slug,
  currency = "USD",
  busy,
  broadcasts,
  onPublish,
  onDelete,
}: {
  open: boolean;
  onClose: () => void;
  slug?: string;
  currency?: string;
  busy: boolean;
  broadcasts: DirectMessageRecord[];
  onPublish: (payload: { body: string; priceDollars: string; url: string }) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}) {
  const { t, formatMoney } = useI18n();
  const [body, setBody] = useState("");
  const [priceDollars, setPriceDollars] = useState("0");
  const [url, setUrl] = useState("");
  const [pickerOpen, setPickerOpen] = useState(false);
  const ppvCents = parseDollarsToCents(priceDollars);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    await onPublish({ body, priceDollars, url });
    setBody("");
    setPriceDollars("0");
    setUrl("");
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t("ui.dmModal.broadcastTitle")}
      description={t("ui.dmModal.broadcastDesc")}
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3 text-xs">
        {slug && (
          <div className="flex flex-wrap items-center gap-1.5">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setPickerOpen(true)}
            >
              <PackagePlus className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
              {t("ui.dmModal.attachItem")}
            </Button>
            <button
              type="button"
              onClick={() => setPriceDollars("0")}
              className={`cursor-pointer rounded-md border px-2 py-1 text-[11px] font-medium ${
                ppvCents <= 0
                  ? "border-emerald-600 bg-emerald-600/10 text-emerald-700 dark:text-emerald-300"
                  : "border-border bg-card text-foreground hover:bg-muted"
              }`}
            >
              {t("store.feed.filterFree")}
            </button>
            {DM_PPV_PRESETS_CENTS.map((cents) => (
              <button
                key={cents}
                type="button"
                onClick={() => setPriceDollars((cents / 100).toFixed(2))}
                className={`cursor-pointer rounded-md border px-2 py-1 text-[11px] font-medium ${
                  ppvCents === cents
                    ? "border-primary bg-primary/10 text-primary"
                    : "border-border bg-card text-foreground hover:bg-muted"
                }`}
              >
                {formatMoney(cents, currency)}
              </button>
            ))}
          </div>
        )}
        <Field label={t("store.info.message")} htmlFor="bcast-body">
          <Textarea
            id="bcast-body"
            rows={3}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder={t("store.messages.placeholder")}
            required
          />
        </Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={t("ui.dmModal.ppvPrice", { currency })} htmlFor="bcast-price">
            <Input
              id="bcast-price"
              type="number"
              min="0"
              step="0.01"
              value={priceDollars}
              onChange={(e) => setPriceDollars(e.target.value)}
            />
          </Field>
          <Field label={t("ui.dmModal.unlockLink")} htmlFor="bcast-url">
            <Input
              id="bcast-url"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://..."
            />
          </Field>
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="outline" size="sm" onClick={onClose}>
            {t("common.cancel")}
          </Button>
          <Button type="submit" size="sm" loading={busy}>
            {t("ui.dmModal.publishBroadcast")}
          </Button>
        </div>
        {broadcasts.length > 0 && (
          <div className="space-y-2 border-t border-border pt-3">
            <div className="font-semibold text-foreground">{t("ui.dmModal.publishedBroadcasts")}</div>
            <div className="max-h-40 space-y-1.5 overflow-y-auto">
              {broadcasts.map((b) => (
                <div
                  key={b.id}
                  className="flex items-center justify-between gap-2 rounded-lg border border-border bg-muted/30 px-2.5 py-1.5"
                >
                  <span className="truncate text-foreground">{b.body}</span>
                  <button
                    type="button"
                    aria-label={t("common.delete")}
                    onClick={() => void onDelete(b.id)}
                    className="rounded p-1 text-muted-foreground hover:text-destructive cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </form>
      {slug && (
        <ChatItemPickerModal
          open={pickerOpen}
          onClose={() => setPickerOpen(false)}
          slug={slug}
          currency={currency}
          onSelect={({ item, priceDollars: nextPrice, url: nextUrl }) => {
            setPriceDollars(nextPrice);
            setUrl(nextUrl);
            if (!body.trim()) {
              setBody(
                Number(nextPrice) > 0
                  ? `New drop: "${item.title}" — unlock right here in chat!`
                  : `Free drop: "${item.title}" is now available!`,
              );
            }
          }}
        />
      )}
    </Modal>
  );
}
