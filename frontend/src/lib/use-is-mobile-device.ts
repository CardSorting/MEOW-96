// [LAYER: UI]
import { useEffect, useState } from "react";

const MOBILE_UA_RE = /(iPhone|iPod|Android.*Mobile|Windows Phone|webOS|BlackBerry|Mobile Safari)/i;
const MOBILE_MEDIA_QUERY = "(max-width: 767px)";

function detectMobileDevice(): boolean {
  if (typeof window === "undefined") return false;
  const isSmallViewport =
    typeof window.matchMedia === "function" && window.matchMedia(MOBILE_MEDIA_QUERY).matches;
  const ua = typeof navigator !== "undefined" ? navigator.userAgent : "";
  return isSmallViewport || MOBILE_UA_RE.test(ua);
}

export function useIsMobileDevice(): boolean {
  const [isMobile, setIsMobile] = useState<boolean>(detectMobileDevice);

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const mq = window.matchMedia(MOBILE_MEDIA_QUERY);
    const update = () => setIsMobile(detectMobileDevice());
    update();
    if (typeof mq.addEventListener === "function") {
      mq.addEventListener("change", update);
      return () => mq.removeEventListener("change", update);
    }
    mq.addListener(update);
    return () => mq.removeListener(update);
  }, []);

  return isMobile;
}
