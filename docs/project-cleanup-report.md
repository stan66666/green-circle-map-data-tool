# 项目目录清理报告

## 结果

本次只处理项目目录内可明确证明为缓存或重复副本的内容，没有执行全局清理、Git 清理或地图解析。

- 清理前：21,776,385,322 字节，100,792 个文件，10,395 个目录。
- 批次完成、报告写入前：21,483,997,935 字节，99,173 个文件，9,873 个目录。
- 最终值（含两份报告）：21,483,984,254 字节、99,173 个文件、9,873 个目录。
- 批次净回收：292,387,387 字节（约 278.8 MiB）；目录减少 522 个。
- 最终快照比首次盘点少 292,401,068 字节；两份报告共 18,643 字节，`app_data` 在清理期间减少 32,324 字节。
- 完整盘点与 Top 30/50 排名见 [项目目录清理盘点](project-cleanup-inventory.md)。

## 批次执行

### Batch 1：确定的临时缓存

清理 `tmp` 下 30 组 Chrome/Edge 预览配置内的 275 个纯缓存目录：`Cache`、`Code Cache`、`GPUCache`、`DawnGraphiteCache`、`DawnWebGPUCache`、`ShaderCache`、`GrShaderCache`。递归移除了 1,615 个文件和 522 个目录，回收 290,142,587 字节。

删除前确认没有 Chrome/Edge 进程。只移除了浏览器可重建缓存；History、Sessions、Preferences、Crashpad 转储、扩展存储和预览图保留。缓存类型目录复查为 0。

### Batch 2：可重建构建产物

确认 `dist` 是项目构建生成的当前运行产物。执行 `npm run build`，构建前置脚本清理 `dist/renderer` 后重新生成，再构建 Electron 主进程和 preload。构建后 `dist` 为 180 个文件、34,841,116 字节；旧内容已被新产物取代，净回收为 0。旧发布包和历史版本都保留在 `.packaging`。

### Batch 3：精确重复截图

对截图计算 SHA-256，并扫描 Markdown、HTML 等正式文档中的文件名引用。移除了 4 张未引用副本；每组保留相同哈希文件，并保留已引用截图和 final 命名图。

| 删除路径 | 字节 | SHA-256 | 保留副本 |
|---|---:|---|---|
| `docs/screenshots/theme-dynamic-depth/technology-five-elements-profile.png` | 345,801 | `062ACF8E914ED44D58158840B004F5BCEA99365BA7295EC048E90A3942C11CD1` | `docs/screenshots/design-preview/material-polish-tech-growth-profile.png` |
| `docs/screenshots/design-system/home-recomposition/tech-before.png` | 732,306 | `6E39266C7258F09F1B1C222F99BA15FD045D63463EFE7EECDBBD4A9479BF00BF` | `docs/screenshots/design-system/deep-finish/tech-home.png` |
| `docs/screenshots/design-preview/technology-spectrum-hero-dialog-final-2.png` | 390,690 | `7D1F446CD84CEB692726F813F7390072587D8E579334EC837993A938EF7298D1` | `docs/screenshots/design-preview/technology-spectrum-hero-dialog-final.png` |
| `docs/screenshots/design-system/home-recomposition/fantasy-before.png` | 776,003 | `95815EF64B8E4A5094556D0665F0C85145C3266694E4CFE058E785075EEC29EF` | `docs/screenshots/design-system/deep-finish/fantasy-home.png` |

## 回收来源排行

本轮只有两个类别产生了正向回收，因此如实列出两项，不补造第五名：

| 排名 | 来源 | 回收字节 |
|---|---|---:|
| 1 | `tmp` 内 Chromium 可重建缓存 | 290,142,587 |
| 2 | 文档未引用的精确重复截图 | 2,244,800 |

`dist` 在 Batch 2 中重建，前后净回收为 0，不计入回收排名。

## 验证结果

- `npm run build`：通过；TypeScript 检查、renderer 构建与输出校验、Electron 主进程/preload 构建完成。
- renderer 资产校验：127/127 个资产可达，共 24,084,789 字节。
- 三主题静态资源核对：源码中存在 Minimal、Tech、Fantasy（`minimal`、`technology`、`anime`）主题规则；字体回退仍使用系统字体栈（包括 `Consolas`、`Microsoft YaHei UI`、`Segoe UI`、`Songti SC`、`SimSun`），没有新增字体文件。构建资源校验 127/127 通过；Electron 页面加载失败，因此实际插画/texture/icons 的渲染和 Minimal 回归表现不能确认。
- `npm test -- --reporter=dot`：88/89 个测试文件通过，437/438 项通过。唯一失败是 `src/electron/__tests__/comparison-worker.test.ts` 无法在受限运行环境中访问父目录并解析 worker；按任务边界只记录，没有改比较语义。
- 文档截图链接：104 个静态图片/截图引用和 12 组 HTML 动态截图对照均核查；缺失引用 0。
- 地图解析：没有运行完整地图解析器。构建只运行 TypeScript/Vite；截图专用启动以只读方式读取 SQLite 源库，并只复制少量已生成地图资料到临时副本。
- 保留确认：未删除地图、源数据、SQLite 主库、备份、解析/对比事实、`.packaging` 发布历史、`.git`、依赖或正式截图基线；未改动 UI/主题源文件。
- Git 状态：清理前已有 109 个已修改、92 个未跟踪、0 个暂存项；清理批次后原状态未变。两份报告是本次新增文件，其余既有变更没有重置或覆盖。

## 并发运行记录

最终复点发现 `app_data` 从 6,556 个文件、1,646,547,530 字节变为 6,554 个文件、1,646,515,206 字节；差额的两个文件路径未被首次清点单独记录，因此无法准确辨认。清理操作没有把 `app_data` 列为目标，也没有尝试恢复未知文件。

同一时段 `app_data/logs/comparison.jsonl` 追加了一条 2026-09-29 01:17:24（北京时间）完成对比的记录；检查时观察到 Electron 后台进程但没有可见窗口，我没有结束这些进程；最终进程复点时它们已退出。主数据库文件当前为 24,145,920 字节，修改时间仍显示 2026-09-20 20:38；没有建立清理前数据库哈希，因此本报告不声称其字节级前后相同。

## Electron 页面检查限制

实际 Electron 截图启动尝试了项目截图脚本（本地 HTTP 服务）和本地 `file://` 产物；两者均在渲染页面加载阶段返回 `ERR_FAILED (-2)`，未生成截图。另试了 ASCII 临时路径，结果相同。临时数据副本已清理，没有更改代理、网络设置或项目 UI 代码。

因此，Home、Maps、Growth、Hero、Classified、Monsters、Pets、Comparison 的实际 Electron 页面，以及 Minimal、Tech、Fantasy 的视觉渲染，本次无法在当前桌面运行环境中确认。构建资源与 UI 单元测试通过，但不能替代这项视觉检查。

## 保留供复核的内容

- `tmp` 剩余约 71.6 MB、30 组浏览器配置；缓存清理后保留历史、会话、崩溃转储、扩展状态与预览图。扫描时没有 Chrome/Edge 进程；这些配置的后续用途未知。
- `.packaging` 仍占约 18.45 GB，含正式发布包、地图/数据库快照、审计和备份。因其有历史与恢复价值，本次全部保留。
- Electron 视觉检查未通过；需要在可正常载入项目页面的桌面环境复核三主题和八个路由。
