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
