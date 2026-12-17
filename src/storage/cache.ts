import Dexie, { type Table } from "dexie";
export interface Entry {
  path: string;
  blob: Blob | null;
  sha?: string;
  base?: string;
  dirty: number;
  rev: string;
  time: string;
}
export class Cache extends Dexie {
  files!: Table<Entry, string>;
  constructor(name: string) {
    super("tabreader:" + name);
    this.version(1).stores({ files: "path,dirty" });
  }
}
