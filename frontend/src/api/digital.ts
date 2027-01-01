// [LAYER: UI]
import { invalidateScopedCacheMap, onCacheInvalidation } from "./cache-bus.ts";
import { apiFetch, resolveBackendPath, siteApiMutate } from "./http.ts";
import { loadOrCreateUnifiedViewerKey } from "./viewer-headers.ts";
import { loadStorefrontCartId, loadStorefrontToken } from "../lib/storage.ts";

export type MicroAppRuntimeEnv =
  | "static_html"
  | "react_spa"
  | "node_script"
  | "python_script"
  | "c_raylib_make"
  | "java_app"
  | "webgpu_webgl"
  | "wasm_app";

export interface DigitalAssetRecord {
  assetId: string;
  productId: string;
  title?: string;
  filename: string;
  contentType: string;
  sizeBytes: number;
  sha256Hex: string;
  r2Key: string;
  cdnPath: string;
  isPublic?: boolean;
  isFree?: boolean;
  createdAt: string;
}

export interface GitHubConnectionSummary {
  connectionId: string;
  githubLogin: string;
  scopes: string[];
  tokenRedacted: string;
  connectedAt: string;
}

export interface GitHubConnectionStatusResponse {
  connectionId: string;
  healthy: boolean;
  githubLogin: string;
  scopes: string[];
  rateLimitRemaining?: number | null;
  rateLimitLimit?: number | null;
  rateLimitReset?: string | null;
  error?: string | null;
}

export interface MicroAppSyncStatusResponse {
  appId: string;
  repoFullName: string;
  gitRef: string;
  rootDir?: string | null;
  upToDate: boolean;
  syncedCommitSha?: string | null;
  remoteCommitSha?: string | null;
  remoteCommitMessage?: string | null;
  remoteCommitAuthor?: string | null;
  remoteCommittedAt?: string | null;
  remoteCommitUrl?: string | null;
}

export interface GitHubRepoSummary {
  fullName: string;
  owner?: string;
  name?: string;
  defaultBranch: string;
  private: boolean;
  archived?: boolean;
  description: string;
  language?: string;
  updatedAt?: string;
  sizeKb?: number;
  htmlUrl?: string;
}

export interface GitHubRepoBranch {
  name: string;
  sha: string;
  protected: boolean;
}

export interface GitHubRepoTag {
  name: string;
  sha: string;
}

export interface GitHubRepoRefsResponse {
  repoFullName: string;
  branches: GitHubRepoBranch[];
  tags: GitHubRepoTag[];
}

export interface GitHubRepoTreeEntry {
  name: string;
  path: string;
  type: "dir" | "file";
  size: number;
}

export interface GitHubRepoTreeMarkers {
  hasPackageJson: boolean;
  hasIndexHtml: boolean;
  hasMakefile: boolean;
  hasPython: boolean;
  hasJava: boolean;
  hasWasm: boolean;
}

export interface GitHubRepoTreeResponse {
  repoFullName: string;
  gitRef: string;
  path: string;
  parentPath?: string | null;
  entries: GitHubRepoTreeEntry[];
  markers: GitHubRepoTreeMarkers;
}

export interface GitHubProjectInspectResponse {
  repoFullName: string;
  gitRef: string;
  rootDir?: string | null;
  commitSha?: string | null;
  bundleSha256?: string;
  runtimeEnv: MicroAppRuntimeEnv;
  entrypoint: string;
  entrypointFound: boolean;
  filesCount: number;
  totalBytes: number;
  maxFiles: number;
  maxBytes: number;
  suggestedSubdirs: string[];
  filesPreview: Array<{ path: string; bytes: number }>;
  scanReport: MicroAppScanReport;
  readiness: "ready" | "warnings" | "blocked" | "needs_scoping";
  hints: string[];
  previewBundle?: ClientSandboxBundleResponse | null;
}

export interface GitHubProjectPreviewExecResponse {
  runtimeEnv: MicroAppRuntimeEnv;
  entrypoint: string;
  commitSha?: string | null;
  rootDir?: string | null;
  bundleSha256: string;
  scanReport: MicroAppScanReport;
  previewBundle?: ClientSandboxBundleResponse | null;
  execution?: SandboxExecutionResult | null;
}

export interface MicroAppListingMeta {
  displayName?: string;
  tagline?: string;
  description?: string;
  iconUrl?: string;
  splashscreenUrl?: string;
  supportUrl?: string;
  category?: string;
  privacyPolicyUrl?: string;
  dataCollection?: string;
  dataSharingThirdParty?: boolean;
  networkAccess?: string;
  ageRating?: string;
  complianceAttested?: boolean;
}

