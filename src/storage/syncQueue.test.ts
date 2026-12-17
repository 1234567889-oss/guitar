import "fake-indexeddb/auto";
import { expect, it, vi } from "vitest";
import { MemoryBackend, GitHub } from "./github";
import { Queue, json, indexPath } from "./syncQueue";
import { merge } from "./merge";
it("不同字段合并，同字段按各首曲谱时间，保留新增与删除", () => {
  const old = { id: "a", title: "原", artist: "原", updatedAt: "1" };
  const result = merge(
    { songs: [old, { id: "c" }] },
    { songs: [{ ...old, title: "本机", updatedAt: "3" }, { id: "b" }] },
    {
      songs: [
        { ...old, title: "远端", artist: "他人", updatedAt: "2" },
        { id: "c" },
        { id: "d" },
      ],
    },
  );
  expect(result).toEqual({
    songs: [
      { ...old, title: "本机", artist: "他人", updatedAt: "3" },
      { id: "b" },
      { id: "d" },
    ],
  });
});
it("两设备并行修改，离线失败后重开队列重试", async () => {
  const b = new MemoryBackend(),
    a = new Queue("a", b),
    other = new Queue("b", b);
  await a.save([[indexPath, json({ songs: [{ id: "a" }] })]]);
  await a.sync();
  await other.read(indexPath);
  await a.save([[indexPath, json({ songs: [{ id: "a" }, { id: "b" }] })]]);
  await a.sync();
  await other.save([[indexPath, json({ songs: [{ id: "a" }, { id: "c" }] })]]);
  vi.spyOn(b, "write").mockRejectedValueOnce(Error("断网"));
  await other.sync();
  expect(await other.count()).toBe(1);
  clearTimeout(other.timer);
  other.db.close();
  const again = new Queue("b", b);
  await again.sync();
  expect(await again.count()).toBe(0);
  expect(await a.data(indexPath, true)).toEqual({
    songs: [{ id: "a" }, { id: "c" }, { id: "b" }],
  });
  clearTimeout(a.timer);
});
it("大文件走 raw，写入复用 SHA", async () => {
  const fetcher = vi
    .fn()
    .mockResolvedValueOnce(
      Response.json({ sha: "v", encoding: "none", size: 2000000 }),
    )
    .mockResolvedValueOnce(new Response("binary"))
    .mockResolvedValueOnce(Response.json({ content: { sha: "next" } }));
  vi.stubGlobal("fetch", fetcher);
  try {
    const b = new GitHub("me/data", "test");
    const file = await b.read("a.pdf");
    expect(await file?.blob.text()).toBe("binary");
    expect(fetcher.mock.calls[1][1].headers.Accept).toContain("raw");
    await b.write("a.pdf", file!.blob, file!.sha);
    expect(JSON.parse(fetcher.mock.calls[2][1].body).sha).toBe("v");
  } finally {
    vi.unstubAllGlobals();
  }
});

it("冲突重试期间继续修改，保留远端新增和本机最新编辑", async () => {
  const backend = new MemoryBackend();
  const device = new Queue("during-upload", backend);
  const initial = await backend.write(indexPath, json({ songs: [] }));
  await device.read(indexPath);
  await backend.write(indexPath, json({ songs: [{ id: "remote" }] }), initial);
  await device.save([
    [indexPath, json({ songs: [{ id: "local", title: "初稿" }] })],
  ]);
  const write = backend.write.bind(backend);
  vi.spyOn(backend, "write").mockImplementationOnce(async (...args) => {
    await device.save([
      [indexPath, json({ songs: [{ id: "local", title: "新标题" }] })],
    ]);
    return write(...args);
  });
  await device.sync();
  expect(await device.count()).toBe(1);
  await device.sync();
  expect(await device.count()).toBe(0);
  expect(await device.data(indexPath, true)).toEqual({
    songs: [{ id: "local", title: "新标题" }, { id: "remote" }],
  });
});
