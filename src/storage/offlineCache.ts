import type { SongMeta, SongSummary } from "../model";
import type { Entry } from "./cache";
import type { Queue } from "./syncQueue";

export const songPath = (id: string, name = "meta.json") =>
  "songs/" + id + "/" + name;

export const songFiles = (m: SongMeta) => [
  ...new Set(
    [
      ...(m.source.kind === "images" ? m.source.files : [m.source.file]),
      ...m.pages.map((p) => p.file),
      m.thumbPath,
    ].filter((x): x is string => !!x),
  ),
];

async function parseEntryMeta(entry?: Entry): Promise<SongMeta | undefined> {
  if (!entry) return undefined;
  try {
    if (!entry.dirty && entry.base) return JSON.parse(entry.base) as SongMeta;
    if (entry.blob) return JSON.parse(await entry.blob.text()) as SongMeta;
  } catch {
    return undefined;
  }
  return undefined;
}

function isFresh(song: SongSummary, meta: SongMeta) {
  return !song.updatedAt || !meta.updatedAt || meta.updatedAt >= song.updatedAt;
}

export async function countCachedSongs(
  queue: Queue,
  songs: SongSummary[],
): Promise<number> {
  if (!songs.length) return 0;
  const keys = new Set(await queue.db.files.toCollection().primaryKeys());
  const present = songs.filter((s) => keys.has(songPath(s.id)));
  if (!present.length) return 0;
  const entries = await queue.db.files.bulkGet(
    present.map((s) => songPath(s.id)),
  );
  let count = 0;
  for (let i = 0; i < present.length; i++) {
    const meta = await parseEntryMeta(entries[i]);
    if (
      meta &&
      isFresh(present[i], meta) &&
      songFiles(meta).every((f) => keys.has(f))
    )
      count++;
  }
  return count;
}

export interface PrefetchStats {
  done: number;
  total: number;
  skipped: number;
  downloaded: number;
  failed: number;
  current: string;
}

export async function cacheAllSongs(
  queue: Queue,
  songs: SongSummary[],
  opts: {
    concurrency?: number;
    signal?: AbortSignal;
    onProgress?: (stats: PrefetchStats) => void;
    onMeta?: (meta: SongMeta) => void;
  } = {},
): Promise<PrefetchStats> {
  const keys = new Set(await queue.db.files.toCollection().primaryKeys());
  const stats: PrefetchStats = {
    done: 0,
    total: songs.length,
    skipped: 0,
    downloaded: 0,
    failed: 0,
    current: "",
  };
  opts.onProgress?.({ ...stats });
  let cursor = 0;
  const report = () => opts.onProgress?.({ ...stats });

  async function worker() {
    while (!opts.signal?.aborted) {
      const idx = cursor++;
      if (idx >= songs.length) return;
      const song = songs[idx];
      const metaPath = songPath(song.id);
      try {
        let meta = keys.has(metaPath)
          ? await parseEntryMeta(await queue.db.files.get(metaPath))
          : undefined;
        if (
          meta &&
          isFresh(song, meta) &&
          songFiles(meta).every((f) => keys.has(f))
        ) {
          opts.onMeta?.({ ...meta, ...song });
          stats.skipped++;
          stats.done++;
          report();
          continue;
        }
        stats.current = song.title;
        report();
        if (!meta || !isFresh(song, meta)) {
          meta = await queue.data<SongMeta>(metaPath, true);
          if (!meta) throw Error("曲谱元数据不存在");
          keys.add(metaPath);
        }
        const merged = { ...meta, ...song };
        opts.onMeta?.(merged);
        for (const file of songFiles(merged)) {
          if (opts.signal?.aborted) return;
          if (keys.has(file)) continue;
          const blob = await queue.read(file);
          if (!blob) throw Error("文件缺失");
          keys.add(file);
        }
        if (opts.signal?.aborted) return;
        stats.downloaded++;
        stats.done++;
        report();
      } catch {
        if (opts.signal?.aborted) return;
        stats.failed++;
        stats.done++;
        report();
      }
    }
  }

  const workers = Math.min(opts.concurrency ?? 3, Math.max(1, songs.length));
  await Promise.all(Array.from({ length: workers }, () => worker()));
  stats.current = "";
  report();
  return stats;
}
