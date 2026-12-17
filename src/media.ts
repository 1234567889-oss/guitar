import type { PDFDocumentProxy } from "pdfjs-dist";
export async function openPdf(blob: Blob) {
  if (blob.size > 50 * 1024 * 1024) throw Error("PDF 不能超过 50 MB");
  const pdf = await import("pdfjs-dist");
  pdf.GlobalWorkerOptions.workerSrc = (
    await import("pdfjs-dist/build/pdf.worker.min.mjs?url")
  ).default;
  return pdf.getDocument({ data: await blob.arrayBuffer() }).promise;
}
export function jpeg(c: HTMLCanvasElement) {
  return new Promise<Blob>((resolve, reject) =>
    c.toBlob(
      (b) => (b ? resolve(b) : reject(Error("图片压缩失败"))),
      "image/jpeg",
      0.85,
    ),
  );
}
export async function photo(file: Blob, rotation = 0, max = 2400) {
  const img = await createImageBitmap(file);
  const s = Math.min(1, max / Math.max(img.width, img.height)),
    w = Math.round(img.width * s),
    h = Math.round(img.height * s);
  const c = document.createElement("canvas");
  c.width = rotation % 180 ? h : w;
  c.height = rotation % 180 ? w : h;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "white";
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.translate(c.width / 2, c.height / 2);
  ctx.rotate((rotation * Math.PI) / 180);
  ctx.drawImage(img, -w / 2, -h / 2, w, h);
  img.close();
  return { blob: await jpeg(c), aspect: c.height / c.width };
}
export async function pdfThumb(doc: PDFDocumentProxy) {
  const first = await doc.getPage(1),
    c = document.createElement("canvas");
  const viewport = first.getViewport({
    scale: 320 / first.getViewport({ scale: 1 }).width,
  });
  c.width = viewport.width;
  c.height = viewport.height;
  await first.render({ canvas: c, viewport }).promise;
  return jpeg(c);
}
