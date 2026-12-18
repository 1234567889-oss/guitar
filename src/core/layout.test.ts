import { it, expect } from "vitest";
import {
  layout,
  distance,
  scrollEndPx,
  recommendSpeed,
  speedForDuration,
  MAX_SPEED,
} from "./layout";

it("异高页面上的坐标可往返，包括首尾", () => {
  const l = layout([1.4, 0.7, 2], 390);
  for (const g of [0, 0.9, 1, 1.5, 2.1, 3])
    expect(l.globalAt(l.pixel(g))).toBeCloseTo(g);
});

it("同样时间相同谱面进度", () => {
  for (const w of [320, 780, 1920])
    expect(layout([1], w).globalAt(distance(50, w, 2000))).toBeCloseTo(0.1);
});

it("滚动到谱子底边即停，不滚出底部黑边；但保留末尾未触发的反复点", () => {
  // 4 pages of 1100px = 4400px, viewport 1000px, reading line 300px -> stop at 3700px
  expect(scrollEndPx(4400, 300, 1000)).toBe(3700);
  // Short 1-page score fits on screen -> stop at 0
  expect(scrollEndPx(600, 300, 1000)).toBe(0);
  // Unfired repeat rule at 4200px extends stop just enough to fire
  expect(scrollEndPx(4400, 300, 1000, 4200)).toBe(4200);
});

it("推荐速度落在常用区间并支持按曲长计算", () => {
  const fourPages = recommendSpeed([1.414, 1.414, 1.414, 1.414], {
    lineRatio: 0.3,
    viewportAspect: 1.4,
  });
  expect(fourPages.speed).toBeGreaterThanOrEqual(15);
  expect(fourPages.speed).toBeLessThanOrEqual(35);
  expect(fourPages.slow).toBeLessThan(fourPages.speed);
  expect(fourPages.fast).toBeGreaterThan(fourPages.speed);
  expect(fourPages.fast).toBeLessThanOrEqual(MAX_SPEED);
  // Shorter duration produces faster speed
  expect(speedForDuration(fourPages.normDistance, 150)).toBeGreaterThan(
    speedForDuration(fourPages.normDistance, 240),
  );
});
