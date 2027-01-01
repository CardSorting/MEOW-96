// [LAYER: UI]
import type { DigitalAssetRecord, MicroAppBundleRecord } from "@/api/digital";
import {
  findPublishedMicroAppMeta,
  type MicroAppAgeRating,
  type MicroAppDataCollection,
} from "@/lib/microapp-metadata";
import type { CmsProductRecord } from "@/types/galx";

export type AppCatalogEntry =
  | {
      kind: "microapp";
      id: string;
      productId: string;
      title: string;
      subtitle: string;
      description: string;
      imageUrl?: string;
      splashscreenUrl?: string;
      galleryUrls: string[];
      tags: string[];
      categoryLabel: string;
      priceCents?: number;
      runtimeLabel: string;
      rawRuntime: string;
      filesCount: number;
      entrypoint: string;
      ageRating?: MicroAppAgeRating;
      dataCollection?: MicroAppDataCollection;
      app: MicroAppBundleRecord;
    }
  | {
      kind: "asset";
      id: string;
      productId: string;
      title: string;
      subtitle: string;
      description: string;
      imageUrl?: string;
      splashscreenUrl?: string;
      galleryUrls: string[];
      tags: string[];
      categoryLabel: string;
      priceCents?: number;
      sizeLabel: string;
      filename: string;
      sha256Hex: string;
      asset: DigitalAssetRecord;
    };

function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(kb >= 100 ? 0 : 1)} KB`;
  const mb = kb / 1024;
  if (mb < 1024) return `${mb.toFixed(mb >= 100 ? 0 : 1)} MB`;
  return `${(mb / 1024).toFixed(2)} GB`;
}

function humanizeRuntimeEnv(runtime: string): string {
  switch (runtime) {
    case "static_html":
      return "Web App";
    case "react_spa":
      return "Interactive App";
    case "c_raylib_make":
      return "Native / WASM Game";
    case "webgpu_webgl":
      return "3D / WebGL Experience";
    case "python":
      return "Python Sandbox";
    case "node":
      return "Node.js Runtime";
    case "rust":
      return "Rust Binary";
    default:
      return runtime.replace(/_/g, " ").toUpperCase();
  }
}

function displayRepoTitle(repoFullName: string): string {
  const leaf = repoFullName.split("/").pop() || repoFullName;
  return leaf.replace(/[-_]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

interface AppCatalogLabels {
  digitalDownload?: string;
  isolatedSandbox?: string;
  publishedBy?: (name: string) => string;
}

export function buildAppCatalogEntries({
  slug,
  microapps,
  assets,
  catalog,
  storeName,
  labels,
}: {
  slug?: string;
  microapps: MicroAppBundleRecord[];
  assets: DigitalAssetRecord[];
  catalog: CmsProductRecord[];
  storeName: string;
  labels?: AppCatalogLabels;
}): AppCatalogEntry[] {
  const productById = new Map(catalog.map((p) => [p.product_id, p]));

  const appEntries: AppCatalogEntry[] = microapps.map((app) => {
    const product = productById.get(app.productId);
    const localMeta = slug ? findPublishedMicroAppMeta(slug, app.appId, app.productId) : null;
    const srv = app.listing ?? null;
    const runtimeLabel = humanizeRuntimeEnv(app.runtimeEnv);
    const galleryUrls = (product?.media ?? []).map((m) => m.url).filter(Boolean);
    return {
      kind: "microapp",
      id: app.appId,
      productId: app.productId,
      title:
        srv?.displayName ||
        localMeta?.displayName ||
        product?.title ||
        displayRepoTitle(app.repoFullName),
      subtitle:
        srv?.tagline ||
        localMeta?.tagline ||
        `${runtimeLabel} · ${app.filesCount}`,
      description:
        srv?.description ||
        localMeta?.description ||
        product?.description?.trim() ||
        product?.summary?.trim() ||
        `${runtimeLabel} · ${labels?.publishedBy ? labels.publishedBy(storeName) : storeName} · ${labels?.isolatedSandbox ?? "Isolated Sandbox"}`,
      imageUrl: srv?.iconUrl || localMeta?.iconUrl || galleryUrls[0],
      splashscreenUrl: srv?.splashscreenUrl || localMeta?.splashscreenUrl,
      galleryUrls,
      tags: product?.tags ?? [],
      categoryLabel: srv?.category || localMeta?.category || product?.category || runtimeLabel,
      priceCents: product?.price_cents,
      runtimeLabel,
      rawRuntime: app.runtimeEnv,
      filesCount: app.filesCount,
      entrypoint: app.entrypoint,
      ageRating: (srv?.ageRating as MicroAppAgeRating | undefined) ?? localMeta?.ageRating,
      dataCollection:
        (srv?.dataCollection as MicroAppDataCollection | undefined) ?? localMeta?.dataCollection,
      app,
    };
  });

  const assetEntries: AppCatalogEntry[] = assets
    .filter(
      (asset) =>
        !asset.isPublic &&
        asset.productId !== "media" &&
        asset.productId !== "site-media" &&
        !asset.productId.startsWith("creator-") &&
        !asset.productId.startsWith("album-") &&
        !asset.productId.startsWith("music-") &&
        !asset.productId.startsWith("feed-") &&
        !asset.productId.startsWith("ebook-"),
    )
    .map((asset) => {
    const product = productById.get(asset.productId);
    const sizeLabel = formatFileSize(asset.sizeBytes);
    const galleryUrls = (product?.media ?? []).map((m) => m.url).filter(Boolean);
    return {
      kind: "asset",
      id: asset.assetId,
      productId: asset.productId,
      title: product?.title || asset.filename,
      subtitle: `${asset.filename} · ${sizeLabel}`,
      description:
        product?.description?.trim() ||
        product?.summary?.trim() ||
        `${labels?.digitalDownload ?? "Digital Downloads"} · ${asset.filename} (${sizeLabel})`,
      imageUrl: galleryUrls[0],
      galleryUrls,
      tags: product?.tags ?? [],
      categoryLabel: product?.category || labels?.digitalDownload || "Digital Downloads",
      priceCents: product?.price_cents,
      sizeLabel,
      filename: asset.filename,
      sha256Hex: asset.sha256Hex,
      asset,
    };
  });

  return [...appEntries, ...assetEntries];
}
