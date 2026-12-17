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
    rendered = useRef(false),
    [url, setUrl] = useState(""),
    [loaded, setLoaded] = useState(false),
    [bad, setBad] = useState(false),
    [retry, setRetry] = useState(0);
  useEffect(() => {
    let stop = false,
      task: RenderTask | undefined,
      objectUrl = "";
    const c = ref.current;
    setLoaded(false);
    async function render() {
      if (!n) {
        const blob = await fileBlob(file);
        if (!stop) setUrl((objectUrl = URL.createObjectURL(blob)));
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
      if (!stop) {
        rendered.current = true;
        setLoaded(true);
      }
    }
    // Render immediately on first mount; only debounce subsequent width changes (zoom/rotate).
    const delay = n && rendered.current ? 100 : 0;
    const timer = setTimeout(
      () =>
        render().catch(() => {
          if (!stop) setBad(true);
        }),
      delay,
    );
    return () => {
      stop = true;
      clearTimeout(timer);
      task?.cancel();
      if (c) c.width = c.height = 0;
      URL.revokeObjectURL(objectUrl);
    };
  }, [file, n, n ? Math.round(width) : 0, retry]);
  if (bad)
    return (
      <div className="page-error">
        <button
          onClick={() => {
            setBad(false);
            setRetry(retry + 1);
          }}
        >
          第 {index + 1} 页加载失败，点击重试
        </button>
      </div>
    );
  return (
    <>
      {!loaded && <div className="page-shimmer" aria-hidden="true" />}
      {n ? (
        <canvas ref={ref} className={loaded ? "ready" : "pending"} />
      ) : url ? (
        <img
          src={url}
          className={loaded ? "ready" : "pending"}
          alt={"第 " + (index + 1) + " 页"}
          decoding="async"
          draggable={false}
          onLoad={() => setLoaded(true)}
        />
      ) : null}
    </>
  );
}
