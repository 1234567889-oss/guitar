import type { PDFDocumentProxy } from "pdfjs-dist";

const GENERIC_NAME =
  /^(?:\d{2,}|(?:img|pxl|dsc|dcim|pic|photo|image|screenshot|screen|mmexport|wx_camera|wechat|micromsg|qq|save|download|temp|tmp|file|media|camera|capture|scan|doc|tab|score)[_\-\s\d]*|[0-9a-f]{16,}|[0-9a-f]{8}-[0-9a-f-]{27})$/i;

const META_NOISE =
  /(?:原调|选调|变调夹|capo|standard\s*tuning|调弦|公众号|微信|淘宝|店铺|微博|bilibili|youtube|海量曲谱|扫码|关注|制谱|编配|扒谱|曲谱网|音乐屋|吉他社|教学|演示|1\s*=\s*[A-G]|4\s*\/\s*4|3\s*\/\s*4|6\s*\/\s*8|^词\s*[:：]|^曲\s*[:：]|^原唱\s*[:：]|^演唱\s*[:：]|^作词|^作曲)/i;

export function isGenericFilename(filename: string): boolean {
  const stem = filename.replace(/\.[^.]+$/, "").trim();
  if (!stem) return true;
  if (GENERIC_NAME.test(stem)) return true;
  // Pure timestamps like 2026-12-20_02-15-30 or 20261220_123456
  if (/^[\d_\-\s()]+$/.test(stem)) return true;
  return false;
}

export function cleanTitle(raw: string): string {
  let s = raw
    .replace(/\.[^.\s]{2,5}$/, "")
    .replace(/([\u4e00-\u9fff])\s+(?=[\u4e00-\u9fff])/g, "$1")
    .trim();
  // Prefer text explicitly enclosed in 《...》, [...], or 【...】
  const bracketed = s.match(/[《【[]([^》】\]]{1,28})[》】\]]/);
  if (bracketed && /[\u4e00-\u9fffA-Za-z]/.test(bracketed[1])) {
    s = bracketed[1].trim();
  }
  s = s
    .replace(/^\d+[._、\-\s]+/, "")
    .replace(
      /[\s\-_+|/·]*(?:吉他谱|六线谱|指弹谱|弹唱谱|高清版?|pdf版?).*$/i,
      "",
    )
    .replace(/[\s\-_+|/·]+(?:曲谱|谱子|tab).*$/i, "")
    .replace(/[\s\-_+|/·]*(?:改编|制谱|编配|扒谱|cover|by)\b.*$/i, "")
    .replace(/^[[\]《》【】()（）\-_·•|:\s]+|[[\]《》【】()（）\-_·•|:\s]+$/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return s;
}

export interface HeaderLine {
  text: string;
  height: number;
  y: number;
  conf?: number;
}

export function pickTitleFromLines(lines: HeaderLine[]): string {
  const candidates: { text: string; score: number }[] = [];
  for (const line of lines) {
    if (line.conf !== undefined && line.conf < 20) continue;
    const raw = line.text.trim();
    if (!raw || META_NOISE.test(raw)) continue;
    const cleaned = cleanTitle(raw);
    if (!cleaned) continue;
    const cjk = (cleaned.match(/[\u4e00-\u9fff]/g) || []).length;
    const latin = (cleaned.match(/[A-Za-z]/g) || []).length;
    // Require at least 2 CJK chars or 3 Latin letters (avoid single-char border artifacts).
    if (cjk < 2 && latin < 3 && !(cjk === 1 && cleaned.length === 1 && line.height >= 40))
      continue;
    if (cleaned.length > 32) continue;
    // Prefer larger font height, higher confidence, and closer to top.
    const heightScore = line.height * 2.5;
    const topBonus = Math.max(0, 60 - line.y * 0.25);
    const confBonus = (line.conf ?? 80) * 0.4;
    const cjkBonus = cjk > 0 ? 25 : 0;
    const lengthPenalty = cleaned.length > 16 ? (cleaned.length - 16) * 3 : 0;
    candidates.push({
      text: cleaned,
      score: heightScore + topBonus + confBonus + cjkBonus - lengthPenalty,
    });
  }
  candidates.sort((a, b) => b.score - a.score);
  return candidates[0]?.text || "";
}

type OcrWorker = Awaited<
  ReturnType<(typeof import("tesseract.js"))["createWorker"]>
>;
let workerPromise: Promise<OcrWorker> | null = null;

async function getOcrWorker(): Promise<OcrWorker> {
  if (!workerPromise) {
    workerPromise = import("tesseract.js")
      .then(({ createWorker }) => createWorker("chi_sim+eng"))
      .catch((e) => {
        workerPromise = null;
        throw e;
      });
  }
  return workerPromise;
}

