# 吉他谱阅读器 TabReader — 需求与技术方案 v1

> 参考产品：懂音律（谱库 + 自动滚动看谱）。核心差异：**可设置的反复/跳转记号，滚动到指定位置自动（或手动）跳回前面设定的位置**。

## 1. 使用场景与约束

| 项 | 结论 |
|---|---|
| 用户 | 仅本人，单用户 |
| 设备 | 安卓手机 + 安卓平板（Chrome），电脑浏览器偶尔用 |
| 谱格式 | 图片（JPG/PNG/WEBP，拍照/截图）+ PDF |
| 同步 | 多设备共享谱库 |
| 部署 | 无自建服务器：**前端部署在 GitHub Pages，数据存在用户的私有 GitHub 仓库**（通过 GitHub REST API 读写） |
| 不做 | 在线搜谱、Guitar Pro 渲染、多用户、节拍器（v1 不做） |

## 2. 总体架构

```
[安卓 Chrome / 电脑浏览器]
   └─ PWA 前端（GitHub Pages, HTTPS, 可"添加到主屏幕"）
        ├─ IndexedDB 本地缓存（谱文件 + 元数据，离线可看）
        └─ GitHub REST API ──> 私有数据仓库 tabreader-data（谱文件 + JSON）
```

- 登录 = 首次在每台设备填入 **GitHub Fine-grained PAT**（只授权数据仓库的 Contents 读写）+ 仓库名 `owner/repo`。保存在 localStorage。可选设置本地 4~6 位 PIN 锁屏（只是防误开，不是安全边界）。
- 代码仓库（公开，部署 Pages）与数据仓库（私有）分开。代码里不得包含任何 token。

### 技术栈（定死，不要换）
- Vite + React 18 + TypeScript（strict）
- 路由：react-router（HashRouter，适配 GitHub Pages 子路径）
- 状态：zustand
- PDF 渲染：pdfjs-dist（worker 方式）
- 本地缓存：Dexie（IndexedDB）
- PWA：vite-plugin-pwa（离线壳 + manifest，可安装）
- 画笔：原生 Canvas / Pointer Events（不要引入大型绘图库）
- 测试：Vitest（核心逻辑单测）+ Playwright（关键流程冒烟，可选）
- 部署：GitHub Actions → GitHub Pages
- UI：移动优先、深色/浅色主题，中文界面；不引入重型 UI 框架（可用少量 CSS Modules 或 Tailwind，二选一）

## 3. 数据模型

### 3.1 数据仓库目录结构
```
library.json                     # 全局索引：文件夹、标签、歌曲摘要列表
songs/<songId>/meta.json         # 单首歌完整元数据（页面、速度、跳转规则、显示设置）
songs/<songId>/annotations.json  # 画笔标注
songs/<songId>/files/p001.jpg    # 图片页（上传前客户端压缩）
songs/<songId>/files/score.pdf   # 或原始 PDF
```

### 3.2 TypeScript 类型（实现以此为准，可增字段不可删）
```ts
type ID = string; // nanoid

interface Library {
  version: 1;
  folders: { id: ID; name: string; parentId: ID | null; order: number }[];
  tags: { id: ID; name: string; color: string }[];
  songs: SongSummary[];
  updatedAt: string;
}

interface SongSummary {
  id: ID; title: string; artist?: string;
  folderId: ID | null; tagIds: ID[];
  pageCount: number; thumbPath?: string;
  createdAt: string; updatedAt: string; lastOpenedAt?: string;
}

interface SongMeta extends SongSummary {
  source: { kind: 'images'; files: string[] } | { kind: 'pdf'; file: string };
  // 页面列表：图片=每张一页；PDF=每个 PDF 页一页。记录宽高比用于预先布局
  pages: { index: number; aspect: number /* height/width */ }[];
  scroll: { speed: number /* 像素/秒，按"页面宽度=1000px"归一化 */; startDelaySec: number };
  readingLine: number;   // 阅读线位置，占视口高度比例 0~1，默认 0.3
  viewMode: 'scroll' | 'page';
  jumpRules: JumpRule[];
  notes?: string;
}

// 谱面上的位置：第几页 + 该页内纵向比例（0=页顶，1=页底）
interface ScorePos { page: number; y: number }

interface JumpRule {
  id: ID;
  label: string;            // 如 "反复1"、"D.S."、"To Coda"
  kind: 'repeat' | 'ds' | 'dc' | 'coda' | 'custom';
  from: ScorePos;           // 触发点（例如反复结束记号 :|| 所在位置）
  to: ScorePos;             // 目标点（例如反复开始记号 ||: 所在位置）
  times: number;            // 每轮演奏中触发几次，默认 1（反复一次）
  trigger: 'auto' | 'manual' | 'inherit'; // inherit=跟随全局开关
  activateAfter?: ID;       // 仅当某条规则已触发过后才生效（用于 To Coda）
  enabled: boolean;
}

interface Annotations {
  version: 1;
  strokes: {
    id: ID; page: number;
    color: string; width: number;  // width 按页宽归一化
    tool: 'pen' | 'highlighter';
    points: [number, number][];    // x,y 都按页宽/页高归一化到 0~1
  }[];
}
```

