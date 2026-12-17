# 给 Codex 的任务指令（直接整段复制给 Codex）

---

你是这个项目的主力开发。项目目录：`d:\guitar`。请先完整阅读 `docs/SPEC.md`，它是唯一需求来源，按其中的技术栈、数据模型、功能清单和里程碑实现一个"吉他谱阅读器 PWA"（前端部署 GitHub Pages，数据通过 GitHub REST API 存在用户的私有仓库）。

## 工作方式
1. 在 `d:\guitar` 初始化 git（如未初始化），用 Vite + React + TypeScript 搭建项目。**技术栈按 SPEC 第 2 节，不要替换**。
2. 严格按 M1 → M2 → M3 → M4 顺序做。每完成一个里程碑：
   - 运行 `npm run lint`、`npm run test`、`npm run build`，全部通过；
   - git commit，提交信息以 `M1:` / `M2:` … 开头；
   - 在 `docs/CODEX_REPORT.md` 追加该里程碑的：完成内容、文件清单、测试结果、已知问题、与 SPEC 的偏差及原因。
3. 不要停下来问我细节，SPEC 没写清楚的地方按"安卓手机/平板单手看谱最方便"的原则自行决定，并记录到 CODEX_REPORT 的"自行决定事项"。
4. 所有界面文字用简体中文。代码与注释可用英文。

## 关键实现要求（务必遵守）
- **跳转引擎**放在 `src/core/jumpEngine.ts`，纯函数、无 DOM 依赖。建议接口：
  ```ts
  // pos 统一换算为"全局纵向坐标" g = page + y（例如第2页一半 = 2.5），便于比较
  interface EngineState { fired: Record<ID, number>; pendingManual: { ruleId: ID; armedAtG: number } | null }
  function step(rules: JumpRule[], state: EngineState, prevG: number, currG: number,
                opts: { globalTrigger: 'auto'|'manual'; isUserDrag: boolean; isJump: boolean; screenSpanG: number })
    : { state: EngineState; action: { type: 'none' } | { type: 'jump'; ruleId: ID; toG: number } | { type: 'offerManual'; ruleId: ID } | { type: 'dismissManual' } }
  function confirmManual(...): ...
  function reset(): EngineState
  ```
  只在 `!isUserDrag && !isJump && prevG < from <= currG` 时触发；同一帧越过多个 from 时取最靠前的一个。
  `src/core/jumpEngine.test.ts` 必须覆盖 SPEC M3 列出的所有场景。
- **自动滚动**用 requestAnimationFrame + 时间差；速度单位按"页面宽度=1000px"归一化，换屏幕/缩放后体感一致。
- **存储层**封装成 `src/storage/github.ts`（Contents API 读写、sha 乐观锁、冲突重试、>1MB 用 raw accept）和 `src/storage/cache.ts`（Dexie），UI 不直接调用 fetch。写操作走待同步队列 `src/storage/syncQueue.ts`。
- 为了不依赖真实 GitHub 也能开发和测试，存储层要有接口抽象，并提供一个 `MemoryBackend`（测试用）。设置页增加"演示模式（不连 GitHub，仅本地）"开关。
- PDF 只渲染视口附近 ±2 页，离开视口释放 canvas；图片懒加载。
- 标注坐标按页面归一化（0~1）。
- 不得在代码、测试、README 中写入任何真实 token。
- 加一个 GitHub Actions 工作流 `.github/workflows/deploy.yml`，push 到 main 自动构建并部署到 GitHub Pages（vite `base` 用仓库名，可通过环境变量配置）。

## 完成标准
- 四个里程碑全部完成并各自 commit；lint/test/build 通过。
- `README.md`（中文）包含：本地运行；如何创建私有数据仓库 `tabreader-data`；如何创建只授权该仓库 Contents 读写的 Fine-grained PAT；如何在手机上填写并"添加到主屏幕"；如何部署 GitHub Pages。
- `docs/CODEX_REPORT.md` 完整，最后附一个"人工验收清单"，列出我在安卓手机上需要亲手测的步骤。
