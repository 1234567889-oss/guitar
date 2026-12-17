# 弦页 TabReader · 交付记录

## M1 谱库与导入

- 完成 React 18、Vite、严格 TypeScript、HashRouter、Zustand、Dexie 基础，GitHub 读写和连接测试，演示模式、主题与 PIN，多级文件夹、标签、多选、搜索排序、图片和 PDF 导入、页面增改。
- 文件包括根目录入口与工具配置、src 下 main、Library、Settings、Upload、common、style、library.module、media、model、store 及 storage 下 cache、github、github.test、syncQueue。
- npm run lint、npm run test（2 项）、npm run build 均通过。使用内存后端验证 SHA 与路径。未用真实令牌验证跨设备，冲突恢复留给 M4。
- 自行决定事项。默认演示模式，每个仓库独立缓存。文件使用随机名避免覆盖缓存，pages 增加可选 file 和 pdfPage 支持多份原始 PDF 和图片混排。整首替换清除标注和跳转，逐页覆盖保留原页坐标。触屏用上下键调整顺序。无拼音首字母搜索（加分项）。

## M2 看谱

- 完成滚动、倒计时、速度、手势、阅读线、翻页、横屏双页、全屏和常亮。按视口前后两页挂载媒体，离开后取消渲染并释放画布。
- 文件包括 src/main.tsx、Reader.tsx、PageMedia.tsx、reader.css、core/layout.ts 及测试、playwright.config.ts、e2e/reader.pw.ts。
- npm run lint、npm run test（4 项）、npm run build 通过。Chrome 390×844 冒烟测试通过，覆盖三图导入、滚动、翻页与速度持久化。
- 自行决定事项。谱首与谱尾留空，方便阅读线对齐。单帧时间差上限 100 毫秒以避免后台切回时跳过大段曲谱。双指缩放以阅读线为锚。定时翻页为加分项，未实现。常亮和 20 页性能待安卓实测。

## M3 跳转引擎

- 完成五类规则、点击选点、拖线、列表管理、次数、依赖、全局和单条方式、滚动与翻页触发、手动确认与过期、轮次重置、动画和计数。
- 文件包括 src/core/jumpEngine.ts、jumpEngine.test.ts、JumpEditor.tsx、Reader.tsx、reader.css 和 e2e/reader.pw.ts。
- npm run lint、npm run test（累计 13 项，含规定的七种情形）、npm run build 通过。Chrome 实测点选两个位置，自动反复、重置、手动确认和计数通过。
- 自行决定事项。翻页模式进入编辑时切到滚动便于精确选点。D.C. 自动定位谱首。手动翻页遇到提示时停在原页，再次向前翻表示放弃。双页按当前两页中首个有效触发点处理。循环依赖无法生效，编辑时需避免。

## M4 标注、同步恢复与离线安装

- 已实现画笔、荧光笔、按笔画擦除、五色三档、撤销与重做、隐藏标注和双指浏览。笔迹以所在页的宽高比例保存。进入标注会暂停播放并切换至滚动模式。
- 已实现本地事务、两秒防抖、逐文件同步进度、失败保留、重启及联网重试、SHA 冲突处理、缓存清理和 ZIP 导出。409/422 后读取远端，按上次同步版本做三方合并，对有 ID 的列表逐项处理。同字段按 updatedAt 比较。每次最多重试两次，仍失败留在队列。冲突重试期间的新改动保留到下一批。
- 已生成安装清单、两种尺寸图标、离线壳及 PDF Worker 预缓存。main 分支的 Pages 工作流会执行安装、检查、测试、构建和发布。已提供中文 README 和 Windows 本地启动脚本。

### 文件清单

| 范围 | 文件 |
|---|---|
| 标注和阅读 | src/Ink.tsx、src/Ink.test.ts、src/Reader.tsx、src/PageMedia.tsx、src/JumpEditor.tsx、src/reader.css |
| 存储和同步 | src/storage/github.ts、syncQueue.ts、syncQueue.test.ts、merge.ts、export.ts，另有 src/store.ts |
| 界面和整理 | src/Settings.tsx、Library.tsx、Upload.tsx、common.tsx、main.tsx、style.css、library.module.css。整理了 src/core 下 layout 和 jumpEngine 及相应测试的格式 |
| 构建、测试与交付 | vite.config.ts、public/pick-192.png、public/pick-512.png、.github/workflows/deploy.yml、playwright.config.ts、e2e 下 reader.pw.ts、library.pw.ts、offline.pw.ts、TabReader.cmd、README.md、本文 |

### 验证结果

- Node 24.24.0，项目本地 npm 11.6.2。npm run lint 通过，npm run test 共 5 个文件 18 项通过。npm run build 以 VITE_BASE=/guitar/ 构建通过，生成 sw.js 和 13 个预缓存条目。使用本机 Chrome 运行 Playwright，生产版 4 条场景全部通过。
- 三张图片导入、滚动、翻页、重开恢复速度、点选反复、自动及手动跳转与重置。另用 TabReader.cmd 启动开发服务，关闭自动弹窗后用无头 Chrome 复测同一流程，通过。
- 手机尺寸下创建两级文件夹和标签、旋转与调整页序、多选加标签与移动、歌手搜索、追加页面、解压 ZIP 检查页数、宽高比与分类，均通过。
- 导入 20 页测试 PDF，确认仅挂载视口附近页面。完成画笔、撤销、重做，断网刷新后标注与 PDF 仍可见，滚动后第一页已卸载。
- 两个独立 Chrome 上下文使用模拟 GitHub Contents 接口。第一台离线导入并改速、标注，恢复网络后自动上传，第二台读到谱面、速度与标注。另以 MemoryBackend 和模拟 IndexedDB 复测冲突合并、上传期间再编辑及离线重开队列。

