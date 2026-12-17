import { useEffect, useRef, useState, type PointerEvent } from "react";
import {
  PenLine,
  Highlighter,
  Eraser,
  Undo2,
  Redo2,
  Eye,
  EyeOff,
} from "lucide-react";
import { nanoid } from "nanoid";
import type { Annotations } from "./model";
import { pathOf, queue, warn, now } from "./store";
import { json } from "./storage/syncQueue";
import { clamp } from "./core/layout";
type Stroke = Annotations["strokes"][number];
type Point = Stroke["points"][number];
const colors = ["#e53538", "#1673dd", "#039667", "#ffbd05", "#222222"];
function draw(ctx: CanvasRenderingContext2D, s: Stroke) {
  const { width: w, height: h } = ctx.canvas;
  ctx.strokeStyle = s.color;
  ctx.lineWidth = s.width * w;
  ctx.globalAlpha = s.tool === "pen" ? 1 : 0.38;
  ctx.lineCap = ctx.lineJoin = "round";
  ctx.beginPath();
  const [x, y] = s.points[0];
  ctx.moveTo(x * w, y * h);
  ctx.lineTo(x * w + 0.01, y * h);
  for (const [x, y] of s.points) ctx.lineTo(x * w, y * h);
  ctx.stroke();
}
function Layer({
  width,
  aspect,
  strokes,
}: {
  width: number;
  aspect: number;
  strokes: Stroke[];
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current!,
      ctx = c.getContext("2d")!;
    const target = Math.floor(
      Math.min(width * devicePixelRatio, Math.sqrt(4000000 / aspect)),
    );
    if (c.width !== target || c.height !== Math.floor(target * aspect)) {
      c.width = target;
      c.height = target * aspect;
    } else ctx.clearRect(0, 0, c.width, c.height);
    for (const s of strokes) draw(ctx, s);
  }, [width, aspect, strokes]);
  return <canvas className="ink" ref={ref} />;
}
export function touches(
  s: Stroke,
  [x, y]: Point,
  aspect: number,
  radius: number,
) {
  return s.points.some(([a, b], i) => {
    const [c, d] = s.points[i + 1] || [a, b];
    const dx = c - a,
      dy = (d - b) * aspect;
    const t = clamp(
      ((x - a) * dx + (y - b) * aspect * dy) / (dx * dx + dy * dy || 1),
    );
    return (
      Math.hypot(x - a - t * dx, (y - b) * aspect - t * dy) <
      radius + s.width / 2
    );
  });
}
export function useInk(id: string) {
  const [active, setActive] = useState(false),
    [show, setShow] = useState(true),
    [tool, setTool] = useState<Stroke["tool"] | "erase">("pen"),
    [color, setColor] = useState(colors[0]),
    [weight, setWeight] = useState(1);
  const [strokes, setStrokes] = useState<Stroke[]>([]),
    [preview, setPreview] = useState<Stroke>(),
    [ready, setReady] = useState(false);
  const undo = useRef<Stroke[][]>([]).current,
    redo = useRef<Stroke[][]>([]).current;
  const path = pathOf(id, "annotations.json"),
    changed = useRef(false);
  useEffect(() => {
    let live = true;
    async function load() {
      const data = await queue.data<Annotations>(path);
      if (!live) return;
      setStrokes(data?.strokes || []);
      setReady(true);
      if (data && queue.backend && navigator.onLine) {
        const remote = await queue.data<Annotations>(path, true);
        if (live && !changed.current) setStrokes(remote?.strokes || []);
      }
    }
    load().catch(() => {
      if (live) setReady(true);
    });
    return () => {
      live = false;
    };
  }, [path]);
  const draft = useRef<{ box: DOMRect; stroke: Stroke; erase: Set<string> }>();
  function store(next: Stroke[]) {
    changed.current = true;
    setStrokes(next);
    queue
      .save([[path, json({ version: 1, strokes: next, updatedAt: now() })]])
      .catch(warn);
  }
  function point(e: PointerEvent) {
    const d = draft.current;
    if (!d) return;
    const { box, stroke, erase } = d;
    const p: Point = [
      clamp((e.clientX - box.left) / box.width),
      clamp((e.clientY - box.top) / box.height),
    ];
    if (tool === "erase") {
      for (const s of strokes)
        if (
          s.page === stroke.page &&
          touches(s, p, box.height / box.width, 14 / box.width)
        )
          erase.add(s.id);
    } else {
      stroke.points.push(p);
      setPreview({ ...stroke });
    }
  }
  function begin(e: PointerEvent) {
    const leaf = (e.target as HTMLElement).closest<HTMLElement>("[data-page]");
    if (!leaf || !ready) return;
    draft.current = {
      box: leaf.getBoundingClientRect(),
      erase: new Set(),
      stroke: {
        id: nanoid(),
        page: Number(leaf.dataset.page),
        color,
        width:
          [0.0025, 0.005, 0.009][weight] * (tool === "highlighter" ? 4 : 1),
        tool: tool === "highlighter" ? tool : "pen",
        points: [],
      },
    };
    point(e);
  }
  function end(cancel = false) {
    const d = draft.current;
    draft.current = undefined;
    setPreview(undefined);
    if (!d || cancel || (!d.stroke.points.length && !d.erase.size)) return;
    undo.push(strokes);
    if (undo.length > 50) undo.shift();
    redo.length = 0;
    store(
      d.erase.size
        ? strokes.filter((s) => !d.erase.has(s.id))
        : [...strokes, d.stroke],
    );
  }
  const toggle = (
    <button
      aria-label={show ? "隐藏标注" : "显示标注"}
      onClick={() => setShow(!show)}
    >
      {show ? <Eye /> : <EyeOff />}
    </button>
  );
  const bar = active && (
    <div className="bar foot">
      <div className="row">
        <button
          aria-pressed={tool === "pen"}
          aria-label="画笔"
          onClick={() => setTool("pen")}
        >
          <PenLine />
        </button>
        <button
          aria-pressed={tool === "highlighter"}
          aria-label="荧光笔"
          onClick={() => setTool("highlighter")}
        >
          <Highlighter />
        </button>
        <button
          aria-pressed={tool === "erase"}
          aria-label="橡皮"
          onClick={() => setTool("erase")}
        >
          <Eraser />
        </button>
        <button
          disabled={!undo.length}
          aria-label="撤销"
          onClick={() => {
            redo.push(strokes);
            store(undo.pop()!);
          }}
        >
          <Undo2 />
        </button>
        <button
          disabled={!redo.length}
          aria-label="重做"
          onClick={() => {
            undo.push(strokes);
            store(redo.pop()!);
          }}
        >
          <Redo2 />
        </button>
        <button className="primary" onClick={() => setActive(false)}>
          完成
        </button>
      </div>
      <div className="row">
        {colors.map((c, i) => (
          <button
            key={c}
            aria-label={["红", "蓝", "绿", "黄", "黑"][i] + "色"}
            aria-pressed={color === c}
            onClick={() => setColor(c)}
          >
            <span
              style={{
                background: c,
                width: 22,
                height: 22,
                borderRadius: "50%",
                border: "1px solid #fff",
              }}
            />
          </button>
        ))}
        <select
          aria-label="粗细"
          value={weight}
          onChange={(e) => setWeight(+e.target.value)}
        >
          <option value={0}>细</option>
          <option value={1}>中</option>
          <option value={2}>粗</option>
        </select>
      </div>
    </div>
  );
  function layer(page: number, width: number, aspect: number) {
    if (!show) return null;
    const list = strokes.filter((s) => s.page === page);
    if (preview?.page === page) list.push(preview);
    return list.length ? (
      <Layer width={width} aspect={aspect} strokes={list} />
    ) : null;
  }
  return {
    active,
    open: () => {
      setActive(true);
      setShow(true);
    },
    ready,
    bar,
    toggle,
    layer,
    begin,
    end,
    point,
  };
}
