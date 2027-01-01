// [LAYER: UI]
// Zero-dependency daily browser logic puzzle (GALX Grid Pulse) embedded on /play & /play/puzzle-logic-browser-games to drive dwell time, shareable challenges, and player signups.
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Check, Copy, Puzzle, RotateCcw, Sparkles, Trophy } from "lucide-react";
import { ROUTES } from "@/lib/routes";
import { utcDailySeed as todaySeed, writeStorageString } from "@/lib/ops-storage-helpers";
import {
  buildAttributedSignupUrl,
  trackSeoConversionClick,
} from "@/lib/seo-attribution";

const STREAK_KEY = "galx_grid_pulse_wins_v1";
const GRID_SIZE = 4;

function toggleCells(board: boolean[], idx: number): boolean[] {
  const next = [...board];
  const r = Math.floor(idx / GRID_SIZE);
  const c = idx % GRID_SIZE;
  const coords = [
    [r, c],
    [r - 1, c],
    [r + 1, c],
    [r, c - 1],
    [r, c + 1],
  ];
  for (const [nr, nc] of coords) {
    if (nr >= 0 && nr < GRID_SIZE && nc >= 0 && nc < GRID_SIZE) {
      const i = nr * GRID_SIZE + nc;
      next[i] = !next[i];
    }
  }
  return next;
}

function generateSolvableBoard(seed: number): boolean[] {
  // Start solved (all lit = true) and apply 5 deterministic reverse moves so every daily board is 100% solvable in <= 5 moves.
  let board = Array<boolean>(GRID_SIZE * GRID_SIZE).fill(true);
  let state = seed >>> 0;
  for (let step = 0; step < 5; step++) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    const idx = state % (GRID_SIZE * GRID_SIZE);
    board = toggleCells(board, idx);
  }
  if (board.every(Boolean)) {
    board = toggleCells(board, 5);
  }
  return board;
}

function loadWins(): number {
  if (typeof window === "undefined") return 0;
  try {
    const n = Number.parseInt(window.localStorage.getItem(STREAK_KEY) || "0", 10);
    return Number.isFinite(n) && n > 0 ? n : 0;
  } catch {
    return 0;
  }
}

function saveWins(n: number): void {
  writeStorageString(STREAK_KEY, String(n));
}