export type MicroAppReviewStatus =
  | "pending_review"
  | "approved"
  | "rejected"
  | "quarantined";

export type MicroAppScanSeverity = "info" | "low" | "medium" | "high" | "critical";

export interface MicroAppScanFinding {
  code: string;
  severity: MicroAppScanSeverity;
  file: string;
  line?: number;
  message: string;
  snippet?: string;
}

export interface MicroAppScanReport {
  riskScore: number;
  verdict: "pass" | "review" | "block" | string;
  filesScanned: number;
  findings: MicroAppScanFinding[];
}

export interface MicroAppBundleRecord {
  appId: string;
  productId: string;
  repoFullName: string;
  gitRef: string;
  runtimeEnv: MicroAppRuntimeEnv;
  entrypoint: string;
  filesCount: number;
  totalBytes: number;
  r2Prefix: string;
  bundleSha256: string;
  syncedAt: string;
  rootDir?: string | null;
  commitSha?: string | null;
  sourceConnectionId?: string | null;
  listing?: MicroAppListingMeta | null;
  reviewStatus?: MicroAppReviewStatus;
  scanReport?: MicroAppScanReport | null;
  reviewedAt?: string;
  reviewedBy?: string;
  reviewNotes?: string;
  submittedByAccount?: string;
}

export interface DigitalEntitlementRecord {
  entitlementId: string;
  productId: string;
  viewerKey: string;
  downloadToken: string;
  downloadsUsed: number;
  createdAt: string;
}

export interface HostSandboxCapabilities {
  os: string;
  kernelJail: string;
  posixRlimits: boolean;
  hasCCompiler: boolean;
  hasMake: boolean;
  hasRaylibNative: boolean;
  hasJavac: boolean;
  hasJava: boolean;
  hasNode: boolean;
  hasPython: boolean;
  hasWasmtime: boolean;
  portableRaylibShim: boolean;
  embeddedCRaylibVm: boolean;
  embeddedJavaVm: boolean;
  embeddedWasmVm: boolean;
  mavenOfflineCache: boolean;
  clientHtmlJsSandbox: boolean;
  clientWebgpuWebglThree: boolean;
}

export interface DigitalOverviewResponse {
  slug: string;
  assets: DigitalAssetRecord[];
  mediaAssets?: DigitalAssetRecord[];
  microapps: MicroAppBundleRecord[];
  githubConnections: GitHubConnectionSummary[];
  entitlementsCount: number;
  capabilities?: HostSandboxCapabilities;
}

export interface SandboxExecutionResult {
  appId: string;
  runtimeEnv: MicroAppRuntimeEnv;
  exitCode: number;
  stdout: string;
  stderr: string;
  durationMs: number;
  timedOut: boolean;
  isolatedEnvKeys: string[];
  sandboxControls?: string[];
  bundleSha256?: string | null;
  integrityVerified?: boolean;
}

export interface ClientSandboxBundleResponse {
  appId: string;
  runtimeEnv: MicroAppRuntimeEnv;
  entrypoint: string;
  sandboxPolicy: string;
  csp: string;
  bridgeToken?: string;
  bundleSha256?: string;
  integrityVerified?: boolean;
  commitSha?: string | null;
  rootDir?: string | null;
  cacheTier?: string;
  durationMs?: number;
  html: string;
}

export function viewerHeaders(slug: string): Record<string, string> {
  const headers: Record<string, string> = {};
  const portal = loadStorefrontToken(slug);
  const cart = loadStorefrontCartId(slug);
  if (portal) headers["x-portal-token"] = portal;
  if (cart) headers["x-cart-token"] = cart;
  if (!portal && !cart) {
    headers["x-viewer-key"] = loadOrCreateUnifiedViewerKey(slug);
  }
  return headers;
}

export function getDigitalOverview(slug: string): Promise<DigitalOverviewResponse> {
  return apiFetch<DigitalOverviewResponse>(
    `/v1/cms/sites/${encodeURIComponent(slug)}/digital/overview`,
    { method: "GET" },
  );
}

export function uploadDigitalAsset(
  slug: string,
  payload: {
    productId: string;
    filename: string;
    title?: string;
    contentType?: string;
    contentBase64?: string;
    contentText?: string;
    isPublic?: boolean;
    isFree?: boolean;
  },
): Promise<DigitalAssetRecord> {
  return siteApiMutate(slug, "/digital/assets", "POST", invalidateDigitalCache, payload);
}

