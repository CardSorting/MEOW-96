// [LAYER: UI]
import { getActiveProductVariants } from "./bio-commerce.ts";
import { ROUTES } from "./routes.ts";
import type { CartStateRecord, CmsProductRecord } from "../types/galx.ts";

const CANONICAL_ORIGIN = "https://galx.ai";

function toDecimalPrice(cents: number): string {
  return (Math.max(0, cents) / 100).toFixed(2);
}

function schemaAvailability(product: CmsProductRecord): string {
  return product.available_qty === 0
    ? "https://schema.org/OutOfStock"
    : "https://schema.org/InStock";
}

function makeBreadcrumb(items: { name: string; path: string }[]): Record<string, unknown> {
  return {
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, idx) => ({
      "@type": "ListItem",
      position: idx + 1,
      name: item.name,
      item: `${CANONICAL_ORIGIN}${item.path}`,
    })),
  };
}

export function buildBioProfileJsonLd(params: {
  slug: string;
  headline: string;
  handle: string;
  description: string;
  avatarUrl?: string;
  sameAs?: string[];
  featuredProducts: CmsProductRecord[];
}): Record<string, unknown>[] {
  const bioUrl = `${CANONICAL_ORIGIN}${ROUTES.storeBio(params.slug)}`;
  const profile: Record<string, unknown> = {
    "@type": "ProfilePage",
    "@id": `${bioUrl}#profile`,
    url: bioUrl,
    name: params.headline || params.slug,
    description: params.description,
    mainEntity: {
      "@type": "Organization",
      name: params.headline || params.slug,
      ...(params.handle ? { alternateName: params.handle } : {}),
      ...(params.avatarUrl ? { logo: params.avatarUrl } : {}),
      url: bioUrl,
      ...(params.sameAs && params.sameAs.length > 0 ? { sameAs: params.sameAs } : {}),
    },
  };

  if (params.featuredProducts.length === 0) {
    return [profile];
  }

  const catalog: Record<string, unknown> = {
    "@type": "OfferCatalog",
    "@id": `${bioUrl}#catalog`,
    name: `${params.headline || params.slug} Featured Items`,
    numberOfItems: params.featuredProducts.length,
    itemListElement: params.featuredProducts.slice(0, 12).map((product, idx) => {
      const itemPath = ROUTES.storeBioItem(params.slug, product.slug || product.product_id);
      return {
        "@type": "ListItem",
        position: idx + 1,
        item: {
          "@type": "Product",
          name: product.title,
          sku: product.sku || product.product_id,
          url: `${CANONICAL_ORIGIN}${itemPath}`,
          ...(product.media?.[0]?.url ? { image: product.media[0].url } : {}),
          offers: {
            "@type": "Offer",
            priceCurrency: product.currency || "USD",
            price: toDecimalPrice(product.price_cents),
            availability: schemaAvailability(product),
            url: `${CANONICAL_ORIGIN}${itemPath}`,
          },
        },
      };
    }),
  };

  return [profile, catalog];
}

export function buildBioItemJsonLd(params: {
  slug: string;
  storeName: string;
  product: CmsProductRecord;
  selectedVariantId?: string | null;
}): Record<string, unknown>[] {
  const { slug, storeName, product } = params;
  const itemPath = ROUTES.storeBioItem(slug, product.slug || product.product_id);
  const itemUrl = `${CANONICAL_ORIGIN}${itemPath}`;
  const variants = getActiveProductVariants(product);
  const currency = product.currency || "USD";

  let offers: Record<string, unknown>;
  if (variants.length > 0) {
    const prices = variants.map((v) => v.price_cents);
    const low = Math.min(...prices);
    const high = Math.max(...prices);
    offers = {
      "@type": "AggregateOffer",
      priceCurrency: currency,
      lowPrice: toDecimalPrice(low),
      highPrice: toDecimalPrice(high),
      offerCount: variants.length,
      availability: schemaAvailability(product),
      offers: variants.map((v) => ({
        "@type": "Offer",
        name: v.title,
        sku: v.sku || v.variant_id,
        priceCurrency: currency,
        price: toDecimalPrice(v.price_cents),
        availability: schemaAvailability(product),
        url: `${CANONICAL_ORIGIN}${ROUTES.storeBioItem(slug, product.slug || product.product_id, v.variant_id)}`,
      })),
    };
  } else {
    offers = {
      "@type": "Offer",
      priceCurrency: currency,
      price: toDecimalPrice(product.price_cents),
      availability: schemaAvailability(product),
      url: itemUrl,
    };
  }

  const productNode: Record<string, unknown> = {
    "@type": "Product",
    "@id": `${itemUrl}#product`,
    name: product.title,
    description: product.summary || product.description || product.title,
    sku: product.sku || product.product_id,
    ...(product.category ? { category: product.category } : {}),
    ...(product.media && product.media.length > 0
      ? { image: product.media.map((m) => m.url) }
      : {}),
    brand: { "@type": "Brand", name: storeName || slug },
    offers,
  };

  const breadcrumb = makeBreadcrumb([
    { name: storeName || slug, path: ROUTES.storeRoot(slug) },
    { name: "Link in Bio", path: ROUTES.storeBio(slug) },
    { name: product.title, path: itemPath },
  ]);

  return [productNode, breadcrumb];
}

