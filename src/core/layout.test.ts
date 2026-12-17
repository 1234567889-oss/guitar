import { it, expect } from "vitest";
import { layout, distance } from "./layout";
it("异高页面上的坐标可往返，包括首尾", () => {
  const l = layout([1.4, 0.7, 2], 390);
  for (const g of [0, 0.9, 1, 1.5, 2.1, 3])
    expect(l.globalAt(l.pixel(g))).toBeCloseTo(g);
});
it("同样时间相同谱面进度", () => {
  for (const w of [320, 780, 1920])
    expect(layout([1], w).globalAt(distance(50, w, 2000))).toBeCloseTo(0.1);
});
