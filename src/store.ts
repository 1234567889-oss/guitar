import { create } from "zustand";
import type { Library, SongMeta, SongSummary } from "./model";
import { Queue, indexPath, json, type Change } from "./storage/syncQueue";
import { GitHub } from "./storage/github";
import {
  cacheAllSongs,
  countCachedSongs,
  songFiles,
  songPath,
  type PrefetchStats,
} from "./storage/offlineCache";

export const key = "tabreader-" + import.meta.env.BASE_URL;
export const config = {
  demo: true,
  repo: "",
  token: "",
  theme: "system",
  line: 0.3,
  viewMode: "scroll" as "scroll" | "page",
  trigger: "auto" as "manual" | "auto" | "active",
  resume: true,
  pin: "",
  autoCache: false,
  startInFavorites: true,
  ...(JSON.parse(localStorage.getItem(key) || "{}") as Record<string, never>),
};
document.documentElement.dataset.theme = config.theme;

const scope = config.demo ? "demo" : config.repo.toLowerCase();
const recentKey = key + "-recent-" + scope;
function loadRecent(): Record<string, string> {
  try {
    return JSON.parse(localStorage.getItem(recentKey) || "{}") as Record<
      string,
      string
    >;
  } catch {
    return {};
  }
}

const empty: Library = {
  version: 1,
  songs: [],
  folders: [],
  tags: [],
  updatedAt: "",
};

export interface PrefetchState extends PrefetchStats {
  running: boolean;
  message: string;
}

const idlePrefetch: PrefetchState = {
  running: false,
  done: 0,
  total: 0,
  skipped: 0,
  downloaded: 0,
  failed: 0,
  current: "",
  message: "",
};

export const useStore = create(() => ({
  lib: empty,
  recent: loadRecent(),
  status: config.demo ? "仅本地" : "连接中",
  count: 0,
  total: 0,
  ready: false,
  cachedCount: 0,
  prefetch: idlePrefetch,
}));

const metaCache = new Map<string, SongMeta>();
let lastSyncAt = 0;
let prefetchAbort: AbortController | null = null;
let listenersBound = false;

export const queue = new Queue(
  scope,
  config.demo ? undefined : new GitHub(config.repo, config.token),
  (status, count, total = 0) => {
    useStore.setState({ status, count, total });
    if (status === "已同步") {
      lastSyncAt = Date.now();
      void reload(true);
    }
  },
);

export function errorText(e: unknown) {
  return e instanceof TypeError
    ? "操作失败，请检查网络或文件格式"
    : e instanceof Error
      ? e.message
      : String(e);
}
export function warn(e: unknown) {
  alert(errorText(e));
}

export async function refreshCachedCount() {
  const songs = current().songs;
  if (config.demo) {
    useStore.setState({ cachedCount: songs.length });
    return songs.length;
  }
  const cachedCount = await countCachedSongs(queue, songs);
  useStore.setState({ cachedCount });
  return cachedCount;
}

async function reload(fromSync = false) {
  const cache = await queue.db.files.get(indexPath);
  const lib: Library | undefined = cache?.blob
    ? JSON.parse(await cache.blob.text())
    : undefined;
  useStore.setState({ lib: lib || empty, ready: true });
  const cached = await refreshCachedCount();
  if (
    fromSync &&
    config.autoCache &&
    !config.demo &&
    !prefetchAbort &&
    navigator.onLine &&
    lib &&
    cached < lib.songs.length
  ) {
    void startCacheAll({ silent: true });
  }
}

export function syncIfStale(minGapMs = 5000) {
  if (config.demo || !navigator.onLine || queue.running) return;
  if (Date.now() - lastSyncAt < minGapMs) return;
  void queue.sync();
}

export async function start() {
  await reload();
  void queue.sync();
  if (listenersBound) return;
  listenersBound = true;
  window.addEventListener("online", () => void queue.sync());
  window.addEventListener("focus", () => syncIfStale(5000));
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) syncIfStale(5000);
  });
  setInterval(() => {
    if (!document.hidden) syncIfStale(60000);
  }, 60000);
}

export const pathOf = songPath;
export const filesOf = songFiles;
export const now = () => new Date().toISOString();
export const current = () => useStore.getState().lib;

export function markOpened(id: string) {
  const next = { ...useStore.getState().recent, [id]: now() };
  useStore.setState({ recent: next });
  try {
    localStorage.setItem(recentKey, JSON.stringify(next));
  } catch {
    // Ignore quota errors for local recency timestamps.
  }
}

export function getCachedMeta(id: string): SongMeta | undefined {
  const cached = metaCache.get(id);
  if (!cached) return undefined;
  const summary = current().songs.find((s) => s.id === id);
  return summary ? { ...cached, ...summary } : cached;
}

// Local-only warm-up on tap/pointerdown so navigating to a cached song has 0ms delay.
export async function warmSong(id: string) {
  if (metaCache.has(id)) return;
  try {
    const entry = await queue.db.files.get(pathOf(id));
    if (!entry) return;
    const raw = !entry.dirty && entry.base ? entry.base : await entry.blob?.text();
    if (!raw) return;
    const meta = JSON.parse(raw) as SongMeta;
    const summary = current().songs.find((s) => s.id === id);
    metaCache.set(id, summary ? { ...meta, ...summary } : meta);
  } catch {
    // Best-effort preload.
  }
}

