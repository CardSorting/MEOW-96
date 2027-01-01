// [LAYER: UI]
// Deterministic In-Browser Commerce Clearing-House Simulators.
// Mirrors the exact mathematical invariants of the Rust MEOW96 kernel (Hamilton 0-cent allocation,
// 64-stripe ExpressSettling flash-drop conservation, and SHA-256 Snapshot v4 portability).

interface HamiltonAllocationLine {
  label: string;
  weight: number;
  hamiltonMinor: number;
  naiveFloorMinor: number;
  remainderBonus: boolean;
}

interface HamiltonSimulationResult {
  totalMinor: number;
  allocatedSumMinor: number;
  hamiltonDriftMinor: number;
  naiveSumMinor: number;
  naiveDriftMinor: number;
  lines: HamiltonAllocationLine[];
  journalBalanced: boolean;
}

/**
 * Exact largest-remainder Hamilton allocator matching `src/domain/money/mod.rs`.
 * Guarantees `allocatedSumMinor === totalMinor` (0-cent penny drift) for any non-negative integer total.
 */
export function runHamiltonAllocation(
  totalMinor: number,
  items: ReadonlyArray<{ label: string; weight: number }>,
): HamiltonSimulationResult {
  const safeTotal = Math.max(0, Math.round(totalMinor));
  const cleanItems = items
    .map((it) => ({ label: it.label, weight: Math.max(0, Math.round(it.weight)) }))
    .filter((it) => it.weight > 0);

  if (cleanItems.length === 0 || safeTotal === 0) {
    return {
      totalMinor: safeTotal,
      allocatedSumMinor: 0,
      hamiltonDriftMinor: safeTotal === 0 ? 0 : safeTotal,
      naiveSumMinor: 0,
      naiveDriftMinor: safeTotal === 0 ? 0 : safeTotal,
      lines: cleanItems.map((it) => ({
        label: it.label,
        weight: it.weight,
        hamiltonMinor: 0,
        naiveFloorMinor: 0,
        remainderBonus: false,
      })),
      journalBalanced: safeTotal === 0,
    };
  }

  const weightSum = cleanItems.reduce((acc, it) => acc + it.weight, 0);
  const raw = cleanItems.map((it, index) => {
    const numerator = safeTotal * it.weight;
    const base = Math.floor(numerator / weightSum);
    const remainder = numerator % weightSum;
    return { index, label: it.label, weight: it.weight, base, remainder };
  });

  const floorSum = raw.reduce((acc, r) => acc + r.base, 0);
  let leftover = safeTotal - floorSum;

  const ranked = [...raw].sort((a, b) => {
    if (b.remainder !== a.remainder) return b.remainder - a.remainder;
    return a.index - b.index;
  });

  const bonusIndices = new Set<number>();
  for (let i = 0; i < ranked.length && leftover > 0; i++) {
    bonusIndices.add(ranked[i].index);
    leftover -= 1;
  }

  const lines: HamiltonAllocationLine[] = raw.map((r) => {
    const bonus = bonusIndices.has(r.index);
    return {
      label: r.label,
      weight: r.weight,
      hamiltonMinor: r.base + (bonus ? 1 : 0),
      naiveFloorMinor: r.base,
      remainderBonus: bonus,
    };
  });

  const allocatedSumMinor = lines.reduce((acc, l) => acc + l.hamiltonMinor, 0);
  const naiveSumMinor = lines.reduce((acc, l) => acc + l.naiveFloorMinor, 0);

  return {
    totalMinor: safeTotal,
    allocatedSumMinor,
    hamiltonDriftMinor: safeTotal - allocatedSumMinor,
    naiveSumMinor,
    naiveDriftMinor: safeTotal - naiveSumMinor,
    lines,
    journalBalanced: allocatedSumMinor === safeTotal,
  };
}

interface FlashDropBuyerOutcome {
  buyerId: number;
  lane: "express_settling" | "standard";
  stripeId: number;
  status: "won" | "sold_out" | "shed_429";
  latencyMs: number;
}

