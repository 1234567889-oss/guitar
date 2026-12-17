import { useState } from "react";
import { config, key, queue, useStore, errorText } from "./store";
import { GitHub } from "./storage/github";
import { Sheet } from "./common";
export function Settings({ close }: { close: () => void }) {
  const [s, set] = useState(config),
    [msg, M] = useState(""),
    { status, count } = useStore();
  async function test() {
    M("正在测试…");
    try {
      await new GitHub(s.repo, s.token).test();
      M("读写成功");
    } catch (e) {
      M(errorText(e));
    }
  }
  function save() {
    if (s.pin && !/^\d{4,6}$/.test(s.pin)) return M("请输入 4 至 6 位数字");
    if (!s.demo)
      try {
        new GitHub(s.repo, s.token);
      } catch (e) {
        return M(errorText(e));
      }
    localStorage.setItem(key, JSON.stringify(s));
    location.reload();
  }
  return (
    <Sheet title="设置" close={close}>
      <fieldset>
        <h3>谱库同步</h3>
        <div className="row">
          <small className="grow">
            {status} · 待同步 {count}
          </small>
          <button disabled={config.demo} onClick={() => queue.sync()}>
            立即同步
          </button>
        </div>
        <label>
          <input
            type="checkbox"
            checked={s.demo}
            onChange={(e) => set({ ...s, demo: e.target.checked })}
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
                onChange={(e) => set({ ...s, repo: e.target.value.trim() })}
                placeholder="用户名/tabreader-data"
              />
            </label>
            <label>
              访问令牌
              <input
                type="password"
                autoComplete="off"
                value={s.token}
                onChange={(e) => set({ ...s, token: e.target.value.trim() })}
              />
            </label>
            <small>
              只授予此数据仓库的内容读写权限。令牌保存在本机。测试会创建再删除一个临时文件。
            </small>
            <button onClick={test}>测试读写权限</button>
          </>
        )}
        <h3>阅读偏好</h3>
        <label>
          主题
          <select
            value={s.theme}
            onChange={(e) => set({ ...s, theme: e.target.value })}
          >
            <option value="system">跟随系统</option>
            <option value="light">浅色</option>
            <option value="dark">深色</option>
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
            onChange={(e) => set({ ...s, line: +e.target.value })}
          />
        </label>
        <label>
          默认跳转方式
          <select
            value={s.trigger}
            onChange={(e) =>
              set({ ...s, trigger: e.target.value as typeof s.trigger })
            }
          >
            <option value="auto">自动</option>
            <option value="manual">手动</option>
          </select>
        </label>
        <label>
          <input
            type="checkbox"
            checked={s.resume}
            onChange={(e) => set({ ...s, resume: e.target.checked })}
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
            onChange={(e) => set({ ...s, pin: e.target.value })}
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
