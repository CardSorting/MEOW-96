// [LAYER: UI]
import { useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  Copy,
  Download,
  Gamepad2,
  Lock,
  Maximize2,
  Minimize2,
  Moon,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Sun,
  Terminal,
  Trash2,
  X,
} from "lucide-react";
import type { ClientSandboxBundleResponse } from "@/api/digital";
import { useI18n } from "@/i18n/context";

type SandboxLogKind = "log" | "warn" | "error" | "blocked";
type ConsoleFilter = "all" | SandboxLogKind;
type StageFitMode = "auto" | "16:9" | "4:3" | "tall";

interface SandboxLogLine {
  id: number;
  kind: SandboxLogKind;
  text: string;
}

interface SandboxGraphicsCaps {
  webgpu?: boolean;
  webgl2?: boolean;
  webgl?: boolean;
  wasm?: boolean;
}

interface SandboxStageMetrics {
  width: number;
  height: number;
  canvasWidth: number;
  canvasHeight: number;
  hasCanvas: boolean;
}

const MAX_SESSION_LOGS = 150;
const MIN_STAGE_HEIGHT = 420;
const MAX_STAGE_HEIGHT = 860;
const HARDWARE_DENY_POLICY =
  "accelerometer 'none'; bluetooth 'none'; camera 'none'; clipboard-read 'none'; clipboard-write 'none'; display-capture 'none'; geolocation 'none'; gyroscope 'none'; hid 'none'; magnetometer 'none'; microphone 'none'; payment 'none'; screen-wake-lock 'none'; serial 'none'; usb 'none'; web-share 'none'";

const RUNTIME_CARTRIDGE_LABELS: Record<string, string> = {
  static_html: "HTML5",
  react_spa: "REACT",
  webgpu_webgl: "WEBGPU / 3D",
  wasm_app: "WASM",
  c_raylib_make: "RAYLIB C",
  node_script: "JS SANDBOX",
  python_script: "PYTHON",
  java_app: "JAVA",
};

function clampStageHeight(raw: number): number {
  const viewportCap =
    typeof window !== "undefined"
      ? Math.max(MIN_STAGE_HEIGHT, Math.min(MAX_STAGE_HEIGHT, Math.round(window.innerHeight * 0.82)))
      : MAX_STAGE_HEIGHT;
  return Math.max(MIN_STAGE_HEIGHT, Math.min(viewportCap, Math.round(raw)));
}

