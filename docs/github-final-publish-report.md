# GitHub 最终收尾报告

日期：2026-09-29（Asia/Shanghai）

## 发布状态

本轮整理内容已在本地 `main` 创建普通提交，但 GitHub 推送未成功。提交为 `2ac60a72852702da996b2f0cc0e4fc53964f1adf`，父提交是审计时确认的远端 `main`：`068adbdbaf9723f27b0a725072de25179e4141c7`。`git push origin main` 在 HTTPS/TLS 握手阶段失败（Schannel handshake error）；没有成功的远端接收确认，也没有绕过证书检查或更改系统网络设置。

Release/附件 API 查询超时。未修改 GitHub Releases、tags 或 branches。远端最新 SHA 最后一次成功核对为 `068adb...`；推送失败后无法重新读取，因此当前远端与本地尚未确认同步。

## 仓库与清理前后状态

| 项目 | 本轮整理前 | 本轮本地整理后 |
|---|---|---|
| 分支 / upstream | `main` / `origin/main` | `main` / `origin/main` |
| HEAD | `068adbdbaf9723f27b0a725072de25179e4141c7` | `2ac60a72852702da996b2f0cc0e4fc53964f1adf` |
| tracked 状态 | 111 项：97 修改、14 删除 | 已提交，无 tracked 改动 |
| staged | 0 | 0 |
| 未跟踪 | 541（`.gitignore` 已排除 `tmp/` 后） | 294，均为本地 `docs/audits/` 原始审计材料和未选入的历史截图 |
| 与 upstream 关系 | 同步 | 主要变更提交后 ahead 1；GitHub 尚未收到提交 |

本轮开始时没有子模块。LFS filter 配置存在，但没有 `.gitattributes`、LFS pointer 或 LFS 跟踪文件。

主要变更提交后，又以两条普通文档提交保存这三份最终审计/发布报告及状态更正。三条本地提交相对最后核实的远端基线合计变更 359 个路径（新增 248、修改 97、删除 14），最终本地 `main` ahead 3；远端仍待安全推送。

## 提交内容

提交共 358 个路径：新增 247、修改 97、删除 14，`53,332` 行新增、`8,680` 行删除。

| 类别 | 新增数 | 内容 |
|---|---:|---|
| `src/` | 78 | 三主题样式、素材、组件/服务和测试 |
| `scripts/` | 11 | 数据与审计维护脚本 |
| `tools/` | 9 | 数据工具、静态规则和存储治理工具 |
| `tests/` | 4 | 数据与存储回归测试 |
| 文档 | 30 | 主题、字体、素材、存储治理和项目审计文档 |
| 文档引用截图 | 115 | Markdown 引用的 97 张图及 HTML 对照页需要的 18 张图 |

97 个 tracked 修改包含业务模块、比较和数据读取服务、配置、测试及审计报告的既有工作区改动；本轮没有另行重写这些逻辑。14 个删除为已不再引用的旧样式/动效文件：

- `src/app/styles/anime-adventure-theme.css`
- `src/app/styles/content-emphasis.css`
- `src/app/styles/home-ambient-outro.css`
- `src/app/styles/interaction-motion-system.css`
- `src/app/styles/responsive-polish.css`
- `src/app/styles/technology-integrated-glass.css`
- `src/app/styles/technology-night-city.css`
- `src/app/styles/technology-obsidian-palette.css`
- `src/app/styles/technology-spectrum-theme.css`
- `src/app/styles/theme-dynamic-depth.css`
- `src/app/styles/theme-motion.css`
- `src/app/styles/theme-polish.css`
- `src/shared/components/ThemeMotionLayer.tsx`
- `src/shared/components/__tests__/ThemeMotionLayer.test.tsx`

这些删除已进入本地提交；由于 push 失败，远端 main 当前还没有同步这些删除。

## 仓库清理与保护情况