export function buildBioDropJsonLd(params: {
  slug: string;
  storeName: string;
  title: string;
  products: CmsProductRecord[];
}): Record<string, unknown>[] {
  const dropPath = ROUTES.storeBioDrop(params.slug);
  const dropUrl = `${CANONICAL_ORIGIN}${dropPath}`;

  const collection: Record<string, unknown> = {
    "@type": "CollectionPage",
    "@id": `${dropUrl}#drop`,
    name: params.title,
    url: dropUrl,
    mainEntity: {
      "@type": "OfferCatalog",
      name: params.title,
      numberOfItems: params.products.length,
      itemListElement: params.products.slice(0, 12).map((p, idx) => ({
        "@type": "ListItem",
        position: idx + 1,
        item: {
          "@type": "Product",
          name: p.title,
          url: `${CANONICAL_ORIGIN}${ROUTES.storeBioItem(params.slug, p.slug || p.product_id)}`,
          offers: {
            "@type": "Offer",
            priceCurrency: p.currency || "USD",
            price: toDecimalPrice(p.price_cents),
            availability: schemaAvailability(p),
          },
        },
      })),
    },
  };

  const breadcrumb = makeBreadcrumb([
    { name: params.storeName || params.slug, path: ROUTES.storeRoot(params.slug) },
    { name: "Link in Bio", path: ROUTES.storeBio(params.slug) },
    { name: params.title, path: dropPath },
  ]);

  return [collection, breadcrumb];
}

export function buildBioBagJsonLd(params: {
  slug: string;
  storeName: string;
  cart: CartStateRecord | null;
}): Record<string, unknown>[] {
  const bagPath = ROUTES.storeBioBag(params.slug);
  const bagUrl = `${CANONICAL_ORIGIN}${bagPath}`;
  const items = params.cart?.items ?? [];

  return [
    {
      "@type": "CheckoutPage",
      "@id": `${bagUrl}#bag`,
      name: `${params.storeName || params.slug} Express Bag`,
      url: bagUrl,
      mainEntity: {
        "@type": "ItemList",
        numberOfItems: items.length,
        itemListElement: items.map((item, idx) => ({
          "@type": "ListItem",
          position: idx + 1,
          name: item.title,
        })),
      },
    },
  ];
}

export function buildBioShareJsonLd(params: {
  slug: string;
  storeName: string;
  handle: string;
}): Record<string, unknown>[] {
  const sharePath = ROUTES.storeBioShare(params.slug);
  const shareUrl = `${CANONICAL_ORIGIN}${sharePath}`;
  return [
    {
      "@type": "ContactPage",
      "@id": `${shareUrl}#share`,
      name: `Share ${params.storeName || params.slug}`,
      url: shareUrl,
      mainEntity: {
        "@type": "Organization",
        name: params.storeName || params.slug,
        ...(params.handle ? { alternateName: params.handle } : {}),
        url: `${CANONICAL_ORIGIN}${ROUTES.storeBio(params.slug)}`,
      },
    },
    makeBreadcrumb([
      { name: params.storeName || params.slug, path: ROUTES.storeRoot(params.slug) },
      { name: "Link in Bio", path: ROUTES.storeBio(params.slug) },
      { name: "Share & Pass", path: sharePath },
    ]),
  ];
}
