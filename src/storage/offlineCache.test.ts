import "fake-indexeddb/auto";
import { expect, it, vi } from "vitest";
import type { SongMeta, SongSummary } from "../model";
import { MemoryBackend } from "./github";
import { Queue, json } from "./syncQueue";
import { cacheAllSongs, countCachedSongs, songPath } from "./offlineCache";

function makeSong(id: string, updatedAt = "2026-01-01T00:00:00.000Z") {
  const file = songPath(id, "files/p001.jpg");
  const thumb = songPath(id, "thumb.jpg");
  const summary: SongSummary = {
    id,
    title: "曲谱" + id,
    folderId: null,
    tagIds: [],
    pageCount: 1,
    thumbPath: thumb,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt,
  };
  const meta: SongMeta = {
    ...summary,
    source: { kind: "images", files: [file] },
    pages: [{ index: 0, aspect: 1.4, file }],
    scroll: { speed: 45, startDelaySec: 0 },
    readingLine: 0.3,
    viewMode: "scroll",
    jumpRules: [],
  };
  return { summary, meta, file, thumb };
}

it("一键离线缓存全部曲谱，区分仅缩略图与完整缓存，重复执行跳过已缓存", async () => {
  const backend = new MemoryBackend();
  const s1 = makeSong("s1");
  const s2 = makeSong("s2");
  for (const s of [s1, s2]) {
    await backend.write(songPath(s.summary.id), json(s.meta));
    await backend.write(s.file, new Blob(["img-" + s.summary.id]));
    await backend.write(s.thumb, new Blob(["thumb-" + s.summary.id]));
  }
  const q = new Queue("offline-cache-1", backend);
  // Only thumbnail cached for s1: should still report 0 fully cached songs.
  await q.read(s1.thumb);
  expect(await countCachedSongs(q, [s1.summary, s2.summary])).toBe(0);

  const first = await cacheAllSongs(q, [s1.summary, s2.summary], {
    concurrency: 2,
  });
  expect(first).toMatchObject({
    done: 2,
    total: 2,
    downloaded: 2,
    skipped: 0,
    failed: 0,
  });
  expect(await countCachedSongs(q, [s1.summary, s2.summary])).toBe(2);

  // Second run should hit 0 backend reads and skip both.
  const spy = vi.spyOn(backend, "read");
  const second = await cacheAllSongs(q, [s1.summary, s2.summary]);
  expect(second).toMatchObject({ done: 2, downloaded: 0, skipped: 2, failed: 0 });
  expect(spy).not.toHaveBeenCalled();
});

it("曲谱远端更新后会刷新缓存，单首失败不中断，且支持取消后续传", async () => {
  const backend = new MemoryBackend();
  const s1 = makeSong("u1", "2026-01-01T00:00:00.000Z");
  const s2 = makeSong("u2", "2026-01-01T00:00:00.000Z");
  const s3 = makeSong("u3", "2026-01-01T00:00:00.000Z");
  for (const s of [s1, s3]) {
    await backend.write(songPath(s.summary.id), json(s.meta));
    await backend.write(s.file, new Blob(["img"]));
    await backend.write(s.thumb, new Blob(["thumb"]));
  }
  // s2 intentionally missing media file on remote to simulate failure.
  await backend.write(songPath(s2.summary.id), json(s2.meta));

  const q = new Queue("offline-cache-2", backend);
  const res = await cacheAllSongs(q, [s1.summary, s2.summary, s3.summary], {
    concurrency: 1,
  });
  expect(res).toMatchObject({ done: 3, downloaded: 2, failed: 1 });
  expect(await countCachedSongs(q, [s1.summary, s2.summary, s3.summary])).toBe(2);

  // Remote updates s1 with a newer timestamp and extra page.
  const newFile = songPath("u1", "files/p002.jpg");
  const nextMeta: SongMeta = {
    ...s1.meta,
    updatedAt: "2026-01-02T00:00:00.000Z",
    pageCount: 2,
    source: { kind: "images", files: [s1.file, newFile] },
    pages: [
      { index: 0, aspect: 1.4, file: s1.file },
      { index: 1, aspect: 1.4, file: newFile },
    ],
  };
  const sha = (await backend.read(songPath("u1")))!.sha;
  await backend.write(songPath("u1"), json(nextMeta), sha);
  await backend.write(newFile, new Blob(["page2"]));
  const updatedSummary = { ...s1.summary, updatedAt: nextMeta.updatedAt, pageCount: 2 };
  expect(await countCachedSongs(q, [updatedSummary])).toBe(0);

  const ac = new AbortController();
  ac.abort();
  const aborted = await cacheAllSongs(q, [updatedSummary], { signal: ac.signal });
  expect(aborted.done).toBe(0);

  const resumed = await cacheAllSongs(q, [updatedSummary]);
  expect(resumed).toMatchObject({ done: 1, downloaded: 1, failed: 0 });
  expect(await countCachedSongs(q, [updatedSummary])).toBe(1);
});
