import type { PDFDocumentProxy } from "pdfjs-dist";

const HEIC_BRANDS = new Set([
  "heic",
  "heix",
  "hevc",
  "hevx",
  "heim",
  "heis",
  "hevm",
  "hevs",
  "mif1",
  "msf1",
  "miaf",
]);

function ascii(bytes: Uint8Array, start: number, len: number) {
  let s = "";
  for (let i = start; i < start + len && i < bytes.length; i++)
    s += String.fromCharCode(bytes[i]);
  return s;
}

export function sniffMime(bytes: Uint8Array): string {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff)
    return "image/jpeg";
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47
  )
    return "image/png";
  if (
    bytes.length >= 12 &&
    ascii(bytes, 0, 4) === "RIFF" &&
    ascii(bytes, 8, 4) === "WEBP"
  )
    return "image/webp";
  if (bytes.length >= 4 && ascii(bytes, 0, 4) === "GIF8") return "image/gif";
  if (bytes.length >= 2 && bytes[0] === 0x42 && bytes[1] === 0x4d)
    return "image/bmp";
  if (bytes.length >= 5 && ascii(bytes, 0, 5) === "%PDF-")
    return "application/pdf";
  if (bytes.length >= 12 && ascii(bytes, 4, 4) === "ftyp") {
    const major = ascii(bytes, 8, 4).toLowerCase();
    if (major === "avif" || major === "avis") return "image/avif";
    if (HEIC_BRANDS.has(major)) return "image/heic";
    // Check compatible brands (bytes 16..min(bytes.length, 32))
    for (let i = 16; i + 4 <= Math.min(bytes.length, 40); i += 4) {
      const b = ascii(bytes, i, 4).toLowerCase();
      if (HEIC_BRANDS.has(b)) return "image/heic";
      if (b === "avif" || b === "avis") return "image/avif";
    }
  }
  return "";
}

export function isHeicHint(file: File, sniffed = "") {
  return (
    sniffed === "image/heic" ||
    /heic|heif/i.test(file.type) ||
    /\.(heic|heif)$/i.test(file.name)
  );
}

async function convertHeicToJpeg(blob: Blob): Promise<Blob> {
  const { heicTo } = await import("heic-to");
  return heicTo({ blob, type: "image/jpeg", quality: 0.92 });
}

// Materialize Android content:// picker files right away before the input is cleared,
// repair missing/wrong MIME from magic bytes, and convert HEIC/HEIF photos to JPEG.
export async function preparePickedFile(
  file: File,
  onConvert?: () => void,
): Promise<File> {
  const isPdfByName =
    file.type === "application/pdf" || /\.pdf$/i.test(file.name);
  if (isPdfByName && file.size > 50 * 1024 * 1024) return file;
  const header = new Uint8Array(await file.slice(0, 40).arrayBuffer());
  const sniffed = sniffMime(header);
  if (sniffed === "application/pdf" || isPdfByName) {
    if (!file.type)
      return new File([file], file.name, { type: "application/pdf" });
    return file;
  }
  const buf = await file.arrayBuffer();
  if (!buf.byteLength) throw Error("读取图片失败（文件内容为空），请重新选择");
  const type = sniffed || file.type || "image/jpeg";
  let stable: Blob = new Blob([buf], { type });
  if (isHeicHint(file, sniffed)) {
    onConvert?.();
    stable = await convertHeicToJpeg(stable);
    return new File(
      [stable],
      file.name.replace(/\.(heic|heif)$/i, ".jpg") || "photo.jpg",
      { type: "image/jpeg" },
    );
  }
  return new File([stable], file.name, { type });
}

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

export function targetSize(width: number, height: number, max = 2400) {
  const aspect = height / Math.max(1, width);
  // Keep ultra-tall stitched sheets (e.g. WeChat tabs) readable instead of shrinking width to ~300px.
  const s =
    max >= 1200 && aspect > 2.2
      ? Math.min(1, 1800 / width, (max * 3) / height)
      : Math.min(1, max / Math.max(width, height));
  return {
    w: Math.max(1, Math.round(width * s)),
    h: Math.max(1, Math.round(height * s)),
  };
}

function decodeViaImg(blob: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(Error("decode failed"));
    };
    img.src = url;
  });
}

async function decodeDrawable(
  blob: Blob,
): Promise<{ src: CanvasImageSource; width: number; height: number; close?: () => void }> {
  try {
    const bmp = await createImageBitmap(blob);
    return { src: bmp, width: bmp.width, height: bmp.height, close: () => bmp.close() };
  } catch {
    // Fallback 1: HTMLImageElement handles some EXIF/colorspace/tall-image edge cases.
  }
  try {
    const img = await decodeViaImg(blob);
    return { src: img, width: img.naturalWidth, height: img.naturalHeight };
  } catch {
    // Fallback 2: HEIC/HEIF conversion if browser cannot decode natively.
  }
  const header = new Uint8Array(await blob.slice(0, 40).arrayBuffer());
  const sniffed = sniffMime(header);
  const isIsoBmff = header.length >= 8 && ascii(header, 4, 4) === "ftyp";
  if (sniffed === "image/heic" || /heic|heif/i.test(blob.type) || isIsoBmff) {
    try {
      const converted = await convertHeicToJpeg(blob);
      const bmp = await createImageBitmap(converted);
      return {
        src: bmp,
        width: bmp.width,
        height: bmp.height,
        close: () => bmp.close(),
      };
    } catch {
      // Fall through to descriptive Chinese error below.
    }
  }
  const kind = sniffed || blob.type || "未知格式";
  const kb = Math.max(1, Math.round(blob.size / 1024));
  throw Error(
    "无法解码该图片（" +
      kind +
      "，" +
      kb +
      " KB）。可能是手机特殊格式（如 HEIF/实况图）或文件异常，请在相册截屏或另存为 JPG 后重试",
  );
}

export async function photo(file: Blob, rotation = 0, max = 2400) {
  const img = await decodeDrawable(file);
  try {
    const { w, h } = targetSize(img.width, img.height, max);
    const c = document.createElement("canvas");
    c.width = rotation % 180 ? h : w;
    c.height = rotation % 180 ? w : h;
    const ctx = c.getContext("2d")!;
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.translate(c.width / 2, c.height / 2);
    ctx.rotate((rotation * Math.PI) / 180);
    ctx.drawImage(img.src, -w / 2, -h / 2, w, h);
    return { blob: await jpeg(c), aspect: c.height / c.width };
  } finally {
    img.close?.();
  }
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
