// [LAYER: UI]
import { useCallback, useEffect, useRef, useState } from "react";
import { onCacheInvalidation } from "@/api/cache-bus";
import {
  loadLikedTrackIds,
  loadPersonalPlaylists,
  saveLikedTrackIds,
  savePersonalPlaylists,
  type PersonalPlaylist,
} from "./music-helpers";
import { loadSettings, loadStorefrontToken } from "./storage";

const loadMediaApi = () => import("@/api/media");
const MEDIA_VIEWER_KEY_PREFIX = "galx_media_viewer:";

function activeViewerFingerprint(slug: string): string {
  const customerTok = loadStorefrontToken(slug);
  if (customerTok) {
    return `c:${customerTok.slice(0, 12)}:${customerTok.length}`;
  }
  const settings = loadSettings();
  if (settings.sessionActive || settings.bearerToken) {
    return `m:${settings.tenantId || "active"}`;
  }
  return "guest";
}

function resetLocalLibraryIfViewerChanged(slug: string, viewerFp: string): void {
  if (typeof sessionStorage === "undefined") return;
  try {
    const key = `${MEDIA_VIEWER_KEY_PREFIX}${slug}`;
    const prevFp = sessionStorage.getItem(key);
    if (prevFp && prevFp !== viewerFp && prevFp !== "guest") {
      saveLikedTrackIds(slug, []);
      savePersonalPlaylists(slug, []);
    }
    sessionStorage.setItem(key, viewerFp);
  } catch {
    // ignore storage errors
  }
}

/**
 * Local-first, backend-synced listener library hook for liked tracks and personal playlists.
 * Every mutation updates local state & localStorage immediately (0ms perceived latency)
 * and persists to `/v1/cms/sites/:slug/digital/media/library/*` for cross-device continuity.
 */
