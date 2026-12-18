import type { JumpRule } from "../model";

export const MAX_SPEED = 60;

export const clamp = (n: number, min = 0, max = 1) =>
  Math.min(max, Math.max(min, n));

export function layout(aspects: number[], width: number) {
  const y = [0];
  for (const aspect of aspects) y.push(y.at(-1)! + aspect * width);
  function pixel(g: number) {
    const page = clamp(Math.floor(g), 0, aspects.length - 1);
    return y[page] + (g - page) * (y[page + 1] - y[page]);
  }
  function globalAt(px: number) {
    const i = y.findIndex((n) => n > px);
    const page = i < 0 ? aspects.length - 1 : Math.max(0, i - 1);
    return page + (px - y[page]) / (y[page + 1] - y[page]);
  }
  return { y, pixel, globalAt };
}

export const distance = (speed: number, width: number, dt: number) =>
  (((speed * width) / 1000) * dt) / 1000;

// Stop scrolling once the bottom of the last page reaches the bottom of the viewport
// (unless an enabled, unfired jump rule sits further down near the last line).
export function scrollEndPx(
  totalHeight: number,
  line: number,
  viewportHeight: number,
  pendingRuleFromPx = 0,
) {
  const flush = Math.max(0, line + totalHeight - viewportHeight);
  return Math.min(totalHeight, Math.max(flush, pendingRuleFromPx));
}

export function speedForDuration(normDistance: number, durationSec: number) {
  return clamp(
    Math.round(normDistance / Math.max(15, durationSec)),
    1,
    MAX_SPEED,
  );
}

export function recommendSpeed(
  aspects: number[],
  opts: {
    lineRatio?: number;
    viewportAspect?: number;
    jumpRules?: JumpRule[];
  } = {},
) {
  const norm = layout(aspects, 1000);
  const totalNorm = norm.y.at(-1) || 0;
  const lineRatio = opts.lineRatio ?? 0.3;
  const viewportAspect = opts.viewportAspect ?? 1.3;
  const baseScroll = Math.max(
    400,
    totalNorm - (1 - lineRatio) * viewportAspect * 1000,
  );
  let repeatNorm = 0;
  for (const r of opts.jumpRules || []) {
    if (!r.enabled || r.times < 1) continue;
    const fromPx = norm.pixel(r.from.page + r.from.y);
    const toPx = norm.pixel(r.to.page + r.to.y);
    if (fromPx > toPx) repeatNorm += (fromPx - toPx) * r.times;
  }
  const normDistance = baseScroll + repeatNorm;
  const effectivePages = (totalNorm + repeatNorm) / 1414;
  const durationSec =
    effectivePages <= 3
      ? Math.round(clamp(effectivePages * 62, 45, 195))
      : Math.round(Math.min(420, 195 + (effectivePages - 3) * 20));
  const speed = speedForDuration(normDistance, durationSec);
  const slow = clamp(Math.round(speed * 0.72), 1, MAX_SPEED);
  const fast = clamp(Math.round(speed * 1.3), 1, MAX_SPEED);
  return {
    speed,
    slow,
    fast,
    durationSec,
    normDistance,
    hasRepeats: repeatNorm > 0,
  };
}
