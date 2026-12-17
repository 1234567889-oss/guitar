type Fields = Record<string, unknown>;
const object = (x: unknown): x is Fields =>
  typeof x === "object" && !!x && !Array.isArray(x);
const equal = (a: unknown, b: unknown) =>
  JSON.stringify(a) === JSON.stringify(b);
const keyed = (a: unknown[]): a is (Fields & { id: string })[] =>
  a.every((x) => object(x) && typeof x.id === "string");
// Three-way merge. An omitted property means deletion only if present in the common base.
export function merge(
  base: unknown,
  local: unknown,
  remote: unknown,
  localWins = true,
): unknown {
  if (equal(local, remote) || equal(base, remote)) return local;
  if (equal(base, local)) return remote;
  if (object(local) && object(remote)) {
    const before = object(base) ? base : {};
    const newer =
      local.updatedAt && remote.updatedAt
        ? String(local.updatedAt) >= String(remote.updatedAt)
        : localWins;
    const out: Fields = {};
    for (const key of new Set([
      ...Object.keys(local),
      ...Object.keys(remote),
    ])) {
      const value = merge(before[key], local[key], remote[key], newer);
      if (value !== undefined) out[key] = value;
    }
    return out;
  }
  if (
    Array.isArray(local) &&
    Array.isArray(remote) &&
    keyed(local) &&
    keyed(remote)
  ) {
    const index = (a: typeof local) => new Map(a.map((x) => [x.id, x]));
    const a = index(local),
      b = index(remote),
      c = index(Array.isArray(base) && keyed(base) ? base : []);
    return [...new Set([...a.keys(), ...b.keys()])]
      .map((id) => merge(c.get(id), a.get(id), b.get(id), localWins))
      .filter((x) => x !== undefined);
  }
  return localWins ? local : remote;
}
