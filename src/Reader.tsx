import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as PE,
} from "react";
import { useParams, Link } from "react-router-dom";
import {
  ArrowLeft,
  Maximize,
  Play,
  Pause,
  Minus,
  Plus,
  Settings2,
  ChevronLeft,
  ChevronRight,
  Sparkles,
} from "lucide-react";
import type { JumpRule, SongMeta } from "./model";
import {
  queue,
  config,
  key,
  useStore,
  saveSong,
  getSong,
  getCachedMeta,
  markOpened,
  refreshCachedCount,
  warn,
  errorText,
} from "./store";
import { Sheet } from "./common";
import { PageMedia, docs, fileBlob } from "./PageMedia";
import {
  layout,
  distance,
  clamp,
  scrollEndPx,
  recommendSpeed,
  speedForDuration,
  MAX_SPEED,
} from "./core/layout";
import {
  step,
  flip,
  confirmManual,
  reset,
  at,
  type Result,
} from "./core/jumpEngine";
import { useEditor } from "./JumpEditor";
import { useInk } from "./Ink";
import "./reader.css";
export default function Reader() {
  const { id } = useParams(),
    ready = useStore((s) => s.ready),
    lib = useStore((s) => s.lib);
  const [meta, setMeta] = useState<SongMeta | undefined>(() =>
      id ? getCachedMeta(id) : undefined,
    ),
    [error, setError] = useState(""),
    [retry, setRetry] = useState(0);
  const summary = lib.songs.find((s) => s.id === id);
  const exists = !!summary;
  useEffect(() => {
    if (!id) return;
    const cached = getCachedMeta(id);
    if (cached) setMeta(cached);
    setError("");
  }, [id]);
  useEffect(() => {
    if (!ready || !id || !exists) return;
    let alive = true;
    markOpened(id);
    getSong(id, (fresh) => {
      if (alive) setMeta(fresh);
    })
      .then(async (m) => {
        if (!alive) return;
        setMeta(m);
        if (queue.backend) {
          for (const file of new Set(
            m.pages.map(
              (p) =>
                p.file ||
                (m.source.kind === "pdf"
                  ? m.source.file
                  : m.source.files[p.index]),
            ),
          )) {
            if (!alive) break;
            await fileBlob(file).catch(() => {});
          }
          if (alive) void refreshCachedCount();
        }
      })
      .catch((e) => {
        if (alive) setError(errorText(e));
      });
    return () => {
      alive = false;
      for (const doc of docs.values())
        doc.then((d) => d.destroy()).catch(() => {});
      docs.clear();
    };
  }, [id, ready, exists, retry]);
  if (!meta || meta.id !== id) {
    const missing = !error && ready && !exists;
    return (
      <div className="reader">
        <div className="viewport reader-wait">
          {error || missing ? (
            <div className="wait-card">
              <p>{error || "暂无此谱，请等待同步"}</p>
              <div className="row">
                <button
                  className="primary"
                  onClick={() => {
                    setError("");
                    setRetry((r) => r + 1);
                  }}
                >
                  重试
                </button>
                <Link className="pick" to="/">
                  返回谱库
                </Link>
              </div>
            </div>
          ) : (
            <div className="skeleton-sheet" aria-busy="true">
              <div className="page-shimmer" />
              <small>正在载入曲谱…</small>
            </div>
          )}
        </div>
        <header className="bar head">
          <Link aria-label="返回谱库" to="/">
            <ArrowLeft />
          </Link>
          <b className="grow">{summary?.title || "曲谱"}</b>
          {summary && <span className="page-pill">1 / {summary.pageCount}</span>}
        </header>
      </div>
    );
  }
  return <View key={meta.id} initial={meta} />;
}
function View({ initial }: { initial: SongMeta }) {
  const [m, setMeta] = useState(initial),
    latest = useRef(m);
  useEffect(() => {
    if (initial.updatedAt > latest.current.updatedAt) {
      latest.current = initial;
      setMeta(initial);
    }
  }, [initial]);
  function edit(delta: Partial<SongMeta>) {
    const next = { ...latest.current, ...delta };
    latest.current = next;
    setMeta(next);
    saveSong(next).catch(warn);
  }
  const box = useRef<HTMLDivElement>(null),
    [size, setSize] = useState([innerWidth, innerHeight]),
    [w, h] = size;
  const [zoom, zoomTo] = useState(1),
    [page, setPage] = useState(0),
    [spread, setSpread] = useState(false),
    [controls, setControls] = useState(true),
    [settings, setSettings] = useState(false),
    [speedSheet, setSpeedSheet] = useState(false),
    [durSec, setDurSec] = useState(180),
    [swipeDx, setSwipeDx] = useState(0),
    [swiping, setSwiping] = useState(false),
    [hidden, setHidden] = useState(false),
    [notice, setNotice] = useState("");
  const [playing, setPlaying] = useState(false),
    [delay, setDelay] = useState(0),
    startAt = useRef(0);
  const paged = m.viewMode === "page",
    count = m.pageCount,
    stepSize = spread && w > h ? 2 : 1,
    width = w * zoom,
    line = h * m.readingLine;
  const grid = useMemo(
    () =>
      layout(
        m.pages.map((p) => p.aspect),
        width,
      ),
    [width, m.pages],
  );
  const [state, setState] = useState(reset),
    engine = useRef(state),
    [trigger, setTrigger] = useState(config.trigger);
  const [flash, setFlash] = useState(false),
    animation = useRef(0);
  const ink = useInk(m.id);
  const rules = m.jumpRules;
  const rec = useMemo(
    () =>
      recommendSpeed(
        m.pages.map((p) => p.aspect),
        {
          lineRatio: m.readingLine,
          viewportAspect: w ? h / w : 1.3,
          jumpRules: rules,
        },
      ),
    [m.pages, m.readingLine, w, h, rules],
  );
  const pendingRuleFromPx = useMemo(() => {
    let maxPx = 0;
    for (const r of rules) {
      if (
        r.enabled &&
        (state.fired[r.id] || 0) < r.times &&
        (!r.activateAfter || state.fired[r.activateAfter] > 0)
      ) {
        maxPx = Math.max(maxPx, grid.pixel(at(r.from)));
      }
    }
    return maxPx;
  }, [rules, state.fired, grid]);
  const endPx = scrollEndPx(grid.y[count], line, h, pendingRuleFromPx);
  const endG = grid.globalAt(endPx);
  const g = useRef(0),
    last = useRef(0),
    top = useRef(0);
  const [range, setRange] = useState([0, 2]);
  function move(next: number) {
    const el = box.current;
    if (!el) return;
    g.current = clamp(next, 0, endG);
    top.current = grid.pixel(g.current);
    el.scrollTop = top.current;
    const a = Math.max(0, Math.floor(grid.globalAt(top.current - line)) - 2);
    const b = Math.min(
      count - 1,
      Math.floor(grid.globalAt(top.current + h - line)) + 2,
    );
    setRange((previous) =>
      a === previous[0] && b === previous[1] ? previous : [a, b],
    );
    const i = Math.min(count - 1, Math.floor(g.current));
    setPage(i);
  }
  useLayoutEffect(() => {
    if (!paged) move(g.current);
  }, [grid, h, line, paged, endG]);
  useEffect(() => {
    const ro = new ResizeObserver(() =>
      setSize([box.current!.clientWidth, box.current!.clientHeight]),
    );
    ro.observe(box.current!);
    let lock: WakeLockSentinel | undefined,
      alive = true;
    async function wake() {
      if (document.hidden) return;
      try {
        const l = await navigator.wakeLock.request("screen");
        if (!alive) void l.release();
        else lock = l;
      } catch {
        setNotice("当前无法保持屏幕常亮");
      }
    }
    wake();
    document.addEventListener("visibilitychange", wake);
    return () => {
      alive = false;
      ro.disconnect();
      lock?.release();
      document.removeEventListener("visibilitychange", wake);
    };
  }, []);
  function play() {
    if (endG > 0 && g.current >= endG - 0.002) move(0);
    startAt.current = performance.now() + m.scroll.startDelaySec * 1000;
    setDelay(m.scroll.startDelaySec);
    setPlaying(true);
  }
  function openSpeedSheet() {
    setPlaying(false);
    setDurSec(rec.durationSec);
    setSpeedSheet(true);
  }
  function update(s: typeof state) {
    if (engine.current !== s) {
      engine.current = s;
      setState(s);
    }
  }
  function resetRound() {
    cancelAnimationFrame(animation.current);
    animation.current = 0;
    update(reset());
    setPage(0);
    g.current = 0;
    if (!paged) move(0);
  }
  const editor = useEditor(rules, (jumpRules) => {
    edit({ jumpRules });
    update(reset());
  });
  useEffect(() => () => cancelAnimationFrame(animation.current), []);
  function animateTo(dest: JumpRule["to"]) {
    if (paged) {
      setPage(dest.page);
      g.current = dest.page;
      return;
    }
    cancelAnimationFrame(animation.current);
    const from = top.current,
      to = Math.min(endPx, grid.pixel(at(dest))),
      t0 = performance.now();
    function animate(t: number) {
      const progress = clamp((t - t0) / 150);
      move(grid.globalAt(from + (to - from) * progress));
      if (progress < 1) animation.current = requestAnimationFrame(animate);
      else {
        animation.current = 0;
        setFlash(true);
        setTimeout(() => setFlash(false), 430);
      }
    }
    animation.current = requestAnimationFrame(animate);
  }
  function jumpToRule(r: JumpRule) {
    update({
      pendingManual: null,
      fired: {
        ...engine.current.fired,
        [r.id]: (engine.current.fired[r.id] || 0) + 1,
      },
    });
    animateTo(r.to);
  }
  function handle({ state, action }: Result) {
    update(state);
    if (action.type !== "jump") return false;
    const dest = rules.find((r) => r.id === action.ruleId)!.to;
    animateTo(dest);
    return true;
  }
  function check(next: number, drag = false) {
    if (trigger === "active") return false;
    const armed = engine.current.pendingManual?.armedAtG ?? g.current;
    return handle(
      step(rules, engine.current, g.current, next, {
        globalTrigger: trigger,
        isUserDrag: drag,
        isJump: false,
        screenSpanG: grid.globalAt(grid.pixel(armed) + h) - armed,
      }),
    );
  }
  function advance(next: number) {
    if (animation.current || check(next)) return;
    move(next);
    if (next >= endG) setPlaying(false);
  }
  useEffect(() => {
    if (!playing || paged) {
      last.current = 0;
      return;
    }
    let frame = 0;
    // This effect re-subscribes on every render; keep the running clock so
    // re-renders (page/range changes) don't drop a frame of scroll distance.
    if (!last.current) last.current = performance.now();
    function tick(t: number) {
      const ms = startAt.current - t;
      setDelay(Math.max(0, Math.ceil(ms / 1000)));
      if (ms <= 0)
        advance(
          grid.globalAt(
            top.current +
              distance(m.scroll.speed, width, clamp(t - last.current, 0, 100)),
          ),
        );
      last.current = t;
      frame = requestAnimationFrame(tick);
    }
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  });
  function turn(dir: number) {
    if (dir > 0 && trigger !== "active") {
      const res = flip(rules, engine.current, page, stepSize, trigger);
      if (handle(res) || res.action.type === "offerManual") return;
    } else update({ ...engine.current, pendingManual: null });
    if (dir > 0 && page + stepSize >= count) return;
    const i = clamp(page + dir * stepSize, 0, count - 1);
    setPage(i);
    g.current = i;
  }
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (settings || speedSheet || editor.picking || ink.active) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA") return;
      if (paged) {
        if (e.key === "ArrowRight" || e.key === "PageDown") {
          e.preventDefault();
          turn(1);
        } else if (e.key === "ArrowLeft" || e.key === "PageUp") {
          e.preventDefault();
          turn(-1);
        }
      } else if (e.key === " " && tag !== "BUTTON") {
        e.preventDefault();
        if (playing) setPlaying(false);
        else play();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });
  const fingers = useRef(new Map<number, { x: number; y: number }>()).current;
  const gesture = useRef({ x: 0, y: 0, moved: false, resume: false });
  function down(e: PE<HTMLDivElement>) {
    if ((e.target as HTMLElement).closest("button")) return;
    cancelAnimationFrame(animation.current);
    animation.current = 0;
    e.currentTarget.setPointerCapture(e.pointerId);
    if (!fingers.size) {
      gesture.current = {
        x: e.clientX,
        y: e.clientY,
        moved: false,
        resume: playing,
      };
      setPlaying(false);
    } else gesture.current.moved = true;
    if (ink.active) {
      if (fingers.size) ink.end(true);
      else ink.begin(e);
    }
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  }
  function pan(e: PE<HTMLDivElement>) {
    const prev = fingers.get(e.pointerId);
    if (!prev) return;
    const { clientX: x, clientY: y } = e,
      a = gesture.current;
    if (Math.hypot(x - a.x, y - a.y) > 5) a.moved = true;
    const other = [...fingers.values()].find((p) => p !== prev);
    if (ink.active && !other) {
      ink.point(e);
      return;
    }
    if (paged && !other && a.moved) {
      const rawDx = x - a.x;
      const blocked =
        (rawDx > 0 && page <= 0) || (rawDx < 0 && page + stepSize >= count);
      setSwiping(true);
      setSwipeDx(blocked ? rawDx * 0.25 : rawDx);
    } else if (!paged && a.moved) {
      if (other)
        zoomTo(
          clamp(
            (zoom * Math.hypot(x - other.x, y - other.y)) /
              Math.max(1, Math.hypot(prev.x - other.x, prev.y - other.y)),
            1,
            4,
          ),
        );
      e.currentTarget.scrollLeft += (prev.x - x) / (other ? 2 : 1);
      dragTo(top.current + (prev.y - y) / (other ? 2 : 1));
    }
    fingers.set(e.pointerId, { x, y });
  }
  function dragTo(px: number) {
    const next = grid.globalAt(px);
    if (next < 0.01) update(reset());
    else check(next, true);
    move(next);
  }
  function up(e: PE<HTMLDivElement>) {
    if (!fingers.delete(e.pointerId) || fingers.size) return;
    if (ink.active) {
      ink.end(e.type !== "pointerup");
      return;
    }
    if (paged) {
      setSwiping(false);
      setSwipeDx(0);
    }
    const a = gesture.current,
      dx = e.clientX - a.x;
    if (e.type === "pointerup") {
      if (paged && Math.abs(dx) > 45) turn(dx < 0 ? 1 : -1);
      else if (!a.moved) {
        if (editor.picking) {
          if (
            e.clientY + top.current < line ||
            e.clientY + top.current > line + grid.y[count]
          )
            return;
          const value = clamp(
            grid.globalAt(top.current + e.clientY - line),
            0,
            count - 0.000001,
          );
          editor.pick({ page: Math.floor(value), y: value % 1 });
        } else if (paged && (e.clientX < w / 3 || e.clientX > (w * 2) / 3))
          turn(e.clientX < w / 3 ? -1 : 1);
        else setControls(!controls);
      }
    }
    if (a.resume && (!a.moved || config.resume)) setPlaying(true);
  }
  const speed = (n: number) =>
    edit({ scroll: { ...m.scroll, speed: clamp(n, 1, MAX_SPEED) } });
  function leaf(i: number) {
    const aspect = m.pages[i].aspect,
      pw = paged ? Math.min(w / stepSize, h / aspect) : width;
    return (
      <div
        className="leaf"
        key={i}
        data-page={i}
        style={{
          width: pw,
          height: aspect * pw,
          top: paged ? undefined : line + grid.y[i],
        }}
      >
        <PageMedia meta={m} index={i} width={pw} />
        {ink.layer(i, pw, aspect)}
      </div>
    );
  }
  return (
    <div className="reader">
      <div
        className={"viewport " + (paged ? "paged" : "")}
        ref={box}
        onPointerDown={down}
        onPointerMove={pan}
        onPointerCancel={up}
        onPointerUp={up}
        onWheel={(e) => {
          if (!paged) {
            if (!config.resume) setPlaying(false);
            dragTo(top.current + e.deltaY);
          }
        }}
      >
        {paged ? (
          <div
            className={"paged-stage" + (swiping ? " dragging" : "")}
            style={
              swipeDx
                ? { transform: "translateX(" + swipeDx + "px)" }
                : undefined
            }
          >
            {m.pages.slice(page, page + stepSize).map((p) => leaf(p.index))}
          </div>
        ) : (
          <div
            style={{
              position: "relative",
              width,
              height: Math.max(h, Math.ceil(endPx + h)),
            }}
          >
            {m.pages.slice(range[0], range[1] + 1).map((p) => leaf(p.index))}
            {!ink.active && editor.marks(grid, line, playing)}
          </div>
        )}
      </div>
      {paged && controls && !ink.active && !editor.picking && (
        <>
          {page > 0 && (
            <button
              className="edge-turn prev"
              aria-label="翻到上一页"
              onClick={() => turn(-1)}
            >
              <ChevronLeft />
            </button>
          )}
          {page + stepSize < count && (
            <button
              className="edge-turn next"
              aria-label="翻到下一页"
              onClick={() => turn(1)}
            >
              <ChevronRight />
            </button>
          )}
        </>
      )}
      {!paged && (!hidden || flash) && (
        <div className={flash ? "line flash" : "line"} style={{ top: line }} />
      )}
      {playing && delay > 0 && <b className="delay">{delay}</b>}
      {ink.bar}
      {editor.overlay}
      {!ink.active && !editor.picking && trigger === "active" && (
        <div className={"quick-jumps" + (controls ? "" : " low")}>
          {rules.filter((r) => r.enabled).length > 0
            ? rules
                .filter((r) => r.enabled)
                .map((r) => (
                  <button
                    key={r.id}
                    className="primary quick-jump-btn"
                    onClick={() => jumpToRule(r)}
                  >
                    {at(r.to) <= at(r.from) ? "↩" : "↪"} 跳到 {r.label}
                  </button>
                ))
            : controls && (
                <button
                  className="quick-jump-empty"
                  onClick={() => {
                    setPlaying(false);
                    if (paged) edit({ viewMode: "scroll" });
                    editor.open();
                  }}
                >
                  + 先设置跳转位置
                </button>
              )}
        </div>
      )}
      {!ink.active && trigger !== "active" && state.pendingManual && (
        <button
          className="offer primary"
          onClick={() => handle(confirmManual(rules, engine.current))}
        >
          ↩ 跳回{" "}
          {rules.find((r) => r.id === state.pendingManual?.ruleId)?.label}
        </button>
      )}
      {controls && !ink.active && !editor.picking && (
        <>
          <header className="bar head">
            <Link aria-label="返回谱库" to="/">
              <ArrowLeft />
            </Link>
            <b className="grow">{m.title}</b>
            <span className="page-pill">
              {page + 1} / {count}
            </span>
            <button
              disabled={!ink.ready}
              onClick={() => {
                setPlaying(false);
                if (paged) edit({ viewMode: "scroll" });
                ink.open();
              }}
            >
              标注
            </button>
            {ink.toggle}
            <button
              aria-label="全屏"
              onClick={() => {
                if (!document.fullscreenEnabled)
                  return setNotice("当前浏览器不支持全屏");
                (document.fullscreenElement
                  ? document.exitFullscreen()
                  : document.documentElement.requestFullscreen()
                ).catch(() => setNotice("当前浏览器不支持全屏"));
              }}
            >
              <Maximize />
            </button>
            <button
              aria-label="阅读设置"
              onClick={() => {
                setPlaying(false);
                setSettings(true);
              }}
            >
              <Settings2 />
            </button>
          </header>
          <div className="bar foot">
            <div className="row jumpbar">
              <button
                onClick={() => {
                  setPlaying(false);
                  if (paged) edit({ viewMode: "scroll" });
                  editor.open();
                }}
              >
                编辑跳转
              </button>
              <button
                className={trigger === "active" ? "active-pill" : undefined}
                onClick={() => {
                  const next =
                    trigger === "auto"
                      ? "manual"
                      : trigger === "manual"
                        ? "active"
                        : "auto";
                  setTrigger(next);
                  if (next === "active")
                    update({ ...engine.current, pendingManual: null });
                  config.trigger = next;
                  localStorage.setItem(key, JSON.stringify(config));
                }}
              >
                {trigger === "auto"
                  ? "自动跳转"
                  : trigger === "manual"
                    ? "手动跳转"
                    : "主动跳转"}
              </button>
              <button onClick={resetRound}>重置轮次</button>
              {!paged && (
                <button className="rec-pill" onClick={openSpeedSheet}>
                  <Sparkles />
                  推荐速度
                </button>
              )}
            </div>
            {rules.length > 0 && (
              <small className="counts">
                {rules
                  .map(
                    (r) =>
                      r.label + " " + (state.fired[r.id] || 0) + "/" + r.times,
                  )
                  .join("　")}
              </small>
            )}
            {notice && <small onClick={() => setNotice("")}>{notice}</small>}
            <div className="row">
              {paged ? (
                <>
                  <button
                    className="page-nav"
                    disabled={page <= 0}
                    onClick={() => turn(-1)}
                  >
                    <ChevronLeft />
                    上一页
                  </button>
                  <input
                    className="grow"
                    type="range"
                    min="1"
                    max={Math.max(1, count)}
                    aria-label="页码"
                    value={page + 1}
                    onChange={(e) => {
                      const next = clamp(+e.target.value - 1, 0, count - 1);
                      setPage(next);
                      g.current = next;
                    }}
                  />
                  <button
                    className="page-nav"
                    disabled={page + stepSize >= count}
                    onClick={() => turn(1)}
                  >
                    下一页
                    <ChevronRight />
                  </button>
                </>
              ) : (
                <>
                  <button
                    className="primary play"
                    aria-label={playing ? "暂停" : "播放"}
                    onClick={() => (playing ? setPlaying(false) : play())}
                  >
                    {playing ? <Pause /> : <Play />}
                  </button>
                  <button
                    className="step-btn"
                    aria-label="减速"
                    onClick={() => speed(m.scroll.speed - 1)}
                  >
                    <Minus />
                  </button>
                  <input
                    className="grow"
                    type="range"
                    min="1"
                    max={Math.max(MAX_SPEED, m.scroll.speed)}
                    aria-label="速度"
                    value={m.scroll.speed}
                    onChange={(e) => speed(+e.target.value)}
                  />
                  <button
                    className="step-btn"
                    aria-label="加速"
                    onClick={() => speed(m.scroll.speed + 1)}
                  >
                    <Plus />
                  </button>
                  <button
                    className="speed-num"
                    title="点击打开推荐速度"
                    onClick={openSpeedSheet}
                  >
                    {m.scroll.speed}
                  </button>
                </>
              )}
              <button
                className="mode-btn"
                onClick={() => {
                  setPlaying(false);
                  edit({ viewMode: paged ? "scroll" : "page" });
                }}
              >
                {paged ? "滚动" : "翻页"}
              </button>
            </div>
          </div>
        </>
      )}
      {speedSheet && (
        <Sheet title="推荐滚动速度" close={() => setSpeedSheet(false)}>
          <fieldset>
            <small>
              本谱共 {count} 页，已按页面长度
              {rec.hasRepeats ? "和反复段落" : ""}估算合适速度（当前速度{" "}
              {m.scroll.speed}）。
            </small>
            <div className="speed-presets">
              <button
                onClick={() => {
                  speed(rec.slow);
                  setSpeedSheet(false);
                }}
              >
                <small>慢练识谱</small>
                <b>{rec.slow}</b>
              </button>
              <button
                className="primary"
                onClick={() => {
                  speed(rec.speed);
                  setSpeedSheet(false);
                }}
              >
                <small>标准推荐</small>
                <b>{rec.speed}</b>
              </button>
              <button
                onClick={() => {
                  speed(rec.fast);
                  setSpeedSheet(false);
                }}
              >
                <small>轻快熟练</small>
                <b>{rec.fast}</b>
              </button>
            </div>
            <h3>按歌曲时长精确计算</h3>
            <label>
              歌曲大约时长 ·{" "}
              {durSec >= 60
                ? Math.floor(durSec / 60) +
                  " 分 " +
                  (durSec % 60 ? (durSec % 60) + " 秒" : "")
                : durSec + " 秒"}
              <input
                type="range"
                min="30"
                max="480"
                step="5"
                value={durSec}
                onChange={(e) => setDurSec(+e.target.value)}
              />
            </label>
            <button
              onClick={() => {
                speed(speedForDuration(rec.normDistance, durSec));
                setSpeedSheet(false);
              }}
            >
              套用此速度（{speedForDuration(rec.normDistance, durSec)}）
            </button>
          </fieldset>
        </Sheet>
      )}
      {settings && (
        <Sheet title="阅读设置" close={() => setSettings(false)}>
          <fieldset>
            <label>
              看谱方式
              <select
                value={m.viewMode}
                onChange={(e) => {
                  setPlaying(false);
                  edit({ viewMode: e.target.value as SongMeta["viewMode"] });
                }}
              >
                <option value="scroll">上下滚动</option>
                <option value="page">左右翻页</option>
              </select>
            </label>
            <label>
              开始倒计时 · {m.scroll.startDelaySec} 秒
              <input
                type="range"
                min="0"
                max="10"
                value={m.scroll.startDelaySec}
                onChange={(e) =>
                  edit({
                    scroll: { ...m.scroll, startDelaySec: +e.target.value },
                  })
                }
              />
            </label>
            <label>
              阅读线位置 · {Math.round(m.readingLine * 100)}%
              <input
                type="range"
                min="0"
                max="1"
                step=".01"
                value={m.readingLine}
                onChange={(e) => edit({ readingLine: +e.target.value })}
              />
            </label>
            <label>
              <input
                type="checkbox"
                checked={!hidden}
                onChange={() => setHidden(!hidden)}
              />
              显示阅读线
            </label>
            <label>
              <input
                type="checkbox"
                checked={!!m.favorite}
                onChange={() => edit({ favorite: !m.favorite })}
              />
              收藏这首曲谱
            </label>
            <label>
              <input
                type="checkbox"
                checked={spread}
                onChange={() => setSpread(!spread)}
              />
              横屏翻页时显示双页
            </label>
            <button onClick={() => zoomTo(1)}>恢复原始宽度</button>
          </fieldset>
        </Sheet>
      )}
    </div>
  );
}
