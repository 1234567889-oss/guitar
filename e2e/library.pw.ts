import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { unzipSync, strFromU8 } from "fflate";

test("移动端分类、批量移动、图片修订和备份", async ({ page: p }) => {
  await p.goto("./");
  const button = (name: string) => p.getByRole("button", { name, exact: true });
  const click = (name: string) => button(name).click();
  const text = (name: string) => p.getByText(name, { exact: true });
  const buffer = await p.screenshot();
  const image = { name: "指弹.png", mimeType: "image/png", buffer };
  await click("分类");
  for (const [action, name] of [
    ["新建文件夹", "练习"],
    ["新建子文件夹", "练习曲"],
    ["新建标签", "民谣"],
  ]) {
    p.once("dialog", (d) => d.accept(name));
    await click(action);
  }
  await click("练习曲");
  for (const title of ["曲一", "曲二"]) {
    await click("导入曲谱");
    await p.locator("input[multiple]").setInputFiles([image, image]);
    await button("旋转").first().click();
    await button("下移").first().click();
    await p.getByPlaceholder("输入曲名").fill(title);
    await p.getByPlaceholder("选填").fill("歌手" + title);
    await click("加入谱库");
    await expect(text(title)).toBeVisible();
  }
  await click("多选");
  await text("曲一").click();
  await text("曲二").click();
  await click("管理所选（2）");
  await p.locator("dialog select").last().selectOption({ label: "民谣" });
  await expect(p.locator("article").getByText("民谣")).toHaveCount(2);
  await click("多选");
  await text("曲一").click();
  await text("曲二").click();
  await click("管理所选（2）");
  await p.locator("dialog select").first().selectOption({ label: "未分类" });
  await expect(p.locator("article")).toHaveCount(0);
  await click("分类");
  await click("未分类");
  await p.getByPlaceholder(/搜索曲名/).fill("gsqy");
  await expect(p.locator("article")).toHaveCount(1);
  await p.getByPlaceholder(/搜索曲名/).fill("歌手曲一");
  await expect(p.locator("article")).toHaveCount(1);
  await click("曲谱菜单");
  await click("编辑资料与页面");
  await p.locator("input[multiple]").setInputFiles(image);
  await click("保存修改");
  await expect(p.locator("article")).toContainText("3 页");
  await click("设置");
  const download = p.waitForEvent("download");
  await click("导出全部数据");
  const entries = unzipSync(await readFile(await (await download).path()));
  const lib = JSON.parse(strFromU8(entries["library.json"]));
  const meta = JSON.parse(
    strFromU8(
      entries[
        "songs/" +
          lib.songs.find((s: { title: string }) => s.title === "曲一").id +
          "/meta.json"
      ],
    ),
  );
  expect(meta.pages).toHaveLength(3);
  expect(meta.pages[0].aspect).toBeGreaterThan(1);
  expect(meta.pages[1].aspect).toBeLessThan(1);
  expect(meta.folderId).toBeNull();
  expect(meta.tagIds).toEqual([lib.tags[0].id]);
  expect(
    Object.keys(entries).every(
      (path) => path === "library.json" || path.startsWith("songs/"),
    ),
  ).toBe(true);
  await click("关闭");
  // Star "曲一", reload app, and verify startup opens directly in "我的收藏".
  await p.getByRole("button", { name: "收藏", exact: true }).first().click();
  await p.reload();
  await expect(p.getByRole("heading", { name: "我的收藏" })).toBeVisible();
  await expect(p.locator("article")).toHaveCount(1);
  await expect(p.locator("article")).toContainText("曲一");
  await p.getByRole("button", { name: /全部曲谱/ }).first().click();
  await expect(p.locator("article")).toHaveCount(2);
});
