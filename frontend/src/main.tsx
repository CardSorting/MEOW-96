// [LAYER: UI]
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { shedHttpCachesForBackground } from "@/api/http";
import { applyDeviceProfileToDocument } from "@/lib/device-profile";
import { installVitePreloadRecovery } from "@/lib/lazy-import";
import { shedSwrRamForBackground } from "@/lib/swr-cache";
import { App } from "./App";
import "./styles/globals.css";

installVitePreloadRecovery();
applyDeviceProfileToDocument();

if (typeof document !== "undefined") {
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") {
      shedSwrRamForBackground();
      shedHttpCachesForBackground();
    }
  });
}
if (typeof window !== "undefined") {
  window.addEventListener("pagehide", () => {
    shedSwrRamForBackground();
    shedHttpCachesForBackground();
  });
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
