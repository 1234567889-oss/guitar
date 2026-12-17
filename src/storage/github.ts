export interface Remote {
  blob: Blob;
  sha: string;
}
export interface Backend {
  checkPrivate?(): Promise<void>;
  read(path: string): Promise<Remote | undefined>;
  write(
    path: string,
    blob: Blob | null,
    sha?: string,
  ): Promise<string | undefined>;
}
export class Conflict extends Error {
  constructor() {
    super("版本冲突，请重新同步");
  }
}
export class MemoryBackend implements Backend {
  files = new Map<string, Remote>();
  version = 0;
  async read(path: string) {
    return this.files.get(path);
  }
  async write(path: string, blob: Blob | null, sha?: string) {
    if (this.files.get(path)?.sha !== sha) throw new Conflict();
    if (!blob) {
      this.files.delete(path);
      return;
    }
    const id = String(++this.version);
    this.files.set(path, { blob, sha: id });
    return id;
  }
}
export function validRepo(repo: string) {
  return (
    /^[\w-]+\/[\w.-]+$/.test(repo) && ![".", ".."].includes(repo.split("/")[1])
  );
}
async function base64(blob: Blob) {
  const bytes = new Uint8Array(await blob.arrayBuffer()),
    parts = [];
  for (let i = 0; i < bytes.length; i += 24576)
    parts.push(btoa(String.fromCharCode(...bytes.subarray(i, i + 24576))));
  return parts.join("");
}
export class GitHub implements Backend {
  constructor(
    private repo: string,
    private token: string,
  ) {
    if (!validRepo(repo) || !token)
      throw Error("请填写用户名/仓库名和访问令牌");
  }
  private async request(
    path: string,
    method = "GET",
    body?: object,
    raw = false,
  ) {
    if (path.split("/").some((x) => x === "." || x === ".."))
      throw Error("无效路径");
    const response = await fetch(
      "https://api.github.com/repos/" +
        this.repo +
        (path
          ? "/contents/" + path.split("/").map(encodeURIComponent).join("/")
          : ""),
      {
        method,
        headers: {
          Authorization: "Bearer " + this.token,
          Accept: raw
            ? "application/vnd.github.raw+json"
            : path && method === "GET"
              ? "application/vnd.github.object+json"
              : "application/vnd.github+json",
          "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
        cache: "no-store",
        signal: AbortSignal.timeout(180000),
      },
    );
    if (method === "GET" && response.status === 404 && path) return;
    if ([409, 422].includes(response.status)) throw new Conflict();
    if (!response.ok)
      throw Error(
        "GitHub 请求失败（" +
          response.status +
          "），请检查仓库、令牌权限及网络",
      );
    return response;
  }
  async read(path: string) {
    const res = await this.request(path);
    if (!res) return;
    const { sha, size, content, encoding } = await res.json();
    const type = path.endsWith(".pdf")
      ? "application/pdf"
      : path.endsWith(".json")
        ? "application/json"
        : "image/jpeg";
    if (size > 1000000 || encoding !== "base64") {
      const raw = await this.request(path, "GET", undefined, true);
      if (!raw) throw Error("文件已变动，请重试");
      const data = await raw.blob();
      return { sha, blob: data.slice(0, data.size, type) };
    }
    return {
      sha,
      blob: new Blob([Uint8Array.from(atob(content), (c) => c.charCodeAt(0))], {
        type,
      }),
    };
  }
  async write(path: string, blob: Blob | null, sha?: string) {
    const response = await this.request(path, blob ? "PUT" : "DELETE", {
      message: "弦页 · " + path,
      sha,
      content: blob ? await base64(blob) : undefined,
    });
    return (await response?.json()).content?.sha as string | undefined;
  }
  async checkPrivate() {
    const info = await (await this.request(""))!.json();
    if (!info.private) throw Error("请使用私有数据仓库");
  }
  async test() {
    await this.checkPrivate();
    const path = "connection-" + crypto.randomUUID() + ".txt";
    const sha = await this.write(path, new Blob(["ok"]));
    await this.write(path, null, sha);
  }
}
