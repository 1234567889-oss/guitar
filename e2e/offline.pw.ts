import { test, expect, type Page } from "@playwright/test";
test("PDF 虚拟化、标注和断网重载", async ({ page: p, context }) => {
  const errors: string[] = [];
  p.on("pageerror", (e) => errors.push(e.message));
  const click = (name: string) =>
    p.getByRole("button", { name, exact: true }).click();
  await p.setContent(
    Array.from(
      { length: 20 },
      (_, i) => '<h1 style="break-before:page">TAB ' + i + "</h1>",
    ).join(""),
  );
  const buffer = await p.pdf();
  await p.goto("./");
  await p.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await p.screenshot({ path: "test-results/home.png" });
  await click("导入曲谱");
  await p
    .locator("input[multiple]")
    .setInputFiles({ name: "指弹.pdf", mimeType: "application/pdf", buffer });
  await click("加入谱库");
  await p.getByText("指弹", { exact: true }).click();
  await expect(p.getByText("1 / 20")).toBeVisible();
  await expect(p.locator("canvas").first()).toHaveAttribute(
    "width",
    /^[1-9]\d+/,
  );
  expect(await p.locator(".leaf").count()).toBeLessThan(7);
  await click("标注");
  await p.mouse.move(100, 330);
  await p.mouse.down();
  await p.mouse.move(285, 410, { steps: 10 });
  await p.mouse.up();
  await expect(p.locator(".ink")).toHaveCount(1);
  await click("撤销");
  await expect(p.locator(".ink")).toHaveCount(0);
  await click("重做");
  await click("完成");
  await p.screenshot({ path: "test-results/reader.png" });
  await context.setOffline(true);
  await p.reload();
  await expect(p.locator(".ink")).toHaveCount(1);
  await expect
    .poll(() =>
      p
        .locator("canvas:not(.ink)")
        .first()
        .evaluate((el: HTMLCanvasElement) => el.width),
    )
    .toBeGreaterThan(300);
  await p.mouse.move(100, 400);
  await p.mouse.wheel(0, 5000);
  await expect(p.locator('[data-page="0"]')).toHaveCount(0);
  expect(errors).toEqual([]);
});
test("模拟 GitHub，离线修改后自动上传，第二个浏览器可读", async ({
  page,
  browser,
  baseURL,
}) => {
  const store = new Map<string, { sha: string; content: string }>();
  let version = 0,
    offline = false;
  async function setup(p: Page) {
    await p.route("https://api.github.com/**", async (route) => {
      if (offline) return route.abort();
      const req = route.request(),
        key = req.url().split("/contents/")[1];
      if (!key) return route.fulfill({ json: { private: true } });
      const file = store.get(key);
      if (req.method() === "GET")
        return file
          ? route.fulfill({ json: { ...file, encoding: "base64" } })
          : route.fulfill({ status: 404 });
      const body = req.postDataJSON();
      if (file?.sha !== body.sha) return route.fulfill({ status: 409 });
      if (req.method() === "DELETE") {
        store.delete(key);
        return route.fulfill({ json: { content: null } });
      }
      const sha = String(++version);
      store.set(key, { sha, content: body.content });
      return route.fulfill({ json: { content: { sha } } });
    });
    await p.goto(baseURL!);
    const click = (name: string) =>
      p.getByRole("button", { name, exact: true }).click();
    await click("设置");
    await p.getByLabel(/演示模式/).uncheck();
    await p.getByLabel("私有仓库", { exact: true }).fill("me/test");
    await p.getByLabel("访问令牌", { exact: true }).fill("test");
    await click("测试读写权限");
    await expect(p.getByText("读写成功")).toBeVisible();
    await click("保存设置");
    await expect(p.getByText("已同步", { exact: true })).toBeVisible();
    return click;
  }
  const click = await setup(page);
  const buffer = await page.screenshot();
  offline = true;
  await page.context().setOffline(true);
  await click("导入曲谱");
  await page
    .locator("input[multiple]")
    .setInputFiles({ name: "跨设备.png", mimeType: "image/png", buffer });
  await click("加入谱库");
  await page.getByText("跨设备", { exact: true }).click();
  await click("加速");
  await click("标注");
  await page.mouse.click(120, 355);
  await click("完成");
  await page.getByLabel("返回谱库").click();
  await expect(page.getByText(/待同步 [1-9]/)).toBeVisible();
  offline = false;
  await page.context().setOffline(false);
  await expect
    .poll(() => store.has("library.json"), { timeout: 10000 })
    .toBeTruthy();
  const other = await browser.newPage({
    viewport: { width: 850, height: 920 },
  });
  await setup(other);
  await other.getByText("跨设备", { exact: true }).click();
  await expect(other.getByLabel("速度", { exact: true })).toHaveValue("46");
  await expect(other.locator(".ink")).toHaveCount(1);
  await expect(other.locator("img")).toHaveCount(1);

  // Verify live cross-device sync + one-tap offline bulk cache + offline instant open.
  await other.getByLabel("返回谱库").click();
  const commitsBefore = version;
  await click("导入曲谱");
  await page
    .locator("input[multiple]")
    .setInputFiles({ name: "新传曲谱.png", mimeType: "image/png", buffer });
  await click("加入谱库");
  await expect
    .poll(
      () => {
        const lib = store.get("library.json");
        return lib ? Buffer.from(lib.content, "base64").toString("utf8") : "";
      },
      { timeout: 10000 },
    )
    .toContain("新传曲谱");
  // Already-open second device taps top-right sync status to pull immediately.
  await other.getByRole("button", { name: "已同步", exact: true }).click();
  await expect(other.getByText("新传曲谱", { exact: true })).toBeVisible();
  // One-tap cache all songs onto the second device, then open offline.
  await other.getByRole("button", { name: "设置", exact: true }).click();
  await other
    .getByRole("button", { name: /缓存全部曲谱/ })
    .click();
  await expect(other.getByText(/全部 2 首已缓存到本机/)).toBeVisible({
    timeout: 10000,
  });
  await other.getByRole("button", { name: "关闭", exact: true }).click();
  offline = true;
  await other.context().setOffline(true);
  const commitsAfterUpload = version;
  await other.getByText("新传曲谱", { exact: true }).click();
  await expect(other.locator(".reader")).toBeVisible();
  await expect(other.locator("img")).toHaveCount(1);
  // Opening a song locally should not create extra GitHub commits.
  expect(commitsAfterUpload).toBeGreaterThan(commitsBefore);
  expect(version).toBe(commitsAfterUpload);
  await other.close();
});
