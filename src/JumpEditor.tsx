import { useState, type PointerEvent } from "react";
import { nanoid } from "nanoid";
import { Sheet } from "./common";
import type { JumpRule, ScorePos } from "./model";
import { at } from "./core/jumpEngine";
import { clamp } from "./core/layout";
const labels: Record<JumpRule["kind"], string> = {
  repeat: "反复",
  dc: "从头反复",
  ds: "跳回记号处",
  coda: "跳到尾声",
  custom: "自定义跳转",
};
const descriptions: Record<JumpRule["kind"], string> = {
  repeat: "滚到结束红线时，跳回前面设定的起点",
  dc: "直接跳回整首曲谱最开头，只需选触发点",
  ds: "跳回前面标记的任意记号位置",
  coda: "反复过一次后，再经过时跳过中间段直达尾声",
  custom: "自由指定起点和落点，适合一房二房等复杂反复",
};
const zero = { page: 0, y: 0 };
export function useEditor(
  rules: JumpRule[],
  save: (rules: JumpRule[]) => void,
) {
  const [mode, setMode] = useState<
      "list" | "form" | "from" | "to" | "type" | ""
    >(""),
    [draft, setDraft] = useState<JumpRule>();
  const picking = mode === "from" || mode === "to";
  function create(kind: JumpRule["kind"]) {
    setDraft({
      kind,
      id: nanoid(),
      label: labels[kind] + (rules.length + 1),
      from: zero,
      to: zero,
      times: 1,
      trigger: "inherit",
      enabled: true,
      // To Coda only makes sense after the D.S./D.C. jump: preselect the latest one.
      activateAfter:
        kind === "coda"
          ? rules.filter((r) => r.kind === "ds" || r.kind === "dc").at(-1)?.id
          : undefined,
    });
    setMode("from");
  }
  function pick(pos: ScorePos) {
    if (!draft || !picking) return;
    setDraft({ ...draft, [mode]: pos });
    setMode(mode === "from" && draft.kind !== "dc" ? "to" : "form");
  }
  const replace = (r: JumpRule) =>
    save(
      rules.some((x) => x.id === r.id)
        ? rules.map((x) => (x.id === r.id ? r : x))
        : [...rules, r],
    );
  const close = () => setMode("");
  const overlay =
    mode === "list" ? (
      <Sheet title="编辑跳转" close={close}>
        <fieldset>
          <button className="primary" onClick={() => setMode("type")}>
            添加跳转
          </button>
          <small>在滚动模式点选位置。拖动谱面上的红线或绿线可微调。</small>
          {rules.map((r) => (
            <div className="row" key={r.id}>
              <button
                className="grow"
                onClick={() => {
                  setDraft(r);
                  setMode("form");
                }}
              >
                {r.label} · 第 {r.from.page + 1} → {r.to.page + 1} 页
              </button>
              <button onClick={() => replace({ ...r, enabled: !r.enabled })}>
                {r.enabled ? "禁用" : "启用"}
              </button>
              <button
                className="danger"
                onClick={() => {
                  if (confirm("删除跳转？依赖此规则的跳转将停用。"))
                    save(
                      rules
                        .filter((x) => x.id !== r.id)
                        .map((x) =>
                          x.activateAfter === r.id
                            ? { ...x, enabled: false, activateAfter: undefined }
                            : x,
                        ),
                    );
                }}
              >
                删除
              </button>
            </div>
          ))}
        </fieldset>
      </Sheet>
    ) : mode === "type" ? (
      <Sheet title="选择跳转类型" close={close}>
        <fieldset>
          {(Object.keys(labels) as JumpRule["kind"][]).map((k) => (
            <div className="jump-kind" key={k}>
              <button className="wide" onClick={() => create(k)}>
                {labels[k]}
              </button>
              <small>{descriptions[k]}</small>
            </div>
          ))}
        </fieldset>
      </Sheet>
    ) : mode === "form" && draft ? (
      <Sheet title="跳转设置" close={close}>
        <fieldset>
          <label>
            名称
            <input
              value={draft.label}
              onChange={(e) => setDraft({ ...draft, label: e.target.value })}
            />
          </label>
          <div className="row">
            <button onClick={() => setMode("from")}>重选触发点</button>
            {draft.kind !== "dc" && (
              <button onClick={() => setMode("to")}>重选目标点</button>
            )}
          </div>
          <label>
            次数
            <input
              type="number"
              min="1"
              value={draft.times || ""}
              onChange={(e) =>
                setDraft({ ...draft, times: Math.floor(+e.target.value) })
              }
            />
          </label>
          <label>
            触发方式
            <select
              value={draft.trigger}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  trigger: e.target.value as JumpRule["trigger"],
                })
              }
            >
              <option value="inherit">跟随全局</option>
              <option value="auto">自动</option>
              <option value="manual">手动</option>
            </select>
          </label>
          <label>
            生效条件
            <select
              value={draft.activateAfter || ""}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  activateAfter: e.target.value || undefined,
                })
              }
            >
              <option value="">始终生效</option>
              {rules
                .filter((r) => r.id !== draft.id)
                .map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.label} 触发后
                  </option>
                ))}
            </select>
          </label>
          <button
            className="primary"
            disabled={!draft.label.trim() || draft.times < 1}
            onClick={() => {
              replace(draft);
              close();
            }}
          >
            保存跳转
          </button>
        </fieldset>
      </Sheet>
    ) : picking ? (
      <div className="hint">
        {mode === "from" ? "点选红色触发点" : "点选绿色目标点"}
        <button onClick={close}>取消</button>
      </div>
    ) : null;
  function marks(
    grid: { pixel: (g: number) => number; globalAt: (px: number) => number; y: number[] },
    line: number,
    playing: boolean,
  ) {
    const pixel = grid.pixel,
      count = grid.y.length - 1;
    const list = picking ? (mode === "to" && draft ? [draft] : []) : rules;
    return list.map((r, i) => {
      const start = pixel(at(r.from)) + line,
        end = pixel(at(r.to)) + line;
      function drag(e: PointerEvent<HTMLButtonElement>, key: "from" | "to") {
        if (playing || picking || (key === "to" && r.kind === "dc")) return;
        e.stopPropagation();
        e.currentTarget.setPointerCapture(e.pointerId);
        const btn = e.currentTarget,
          init = e.clientY;
        btn.onpointermove = (ev) =>
          (btn.style.transform = "translateY(" + (ev.clientY - init) + "px)");
        btn.onpointerup = (ev) => {
          btn.style.transform = "";
          btn.onpointermove = null;
          if (Math.abs(ev.clientY - init) < 2) return;
          // Convert the pixel delta back through the layout so the mark can cross pages.
          const g = clamp(
            grid.globalAt(pixel(at(r[key])) + ev.clientY - init),
            0,
            count - 0.000001,
          );
          replace({ ...r, [key]: { page: Math.floor(g), y: g % 1 } });
        };
      }
      return (
        <div key={r.id} style={{ opacity: r.enabled ? 1 : 0.4 }}>
          {!picking && (
            <span
              className="arrow"
              style={{
                top: Math.min(start, end),
                height: Math.abs(end - start),
                right: 5 + (i % 5) * 14,
              }}
            >
              {end < start ? "▲" : <b>▼</b>}
            </span>
          )}
          {(["from", "to"] as const).map((k) =>
            picking && k === "to" ? null : (
              <button
                key={k}
                onPointerDown={(e) => drag(e, k)}
                disabled={playing || picking}
                className={"mark " + k}
                style={{ top: (k === "from" ? start : end) - 22 }}
              >
                <span>
                  {k === "from" ? "从" : "到"} · {r.label}
                </span>
              </button>
            ),
          )}
        </div>
      );
    });
  }
  return { picking, pick, overlay, marks, open: () => setMode("list") };
}
