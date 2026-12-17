# 弦页 · TabReader

在手机或平板上打开吉他谱，按曲目记住滚动速度，在反复记号处自动跳回或等你点按确认。支持 JPG、PNG、WEBP、多页 PDF、手写标注和离线阅读。

**这台 Windows 电脑**已安装项目依赖，可双击 [TabReader.cmd](TabReader.cmd) 打开本地开发版。使用期间保留命令行窗口。默认进入演示模式，导入一张长谱就能试用。要在手机上离线使用，请按下文部署生产版。

## 先试一次反复

1. 在「导入曲谱」中选择图片或一个不超过 50 MB 的 PDF。多张图片可旋转、拖拽或用上下箭头排序。曲名默认取第一份文件的名称。
2. 点进曲谱，依次选「编辑跳转」→「添加跳转」→「反复」。先点反复**结束**处，再点反复**开始**处。跨页时可以拖动谱面。保存后可拖动红、绿标签微调。
3. 点「重置轮次」，确认底部显示「自动跳转」，再点播放。阅读线第一次经过红线时，绿线会对齐阅读线。计数显示 1/1，第二次经过就继续往下走。手指拖动不会触发规则。
4. 点「自动跳转」可切成「手动跳转」。选择「跟随全局」的规则会跟着切换。若不按跳回按钮，继续滚动超过一屏后按钮消失，本次不计数。翻页时，点下一页触发规则，手动提示出现后再翻一次可放弃。
5. 点谱面中间隐藏或恢复控制栏。阅读设置里可改倒计时、阅读线和横屏双页。标注时单指写画，双指拖动或缩放，点「完成」退出。

| 要弹的段落 | 第一条规则 | 第二条规则 |
|---|---|---|
| D.C. | 在 D.C. 处点选触发点，目标自动设为谱首 | 无 |
| D.S. al Coda | D.S. 处跳到 Segno | To Coda 处跳到尾声，生效条件选第一条触发后 |
| 一房二房 | 一房末尾跳到反复开头 | 一房开头跳到二房开头，生效条件选第一条触发后 |

**管理曲谱**　手机点搜索框左侧的分类按钮。文件夹和标签旁的「＋」用于创建，「…」可以改名，清空名称并确认可删除。删除文件夹会把直属曲谱移至未分类，子文件夹提升一级。曲谱旁的「…」可追加或覆盖页面。整首替换会清除该曲的跳转与标注。多选可以批量移动、加标签和删除。

## 本地运行与验证

