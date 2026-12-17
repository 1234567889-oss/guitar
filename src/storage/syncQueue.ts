import { Cache, type Entry } from "./cache";
import { merge } from "./merge";
import { Conflict, type Backend } from "./github";
import { nanoid } from "nanoid";
export const json = (value: unknown) =>
  new Blob([JSON.stringify(value)], { type: "application/json" });
export const indexPath = "library.json";
export type Change = [string, Blob | null];
export class Queue {
  db: Cache;
  timer?: ReturnType<typeof setTimeout>;
  running?: Promise<void>;
  constructor(
    name: string,
    public backend?: Backend,
    public notify = (status: string, count: number, total?: number) => {
      void status;
      void count;
      void total;
    },
  ) {
    this.db = new Cache(name);
  }
  async count() {
    return this.db.files.where("dirty").equals(1).count();
  }
  async save(changes: Change[], immediate = false) {
    await this.db.transaction("rw", this.db.files, async () => {
      for (const [path, blob] of changes) {
        const old = await this.db.files.get(path);
        await this.db.files.put({
          ...old,
          path,
          blob,
          dirty: Number(!!this.backend),
          rev: nanoid(),
          time: new Date().toISOString(),
        });
      }
    });
    if (this.backend) {
      this.notify("等待同步", await this.count());
      if (immediate) void this.sync();
      else this.schedule();
    }
  }
  schedule(ms = 2000) {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.sync(), ms);
  }
  async read(path: string, refresh = false) {
    const old = await this.db.files.get(path);
    if (!this.backend || old?.dirty || (!refresh && old)) return old?.blob;
    const file = await this.backend.read(path);
    if (!file) {
      if (refresh && old && path.endsWith("/annotations.json")) {
        await this.db.transaction("rw", this.db.files, async () => {
          if ((await this.db.files.get(path))?.rev === old.rev)
            await this.db.files.delete(path);
        });
        return undefined;
      }
      return old?.blob;
    }
    const base = path.endsWith(".json") ? await file.blob.text() : undefined;
    return this.db.transaction("rw", this.db.files, async () => {
      const now = await this.db.files.get(path);
      if (now?.rev !== old?.rev) return now?.blob;
      await this.db.files.put({
        ...file,
        path,
        dirty: 0,
        rev: nanoid(),
        base,
        time: new Date().toISOString(),
      });
      return file.blob;
    });
  }
  async data<T>(path: string, refresh = false): Promise<T | undefined> {
    const blob = await this.read(path, refresh);
    return blob ? JSON.parse(await blob.text()) : undefined;
  }
  private async push(row: Entry) {
    if (!this.backend) return;
    const { path } = row;
    let { blob, sha } = row;
    if (!blob && !sha) sha = (await this.backend.read(path))?.sha;
    for (let attempt = 0; blob || sha; attempt++) {
      try {
        sha = await this.backend.write(path, blob, sha);
        break;
      } catch (e) {
        if (!(e instanceof Conflict) || attempt >= 4) throw e;
        const other = await this.backend.read(path);
        sha = other?.sha;
        if (!other || !blob) continue;
        if (!path.endsWith(".json")) {
          if (other.blob.size !== blob.size) throw e;
          break;
        }
        const remote = JSON.parse(await other.blob.text());
        blob = json(
          merge(
            row.base ? JSON.parse(row.base) : undefined,
            JSON.parse(await blob.text()),
            remote,
            row.time >= (remote.updatedAt || ""),
          ),
        );
      }
    }
    const base = blob && path.endsWith(".json") ? await blob.text() : undefined;
    // Reapply edits made during a conflicting upload on top of the merged version.
    // Blob.text() must run outside the short IndexedDB transaction.
    for (;;) {
      const now = await this.db.files.get(path);
      if (!now) return;
      const dirty = now.rev !== row.rev;
      let next = dirty ? now.blob : blob;
      if (dirty && now.blob && row.blob && blob !== row.blob && base) {
        next = json(
          merge(
            JSON.parse(await row.blob.text()),
            JSON.parse(await now.blob.text()),
            JSON.parse(base),
          ),
        );
      }
      const saved = await this.db.transaction("rw", this.db.files, async () => {
        if ((await this.db.files.get(path))?.rev !== now.rev) return false;
        await this.db.files.put({
          ...now,
          blob: next,
          sha,
          base,
          dirty: Number(dirty),
        });
        return true;
      });
      if (saved) return;
    }
  }
  sync() {
    if (!this.backend) return Promise.resolve();
    clearTimeout(this.timer);
    if (!this.running)
      this.running = this.flush().finally(() => {
        this.running = undefined;
      });
    return this.running;
  }
  private async flush() {
    const rows = await this.db.files.where("dirty").equals(1).toArray();
    const priority = (r: Entry) =>
      !r.blob ? 3 : r.path === indexPath ? 2 : r.path.endsWith(".json") ? 1 : 0;
    try {
      this.notify("正在同步", rows.length, rows.length);
      await this.backend?.checkPrivate?.();
      let remaining = rows.length;
      for (const row of rows.sort((a, b) => priority(a) - priority(b))) {
        await this.push(row);
        this.notify("正在同步", --remaining, rows.length);
      }
      await this.read(indexPath, true);
      const count = await this.count();
      this.notify(count ? "等待同步" : "已同步", count);
      if (count) this.schedule();
    } catch (e) {
      const message =
        e instanceof TypeError
          ? "无法连接 GitHub，请检查网络"
          : e instanceof Error
            ? e.message
            : "同步失败，请重试";
      this.notify(navigator.onLine ? message : "已离线", await this.count());
      this.schedule(30000);
    }
  }
}