export function updateDigitalAsset(
  slug: string,
  assetId: string,
  payload: {
    title?: string;
    productId?: string;
    isFree?: boolean;
  },
): Promise<DigitalAssetRecord> {
  return siteApiMutate(slug, `/digital/assets/${encodeURIComponent(assetId)}`, "PATCH", invalidateDigitalCache, payload);
}

export function updateMicroApp(
  slug: string,
  appId: string,
  payload: {
    productId?: string;
  },
): Promise<MicroAppBundleRecord> {
  return siteApiMutate(slug, `/digital/microapps/${encodeURIComponent(appId)}`, "PATCH", invalidateDigitalCache, payload);
}

const PUBLIC_IMAGE_MIMES = new Set([
  "image/png",
  "image/jpeg",
  "image/jpg",
  "image/webp",
  "image/gif",
  "image/avif",
]);

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

/** Uploads an image file to the Digital Products R2 bucket and returns a CDN asset record. */
export async function uploadPublicImageToR2(
  slug: string,
  file: File,
  scopeProductId = "media",
  isPublic = true,
): Promise<DigitalAssetRecord> {
  const mime = (file.type || "").toLowerCase();
  if (!PUBLIC_IMAGE_MIMES.has(mime)) {
    throw new Error("Supported image formats: PNG, JPEG, WebP, GIF, or AVIF.");
  }
  if (file.size === 0 || file.size > 8 * 1024 * 1024) {
    throw new Error("Image must be between 1 byte and 8 MiB.");
  }
  const buf = new Uint8Array(await file.arrayBuffer());
  const normalizedScope =
    isPublic && scopeProductId === "creator-feed" ? "creator-public" : scopeProductId;
  const privateScope =
    normalizedScope.startsWith("creator-ppv") ||
    normalizedScope.startsWith("creator-dm") ||
    normalizedScope.startsWith("creator-feed");
  return uploadDigitalAsset(slug, {
    productId: normalizedScope,
    filename: file.name || "image.png",
    contentType: mime,
    contentBase64: bytesToBase64(buf),
    isPublic: privateScope ? false : isPublic,
  });
}

export { isR2CdnUrl, resolveCdnImageUrl } from "../lib/cdn.ts";

export interface GitHubOAuthStartResult {
  configured: boolean;
  appSlug: string;
  authorizeUrl?: string;
  installUrl?: string;
}

export function startGitHubAppOAuth(
  slug: string,
  returnTo = "/console/microapps/new/source",
  mode: "popup" | "redirect" = "popup",
): Promise<GitHubOAuthStartResult> {
  const qs = new URLSearchParams({ returnTo, mode });
  return apiFetch<GitHubOAuthStartResult>(
    `/v1/cms/sites/${encodeURIComponent(slug)}/digital/github/oauth/start?${qs.toString()}`,
  );
}

export function connectGitHubAccount(
  slug: string,
  payload: {
    githubLogin?: string;
    accessToken: string;
    scopes?: string[];
    verifyLive?: boolean;
  },
): Promise<GitHubConnectionSummary> {
  return apiFetch<GitHubConnectionSummary>(
    `/v1/cms/sites/${encodeURIComponent(slug)}/digital/github/connect`,
    { method: "POST", body: JSON.stringify(payload) },
  );
}

export function listGitHubRepos(
  slug: string,
  opts?: { connectionId?: string; q?: string },
): Promise<{ connectionId?: string; githubLogin?: string; repos: GitHubRepoSummary[] }> {
  const qs = new URLSearchParams();
  if (opts?.connectionId) qs.set("connectionId", opts.connectionId);
  if (opts?.q) qs.set("q", opts.q);
  const suffix = qs.toString() ? `?${qs.toString()}` : "";
  return apiFetch<{ connectionId?: string; githubLogin?: string; repos: GitHubRepoSummary[] }>(
    `/v1/cms/sites/${encodeURIComponent(slug)}/digital/github/repos${suffix}`,
    { method: "GET" },
  );
}

export function listGitHubRepoRefs(
  slug: string,
  owner: string,
  repo: string,
  connectionId?: string,
): Promise<GitHubRepoRefsResponse> {
  const qs = connectionId ? `?${new URLSearchParams({ connectionId }).toString()}` : "";
  return apiFetch<GitHubRepoRefsResponse>(
    `/v1/cms/sites/${encodeURIComponent(slug)}/digital/github/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/refs${qs}`,
    { method: "GET" },
  );
}

