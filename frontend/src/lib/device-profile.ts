// [LAYER: UI]
/**
 * REAP Client Hardware & Network Budget Profiler:
 * Adapts RAM caches, sessionStorage caps, table pagination, image decode downscaling,
 * poll intervals, and GPU animation budgets dynamically on compute/memory-scarce devices.
 */

type DeviceTier = "micro" | "constrained" | "standard";

interface DeviceBudgetLimits {
  readonly etagCacheMax: number;
  readonly etagMaxTotalBytes: number;
  readonly swrMaxRamEntries: number;
  readonly swrMaxSessionBytes: number;
  readonly maxLoadedLocales: number;
  readonly defaultTablePageSize: number;
  readonly imageMaxDimensionPx: number;
  readonly pollMultiplier: number;
  readonly enableAmbientAnimations: boolean;
}

interface DeviceProfile {
  readonly tier: DeviceTier;
  readonly deviceMemoryGb: number | null;
  readonly hardwareConcurrency: number | null;
  readonly saveData: boolean;
  readonly effectiveType: string | null;
  readonly reducedMotion: boolean;
  readonly limits: DeviceBudgetLimits;
}

interface DeviceProbeInput {
  deviceMemory?: number;
  hardwareConcurrency?: number;
  saveData?: boolean;
  effectiveType?: string;
  reducedMotion?: boolean;
}

const LIMITS_BY_TIER: Record<DeviceTier, DeviceBudgetLimits> = {
  micro: {
    etagCacheMax: 24,
    etagMaxTotalBytes: 1024 * 1024,
    swrMaxRamEntries: 32,
    swrMaxSessionBytes: 512 * 1024,
    maxLoadedLocales: 2,
    defaultTablePageSize: 15,
    imageMaxDimensionPx: 1024,
    pollMultiplier: 2,
    enableAmbientAnimations: false,
  },
  constrained: {
    etagCacheMax: 64,
    etagMaxTotalBytes: 2 * 1024 * 1024,
    swrMaxRamEntries: 64,
    swrMaxSessionBytes: 1024 * 1024,
    maxLoadedLocales: 3,
    defaultTablePageSize: 20,
    imageMaxDimensionPx: 1280,
    pollMultiplier: 1.5,
    enableAmbientAnimations: false,
  },
  standard: {
    etagCacheMax: 128,
    etagMaxTotalBytes: 4 * 1024 * 1024,
    swrMaxRamEntries: 128,
    swrMaxSessionBytes: 2 * 1024 * 1024,
    maxLoadedLocales: 4,
    defaultTablePageSize: 25,
    imageMaxDimensionPx: 1600,
    pollMultiplier: 1,
    enableAmbientAnimations: true,
  },
};

export function detectDeviceProfile(override?: DeviceProbeInput): DeviceProfile {
  const nav =
    typeof navigator !== "undefined"
      ? (navigator as Navigator & {
          deviceMemory?: number;
          connection?: { saveData?: boolean; effectiveType?: string };
        })
      : undefined;

  const mem =
    typeof override?.deviceMemory === "number"
      ? override.deviceMemory
      : typeof nav?.deviceMemory === "number"
        ? nav.deviceMemory
        : null;
  const cores =
    typeof override?.hardwareConcurrency === "number"
      ? override.hardwareConcurrency
      : typeof nav?.hardwareConcurrency === "number"
        ? nav.hardwareConcurrency
        : null;
  const saveData =
    typeof override?.saveData === "boolean"
      ? override.saveData
      : Boolean(nav?.connection?.saveData);
  const effectiveType =
    typeof override?.effectiveType === "string"
      ? override.effectiveType
      : (nav?.connection?.effectiveType ?? null);
  const reducedMotion =
    typeof override?.reducedMotion === "boolean"
      ? override.reducedMotion
      : typeof window !== "undefined" && typeof window.matchMedia === "function"
        ? window.matchMedia("(prefers-reduced-motion: reduce)").matches
        : false;

  let tier: DeviceTier = "standard";
  if (
    saveData ||
    (mem !== null && mem <= 2) ||
    (cores !== null && cores <= 2) ||
    effectiveType === "slow-2g" ||
    effectiveType === "2g"
  ) {
    tier = "micro";
  } else if (
    (mem !== null && mem <= 4) ||
    (cores !== null && cores <= 4) ||
    effectiveType === "3g"
  ) {
    tier = "constrained";
  }

  return {
    tier,
    deviceMemoryGb: mem,
    hardwareConcurrency: cores,
    saveData,
    effectiveType,
    reducedMotion,
    limits: LIMITS_BY_TIER[tier],
  };
}

let cachedProfile: DeviceProfile | null = null;

export function getDeviceProfile(): DeviceProfile {
  if (!cachedProfile) {
    cachedProfile = detectDeviceProfile();
  }
  return cachedProfile;
}

export function resetDeviceProfileForTests(): void {
  cachedProfile = null;
}

export function setDeviceProfileForTests(profile: DeviceProfile | null): void {
  cachedProfile = profile;
}

/**
 * Adaptive intent-based route chunk prefetch guard (Next.js / Linear pattern):
 * only prefetches on standard devices with non-metered connections.
 */
export function shouldPrefetchRouteChunks(): boolean {
  const profile = getDeviceProfile();
  return profile.tier === "standard" && !profile.saveData;
}

export function applyDeviceProfileToDocument(): DeviceProfile {
  const profile = getDeviceProfile();
  if (typeof document !== "undefined" && document.documentElement) {
    document.documentElement.dataset.reapTier = profile.tier;
  }
  return profile;
}
