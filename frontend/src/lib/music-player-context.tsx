// [LAYER: UI]
import {
  lazy,
  Suspense,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import type { PersonalPlaylist, QueueTrackItem } from "./music-helpers";
import { useRequiredContext } from "./react-context";
import {
  DEFAULT_PROGRESS_STORE,
  MusicPlayerContext,
  MusicPlayerProgressStoreContext,
  type MusicPlayerContextValue,
  type MusicPlayerLiveBridge,
} from "./music-player-store";

export type { MusicPlayerContextValue, MusicPlayerLiveBridge, ProgressStore } from "./music-player-store";

const EMPTY_QUEUE: QueueTrackItem[] = [];
const EMPTY_STRINGS: string[] = [];
const EMPTY_PLAYLISTS: PersonalPlaylist[] = [];

const LazyMusicPlayerEngine = lazy(() =>
  import("./music-player-engine").then((m) => ({ default: m.MusicPlayerEngine })),
);

export function useMusicPlayer(): MusicPlayerContextValue {
  return useRequiredContext(MusicPlayerContext, "useMusicPlayer must be used within MusicPlayerProvider");
}

export function useMusicPlayerProgress(): number {
  const store = useContext(MusicPlayerProgressStoreContext);
  return useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
}

export function MusicPlayerProvider({ children }: { children: ReactNode }) {
  const [engineRequested, setEngineRequested] = useState(false);
  const [live, setLive] = useState<MusicPlayerLiveBridge | null>(null);
  const liveRef = useRef<MusicPlayerLiveBridge | null>(null);
  liveRef.current = live;
  const pendingRef = useRef<Array<(api: MusicPlayerContextValue) => void>>([]);

  const ensureEngineLoaded = useCallback(() => {
    setEngineRequested(true);
  }, []);

  useEffect(() => {
    if (!live || pendingRef.current.length === 0) return;
    const cmds = pendingRef.current.splice(0);
    for (const cmd of cmds) {
      cmd(live.value);
    }
  }, [live]);

  const queueCommand = useCallback(
    (fn: (api: MusicPlayerContextValue) => void) => {
      if (liveRef.current) {
        fn(liveRef.current.value);
        return;
      }
      pendingRef.current.push(fn);
      ensureEngineLoaded();
    },
    [ensureEngineLoaded],
  );

  const setQueueOpen = useCallback(
    (open: boolean) => queueCommand((api) => api.setQueueOpen(open)),
    [queueCommand],
  );
  const toggleQueueOpen = useCallback(
    () => queueCommand((api) => api.toggleQueueOpen()),
    [queueCommand],
  );
  const playTrack = useCallback(
    (track: QueueTrackItem, contextQueue?: QueueTrackItem[], startIndex?: number) =>
      queueCommand((api) => api.playTrack(track, contextQueue, startIndex)),
    [queueCommand],
  );
  const playQueue = useCallback(
    (tracks: QueueTrackItem[], startIndex?: number, startShuffled?: boolean) =>
      queueCommand((api) => api.playQueue(tracks, startIndex, startShuffled)),
    [queueCommand],
  );
  const enqueueNext = useCallback(
    (track: QueueTrackItem) => queueCommand((api) => api.enqueueNext(track)),
    [queueCommand],
  );
  const enqueueEnd = useCallback(
    (track: QueueTrackItem) => queueCommand((api) => api.enqueueEnd(track)),
    [queueCommand],
  );
  const removeFromQueue = useCallback(
    (index: number) => queueCommand((api) => api.removeFromQueue(index)),
    [queueCommand],
  );
  const moveQueueItem = useCallback(
    (fromIndex: number, toIndex: number) =>
      queueCommand((api) => api.moveQueueItem(fromIndex, toIndex)),
    [queueCommand],
  );
  const clearQueue = useCallback(
    () => queueCommand((api) => api.clearQueue()),
    [queueCommand],
  );
  const togglePlayPause = useCallback(
    () => queueCommand((api) => api.togglePlayPause()),
    [queueCommand],
  );
  const nextTrack = useCallback(
    () => queueCommand((api) => api.nextTrack()),
    [queueCommand],
  );
  const prevTrack = useCallback(
    () => queueCommand((api) => api.prevTrack()),
    [queueCommand],
  );
  const jumpToIndex = useCallback(
    (index: number) => queueCommand((api) => api.jumpToIndex(index)),
    [queueCommand],
  );
  const seekTo = useCallback(
    (secs: number) => queueCommand((api) => api.seekTo(secs)),
    [queueCommand],
  );
  const setVolume = useCallback(
    (vol: number) => queueCommand((api) => api.setVolume(vol)),
    [queueCommand],
  );
  const toggleMute = useCallback(
    () => queueCommand((api) => api.toggleMute()),
    [queueCommand],
  );
  const cyclePlaybackRate = useCallback(
    () => queueCommand((api) => api.cyclePlaybackRate()),
    [queueCommand],
  );
  const toggleShuffle = useCallback(
    () => queueCommand((api) => api.toggleShuffle()),
    [queueCommand],
  );
  const cycleRepeat = useCallback(
    () => queueCommand((api) => api.cycleRepeat()),
    [queueCommand],
  );
  const dismissPlayer = useCallback(
    () => queueCommand((api) => api.dismissPlayer()),
    [queueCommand],
  );
  const isLibrarySynced = useCallback(
    (slug: string) => liveRef.current?.value.isLibrarySynced(slug) ?? false,
    [],
  );
  const syncStoreLibrary = useCallback(
    (slug: string) => {
      if (liveRef.current) {
        return liveRef.current.value.syncStoreLibrary(slug);
      }
      return new Promise<void>((resolve, reject) => {
        pendingRef.current.push((api) => {
          void api.syncStoreLibrary(slug).then(resolve, reject);
        });
        ensureEngineLoaded();
      });
    },
    [ensureEngineLoaded],
  );
  const getLikedTrackIds = useCallback(
    (slug: string) => liveRef.current?.value.getLikedTrackIds(slug) ?? EMPTY_STRINGS,
    [],
  );
  const toggleLikeTrack = useCallback(
    (slug: string, mediaId: string) => {
      if (liveRef.current) {
        return liveRef.current.value.toggleLikeTrack(slug, mediaId);
      }
      queueCommand((api) => {
        api.toggleLikeTrack(slug, mediaId);
      });
      return true;
    },
    [queueCommand],
  );
  const getPersonalPlaylists = useCallback(
    (slug: string) => liveRef.current?.value.getPersonalPlaylists(slug) ?? EMPTY_PLAYLISTS,
    [],
  );
  const createPersonalPlaylist = useCallback(
    (slug: string, title: string, description = "", initialTrackIds: string[] = []): PersonalPlaylist => {
      if (liveRef.current) {
        return liveRef.current.value.createPersonalPlaylist(
          slug,
          title,
          description,
          initialTrackIds,
        );
      }
      const now = new Date().toISOString();
      const stub: PersonalPlaylist = {
        id: `pending_${Date.now()}`,
        slug,
        title,
        description,
        trackIds: initialTrackIds,
        createdAt: now,
        updatedAt: now,
      };
      queueCommand((api) => {
        api.createPersonalPlaylist(slug, title, description, initialTrackIds);
      });
      return stub;
    },
    [queueCommand],
  );
  const renamePersonalPlaylist = useCallback(
    (slug: string, playlistId: string, nextTitle: string) =>
      queueCommand((api) => api.renamePersonalPlaylist(slug, playlistId, nextTitle)),
    [queueCommand],
  );
  const movePersonalPlaylistTrack = useCallback(
    (slug: string, playlistId: string, fromIndex: number, toIndex: number) =>
      queueCommand((api) => api.movePersonalPlaylistTrack(slug, playlistId, fromIndex, toIndex)),
    [queueCommand],
  );
  const deletePersonalPlaylist = useCallback(
    (slug: string, playlistId: string) =>
      queueCommand((api) => api.deletePersonalPlaylist(slug, playlistId)),
    [queueCommand],
  );
  const addTrackToPersonalPlaylist = useCallback(
    (slug: string, playlistId: string, mediaId: string) =>
      queueCommand((api) => api.addTrackToPersonalPlaylist(slug, playlistId, mediaId)),
    [queueCommand],
  );
  const removeTrackFromPersonalPlaylist = useCallback(
    (slug: string, playlistId: string, mediaId: string) =>
      queueCommand((api) => api.removeTrackFromPersonalPlaylist(slug, playlistId, mediaId)),
    [queueCommand],
  );

  const shellValue = useMemo<MusicPlayerContextValue>(
    () => ({
      queue: EMPTY_QUEUE,
      currentIndex: -1,
      currentTrack: null,
      history: EMPTY_QUEUE,
      playing: false,
      buffering: false,
      duration: 0,
      volume: 0.9,
      muted: false,
      playbackRate: 1,
      shuffle: false,
      repeat: "off",
      previewEnded: false,
      queueOpen: false,
      activeSignedUrl: null,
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
    ],
  );

  return (
    <MusicPlayerContext.Provider value={live?.value ?? shellValue}>
      <MusicPlayerProgressStoreContext.Provider
        value={live?.progressStore ?? DEFAULT_PROGRESS_STORE}
      >
        {children}
      </MusicPlayerProgressStoreContext.Provider>
      {engineRequested && (
        <Suspense fallback={null}>
          <LazyMusicPlayerEngine onState={setLive} />
        </Suspense>
      )}
    </MusicPlayerContext.Provider>
  );
}
