import { expect, it } from "vitest";
import { MemoryBackend, Conflict, validRepo } from "./github";
it("按 SHA 创建、更新、删除，拒绝旧版本", async () => {
  const b = new MemoryBackend(),
    blob = new Blob(["曲谱"]);
  const sha = await b.write("a", blob);
  expect(await (await b.read("a"))?.blob.text()).toBe("曲谱");
  const next = await b.write("a", blob, sha);
  await expect(b.write("a", blob, sha)).rejects.toThrow(Conflict);
  await b.write("a", null, next);
  expect(await b.read("a")).toBeUndefined();
});
it("限定仓库路径", () => {
  expect(validRepo("me/tabreader-data")).toBe(true);
  expect(validRepo("../x")).toBe(false);
});