export function listGitHubRepoTree(
  slug: string,
  owner: string,
  repo: string,
  opts?: { gitRef?: string; path?: string; connectionId?: string },
): Promise<GitHubRepoTreeResponse> {
  const qs = new URLSearchParams();
  if (opts?.gitRef) qs.set("gitRef", opts.gitRef);
  if (opts?.path) qs.set("path", opts.path);
  if (opts?.connectionId) qs.set("connectionId", opts.connectionId);
  const suffix = qs.toString() ? `?${qs.toString()}` : "";
  return apiFetch<GitHubRepoTreeResponse>(
    `/v1/cms/sites/${encodeURIComponent(slug)}/digital/github/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/tree${suffix}`,
    { method: "GET" },
  );
}

export function inspectGitHubProject(
  slug: string,
  payload: {
    repoFullName: string;
    gitRef?: string;
    rootDir?: string;
    connectionId?: string;
    files?: { path: string; content: string }[];
    includePreview?: boolean;
  },
): Promise<GitHubProjectInspectResponse> {
  return apiFetch<GitHubProjectInspectResponse>(
    `/v1/cms/sites/${encodeURIComponent(slug)}/digital/github/inspect`,
    { method: "POST", body: JSON.stringify(payload) },
  );
}

export function previewExecGitHubProject(
  slug: string,
  payload: {
    repoFullName: string;
    gitRef?: string;
    rootDir?: string;
    connectionId?: string;
    files?: { path: string; content: string }[];
    args?: string[];
    inputJson?: unknown;
  },
): Promise<GitHubProjectPreviewExecResponse> {
  return apiFetch<GitHubProjectPreviewExecResponse>(
    `/v1/cms/sites/${encodeURIComponent(slug)}/digital/github/preview-exec`,
    { method: "POST", body: JSON.stringify(payload) },
  );
}

export function syncMicroAppRepo(
  slug: string,
  payload: {
    productId: string;
    repoFullName: string;
    gitRef?: string;
    rootDir?: string;
    connectionId?: string;
    files?: { path: string; content: string }[];
    listing?: MicroAppListingMeta;
  },
): Promise<MicroAppBundleRecord> {
  return siteApiMutate(slug, "/digital/microapps/sync", "POST", invalidateDigitalCache, payload);
}

export async function resyncMicroAppRepo(
  slug: string,
  appId: string,
  payload?: {
    gitRef?: string;
    rootDir?: string;
    connectionId?: string;
  },
): Promise<MicroAppBundleRecord> {
  const res = await apiFetch<MicroAppBundleRecord>(
    `/v1/cms/sites/${encodeURIComponent(slug)}/digital/microapps/${encodeURIComponent(appId)}/resync`,
    { method: "POST", body: JSON.stringify(payload ?? {}) },
  );
  invalidateDigitalCache(slug);
  return res;
}

export interface PublicDigitalCatalogResponse {
  slug: string;
  assets: DigitalAssetRecord[];
  microapps: MicroAppBundleRecord[];
  entitlements: DigitalEntitlementRecord[];
}

const DIGITAL_CACHE_TTL_MS = 15_000;
const publicDigitalCatalogCache = new Map<
  string,
  { expiresAt: number; data: PublicDigitalCatalogResponse }
>();

export function invalidateDigitalCache(slug?: string): void {
  invalidateScopedCacheMap(publicDigitalCatalogCache, slug);
}

onCacheInvalidation("digital", (slug) => invalidateDigitalCache(slug));
onCacheInvalidation("storefront", (slug) => invalidateDigitalCache(slug));
onCacheInvalidation("session", () => invalidateDigitalCache());

