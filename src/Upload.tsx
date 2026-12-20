import { useRef, useState } from "react";
import {
  Camera,
  Files,
  ImagePlus,
  ArrowUp,
  ArrowDown,
  RotateCw,
  Sparkles,
  X,
} from "lucide-react";
import { nanoid } from "nanoid";
import { Sheet, Thumb } from "./common";
import { photo, openPdf, pdfThumb, preparePickedFile } from "./media";
import {
  cleanTitle,
  detectTitleFromImage,
  detectTitleFromPdf,
  isGenericFilename,
} from "./core/titleOcr";
import {
  config,
  filesOf,
  now,
  pathOf,
  saveSong,
  useStore,
  errorText,
} from "./store";
import type { SongMeta } from "./model";
import type { Change } from "./storage/syncQueue";
type Item = { file: File; angle: number; id: string };
const isPDF = (f: File) =>
  f.type === "application/pdf" || /\.pdf$/i.test(f.name);
const isImage = (f: File) =>
  f.type.startsWith("image/") ||
  /\.(jpe?g|png|webp|bmp|gif|avif|heic|heif)$/i.test(f.name) ||
  (!f.type && !/\.[a-z0-9]{2,5}$/i.test(f.name));
export default function Upload({
  song,
  folder,
  defaultFavorite = false,
  close,
}: {
  song?: SongMeta;
  folder: string;
  defaultFavorite?: boolean;
  close: () => void;
}) {
  const lib = useStore((s) => s.lib);
  const [title, setTitle] = useState(song?.title || ""),
    [artist, setArtist] = useState(song?.artist || ""),
    [folderId, setFolderId] = useState(song ? song.folderId || "" : folder),
    [favorite, setFavorite] = useState(
      song ? !!song.favorite : defaultFavorite,
    );
  const [tags, setTags] = useState(song?.tagIds || []),
    [items, setItems] = useState<Item[]>([]),
    [mode, setMode] = useState("append"),
    [progress, setProgress] = useState(-1),
    [preparing, setPreparing] = useState(""),
    [recognizing, setRecognizing] = useState(false),
    [error, setError] = useState("");
  const userEditedTitle = useRef(!!song?.title);
  const [drag, setDrag] = useState(0),
    [start, setStart] = useState(0);
  async function recognizeTitle(file: File, force = false) {
    setRecognizing(true);
    try {
      let detected = "";
      if (isPDF(file)) {
        const doc = await openPdf(file);
        try {
          detected = await detectTitleFromPdf(doc);
        } finally {
          await doc.destroy();
        }
      } else {
        detected = await detectTitleFromImage(file);
      }
      if (detected && (force || !userEditedTitle.current)) {
        setTitle(detected);
      } else if (force && !detected) {
        setError("未能从谱面顶部识别出谱名，请手动输入");
      }
    } catch {
      if (force) setError("谱名识别失败，请检查网络或手动输入");
    } finally {
      setRecognizing(false);
    }
  }
  async function pick(fileList: FileList | null) {
    const raw = Array.from(fileList || []);
    if (!raw.length) return;
    setError("");
    setPreparing("正在读取所选文件…");
    try {
      const prepared: Item[] = [];
      for (const f of raw) {
        const ready = await preparePickedFile(f, () =>
          setPreparing("正在转换 HEIC/HEIF 照片…"),
        );
        prepared.push({ file: ready, angle: 0, id: nanoid() });
      }
      const next = [...items, ...prepared];
      if (next.some((i) => !isPDF(i.file) && !isImage(i.file)))
        return setError("请选择 JPG、PNG、WEBP、HEIC 图片或 PDF");
      if (next.some((i) => isPDF(i.file)) && next.length !== 1)
        return setError("每次请选择一个 PDF 或多张图片");
      if (next.some((i) => isPDF(i.file) && i.file.size > 50 * 1024 * 1024))
        return setError("PDF 不能超过 50 MB");
      setItems(next);
      if (!title && !userEditedTitle.current && next.length) {
        const first = next[0].file;
        if (!isGenericFilename(first.name)) {
          setTitle(cleanTitle(first.name) || first.name.replace(/\.[^.]+$/, ""));
        } else {
          void recognizeTitle(first, false);
        }
      }
    } catch (e) {
      setError(errorText(e));
    } finally {
      setPreparing("");
    }
  }
  function move(from: number, to: number) {
    const a = items.slice();
    a.splice(to, 0, ...a.splice(from, 1));
    setItems(a);
  }
  async function submit() {
    setProgress(0);
    setError("");
    try {
      const id = song?.id || nanoid(),
        changes: Change[] = [],
        pages: SongMeta["pages"] = [];
      const name = (ext: string) => pathOf(id, "files/" + nanoid() + ext);
      let thumbPath = song?.thumbPath;
      const replaceAll = !song || (mode === "all" && items.length > 0);
      const cover = replaceAll || (mode === "replace" && start === 0);
      if (items.length && isPDF(items[0].file)) {
        const file = name(".pdf"),
          blob = items[0].file,
          doc = await openPdf(blob);
        try {
          for (let n = 1; n <= doc.numPages; n++) {
            const v = (await doc.getPage(n)).getViewport({ scale: 1 });
            pages.push({
              index: n - 1,
              file,
              pdfPage: n,
              aspect: v.height / v.width,
            });
            setProgress((n / doc.numPages) * 90);
          }
          changes.push([file, blob]);
          if (cover)
            changes.push([(thumbPath = name(".jpg")), await pdfThumb(doc)]);
        } finally {
          await doc.destroy();
        }
      } else
        for (const { file, angle } of items) {
          const { blob, aspect } = await photo(file, angle),
            path = name(".jpg");
          if (!pages.length && cover)
            changes.push([
              (thumbPath = name(".jpg")),
              (await photo(blob, 0, 320)).blob,
            ]);
          changes.push([path, blob]);
          pages.push({ file: path, index: pages.length, aspect });
          setProgress((pages.length / items.length) * 90);
        }
      const old: SongMeta["pages"] = replaceAll
        ? []
        : song!.pages.map((p) => ({
            ...p,
            file:
              p.file ||
              (song!.source.kind === "images"
                ? song!.source.files[p.index]
                : song!.source.file),
            pdfPage:
              p.pdfPage ??
              (song!.source.kind === "pdf" && !p.file
                ? p.index + 1
                : undefined),
          }));
      old.splice(
        mode === "replace" ? start : old.length,
        mode === "replace" ? pages.length : 0,
        ...pages,
      );
      const all = old.map((p, index) => ({ ...p, index }));
      const pdf = all.find((p) => p.pdfPage);
      const meta: SongMeta = {
        createdAt: now(),
        scroll: { speed: 45, startDelaySec: 0 },
        readingLine: config.line,
        viewMode: config.viewMode,
        jumpRules: [],
        ...song,
        id,
        title: title.trim(),
        artist: artist.trim(),
        tagIds: tags,
        folderId: folderId || null,
        favorite,
        updatedAt: now(),
        pages: all,
        pageCount: all.length,
        thumbPath,
        source: pdf
          ? { kind: "pdf", file: pdf.file! }
          : { kind: "images", files: all.map((p) => p.file!) },
      };
      if (song) {
        if (replaceAll) {
          if (!confirm("替换整首曲谱会清除原标注和跳转，继续吗？")) return;
          meta.jumpRules = [];
          changes.push([pathOf(id, "annotations.json"), null]);
        }
        for (const path of filesOf(song))
          if (!filesOf(meta).includes(path)) changes.push([path, null]);
      }
      await saveSong(meta, changes);
      close();
    } catch (e) {
      setError("保存失败，可重试。" + errorText(e));
    } finally {
      setProgress(-1);
    }
  }
  return (
    <Sheet
      title={song ? "编辑曲谱" : "导入曲谱"}
      close={() => {
        if (progress < 0 && !preparing) close();
      }}
    >
      <fieldset disabled={progress >= 0 || !!preparing}>
        <div className="row pick-row">
          <label className="pick">
            <ImagePlus />
            相册选图
            <input
              className="file-overlay"
              type="file"
              multiple
              accept="image/*"
              onChange={(e) => {
                const input = e.currentTarget;
                void pick(input.files).finally(() => {
                  input.value = "";
                });
              }}
            />
          </label>
          <label className="pick">
            <Files />
            选 PDF
            <input
              className="file-overlay"
              type="file"
              accept="application/pdf,.pdf"
              onChange={(e) => {
                const input = e.currentTarget;
                void pick(input.files).finally(() => {
                  input.value = "";
                });
              }}
            />
          </label>
          <label className="pick">
            <Camera />
            拍照
            <input
              className="file-overlay"
              type="file"
              capture="environment"
              accept="image/*"
              onChange={(e) => {
                const input = e.currentTarget;
                void pick(input.files).finally(() => {
                  input.value = "";
                });
              }}
            />
          </label>
        </div>
        <small>
          {preparing ||
            "相册支持多选图片（含 HEIC/HEIF 自动转换）；PDF 每次选 1 个（50 MB 以内）"}
        </small>
        {song && items.length > 0 && (
          <>
            <select value={mode} onChange={(e) => setMode(e.target.value)}>
              <option value="append">追加到末尾</option>
              <option value="replace">从指定页依次覆盖</option>
              <option value="all">替换整首</option>
            </select>
            {mode === "replace" && (
              <select onChange={(e) => setStart(+e.target.value)}>
                {song.pages.map((p) => (
                  <option key={p.index} value={p.index}>
                    第 {p.index + 1} 页
                  </option>
                ))}
              </select>
            )}
          </>
        )}
        {items.map(({ file, angle, id }, i) => (
          <div
            className="row upload-item"
            key={id}
            draggable
            onDragStart={() => setDrag(i)}
            onDragOver={(e) => e.preventDefault()}
            onDrop={() => move(drag, i)}
          >
            {isPDF(file) ? (
              <span className="grow">{file.name}</span>
            ) : (
              <>
                <Thumb src={file} angle={angle} />
                <b className="grow">{i + 1}</b>
                <button
                  aria-label="上移"
                  disabled={!i}
                  onClick={() => move(i, i - 1)}
                >
                  <ArrowUp />
                </button>
                <button
                  aria-label="下移"
                  disabled={i === items.length - 1}
                  onClick={() => move(i, i + 1)}
                >
                  <ArrowDown />
                </button>
                <button
                  aria-label="旋转"
                  onClick={() =>
                    setItems(
                      items.map((x) =>
                        x.id === id ? { ...x, angle: angle + 90 } : x,
                      ),
                    )
                  }
                >
                  <RotateCw />
                </button>
              </>
            )}
            <button
              aria-label="移除"
              onClick={() => setItems(items.filter((x) => x.id !== id))}
            >
              <X />
            </button>
          </div>
        ))}
        <label>
          <span className="row title-label">
            <span className="grow">
              曲名{recognizing ? "（正在自动识别谱名…）" : ""}
            </span>
            {items.length > 0 && (
              <button
                type="button"
                className="ocr-btn"
                disabled={recognizing}
                onClick={(e) => {
                  e.preventDefault();
                  void recognizeTitle(items[0].file, true);
                }}
              >
                <Sparkles />
                {recognizing ? "识别中…" : "识别谱名"}
              </button>
            )}
          </span>
          <input
            placeholder={recognizing ? "正在识别谱面曲名…" : "输入曲名"}
            value={title}
            onChange={(e) => {
              userEditedTitle.current = true;
              setTitle(e.target.value);
            }}
          />
        </label>
        <label>
          歌手
          <input
            placeholder="选填"
            value={artist}
            onChange={(e) => setArtist(e.target.value)}
          />
        </label>
        <label>
          文件夹
          <select
            value={folderId}
            onChange={(e) => setFolderId(e.target.value)}
          >
            <option value="">未分类</option>
            {lib.folders.map((f) => (
              <option key={f.id} value={f.id}>
                {f.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          <input
            type="checkbox"
            checked={favorite}
            onChange={(e) => setFavorite(e.target.checked)}
          />
          加入我的收藏
        </label>
        <div className="wrap">
          {lib.tags.map((t) => (
            <button
              key={t.id}
              aria-pressed={tags.includes(t.id)}
              onClick={() =>
                setTags(
                  tags.includes(t.id)
                    ? tags.filter((x) => x !== t.id)
                    : [...tags, t.id],
                )
              }
            >
              # {t.name}
            </button>
          ))}
        </div>
        {progress >= 0 && <progress value={progress} max={100} />}
        <strong role="alert">{error}</strong>
        <button
          className="primary"
          disabled={!title.trim() || (!song && !items.length)}
          onClick={submit}
        >
          {progress >= 0 ? "保存中…" : song ? "保存修改" : "加入谱库"}
        </button>
      </fieldset>
    </Sheet>
  );
}
