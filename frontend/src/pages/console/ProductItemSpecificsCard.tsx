// [LAYER: UI]
import { useState } from "react";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Field, Input, Select } from "@/components/ui/Input";
import { useI18n } from "@/i18n/context";
import { TCGPLAYER_CATEGORIES, TCGPLAYER_CONDITIONS } from "@/lib/tcgplayer-taxonomy";

interface ProductItemSpecificsCardProps {
  category: string;
  condition: string;
  setCondition: (v: string) => void;
  tcgProductLine: string;
  setTcgProductLine: (v: string) => void;
  setName: string;
  setSetName: (v: string) => void;
  cardNumber: string;
  setCardNumber: (v: string) => void;
  rarity: string;
  setRarity: (v: string) => void;
}

const COLLECTIBLE_KEYWORDS = [
  "card",
  "ccg",
  "tcg",
  "collectible",
  "comic",
  "manga",
  "figure",
  "funko",
  "yugioh",
  "pokemon",
  "magic",
  "lorcana",
  "one piece",
  "digimon",
];

export function ProductItemSpecificsCard({
  category,
  condition,
  setCondition,
  tcgProductLine,
  setTcgProductLine,
  setName,
  setSetName,
  cardNumber,
  setCardNumber,
  rarity,
  setRarity,
}: ProductItemSpecificsCardProps) {
  const { t } = useI18n();
  const isCollectibleContext =
    Boolean(tcgProductLine || setName || cardNumber || rarity) ||
    COLLECTIBLE_KEYWORDS.some((kw) => category.toLowerCase().includes(kw));
  const [showCollectibleFields, setShowCollectibleFields] = useState(false);
  const expanded = isCollectibleContext || showCollectibleFields;

  return (
    <Card>
      <CardHeader
        title={t("console.ext.products.itemSpecifics")}
        description="Used on your storefront and when exporting to eBay Seller Hub or TCGplayer."
      />
      <CardBody className="space-y-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label={t("console.ext.products.condition")} htmlFor="editor-condition">
            <Select
              id="editor-condition"
              value={condition}
              onChange={(e) => setCondition(e.target.value)}
            >
              <option value="New">{t("console.ext.products.conditionNew")}</option>
              <option value="Like New">Like New</option>
              {TCGPLAYER_CONDITIONS.map((cond) => (
                <option key={cond} value={cond}>
                  {cond}
                </option>
              ))}
              <option value="Very Good">Very Good</option>
              <option value="Good">Good</option>
            </Select>
          </Field>

          {expanded && (
            <Field label="TCGplayer Product Line" htmlFor="editor-tcg-line">
              <Select
                id="editor-tcg-line"
                value={tcgProductLine}
                onChange={(e) => setTcgProductLine(e.target.value)}
              >
                <option value="">Auto-detect / Not a TCG item</option>
                {TCGPLAYER_CATEGORIES.map((c) => (
                  <option key={c.id} value={c.displayName}>
                    {c.displayName} (#{c.id})
                  </option>
                ))}
              </Select>
            </Field>
          )}
        </div>

        {expanded ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <Field label="Set / Edition" htmlFor="editor-set-name">
              <Input
                id="editor-set-name"
                placeholder="e.g. Dark Saviors"
                value={setName}
                onChange={(e) => setSetName(e.target.value)}
              />
            </Field>
            <Field label="Card # / Model #" htmlFor="editor-card-num">
              <Input
                id="editor-card-num"
                placeholder="e.g. DASA-EN029"
                value={cardNumber}
                onChange={(e) => setCardNumber(e.target.value)}
              />
            </Field>
            <Field label="Rarity / Finish" htmlFor="editor-rarity">
              <Input
                id="editor-rarity"
                placeholder="e.g. Super Rare"
                value={rarity}
                onChange={(e) => setRarity(e.target.value)}
              />
            </Field>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setShowCollectibleFields(true)}
            className="text-xs font-medium text-muted-foreground underline hover:text-foreground cursor-pointer"
          >
            Add trading card / collectible specifics (Set, Card #, Rarity)
          </button>
        )}
      </CardBody>
    </Card>
  );
}
