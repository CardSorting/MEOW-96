// [LAYER: UI]
import { useState, type FormEvent } from "react";
import { Plus, RotateCcw, Save, Trash2, Zap } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Field, Input, Textarea } from "@/components/ui/Input";
import { useToast } from "@/components/ui/Toast";
import { useI18n } from "@/i18n/context";
import {
  DEFAULT_CANNED_MACROS,
  MAX_MACRO_BODY_LEN,
  MAX_MACRO_TITLE_LEN,
  sanitizePlainText,
  type CannedResponseMacro,
  type MessengerPresenceSettings,
  type MessengerPresenceStatus,
} from "@/lib/messaging-outreach";

interface MessagesMacrosPanelProps {
  storeName: string;
  welcomeMsg: string;
  busy: boolean;
  macros: CannedResponseMacro[];
  presence: MessengerPresenceSettings;
  onWelcomeMsgChange: (value: string) => void;
  onSaveWelcome: () => void;
  onMacrosChange: (next: CannedResponseMacro[]) => void;
  onPresenceChange: (next: MessengerPresenceSettings) => void;
}

export function MessagesMacrosPanel({
  storeName,
  welcomeMsg,
  busy,
  macros,
  presence,
  onWelcomeMsgChange,
  onSaveWelcome,
  onMacrosChange,
  onPresenceChange,
}: MessagesMacrosPanelProps) {
  const { toast } = useToast();
  const { t } = useI18n();
  const [shortcut, setShortcut] = useState("");
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState<CannedResponseMacro["category"]>("general");
  const [body, setBody] = useState("");

  const [status, setStatus] = useState<MessengerPresenceStatus>(presence.status);
  const [replyTimeLabel, setReplyTimeLabel] = useState(presence.replyTimeLabel);
  const [proactiveGreeting, setProactiveGreeting] = useState(presence.proactiveGreeting);
  const [proactiveEnabled, setProactiveEnabled] = useState(presence.proactiveEnabled);

  function handleAddMacro(e: FormEvent) {
    e.preventDefault();
    const cleanTitle = sanitizePlainText(title, MAX_MACRO_TITLE_LEN);
    const cleanBody = sanitizePlainText(body, MAX_MACRO_BODY_LEN);
    const rawShortcut = sanitizePlainText(shortcut, 24).replace(/\s+/g, "-").toLowerCase();
    const cleanShortcut = rawShortcut.startsWith("/") ? rawShortcut : `/${rawShortcut || "reply"}`;

    if (cleanTitle.length < 2 || cleanBody.length < 5) {
      toast({
        kind: "error",
        title: "Macro needs a title (2+ chars) and reply text (5+ chars)",
      });
      return;
    }

    const nextMacro: CannedResponseMacro = {
      id: `macro_${Date.now().toString(36)}`,
      shortcut: cleanShortcut,
      title: cleanTitle,
      category,
      body: cleanBody,
      updatedAt: new Date().toISOString(),
    };
    onMacrosChange([nextMacro, ...macros]);
    setShortcut("");
    setTitle("");
    setBody("");
    toast({ kind: "success", title: `Saved quick reply "${cleanShortcut}"` });
  }

  function handleSavePresence(e: FormEvent) {
    e.preventDefault();
    onPresenceChange({
      status,
      replyTimeLabel:
        sanitizePlainText(replyTimeLabel, 100) || "Typically replies in a few minutes",
      proactiveGreeting:
        sanitizePlainText(proactiveGreeting, 240) ||
        `Hi! Welcome to ${storeName}. How can we help today?`,
      proactiveEnabled,
    });
    toast({ kind: "success", title: "Storefront messenger presence updated" });
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardBody className="flex flex-wrap items-end gap-3">
          <div className="w-full min-w-0 flex-1 sm:min-w-[260px]">
            <Field label="Auto Welcome Message (shown to visitors opening DMs)" htmlFor="dm-welcome">
              <Input
                id="dm-welcome"
                value={welcomeMsg}
                onChange={(e) => onWelcomeMsgChange(e.target.value)}
                placeholder={`Welcome to ${storeName}! Ask about drops or unlock VIP content here.`}
                className="h-11 text-base sm:h-9 sm:text-sm"
              />
            </Field>
          </div>
          <Button
            type="button"
            size="sm"
            className="min-h-11 w-full sm:min-h-8 sm:w-auto"
            loading={busy}
            onClick={onSaveWelcome}
          >
            Save Welcome
          </Button>
        </CardBody>
      </Card>

      <Card>
        <CardHeader
          title="Storefront Messenger Presence & Greeting"
          description="Control how your floating storefront messenger appears to shoppers."
        />
        <CardBody>
          <form onSubmit={handleSavePresence} className="space-y-4">
            <div className="grid gap-4 md:grid-cols-2">
              <Field label="Live Status" htmlFor="messenger-presence-status">
                <select
                  id="messenger-presence-status"
                  value={status}
                  onChange={(e) => setStatus(e.target.value as MessengerPresenceStatus)}
                  className="h-11 w-full rounded-md border border-border bg-background px-3 text-base text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:h-9 sm:text-sm"
                >
                  <option value="online">Online — Live chat active</option>
                  <option value="away">Away — Replies within a few hours</option>
                  <option value="offline">Offline — Show lead capture form</option>
                </select>
              </Field>
              <Field label="Estimated Reply Time" htmlFor="messenger-reply-time">
                <Input
                  id="messenger-reply-time"
                  value={replyTimeLabel}
                  onChange={(e) => setReplyTimeLabel(e.target.value)}
                  placeholder="Typically replies in a few minutes"
                  className="h-11 text-base sm:h-9 sm:text-sm"
                />
              </Field>
            </div>

            <Field label="Proactive Greeting Bubble Copy" htmlFor="messenger-proactive-copy">
              <Input
                id="messenger-proactive-copy"
                value={proactiveGreeting}
                onChange={(e) => setProactiveGreeting(e.target.value)}
                placeholder="Hi there! Have a question about an order or product?"
                className="h-11 text-base sm:h-9 sm:text-sm"
              />
            </Field>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <label className="flex min-h-11 cursor-pointer items-center gap-2 text-xs text-foreground sm:min-h-0">
                <input
                  type="checkbox"
                  className="h-4 w-4"
                  checked={proactiveEnabled}
                  onChange={(e) => setProactiveEnabled(e.target.checked)}
                />
                Show dismissible greeting bubble to new visitors
              </label>
              <Button type="submit" size="sm" className="min-h-11 w-full sm:min-h-8 sm:w-auto">
                <Save className="h-3.5 w-3.5" aria-hidden="true" />
                Save Presence
              </Button>
            </div>
          </form>
        </CardBody>
      </Card>

      <Card>
        <CardHeader
          title={t("console.ext.messages.macros")}
          description="Insert saved answers into any customer thread in one click. Use {{customer_name}} and {{store_name}}."
          actions={
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="min-h-11 sm:min-h-8"
              onClick={() => {
                onMacrosChange([...DEFAULT_CANNED_MACROS]);
                toast({ kind: "info", title: "Restored default quick replies" });
              }}
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              {t("console.ext.common.restore")}
            </Button>
          }
        />
        <CardBody className="space-y-4">
          <form onSubmit={handleAddMacro} className="space-y-3 rounded-xl border border-border bg-muted/20 p-3.5">
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label="Shortcut" htmlFor="macro-shortcut">
                <Input
                  id="macro-shortcut"
                  value={shortcut}
                  onChange={(e) => setShortcut(e.target.value)}
                  placeholder="/sizing"
                  className="h-11 text-base sm:h-9 sm:text-sm"
                />
              </Field>
              <Field label={t("console.ext.common.title")} htmlFor="macro-title">
                <Input
                  id="macro-title"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Sizing Guide"
                  className="h-11 text-base sm:h-9 sm:text-sm"
                />
              </Field>
              <Field label={t("console.ext.common.category")} htmlFor="macro-category">
                <select
                  id="macro-category"
                  value={category}
                  onChange={(e) =>
                    setCategory(e.target.value as CannedResponseMacro["category"])
                  }
                  className="h-11 w-full rounded-md border border-border bg-background px-3 text-base text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:h-9 sm:text-sm"
                >
                  <option value="general">{t("console.ext.settings.general")}</option>
                  <option value="shipping">{t("store.cart.shipping")}</option>
                  <option value="orders">{t("console.ext.orders.returns")}</option>
                  <option value="vip">VIP &amp; Drops</option>
                </select>
              </Field>
            </div>
            <Field label="Reply Body" htmlFor="macro-body">
              <Textarea
                id="macro-body"
                rows={2}
                value={body}
                onChange={(e) => setBody(e.target.value)}
                placeholder="Hi {{customer_name}}, here is our quick sizing guide..."
                className="text-base sm:text-sm"
              />
            </Field>
            <div className="flex justify-end">
              <Button type="submit" size="sm" className="min-h-11 w-full sm:min-h-8 sm:w-auto">
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                Add Quick Reply
              </Button>
            </div>
          </form>

          <div className="space-y-2">
            {macros.map((m) => (
              <div
                key={m.id}
                className="flex items-start justify-between gap-3 rounded-xl border border-border bg-card p-3 text-xs"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1 rounded bg-primary/10 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-primary">
                      <Zap className="h-3 w-3" aria-hidden="true" />
                      {m.shortcut}
                    </span>
                    <span className="font-semibold text-foreground">{m.title}</span>
                    <Badge tone="neutral">{m.category}</Badge>
                  </div>
                  <p className="break-words text-[11px] text-muted-foreground">{m.body}</p>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="min-h-11 min-w-11 shrink-0 sm:min-h-8 sm:min-w-8"
                  aria-label={`Delete macro ${m.title}`}
                  onClick={() => {
                    onMacrosChange(macros.filter((x) => x.id !== m.id));
                    toast({ kind: "info", title: `Removed "${m.shortcut}"` });
                  }}
                >
                  <Trash2 className="h-3.5 w-3.5 text-muted-foreground hover:text-destructive" aria-hidden="true" />
                </Button>
              </div>
            ))}
          </div>
        </CardBody>
      </Card>
    </div>
  );
}