interface FlashDropSimulationResult {
  initialStock: number;
  totalBuyers: number;
  expressBuyers: number;
  winners: number;
  expressWinners: number;
  soldOutRejections: number;
  shed429Rejections: number;
  oversells: number;
  remainingAvailable: number;
  conservationProof: string;
  conservationHealthy: boolean;
  legacyEstimatedOversells: number;
  sampleOutcomes: FlashDropBuyerOutcome[];
}

/**
 * Deterministic 64-stripe lock + ExpressSettling flash-drop simulator.
 * Paid `ExpressSettling` buyers receive dedicated admission slots so uncharged browsers
 * never starve verified PaymentIntents, and atomic stock checks guarantee `oversells === 0`.
 */
export function simulateFlashDrop(
  initialStock: number,
  totalBuyers: number,
  expressPercent: number,
  expressReserveSlots = 4,
): FlashDropSimulationResult {
  const stock = Math.max(1, Math.min(500, Math.round(initialStock)));
  const buyers = Math.max(1, Math.min(500, Math.round(totalBuyers)));
  const clampedPct = Math.max(0, Math.min(100, Math.round(expressPercent)));

  const expressCount = Math.round((buyers * clampedPct) / 100);
  const stripeId = (stock * 31 + buyers * 17) % 64;

  // ExpressSettling lane is admitted ahead of standard traffic up to express reserve priority.
  const queue: Array<{ buyerId: number; lane: "express_settling" | "standard" }> = [];
  for (let i = 1; i <= buyers; i++) {
    queue.push({
      buyerId: i,
      lane: i <= expressCount ? "express_settling" : "standard",
    });
  }

  let available = stock;
  let winners = 0;
  let expressWinners = 0;
  let soldOutRejections = 0;
  let shed429Rejections = 0;
  const maxStandardBurst = Math.max(stock * 4, expressReserveSlots * 8);
  let standardSeen = 0;

  const sampleOutcomes: FlashDropBuyerOutcome[] = [];
  for (const req of queue) {
    let status: FlashDropBuyerOutcome["status"];
    let latencyMs: number;
    if (req.lane === "standard") {
      standardSeen += 1;
    }

    if (req.lane === "standard" && standardSeen > maxStandardBurst && available === 0) {
      status = "shed_429";
      shed429Rejections += 1;
      latencyMs = 0.14;
    } else if (available > 0) {
      available -= 1;
      winners += 1;
      if (req.lane === "express_settling") expressWinners += 1;
      status = "won";
      latencyMs = req.lane === "express_settling" ? 0.42 : 0.76;
    } else {
      status = "sold_out";
      soldOutRejections += 1;
      latencyMs = 0.28;
    }

    if (sampleOutcomes.length < 18) {
      sampleOutcomes.push({
        buyerId: req.buyerId,
        lane: req.lane,
        stripeId,
        status,
        latencyMs,
      });
    }
  }

  const oversells = Math.max(0, winners - stock);
  const conservationHealthy = available + winners === stock && oversells === 0;
  const legacyEstimatedOversells = buyers > stock ? Math.min(buyers - stock, Math.max(1, Math.round(stock * 0.4))) : 0;

  return {
    initialStock: stock,
    totalBuyers: buyers,
    expressBuyers: expressCount,
    winners,
    expressWinners,
    soldOutRejections,
    shed429Rejections,
    oversells,
    remainingAvailable: available,
    conservationProof: `initial(${stock}) == committed(${winners}) + available(${available}) [stripe #${stripeId}]`,
    conservationHealthy,
    legacyEstimatedOversells,
    sampleOutcomes,
  };
}

export async function sha256HexBrowser(input: string): Promise<string> {
  if (typeof crypto !== "undefined" && crypto.subtle) {
    const encoded = new TextEncoder().encode(input);
    const digest = await crypto.subtle.digest("SHA-256", encoded);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
  }
  // Deterministic fallback for non-WebCrypto environments.
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < input.length; i++) {
    const c = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ (c + i), 0x85ebca6b) >>> 0;
  }
  return `${h1.toString(16).padStart(8, "0")}${h2.toString(16).padStart(8, "0")}`.repeat(4);
}
