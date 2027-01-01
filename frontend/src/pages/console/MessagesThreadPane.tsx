// [LAYER: UI]
import { useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { ArrowLeft, Ban, Clock, Flag, Lock, MessageSquare, PackagePlus, Send, Upload, X, Zap } from "lucide-react";
import { bytesToBase64, uploadDigitalAsset } from "@/api/digital";
import { ChatItemPickerModal } from "@/components/console/ChatItemPickerModal";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Field, Input, Textarea } from "@/components/ui/Input";
import { useToast } from "@/components/ui/Toast";
import { useI18n } from "@/i18n/context";
import { DM_PPV_PRESETS_CENTS, parseDollarsToCents } from "@/lib/digital-listing";
import {
  renderTemplateText,
  type CannedResponseMacro,
  type ThreadSlaBadge,
} from "@/lib/messaging-outreach";
import type {
  DirectMessageRecord,
  DirectMessageThread,
  MessageBlockRecord,
} from "@/types/galx";

export function MessagesThreadPane({
  liveSlug,
  storeName,
  activeThread,
  activeMessages,
  activeThreadBlock,
  activeThreadCustomerBlocked,
  operatorDmLocked,
  currency,
  busy,
  replyText,
  ppvDollars,
  unlockNote,
  unlockUrl,
  cannedMacros = [],
  threadSla = null,
  onReplyTextChange,
  onPpvDollarsChange,
  onUnlockNoteChange,
  onUnlockUrlChange,
  onSendReply,
  onMobileBack,
  onRequestMute,
  onRequestBlock,
  onRequestUnblock,
  onOpenReportModal,
}: {
  liveSlug: string;
  storeName?: string;
  activeThread: DirectMessageThread | null;
  activeMessages: DirectMessageRecord[];
  activeThreadBlock: MessageBlockRecord | null;
  activeThreadCustomerBlocked: boolean;
  operatorDmLocked: boolean;
  currency: string;
  busy: boolean;
  replyText: string;
  ppvDollars: string;
  unlockNote: string;
  unlockUrl: string;
  cannedMacros?: CannedResponseMacro[];
  threadSla?: ThreadSlaBadge | null;
  onReplyTextChange: (v: string) => void;
  onPpvDollarsChange: (v: string) => void;
  onUnlockNoteChange: (v: string) => void;
  onUnlockUrlChange: (v: string) => void;
  onSendReply: (e: FormEvent) => Promise<void>;
  onMobileBack: () => void;
  onRequestMute: () => void;
  onRequestBlock: () => void;
  onRequestUnblock: () => void;
  onOpenReportModal: () => void;
}) {
  const { toast } = useToast();
  const { t, formatMoney, formatDate } = useI18n();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [uploadingFile, setUploadingFile] = useState(false);
  const ppvCents = parseDollarsToCents(ppvDollars);
  const disabled = activeThreadCustomerBlocked || operatorDmLocked;

  async function handleQuickFileUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file || !liveSlug) return;
    if (file.size === 0 || file.size > 12 * 1024 * 1024) {
      toast({ kind: "error", title: "File must be between 1 byte and 12 MB" });
      return;
    }
    setUploadingFile(true);
    try {
      const buf = new Uint8Array(await file.arrayBuffer());
      const created = await uploadDigitalAsset(liveSlug, {
        productId: ppvCents > 0 ? "creator-dm" : "creator-public",
        title: file.name.replace(/\.[^.]+$/, ""),
        filename: file.name,
        contentType: file.type || "application/octet-stream",
        contentBase64: bytesToBase64(buf),
        isPublic: false,
        isFree: ppvCents <= 0,
      });
      onUnlockNoteChange(created.title || created.filename);
      onUnlockUrlChange(created.cdnPath);
      if (!replyText.trim()) {
        onReplyTextChange(
          ppvCents > 0
            ? `I attached "${created.filename}" — unlock below to download!`
            : `Here is "${created.filename}" for you!`,
        );
      }
      toast({ kind: "success", title: "File uploaded & attached to message", description: created.filename });
    } catch (err) {
      toast({
        kind: "error",
        title: "File upload failed",
        description: err instanceof Error ? err.message : "Error",
      });
    } finally {
      setUploadingFile(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  return (
    <Card className="min-w-0 lg:col-span-8">
      {activeThread && (
        <div className="sticky top-14 z-10 flex items-center justify-between gap-2 border-b border-border bg-card/95 px-3 py-2 backdrop-blur lg:hidden">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="min-h-11 shrink-0 px-2.5"
            onClick={onMobileBack}
          >
            <ArrowLeft className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
            {t("console.ext.messages.inbox")}
          </Button>
          <div className="flex min-w-0 items-center gap-1.5 rounded-full border border-border bg-muted/50 px-2.5 py-1 text-xs">
            <span className="truncate font-medium text-foreground">{activeThread.customerName}</span>
            {threadSla && <Badge tone={threadSla.tone}>{threadSla.label}</Badge>}
          </div>
        </div>
      )}
      <CardHeader
        title={activeThread ? activeThread.customerName : "Select a conversation"}
        description={
          activeThread
            ? `Thread ${activeThread.id}`
            : "Choose a thread on the left or broadcast an update."
        }
        actions={
          activeThread ? (
            <div className="flex flex-wrap items-center gap-1.5">
              {threadSla && (
                <Badge tone={threadSla.tone}>{threadSla.label}</Badge>
              )}
              {activeThreadBlock ? (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="min-h-11 sm:min-h-8"
                  disabled={activeThreadBlock.blockerRole === "operator" || busy}
                  onClick={onRequestUnblock}
                >
                  {activeThreadBlock.blockerRole === "operator"
                    ? "Operator Blocked"
                    : "Unblock"}
                </Button>
              ) : (
                <>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="min-h-11 sm:min-h-8"
                    disabled={busy}
                    onClick={onRequestMute}
                  >
                    <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                    Mute 24h
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="min-h-11 sm:min-h-8"
                    disabled={busy}
                    onClick={onRequestBlock}
                  >
                    <Ban className="h-3.5 w-3.5" aria-hidden="true" />
                    Block
                  </Button>
                </>
              )}
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="min-h-11 sm:min-h-8"
                onClick={onOpenReportModal}
              >
                <Flag className="h-3.5 w-3.5 text-destructive" aria-hidden="true" />
                Report to GALX
              </Button>
            </div>
          ) : undefined
        }
      />
      <CardBody className="space-y-4">
        {!activeThread ? (
          <div className="flex flex-col items-center justify-center py-12 text-center text-xs text-muted-foreground">
            <MessageSquare className="mb-2 h-8 w-8 opacity-40" aria-hidden="true" />
            Select a customer thread or send a Broadcast DM to all visitors.
          </div>
        ) : (
          <>
            {activeThreadCustomerBlocked && (
              <div className="rounded-lg border border-amber-300 bg-amber-50/70 px-3 py-2 text-xs text-foreground dark:border-amber-800 dark:bg-amber-950/30">
                This customer has blocked direct messages from your storefront. Replies are disabled.
              </div>
            )}

            {activeThreadBlock && (
              <div className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-foreground">
                <strong>Active {activeThreadBlock.blockerRole} block:</strong>{" "}
                {activeThreadBlock.reason}
                {activeThreadBlock.expiresAt &&
                  ` (until ${formatDate(activeThreadBlock.expiresAt)})`}
              </div>
            )}

            <div
              role="log"
              aria-live="polite"
              className="max-h-[45dvh] space-y-2.5 overflow-y-auto rounded-xl border border-border bg-muted/20 p-3 sm:max-h-80"
            >
              {activeMessages.map((m) => {
                const isMerchant = m.senderRole === "merchant";
                return (
                  <div
                    key={m.id}
                    className={`flex flex-col ${isMerchant ? "items-end" : "items-start"}`}
                  >
                    <div
                      className={`max-w-[85%] rounded-xl px-3.5 py-2 text-xs sm:max-w-[80%] ${
                        isMerchant
                          ? "bg-primary text-primary-foreground"
                          : "border border-border bg-card text-foreground"
                      }`}
                    >
                      {m.priceCents > 0 && (
                        <div className="mb-1 inline-flex items-center gap-1 rounded bg-black/15 px-1.5 py-0.5 text-[10px] font-semibold">
                          <Lock className="h-2.5 w-2.5" aria-hidden="true" />
                          PPV {formatMoney(m.priceCents, currency)}
                        </div>
                      )}
                      <p className="whitespace-pre-line break-words">{m.body}</p>
                      {m.unlockableNote && (
                        <div className="mt-1 break-words rounded bg-black/10 px-2 py-1 text-[11px]">
                          {m.unlockableNote}
                        </div>
                      )}
                    </div>
                    <span className="mt-0.5 text-[10px] text-muted-foreground">
                      {formatDate(m.createdAt)}
                    </span>
                  </div>
                );
              })}
            </div>

            <form onSubmit={(e) => void onSendReply(e)} className="space-y-3 border-t border-border pt-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="min-h-11 sm:min-h-8"
                    disabled={disabled}
                    onClick={() => setPickerOpen(true)}
                  >
                    <PackagePlus className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                    {t("console.ext.messages.attachItemTitle")}
                  </Button>
                  <input
                    ref={fileInputRef}
                    type="file"
                    onChange={(e) => void handleQuickFileUpload(e)}
                    className="hidden"
                    aria-label={t("console.ext.common.upload")}
                  />
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="min-h-11 sm:min-h-8"
                    loading={uploadingFile}
                    disabled={disabled}
                    onClick={() => fileInputRef.current?.click()}
                  >
                    <Upload className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                    {t("console.ext.common.upload")}
                  </Button>
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => onPpvDollarsChange("0")}
                    className={`min-h-10 cursor-pointer rounded-md border px-2.5 py-1 text-xs font-medium sm:min-h-0 sm:px-2 sm:text-[11px] ${
                      ppvCents <= 0
                        ? "border-emerald-600 bg-emerald-600/10 text-emerald-700 dark:text-emerald-300"
                        : "border-border bg-card text-foreground hover:bg-muted"
                    }`}
                  >
                    {t("store.checkout.free")}
                  </button>
                  {DM_PPV_PRESETS_CENTS.map((cents) => (
                    <button
                      key={cents}
                      type="button"
                      disabled={disabled}
                      onClick={() => onPpvDollarsChange((cents / 100).toFixed(2))}
                      className={`min-h-10 cursor-pointer rounded-md border px-2.5 py-1 text-xs font-medium sm:min-h-0 sm:px-2 sm:text-[11px] ${
                        ppvCents === cents
                          ? "border-primary bg-primary/10 text-primary"
                          : "border-border bg-card text-foreground hover:bg-muted"
                      }`}
                    >
                      {formatMoney(cents, currency)}
                    </button>
                  ))}
                </div>
                <Badge tone={ppvCents > 0 ? "warning" : "success"}>
                  {ppvCents > 0 ? `PPV ${formatMoney(ppvCents, currency)}` : t("console.ext.messages.sendFree")}
                </Badge>
              </div>

              {(unlockUrl.trim() || unlockNote.trim()) && (
                <div className="flex items-center justify-between gap-2 rounded-lg border border-primary/30 bg-primary/5 px-3 py-2 text-xs">
                  <div className="min-w-0">
                    <span className="font-semibold text-foreground">
                      Attached: {unlockNote.trim() || "Store Item"}
                    </span>
                    {unlockUrl.trim() && (
                      <div className="truncate text-[11px] text-muted-foreground">{unlockUrl}</div>
                    )}
                  </div>
                  <button
                    type="button"
                    aria-label="Clear attached item"
                    onClick={() => {
                      onUnlockNoteChange("");
                      onUnlockUrlChange("");
                    }}
                    className="flex min-h-11 min-w-11 shrink-0 cursor-pointer items-center justify-center rounded p-1 text-muted-foreground hover:text-foreground sm:min-h-7 sm:min-w-7"
                  >
                    <X className="h-4 w-4 sm:h-3.5 sm:w-3.5" aria-hidden="true" />
                  </button>
                </div>
              )}

              {cannedMacros.length > 0 && (
                <div className="flex flex-nowrap items-center gap-1.5 overflow-x-auto pb-1 sm:flex-wrap sm:pb-0 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                  <span className="inline-flex shrink-0 items-center gap-1 text-[11px] font-medium text-muted-foreground">
                    <Zap className="h-3 w-3 text-primary" aria-hidden="true" />
                    Quick replies:
                  </span>
                  {cannedMacros.slice(0, 5).map((macro) => (
                    <button
                      key={macro.id}
                      type="button"
                      disabled={disabled}
                      onClick={() => {
                        const expanded = renderTemplateText(macro.body, {
                          customerName: activeThread?.customerName,
                          storeName: storeName || "our store",
                        });
                        onReplyTextChange(
                          replyText.trim() ? `${replyText.trim()}\n\n${expanded}` : expanded,
                        );
                      }}
                      className="min-h-10 shrink-0 cursor-pointer whitespace-nowrap rounded-full border border-border bg-card px-3 py-1 text-xs text-foreground transition-colors hover:border-primary hover:bg-primary/5 disabled:opacity-50 sm:min-h-0 sm:px-2.5 sm:py-0.5 sm:text-[11px]"
                    >
                      {macro.shortcut} · {macro.title}
                    </button>
                  ))}
                </div>
              )}

              <Textarea
                aria-label="Reply message"
                rows={2}
                value={replyText}
                onChange={(e) => onReplyTextChange(e.target.value)}
                placeholder={
                  disabled
                    ? "Replies disabled for this thread"
                    : t("store.messages.placeholder")
                }
                disabled={disabled}
                required
                className="text-base sm:text-sm"
              />
              <details className="rounded-lg border border-border/70 bg-muted/20 px-3 py-2 text-xs">
                <summary className="cursor-pointer py-1 font-medium text-muted-foreground hover:text-foreground">
                  {t("console.ext.messages.payToUnlock")}
                </summary>
                <div className="mt-2.5 grid gap-2 sm:grid-cols-3">
                  <Field label={t("console.ext.messages.unlockPrice", { currency })} htmlFor="dm-ppv-price">
                    <Input
                      id="dm-ppv-price"
                      type="number"
                      min="0"
                      step="0.01"
                      value={ppvDollars}
                      onChange={(e) => onPpvDollarsChange(e.target.value)}
                      disabled={disabled}
                      className="h-11 text-base sm:h-9 sm:text-sm"
                    />
                  </Field>
                  <Field label="Unlockable Note (optional)" htmlFor="dm-unlock-note">
                    <Input
                      id="dm-unlock-note"
                      value={unlockNote}
                      onChange={(e) => onUnlockNoteChange(e.target.value)}
                      placeholder="Secret code / perk"
                      disabled={disabled}
                      className="h-11 text-base sm:h-9 sm:text-sm"
                    />
                  </Field>
                  <Field label="Unlockable URL (optional)" htmlFor="dm-unlock-url">
                    <Input
                      id="dm-unlock-url"
                      value={unlockUrl}
                      onChange={(e) => onUnlockUrlChange(e.target.value)}
                      placeholder="https://... or /store/..."
                      disabled={disabled}
                      className="h-11 text-base sm:h-9 sm:text-sm"
                    />
                  </Field>
                </div>
              </details>
              <div className="flex justify-end">
                <Button
                  type="submit"
                  size="sm"
                  className="min-h-11 w-full sm:min-h-8 sm:w-auto"
                  loading={busy}
                  disabled={disabled}
                >
                  <Send className="h-3.5 w-3.5" aria-hidden="true" />
                  {ppvCents > 0 ? `Send PPV (${formatMoney(ppvCents, currency)})` : t("store.messages.sendBtn")}
                </Button>
              </div>
            </form>
            <ChatItemPickerModal
              open={pickerOpen}
              onClose={() => setPickerOpen(false)}
              slug={liveSlug}
              currency={currency}
              onSelect={({ item, priceDollars: nextPrice, note, url }) => {
                onPpvDollarsChange(nextPrice);
                onUnlockNoteChange(note);
                onUnlockUrlChange(url);
                if (!replyText.trim()) {
                  onReplyTextChange(
                    Number(nextPrice) > 0
                      ? `Check out "${item.title}" — unlock below for instant access!`
                      : `Here is "${item.title}" for you — enjoy!`,
                  );
                }
              }}
            />
          </>
        )}
      </CardBody>
    </Card>
  );
}