export function GridPulsePuzzleDemo({ compact = false }: { compact?: boolean }) {
  const [seedOffset, setSeedOffset] = useState(0);
  const activeSeed = useMemo(() => todaySeed() + seedOffset * 97, [seedOffset]);
  const [board, setBoard] = useState<boolean[]>(() => generateSolvableBoard(todaySeed()));
  const [moves, setMoves] = useState(0);
  const [wins, setWins] = useState<number>(() => loadWins());
  const [copied, setCopied] = useState(false);

  const solved = board.every(Boolean);

  function handleTileClick(idx: number) {
    if (solved) return;
    const next = toggleCells(board, idx);
    setBoard(next);
    setMoves((m) => m + 1);
    if (next.every(Boolean)) {
      setWins((prev) => {
        const updated = prev + 1;
        saveWins(updated);
        return updated;
      });
      trackSeoConversionClick({
        surface: "play_grid_pulse_solve",
        campaign: `grid-pulse-moves-${moves + 1}`,
        ctaLabel: "Solved Daily Grid Pulse",
      });
    }
  }

  function handleReset(nextBoard = false) {
    const offset = nextBoard ? seedOffset + 1 : seedOffset;
    if (nextBoard) setSeedOffset(offset);
    setBoard(generateSolvableBoard(todaySeed() + offset * 97));
    setMoves(0);
    setCopied(false);
  }

  async function handleShareChallenge() {
    const url = `https://galx.ai/play/puzzle-logic-browser-games?moves=${moves}`;
    const text = `I lit up all 16 tiles in GALX Grid Pulse in ${moves} moves! Can you beat it? ${url}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2400);
    } catch {
      // Clipboard unavailable
    }
  }

  const signupHref = buildAttributedSignupUrl({
    intent: "player",
    archetype: "artist",
    theme: "cine-noir",
    plan: "starter",
    returnTo: ROUTES.discoverApps,
    source: "play_grid_pulse",
    medium: "player_cta",
    campaign: solved ? `grid-pulse-solved-${moves}` : "grid-pulse-active",
  });

  return (
    <section
      aria-labelledby="grid-pulse-heading"
      className={compact ? "rounded-2xl border border-primary/30 bg-card p-5 shadow-xs" : "mt-10 rounded-3xl border border-primary/30 bg-card p-6 shadow-sm sm:p-8"}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold uppercase tracking-wider text-primary">
            <Puzzle className="h-3.5 w-3.5" aria-hidden="true" />
            DAILY LOGIC PUZZLE · INSTANT PLAY · ZERO ADS
          </p>
          <h2 id="grid-pulse-heading" className="mt-1 text-xl font-bold text-foreground sm:text-2xl">
            GALX Grid Pulse — Light up all 16 tiles
          </h2>
          <p className="mt-1 text-xs text-muted-foreground">
            Click any tile to flip it and its 4 neighbors. Every daily puzzle is guaranteed solvable in 5 moves or fewer.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 font-mono text-xs">
          <span className="rounded-lg border border-border bg-background px-3 py-1.5 font-semibold text-foreground">
            MOVES: {moves}
          </span>
          <span className="inline-flex items-center gap-1 rounded-lg border border-primary/30 bg-accent/40 px-3 py-1.5 text-foreground">
            <Trophy className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
            SOLVED: {wins}
          </span>
          <span className="rounded-lg border border-border bg-background px-2.5 py-1.5 text-[10px] text-muted-foreground">
            #{activeSeed}
          </span>
        </div>
      </div>

      <div className="mt-5 grid gap-6 md:grid-cols-[auto_1fr] md:items-center">
        <div
          role="group"
          aria-label="4 by 4 Grid Pulse logic puzzle board"
          className="mx-auto grid w-full max-w-[260px] grid-cols-4 gap-2 rounded-2xl border border-border bg-zinc-950 p-3"
        >
          {board.map((lit, idx) => (
            <button
              key={idx}
              type="button"
              onClick={() => handleTileClick(idx)}
              aria-label={`Row ${Math.floor(idx / GRID_SIZE) + 1} column ${(idx % GRID_SIZE) + 1}, ${lit ? "lit" : "dark"}`}
              aria-pressed={lit}
              className={`h-12 w-full rounded-xl border text-xs font-mono font-bold transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                lit
                  ? "border-indigo-300/60 bg-indigo-500 text-white shadow-[0_0_14px_rgba(99,102,241,0.55)]"
                  : "border-zinc-700 bg-zinc-900 text-zinc-500 hover:border-zinc-500"
              }`}
            >
              {lit ? "●" : "○"}
            </button>
          ))}
        </div>

        <div className="space-y-4">
          {solved ? (
            <div className="rounded-2xl border border-primary/35 bg-accent/35 p-4">
              <p className="inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold uppercase text-primary">
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                PUZZLE CLEARED IN {moves} {moves === 1 ? "MOVE" : "MOVES"}!
              </p>
              <h3 className="mt-1 text-base font-bold text-foreground">
                Ready for 100+ ad-free indie browser games &amp; puzzles?
              </h3>
              <p className="mt-1 text-xs text-muted-foreground">
                Sign up free to play full indie browser builds, follow creators, or publish your own HTML5/WASM game at 0%–2% direct fees.
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <Link
                  to={signupHref}
                  onClick={() =>
                    trackSeoConversionClick({
                      surface: "play_grid_pulse_win",
                      campaign: `grid-pulse-moves-${moves}`,
                      ctaLabel: "Sign Up Free to Play More",
                      archetype: "artist",
                      plan: "starter",
                    })
                  }
                  className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-primary px-4 text-xs font-semibold text-primary-foreground shadow-xs hover:opacity-90"
                >
                  Sign Up Free to Play &amp; Publish
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
                <button
                  type="button"
                  onClick={handleShareChallenge}
                  className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-border bg-background px-3.5 text-xs font-semibold text-foreground hover:bg-muted cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {copied ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-success" aria-hidden="true" />
                      Challenge Copied
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                      Challenge a Friend
                    </>
                  )}
                </button>
              </div>
            </div>
          ) : (
            <div className="rounded-2xl border border-border bg-background-lighter p-4 text-xs text-muted-foreground">
              <p className="font-semibold text-foreground">How GALX runs indie puzzle &amp; arcade games</p>
              <p className="mt-1 leading-relaxed">
                Every playable micro-app on GALX executes inside a capability-scoped CSP sandbox directly in your browser—zero app-store installs, zero ad trackers, and 98%–100% direct revenue for indie creators.
              </p>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => handleReset(false)}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-background px-3 text-xs font-medium text-foreground hover:bg-muted cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              Reset Board
            </button>
            <button
              type="button"
              onClick={() => handleReset(true)}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-background px-3 text-xs font-medium text-foreground hover:bg-muted cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              Next Puzzle →
            </button>
            <Link
              to={ROUTES.discoverApps}
              className="inline-flex h-9 items-center gap-1 rounded-lg bg-accent px-3 text-xs font-semibold text-accent-foreground hover:opacity-90"
            >
              Browse All Live Games →
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
