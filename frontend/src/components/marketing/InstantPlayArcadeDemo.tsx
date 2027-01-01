// [LAYER: UI]
// Zero-dependency instant-play HTML5 Canvas arcade micro-game embedded on /play to boost dwell time and play-to-signup conversion.
import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ArrowRight, Check, Copy, Gamepad2, Play, RotateCcw, Sparkles, Trophy } from "lucide-react";
import { ROUTES } from "@/lib/routes";
import { writeStorageString } from "@/lib/ops-storage-helpers";
import {
  buildAttributedSignupUrl,
  trackSeoConversionClick,
} from "@/lib/seo-attribution";

const BEST_SCORE_KEY = "galx_orbit_catch_best_v1";
const ROUND_SECONDS = 30;
const CANVAS_W = 560;
const CANVAS_H = 260;

interface FallingOrb {
  x: number;
  y: number;
  vy: number;
  r: number;
  kind: "shard" | "bonus" | "hazard";
}

function loadBestScore(): number {
  if (typeof window === "undefined") return 0;
  try {
    const raw = window.localStorage.getItem(BEST_SCORE_KEY);
    const n = raw ? Number.parseInt(raw, 10) : 0;
    return Number.isFinite(n) && n > 0 ? n : 0;
  } catch {
    return 0;
  }
}

function saveBestScore(score: number): void {
  writeStorageString(BEST_SCORE_KEY, String(score));
}

