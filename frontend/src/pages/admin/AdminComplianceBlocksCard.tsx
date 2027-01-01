// [LAYER: UI]
import type { FormEvent } from "react";
import { Ban } from "lucide-react";
import { Badge, formatStatusLabel } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Field, Input, Select } from "@/components/ui/Input";
import { useI18n } from "@/i18n/context";

interface BlockItem {
  blockId: string;
  targetKey: string;
  scope: string;
  blockerRole: string;
  reason: string;
}

interface AdminComplianceBlocksCardProps {
  newBlockScope: "store" | "platform";
  setNewBlockScope: (val: "store" | "platform") => void;
  newBlockSlug: string;
  setNewBlockSlug: (val: string) => void;
  newBlockTarget: string;
  setNewBlockTarget: (val: string) => void;
  newBlockReason: string;
  setNewBlockReason: (val: string) => void;
  busy: boolean;
  canWrite?: boolean;
  blocks: BlockItem[];
  onSubmitBlock: (e: FormEvent) => void;
  onRequestRemove: (blockId: string, targetKey: string) => void;
}

export function AdminComplianceBlocksCard({
  newBlockScope,
  setNewBlockScope,
  newBlockSlug,
  setNewBlockSlug,
  newBlockTarget,
  setNewBlockTarget,
  newBlockReason,
  setNewBlockReason,
  busy,
  canWrite = true,
  blocks,
  onSubmitBlock,
  onRequestRemove,
}: AdminComplianceBlocksCardProps) {
  const { t } = useI18n();
  return (
    <Card>
      <CardHeader title={t("admin.ext.compliance.blocksTitle")} />
      <CardBody className="space-y-4 text-xs">
        <form onSubmit={onSubmitBlock} className="space-y-3">
          <div className="grid gap-2 sm:grid-cols-2">
            <Field label="Scope" htmlFor="op-blk-scope">
              <Select
                id="op-blk-scope"
                disabled={!canWrite}
                value={newBlockScope}
                onChange={(e) => setNewBlockScope(e.target.value as "store" | "platform")}
              >
                <option value="store">Store-Scoped</option>
                <option value="platform">Platform-Wide (Internal Operator)</option>
              </Select>
            </Field>
            {newBlockScope === "store" && (
              <Field label="Store Slug / App ID" htmlFor="op-blk-slug" required>
                <Input
                  id="op-blk-slug"
                  required
                  disabled={!canWrite}
                  placeholder="store-slug"
                  value={newBlockSlug}
                  onChange={(e) => setNewBlockSlug(e.target.value)}
                />
              </Field>
            )}
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            <Field label={t("admin.ext.common.target")} htmlFor="op-blk-target" required>
              <Input
                id="op-blk-target"
                required
                disabled={!canWrite}
                placeholder="u:... or v:..."
                value={newBlockTarget}
                onChange={(e) => setNewBlockTarget(e.target.value)}
              />
            </Field>
            <Field label={t("console.ext.common.reason")} htmlFor="op-blk-reason" required>
              <Input
                id="op-blk-reason"
                required
                disabled={!canWrite}
                placeholder="Verified harassment / repeat abuse"
                value={newBlockReason}
                onChange={(e) => setNewBlockReason(e.target.value)}
              />
            </Field>
          </div>
          <Button type="submit" size="sm" loading={busy} disabled={!canWrite || busy}>
            <Ban className="h-3.5 w-3.5" aria-hidden="true" />
            {t("admin.ext.compliance.applyBlock")}
          </Button>
        </form>

        {blocks.length > 0 && (
          <div className="max-h-48 divide-y divide-border overflow-y-auto rounded-lg border border-border">
            {blocks.map((blk) => (
              <div key={blk.blockId} className="flex items-center justify-between gap-2 px-3 py-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="truncate font-mono font-semibold">{blk.targetKey}</span>
                    <Badge tone="neutral">{formatStatusLabel(blk.scope)}</Badge>
                    <Badge tone="warning">{formatStatusLabel(blk.blockerRole)}</Badge>
                  </div>
                  <div className="truncate text-[11px] text-muted-foreground">{blk.reason}</div>
                </div>
                {canWrite && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => onRequestRemove(blk.blockId, blk.targetKey)}
                  >
                    {t("common.remove")}
                  </Button>
                )}
              </div>
            ))}
          </div>
        )}
      </CardBody>
    </Card>
  );
}