export function useListenerLibrary() {
  const [version, setVersion] = useState(0);
  const [syncedSlugs, setSyncedSlugs] = useState<Record<string, boolean>>({});
  const inFlightSyncRef = useRef<Set<string>>(new Set());
  const likedCacheRef = useRef<Map<string, { version: number; data: string[] }>>(new Map());
  const playlistsCacheRef = useRef<
    Map<string, { version: number; data: PersonalPlaylist[] }>
  >(new Map());
  const viewerFpRef = useRef<Map<string, string>>(new Map());

  const bump = useCallback(() => setVersion((v) => v + 1), []);

  useEffect(() => {
    const resetAll = () => {
      inFlightSyncRef.current.clear();
      likedCacheRef.current.clear();
      playlistsCacheRef.current.clear();
      viewerFpRef.current.clear();
      setSyncedSlugs({});
      bump();
    };
    const resetSlug = (targetSlug?: string) => {
      if (!targetSlug) {
        resetAll();
        return;
      }
      const clean = targetSlug.trim().toLowerCase();
      inFlightSyncRef.current.delete(clean);
      likedCacheRef.current.delete(clean);
      playlistsCacheRef.current.delete(clean);
      viewerFpRef.current.delete(clean);
      setSyncedSlugs((prev) => {
        if (!(clean in prev)) return prev;
        const next = { ...prev };
        delete next[clean];
        return next;
      });
      bump();
    };
    const offSession = onCacheInvalidation("session", resetAll);
    const offMedia = onCacheInvalidation("media", resetSlug);
    return () => {
      offSession();
      offMedia();
    };
  }, [bump]);

  const isLibrarySynced = useCallback(
    (slug: string) => Boolean(syncedSlugs[slug.trim().toLowerCase()]),
    [syncedSlugs],
  );

  const syncStoreLibrary = useCallback(
    async (slug: string) => {
      const clean = slug.trim().toLowerCase();
      if (!clean || inFlightSyncRef.current.has(clean)) return;
      const viewerFp = activeViewerFingerprint(clean);
      const prevInMem = viewerFpRef.current.get(clean);
      if (prevInMem && prevInMem !== viewerFp && prevInMem !== "guest") {
        saveLikedTrackIds(clean, []);
        savePersonalPlaylists(clean, []);
      }
      viewerFpRef.current.set(clean, viewerFp);
      resetLocalLibraryIfViewerChanged(clean, viewerFp);
      inFlightSyncRef.current.add(clean);
      try {
        const localLikes = loadLikedTrackIds(clean);
        const localPlaylists = loadPersonalPlaylists(clean);
        const { syncListenerMusicLibrary } = await loadMediaApi();
        const res = await syncListenerMusicLibrary(clean, {
          likedTrackIds: localLikes,
          playlists: localPlaylists.map((p) => ({
            id: p.id,
            title: p.title,
            description: p.description,
            trackIds: p.trackIds,
            createdAt: p.createdAt,
            updatedAt: p.updatedAt,
          })),
        });
        if (viewerFpRef.current.get(clean) !== viewerFp) return;
        saveLikedTrackIds(clean, res.likedTrackIds ?? []);
        savePersonalPlaylists(
          clean,
          (res.playlists ?? []).map((p) => ({ ...p, slug: clean })),
        );
        setSyncedSlugs((prev) => ({ ...prev, [clean]: Boolean(res.synced) }));
        bump();
      } catch {
        // Offline or guest without viewer token — localStorage remains authoritative locally
      } finally {
        inFlightSyncRef.current.delete(clean);
      }
    },
    [bump],
  );

  const getLikedTrackIds = useCallback(
    (slug: string) => {
      const clean = slug.trim().toLowerCase();
      const cached = likedCacheRef.current.get(clean);
      if (cached && cached.version === version) {
        return cached.data;
      }
      const data = loadLikedTrackIds(clean);
      likedCacheRef.current.set(clean, { version, data });
      return data;
    },
    [version],
  );

  const toggleLikeTrack = useCallback(
    (slug: string, mediaId: string) => {
      const clean = slug.trim().toLowerCase();
      const existing = loadLikedTrackIds(clean);
      const already = existing.includes(mediaId);
      const nextLiked = !already;
      const next = already ? existing.filter((id) => id !== mediaId) : [mediaId, ...existing];
      saveLikedTrackIds(clean, next);
      bump();
      void loadMediaApi()
        .then(({ setListenerTrackLike }) => setListenerTrackLike(clean, mediaId, nextLiked))
        .then((res) => {
          saveLikedTrackIds(clean, res.likedTrackIds);
          setSyncedSlugs((prev) => ({ ...prev, [clean]: true }));
          bump();
        })
        .catch(() => undefined);
      return nextLiked;
    },
    [bump],
  );

  const getPersonalPlaylists = useCallback(
    (slug: string) => {
      const clean = slug.trim().toLowerCase();
      const cached = playlistsCacheRef.current.get(clean);
      if (cached && cached.version === version) {
        return cached.data;
      }
      const data = loadPersonalPlaylists(clean);
      playlistsCacheRef.current.set(clean, { version, data });
      return data;
    },
    [version],
  );

  const createPersonalPlaylist = useCallback(
    (slug: string, title: string, description = "", initialTrackIds: string[] = []) => {
      const clean = slug.trim().toLowerCase();
      const now = new Date().toISOString();
      const optimisticId = `mypls_${Date.now().toString(36)}`;
      const created: PersonalPlaylist = {
        id: optimisticId,
        slug: clean,
        title: title.trim() || "My Playlist",
        description: description.trim(),
        trackIds: Array.from(new Set(initialTrackIds)),
        createdAt: now,
        updatedAt: now,
      };
      const existing = loadPersonalPlaylists(clean);
      savePersonalPlaylists(clean, [created, ...existing]);
      bump();

      void loadMediaApi()
        .then(({ createListenerPlaylistApi }) =>
          createListenerPlaylistApi(clean, {
            title: created.title,
            description: created.description,
            trackIds: created.trackIds,
          }),
        )
        .then((remote) => {
          const latest = loadPersonalPlaylists(clean);
          const replaced = latest.map((p) =>
            p.id === optimisticId ? { ...remote, slug: clean } : p,
          );
          savePersonalPlaylists(clean, replaced);
          setSyncedSlugs((prev) => ({ ...prev, [clean]: true }));
          bump();
        })
        .catch(() => undefined);

      return created;
    },
    [bump],
  );

  const renamePersonalPlaylist = useCallback(
    (slug: string, playlistId: string, nextTitle: string) => {
      const clean = slug.trim().toLowerCase();
      const trimmed = nextTitle.trim();
      if (!trimmed) return;
      const next = loadPersonalPlaylists(clean).map((p) =>
        p.id === playlistId
          ? { ...p, title: trimmed, updatedAt: new Date().toISOString() }
          : p,
      );
      savePersonalPlaylists(clean, next);
      bump();
      void loadMediaApi()
        .then(({ updateListenerPlaylistApi }) =>
          updateListenerPlaylistApi(clean, playlistId, { title: trimmed }),
        )
        .then(() => setSyncedSlugs((prev) => ({ ...prev, [clean]: true })))
        .catch(() => undefined);
    },
    [bump],
  );

  const movePersonalPlaylistTrack = useCallback(
    (slug: string, playlistId: string, fromIndex: number, toIndex: number) => {
      const clean = slug.trim().toLowerCase();
      let updatedIds: string[] | null = null;
      const next = loadPersonalPlaylists(clean).map((p) => {
        if (
          p.id !== playlistId ||
          fromIndex < 0 ||
          toIndex < 0 ||
          fromIndex >= p.trackIds.length ||
          toIndex >= p.trackIds.length ||
          fromIndex === toIndex
        ) {
          return p;
        }
        const ids = [...p.trackIds];
        const [moved] = ids.splice(fromIndex, 1);
        ids.splice(toIndex, 0, moved);
        updatedIds = ids;
        return { ...p, trackIds: ids, updatedAt: new Date().toISOString() };
      });
      savePersonalPlaylists(clean, next);
      bump();
      if (updatedIds) {
        const nextTrackIds = updatedIds;
        void loadMediaApi()
          .then(({ updateListenerPlaylistApi }) =>
            updateListenerPlaylistApi(clean, playlistId, { trackIds: nextTrackIds }),
          )
          .then(() => setSyncedSlugs((prev) => ({ ...prev, [clean]: true })))
          .catch(() => undefined);
      }
    },
    [bump],
  );

  const deletePersonalPlaylist = useCallback(
    (slug: string, playlistId: string) => {
      const clean = slug.trim().toLowerCase();
      const next = loadPersonalPlaylists(clean).filter((p) => p.id !== playlistId);
      savePersonalPlaylists(clean, next);
      bump();
      void loadMediaApi()
        .then(({ deleteListenerPlaylistApi }) => deleteListenerPlaylistApi(clean, playlistId))
        .catch(() => undefined);
    },
    [bump],
  );

  const addTrackToPersonalPlaylist = useCallback(
    (slug: string, playlistId: string, mediaId: string) => {
      const clean = slug.trim().toLowerCase();
      let updatedIds: string[] | null = null;
      const next = loadPersonalPlaylists(clean).map((p) => {
        if (p.id === playlistId && !p.trackIds.includes(mediaId)) {
          updatedIds = [...p.trackIds, mediaId];
          return { ...p, trackIds: updatedIds, updatedAt: new Date().toISOString() };
        }
        return p;
      });
      savePersonalPlaylists(clean, next);
      bump();
      if (updatedIds) {
        const nextTrackIds = updatedIds;
        void loadMediaApi()
          .then(({ updateListenerPlaylistApi }) =>
            updateListenerPlaylistApi(clean, playlistId, { trackIds: nextTrackIds }),
          )
          .then(() => setSyncedSlugs((prev) => ({ ...prev, [clean]: true })))
          .catch(() => undefined);
      }
    },
    [bump],
  );

  const removeTrackFromPersonalPlaylist = useCallback(
    (slug: string, playlistId: string, mediaId: string) => {
      const clean = slug.trim().toLowerCase();
      let updatedIds: string[] | null = null;
      const next = loadPersonalPlaylists(clean).map((p) => {
        if (p.id === playlistId) {
          updatedIds = p.trackIds.filter((id) => id !== mediaId);
          return { ...p, trackIds: updatedIds, updatedAt: new Date().toISOString() };
        }
        return p;
      });
      savePersonalPlaylists(clean, next);
      bump();
      if (updatedIds) {
        const nextTrackIds = updatedIds;
        void loadMediaApi()
          .then(({ updateListenerPlaylistApi }) =>
            updateListenerPlaylistApi(clean, playlistId, { trackIds: nextTrackIds }),
          )
          .then(() => setSyncedSlugs((prev) => ({ ...prev, [clean]: true })))
          .catch(() => undefined);
      }
    },
    [bump],
  );

  return {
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
  };
}