export function ClientMicroAppSandbox({
  bundle,
  title,
  onClose,
}: {
  bundle: ClientSandboxBundleResponse;
  title?: string;
  onClose?: () => void;
}) {
  const { t } = useI18n();
  const cabinetRef = useRef<HTMLDivElement | null>(null);
  const stageWrapRef = useRef<HTMLDivElement | null>(null);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);

  const [nonce, setNonce] = useState(0);
  const [logs, setLogs] = useState<SandboxLogLine[]>([]);
  const [filter, setFilter] = useState<ConsoleFilter>("all");
  const [fitMode, setFitMode] = useState<StageFitMode>("auto");
  const [lightsOut, setLightsOut] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showPolicy, setShowPolicy] = useState(false);
  const [showConsole, setShowConsole] = useState(false);
  const [copied, setCopied] = useState(false);
  const [throttled, setThrottled] = useState(false);
  const [caps, setCaps] = useState<SandboxGraphicsCaps | null>(null);
  const [stageMetrics, setStageMetrics] = useState<SandboxStageMetrics | null>(null);
  const [containerWidth, setContainerWidth] = useState<number>(960);

  useEffect(() => {
    const el = stageWrapRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver((entries) => {
      const w = Math.round(entries[0]?.contentRect.width ?? 0);
      if (w > 0) setContainerWidth(w);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    function onFsChange() {
      setIsFullscreen(Boolean(document.fullscreenElement && document.fullscreenElement === cabinetRef.current));
    }
    document.addEventListener("fullscreenchange", onFsChange);
    return () => document.removeEventListener("fullscreenchange", onFsChange);
  }, []);

  useEffect(() => {
    if (!lightsOut) return;
    function onKeyDown(ev: KeyboardEvent) {
      if (ev.key === "Escape") setLightsOut(false);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [lightsOut]);

  useEffect(() => {
    setLogs([]);
    setThrottled(false);
    setCaps(null);
    setStageMetrics(null);
    let seq = 1;
    let totalReceived = 0;

    function onMessage(ev: MessageEvent) {
      if (
        !iframeRef.current?.contentWindow ||
        ev.source !== iframeRef.current.contentWindow ||
        ev.origin !== "null"
      ) {
        return;
      }
      const d = ev.data as {
        source?: string;
        token?: string;
        kind?: string;
        text?: string;
        meta?: Record<string, unknown>;
      } | null;
      if (!d || d.source !== "galx-client-sandbox" || typeof d.text !== "string") return;
      if (bundle.bridgeToken && d.token !== bundle.bridgeToken) return;

      if (d.kind === "caps" && d.meta && typeof d.meta === "object") {
        setCaps({
          webgpu: Boolean(d.meta.webgpu),
          webgl2: Boolean(d.meta.webgl2),
          webgl: Boolean(d.meta.webgl),
          wasm: Boolean(d.meta.wasm),
        });
        return;
      }

      if (d.kind === "stage" && d.meta && typeof d.meta === "object") {
        const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v > 0 ? Math.min(4096, Math.round(v)) : 0);
        const next: SandboxStageMetrics = {
          width: num(d.meta.width),
          height: num(d.meta.height),
          canvasWidth: num(d.meta.canvasWidth),
          canvasHeight: num(d.meta.canvasHeight),
          hasCanvas: Boolean(d.meta.hasCanvas),
        };
        if (next.width > 0 || next.height > 0 || next.canvasWidth > 0) {
          setStageMetrics(next);
        }
        return;
      }

      totalReceived += 1;
      if (totalReceived > MAX_SESSION_LOGS) {
        setThrottled(true);
        return;
      }

      const kind: SandboxLogKind =
        d.kind === "warn" || d.kind === "error" || d.kind === "blocked" ? d.kind : "log";
      setLogs((prev) => [
        ...prev.slice(-(MAX_SESSION_LOGS - 1)),
        { id: seq++, kind, text: d.text!.slice(0, 512) },
      ]);
    }
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [bundle.appId, bundle.bridgeToken, nonce]);

  const computedStageHeight = useMemo(() => {
    const w = Math.max(320, containerWidth);
    if (fitMode === "16:9") return clampStageHeight((w * 9) / 16);
    if (fitMode === "4:3") return clampStageHeight((w * 3) / 4);
    if (fitMode === "tall") {
      const vh = typeof window !== "undefined" ? Math.round(window.innerHeight * 0.78) : 720;
      return Math.max(540, Math.min(MAX_STAGE_HEIGHT, vh));
    }
    // Auto mode: size full-width stage cleanly to the app's native canvas aspect or content height.
    if (stageMetrics?.hasCanvas && stageMetrics.canvasWidth > 0 && stageMetrics.canvasHeight > 0) {
      const aspectRatio = stageMetrics.canvasHeight / stageMetrics.canvasWidth;
      const chromeAllowance =
        bundle.runtimeEnv === "c_raylib_make" || bundle.runtimeEnv === "wasm_app" ? 110 : 0;
      return clampStageHeight(w * aspectRatio + chromeAllowance);
    }
    if (stageMetrics && stageMetrics.height >= 280) {
      return clampStageHeight(stageMetrics.height);
    }
    // Generous widescreen arcade default before first stage report arrives.
    return clampStageHeight((w * 9) / 16);
  }, [bundle.runtimeEnv, containerWidth, fitMode, stageMetrics]);

  const counts = useMemo(() => {
    const c = { all: logs.length, log: 0, warn: 0, error: 0, blocked: 0 };
    for (const item of logs) c[item.kind] += 1;
    return c;
  }, [logs]);

  const visibleLogs = useMemo(
    () => (filter === "all" ? logs : logs.filter((entry) => entry.kind === filter)),
    [logs, filter],
  );

  function handleDownloadHtml() {
    const blob = new Blob([bundle.html], { type: "text/html;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${bundle.appId}-sandbox.html`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function handleCopyLogs() {
    const serialized = visibleLogs.map((l) => `[${l.kind.toUpperCase()}] ${l.text}`).join("\n");
    void navigator.clipboard?.writeText(serialized).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    });
  }

  async function handleToggleFullscreen() {
    const el = cabinetRef.current;
    if (!el) return;
    try {
      if (document.fullscreenElement === el) {
        await document.exitFullscreen();
      } else if (typeof el.requestFullscreen === "function") {
        await el.requestFullscreen();
      } else {
        setLightsOut((v) => !v);
      }
    } catch {
      setLightsOut((v) => !v);
    }
  }

  const shortSha = bundle.bundleSha256 ? bundle.bundleSha256.slice(0, 10) : null;
  const cartridgeLabel = RUNTIME_CARTRIDGE_LABELS[bundle.runtimeEnv] ?? bundle.runtimeEnv.toUpperCase();
  const resolutionLabel =
    stageMetrics?.hasCanvas && stageMetrics.canvasWidth > 0
      ? `${stageMetrics.canvasWidth}×${stageMetrics.canvasHeight}`
      : `${containerWidth}×${computedStageHeight}`;

  return (
    <>
      {lightsOut && !isFullscreen && (
        <div
          aria-hidden="true"
          onClick={() => setLightsOut(false)}
          className="fixed inset-0 z-40 bg-black/85 backdrop-blur-[2px] transition-opacity"
        />
      )}

      <div
        ref={cabinetRef}
        className={`w-full overflow-hidden rounded-xl border border-[#2c313d] bg-[#14171f] text-[#e5e7eb] shadow-[inset_0_1px_0_rgba(255,255,255,0.08),0_16px_40px_rgba(0,0,0,0.42)] ${
          isFullscreen
            ? "flex h-screen flex-col rounded-none border-0"
            : lightsOut
              ? "relative z-50"
              : "relative"
        }`}
      >
        {/* Signature Kongregate / Early-2000s Crimson Arcade Marquee Strip */}
        <div className="h-[3px] w-full bg-gradient-to-r from-[#991b1b] via-[#dc2626] to-[#f59f00]" />

        {/* Top Beveled Arcade Marquee Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#2a2f3b] bg-gradient-to-b from-[#252a36] via-[#1c202a] to-[#151821] px-3 py-2 text-xs">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <span
              className="inline-flex items-center gap-1.5 rounded border border-[#dc2626]/50 bg-[#991b1b]/30 px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-[#fecaca]"
              title="Isolated Sandbox Active"
            >
              <span
                className={`h-2 w-2 rounded-full ${
                  counts.blocked > 0
                    ? "bg-[#ef4444] shadow-[0_0_6px_#ef4444]"
                    : "bg-[#22c55e] shadow-[0_0_6px_#22c55e]"
                }`}
              />
              ARCADE SANDBOX
            </span>

            <span className="inline-flex min-w-0 items-center gap-1.5 font-bold tracking-tight text-white">
              <Gamepad2 className="h-3.5 w-3.5 shrink-0 text-[#fbbf24]" aria-hidden="true" />
              <span className="max-w-[200px] truncate sm:max-w-[320px]">
                {title || bundle.appId}
              </span>
            </span>

            <span className="rounded border border-[#374151] bg-[#0d1017] px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wide text-[#93c5fd]">
              {cartridgeLabel}
            </span>

            <span
              className="hidden rounded border border-[#3a321c] bg-[#0b0d12] px-1.5 py-0.5 font-mono text-[10px] font-semibold tabular-nums text-[#fbbf24] sm:inline-flex"
              title="Detected app / stage dimensions"
            >
              {resolutionLabel} · {fitMode.toUpperCase()}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {bundle.integrityVerified && shortSha && (
              <span
                className="inline-flex items-center gap-1 rounded border border-emerald-500/35 bg-emerald-950/50 px-1.5 py-0.5 font-mono text-[10px] font-medium text-emerald-300"
                title={`Verified SHA-256 ${bundle.bundleSha256}`}
              >
                <ShieldCheck className="h-3 w-3 shrink-0" aria-hidden="true" />
                SHA-256 {shortSha}
              </span>
            )}
            {counts.blocked > 0 && (
              <span className="inline-flex items-center gap-1 rounded border border-red-500/50 bg-red-950/60 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-red-200">
                <ShieldAlert className="h-3 w-3 shrink-0" aria-hidden="true" />
                {counts.blocked} blocked
              </span>
            )}
            {onClose && (
              <button
                type="button"
                onClick={onClose}
                aria-label="Close arcade sandbox"
                className="inline-flex h-7 cursor-pointer items-center gap-1 rounded border border-[#3a4152] bg-[#1e2330] px-2 text-[11px] font-semibold text-[#e5e7eb] hover:bg-[#2a3142] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#f59f00]"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Exit</span>
              </button>
            )}
          </div>
        </div>

        {/* Full-Width Recessed Arcade CRT / LCD Stage Well */}
        <div
          ref={stageWrapRef}
          className={`relative w-full bg-[#06080c] shadow-[inset_0_2px_12px_rgba(0,0,0,0.85)] ${
            isFullscreen ? "min-h-0 flex-1" : ""
          }`}
        >
          <iframe
            ref={iframeRef}
            key={`${bundle.appId}-${nonce}`}
            title={`Isolated sandbox ${title || bundle.appId}`}
            sandbox="allow-scripts"
            referrerPolicy="no-referrer"
            allow={HARDWARE_DENY_POLICY}
            srcDoc={bundle.html}
            style={isFullscreen ? undefined : { height: `${computedStageHeight}px` }}
            className={`block w-full border-0 bg-[#07090e] transition-[height] duration-150 ${
              isFullscreen ? "h-full" : ""
            }`}
          />
        </div>

        {/* Tactile Bottom Kongregate / Arcade Control Deck */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#2a2f3b] bg-gradient-to-b from-[#1f2430] to-[#13161e] px-3 py-2 text-[11px]">
          {/* Left Bank: Aspect/Size Switches + Graphics Capabilities */}
          <div className="flex flex-wrap items-center gap-2">
            <div
              role="group"
              aria-label="Sandbox stage sizing"
              className="inline-flex overflow-hidden rounded border border-[#343b4c] bg-[#0d1017] p-0.5"
            >
              {(
                [
                  { id: "auto", label: "Auto Fit" },
                  { id: "16:9", label: "16:9" },
                  { id: "4:3", label: "4:3" },
                  { id: "tall", label: "Tall" },
                ] as { id: StageFitMode; label: string }[]
              ).map((preset) => {
                const active = fitMode === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setFitMode(preset.id)}
                    className={`cursor-pointer rounded-[3px] px-2 py-1 font-mono text-[10px] font-semibold uppercase tracking-wide transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#f59f00] ${
                      active
                        ? "bg-[#c92a2a] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.25)]"
                        : "text-[#9ca3af] hover:bg-[#1f2430] hover:text-white"
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>

            {caps && (
              <div className="hidden items-center gap-1 font-mono text-[10px] md:flex">
                {caps.webgpu && (
                  <span className="rounded border border-[#2f3647] bg-[#0b0e14] px-1.5 py-0.5 text-[#38bdf8]">
                    WebGPU
                  </span>
                )}
                {caps.webgl2 && (
                  <span className="rounded border border-[#2f3647] bg-[#0b0e14] px-1.5 py-0.5 text-[#a7f3d0]">
                    WebGL2
                  </span>
                )}
                {caps.wasm && (
                  <span className="rounded border border-[#2f3647] bg-[#0b0e14] px-1.5 py-0.5 text-[#fde68a]">
                    WASM
                  </span>
                )}
              </div>
            )}
          </div>

          {/* Right Bank: Lights Out, Fullscreen, Reset, Policy, Console Drawer, Export */}
          <div className="flex flex-wrap items-center gap-1.5">
            {!isFullscreen && (
              <button
                type="button"
                aria-pressed={lightsOut}
                onClick={() => setLightsOut((v) => !v)}
                className={`inline-flex h-7 cursor-pointer items-center gap-1 rounded border px-2 font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#f59f00] ${
                  lightsOut
                    ? "border-[#f59f00] bg-[#f59f00]/20 text-[#fde68a]"
                    : "border-[#353c4d] bg-[#1a1f2b] text-[#d1d5db] hover:bg-[#252b3b] hover:text-white"
                }`}
              >
                {lightsOut ? (
                  <Sun className="h-3 w-3 text-[#fbbf24]" aria-hidden="true" />
                ) : (
                  <Moon className="h-3 w-3" aria-hidden="true" />
                )}
                <span>Lights Out</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => void handleToggleFullscreen()}
              aria-label={isFullscreen ? "Exit fullscreen" : "Enter fullscreen"}
              className="inline-flex h-7 cursor-pointer items-center gap-1 rounded border border-[#353c4d] bg-[#1a1f2b] px-2 font-semibold text-[#d1d5db] hover:bg-[#252b3b] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#f59f00]"
            >
              {isFullscreen ? (
                <Minimize2 className="h-3 w-3" aria-hidden="true" />
              ) : (
                <Maximize2 className="h-3 w-3" aria-hidden="true" />
              )}
              <span>{isFullscreen ? "Exit Full" : "Fullscreen"}</span>
            </button>

            <button
              type="button"
              onClick={() => setNonce((n) => n + 1)}
              className="inline-flex h-7 cursor-pointer items-center gap-1 rounded border border-[#353c4d] bg-[#1a1f2b] px-2 font-semibold text-[#d1d5db] hover:bg-[#252b3b] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#f59f00]"
            >
              <RotateCcw className="h-3 w-3" aria-hidden="true" />
              <span>Reload</span>
            </button>

            <button
              type="button"
              aria-expanded={showPolicy}
              onClick={() => setShowPolicy((v) => !v)}
              className={`inline-flex h-7 cursor-pointer items-center gap-1 rounded border px-2 font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#f59f00] ${
                showPolicy
                  ? "border-emerald-500/60 bg-emerald-950/60 text-emerald-200"
                  : "border-[#353c4d] bg-[#1a1f2b] text-[#d1d5db] hover:bg-[#252b3b] hover:text-white"
              }`}
            >
              <Lock className="h-3 w-3" aria-hidden="true" />
              <span>Policy</span>
            </button>

            <button
              type="button"
              aria-expanded={showConsole}
              onClick={() => setShowConsole((v) => !v)}
              className={`inline-flex h-7 cursor-pointer items-center gap-1 rounded border px-2 font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#f59f00] ${
                showConsole
                  ? "border-[#60a5fa]/60 bg-[#1e3a5f]/50 text-[#bfdbfe]"
                  : counts.error > 0 || counts.blocked > 0
                    ? "border-red-500/50 bg-red-950/50 text-red-200 hover:bg-red-950/70"
                    : "border-[#353c4d] bg-[#1a1f2b] text-[#d1d5db] hover:bg-[#252b3b] hover:text-white"
              }`}
            >
              <Terminal className="h-3 w-3" aria-hidden="true" />
              <span>Console</span>
              <span className="rounded bg-black/40 px-1 font-mono text-[10px] tabular-nums">
                {logs.length}
              </span>
            </button>

            <button
              type="button"
              onClick={handleDownloadHtml}
              className="inline-flex h-7 cursor-pointer items-center gap-1 rounded border border-[#353c4d] bg-[#1a1f2b] px-2 font-semibold text-[#d1d5db] hover:bg-[#252b3b] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#f59f00]"
            >
              <Download className="h-3 w-3" aria-hidden="true" />
              <span className="hidden sm:inline">HTML</span>
            </button>
          </div>
        </div>

        {/* Collapsible Active Sandbox Security Policy Inspector */}
        {showPolicy && (
          <div className="space-y-2 border-t border-[#2a2f3b] bg-[#0e1118] px-3.5 py-3 text-[11px]">
            <div className="flex flex-wrap items-center justify-between gap-2 font-semibold text-white">
              <span>Active Sandbox Security Policy</span>
              <span className="font-mono text-[10px] text-[#9ca3af]">
                {bundle.entrypoint}
                {bundle.commitSha ? ` · @${bundle.commitSha.slice(0, 7)}` : ""}
                {bundle.rootDir ? ` · /${bundle.rootDir}` : ""}
              </span>
            </div>
            <div className="grid gap-1.5 font-mono text-[10px] text-[#9ca3af] sm:grid-cols-2">
              <div>
                <span className="font-semibold text-[#e5e7eb]">Iframe:</span> sandbox=&quot;
                {bundle.sandboxPolicy}&quot; · opaque null origin · referrerPolicy=no-referrer
                {bundle.bridgeToken ? " · signed bridge" : ""}
              </div>
              <div>
                <span className="font-semibold text-[#e5e7eb]">Integrity:</span>{" "}
                {bundle.bundleSha256
                  ? `${bundle.integrityVerified ? "Verified" : "Recorded"} SHA-256 ${bundle.bundleSha256}`
                  : "Ephemeral session"}
              </div>
            </div>
            <div className="rounded border border-[#2a2f3b] bg-[#07090e] p-2 font-mono text-[10px] break-all text-[#9ca3af]">
              <span className="font-semibold text-[#e5e7eb]">CSP:</span> {bundle.csp}
            </div>
            <div className="text-[10px] text-[#9ca3af]">
              <span className="font-semibold text-[#e5e7eb]">Blocked APIs:</span> outbound fetch,
              XHR, WebSocket, EventSource, WebRTC, WebTransport, BroadcastChannel, SharedWorker,
              sendBeacon, window.open, external link navigation, PaymentRequest, File System Access,
              camera, microphone, geolocation, USB, HID, Serial, Bluetooth, Display Capture &amp;
              Clipboard.
            </div>
          </div>
        )}

        {/* Collapsible Developer Telemetry Console Drawer */}
        {showConsole && (
          <div
            role="region"
            aria-label={t("store.apps.sandboxConsole", { count: logs.length })}
            aria-live="polite"
            className="border-t border-[#2a2f3b] bg-[#0a0d13] px-3.5 py-2.5"
          >
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-[11px] font-semibold text-[#9ca3af]">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 text-[#e5e7eb]">
                  <Terminal className="h-3.5 w-3.5 text-[#fbbf24]" aria-hidden="true" />
                  {t("store.apps.sandboxConsole", { count: logs.length })}
                </span>
                <div className="flex items-center gap-1 font-normal">
                  {(["all", "log", "warn", "error", "blocked"] as ConsoleFilter[]).map((kind) => {
                    const count = counts[kind];
                    if (kind !== "all" && count === 0) return null;
                    const active = filter === kind;
                    return (
                      <button
                        key={kind}
                        type="button"
                        onClick={() => setFilter(kind)}
                        className={`cursor-pointer rounded px-1.5 py-0.5 font-mono text-[10px] font-medium capitalize transition-colors ${
                          active
                            ? "bg-[#c92a2a] text-white"
                            : "bg-[#1b202b] text-[#9ca3af] hover:text-white"
                        }`}
                      >
                        {kind} ({count})
                      </button>
                    );
                  })}
                </div>
              </div>
              {logs.length > 0 && (
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={handleCopyLogs}
                    className="inline-flex cursor-pointer items-center gap-1 text-[11px] text-[#d1d5db] hover:text-white"
                  >
                    {copied ? (
                      <Check className="h-3 w-3 text-emerald-400" aria-hidden="true" />
                    ) : (
                      <Copy className="h-3 w-3" aria-hidden="true" />
                    )}
                    {copied ? "Copied" : "Copy"}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setLogs([]);
                      setThrottled(false);
                    }}
                    className="inline-flex cursor-pointer items-center gap-1 text-[11px] text-[#d1d5db] hover:text-white"
                  >
                    <Trash2 className="h-3 w-3" aria-hidden="true" />
                    Clear
                  </button>
                </div>
              )}
            </div>

            {throttled && (
              <div className="mb-2 rounded border border-amber-500/40 bg-amber-950/50 px-2 py-1 text-[11px] text-amber-200">
                Telemetry rate limit reached ({MAX_SESSION_LOGS} messages). Reload sandbox to reset.
              </div>
            )}

            {visibleLogs.length === 0 ? (
              <p className="font-mono text-[11px] text-[#9ca3af]">
                {logs.length === 0
                  ? t("store.apps.sandboxListening")
                  : `No ${filter} events captured.`}
              </p>
            ) : (
              <div className="max-h-40 space-y-1 overflow-auto font-mono text-[11px]">
                {visibleLogs.map((entry) => (
                  <div
                    key={entry.id}
                    className={
                      entry.kind === "blocked" || entry.kind === "error"
                        ? "flex items-start gap-1 text-red-300"
                        : entry.kind === "warn"
                          ? "text-amber-300"
                          : "text-[#e5e7eb]"
                    }
                  >
                    {entry.kind === "blocked" && (
                      <ShieldAlert className="mt-0.5 h-3 w-3 shrink-0" aria-hidden="true" />
                    )}
                    <span className="shrink-0 uppercase opacity-70">[{entry.kind}]</span>
                    <span className="break-all">{entry.text}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </>
  );
}