export async function getSong(
  id: string,
  onFresh?: (meta: SongMeta) => void,
): Promise<SongMeta> {
  const summary = current().songs.find((s) => s.id === id);
  if (!summary) throw Error("未找到这首曲谱");
  const localEntry = await queue.db.files.get(pathOf(id));
  let local: SongMeta | undefined;
  if (localEntry) {
    try {
      const raw =
        !localEntry.dirty && localEntry.base
          ? localEntry.base
          : await localEntry.blob?.text();
      if (raw) local = JSON.parse(raw) as SongMeta;
    } catch {
      local = undefined;
    }
  }
  if (local) {
    const merged = { ...local, ...summary };
    metaCache.set(id, merged);
    if (queue.backend && summary.updatedAt > local.updatedAt) {
      queue
        .data<SongMeta>(pathOf(id), true)
        .then((fresh) => {
          if (!fresh) return;
          const updated = { ...fresh, ...summary };
          metaCache.set(id, updated);
          onFresh?.(updated);
        })
        .catch(() => {});
    }
    return merged;
  }
  const meta = await queue.data<SongMeta>(pathOf(id), true);
  if (!meta) throw Error("本机暂未缓存，请联网打开");
  const merged = { ...meta, ...summary };
  metaCache.set(id, merged);
  return merged;
}

export async function saveLibrary(
  lib: Library,
  changes: Change[] = [],
  immediate = false,
) {
  const updated = { ...lib, updatedAt: now() };
  useStore.setState({ lib: updated });
  try {
    await queue.save([...changes, [indexPath, json(updated)]], immediate);
  } catch (e) {
    await reload();
    throw e;
  }
}

export function saveSong(
  m: SongMeta,
  changes: Change[] = [],
  immediate = changes.length > 0,
) {
  const {
    id,
    title,
    artist,
    folderId,
    tagIds,
    pageCount,
    thumbPath,
    createdAt,
    lastOpenedAt,
    favorite,
  } = m;
  const summary: SongSummary = {
    id,
    title,
    artist,
    folderId,
    tagIds,
    pageCount,
    thumbPath,
    createdAt,
    lastOpenedAt,
    ...(favorite !== undefined ? { favorite } : {}),
    updatedAt: now(),
  };
  const full = { ...m, ...summary };
  metaCache.set(id, full);
  const lib = current();
  return saveLibrary(
    { ...lib, songs: [summary, ...lib.songs.filter((s) => s.id !== id)] },
    [...changes, [pathOf(id), json(full)]],
    immediate,
  ).then(() => {
    if (changes.length > 0) void refreshCachedCount();
  });
}

export async function batch(
  ids: string[],
  edit?: (s: SongSummary) => SongSummary,
  lib = current(),
) {
  const changes: Change[] = [];
  const songs = lib.songs.filter((s) => !ids.includes(s.id));
  for (const id of ids) {
    const m = await getSong(id);
    if (edit) {
      const s = {
        ...edit(lib.songs.find((x) => x.id === id)!),
        updatedAt: now(),
      };
      songs.push(s);
      const full = { ...m, ...s };
      metaCache.set(id, full);
      changes.push([pathOf(id), json(full)]);
    } else {
      metaCache.delete(id);
      for (const p of [
        ...filesOf(m),
        pathOf(id),
        pathOf(id, "annotations.json"),
      ]) {
        changes.push([p, null]);
      }
    }
  }
  await saveLibrary({ ...lib, songs }, changes, !edit);
  void refreshCachedCount();
}

export async function setFavorite(ids: string[], favorite: boolean) {
  const target = new Set(ids);
  const ts = now();
  const lib = current();
  const songs = lib.songs.map((s) =>
    target.has(s.id) ? { ...s, favorite, updatedAt: ts } : s,
  );
  for (const id of ids) {
    const cached = metaCache.get(id);
    if (cached) metaCache.set(id, { ...cached, favorite, updatedAt: ts });
  }
  await saveLibrary({ ...lib, songs });
}

export function stopCacheAll() {
  prefetchAbort?.abort();
}

export async function startCacheAll(opts: { silent?: boolean } = {}) {
  if (config.demo || !queue.backend || prefetchAbort) return;
  const controller = new AbortController();
  prefetchAbort = controller;
  let lock: WakeLockSentinel | undefined;
  try {
    void navigator.storage?.persist?.().catch(() => {});
    try {
      if (!document.hidden)
        lock = await navigator.wakeLock?.request("screen");
    } catch {
      // Wake lock is best-effort.
    }
    if (!opts.silent) {
      useStore.setState({
        prefetch: {
          ...idlePrefetch,
          running: true,
          total: current().songs.length,
          message: "正在检查最新曲谱列表…",
        },
      });
      await queue.sync();
    }
    if (controller.signal.aborted) return;
    const songs = current().songs;
    const result = await cacheAllSongs(queue, songs, {
      concurrency: 3,
      signal: controller.signal,
      onMeta: (m) => metaCache.set(m.id, m),
      onProgress: (stats) => {
        useStore.setState({
          cachedCount: Math.max(
            useStore.getState().cachedCount,
            stats.skipped + stats.downloaded,
          ),
          prefetch: {
            ...stats,
            running: true,
            message: stats.current ? "正在缓存 · " + stats.current : "",
          },
        });
      },
    });
    const cached = await refreshCachedCount();
    const message = controller.signal.aborted
      ? "已暂停缓存（已缓存 " + cached + " / " + songs.length + " 首）"
      : result.failed > 0
        ? "完成：已缓存 " +
          cached +
          " / " +
          songs.length +
          " 首，" +
          result.failed +
          " 首失败，可再次点击续传"
        : "全部 " + cached + " 首已缓存到本机，打开即秒开";
    useStore.setState({
      prefetch: { ...result, running: false, current: "", message },
    });
  } catch (e) {
    useStore.setState({
      prefetch: {
        ...idlePrefetch,
        running: false,
        message: "缓存中断：" + errorText(e),
      },
    });
  } finally {
    prefetchAbort = null;
    void lock?.release().catch(() => {});
  }
}
