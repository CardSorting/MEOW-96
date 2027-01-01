// [LAYER: UI]
// Zero-dependency TCG Holo-Deck Speedrun memory-match browser game embedded on /play & /play/strategy-tcg-games with viral emoji-grid challenge sharing.
import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Check, Copy, Layers, RotateCcw, Sparkles, Timer, Trophy } from "lucide-react";
import { ROUTES } from "@/lib/routes";
import { utcDailySeed as dailySeed } from "@/lib/ops-storage-helpers";
import {
  buildAttributedSignupUrl,
  trackSeoConversionClick,
} from "@/lib/seo-attribution";

const BEST_TIME_KEY = "galx_holo_deck_best_sec_v1";

interface HoloCard {
  uid: number;
  pairId: string;
  symbol: string;
  label: string;
  accent: string;
}

const PAIRS = [
  { pairId: "dragon", symbol: "🔥", label: "Holo Wyrm", accent: "#ef4444" },
  { pairId: "prism", symbol: "💎", label: "Prism Shard", accent: "#6366f1" },
  { pairId: "volt", symbol: "⚡", label: "Volt Spark", accent: "#f59e0b" },
  { pairId: "nova", symbol: "🌌", label: "Void Nova", accent: "#a855f7" },
  { pairId: "leaf", symbol: "🌿", label: "Forest Relic", accent: "#10b981" },
  { pairId: "crown", symbol: "👑", label: "Apex Crown", accent: "#eab308" },
] as const;

function buildDeck(seed: number): HoloCard[] {
  const base: HoloCard[] = [];
  let uid = 0;
  for (const p of PAIRS) {
    base.push({ uid: uid++, ...p });
    base.push({ uid: uid++, ...p });
  }
  let state = seed >>> 0;
  for (let i = base.length - 1; i > 0; i--) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    const j = state % (i + 1);
    const tmp = base[i];
    base[i] = base[j];
    base[j] = tmp;
  }
  return base;
}

function loadBestTime(): number | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(BEST_TIME_KEY);
    const n = raw ? Number.parseFloat(raw) : Number.NaN;
    return Number.isFinite(n) && n > 0 ? n : null;
  } catch {
    return null;
  }
}

function saveBestTime(sec: number): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(BEST_TIME_KEY, sec.toFixed(1));
  } catch {
    // ignore storage errors
  }
}

