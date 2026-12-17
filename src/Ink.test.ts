import { it, expect, vi } from "vitest";
vi.mock("./store", () => ({}));
import { touches } from "./Ink";
it("橡皮能命中两采样点之间，保持页宽归一化", () => {
  const stroke = {
    id: "x",
    page: 1,
    width: 0.002,
    color: "red",
    tool: "pen" as const,
    points: [
      [0, 0],
      [1, 1],
    ] as [number, number][],
  };
  expect(touches(stroke, [0.5, 0.5], 2, 0.02)).toBe(true);
  expect(touches(stroke, [0.5, 0.8], 2, 0.02)).toBe(false);
});