export async function getPublicDigitalCatalog(
  slug: string,
  signal?: AbortSignal,
): Promise<PublicDigitalCatalogResponse> {
  const hdrs = viewerHeaders(slug);
  const viewerKey =
    hdrs["x-portal-token"] || hdrs["x-cart-token"] || hdrs["x-viewer-key"] || "anon";
  const cacheKey = `${slug}::${viewerKey}`;
  if (typeof window !== "undefined") {
    const cached = publicDigitalCatalogCache.get(cacheKey);
    if (cached && Date.now() < cached.expiresAt) {
      return cached.data;
    }
  }
  const data = await apiFetch<PublicDigitalCatalogResponse>(
    `/v1/cms/sites/${encodeURIComponent(slug)}/digital/catalog`,
    {
      method: "GET",
      requireAuth: false,
      headers: hdrs,
      signal,
    },
  );
  if (typeof window !== "undefined") {
    if (publicDigitalCatalogCache.size >= 32) {
      const oldestKey = publicDigitalCatalogCache.keys().next().value;
      if (oldestKey !== undefined) publicDigitalCatalogCache.delete(oldestKey);
    }
    publicDigitalCatalogCache.set(cacheKey, {
      data,
      expiresAt: Date.now() + DIGITAL_CACHE_TTL_MS,
    });
  }
  return data;
}

export async function purchaseDigitalProduct(
  slug: string,
  productId: string,
): Promise<DigitalEntitlementRecord> {
  const res = await apiFetch<DigitalEntitlementRecord>(
    `/v1/cms/sites/${encodeURIComponent(slug)}/digital/purchase`,
    {
      method: "POST",
      requireAuth: false,
      headers: viewerHeaders(slug),
      body: JSON.stringify({ productId }),
    },
  );
  invalidateDigitalCache(slug);
  return res;
}

export function getMicroAppClientBundle(
  slug: string,
  appId: string,
  downloadToken?: string,
  useMerchantAuth = false,
): Promise<ClientSandboxBundleResponse> {
  const headers = useMerchantAuth ? {} : viewerHeaders(slug);
  if (downloadToken) headers["x-download-token"] = downloadToken;
  return apiFetch<ClientSandboxBundleResponse>(
    `/v1/cms/sites/${encodeURIComponent(slug)}/digital/microapps/${encodeURIComponent(appId)}/client-bundle`,
    {
      method: "GET",
      requireAuth: useMerchantAuth,
      headers,
    },
  );
}

export function executeMicroAppSandbox(
  slug: string,
  appId: string,
  payload: { args?: string[]; inputJson?: unknown },
  downloadToken?: string,
  useMerchantAuth = false,
): Promise<SandboxExecutionResult> {
  const headers = useMerchantAuth ? {} : viewerHeaders(slug);
  if (downloadToken) headers["x-download-token"] = downloadToken;
  return apiFetch<SandboxExecutionResult>(
    `/v1/cms/sites/${encodeURIComponent(slug)}/digital/microapps/${encodeURIComponent(appId)}/execute`,
    {
      method: "POST",
      requireAuth: useMerchantAuth,
      headers,
      body: JSON.stringify(payload),
    },
  );
}

export function deleteDigitalAsset(slug: string, assetId: string): Promise<void> {
  return siteApiMutate(slug, `/digital/assets/${encodeURIComponent(assetId)}`, "DELETE", invalidateDigitalCache);
}

export function deleteGitHubConnection(slug: string, connectionId: string): Promise<void> {
  return apiFetch<void>(
    `/v1/cms/sites/${encodeURIComponent(slug)}/digital/github/${encodeURIComponent(connectionId)}`,
    { method: "DELETE" },
  );
}

export function checkGitHubConnectionStatus(
  slug: string,
  connectionId: string,
): Promise<GitHubConnectionStatusResponse> {
  return apiFetch<GitHubConnectionStatusResponse>(
    `/v1/cms/sites/${encodeURIComponent(slug)}/digital/github/${encodeURIComponent(connectionId)}/status`,
    { method: "GET" },
  );
}

export function getMicroAppSyncStatus(
  slug: string,
  appId: string,
): Promise<MicroAppSyncStatusResponse> {
  return apiFetch<MicroAppSyncStatusResponse>(
    `/v1/cms/sites/${encodeURIComponent(slug)}/digital/microapps/${encodeURIComponent(appId)}/sync-status`,
    { method: "GET" },
  );
}

export function deleteMicroApp(slug: string, appId: string): Promise<void> {
  return siteApiMutate(slug, `/digital/microapps/${encodeURIComponent(appId)}`, "DELETE", invalidateDigitalCache);
}

export function buildCdnAssetUrl(
  slug: string,
  productId: string,
  assetId: string,
  downloadToken?: string,
): string {
  const base = resolveBackendPath(
    `/v1/cms/sites/${encodeURIComponent(slug)}/cdn/digital/${encodeURIComponent(productId)}/${encodeURIComponent(assetId)}`,
  );
  return downloadToken ? `${base}?token=${encodeURIComponent(downloadToken)}` : base;
}