## 4. 功能清单

### F1 谱库与分类
- 首页：文件夹树（可多级）+ 标签筛选 + 搜索（标题/歌手，拼音首字母搜索为加分项）。
- 排序：最近打开 / 名称 / 创建时间。
- 歌曲卡片显示缩略图、标题、歌手、标签。
- 文件夹/标签的新建、重命名、删除（删除文件夹时歌曲移到"未分类"）、拖拽或菜单移动歌曲。
- 批量操作：多选后移动文件夹 / 加标签 / 删除。

### F2 上传
- 新建歌曲：填标题、歌手、选文件夹/标签，选择文件（支持多张图片一次选，或一个 PDF）。
- 安卓上可直接调用相机拍照（`<input accept="image/*" capture>` 作为额外入口）。
- 多张图片可拖拽排序、删除、旋转 90°。
- 图片上传前客户端压缩：长边最大 2400px，JPEG 质量 0.85；保留原始宽高比。
- PDF 原样上传（单文件 ≤ 50MB 时允许，超过提示）；用 pdf.js 读出页数与每页宽高比写入 meta。
- 上传过程有进度条；失败可重试；上传前先写本地缓存，网络失败不丢数据（进入待同步队列）。
- 已有歌曲可追加/替换页面。

### F3 看谱 — 滚动模式（默认）
- 所有页面纵向拼成一条长谱，宽度适配屏幕（可双指缩放，缩放后宽度适配基准变化）。
- **自动滚动**：播放/暂停大按钮；速度滑杆 + ±微调按钮；速度按歌曲保存；可设开始前倒计时（0~10 秒）。
- 滚动必须平滑：使用 requestAnimationFrame + 时间差计算位移，不能依赖 setInterval；横竖屏切换、缩放后速度体感不变（速度按页宽归一化）。
- 手指拖动时暂停自动滚动，松手后按设置决定是否自动继续（设置项）。
- 屏幕上显示一条半透明**阅读线**（位置可调，可隐藏），跳转逻辑以阅读线为基准。
- 点击屏幕中部：显示/隐藏控制栏（沉浸式看谱）。

### F4 看谱 — 翻页模式
- 一屏一页（横屏平板可选双页），左右滑动或点击屏幕左/右 1/3 区域翻页。
- 翻页模式下没有自动滚动，但可选"定时自动翻页"（每页 N 秒，加分项）。
- 跳转规则同样生效：见 F5 翻页模式规则。

### F5 ⭐ 反复/跳转记号（核心差异功能）
**编辑：**
- 看谱页进入"编辑跳转"模式：
  1. 点"添加跳转"→ 选择类型（反复 / D.S. / D.C. / To Coda / 自定义）。
  2. 在谱面上点击设置 **触发点 from**（显示红色横线 + 标签，例如反复结束 `:||` 的位置）。
  3. 在谱面上点击设置 **目标点 to**（显示绿色横线 + 标签，例如反复开始 `||:` 的位置）。
  4. 设置次数 times（默认 1）、触发方式（自动/手动/跟随全局）、D.S. al Coda 场景下 To Coda 规则选择"在 X 触发后才生效"。
- 横线可拖动微调；列表中可编辑/禁用/删除；从 → 到 之间用侧边箭头示意。
- 类型只是预设和显示用途，底层统一用 JumpRule 机制：
  - 反复：`from=:||位置, to=||:位置, times=1`
  - D.C.：`to=谱首(page0,y0)`
  - D.S.：`to=Segno 位置`
  - D.S. al Coda：规则A（D.S.→Segno）+ 规则B（To Coda→Coda 段，activateAfter=A）
  - 一房二房：规则 from 放在一房末尾，to 放在反复开头；再加一条规则（activateAfter=前一条）从一房开头跳到二房开头。

