// [LAYER: UI]
import { useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { useI18n } from "@/i18n/context";
import { GALX_PROHIBITED_CATEGORIES } from "@/lib/prohibited-items-policy";

export function ProductPolicyModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const [policySearch, setPolicySearch] = useState("");

  const filteredCategories = GALX_PROHIBITED_CATEGORIES.filter((cat) => {
    const q = policySearch.trim().toLowerCase();
    if (!q) return true;
    return (
      cat.title.toLowerCase().includes(q) ||
      cat.summary.toLowerCase().includes(q) ||
      cat.code.toLowerCase().includes(q)
    );
  });

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="GALX Prohibited & Restricted Items Policy (49 Categories)"
      description="Automated Edge + Traditional ML + OCR + multimodal screening runs on every draft, update, import, and publish."
    >
      <div className="space-y-3">
        <Input
          aria-label={t("common.search")}
          placeholder="Search categories (e.g., firearms, drugs, knives, alcohol)…"
          value={policySearch}
          onChange={(e) => setPolicySearch(e.target.value)}
          className="text-base sm:text-sm"
        />
        <div className="max-h-80 space-y-2 overflow-y-auto pe-1 text-xs">
          {filteredCategories.map((cat) => (
            <div
              key={cat.code}
              className="space-y-1 rounded-lg border border-border bg-card/50 p-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-medium text-foreground">{cat.title}</span>
                <Badge tone={cat.tier === "prohibited" ? "destructive" : "warning"}>
                  {cat.tier === "prohibited" ? "Prohibited" : "Restricted"}
                </Badge>
              </div>
              <p className="text-muted-foreground">{cat.summary}</p>
            </div>
          ))}
        </div>
      </div>
    </Modal>
  );
}