async function ocrCanvas(canvas: HTMLCanvasElement): Promise<string> {
  const worker = await getOcrWorker();
  const { data } = await worker.recognize(canvas, {}, { blocks: true });
  const lines: HeaderLine[] = [];
  for (const block of data.blocks || []) {
    for (const para of block.paragraphs || []) {
      for (const line of para.lines || []) {
        const words = (line.words || [])
          .filter((w) => w.confidence >= 25 || /[\u4e00-\u9fff]/.test(w.text))
          .map((w) => w.text);
        const text = words.join(" ").trim();
        const height = line.bbox ? line.bbox.y1 - line.bbox.y0 : 20;
        const y = line.bbox ? line.bbox.y0 : 0;
        if (text) lines.push({ text, height, y, conf: line.confidence });
      }
    }
  }
  const picked = pickTitleFromLines(lines);
  if (picked) return picked;
  // Fallback: raw lines if block parsing was sparse
  const fallback = data.text
    .split(/\r?\n/)
    .map((text, idx) => ({ text, height: 24, y: idx * 30, conf: 60 }));
  return pickTitleFromLines(fallback);
}

export async function detectTitleFromImage(blob: Blob): Promise<string> {
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    // Crop center-top title strip (x: 13%..87%, y: 0..14%) to avoid corner QR codes & tab staves.
    const sx = Math.round(img.naturalWidth * 0.13);
    const sw = Math.max(1, Math.round(img.naturalWidth * 0.74));
    const sh = Math.max(1, Math.round(img.naturalHeight * 0.14));
    const scale = Math.max(1.2, Math.min(2.4, 1400 / sw));
    const pad = 24;
    const w = Math.round(sw * scale);
    const h = Math.round(sh * scale);
    const c = document.createElement("canvas");
    c.width = w + pad * 2;
    c.height = h + pad * 2;
    const ctx = c.getContext("2d")!;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(img, sx, 0, sw, sh, pad, pad, w, h);
    return await ocrCanvas(c);
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function detectTitleFromPdf(doc: PDFDocumentProxy): Promise<string> {
  const page = await doc.getPage(1);
  const vp = page.getViewport({ scale: 1 });
  // 1. Fast path: embedded PDF text layer in the top 28% of page 1 (works offline in <50ms).
  try {
    const tc = await page.getTextContent();
    type Piece = { str: string; x: number; y: number; h: number };
    const pieces: Piece[] = [];
    for (const item of tc.items) {
      if (!("str" in item) || !item.str.trim()) continue;
      const tr = item.transform;
      const yFromTop = vp.height - tr[5];
      if (yFromTop < 0 || yFromTop > vp.height * 0.28) continue;
      const h = Math.hypot(tr[2], tr[3]) || Math.abs(tr[0]) || 12;
      pieces.push({ str: item.str, x: tr[4], y: yFromTop, h });
    }
    if (pieces.length) {
      pieces.sort((a, b) => a.y - b.y || a.x - b.x);
      const grouped: HeaderLine[] = [];
      for (const p of pieces) {
        const last = grouped.at(-1);
        if (last && Math.abs(p.y - last.y) <= Math.max(last.height, p.h) * 0.65) {
          last.text += " " + p.str;
          last.height = Math.max(last.height, p.h);
        } else {
          grouped.push({ text: p.str, height: p.h, y: p.y, conf: 95 });
        }
      }
      const fromText = pickTitleFromLines(grouped);
      if (fromText) return fromText;
    }
  } catch {
    // Fall through to rendered OCR.
  }
  // 2. Fallback for scanned image-only PDFs: render top center strip and OCR it.
  const fullScale = Math.max(1.5, Math.min(2.5, 1600 / vp.width));
  const fullVp = page.getViewport({ scale: fullScale });
  const full = document.createElement("canvas");
  full.width = Math.round(fullVp.width);
  full.height = Math.round(fullVp.height * 0.16);
  await page.render({ canvas: full, viewport: fullVp }).promise;
  page.cleanup();
  const sx = Math.round(full.width * 0.13);
  const sw = Math.max(1, Math.round(full.width * 0.74));
  const pad = 24;
  const crop = document.createElement("canvas");
  crop.width = sw + pad * 2;
  crop.height = full.height + pad * 2;
  const ctx = crop.getContext("2d")!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, crop.width, crop.height);
  ctx.drawImage(full, sx, 0, sw, full.height, pad, pad, sw, full.height);
  full.width = full.height = 0;
  return await ocrCanvas(crop);
}
