// [LAYER: UI]
import { useEffect, useState } from "react";
import { Keyboard } from "lucide-react";
import { useI18n } from "@/i18n/context";
import { dispatchWindowEvent } from "@/lib/format";
import { Modal } from "./Modal";

const SHORTCUT_GROUPS = [
  {
    titleKey: "ui.shortcuts.groupGlobal" as const,
    items: [
      { keys: ["⌘ K", "Ctrl K"], label: "Open Command Palette (jump to pages, switch stores, run actions)" },
      { keys: ["/"], label: "Quick-open Command Palette from anywhere outside inputs" },
      { keys: ["["], label: "Collapse or expand Seller Console sidebar rail" },
      { keys: ["?"], label: "Show this keyboard shortcuts reference" },
      { keys: ["Esc"], label: "Close active modal, drawer, or palette" },
    ],
  },
  {
    titleKey: "ui.shortcuts.groupConsole" as const,
    items: [
      { keys: ["g", "o"], label: "Go to Store Overview" },
      { keys: ["g", "p"], label: "Go to Products Catalog" },
      { keys: ["g", "c"], label: "Go to Collections" },
      { keys: ["g", "d"], label: "Go to Orders & Fulfillment" },
      { keys: ["g", "u"], label: "Go to Customers" },
      { keys: ["g", "l"], label: "Go to Short Links" },
      { keys: ["g", "m"], label: "Go to Messages Inbox" },
      { keys: ["g", "a"], label: "Go to Analytics" },
      { keys: ["g", "s"], label: "Go to Storefront Designer" },
      { keys: ["g", "b"], label: "Go to Billing & Payouts" },
      { keys: ["g", ","], label: "Go to Settings" },
    ],
  },
  {
    titleKey: "ui.shortcuts.groupAdmin" as const,
    items: [
      { keys: ["g", "o"], label: "Go to Admin Overview" },
      { keys: ["g", "t"], label: "Go to Tenants Directory" },
      { keys: ["g", "u"], label: "Go to Users & Roles" },
      { keys: ["g", "p"], label: "Go to Operations & Fleet" },
      { keys: ["g", "c"], label: "Go to Platform Compliance" },
      { keys: ["g", "g"], label: "Go to Platform Config" },
      { keys: ["g", "b"], label: "Go to Platform Billing" },
      { keys: ["g", "a"], label: "Go to Security Audit Log" },
    ],
  },
  {
    titleKey: "ui.shortcuts.groupMusic" as const,
    items: [
      { keys: ["Space"], label: "Play or pause active track in Music Dock" },
      { keys: ["Shift", "→"], label: "Skip to next track in queue" },
      { keys: ["Shift", "←"], label: "Restart track or jump to previous track" },
      { keys: ["m"], label: "Mute or unmute audio" },
      { keys: ["q"], label: "Open or close Up-Next Queue & History drawer" },
    ],
  },
  {
    titleKey: "ui.shortcuts.groupPalette" as const,
    items: [
      { keys: ["↑", "↓"], label: "Move through matching items or options" },
      { keys: ["Home", "End"], label: "Jump to first or last item in list" },
      { keys: ["↵"], label: "Open selected route or execute action" },
    ],
  },
];

export function openKeyboardShortcuts(): void {
  dispatchWindowEvent("galx:open-shortcuts");
}

export function KeyboardShortcutsModal({
  defaultOpen = false,
}: {
  defaultOpen?: boolean;
} = {}) {
  const { t } = useI18n();
  const [open, setOpen] = useState(defaultOpen);

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (
        tag === "input" ||
        tag === "textarea" ||
        tag === "select" ||
        target?.isContentEditable
      ) {
        return;
      }
      if (e.key === "?") {
        e.preventDefault();
        setOpen((prev) => !prev);
      }
    }
    function handleOpenEvent() {
      setOpen(true);
    }
    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("galx:open-shortcuts", handleOpenEvent);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("galx:open-shortcuts", handleOpenEvent);
    };
  }, []);

  return (
    <Modal
      open={open}
      onClose={() => setOpen(false)}
      title={t("ui.shortcuts.title")}
      description={t("ui.shortcuts.desc")}
      size="md"
    >
      <div className="space-y-5">
        {SHORTCUT_GROUPS.map((group) => (
          <section key={group.titleKey} className="space-y-2">
            <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              <Keyboard className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
              <span>{t(group.titleKey)}</span>
            </h3>
            <div className="divide-y divide-border rounded-xl border border-border bg-background-lighter">
              {group.items.map((row) => (
                <div
                  key={row.label}
                  className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-xs"
                >
                  <span className="text-foreground">{row.label}</span>
                  <div className="flex items-center gap-1">
                    {row.keys.map((keyCombo) => (
                      <kbd
                        key={keyCombo}
                        className="rounded border border-border bg-card px-2 py-0.5 font-mono text-[11px] font-semibold text-foreground shadow-2xs"
                      >
                        {keyCombo}
                      </kbd>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </section>
        ))}
      </div>
    </Modal>
  );
}
