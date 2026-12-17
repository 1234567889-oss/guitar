import { Cache, type Entry } from "./cache";
import type { Backend } from "./github";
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
    public notify = (status: string, count: number) => {
      void status;
      void count;
    },
  ) {
    this.db = new Cache(name);
  }
  async count() {
    return this.db.files.where("dirty").equals(1).count();
  }
  async save(changes: Change[]) {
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
      this.schedule();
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
    if (!file) return old?.blob;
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
    const { path, blob } = row;
    const sha =
      blob || row.sha
        ? await this.backend.write(path, blob, row.sha)
        : undefined;
    const base = blob && path.endsWith(".json") ? await blob.text() : undefined;
    await this.db.transaction("rw", this.db.files, async () => {
      const now = await this.db.files.get(path);
      if (now)
        await this.db.files.put({
          ...now,
          sha,
          base,
          dirty: Number(now.rev !== row.rev),
        });
    });
  }
  sync() {
    if (!this.backend) return Promise.resolve();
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
      this.notify("正在同步", rows.length);
      for (const row of rows.sort((a, b) => priority(a) - priority(b)))
        await this.push(row);
      await this.read(indexPath, true);
      const count = await this.count();
      this.notify(count ? "等待同步" : "已同步", count);
      if (count) this.schedule();
    } catch (e) {
      this.notify(navigator.onLine ? String(e) : "已离线", await this.count());
      this.schedule(30000);
    }
  }
}
