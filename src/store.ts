import { create } from "zustand";
import type { Library, SongMeta, SongSummary } from "./model";
import { Queue, indexPath, json, type Change } from "./storage/syncQueue";
import { GitHub } from "./storage/github";
export const key = "tabreader-" + import.meta.env.BASE_URL;
export const config = {
  demo: true,
  repo: "",
  token: "",
  theme: "system",
  line: 0.3,
  trigger: "auto" as "manual" | "auto",
  resume: true,
  pin: "",
  ...(JSON.parse(localStorage.getItem(key) || "{}") as Record<string, never>),
};
document.documentElement.dataset.theme = config.theme;
const empty: Library = {
  version: 1,
  songs: [],
  folders: [],
  tags: [],
  updatedAt: "",
};
export const useStore = create(() => ({
  lib: empty,
  status: config.demo ? "仅本地" : "连接中",
  count: 0,
  total: 0,
  ready: false,
}));
export const queue = new Queue(
  config.demo ? "demo" : config.repo.toLowerCase(),
  config.demo ? undefined : new GitHub(config.repo, config.token),
  (status, count, total = 0) => {
    useStore.setState({ status, count, total });
    if (status === "已同步") void reload();
  },
);
export function errorText(e: unknown) {
  return e instanceof TypeError
    ? "操作失败，请检查网络或文件格式"
    : e instanceof Error
      ? e.message
      : String(e);
}
export function warn(e: unknown) {
  alert(errorText(e));
}
async function reload() {
  const cache = await queue.db.files.get(indexPath);
  const lib: Library | undefined = cache?.blob
    ? JSON.parse(await cache.blob.text())
    : undefined;
  useStore.setState({ lib: lib || empty, ready: true });
}
export async function start() {
  await reload();
  void queue.sync();
  window.addEventListener("online", () => void queue.sync());
}
export const pathOf = (id: string, name = "meta.json") =>
  "songs/" + id + "/" + name;
export const filesOf = (m: SongMeta) => [
  ...new Set(
    [
      ...(m.source.kind === "images" ? m.source.files : [m.source.file]),
      ...m.pages.map((p) => p.file),
      m.thumbPath,
    ].filter((x): x is string => !!x),
  ),
];
export const now = () => new Date().toISOString();
export const current = () => useStore.getState().lib;
export async function getSong(id: string) {
  const summary = current().songs.find((s) => s.id === id);
  if (!summary) throw Error("未找到这首曲谱");
  let meta = await queue.data<SongMeta>(pathOf(id));
  if (!meta || summary.updatedAt > meta.updatedAt)
    try {
      meta = (await queue.data<SongMeta>(pathOf(id), true)) || meta;
    } catch (e) {
      if (!meta) throw e;
    }
  if (!meta) throw Error("本机暂未缓存，请联网打开");
  return { ...meta, ...summary };
}
export async function saveLibrary(lib: Library, changes: Change[] = []) {
  const updated = { ...lib, updatedAt: now() };
  useStore.setState({ lib: updated });
  try {
    await queue.save([...changes, [indexPath, json(updated)]]);
  } catch (e) {
    await reload();
    throw e;
  }
}
export function saveSong(m: SongMeta, changes: Change[] = []) {
  const {
    id,
    title,
    artist,
    folderId,
    tagIds,
    pageCount,
    thumbPath,
    createdAt,
    lastOpenedAt,
  } = m;
  const summary: SongSummary = {
    id,
    title,
    artist,
    folderId,
    tagIds,
    pageCount,
    thumbPath,
    createdAt,
    lastOpenedAt,
    updatedAt: now(),
  };
  const lib = current();
  return saveLibrary(
    { ...lib, songs: [summary, ...lib.songs.filter((s) => s.id !== id)] },
    [...changes, [pathOf(id), json({ ...m, ...summary })]],
  );
}
export async function batch(
  ids: string[],
  edit?: (s: SongSummary) => SongSummary,
  lib = current(),
) {
  const changes: Change[] = [];
  const songs = lib.songs.filter((s) => !ids.includes(s.id));
  for (const id of ids) {
    const m = await getSong(id);
    if (edit) {
      const s = {
        ...edit(lib.songs.find((x) => x.id === id)!),
        updatedAt: now(),
      };
      songs.push(s);
      changes.push([pathOf(id), json({ ...m, ...s })]);
    } else
      for (const p of [
        ...filesOf(m),
        pathOf(id),
        pathOf(id, "annotations.json"),
      ]) {
        changes.push([p, null]);
      }
  }
  await saveLibrary({ ...lib, songs }, changes);
}
