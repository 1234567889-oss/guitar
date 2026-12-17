import { zipSync } from "fflate";
import { current, getSong, filesOf, pathOf, queue } from "../store";
import { indexPath } from "./syncQueue";
export async function backup() {
  const entries: Record<string, Uint8Array> = {};
  const lib = current();
  entries[indexPath] = new TextEncoder().encode(JSON.stringify(lib));
  for (const song of lib.songs) {
    const meta = await getSong(song.id);
    entries[pathOf(song.id)] = new TextEncoder().encode(JSON.stringify(meta));
    for (const path of [
      ...filesOf(meta),
      pathOf(song.id, "annotations.json"),
    ]) {
      const file = await queue.read(path);
      if (file) entries[path] = new Uint8Array(await file.arrayBuffer());
      else if (!path.endsWith("annotations.json"))
        throw Error("部分曲谱未缓存，请联网后重试");
    }
  }
  const link = document.createElement("a");
  link.href = URL.createObjectURL(
    new Blob([new Uint8Array(zipSync(entries, { level: 0 }))], {
      type: "application/zip",
    }),
  );
  link.download = "弦页-" + new Date().toISOString().slice(0, 10) + ".zip";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10000);
}
