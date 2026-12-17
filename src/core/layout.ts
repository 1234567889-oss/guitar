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
