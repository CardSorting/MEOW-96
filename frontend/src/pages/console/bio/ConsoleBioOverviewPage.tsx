// [LAYER: UI]
import { useMemo, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Circle,
  Sparkles,
  Trash2,
} from "lucide-react";
import { Link } from "react-router-dom";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Field, Input, Textarea } from "@/components/ui/Input";
import { R2MediaPicker } from "@/components/ui/R2MediaPicker";
import {
  computeBioReadiness,
  MAX_BIO_FEATURED_PRODUCTS,
} from "@/lib/bio-commerce";
import { resolveCdnImageUrl } from "@/lib/cdn";
import { formatCents } from "@/lib/format";
import { useConsoleBioWorkspace } from "./ConsoleBioShell";

export function ConsoleBioOverviewPage() {
  const {
    activeStore,
    liveSlug,
    products,
    featuredProducts,
    bio,
    setBio,
    socials,
    toggleFeaturedProduct,
    moveFeaturedProduct,
    autoFillFeatured,
  } = useConsoleBioWorkspace();

  const [productQuery, setProductQuery] = useState("");

  const filteredProducts = useMemo(() => {
    const q = productQuery.trim().toLowerCase();
    if (!q) return products;
    return products.filter(
      (p) =>
        p.title.toLowerCase().includes(q) ||
        (p.category ?? "").toLowerCase().includes(q) ||
        (p.sku ?? "").toLowerCase().includes(q),
    );
  }, [products, productQuery]);

  const readiness = useMemo(
    () =>
      computeBioReadiness({
        bio,
        activeProductCount: products.length,
        socialsCount: socials.length,
        isPublished: Boolean(activeStore.published?.slug),
      }),
    [bio, products.length, socials.length, activeStore.published?.slug],
  );

  return (
    <div className="space-y-6">
      {/* Conversion Readiness Bar */}
      <Card>
        <CardBody className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-semibold text-foreground">
              Direct-Sale Bio Readiness
            </div>
            <Badge tone={readiness.scorePct === 100 ? "success" : "primary"}>
              {readiness.completed}/{readiness.total} · {readiness.scorePct}%
            </Badge>
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
            <div
              className="h-full rounded-full bg-primary transition-all duration-300"
              style={{ width: `${readiness.scorePct}%` }}
            />
          </div>
          <div className="grid gap-1.5 sm:grid-cols-2">
            {readiness.checks.map((chk) => (
              <Link
                key={chk.id}
                to={chk.actionTo}
                className="flex items-center gap-2 rounded-lg px-2 py-1 text-xs text-muted-foreground hover:bg-muted/60 hover:text-foreground"
              >
                {chk.done ? (
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-success" aria-hidden="true" />
                ) : (
                  <Circle className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
                )}
                <span className={chk.done ? "line-through opacity-75" : ""}>
                  {chk.label}
                </span>
              </Link>
            ))}
          </div>
        </CardBody>
      </Card>

      {/* Profile Identity */}
      <Card>
        <CardHeader
          title="Bio Profile"
          description="Identity shown at the top of your Link in Bio mobile app."
        />
        <CardBody className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Headline" htmlFor="bio-headline" required>
              <Input
                id="bio-headline"
                required
                value={bio.headline}
                onChange={(e) => setBio({ ...bio, headline: e.target.value })}
              />
            </Field>
            <Field label="Handle" htmlFor="bio-handle">
              <Input
                id="bio-handle"
                placeholder="@yourstore"
                value={bio.handle}
                onChange={(e) => setBio({ ...bio, handle: e.target.value })}
              />
            </Field>
          </div>
          <Field label="Bio Summary" htmlFor="bio-summary">
            <Textarea
              id="bio-summary"
              placeholder="Short welcome message for social visitors..."
              value={bio.bio}
              onChange={(e) => setBio({ ...bio, bio: e.target.value })}
            />
          </Field>
          {liveSlug && (
            <R2MediaPicker
              slug={liveSlug}
              scope="site-media"
              label="Profile Avatar (GALX)"
              value={bio.avatarUrl ?? ""}
              onChange={(avatarUrl) => setBio({ ...bio, avatarUrl })}
            />
          )}
          <div className="flex flex-wrap gap-4 pt-1 text-xs">
            <label className="inline-flex cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                checked={bio.showStoreCatalogLink}
                onChange={(e) =>
                  setBio({ ...bio, showStoreCatalogLink: e.target.checked })
                }
                className="rounded border-input"
              />
              <span>Show &ldquo;Shop Full Catalog&rdquo; button</span>
            </label>
            <label className="inline-flex cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                checked={bio.showSupportLink}
                onChange={(e) =>
                  setBio({ ...bio, showSupportLink: e.target.checked })
                }
                className="rounded border-input"
              />
              <span>Show &ldquo;Track Order &amp; Support&rdquo; button</span>
            </label>
          </div>
        </CardBody>
      </Card>

      {/* Featured Tile Array Picker */}
      {products.length > 0 && (
        <Card>
          <CardHeader
            title={`Featured Tile Array (${bio.featuredProductIds.length}/${MAX_BIO_FEATURED_PRODUCTS})`}
            description={`Pin up to ${MAX_BIO_FEATURED_PRODUCTS} active products for your large tap-to-cart bio showcase.`}
            actions={
              <div className="flex items-center gap-1.5">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => autoFillFeatured(6)}
                >
                  Top 6
                </Button>
                {bio.featuredProductIds.length > 0 && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() =>
                      setBio((prev) => ({ ...prev, featuredProductIds: [] }))
                    }
                  >
                    Clear
                  </Button>
                )}
                <Sparkles className="h-4 w-4 text-primary" aria-hidden="true" />
              </div>
            }
          />
          <CardBody className="space-y-3">
            {featuredProducts.length > 0 && (
              <div className="space-y-1.5 rounded-lg border border-border/80 bg-muted/20 p-2.5">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Pinned Order ({featuredProducts.length})
                </div>
                <div className="max-h-52 space-y-1 overflow-y-auto">
                  {featuredProducts.map((p, idx) => (
                    <div
                      key={p.product_id}
                      className="flex items-center justify-between gap-2 rounded bg-background px-2.5 py-1.5 text-xs"
                    >
                      <span className="truncate font-medium">
                        {idx + 1}. {p.title}
                      </span>
                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          aria-label={`Move ${p.title} up`}
                          disabled={idx === 0}
                          onClick={() => moveFeaturedProduct(idx, -1)}
                          className="cursor-pointer rounded p-1 text-muted-foreground hover:text-foreground disabled:opacity-30"
                        >
                          <ArrowUp className="h-3 w-3" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          aria-label={`Move ${p.title} down`}
                          disabled={idx === featuredProducts.length - 1}
                          onClick={() => moveFeaturedProduct(idx, 1)}
                          className="cursor-pointer rounded p-1 text-muted-foreground hover:text-foreground disabled:opacity-30"
                        >
                          <ArrowDown className="h-3 w-3" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          aria-label={`Remove ${p.title} from featured`}
                          onClick={() => toggleFeaturedProduct(p.product_id)}
                          className="cursor-pointer rounded p-1 text-muted-foreground hover:text-destructive"
                        >
                          <Trash2 className="h-3 w-3" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
            <Input
              aria-label="Filter featured products"
              placeholder="Filter products by name, category, or SKU..."
              value={productQuery}
              onChange={(e) => setProductQuery(e.target.value)}
            />
            <div className="grid max-h-80 gap-2 overflow-y-auto sm:grid-cols-2">
              {filteredProducts.map((p) => {
                const checked = bio.featuredProductIds.includes(p.product_id);
                return (
                  <label
                    key={p.product_id}
                    className={`flex cursor-pointer items-center justify-between gap-2 rounded-lg border p-2.5 text-xs ${
                      checked ? "border-primary bg-accent/25" : "border-border"
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <input
                        type="checkbox"
                        aria-label={`Feature ${p.title}`}
                        checked={checked}
                        onChange={() => toggleFeaturedProduct(p.product_id)}
                        className="rounded border-input"
                      />
                      {p.media?.[0]?.url && (
                        <img
                          src={resolveCdnImageUrl(p.media[0].url)}
                          alt=""
                          className="h-8 w-8 shrink-0 rounded bg-muted/40 object-cover"
                        />
                      )}
                      <span className="truncate font-medium">{p.title}</span>
                    </div>
                    <span className="shrink-0 font-semibold tabular-nums">
                      {formatCents(p.price_cents, p.currency)}
                    </span>
                  </label>
                );
              })}
            </div>
          </CardBody>
        </Card>
      )}
    </div>
  );
}