- `.gitignore` 新增 `tmp/`、`*.db-shm`、`*.db-wal`、`*.db-journal`。`.packaging/`、`app_data` 运行数据、`node_modules/`、`dist/`、`coverage/` 和缓存规则继续生效。
- 没有执行 `git rm --cached`：远端基线当前树本来就没有 `.packaging`、数据库、`tmp`、构建目录、ZIP、EXE、DLL 或 Electron runtime；本机 `tmp/` 与 `.packaging/` 只由忽略规则排除，没有删除。
- 原始未跟踪审计 JSON、包括 98.6 MB 的 `before-report.json`，以及未被选中文档引用的截图仍留在本地，没有提交或删除。剩余 294 个未跟踪项没有被清理。
- `.packaging` payload 完全未进入提交。CAS 维护能力已纳入：`tools/packaging_history.py`、`tests/test_packaging_history.py`、`docs/packaging-storage-v2.md` 和迁移报告。
- `app_data` 正式数据库、地图、备份和运行数据没有触碰；当前提交没有 `app_data/database/` 或 `app_data/maps/` 文件。
- v1.0.20、v1.0.21、v1.0.22 ZIP 保持在本机 `.packaging/release/`。当前远端源码树没有 ZIP；GitHub Release 附件是否存在未能核实，也没有对发布物作任何更改。
- Tech、Fantasy、Minimal 的最终样式和素材、`typography-system.css`、`docs/theme-assets.md` 及最终主题报告均已纳入本地提交。没有新增字体二进制。

## 远端基线及清理结果

远端仓库为 private，默认分支是 `main`；审计时远端仅有 `main` 和 `v1.0.21` tag。远端 `main` 的 833 个文件路径与本地基线完全一致，未发现误上传缓存、历史快照或发布运行目录。

本轮远端实际删除/新增：**没有已确认的远端变更**，因为推送未建立 TLS 连接。待后续正常推送成功后，远端 main 才会收到这 358 个路径变更（包括上述 14 项旧样式删除）。

## 验证结果

- `npm run build`：通过。TypeScript、renderer、renderer 完整性校验（127/127 reachable assets）以及 Electron main/preload 构建均成功。
- 存储工具测试：8/8 通过。
- 精选 Vitest：8 个测试文件、81/81 通过，覆盖 App、塔页面、比较页、怪物页、模型卡和解析兼容。
- 未运行完整测试套件；已知 Windows `comparison-worker` 测试会遇到目录访问拒绝，本轮没有为此改业务代码。
- `git diff --cached --check` 对几份新纳入 Markdown/HTML/分析脚本报告尾随空白或文件末空行；不影响构建和上述测试。未为格式检查改写旧报告内容。
- Git commit 自动执行对象打包。没有运行 `git clean`、reset、checkout、restore、force push 或历史重写。

## 仓库体积与历史

- 主要变更提交后、最终报告文档提交前的体积快照：项目目录逻辑大小 `5,976,111,153` 字节，`.git` 目录 `199,469,673` 字节（包含本机数据、忽略目录和构建输出，不等于 GitHub 上传量）。文档提交只增加约 18 KB Git 数据。对象统计快照为 1 个 pack、139.25 MiB packed、42.88 MiB loose，另有 3 个 Git 内部 garbage 文件约 7.91 MiB；没有手工清理这些对象。
- 远端 `main` 历史中，不在当前 HEAD 的 blob 共 551 个、原始总长度约 14.35 MB；最大者约 2.20 MB。远端历史不值得重写。
- 本地所有 refs 还包含不在远端的 `codex/pet-module-v1.0.14` 分支，因此本地历史统计高于 GitHub main。完整历史大对象清单见 [github-final-audit.md](github-final-audit.md)；本轮不重写任何历史。

## Remaining Issues

1. 本地提交尚未推送，`main` 领先已核实的远端基线 1 个提交。原因是 HTTPS/TLS 握手失败；需要连接恢复后重新核验远端 SHA，再执行普通快进推送。
2. GitHub Releases/附件状态未核实；v1.0.21 tag 已确认存在，tag 与 Release 附件不能混为一谈。
3. 本机仍有 294 个未跟踪审计/截图文件；按要求保留在本地，未加入提交。
4. 完整测试套件和 `comparison-worker` 权限失败用例未运行；本轮精选测试均通过。
