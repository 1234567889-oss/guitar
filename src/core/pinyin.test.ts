import { expect, it } from "vitest";
import { matchesQuery } from "./pinyin";

it("支持中文直接搜索、英文搜索与拼音首字母搜索", () => {
  expect(matchesQuery("青花瓷 蒋吉他", "qhc")).toBe(true);
  expect(matchesQuery("慢慢喜欢你 莫文蔚", "mmxhn")).toBe(true);
  expect(matchesQuery("慢慢喜欢你 莫文蔚", "mww")).toBe(true);
  expect(matchesQuery("蒲公英的约定", "pgydyd")).toBe(true);
  expect(matchesQuery("南泽大介 指弹入门练习曲", "nzdj")).toBe(true);
  expect(matchesQuery("Call of Silence", "silence")).toBe(true);
  expect(matchesQuery("青花瓷", "qfl")).toBe(false);
});

it("多音字两种常见读音都能匹配", () => {
  expect(matchesQuery("指弹版", "zt")).toBe(true);
  expect(matchesQuery("弹唱谱", "tc")).toBe(true);
  expect(matchesQuery("最长的电影", "zcddy")).toBe(true);
  expect(matchesQuery("最长的电影", "zzddy")).toBe(true);
  expect(matchesQuery("音乐盒", "yyh")).toBe(true);
  expect(matchesQuery("快乐", "kl")).toBe(true);
});
