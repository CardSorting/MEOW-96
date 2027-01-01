// [LAYER: UI]
// Typed Client for MEOW96 Dual-Ecosystem (.org <-> .com) Portability & Quarantined Extensions Directory.

import type {
  DurableSnapshotEnvelope,
  ExtensionManifest,
  PortabilityManifest,
} from "../types/meow96.ts";

import {
  fetchBoundedGet,
  fetchBoundedJson as fetchEcoJson,
} from "./meow96Client.ts";

export async function fetchPortabilityManifest(baseUrl = ""): Promise<PortabilityManifest> {
  return fetchBoundedGet<PortabilityManifest>(baseUrl, "/api/v1/portability/manifest", "fetchPortabilityManifest");
}

export async function exportPortableBundle(
  adminBearerToken: string,
  baseUrl = "",
): Promise<DurableSnapshotEnvelope> {
  const clean = baseUrl.replace(/\/+$/, "");
  return fetchEcoJson<DurableSnapshotEnvelope>(
    `${clean}/api/v1/portability/export`,
    "exportPortableBundle",
    { headers: { authorization: `Bearer ${adminBearerToken}` } },
  );
}

export async function fetchExtensionDirectory(
  category?: string,
  baseUrl = "",
): Promise<ExtensionManifest[]> {
  const clean = baseUrl.replace(/\/+$/, "");
  const qs = category ? `?category=${encodeURIComponent(category)}` : "";
  return fetchEcoJson<ExtensionManifest[]>(
    `${clean}/api/v1/extensions/directory${qs}`,
    "fetchExtensionDirectory",
  );
}
