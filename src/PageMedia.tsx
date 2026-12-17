import { useEffect, useRef, useState } from "react";
import type { PDFDocumentProxy, RenderTask } from "pdfjs-dist";
import { openPdf } from "./media";
import { queue } from "./store";
import type { SongMeta } from "./model";
export const docs = new Map<string, Promise<PDFDocumentProxy>>();
const downloads = new Map<string, Promise<Blob>>();
export function fileBlob(path: string) {
  if (!downloads.has(path))
    downloads.set(
      path,
      download(path).finally(() => downloads.delete(path)),
    );
  return downloads.get(path)!;
}
async function download(path: string) {
  const blob = await queue.read(path);
  if (!blob) throw Error("文件未缓存");
  return blob;
}
export function PageMedia({
  meta,
  index,
  width,
}: {
  meta: SongMeta;
  index: number;
  width: number;
}) {
  const { source, pages } = meta,
    p = pages[index];
  const file =
    p.file || (source.kind === "images" ? source.files[index] : source.file);
  const n = p.pdfPage || (!p.file && source.kind === "pdf" ? index + 1 : 0);
  const ref = useRef<HTMLCanvasElement>(null),
    [url, setUrl] = useState(""),
    [bad, setBad] = useState(false),
    [retry, setRetry] = useState(0);
  useEffect(() => {
    let stop = false,
      task: RenderTask | undefined,
      url = "";
    const c = ref.current;
    async function render() {
      if (!n) {
        const blob = await fileBlob(file);
        if (!stop) setUrl((url = URL.createObjectURL(blob)));
        return;
      }
      if (!docs.has(file))
        docs.set(
          file,
          fileBlob(file)
            .then(openPdf)
            .catch((e) => {
              docs.delete(file);
              throw e;
            }),
        );
      const page = await (await docs.get(file)!).getPage(n);
      if (!c || stop) return;
      const viewport = page.getViewport({
        scale:
          Math.min(width * devicePixelRatio, Math.sqrt(5000000 / p.aspect)) /
          page.getViewport({ scale: 1 }).width,
      });
      c.width = viewport.width;
      c.height = viewport.height;
      task = page.render({ canvas: c, viewport });
      await task.promise;
      page.cleanup();
    }
    const timer = setTimeout(
      () =>
        render().catch(() => {
          if (!stop) setBad(true);
        }),
      n ? 100 : 0,
    );
    return () => {
      stop = true;
      clearTimeout(timer);
      task?.cancel();
      if (c) c.width = c.height = 0;
      URL.revokeObjectURL(url);
    };
  }, [file, n, n ? Math.round(width) : 0, retry]);
  if (bad)
    return (
      <button
        onClick={() => {
          setBad(false);
          setRetry(retry + 1);
        }}
      >
        第 {index + 1} 页加载失败，点击重试
      </button>
    );
  return n ? (
    <canvas ref={ref} />
  ) : url ? (
    <img
      src={url}
      alt={"第 " + (index + 1) + " 页"}
      loading="lazy"
      draggable={false}
    />
  ) : null;
}
