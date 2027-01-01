// [LAYER: UI]
import type {
  DeliveryRouteAddress,
  DeliveryRouteRecord,
  DeliveryRouteStop,
} from "../api/local-commerce.ts";
import {
  buildSafeMapsLinks,
  buildSafeSmsHref,
  buildSafeTelHref,
  computePerishableAlert,
  formatPickupCode,
  normalizeSafePhone,
  sanitizeOrderNote,
  type PerishableAlert,
  type SafeMapsLinks,
} from "./local-commerce-ops.ts";
import { sanitizeExternalUrl } from "./socials.ts";

interface RoutePickListItem {
  item: string;
  quantity: number;
  stopSequences: number[];
}

function csvCell(raw: string | number | null | undefined): string {
  const str = String(raw ?? "").replace(/\r?\n/g, " ");
  const formulaGuard = /^[=+\-@]/.test(str) ? `'${str}` : str;
  if (/[",]/.test(formulaGuard)) {
    return `"${formulaGuard.replace(/"/g, '""')}"`;
  }
  return formulaGuard;
}

function escapeHtml(raw: string | number | null | undefined): string {
  return String(raw ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function formatDistanceSavings(
  baselineMiles: number,
  optimizedMiles: number,
): { savedMiles: number; savedPct: number } {
  const base = Number.isFinite(baselineMiles) && baselineMiles > 0 ? baselineMiles : 0;
  const opt = Number.isFinite(optimizedMiles) && optimizedMiles >= 0 ? optimizedMiles : 0;
  const savedMiles = Math.max(0, Math.round((base - opt) * 100) / 100);
  const savedPct = base > 0 ? Math.max(0, Math.round((savedMiles / base) * 100)) : 0;
  return { savedMiles, savedPct };
}

export function buildDriverShareUrl(
  origin: string,
  routePath: string,
  driverToken?: string | null,
): string {
  const cleanOrigin = origin.replace(/\/+$/, "");
  const cleanPath = routePath.startsWith("/") ? routePath : `/${routePath}`;
  const cleanTok = driverToken?.trim() || "";
  if (!cleanTok) return `${cleanOrigin}${cleanPath}`;
  return `${cleanOrigin}${cleanPath}#token=${encodeURIComponent(cleanTok)}`;
}

export function buildDriverSmsHref(phone?: string | null, body = ""): string | null {
  const normalized = normalizeSafePhone(phone);
  if (!normalized) return null;
  const cleanBody = sanitizeOrderNote(body, 320);
  if (!cleanBody) return `sms:${normalized}`;
  return `sms:${normalized}?&body=${encodeURIComponent(cleanBody)}`;
}

export function aggregateRoutePickList(route: Pick<DeliveryRouteRecord, "stops">): RoutePickListItem[] {
  const map = new Map<string, { item: string; quantity: number; seqSet: Set<number> }>();
  for (const stop of route.stops) {
    const rawParts = (stop.items_summary || "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    if (rawParts.length === 0) {
      const fallbackName = `Order ${stop.order_id}`;
      const cur = map.get(fallbackName) ?? { item: fallbackName, quantity: 0, seqSet: new Set() };
      cur.quantity += Math.max(1, stop.item_count || 1);
      cur.seqSet.add(stop.sequence);
      map.set(fallbackName, cur);
      continue;
    }
    for (const part of rawParts) {
      if (/^\+\d+\s+more$/i.test(part)) continue;
      const m = /^(.*?)\s*[×x](\d+)$/i.exec(part);
      const name = (m ? m[1] : part).trim();
      const qty = m ? Math.max(1, Number.parseInt(m[2], 10) || 1) : 1;
      const key = name.toLowerCase();
      const cur = map.get(key) ?? { item: name, quantity: 0, seqSet: new Set() };
      cur.quantity += qty;
      cur.seqSet.add(stop.sequence);
      map.set(key, cur);
    }
  }
  return Array.from(map.values())
    .map((entry) => ({
      item: entry.item,
      quantity: entry.quantity,
      stopSequences: Array.from(entry.seqSet).sort((a, b) => a - b),
    }))
    .sort((a, b) => b.quantity - a.quantity || a.item.localeCompare(b.item));
}

export function buildDeliveryRouteCsv(route: DeliveryRouteRecord): string {
  const header = [
    "Stop #",
    "Order ID",
    "Customer",
    "Phone",
    "Street",
    "City",
    "State",
    "Postal Code",
    "Country",
    "Items",
    "Verification",
    "Notes",
    "Status",
    "ETA",
  ];
  const rows = route.stops.map((s) =>
    [
      s.sequence,
      s.order_id,
      s.customer_name,
      s.customer_phone ?? s.address.phone ?? "",
      s.address.line1,
      s.address.city,
      s.address.state ?? "",
      s.address.postal_code,
      s.address.country,
      s.items_summary,
      s.require_pin ? "PIN Required (Ask Buyer)" : "",
      s.delivery_notes ?? "",
      s.status,
      s.estimated_arrival_at ?? "",
    ]
      .map(csvCell)
      .join(","),
  );
  return [header.map(csvCell).join(","), ...rows].join("\n");
}

export function buildPrintableRouteManifestHtml(
  route: DeliveryRouteRecord,
  storeName?: string,
): string {
  const { savedMiles, savedPct } = formatDistanceSavings(
    route.baseline_distance_miles,
    route.optimized_distance_miles,
  );
  const depotAddr = [
    route.depot_address.street1,
    route.depot_address.city,
    route.depot_address.state,
    route.depot_address.zip,
  ]
    .filter(Boolean)
    .join(", ");

  const pickList = aggregateRoutePickList(route);
  const pickSummaryHtml = pickList
    .map(
      (p) =>
        `<li><strong>${escapeHtml(p.quantity)}×</strong> ${escapeHtml(p.item)} <span style="color:#666;">(Stop ${p.stopSequences.map((n) => `#${escapeHtml(n)}`).join(", ")})</span></li>`,
    )
    .join("");

  const stopRows = route.stops
    .map(
      (s) => `
      <tr>
        <td style="font-weight:700;text-align:center;">#${escapeHtml(s.sequence)}</td>
        <td>
          <div><strong>${escapeHtml(s.customer_name)}</strong> (${escapeHtml(s.order_id)})</div>
          <div>${escapeHtml(s.address.line1)}, ${escapeHtml(s.address.city)} ${escapeHtml(s.address.postal_code)}</div>
          ${s.customer_phone ? `<div>Phone: ${escapeHtml(s.customer_phone)}</div>` : ""}
          ${s.delivery_notes ? `<div style="margin-top:4px;font-style:italic;">Note: ${escapeHtml(s.delivery_notes)}</div>` : ""}
        </td>
        <td>
          <div>${escapeHtml(s.items_summary)}</div>
          <div style="color:#555;font-size:12px;">${escapeHtml(s.item_count)} unit(s)</div>
        </td>
        <td>
          ${s.require_pin ? `<div><strong>Verification:</strong> 4-Digit PIN Required (Ask Buyer)</div>` : ""}
          <div>+${escapeHtml(s.distance_from_prev_miles)} mi · ~${escapeHtml(s.eta_minutes_from_start)}m</div>
          <div style="text-transform:uppercase;font-size:11px;">${escapeHtml(s.status)}</div>
        </td>
      </tr>`,
    )
    .join("");

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(route.name)} — Delivery Run Manifest</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; color: #111; margin: 24px; }
    h1 { font-size: 20px; margin: 0 0 4px; }
    h2 { font-size: 13px; text-transform: uppercase; letter-spacing: 0.04em; margin: 0 0 6px; color: #333; }
    .meta { font-size: 13px; color: #444; margin-bottom: 14px; }
    .pick-box { border: 1px solid #d4d4d8; background: #fafafa; padding: 10px 14px; margin-bottom: 16px; border-radius: 6px; font-size: 12px; }
    .pick-box ul { margin: 0; padding-left: 18px; columns: 2; }
    table { width: 100%; border-collapse: collapse; font-size: 13px; }
    th, td { border: 1px solid #d4d4d8; padding: 8px 10px; vertical-align: top; text-align: left; }
    th { background: #f4f4f5; font-size: 12px; text-transform: uppercase; letter-spacing: 0.04em; }
    @media print { body { margin: 12px; } }
  </style>
</head>
<body>
  <h1>${escapeHtml(storeName || route.depot_address.company || route.depot_address.name)} — ${escapeHtml(route.name)}</h1>
  <div class="meta">
    Driver: <strong>${escapeHtml(route.driver_name)}</strong>
    ${route.driver_phone ? ` (${escapeHtml(route.driver_phone)})` : ""}
    ${route.vehicle_label ? ` · Vehicle: ${escapeHtml(route.vehicle_label)}` : ""}
    <br />
    Origin Depot: ${escapeHtml(depotAddr)}<br />
    Stops: <strong>${escapeHtml(route.stops.length)}</strong> ·
    Distance: <strong>${escapeHtml(route.optimized_distance_miles)} mi</strong>
    (Saved ${escapeHtml(savedMiles)} mi / ${escapeHtml(savedPct)}%) ·
    Est. Total Time: <strong>${escapeHtml(route.estimated_total_minutes)} min</strong>
  </div>
  ${pickSummaryHtml ? `<div class="pick-box"><h2>Van Load Pick-List Summary</h2><ul>${pickSummaryHtml}</ul></div>` : ""}
  <table>
    <thead>
      <tr>
        <th style="width:54px;text-align:center;">Stop</th>
        <th>Recipient &amp; Address</th>
        <th>Items to Pack</th>
        <th>Verification &amp; ETA</th>
      </tr>
    </thead>
    <tbody>${stopRows}</tbody>
  </table>
</body>
</html>`;
}

/**
 * Downscales and JPEG-compresses a camera/gallery image File into a compact
 * `data:image/jpeg;base64,...` string safe for stop proof-of-delivery storage.
 */
export async function compressCameraPhotoToDataUrl(
  file: File,
  maxDimension = 960,
  maxChars = 180_000,
): Promise<string> {
  if (file.type && !file.type.startsWith("image/")) {
    throw new Error("Please select or capture an image file.");
  }
  if (file.size > 25 * 1024 * 1024) {
    throw new Error("Image file is too large (max 25 MB).");
  }
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Could not decode camera photo."));
      el.src = objectUrl;
    });
    const srcW = img.naturalWidth || img.width;
    const srcH = img.naturalHeight || img.height;
    if (!srcW || !srcH) {
      throw new Error("Photo has invalid dimensions.");
    }
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new Error("Canvas image compression is unavailable in this browser.");
    }

    for (const dim of [maxDimension, Math.round(maxDimension * 0.65)]) {
      const scale = Math.min(1, dim / Math.max(srcW, srcH));
      canvas.width = Math.max(1, Math.round(srcW * scale));
      canvas.height = Math.max(1, Math.round(srcH * scale));
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      for (const quality of [0.78, 0.6, 0.45]) {
        const dataUrl = canvas.toDataURL("image/jpeg", quality);
        if (dataUrl.length <= maxChars) {
          return dataUrl;
        }
      }
    }
    throw new Error("Compressed photo still exceeds upload limit. Try a closer shot.");
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

interface StopContactLinks {
  telHref: string | null;
  smsEtaHref: string | null;
  pickupCode: string;
}

type DeliveryNoteTag =
  | "Allergy / Dietary"
  | "Gate / Buzzer"
  | "Leave at Door"
  | "Call on Arrival";

interface ClassifiedDeliveryNote {
  text: string;
  tags: DeliveryNoteTag[];
  isUrgent: boolean;
}

export function formatStopAddress(address: DeliveryRouteAddress): string {
  return [
    address.line1,
    address.city,
    address.state,
    address.postal_code,
  ]
    .map((part) => (typeof part === "string" ? part.trim() : ""))
    .filter(Boolean)
    .join(", ");
}

export function resolveStopMapsLinks(
  stop: Pick<DeliveryRouteStop, "address" | "google_maps_url" | "apple_maps_url" | "waze_url">,
): SafeMapsLinks | null {
  const fallback = buildSafeMapsLinks(formatStopAddress(stop.address));
  const safeGoogle = sanitizeExternalUrl(stop.google_maps_url) ?? fallback?.googleMapsUrl ?? null;
  const safeApple = sanitizeExternalUrl(stop.apple_maps_url) ?? fallback?.appleMapsUrl ?? null;
  const safeWaze =
    (stop.waze_url ? sanitizeExternalUrl(stop.waze_url) : null) ?? fallback?.wazeUrl ?? null;
  if (!safeGoogle && !safeApple && !safeWaze) return null;
  return {
    googleMapsUrl: safeGoogle ?? fallback?.googleMapsUrl ?? "",
    appleMapsUrl: safeApple ?? fallback?.appleMapsUrl ?? "",
    wazeUrl: safeWaze ?? fallback?.wazeUrl ?? "",
  };
}

export function buildStopContactLinks(
  stop: Pick<DeliveryRouteStop, "order_id" | "customer_name" | "customer_phone" | "address">,
  storeName?: string | null,
): StopContactLinks {
  const phone = stop.customer_phone ?? stop.address.phone ?? null;
  const pickupCode = formatPickupCode(stop.order_id);
  const firstName = sanitizeOrderNote(stop.customer_name, 48).split(" ")[0] || "";
  const storePart = sanitizeOrderNote(storeName ?? "", 48);
  const greeting = firstName ? `Hi ${firstName}, ` : "";
  const fromPart = storePart ? ` from ${storePart}` : "";
  const smsBody = `${greeting}arriving in ~5 min with your order ${pickupCode}${fromPart}!`;
  return {
    telHref: buildSafeTelHref(phone),
    smsEtaHref: buildSafeSmsHref(phone, smsBody),
    pickupCode,
  };
}

const ALLERGY_RE = /\b(allerg(?:y|ic|ies)|nut|peanut|gluten|celiac|dairy|shellfish|vegan|halal|kosher|dietary|epipen|no\s+(?:nuts|dairy|gluten|onion|garlic))\b/i;
const GATE_RE = /\b(gate|buzzer|buzz|intercom|code|keypad|lobby|apt|unit|suite|call\s*box|door\s*code|ring)\b/i;
const LEAVE_RE = /\b(leave\s+(?:at|by|on)|porch|front\s+door|contactless|no\s+contact|do\s+not\s+(?:knock|ring)|don'?t\s+(?:knock|ring)|drop\s+at)\b/i;
const CALL_RE = /\b(call\s+(?:me|on|when|upon)|text\s+(?:me|on|when)|phone\s+when)\b/i;

export function classifyDeliveryNote(raw: string | null | undefined): ClassifiedDeliveryNote | null {
  const text = sanitizeOrderNote(raw, 280);
  if (!text) return null;
  const tags: DeliveryNoteTag[] = [];
  if (ALLERGY_RE.test(text)) tags.push("Allergy / Dietary");
  if (GATE_RE.test(text)) tags.push("Gate / Buzzer");
  if (LEAVE_RE.test(text)) tags.push("Leave at Door");
  if (CALL_RE.test(text)) tags.push("Call on Arrival");
  return {
    text,
    tags,
    isUrgent: tags.includes("Allergy / Dietary") || tags.includes("Gate / Buzzer"),
  };
}

export function computeStopPerishableAlert(
  stop: Pick<DeliveryRouteStop, "status">,
  readyAtIso: string | null | undefined,
  slaMinutes = 30,
  now?: Date | string,
): PerishableAlert | null {
  if (["delivered", "failed", "skipped"].includes(stop.status)) return null;
  if (!readyAtIso || Number.isNaN(Date.parse(readyAtIso))) return null;
  return computePerishableAlert(readyAtIso, slaMinutes, now);
}
