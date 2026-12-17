import { expect, it } from "vitest";
import type { JumpRule } from "../model";
import { reset, step, flip, confirmManual } from "./jumpEngine";
const a: JumpRule = {
  id: "a",
  label: "反复",
  kind: "repeat",
  from: { page: 1, y: 0.5 },
  to: { page: 0, y: 0.2 },
  trigger: "inherit",
  enabled: true,
  times: 1,
};
const opts = {
  globalTrigger: "auto",
  isUserDrag: false,
  isJump: false,
  screenSpanG: 0.5,
} as const;
const once = step([a], reset(), 1, 1.5, opts);
it("单次反复", () => {
  expect(once.action).toEqual({ type: "jump", ruleId: "a", toG: 0.2 });
  expect(step([a], once.state, 1, 2, opts).action.type).toBe("none");
});
it("反复两次", () => {
  const r = { ...a, times: 2 };
  const s = step([r], once.state, 1, 2, opts).state;
  expect(s.fired.a).toBe(2);
  expect(step([r], s, 1, 2, opts).action.type).toBe("none");
});
it.each(["D.S. al Coda", "一房二房"])("%s 第二次经过才跳过中间段", (name) => {
  const b: JumpRule = {
    ...a,
    id: "b",
    kind: name === "一房二房" ? "custom" : "coda",
    from: { page: 0, y: 0.8 },
    to: { page: 2, y: 0 },
    activateAfter: "a",
  };
  const list = [
    b,
    { ...a, kind: name === "一房二房" ? ("repeat" as const) : ("ds" as const) },
  ];
  expect(step(list, reset(), 0, 1, opts).action.type).toBe("none");
  const s = step(list, reset(), 1, 2, opts).state;
  expect(step(list, s, 0.2, 1, opts).action).toEqual({
    type: "jump",
    ruleId: "b",
    toG: 2,
  });
});
it("手动放弃超过一屏，不计数；确认才计数", () => {
  const s = step([a], reset(), 1, 1.6, {
    ...opts,
    globalTrigger: "manual",
  }).state;
  expect(step([a], s, 1.6, 2, opts).state.pendingManual).toBeTruthy();
  expect(step([a], s, 2, 2.01, opts).state).toEqual(reset());
  expect(confirmManual([a], s).state).toEqual(once.state);
});
it("上下拖动、跳转本身、向上经过均忽略", () => {
  for (const [p, c, o] of [
    [2, 1, {}],
    [1, 2, { isJump: true }],
    [1, 2, { isUserDrag: true }],
    [2, 1, { isUserDrag: true }],
  ] as const)
    expect(step([a], reset(), p, c, { ...opts, ...o }).action.type).toBe(
      "none",
    );
});
it("重置后重新生效", () => {
  const s = reset();
  expect(s.fired).toEqual({});
  expect(step([a], s, 1, 2, opts)).toEqual(once);
});
it("同帧取最靠前的启用规则", () => {
  expect(
    step([a, { ...a, id: "b", from: { page: 0, y: 0.3 } }], reset(), 0, 2, opts)
      .state.fired,
  ).toEqual({ b: 1 });
});
it("双页在翻过时触发，手动放弃可继续", () => {
  expect(flip([a], reset(), 0, 2, "auto")).toEqual(once);
  const s = flip([a], reset(), 1, 1, "manual").state;
  expect(flip([a], s, 1, 1, "manual").state).toEqual(reset());
});