export function InstantPlayArcadeDemo() {
  const [searchParams] = useSearchParams();
  const challengeScoreRaw = Number.parseInt(searchParams.get("challenge") || "", 10);
  const challengeTarget = Number.isFinite(challengeScoreRaw) && challengeScoreRaw > 0 ? challengeScoreRaw : null;

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [phase, setPhase] = useState<"idle" | "playing" | "finished">("idle");
  const [score, setScore] = useState(0);
  const [combo, setCombo] = useState(1);
  const [timeLeft, setTimeLeft] = useState(ROUND_SECONDS);
  const [bestScore, setBestScore] = useState<number>(() => loadBestScore());
  const [challengeCopied, setChallengeCopied] = useState(false);

  const stateRef = useRef({
    paddleX: CANVAS_W / 2,
    paddleW: 86,
    keys: { left: false, right: false },
    orbs: [] as FallingOrb[],
    score: 0,
    combo: 1,
    spawnMs: 0,
    elapsedMs: 0,
    lastTs: 0,
  });

  const backdropGradRef = useRef<CanvasGradient | null>(null);

  const drawFrame = useCallback((ctx: CanvasRenderingContext2D, running: boolean) => {
    const s = stateRef.current;
    // Deep arcade space backdrop (cached gradient — zero per-frame allocation)
    if (!backdropGradRef.current) {
      const grad = ctx.createLinearGradient(0, 0, 0, CANVAS_H);
      grad.addColorStop(0, "#09090b");
      grad.addColorStop(1, "#18181b");
      backdropGradRef.current = grad;
    }
    ctx.fillStyle = backdropGradRef.current;
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

    // Subtle horizon grid
    ctx.strokeStyle = "rgba(99, 102, 241, 0.14)";
    ctx.lineWidth = 1;
    for (let x = 40; x < CANVAS_W; x += 56) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, CANVAS_H);
      ctx.stroke();
    }
    for (let y = 44; y < CANVAS_H; y += 52) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(CANVAS_W, y);
      ctx.stroke();
    }

    // Orbs
    for (const orb of s.orbs) {
      ctx.beginPath();
      ctx.arc(orb.x, orb.y, orb.r, 0, Math.PI * 2);
      if (orb.kind === "shard") {
        ctx.fillStyle = "#6366f1";
      } else if (orb.kind === "bonus") {
        ctx.fillStyle = "#f59e0b";
      } else {
        ctx.fillStyle = "#ef4444";
      }
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = orb.kind === "hazard" ? "#fecaca" : "#ffffff";
      ctx.stroke();
    }

    // Collector paddle
    const px = s.paddleX - s.paddleW / 2;
    const py = CANVAS_H - 28;
    ctx.fillStyle = running ? "#22c55e" : "#6366f1";
    ctx.beginPath();
    ctx.roundRect(px, py, s.paddleW, 12, 6);
    ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,0.65)";
    ctx.fillRect(px + 14, py + 3, s.paddleW - 28, 3);
  }, []);

  const startRun = useCallback(() => {
    stateRef.current = {
      paddleX: CANVAS_W / 2,
      paddleW: 86,
      keys: { left: false, right: false },
      orbs: [],
      score: 0,
      combo: 1,
      spawnMs: 0,
      elapsedMs: 0,
      lastTs: performance.now(),
    };
    setScore(0);
    setCombo(1);
    setTimeLeft(ROUND_SECONDS);
    setPhase("playing");
    trackSeoConversionClick({
      surface: "play_hub_instant_demo",
      campaign: "orbit-catch-start",
      ctaLabel: "Play Instant Demo",
    });
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    if (phase !== "playing") {
      drawFrame(ctx, false);
      return;
    }

    let rafId = 0;

    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "ArrowLeft" || e.key === "a" || e.key === "A") {
        stateRef.current.keys.left = true;
      } else if (e.key === "ArrowRight" || e.key === "d" || e.key === "D") {
        stateRef.current.keys.right = true;
      }
    }

    function onKeyUp(e: KeyboardEvent) {
      if (e.key === "ArrowLeft" || e.key === "a" || e.key === "A") {
        stateRef.current.keys.left = false;
      } else if (e.key === "ArrowRight" || e.key === "d" || e.key === "D") {
        stateRef.current.keys.right = false;
      }
    }

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);

    function step(ts: number) {
      const s = stateRef.current;
      const dtMs = Math.min(48, Math.max(0, ts - s.lastTs));
      s.lastTs = ts;
      s.elapsedMs += dtMs;
      s.spawnMs += dtMs;

      const dtSec = dtMs / 1000;
      const speed = 340;
      if (s.keys.left) s.paddleX -= speed * dtSec;
      if (s.keys.right) s.paddleX += speed * dtSec;
      s.paddleX = Math.max(s.paddleW / 2 + 8, Math.min(CANVAS_W - s.paddleW / 2 - 8, s.paddleX));

      const spawnInterval = Math.max(260, 560 - s.elapsedMs * 0.008);
      if (s.spawnMs >= spawnInterval) {
        s.spawnMs = 0;
        const roll = Math.random();
        const kind: FallingOrb["kind"] = roll < 0.22 ? "hazard" : roll > 0.8 ? "bonus" : "shard";
        s.orbs.push({
          x: 24 + Math.random() * (CANVAS_W - 48),
          y: -12,
          vy: (kind === "bonus" ? 185 : kind === "hazard" ? 170 : 145) + s.elapsedMs * 0.0025,
          r: kind === "bonus" ? 10 : kind === "hazard" ? 9 : 8,
          kind,
        });
      }

      const paddleTop = CANVAS_H - 28;
      const nextOrbs: FallingOrb[] = [];
      let scoreChanged = false;
      for (const orb of s.orbs) {
        orb.y += orb.vy * dtSec;
        const hitY = orb.y + orb.r >= paddleTop && orb.y - orb.r <= paddleTop + 14;
        const hitX = Math.abs(orb.x - s.paddleX) <= s.paddleW / 2 + orb.r;
        if (hitY && hitX) {
          if (orb.kind === "hazard") {
            s.combo = 1;
            s.score = Math.max(0, s.score - 25);
          } else {
            const base = orb.kind === "bonus" ? 30 : 10;
            s.score += base * s.combo;
            s.combo = Math.min(6, s.combo + 1);
          }
          scoreChanged = true;
          continue;
        }
        if (orb.y < CANVAS_H + 18) {
          nextOrbs.push(orb);
        } else if (orb.kind !== "hazard") {
          s.combo = 1;
          scoreChanged = true;
        }
      }
      s.orbs = nextOrbs;

      if (scoreChanged) {
        setScore(s.score);
        setCombo(s.combo);
      }

      const remaining = Math.max(0, Math.ceil((ROUND_SECONDS * 1000 - s.elapsedMs) / 1000));
      setTimeLeft(remaining);

      if (ctx) drawFrame(ctx, true);

      if (s.elapsedMs >= ROUND_SECONDS * 1000) {
        setPhase("finished");
        setBestScore((prev) => {
          const next = Math.max(prev, s.score);
          if (next > prev) saveBestScore(next);
          return next;
        });
        return;
      }

      rafId = window.requestAnimationFrame(step);
    }

    rafId = window.requestAnimationFrame(step);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
    };
  }, [drawFrame, phase]);

  function handlePointerMove(clientX: number) {
    if (phase !== "playing" || !canvasRef.current) return;
    const rect = canvasRef.current.getBoundingClientRect();
    if (rect.width <= 0) return;
    const relX = ((clientX - rect.left) / rect.width) * CANVAS_W;
    const half = stateRef.current.paddleW / 2 + 8;
    stateRef.current.paddleX = Math.max(half, Math.min(CANVAS_W - half, relX));
  }

  const playerSignupHref = buildAttributedSignupUrl({
    intent: "player",
    archetype: "artist",
    theme: "cine-noir",
    plan: "starter",
    returnTo: ROUTES.discoverApps,
    source: "play_instant_demo",
    medium: "player_cta",
    campaign: phase === "finished" ? `orbit-catch-score-${score}` : "orbit-catch-idle",
  });

  async function handleCopyChallengeLink() {
    const target = Math.max(score, bestScore, 50);
    const shareUrl = `https://galx.ai/play?challenge=${target}`;
    try {
      await navigator.clipboard.writeText(`I scored ${target} in GALX Orbit Catch (30s browser arcade)! Beat my score: ${shareUrl}`);
      setChallengeCopied(true);
      window.setTimeout(() => setChallengeCopied(false), 2400);
    } catch {
      // Clipboard unavailable
    }
  }

  return (
    <section
      aria-labelledby="instant-play-demo-heading"
      className="mt-10 rounded-3xl border border-primary/30 bg-card p-6 shadow-sm sm:p-8"
    >
      {challengeTarget !== null && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-primary/35 bg-accent/45 px-4 py-2.5 text-xs">
          <span className="inline-flex items-center gap-1.5 font-semibold text-foreground">
            <Trophy className="h-4 w-4 text-primary" aria-hidden="true" />
            FRIEND CHALLENGE ACTIVE: Beat {challengeTarget.toLocaleString("en-US")} points in 30 seconds!
          </span>
          {phase === "finished" && score > challengeTarget && (
            <span className="rounded-md bg-success/20 px-2 py-0.5 font-mono text-[11px] font-bold text-success">
              CHALLENGE BEATEN!
            </span>
          )}
        </div>
      )}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold uppercase tracking-wider text-primary">
            <Gamepad2 className="h-3.5 w-3.5" aria-hidden="true" />
            LIVE INSTANT PLAY DEMO · ZERO INSTALL · 60 FPS HTML5
          </p>
          <h2 id="instant-play-demo-heading" className="mt-1 text-xl font-bold text-foreground sm:text-2xl">
            Try GALX Orbit Catch right now in your browser
          </h2>
          <p className="mt-1 text-xs text-muted-foreground">
            Move your mouse, drag, or use Left/Right arrows (A/D) to catch indigo &amp; gold shards and dodge red hazards in 30 seconds.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 font-mono text-xs">
          <span className="rounded-lg border border-border bg-background px-3 py-1.5 font-semibold text-foreground">
            SCORE: {score}
          </span>
          <span className="rounded-lg border border-border bg-background px-3 py-1.5 text-primary">
            x{combo}
          </span>
          <span className="rounded-lg border border-border bg-background px-3 py-1.5 text-foreground">
            {timeLeft}s
          </span>
          <span className="inline-flex items-center gap-1 rounded-lg border border-primary/30 bg-accent/40 px-3 py-1.5 text-foreground">
            <Trophy className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
            BEST: {bestScore}
          </span>
        </div>
      </div>

      <div className="relative mt-5 overflow-hidden rounded-2xl border border-border bg-zinc-950">
        <canvas
          ref={canvasRef}
          width={CANVAS_W}
          height={CANVAS_H}
          aria-label="GALX Orbit Catch interactive HTML5 browser game"
          onMouseMove={(e) => handlePointerMove(e.clientX)}
          onTouchMove={(e) => {
            if (e.touches[0]) handlePointerMove(e.touches[0].clientX);
          }}
          className="block h-[220px] w-full cursor-crosshair touch-none sm:h-[260px]"
        />

        {phase === "idle" && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/60 p-4 text-center backdrop-blur-[2px]">
            <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-indigo-300">
              CAPABILITY-SANDBOXED BROWSER PREVIEW
            </p>
            <h3 className="mt-1 text-lg font-bold text-white sm:text-xl">
              30-Second Arcade Sprint — No Download Required
            </h3>
            <button
              type="button"
              onClick={startRun}
              className="mt-4 inline-flex h-11 items-center gap-2 rounded-xl bg-primary px-6 text-xs font-semibold text-primary-foreground shadow-md hover:opacity-90 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Play className="h-4 w-4" aria-hidden="true" />
              Play Orbit Catch Now
            </button>
          </div>
        )}

        {phase === "finished" && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/75 p-5 text-center backdrop-blur-xs">
            <span className="inline-flex items-center gap-1 rounded-full bg-primary/25 px-3 py-1 font-mono text-[11px] font-semibold text-indigo-200">
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              RUN COMPLETE · SCORE {score} {score >= bestScore && score > 0 ? "· NEW PERSONAL BEST!" : ""}
            </span>
            <h3 className="mt-2 text-lg font-bold text-white sm:text-xl">
              Ready for full indie HTML5, WASM &amp; Three.js games?
            </h3>
            <p className="mt-1 max-w-md text-xs text-zinc-300">
              Sign up free to unlock playable indie games across GALX—or publish your own browser builds with 0%–2% direct fees.
            </p>
            <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
              <Link
                to={playerSignupHref}
                onClick={() =>
                  trackSeoConversionClick({
                    surface: "play_instant_demo_finish",
                    campaign: `orbit-catch-score-${score}`,
                    ctaLabel: "Sign Up Free to Play More",
                    archetype: "artist",
                    plan: "starter",
                  })
                }
                className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-primary px-5 text-xs font-semibold text-primary-foreground shadow-xs hover:opacity-90"
              >
                Sign Up Free to Play &amp; Publish
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
              <button
                type="button"
                onClick={startRun}
                className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-white/25 bg-white/10 px-4 text-xs font-semibold text-white hover:bg-white/20 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                Play Again
              </button>
              <button
                type="button"
                onClick={handleCopyChallengeLink}
                className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-indigo-400/50 bg-indigo-500/20 px-4 text-xs font-semibold text-indigo-100 hover:bg-indigo-500/35 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {challengeCopied ? (
                  <>
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    Challenge Link Copied!
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    Challenge a Friend
                  </>
                )}
              </button>
              <Link
                to={ROUTES.discoverApps}
                className="inline-flex h-10 items-center rounded-xl border border-white/20 px-3.5 text-xs font-medium text-zinc-200 hover:bg-white/10"
              >
                Browse Live Directory
              </Link>
            </div>
          </div>
        )}
      </div>

      {/* Keyboard touch helper buttons for mobile/a11y players */}
      {phase === "playing" && (
        <div className="mt-3 flex items-center justify-between gap-2 text-xs text-muted-foreground">
          <span>Indigo = +10 · Gold = +30 · Red = -25 &amp; resets combo</span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onMouseDown={() => { stateRef.current.keys.left = true; }}
              onMouseUp={() => { stateRef.current.keys.left = false; }}
              onMouseLeave={() => { stateRef.current.keys.left = false; }}
              onTouchStart={() => { stateRef.current.keys.left = true; }}
              onTouchEnd={() => { stateRef.current.keys.left = false; }}
              aria-label="Move collector left"
              className="rounded-lg border border-border bg-background px-3 py-1 font-mono font-semibold text-foreground hover:bg-muted cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              ← Left
            </button>
            <button
              type="button"
              onMouseDown={() => { stateRef.current.keys.right = true; }}
              onMouseUp={() => { stateRef.current.keys.right = false; }}
              onMouseLeave={() => { stateRef.current.keys.right = false; }}
              onTouchStart={() => { stateRef.current.keys.right = true; }}
              onTouchEnd={() => { stateRef.current.keys.right = false; }}
              aria-label="Move collector right"
              className="rounded-lg border border-border bg-background px-3 py-1 font-mono font-semibold text-foreground hover:bg-muted cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              Right →
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
