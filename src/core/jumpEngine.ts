import type { JumpRule, ScorePos } from "../model";
export type EngineState = {
  fired: Record<string, number>;
  pendingManual: { ruleId: string; armedAtG: number } | null;
};
export type Action =
  | { type: "none" | "dismissManual" }
  | { type: "jump"; ruleId: string; toG: number }
  | { type: "offerManual"; ruleId: string };
export interface Result {
  state: EngineState;
  action: Action;
}
export const reset = (): EngineState => ({ fired: {}, pendingManual: null });
export const at = ({ page, y }: ScorePos) => page + y;
export interface Options {
  globalTrigger: "auto" | "manual";
  isUserDrag: boolean;
  isJump: boolean;
  screenSpanG: number;
}
function eligible(r: JumpRule, s: EngineState) {
  return (
    r.enabled &&
    (s.fired[r.id] || 0) < r.times &&
    (!r.activateAfter || s.fired[r.activateAfter] > 0)
  );
}
function fire(r: JumpRule, s: EngineState): Result {
  return {
    state: {
      pendingManual: null,
      fired: { ...s.fired, [r.id]: (s.fired[r.id] || 0) + 1 },
    },
    action: { type: "jump", ruleId: r.id, toG: at(r.to) },
  };
}
export function confirmManual(rules: JumpRule[], s: EngineState): Result {
  const r = rules.find((r) => r.id === s.pendingManual?.ruleId);
  return r && eligible(r, s)
    ? fire(r, s)
    : {
        state: { ...s, pendingManual: null },
        action: { type: "dismissManual" },
      };
}
export function step(
  rules: JumpRule[],
  state: EngineState,
  prevG: number,
  currG: number,
  opts: Options,
): Result {
  const pending = state.pendingManual;
  const dismiss =
    !!pending && (opts.isJump || currG - pending.armedAtG > opts.screenSpanG);
  const idle: Result = {
    state: dismiss ? { ...state, pendingManual: null } : state,
    action: { type: dismiss ? "dismissManual" : "none" },
  };
  if (opts.isUserDrag || opts.isJump || prevG >= currG) return idle;
  const r = rules
    .filter(
      (r) => eligible(r, state) && prevG < at(r.from) && at(r.from) <= currG,
    )
    .sort((a, b) => at(a.from) - at(b.from))[0];
  if (!r) return idle;
  if ((r.trigger === "inherit" ? opts.globalTrigger : r.trigger) === "auto")
    return fire(r, state);
  return {
    state: { ...state, pendingManual: { ruleId: r.id, armedAtG: at(r.from) } },
    action: { type: "offerManual", ruleId: r.id },
  };
}
export function flip(
  rules: JumpRule[],
  state: EngineState,
  page: number,
  span: number,
  globalTrigger: Options["globalTrigger"],
): Result {
  if (state.pendingManual)
    return {
      state: { ...state, pendingManual: null },
      action: { type: "dismissManual" },
    };
  const candidates = rules.filter(
    (r) => r.from.page >= page && r.from.page < page + span,
  );
  return step(candidates, state, page - 0.01, page + span, {
    globalTrigger,
    isUserDrag: false,
    isJump: false,
    screenSpanG: span,
  });
}