新电脑安装 [Node.js 24](https://nodejs.org/) 和随附的 npm。Windows 也可用 `winget install OpenJS.NodeJS.LTS` 安装后重新打开终端。进入项目目录运行以下命令。

```powershell
npm ci
npm run dev
```

打开终端显示的本机地址。开发版不注册离线服务。检查并预览生产版可执行以下命令。

```powershell
npm run lint
npm run test
npm run build
npm run smoke
npm run preview
```

冒烟测试使用本机 Chrome，自动启动并关闭 4173 端口的预览服务。已手动开启预览时请先关掉。模拟项目站点时，在构建前设置 `$env:VITE_BASE='/guitar/'`，运行冒烟测试和预览时保持相同设置。PowerShell 若限制运行 npm.ps1，可直接用 `npm.cmd`。

## 两个仓库分别放什么

```text
公开代码仓库 guitar ── GitHub Actions ──► GitHub Pages
                                             │ 下载应用
                                      手机 / 平板 Chrome
                                             │ 设备各自授权
                                             ▼
                                私有仓库 tabreader-data
                                ├─ library.json
                                └─ songs/<曲谱 ID>/
                                   ├─ meta.json
                                   ├─ annotations.json
                                   └─ files/
```

默认演示谱库与每个私有仓库的缓存各自独立。切换模式不会迁移曲谱。要多设备共用，请先连接私有仓库，再正式导入。切回演示模式仍可查看原来的本地内容。

### 1. 创建私有数据仓库

登录 GitHub，打开[新建仓库](https://github.com/new)，选择个人账号作为所有者。按下图设置后点击 **Create repository**。勾选 README 可初始化默认分支。这里不需要上传应用源码或启用 Pages。[GitHub 新建仓库说明](https://docs.github.com/en/repositories/creating-and-managing-repositories/creating-a-new-repository)

```text
Repository name     [ tabreader-data           ]
Visibility          ( ) Public     (●) Private
Add README          [✓] On
                    [ Create repository ]
```

### 2. 为每台设备生成细粒度访问令牌

从头像进入 Settings → Developer settings → Personal access tokens → Fine-grained tokens，或直接打开[细粒度令牌页面](https://github.com/settings/personal-access-tokens)。点 **Generate new token**。

```text
Token name          [ TabReader-手机 ]
Resource owner      [ 私有仓库所属的个人账号 ]
Expiration          [ 选择合适的有效期 ]
Repository access
  ( ) All repositories
  (●) Only select repositories
      └── [✓] tabreader-data
Permissions → Repository permissions
  Contents          [ Read and write ]
  Metadata          [ Read-only，自动添加 ]
                    [ Generate token ]
```

只选择数据仓库，其他可选权限留空。生成后复制令牌到对应设备。每台设备单独生成便于独立撤销。过期时创建新令牌，在该设备设置里替换即可。[GitHub 令牌说明](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/managing-your-personal-access-tokens)和[文件读写权限说明](https://docs.github.com/en/rest/repos/contents)

**保管令牌**　应用按需求将令牌与可选 PIN 存在当前浏览器的 localStorage。PIN 只防误开，不加密数据。同一域名和端口下的其他页面可能访问这些值。请使用可信的个人站点和设备，避免与不可信项目共用同一站点来源。不要把令牌发到聊天、提交到 Git、填入 Pages 构建变量或截图分享。若泄露，立即在 GitHub 撤销。

### 3. 发布前端到 GitHub Pages

1. 新建另一个公开的空仓库，例如 `guitar`，不要添加初始化文件。这里只放代码。登录有推送权限的 Git 账号，在本地项目根目录执行下方命令。示例假定尚未配置 origin，替换其中的用户名。
2. 在**代码仓库**打开 Settings → Pages → Build and deployment，将 Source 设为 **GitHub Actions**。可以在首次推送前设置。若首次流程因 Pages 尚未启用而失败，启用后在 Actions 中重新运行「发布弦页」。
3. 等待 Actions 完成后打开部署步骤返回的网址，通常为 `https://你的用户名.github.io/guitar/`。以后向 main 推送会自动检查、测试、构建并发布。[GitHub Pages 发布来源说明](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)

```powershell
git remote add origin https://github.com/你的用户名/guitar.git
git push -u origin main
```

[部署工作流](.github/workflows/deploy.yml) 默认使用仓库名作为路径。个人主页仓库或自定义域名根目录部署时，到代码仓库 Settings → Secrets and variables → Actions → Variables 新建仓库变量 `VITE_BASE`，值设为 `/`，再运行工作流。应用使用 HashRouter，刷新曲谱地址不会要求服务器配置额外路由。

### 4. 手机连接、安装与离线阅读

1. 安卓 Chrome 打开上一步的 HTTPS 网址。点右上角设置，关闭「演示模式」。输入 `你的用户名/tabreader-data` 和该设备的令牌。
2. 点「测试读写权限」。它会在私有仓库创建并删除一个随机命名的临时文件，留下两条提交记录。看到「读写成功」后点「保存设置」。首页显示「已同步」后再导入。平板重复以上操作，填写同一仓库。
3. 打开 Chrome 右上角菜单，选择「添加到主屏幕」或「安装并创建快捷方式」→「安装」。按提示完成后从主屏幕启动。[Chrome 安卓安装说明](https://support.google.com/chrome/answer/9658361?hl=zh-Hans&co=GENIE.Platform%3DAndroid)
4. 联网打开需要离线练习的每首曲谱，等全部页面下载完成。多图曲谱可翻到末页检查。首次使用前建议开飞行模式，关闭并重开应用，确认谱面和标注均可见。仅看到首页缩略图时，完整谱面可能还未下载。

## 同步和备份

- 修改先写入 IndexedDB，约 2 秒无新修改后开始上传。网络恢复或下次启动时自动重试。设置里的「立即同步」可主动拉取更新。待同步数量按文件计。上传完成后再切换设备。
- GitHub 版本冲突时，按共同版本比较字段，带 ID 的列表逐项合并。同一字段冲突采用较新的更新时间。请保持设备时间准确，避免在两台设备同时删除或替换同一首曲谱。已打开的曲谱可返回谱库同步后重开。
- 设置里的「导出全部数据」可下载当前谱库 ZIP，包含索引、曲谱元数据、文件和已有标注，排除本机令牌与 PIN。请联网导出未完整缓存的谱库。压缩包在内存中生成，超大谱库建议在电脑操作。当前没有一键导入 ZIP。
- 待同步时无法清空缓存。已连接仓库时清缓存后需要重新联网下载。演示模式清空会永久删除本地曲谱，建议先导出。浏览器清站点数据或无痕窗口关闭也可能丢失本地修改。
- 若连接失败，核对私有仓库名称、默认分支、令牌有效期和 Contents 读写权限。屏幕常亮受系统电量策略和浏览器支持影响。

更多信息见[功能规格](docs/SPEC.md)和[交付记录与安卓验收清单](docs/CODEX_REPORT.md)。