### 自行决定事项、偏差与已知限制

- 保留规格指定技术栈。基础 HTTP 与 SHA 传递在 github.ts，三方合并和冲突重试放在 merge.ts 与 syncQueue.ts，使内存后端和 GitHub 走同一流程。先上传文件再写元数据和索引，最后清理废弃文件。失败后在应用打开时约每 30 秒重试。关闭应用后在下次打开继续。
- 阅读偏好、PIN 与授权信息按设备保存，曲谱、分类、单曲设置、跳转和标注随仓库同步。演示模式数据不会自动迁入私有仓库。ZIP 排除凭据，不提供 ZIP 回导。标注保留最近 50 步本次会话的撤销历史。
- 合并依赖设备时钟，GitHub 文件分次提交，不保证多文件同时生效。避免多台设备同时替换或删除同一谱面。离线只能打开已经下载的内容。超大谱库导出、接近 50 MB 的 PDF 在低内存手机上的表现尚未实测。
- 本地仓库未配置远端，本次未创建 GitHub 仓库、使用真实令牌或实际发布 Pages。模拟接口无法验证账号权限、GitHub 限流和真实网络。未用安卓实体设备验证相机、常亮、安装、双指操作及持续滚动帧率。加分项中完成 ZIP 导出，未实现拼音首字母搜索和定时翻页。

## 人工验收清单

建议先在手机和平板使用专门的测试数据仓库，选用可删除的自有曲谱。

- [ ] 按 README 发布代码仓库。确认 Actions 成功，安卓 Chrome 打开 HTTPS 地址，安装到主屏幕，重新启动后图标、中文界面、浅深主题和 PIN 正常。
- [ ] 两台设备分别填入只授权同一私有数据仓库的令牌。测试读写并保存。确认公开仓库中没有曲谱、标注或凭据。
- [ ] 手机拍照并导入多图，排序、旋转、移除页面，再导入一份 PDF。测试追加、逐页覆盖、文件夹和标签增删改、搜索排序及多选移动。确认删除文件夹后直属曲谱变为未分类。
- [ ] 等手机同步完成，平板点立即同步，确认曲名、页序、分类一致。打开并下载整首，核对独立速度与标注。
- [ ] 用 20 页图片练习，测试起播倒计时、速度微调、横竖屏切换、双指缩放、拖动暂停及自动继续开关。观察持续滚动有无明显卡顿。
- [ ] 调整和隐藏阅读线，点屏幕中央收起控制栏。进入全屏，切到后台再返回，检查常亮恢复或不支持提示。
- [ ] 设置反复 1 次和 2 次，拖标签微调，核对落点与计数。手动拖过触发点不跳，拖到谱首和点重置轮次都应清零。
- [ ] 切手动跳转，先放弃直到按钮消失，再重置并确认。依 README 配置 D.S. al Coda、一房二房，并测试 D.C. 回谱首、禁用和删除规则。
- [ ] 切翻页模式，左右滑动、点左右区域、横屏双页，检查向前翻时自动跳转和手动确认。
- [ ] 用画笔及荧光笔标注，测试换色、粗细、整笔擦除、撤销重做和隐藏。双指移动缩放后核对位置，换设备复核。
- [ ] 完成缓存后开飞行模式，从主屏幕重开图片和 PDF，修改速度与标注，关闭重开后检查待同步数量。联网后应自动清零，另一设备同步后能看到更新。
- [ ] 两台设备离线分别修改同一曲谱的速度和跳转，再依次联网，确认两项都保留。导出 ZIP 检查索引与文件，确认同步完成再清空已连接仓库的本地缓存，联网重新打开。


## 验收记录（Antigravity，2026-12-17）

- 复跑 lint / 18 项单测 / build / 4 条 Playwright 冒烟：全部通过。仓库内未发现令牌。
- 审阅 jumpEngine、Reader、JumpEditor、github.ts：跳转语义（次数、activateAfter、手动放弃、拖动不触发、同帧取最前）与 SPEC 一致。
- 小修：
  1. 跳转线拖动微调原先无法跨页（落点被夹在原页内），改为按布局换算全局坐标。
  2. 自动滚动 effect 每次重渲染都重置计时，翻页/换挂载范围时会丢一帧位移造成轻微顿挫，改为仅在开始播放时初始化。
  3. 新建 To Coda 时自动预选最近的 D.S./D.C. 规则作为生效条件。
  4. 看谱页的"自动/手动跳转"切换现在会保存到本机设置。
- 待真机验证：安卓常亮、相机、安装、双指、20 页滚动帧率、真实 GitHub 令牌读写。
