// [LAYER: UI]
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
} from "react";
import { onCacheInvalidation } from "@/api/cache-bus";
import {
  computeNextTrackIndex,
  computePrevTrackAction,
  resolveMediaAssetUrl,
  type QueueTrackItem,
  type RepeatMode,
} from "./music-helpers";
import type {
  MusicPlayerContextValue,
  MusicPlayerLiveBridge,
} from "./music-player-store";
import {
  clearMediaSessionHandlers,
  createProgressStore,
  INITIAL_QUEUE_STATE,
  queueReducer,
} from "./music-queue-reducer";
import { useListenerLibrary } from "./use-listener-library";

const loadMediaApi = () => import("@/api/media");

export function MusicPlayerEngine({
  onState,
}: {
  onState: (bridge: MusicPlayerLiveBridge) => void;
}) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const manifestCacheRef = useRef<Map<string, { url: string; fetchedAt: number }>>(new Map());
  const lastProgressSavedRef = useRef<number>(0);
  const progressStoreRef = useRef<ReturnType<typeof createProgressStore> | null>(null);
  if (!progressStoreRef.current) {
    progressStoreRef.current = createProgressStore();
  }
  const progressStore = progressStoreRef.current;

  const [queueState, dispatchQueue] = useReducer(queueReducer, INITIAL_QUEUE_STATE);
  const { queue, currentIndex, shuffle, autoPlayNonce } = queueState;
  const [history, setHistory] = useState<QueueTrackItem[]>([]);
  const [playing, setPlaying] = useState(false);
  const [buffering, setBuffering] = useState(false);
  const [mediaDur, setMediaDur] = useState(0);
  const [volume, setVolumeState] = useState(0.9);
  const [muted, setMuted] = useState(false);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [repeat, setRepeat] = useState<RepeatMode>("off");
  const [previewEnded, setPreviewEnded] = useState(false);
  const [queueOpen, setQueueOpen] = useState(false);
  const [activeSigned, setActiveSigned] = useState<{ trackKey: string; url: string } | null>(null);

  const library = useListenerLibrary();
  const ensureEngineLoaded = useCallback(() => undefined, []);

  useEffect(() => {
    const clearManifests = () => {
      manifestCacheRef.current.clear();
      setActiveSigned(null);
    };
    const handleSessionReset = () => {
      clearManifests();
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current.removeAttribute("src");
        audioRef.current.load();
      }
      dispatchQueue({ type: "CLEAR" });
      setPlaying(false);
      setBuffering(false);
      setHistory([]);
      setPreviewEnded(false);
      setQueueOpen(false);
      progressStore.set(0);
    };
    const offSession = onCacheInvalidation("session", handleSessionReset);
    const offMedia = onCacheInvalidation("media", clearManifests);
    return () => {
      offSession();
      offMedia();
    };
  }, [progressStore]);

  const currentTrack = currentIndex >= 0 && currentIndex < queue.length ? queue[currentIndex] : null;
  const currentTrackKey = currentTrack ? `${currentTrack.slug}:${currentTrack.mediaId}` : "";

  const duration = useMemo(() => {
    if (!currentTrack) return 0;
    if (currentTrack.unlocked && currentTrack.durationSecs > 0) return currentTrack.durationSecs;
    if (!currentTrack.unlocked && currentTrack.previewDurationSecs > 0) {
      return currentTrack.previewDurationSecs;
    }
    if (mediaDur > 0) return mediaDur;
    return currentTrack.durationSecs || 0;
  }, [currentTrack, mediaDur]);

  // Resolve signed stream URL for unlocked tracks (with 12-min safety-margin LRU cache)
  useEffect(() => {
    if (!currentTrack) {
      setActiveSigned(null);
      return;
    }
    if (!currentTrack.unlocked) {
      setActiveSigned(null);
      return;
    }
    const direct = currentTrack.streamUrl;
    const needsManifest = Boolean(
      currentTrack.mediaId &&
        (!direct ||
          (direct.includes("/cdn/media/") &&
            !direct.includes("st=") &&
            !direct.includes("token="))),
    );
    if (!needsManifest) {
      setActiveSigned(direct ? { trackKey: currentTrackKey, url: direct } : null);
      return;
    }
    const cacheKey = `${currentTrack.slug}:${currentTrack.mediaId}:${currentTrack.useMerchantAuth ? "m" : "p"}`;
    const cached = manifestCacheRef.current.get(cacheKey);
    if (cached && Date.now() - cached.fetchedAt < 12 * 60 * 1000) {
      manifestCacheRef.current.delete(cacheKey);
      manifestCacheRef.current.set(cacheKey, cached);
      setActiveSigned({ trackKey: currentTrackKey, url: cached.url });
      return;
    }
    manifestCacheRef.current.delete(cacheKey);
    setActiveSigned(null);
    let active = true;
    setBuffering(true);
    void loadMediaApi()
      .then(({ getMediaManifest }) =>
        getMediaManifest(
          currentTrack.slug,
          currentTrack.mediaId,
          Boolean(currentTrack.useMerchantAuth),
        ),
      )
      .then((res) => {
        if (!active) return;
        if (res.streamUrl) {
          if (manifestCacheRef.current.has(cacheKey)) {
            manifestCacheRef.current.delete(cacheKey);
          } else if (manifestCacheRef.current.size >= 128) {
            const oldestKey = manifestCacheRef.current.keys().next().value;
            if (oldestKey !== undefined) manifestCacheRef.current.delete(oldestKey);
          }
          manifestCacheRef.current.set(cacheKey, { url: res.streamUrl, fetchedAt: Date.now() });
          setActiveSigned({ trackKey: currentTrackKey, url: res.streamUrl });
        } else {
          setActiveSigned(null);
        }
      })
      .catch(() => {
        if (active) setActiveSigned(null);
      })
      .finally(() => {
        if (active) setBuffering(false);
      });
    return () => {
      active = false;
    };
  }, [currentTrack, currentTrackKey]);

  const activeSrc = useMemo(() => {
    if (!currentTrack) return "";
    if (currentTrack.unlocked) {
      const direct = currentTrack.streamUrl;
      const needsManifest = Boolean(
        currentTrack.mediaId &&
          (!direct ||
            (direct.includes("/cdn/media/") &&
              !direct.includes("st=") &&
              !direct.includes("token="))),
      );
      const signed = activeSigned?.trackKey === currentTrackKey ? activeSigned.url : "";
      if (needsManifest && !signed) return "";
      return resolveMediaAssetUrl(signed || direct || currentTrack.previewUrl);
    }
    return resolveMediaAssetUrl(currentTrack.previewUrl);
  }, [currentTrack, currentTrackKey, activeSigned]);

  // Sync volume, mute, playbackRate to audio element
  useEffect(() => {
    const el = audioRef.current;
    if (!el) return;
    el.volume = muted ? 0 : volume;
    el.muted = muted;
    el.playbackRate = playbackRate;
  }, [volume, muted, playbackRate, activeSrc]);

  // Auto-play when source becomes ready after a user play action
  useEffect(() => {
    const el = audioRef.current;
    if (!el || !activeSrc || autoPlayNonce === 0) return;
    setPreviewEnded(false);
    progressStore.set(0);
    el.currentTime = 0;
    void el.play().catch(() => {
      setPlaying(false);
    });
  }, [activeSrc, autoPlayNonce, progressStore]);

  const recordHistory = useCallback((track: QueueTrackItem | null) => {
    if (!track) return;
    setHistory((prev) => [track, ...prev.filter((t) => t.mediaId !== track.mediaId)].slice(0, 30));
  }, []);

  const persistProgress = useCallback(
    (pos: number, dur: number, completed = false) => {
      if (!currentTrack || !currentTrack.unlocked || dur <= 0) return;
      const now = Date.now();
      if (!completed && now - lastProgressSavedRef.current < 5000) return;
      lastProgressSavedRef.current = now;
      const pct = Math.min(100, Math.max(0, Math.round((pos / dur) * 100)));
      const { slug, mediaId } = currentTrack;
      void loadMediaApi()
        .then(({ saveMediaProgress }) =>
          saveMediaProgress(slug, mediaId, {
            positionSecs: pos,
            percent: pct,
            completed,
          }),
        )
        .catch(() => undefined);
    },
    [currentTrack],
  );

  const playQueue = useCallback(
    (tracks: QueueTrackItem[], startIndex = 0, startShuffled = false) => {
      if (tracks.length === 0) return;
      const clamped = Math.max(0, Math.min(tracks.length - 1, startIndex));
      dispatchQueue({ type: "PLAY_QUEUE", tracks, startIndex: clamped, startShuffled });
      recordHistory(tracks[clamped]);
      setPreviewEnded(false);
    },
    [recordHistory],
  );

  const playTrack = useCallback(
    (track: QueueTrackItem, contextQueue?: QueueTrackItem[], startIndex?: number) => {
      if (currentTrack?.mediaId === track.mediaId && currentTrack?.slug === track.slug) {
        const el = audioRef.current;
        if (el) {
          if (el.paused) void el.play().catch(() => undefined);
          else el.pause();
        }
        return;
      }
      if (contextQueue && contextQueue.length > 0) {
        const idx =
          startIndex !== undefined
            ? startIndex
            : Math.max(
                0,
                contextQueue.findIndex((t) => t.mediaId === track.mediaId),
              );
        playQueue(contextQueue, idx, false);
      } else {
        playQueue([track], 0, false);
      }
    },
    [currentTrack, playQueue],
  );

  const enqueueNext = useCallback((track: QueueTrackItem) => {
    dispatchQueue({ type: "ENQUEUE_NEXT", track });
  }, []);

  const enqueueEnd = useCallback((track: QueueTrackItem) => {
    dispatchQueue({ type: "ENQUEUE_END", track });
  }, []);

  const removeFromQueue = useCallback(
    (index: number) => {
      if (index === 0 && queue.length === 1) {
        setPlaying(false);
      }
      dispatchQueue({ type: "REMOVE", index });
    },
    [queue.length],
  );

  const moveQueueItem = useCallback((fromIndex: number, toIndex: number) => {
    dispatchQueue({ type: "MOVE", fromIndex, toIndex });
  }, []);

  const clearQueue = useCallback(() => {
    if (audioRef.current) {
      audioRef.current.pause();
    }
    dispatchQueue({ type: "CLEAR" });
    setPlaying(false);
    progressStore.set(0);
    setPreviewEnded(false);
  }, [progressStore]);

  const togglePlayPause = useCallback(() => {
    const el = audioRef.current;
    if (!el || !activeSrc) return;
    if (el.paused) {
      setPreviewEnded(false);
      void el.play().catch(() => undefined);
    } else {
      el.pause();
    }
  }, [activeSrc]);

  const jumpToIndex = useCallback(
    (index: number) => {
      if (index < 0 || index >= queue.length) return;
      dispatchQueue({ type: "JUMP", index });
      recordHistory(queue[index]);
      setPreviewEnded(false);
    },
    [queue, recordHistory],
  );

  const nextTrack = useCallback(() => {
    const nextIdx = computeNextTrackIndex(currentIndex, queue.length, repeat);
    if (nextIdx === null) {
      setPlaying(false);
      return;
    }
    if (nextIdx === currentIndex && audioRef.current) {
      audioRef.current.currentTime = 0;
      progressStore.set(0);
      setPreviewEnded(false);
      void audioRef.current.play().catch(() => undefined);
      return;
    }
    jumpToIndex(nextIdx);
  }, [currentIndex, queue.length, repeat, jumpToIndex, progressStore]);

  const prevTrack = useCallback(() => {
    const liveTime = audioRef.current?.currentTime ?? 0;
    const decision = computePrevTrackAction(currentIndex, queue.length, liveTime, repeat);
    if (decision.action === "restart" && audioRef.current) {
      audioRef.current.currentTime = 0;
      progressStore.set(0);
      setPreviewEnded(false);
      return;
    }
    if (decision.action === "jump") {
      jumpToIndex(decision.index);
    }
  }, [currentIndex, queue.length, repeat, jumpToIndex, progressStore]);

  const seekTo = useCallback(
    (secs: number) => {
      const el = audioRef.current;
      if (!el || duration <= 0) return;
      const clamped = Math.max(0, Math.min(duration, secs));
      el.currentTime = clamped;
      progressStore.set(clamped);
      setPreviewEnded(false);
    },
    [duration, progressStore],
  );

  const setVolume = useCallback((vol: number) => {
    const clamped = Math.max(0, Math.min(1, vol));
    setVolumeState(clamped);
    if (clamped > 0) setMuted(false);
  }, []);

  const toggleMute = useCallback(() => setMuted((m) => !m), []);

  const cyclePlaybackRate = useCallback(() => {
    setPlaybackRate((r) => (r === 1 ? 1.25 : r === 1.25 ? 1.5 : 1));
  }, []);

  const toggleShuffle = useCallback(() => {
    dispatchQueue({ type: "TOGGLE_SHUFFLE" });
  }, []);

  const cycleRepeat = useCallback(() => {
    setRepeat((r) => (r === "off" ? "all" : r === "all" ? "one" : "off"));
  }, []);

  const dismissPlayer = useCallback(() => {
    clearQueue();
    setQueueOpen(false);
  }, [clearQueue]);

  // Media Session API for OS lock-screen & Bluetooth/AirPods hardware controls
  useEffect(() => {
    if (typeof navigator === "undefined" || !("mediaSession" in navigator)) return;
    if (!currentTrack) {
      navigator.mediaSession.metadata = null;
      navigator.mediaSession.playbackState = "none";
      clearMediaSessionHandlers();
      return;
    }
    const artworkUrl = resolveMediaAssetUrl(currentTrack.coverUrl);
    if (typeof MediaMetadata !== "undefined") {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: currentTrack.title,
        artist: currentTrack.artist || currentTrack.slug,
        album: currentTrack.album || "",
        artwork: artworkUrl ? [{ src: artworkUrl, sizes: "512x512", type: "image/jpeg" }] : [],
      });
    }
    navigator.mediaSession.playbackState = playing ? "playing" : "paused";
    try {
      navigator.mediaSession.setActionHandler("play", () => {
        const el = audioRef.current;
        if (el && el.paused && activeSrc) {
          setPreviewEnded(false);
          void el.play().catch(() => undefined);
        }
      });
      navigator.mediaSession.setActionHandler("pause", () => {
        const el = audioRef.current;
        if (el && !el.paused) {
          el.pause();
        }
      });
      navigator.mediaSession.setActionHandler("nexttrack", () => nextTrack());
      navigator.mediaSession.setActionHandler("previoustrack", () => prevTrack());
      navigator.mediaSession.setActionHandler("seekto", (details) => {
        if (typeof details.seekTime === "number") seekTo(details.seekTime);
      });
    } catch {
      // Some browsers don't support all MediaSession action handlers
    }
    return () => {
      clearMediaSessionHandlers();
    };
  }, [currentTrack, playing, activeSrc, nextTrack, prevTrack, seekTo]);

  // Global keyboard shortcuts when a track is loaded (respecting form inputs)
  useEffect(() => {
    if (!currentTrack) return;
    function onKeyDown(e: KeyboardEvent) {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.tagName === "BUTTON" ||
          target.tagName === "A" ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.code === "Space") {
        e.preventDefault();
        togglePlayPause();
      } else if (e.shiftKey && e.key === "ArrowRight") {
        e.preventDefault();
        nextTrack();
      } else if (e.shiftKey && e.key === "ArrowLeft") {
        e.preventDefault();
        prevTrack();
      } else if (e.key === "m" || e.key === "M") {
        e.preventDefault();
        toggleMute();
      } else if (e.key === "q" || e.key === "Q") {
        e.preventDefault();
        setQueueOpen((o) => !o);
      }
    }
    function onInlineMediaPlay() {
      if (audioRef.current && !audioRef.current.paused) {
        audioRef.current.pause();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("galx:inline-media-play", onInlineMediaPlay);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("galx:inline-media-play", onInlineMediaPlay);
    };
  }, [currentTrack, togglePlayPause, nextTrack, prevTrack, toggleMute]);

  const {
    isLibrarySynced,
    syncStoreLibrary,
    getLikedTrackIds,
    toggleLikeTrack,
    getPersonalPlaylists,
    createPersonalPlaylist,
    renamePersonalPlaylist,
    movePersonalPlaylistTrack,
    deletePersonalPlaylist,
    addTrackToPersonalPlaylist,
    removeTrackFromPersonalPlaylist,
  } = library;

  const toggleQueueOpen = useCallback(() => setQueueOpen((o) => !o), []);

  const activeSignedUrl = activeSigned?.trackKey === currentTrackKey ? activeSigned.url : null;

  const value = useMemo<MusicPlayerContextValue>(
    () => ({
      queue,
      currentIndex,
      currentTrack,
      history,
      playing,
      buffering,
      duration,
      volume,
      muted,
      playbackRate,
      shuffle,
      repeat,
      previewEnded,
      queueOpen,
      activeSignedUrl,
      ensureEngineLoaded,
      setQueueOpen,
      toggleQueueOpen,
      playTrack,
      playQueue,
      enqueueNext,
      enqueueEnd,
      removeFromQueue,
      moveQueueItem,
      clearQueue,
      togglePlayPause,
      nextTrack,
      prevTrack,
      jumpToIndex,
      seekTo,
      setVolume,
      toggleMute,
      cyclePlaybackRate,
      toggleShuffle,
      cycleRepeat,
      dismissPlayer,
      isLibrarySynced,
      syncStoreLibrary,
      getLikedTrackIds,
      toggleLikeTrack,
      getPersonalPlaylists,
      createPersonalPlaylist,
      renamePersonalPlaylist,
      movePersonalPlaylistTrack,
      deletePersonalPlaylist,
      addTrackToPersonalPlaylist,
      removeTrackFromPersonalPlaylist,
    }),
    [
      queue,
      currentIndex,
      currentTrack,
      history,
      playing,
      buffering,
      duration,
      volume,
      muted,
      playbackRate,
      shuffle,
      repeat,
      previewEnded,
      queueOpen,
      activeSignedUrl,
      ensureEngineLoaded,
      toggleQueueOpen,
      playTrack,
      playQueue,
      enqueueNext,
      enqueueEnd,
      removeFromQueue,
      moveQueueItem,
      clearQueue,
      togglePlayPause,
      nextTrack,
      prevTrack,
      jumpToIndex,
      seekTo,
      setVolume,
      toggleMute,
      cyclePlaybackRate,
      toggleShuffle,
      cycleRepeat,
      dismissPlayer,
      isLibrarySynced,
      syncStoreLibrary,
      getLikedTrackIds,
      toggleLikeTrack,
      getPersonalPlaylists,
      createPersonalPlaylist,
      renamePersonalPlaylist,
      movePersonalPlaylistTrack,
      deletePersonalPlaylist,
      addTrackToPersonalPlaylist,
      removeTrackFromPersonalPlaylist,
    ],
  );

  useLayoutEffect(() => {
    onState({ value, progressStore });
  }, [onState, value, progressStore]);

  return (
    <audio
      ref={audioRef}
      src={activeSrc || undefined}
      preload="metadata"
      onPlay={() => {
        setPlaying(true);
        setPreviewEnded(false);
        if (typeof window !== "undefined") {
          window.dispatchEvent(new CustomEvent("galx:dock-audio-play"));
        }
      }}
      onPause={() => setPlaying(false)}
      onWaiting={() => setBuffering(true)}
      onCanPlay={() => setBuffering(false)}
      onLoadedMetadata={(e) => setMediaDur(e.currentTarget.duration || 0)}
      onTimeUpdate={(e) => {
        const t = e.currentTarget.currentTime;
        progressStore.set(t);
        persistProgress(t, e.currentTarget.duration || currentTrack?.durationSecs || 0);
      }}
      onEnded={(e) => {
        if (currentTrack && !currentTrack.unlocked) {
          setPreviewEnded(true);
        } else if (currentTrack) {
          persistProgress(
            e.currentTarget.duration || currentTrack.durationSecs,
            e.currentTarget.duration || currentTrack.durationSecs,
            true,
          );
        }
        const nextIdx = computeNextTrackIndex(currentIndex, queue.length, repeat);
        if (nextIdx !== null) {
          if (nextIdx === currentIndex && audioRef.current) {
            audioRef.current.currentTime = 0;
            progressStore.set(0);
            void audioRef.current.play().catch(() => undefined);
          } else {
            jumpToIndex(nextIdx);
          }
        } else {
          setPlaying(false);
        }
      }}
    />
  );
}
