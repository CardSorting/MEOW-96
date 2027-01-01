// [LAYER: UI]
import {
  shuffleQueuePreservingCurrent,
  type QueueTrackItem,
} from "./music-helpers";
import type { ProgressStore } from "./music-player-store";

interface QueueState {
  queue: QueueTrackItem[];
  originalQueue: QueueTrackItem[];
  currentIndex: number;
  shuffle: boolean;
  autoPlayNonce: number;
}

type QueueAction =
  | { type: "PLAY_QUEUE"; tracks: QueueTrackItem[]; startIndex: number; startShuffled: boolean }
  | { type: "ENQUEUE_NEXT"; track: QueueTrackItem }
  | { type: "ENQUEUE_END"; track: QueueTrackItem }
  | { type: "REMOVE"; index: number }
  | { type: "MOVE"; fromIndex: number; toIndex: number }
  | { type: "CLEAR" }
  | { type: "JUMP"; index: number }
  | { type: "TOGGLE_SHUFFLE" };

export const INITIAL_QUEUE_STATE: QueueState = {
  queue: [],
  originalQueue: [],
  currentIndex: -1,
  shuffle: false,
  autoPlayNonce: 0,
};

export function queueReducer(state: QueueState, action: QueueAction): QueueState {
  switch (action.type) {
    case "PLAY_QUEUE": {
      if (action.tracks.length === 0) return state;
      const clamped = Math.max(0, Math.min(action.tracks.length - 1, action.startIndex));
      if (action.startShuffled) {
        const shuffled = shuffleQueuePreservingCurrent(action.tracks, clamped);
        return {
          queue: shuffled,
          originalQueue: action.tracks,
          currentIndex: 0,
          shuffle: true,
          autoPlayNonce: state.autoPlayNonce + 1,
        };
      }
      return {
        queue: action.tracks,
        originalQueue: action.tracks,
        currentIndex: clamped,
        shuffle: false,
        autoPlayNonce: state.autoPlayNonce + 1,
      };
    }
    case "ENQUEUE_NEXT": {
      if (state.queue.length === 0) {
        return {
          ...state,
          queue: [action.track],
          originalQueue: [action.track],
          currentIndex: 0,
          autoPlayNonce: state.autoPlayNonce + 1,
        };
      }
      const insertAt = Math.min(state.queue.length, Math.max(0, state.currentIndex + 1));
      const nextQueue = [
        ...state.queue.slice(0, insertAt),
        action.track,
        ...state.queue.slice(insertAt),
      ];
      const activeTrack = state.queue[state.currentIndex];
      const origIdx = activeTrack
        ? state.originalQueue.findIndex((t) => t === activeTrack)
        : -1;
      const origInsertAt = origIdx >= 0 ? origIdx + 1 : state.originalQueue.length;
      const nextOrig = [
        ...state.originalQueue.slice(0, origInsertAt),
        action.track,
        ...state.originalQueue.slice(origInsertAt),
      ];
      return { ...state, queue: nextQueue, originalQueue: nextOrig };
    }
    case "ENQUEUE_END": {
      if (state.queue.length === 0) {
        return {
          ...state,
          queue: [action.track],
          originalQueue: [action.track],
          currentIndex: 0,
          autoPlayNonce: state.autoPlayNonce + 1,
        };
      }
      return {
        ...state,
        queue: [...state.queue, action.track],
        originalQueue: [...state.originalQueue, action.track],
      };
    }
    case "REMOVE": {
      if (action.index < 0 || action.index >= state.queue.length) return state;
      const removed = state.queue[action.index];
      const nextQueue = state.queue.filter((_, i) => i !== action.index);
      let dropped = false;
      const nextOriginal = state.originalQueue.filter((t) => {
        if (!dropped && t === removed) {
          dropped = true;
          return false;
        }
        return true;
      });
      if (nextQueue.length === 0) {
        return {
          ...state,
          queue: [],
          originalQueue: [],
          currentIndex: -1,
        };
      }
      let nextIndex = state.currentIndex;
      let nextNonce = state.autoPlayNonce;
      if (action.index < state.currentIndex) {
        nextIndex = Math.max(0, state.currentIndex - 1);
      } else if (action.index === state.currentIndex) {
        nextIndex = Math.min(nextQueue.length - 1, state.currentIndex);
        nextNonce += 1;
      }
      return {
        ...state,
        queue: nextQueue,
        originalQueue: nextOriginal,
        currentIndex: nextIndex,
        autoPlayNonce: nextNonce,
      };
    }
    case "MOVE": {
      const { fromIndex, toIndex } = action;
      if (
        fromIndex < 0 ||
        toIndex < 0 ||
        fromIndex >= state.queue.length ||
        toIndex >= state.queue.length ||
        fromIndex === toIndex
      ) {
        return state;
      }
      const nextQueue = [...state.queue];
      const [moved] = nextQueue.splice(fromIndex, 1);
      nextQueue.splice(toIndex, 0, moved);
      let nextIndex = state.currentIndex;
      if (state.currentIndex === fromIndex) {
        nextIndex = toIndex;
      } else if (fromIndex < state.currentIndex && toIndex >= state.currentIndex) {
        nextIndex = state.currentIndex - 1;
      } else if (fromIndex > state.currentIndex && toIndex <= state.currentIndex) {
        nextIndex = state.currentIndex + 1;
      }
      return {
        ...state,
        queue: nextQueue,
        originalQueue: state.shuffle ? state.originalQueue : nextQueue,
        currentIndex: nextIndex,
      };
    }
    case "CLEAR":
      return {
        ...state,
        queue: [],
        originalQueue: [],
        currentIndex: -1,
      };
    case "JUMP": {
      if (action.index < 0 || action.index >= state.queue.length) return state;
      return {
        ...state,
        currentIndex: action.index,
        autoPlayNonce: state.autoPlayNonce + 1,
      };
    }
    case "TOGGLE_SHUFFLE": {
      if (!state.shuffle) {
        const shuffled = shuffleQueuePreservingCurrent(state.queue, state.currentIndex);
        return {
          ...state,
          queue: shuffled,
          currentIndex: shuffled.length > 0 ? 0 : -1,
          shuffle: true,
        };
      }
      const cur =
        state.currentIndex >= 0 && state.currentIndex < state.queue.length
          ? state.queue[state.currentIndex]
          : null;
      const restored = state.originalQueue.length > 0 ? state.originalQueue : state.queue;
      const idx = cur ? Math.max(0, restored.findIndex((t) => t.mediaId === cur.mediaId)) : 0;
      return {
        ...state,
        queue: restored,
        currentIndex: restored.length > 0 ? idx : -1,
        shuffle: false,
      };
    }
  }
}

export function createProgressStore(): ProgressStore {
  const store: ProgressStore = {
    value: 0,
    listeners: new Set(),
    subscribe: (listener) => {
      store.listeners.add(listener);
      return () => {
        store.listeners.delete(listener);
      };
    },
    getSnapshot: () => store.value,
    set: (next) => {
      if (store.value === next) return;
      store.value = next;
      for (const listener of store.listeners) {
        listener();
      }
    },
  };
  return store;
}

export function clearMediaSessionHandlers(): void {
  if (typeof navigator === "undefined" || !("mediaSession" in navigator)) return;
  try {
    navigator.mediaSession.setActionHandler("play", null);
    navigator.mediaSession.setActionHandler("pause", null);
    navigator.mediaSession.setActionHandler("nexttrack", null);
    navigator.mediaSession.setActionHandler("previoustrack", null);
    navigator.mediaSession.setActionHandler("seekto", null);
  } catch {
    // ignore browser restrictions
  }
}
