import { expect, it } from "vitest";
import { cleanTitle, isGenericFilename, pickTitleFromLines } from "./titleOcr";

it("能区分手机相册无意义文件名与有效曲谱文件名", () => {
  expect(isGenericFilename("2145")).toBe(true);
  expect(isGenericFilename("IMG_20261220_021015.jpg")).toBe(true);
  expect(isGenericFilename("mmexport1734567890.jpg")).toBe(true);
  expect(isGenericFilename("Screenshot_2026-12-20.png")).toBe(true);
  expect(isGenericFilename("青花瓷.pdf")).toBe(false);
  expect(isGenericFilename("测试谱1.png")).toBe(false);
});

it("清理曲名里的括号与吉他谱后缀", () => {
  expect(cleanTitle("[慢慢喜欢你]")).toBe("慢慢喜欢你");
  expect(cleanTitle("《海阔天空》指弹&改编by超级桂花糕.pdf")).toBe("海阔天空");
  expect(cleanTitle("01_晴天 吉他谱高清版.jpg")).toBe("晴天");
  expect(cleanTitle("慢 慢 喜 欢 你")).toBe("慢慢喜欢你");
});

it("从谱面顶部多行文本中准确挑出最大号曲名并跳过元数据与二维码噪点", () => {
  const title = pickTitleFromLines([
    { text: "旺", height: 22, y: 10, conf: 40 },
    { text: "[ 慢慢喜欢你 ]", height: 84, y: 24, conf: 82 },
    {
      text: "词:李荣浩 曲:李荣浩 | 原调:G 选调:G | 海量曲谱[大树音乐屋]公众号",
      height: 46,
      y: 120,
      conf: 90,
    },
  ]);
  expect(title).toBe("慢慢喜欢你");
});