export function NeonMatchMemoryDemo() {
  const [deckOffset, setDeckOffset] = useState(0);
  const seed = useMemo(() => dailySeed() + deckOffset * 131, [deckOffset]);
  const [cards, setCards] = useState<HoloCard[]>(() => buildDeck(dailySeed()));
  const [flipped, setFlipped] = useState<number[]>([]);
  const [matched, setMatched] = useState<Record<string, boolean>>({});
  const [turns, setTurns] = useState(0);
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [bestSec, setBestSec] = useState<number | null>(() => loadBestTime());
  const [copied, setCopied] = useState(false);

  const totalMatched = Object.keys(matched).length;
  const solved = totalMatched === PAIRS.length;

  useEffect(() => {
    if (!startedAt || solved) return;
    const id = window.setInterval(() => {
      setElapsedSec((Date.now() - startedAt) / 1000);
    }, 100);
    return () => window.clearInterval(id);
  }, [startedAt, solved]);

  function handleCardClick(idx: number) {
    const card = cards[idx];
    if (!card || solved || matched[card.pairId] || flipped.includes(idx) || flipped.length >= 2) {
      return;
    }
    const now = Date.now();
    if (startedAt === null) {
      setStartedAt(now);
    }
    const nextFlipped = [...flipped, idx];
    setFlipped(nextFlipped);

    if (nextFlipped.length === 2) {
      const [aIdx, bIdx] = nextFlipped;
      const a = cards[aIdx];
      const b = cards[bIdx];
      setTurns((t) => t + 1);
      if (a.pairId === b.pairId) {
        const nextMatched = { ...matched, [a.pairId]: true };
        setMatched(nextMatched);
        setFlipped([]);
        if (Object.keys(nextMatched).length === PAIRS.length) {
          const finalSec = startedAt ? (now - startedAt) / 1000 : 0.5;
          setElapsedSec(finalSec);
          setBestSec((prev) => {
            const nextBest = prev === null ? finalSec : Math.min(prev, finalSec);
            if (prev === null || nextBest < prev) saveBestTime(nextBest);
            return nextBest;
          });
          trackSeoConversionClick({
            surface: "play_holo_deck_solve",
            campaign: `holo-deck-${Math.round(finalSec)}s`,
            ctaLabel: "Cleared Holo-Deck Blitz",
          });
        }
      } else {
        window.setTimeout(() => setFlipped([]), 520);
      }
    }
  }

  function resetDeck(nextSeed = false) {
    const offset = nextSeed ? deckOffset + 1 : deckOffset;
    if (nextSeed) setDeckOffset(offset);
    setCards(buildDeck(dailySeed() + offset * 131));
    setFlipped([]);
    setMatched({});
    setTurns(0);
    setStartedAt(null);
    setElapsedSec(0);
    setCopied(false);
  }

  async function handleShareResult() {
    const text = `GALX Holo-Deck Blitz #${seed}\n🃏 Cleared 6 holo pairs in ${elapsedSec.toFixed(1)}s (${turns} turns)!\n🔥💎⚡🌌🌿👑\nBeat my time: https://galx.ai/play/strategy-tcg-games`;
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
    source: "play_holo_deck",
    medium: "player_cta",
    campaign: solved ? `holo-deck-${Math.round(elapsedSec)}s` : "holo-deck-active",
  });

  return (
    <section
      aria-labelledby="holo-deck-heading"
      className="mt-10 rounded-3xl border border-primary/30 bg-card p-6 shadow-sm sm:p-8"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold uppercase tracking-wider text-primary">
            <Layers className="h-3.5 w-3.5" aria-hidden="true" />
            TCG SPEEDRUN · DAILY DECK · ZERO INSTALL
          </p>
          <h2 id="holo-deck-heading" className="mt-1 text-xl font-bold text-foreground sm:text-2xl">
            GALX Holo-Deck Blitz — Match all 6 rare pairs
          </h2>
          <p className="mt-1 text-xs text-muted-foreground">
            Flip two holo cards at a time to clear the daily 12-card deck as fast as possible, then challenge friends with your share grid.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 font-mono text-xs">
          <span className="inline-flex items-center gap-1 rounded-lg border border-border bg-background px-3 py-1.5 font-semibold text-foreground">
            <Timer className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
            {elapsedSec.toFixed(1)}s
          </span>
          <span className="rounded-lg border border-border bg-background px-3 py-1.5 text-foreground">
            TURNS: {turns}
          </span>
          {bestSec !== null && (
            <span className="inline-flex items-center gap-1 rounded-lg border border-primary/30 bg-accent/40 px-3 py-1.5 text-foreground">
              <Trophy className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
              BEST: {bestSec.toFixed(1)}s
            </span>
          )}
        </div>
      </div>

      <div
        role="group"
        aria-label="12-card Holo-Deck Blitz matching board"
        className="mt-5 grid grid-cols-3 gap-2.5 sm:grid-cols-6"
      >
        {cards.map((card, idx) => {
          const revealed = Boolean(matched[card.pairId]) || flipped.includes(idx);
          const isMatched = Boolean(matched[card.pairId]);
          return (
            <button
              key={card.uid}
              type="button"
              onClick={() => handleCardClick(idx)}
              aria-label={revealed ? `${card.label} revealed` : `Face-down holo card ${idx + 1}`}
              aria-pressed={revealed}
              className={`flex h-24 flex-col items-center justify-center rounded-2xl border p-2 text-center transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                isMatched
                  ? "border-success/50 bg-success/10 text-foreground"
                  : revealed
                    ? "border-primary bg-accent/45 text-foreground shadow-sm"
                    : "border-zinc-700 bg-zinc-950 text-indigo-300 hover:border-indigo-400"
              }`}
            >
              {revealed ? (
                <>
                  <span className="text-2xl" aria-hidden="true">{card.symbol}</span>
                  <span className="mt-1 font-mono text-[10px] font-semibold">{card.label}</span>
                </>
              ) : (
                <>
                  <span className="font-mono text-xs font-bold tracking-widest text-indigo-300">GALX</span>
                  <span className="mt-1 font-mono text-[9px] uppercase text-zinc-400">HOLO</span>
                </>
              )}
            </button>
          );
        })}
      </div>

      {solved && (
        <div className="mt-5 rounded-2xl border border-primary/35 bg-accent/35 p-4">
          <p className="inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold uppercase text-primary">
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            DECK CLEARED IN {elapsedSec.toFixed(1)}s ({turns} TURNS)!
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            Sign up free to play indie strategy &amp; deckbuilder browser games on GALX, or launch your own TCG shop ($195 for 10,000 cards) at 0%–2% direct fees.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Link
              to={signupHref}
              onClick={() =>
                trackSeoConversionClick({
                  surface: "play_holo_deck_win",
                  campaign: `holo-deck-${Math.round(elapsedSec)}s`,
                  ctaLabel: "Sign Up Free to Play & Collect",
                  archetype: "artist",
                  plan: "starter",
                })
              }
              className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-primary px-4 text-xs font-semibold text-primary-foreground shadow-xs hover:opacity-90"
            >
              Sign Up Free to Play &amp; Collect
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
            <button
              type="button"
              onClick={handleShareResult}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-border bg-background px-3.5 text-xs font-semibold text-foreground hover:bg-muted cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {copied ? (
                <>
                  <Check className="h-3.5 w-3.5 text-success" aria-hidden="true" />
                  Share Grid Copied!
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                  Share Score &amp; Challenge Friends
                </>
              )}
            </button>
          </div>
        </div>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => resetDeck(false)}
          className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-background px-3 text-xs font-medium text-foreground hover:bg-muted cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
          Replay Daily Deck
        </button>
        <button
          type="button"
          onClick={() => resetDeck(true)}
          className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-background px-3 text-xs font-medium text-foreground hover:bg-muted cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          Shuffle New Deck →
        </button>
      </div>
    </section>
  );
}
