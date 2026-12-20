import { test, expect } from "@playwright/test";
test("导入、滚动、翻页、重开", async ({ page: p }) => {
  const errors: string[] = [];
  p.on("pageerror", (e) => errors.push(e.message));
  await p.goto("./");
  const click = (name: string) =>
    p.getByRole("button", { name, exact: true }).click();
  const buffer = await p.screenshot();
  await click("导入曲谱");
  await p.locator("input[multiple]").setInputFiles(
    [1, 2, 3].map((i) => ({
      name: "测试谱" + i + ".png",
      mimeType: "image/png",
      buffer,
    })),
  );
  await click("加入谱库");
  await p.getByText("测试谱1").click();
  await click("加速");
  await click("播放");
  await expect
    .poll(() => p.locator(".viewport").evaluate((el) => el.scrollTop))
    .toBeGreaterThan(4);
  await click("暂停");
  await click("翻页");
  await click("下一页");
  await expect(p.getByText("2 / 3")).toBeVisible();
  await p.getByLabel("返回谱库").click();
  await p.getByText("测试谱1").click();
  await click("滚动");
  await expect(p.getByLabel("速度", { exact: true })).toHaveValue("46");
  await click("编辑跳转");
  await click("添加跳转");
  await click("反复");
  await p.mouse.click(180, 280);
  await p.mouse.click(180, 258);
  await click("保存跳转");
  await click("播放");
  await expect(p.getByText("反复1 1/1")).toBeVisible();
  await click("暂停");
  await click("重置轮次");
  await click("自动跳转");
  await click("播放");
  await click("↩ 跳回 反复1");
  await expect(p.getByText("反复1 1/1")).toBeVisible();
  await click("暂停");
  await click("重置轮次");
  await click("手动跳转");
  await expect(p.getByRole("button", { name: "主动跳转" })).toBeVisible();
  await p.getByRole("button", { name: "↩ 跳到 反复1" }).click();
  await expect(p.getByText("反复1 1/1")).toBeVisible();
  expect(errors).toEqual([]);
});
