// [LAYER: UI]
import { slugify } from "./format.ts";
import { PARENT_SHORT_DOMAIN } from "./short-links.ts";

const NTAG213_MAX_URI_BYTES = 137;
const NTAG215_MAX_URI_BYTES = 492;

interface NfcCapabilities {
  webNfcSupported: boolean;
  webShareSupported: boolean;
  isSecureContext: boolean;
}

interface NdefSizeEstimate {
  bytes: number;
  fitsNtag213: boolean;
  fitsNtag215: boolean;
}

export function detectShareCapabilities(): NfcCapabilities {
  const hasWindow = typeof window !== "undefined";
  const hasNav = typeof navigator !== "undefined";
  return {
    webNfcSupported: hasWindow && "NDEFReader" in window,
    webShareSupported: hasNav && typeof navigator.share === "function",
    isSecureContext: hasWindow ? Boolean(window.isSecureContext) : false,
  };
}

export function getTenantNfcTagKey(slug: string): string {
  const clean = slugify(slug) || "default";
  return `galx:nfc:tag:${clean}`;
}

export function loadTenantNfcTag(slug: string): string {
  if (typeof window === "undefined" || !window.localStorage) return "";
  try {
    return window.localStorage.getItem(getTenantNfcTagKey(slug)) ?? "";
  } catch {
    return "";
  }
}

export function saveTenantNfcTag(slug: string, tag: string): void {
  if (typeof window === "undefined" || !window.localStorage) return;
  try {
    const key = getTenantNfcTagKey(slug);
    const clean = slugify(tag);
    if (clean) {
      window.localStorage.setItem(key, clean);
    } else {
      window.localStorage.removeItem(key);
    }
  } catch {
    // Ignore storage quota or private-browsing errors.
  }
}

export function buildNfcShareUrl(
  slug: string,
  origin?: string,
  customDomain?: string,
  tagLabel?: string,
): string {
  const trimmedSlug = slug.trim();
  if (!trimmedSlug) return "";
  const cleanSlug = encodeURIComponent(trimmedSlug);
  const cleanTag = tagLabel ? slugify(tagLabel) : "";
  const query = cleanTag ? `?via=nfc&tag=${encodeURIComponent(cleanTag)}` : "?via=nfc";

  const domain = customDomain?.trim().replace(/^https?:\/\//i, "").replace(/\/+$/, "");
  if (domain) {
    return `https://${domain}/bio${query}`;
  }
  if (origin?.trim()) {
    return `${origin.replace(/\/+$/, "")}/store/${cleanSlug}/bio${query}`;
  }
  return `https://${PARENT_SHORT_DOMAIN}/${slugify(trimmedSlug)}/bio${query}`;
}

export function measureNdefUriBytes(url: string): NdefSizeEstimate {
  const bytes =
    typeof TextEncoder !== "undefined"
      ? new TextEncoder().encode(url).length
      : unescape(encodeURIComponent(url)).length;
  return {
    bytes,
    fitsNtag213: bytes <= NTAG213_MAX_URI_BYTES,
    fitsNtag215: bytes <= NTAG215_MAX_URI_BYTES,
  };
}

export function mapWebNfcError(err: unknown): string {
  if (!(err instanceof Error)) {
    return "Could not write NFC tag. Hold the tag flat against the back of your device and try again.";
  }
  switch (err.name) {
    case "AbortError":
      return "NFC write cancelled.";
    case "NotAllowedError":
      return "NFC permission was denied. Allow NFC access in Chrome site settings and try again.";
    case "SecurityError":
      return "Web NFC requires an HTTPS connection (or localhost).";
    case "NotSupportedError":
      return "NFC is turned off or unsupported on this device. Enable NFC in device settings.";
    case "NetworkError":
      return "Lost connection to the NFC tag mid-write. Hold the tag steady for 1–2 seconds and retry.";
    case "NotReadableError":
      return "This NFC tag is write-protected or formatted incompatibly. Try a blank NTAG213/215/216 tag.";
    case "InvalidStateError":
      return "An NFC operation is already in progress. Wait a moment and try again.";
    default:
      return err.message || "Could not write NFC tag.";
  }
}

export async function writeNfcTagUrl(url: string, signal?: AbortSignal): Promise<void> {
  if (typeof window === "undefined") {
    throw new Error("Web NFC is only available in a browser.");
  }
  if (!window.isSecureContext) {
    throw new Error(
      "Web NFC requires HTTPS or localhost. Copy the NFC URI below to program tags with NFC Tools.",
    );
  }
  if (!("NDEFReader" in window)) {
    throw new Error(
      "Web NFC is only supported in Chrome on Android. Copy the NFC URI below to write tags with NFC Tools on iOS or desktop.",
    );
  }
  const NDEFReaderCtor = (
    window as unknown as {
      NDEFReader: new () => {
        write: (
          message: { records: { recordType: string; data: string }[] },
          options?: { signal?: AbortSignal },
        ) => Promise<void>;
      };
    }
  ).NDEFReader;
  const writer = new NDEFReaderCtor();
  try {
    await writer.write(
      { records: [{ recordType: "url", data: url }] },
      signal ? { signal } : undefined,
    );
  } catch (err) {
    throw new Error(mapWebNfcError(err));
  }
}

export async function triggerNativeShare(title: string, text: string, url: string): Promise<void> {
  if (typeof navigator === "undefined" || typeof navigator.share !== "function") {
    throw new Error("Native share sheet is not available in this browser.");
  }
  await navigator.share({ title, text, url });
}
