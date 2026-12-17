# 弦页 TabReader · 交付记录

## M1 谱库与导入

- 完成 React 18、Vite、严格 TypeScript、HashRouter、Zustand、Dexie 基础，GitHub 读写和连接测试，演示模式、主题与 PIN，多级文件夹、标签、多选、搜索排序、图片和 PDF 导入、页面增改。
- 文件包括根目录入口与工具配置、src 下 main、Library、Settings、Upload、common、style、library.module、media、model、store 及 storage 下 cache、github、github.test、syncQueue。
- npm run lint、npm run test（2 项）、npm run build 均通过。使用内存后端验证 SHA 与路径。未用真实令牌验证跨设备，冲突恢复留给 M4。
- 自行决定事项。默认演示模式，每个仓库独立缓存。文件使用随机名避免覆盖缓存，pages 增加可选 file 和 pdfPage 支持多份原始 PDF 和图片混排。整首替换清除标注和跳转，逐页覆盖保留原页坐标。触屏用上下键调整顺序。无拼音首字母搜索（加分项）。
