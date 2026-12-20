import { useEffect, useState } from "react";
import {
  config,
  key,
  queue,
  useStore,
  errorText,
  refreshCachedCount,
  startCacheAll,
  stopCacheAll,
} from "./store";
import { GitHub } from "./storage/github";
import { Sheet } from "./common";
export function Settings({ close }: { close: () => void }) {
  const [s, setSettings] = useState(config),
    [msg, setMessage] = useState(""),
    { lib, status, count, total, cachedCount, prefetch } = useStore();
  useEffect(() => {
    void refreshCachedCount();
  }, []);
  async function test() {
    setMessage("正在测试…");
    try {
      await new GitHub(s.repo, s.token).test();
      setMessage("读写成功");
    } catch (e) {
      setMessage(errorText(e));
    }
  }
  function save() {
    if (s.pin && !/^\d{4,6}$/.test(s.pin))
      return setMessage("请输入 4 至 6 位数字");
    if (!s.demo)
      try {
        new GitHub(s.repo, s.token);
      } catch (e) {
        return setMessage(errorText(e));
      }
    localStorage.setItem(key, JSON.stringify(s));
    location.reload();
  }
  return (
    <Sheet title="设置" close={close}>
      <fieldset>
        <h3>谱库同步</h3>
        {total > 0 && (
          <progress aria-label="同步进度" max={total} value={total - count} />
        )}
        <div className="row">
          <small className="grow">
            {status} · 待同步 {count}
          </small>
          <button disabled={config.demo} onClick={() => queue.sync()}>
            立即同步
          </button>
        </div>
        {!config.demo && (
          <>
            <div className="row">
              <small className="grow">
                本机离线缓存 · 已缓存 {cachedCount} / {lib.songs.length} 首
              </small>
              {prefetch.running ? (
                <button onClick={stopCacheAll}>停止缓存</button>
              ) : (
                <button
                  disabled={!lib.songs.length}
                  onClick={() => void startCacheAll()}
                >
                  {cachedCount < lib.songs.length
                    ? "缓存全部曲谱（剩 " +
                      (lib.songs.length - cachedCount) +
                      " 首）"
                    : "重新检查缓存"}
                </button>
              )}
            </div>
            {prefetch.running && (
              <>
                <progress
                  aria-label="离线缓存进度"
                  max={Math.max(1, prefetch.total)}
                  value={prefetch.done}
                />
                <small>
                  {prefetch.done} / {prefetch.total}{" "}
                  {prefetch.message || "正在准备…"}
                </small>
              </>
            )}
            {!prefetch.running && (
              <small>
                {prefetch.message ||
                  "缓存到本机后每首曲谱点开即秒开，断网可用；支持断点续传。"}
              </small>
            )}
          </>
        )}
        <label>
          <input
            type="checkbox"
            checked={s.demo}
            onChange={(e) => setSettings({ ...s, demo: e.target.checked })}
          />
          演示模式（不连 GitHub，仅本地）
        </label>
        <small>本地谱库与各仓库独立。切换后可切回查看。</small>
        {!s.demo && (
          <>
            <label>
              私有仓库
              <input
                value={s.repo}
                onChange={(e) =>
                  setSettings({ ...s, repo: e.target.value.trim() })
                }
                placeholder="用户名/tabreader-data"
              />
            </label>
            <label>
              访问令牌
              <input
                type="password"
                autoComplete="off"
                value={s.token}
                onChange={(e) =>
                  setSettings({ ...s, token: e.target.value.trim() })
                }
              />
            </label>
            <small>
              只授予此数据仓库的内容读写权限。令牌保存在本机。测试会创建再删除一个临时文件。
            </small>
            <button onClick={test}>测试读写权限</button>
            <label>
              <input
                type="checkbox"
                checked={s.autoCache}
                onChange={(e) =>
                  setSettings({ ...s, autoCache: e.target.checked })
                }
              />
              同步后自动缓存全部新谱到本机（适合平板 / Wi-Fi）
            </label>
          </>
        )}
        <div className="row">
          <button
            onClick={async () => {
              setMessage("正在导出…");
              try {
                await (await import("./storage/export")).backup();
                setMessage("已生成压缩包");
              } catch (e) {
                setMessage(errorText(e));
              }
            }}
          >
            导出全部数据
          </button>
          <button
            className="danger"
            disabled={count > 0}
            onClick={async () => {
              if (await queue.count()) return setMessage("请先同步");
              if (
                confirm(
                  config.demo
                    ? "将永久删除本地演示谱库，包括所有曲谱和标注。确定清空？"
                    : "清空本机已同步的谱库缓存？需联网重新下载。",
                )
              ) {
                await queue.db.files.clear();
                location.reload();
              }
            }}
          >
            清空本地缓存
          </button>
        </div>
        <h3>阅读偏好</h3>
        <label>
          主题
          <select
            value={s.theme}
            onChange={(e) => setSettings({ ...s, theme: e.target.value })}
          >
            <option value="system">跟随系统</option>
            <option value="light">浅色</option>
            <option value="dark">深色</option>
          </select>
        </label>
        <label>
          默认看谱方式
          <select
            value={s.viewMode}
            onChange={(e) =>
              setSettings({
                ...s,
                viewMode: e.target.value as typeof s.viewMode,
              })
            }
          >
            <option value="scroll">上下滚动</option>
            <option value="page">左右翻页</option>
          </select>
        </label>
        <label>
          默认阅读线 · {Math.round(s.line * 100)}%
          <input
            type="range"
            min="0"
            max="1"
            step=".01"
            value={s.line}
            onChange={(e) => setSettings({ ...s, line: +e.target.value })}
          />
        </label>
        <label>
          默认跳转方式
          <select
            value={s.trigger}
            onChange={(e) =>
              setSettings({ ...s, trigger: e.target.value as typeof s.trigger })
            }
          >
            <option value="auto">自动跳转（滚到红线自动跳）</option>
            <option value="manual">手动确认（滚到红线弹按钮）</option>
            <option value="active">主动跳转（随时点按钮直达）</option>
          </select>
        </label>
        <label>
          <input
            type="checkbox"
            checked={s.startInFavorites}
            onChange={(e) =>
              setSettings({ ...s, startInFavorites: e.target.checked })
            }
          />
          启动时默认打开「我的收藏」（有收藏时）
        </label>
        <label>
          <input
            type="checkbox"
            checked={s.resume}
            onChange={(e) => setSettings({ ...s, resume: e.target.checked })}
          />
          拖动后继续滚动
        </label>
        <label>
          本地 PIN（仅防误开）
          <input
            type="password"
            inputMode="numeric"
            placeholder="4 至 6 位数字，留空关闭"
            value={s.pin}
            onChange={(e) => setSettings({ ...s, pin: e.target.value })}
          />
        </label>
        <b role="status">{msg}</b>
        <button className="primary" onClick={save}>
          保存设置
        </button>
      </fieldset>
    </Sheet>
  );
}
