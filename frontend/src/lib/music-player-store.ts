// [LAYER: UI]
import { createContext } from "react";
import type { PersonalPlaylist, QueueTrackItem, RepeatMode } from "./music-helpers";

export interface MusicPlayerContextValue {
  queue: QueueTrackItem[];
  currentIndex: number;
  currentTrack: QueueTrackItem | null;
  history: QueueTrackItem[];
  playing: boolean;
  buffering: boolean;
  duration: number;
  volume: number;
  muted: boolean;
  playbackRate: number;
  shuffle: boolean;
  repeat: RepeatMode;
  previewEnded: boolean;
  queueOpen: boolean;
  activeSignedUrl: string | null;
  ensureEngineLoaded: () => void;
  setQueueOpen: (open: boolean) => void;
  toggleQueueOpen: () => void;
  playTrack: (track: QueueTrackItem, contextQueue?: QueueTrackItem[], startIndex?: number) => void;
  playQueue: (tracks: QueueTrackItem[], startIndex?: number, startShuffled?: boolean) => void;
  enqueueNext: (track: QueueTrackItem) => void;
  enqueueEnd: (track: QueueTrackItem) => void;
  removeFromQueue: (index: number) => void;
  moveQueueItem: (fromIndex: number, toIndex: number) => void;
  clearQueue: () => void;
  togglePlayPause: () => void;
  nextTrack: () => void;
  prevTrack: () => void;
  jumpToIndex: (index: number) => void;
  seekTo: (secs: number) => void;
  setVolume: (vol: number) => void;
  toggleMute: () => void;
  cyclePlaybackRate: () => void;
  toggleShuffle: () => void;
  cycleRepeat: () => void;
  dismissPlayer: () => void;
  isLibrarySynced: (slug: string) => boolean;
  syncStoreLibrary: (slug: string) => Promise<void>;
  getLikedTrackIds: (slug: string) => string[];
  toggleLikeTrack: (slug: string, mediaId: string) => boolean;
  getPersonalPlaylists: (slug: string) => PersonalPlaylist[];
  createPersonalPlaylist: (
    slug: string,
    title: string,
    description?: string,
    initialTrackIds?: string[],
  ) => PersonalPlaylist;
  renamePersonalPlaylist: (slug: string, playlistId: string, nextTitle: string) => void;
  movePersonalPlaylistTrack: (
    slug: string,
    playlistId: string,
    fromIndex: number,
    toIndex: number,
  ) => void;
  deletePersonalPlaylist: (slug: string, playlistId: string) => void;
  addTrackToPersonalPlaylist: (slug: string, playlistId: string, mediaId: string) => void;
  removeTrackFromPersonalPlaylist: (slug: string, playlistId: string, mediaId: string) => void;
}

export interface ProgressStore {
  value: number;
  listeners: Set<() => void>;
  subscribe: (listener: () => void) => () => void;
  getSnapshot: () => number;
  set: (next: number) => void;
}

export interface MusicPlayerLiveBridge {
  value: MusicPlayerContextValue;
  progressStore: ProgressStore;
}

export const DEFAULT_PROGRESS_STORE: ProgressStore = {
  value: 0,
  listeners: new Set(),
  subscribe: () => () => undefined,
  getSnapshot: () => 0,
  set: () => undefined,
};

export const MusicPlayerContext = createContext<MusicPlayerContextValue | null>(null);
export const MusicPlayerProgressStoreContext = createContext<ProgressStore>(DEFAULT_PROGRESS_STORE);
