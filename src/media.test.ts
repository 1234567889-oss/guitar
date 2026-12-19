import { expect, it } from "vitest";
import { sniffMime, targetSize } from "./media";

const bytes = (s: string) => new TextEncoder().encode(s);

it("从文件头识别常见图片、HEIC/HEIF 和 PDF 格式", () => {
  expect(sniffMime(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe("image/jpeg");
  expect(
    sniffMime(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
  ).toBe("image/png");
  expect(sniffMime(bytes("RIFF\x00\x00\x00\x00WEBP"))).toBe("image/webp");
  expect(sniffMime(bytes("%PDF-1.7"))).toBe("application/pdf");
  expect(sniffMime(bytes("\x00\x00\x00\x18ftypheic\x00\x00\x00\x00"))).toBe(
    "image/heic",
  );
  expect(
    sniffMime(bytes("\x00\x00\x00\x18ftypmif1\x00\x00\x00\x00heic")),
  ).toBe("image/heic");
  expect(sniffMime(bytes("\x00\x00\x00\x18ftypavif\x00\x00\x00\x00"))).toBe(
    "image/avif",
  );
});

it("普通页按长边压缩，超长竖图保持可读宽度", () => {
  expect(targetSize(3000, 4200, 2400)).toEqual({ w: 1714, h: 2400 });
  const tall = targetSize(1080, 6000, 2400);
  expect(tall.w).toBe(1080);
  expect(tall.h).toBe(6000);
});