**运行（滚动模式）：**
- 一次"演奏轮次"内，每条规则维护 `firedCount`。当阅读线**从上往下越过** from 位置，且 `enabled && firedCount < times && (无 activateAfter 或其依赖已触发)`：
  - **自动模式**：立即把 to 位置对齐到阅读线（短暂 150ms 平滑过渡 + 目标线闪烁提示），`firedCount++`，自动滚动继续。
  - **手动模式**：在屏幕底部弹出大按钮"↩ 跳回 反复1"，同时自动滚动**不暂停**；点击按钮执行跳转并 `firedCount++`；若阅读线越过 from 之后再前进超过 1 个屏幕高度仍未点击，按钮消失，视为本次放弃（不计数）。
- 全局开关：自动跳转 / 手动跳转（控制栏可一键切换），规则上的 `inherit` 跟随它。
- 只有"向下越过"才触发；手动往回拖或跳转本身造成的位置变化不触发（防止死循环）。
- "重置轮次"按钮：回到谱首并清空所有 firedCount；手动拖到谱首（y<1%）时也自动重置。
- 控制栏显示当前已触发情况（如 "反复1 1/1"）。

**运行（翻页模式）：**
- 当从 from 所在页翻到下一页时视为越过触发点：自动模式直接翻到 to 所在页；手动模式在该页显示跳转按钮。

### F6 画笔标注
- 看谱页进入"标注"模式（此时暂停自动滚动、禁用单指滚动，双指仍可滚动/缩放）。
- 工具：笔、荧光笔、橡皮（按笔画擦除）、撤销/重做、颜色（5 种预设）、粗细（3 档）。
- 坐标按页面归一化存储，缩放/换设备后位置一致。
- 可一键显示/隐藏全部标注。

### F7 全屏与常亮
- 看谱页一键全屏（Fullscreen API）。
- 播放滚动或在看谱页时启用 Screen Wake Lock，页面隐藏后再回来要重新申请；不支持时给出提示。

### F8 同步与离线
- 打开 App：先用本地缓存渲染，后台拉取 `library.json` 对比更新。
- 打开歌曲时：本地有缓存直接用，没有则从 GitHub 下载并缓存。
- 写操作（改元数据、跳转规则、标注、速度）：本地立即生效，防抖 2 秒后推送 GitHub；离线时进入待同步队列，联网后自动重试。
- 并发冲突：使用 GitHub Contents API 的 `sha` 乐观锁；遇到 409/422 冲突，重新拉取后按"字段级合并，同字段以本地较新的 updatedAt 为准"处理；`library.json` 的 songs 列表按 id 合并。
- 大于 1MB 的文件读取使用 `Accept: application/vnd.github.raw`。
- 设置页：显示同步状态、待同步数量、手动"立即同步"、"清空本地缓存"、"导出全部数据为 zip"（加分项）。

### F9 设置
- GitHub 仓库 / Token 配置与连接测试（测试读写权限）。
- 主题（浅/深/跟随系统）、默认阅读线位置、默认跳转方式、拖动后是否自动继续滚动、本地 PIN。

## 5. 非功能要求
- 安卓中端机上 20 页图片谱滚动保持流畅（无明显掉帧）：图片懒加载，PDF 只渲染视口附近 ±2 页，离开视口的 canvas 释放。
- 首屏可离线打开（PWA）。
- 所有触控目标 ≥ 44px；看谱页控件在横竖屏都可用。
- 不使用任何需要后端的第三方服务。

## 6. 里程碑与验收

| 里程碑 | 内容 | 验收要点 |
|---|---|---|
| M1 | 脚手架、GitHub 存储层、设置页、上传、谱库与分类 | 填 token 后能上传图片/PDF；换浏览器（无痕窗口）填同一 token 能看到同样谱库；文件夹/标签/搜索可用 |
| M2 | 滚动模式看谱、自动滚动、阅读线、全屏常亮、翻页模式 | 速度可调且按歌曲保存；横竖屏切换速度体感一致；翻页模式可用 |
| M3 | ⭐ 跳转规则编辑与运行（自动/手动/次数/activateAfter） | 单测覆盖：单次反复、反复 2 次、D.S. al Coda、一房二房、手动放弃、向上拖动不触发、重置轮次 |
| M4 | 画笔标注、离线队列与冲突处理、PWA、GitHub Pages 部署 | 标注换设备位置一致；断网修改后联网自动同步；可添加到安卓主屏幕 |

## 7. 交付物
- 完整源码 + `README.md`（中文：本地运行、创建数据仓库和 Fine-grained PAT 的图文步骤、部署 Pages 步骤）。
- `docs/CODEX_REPORT.md`：每个里程碑完成内容、已知问题、未完成项、与本方案的偏差及原因。
- 跳转引擎必须是**纯函数模块**（`src/core/jumpEngine.ts`），与 UI 解耦，便于单测。
