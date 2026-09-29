# GitHub 最终收尾：本地仓库审计

审计日期：2026-09-29（Asia/Shanghai）

## 当前本地仓库状态

- 仓库：`https://github.com/v4zpvrn9nf-commits/green-circle-map-data-tool.git`，用户说明为现有 private repository。
- 当前分支：`main`；本地 upstream 为 `origin/main`。
- HEAD：`068adbdbaf9723f27b0a725072de25179e4141c7`（2026-09-09，`ci: remove completed temporary release assembly workflow`）。本地 `origin/main` tracking ref 与 HEAD 相同。
- 最近提交、local tags/branches：本地有 `main` 与 `codex/pet-module-v1.0.14` 两个分支，`v1.0.21` 一个 tag。没有删除或改写任何 ref。
- HEAD 跟踪 833 个文件。工作区有 111 个 tracked 状态项（97 修改、14 删除）；索引原本为空。加入 `tmp/` 忽略后，Git 仍显示 541 个未跟踪文件，主要为 `docs/` 439、`src/` 78、`scripts/` 11、`tools/` 9、`tests/` 4。文件均保留在本机。
- 本地 `tmp/` 中仍有 3,678 个浏览器 profile/cache 文件（71,272,615 字节），已由 `.gitignore` 排除；此规则只隐藏于 Git 状态，不删除本地文件。
- 没有 submodule。Git LFS filter 配置存在，但没有 tracked `.gitattributes`、LFS pointer 或 LFS 跟踪文件。没有运行 LFS 上传。

## GitHub 远端只读访问结果

通过已授权的只读 GitHub API 核对，仓库为 private，默认分支为 `main`。远端仅有 `main` 分支，HEAD 为 `068adbdbaf9723f27b0a725072de25179e4141c7`；远端唯一 tag `v1.0.21` 指向 main 历史内的提交。远端 main 递归树有 1,029 个 tree entries / 833 个文件，未截断，与本地 HEAD 路径集合完全一致（两侧独有路径均为 0）。当前远端树没有 `.packaging`、`tmp`、`dist`、`node_modules`、正式数据库、ZIP、EXE、DLL、Electron runtime 或浏览器 cache；`app_data` 只有三个 `.gitkeep` 占位文件。仓库具备 push 权限。

GitHub Releases / 附件查询两次未能完成，故 Release 发布记录和附件状态仍为 **UNKNOWN**；本轮不删除或修改 Release、tag、branch。远端树审计已确认，可以据此准备当前分支的正常提交；推送前仍须确认远端 main 没有变化。

## `.gitignore` 与当前跟踪内容

原规则已忽略 `.packaging/`、`node_modules/`、`dist/`、`coverage/`、`.tmp*`、Python cache、日志、地图包，以及 `app_data` 下的正式数据库、地图版本、备份、日志和临时数据。app_data 当前在 HEAD 中只有 `.gitkeep` 占位文件；正式数据库与地图运行数据未被 Git 跟踪。

本轮根据实际发现的 3,678 个浏览器预览 profile 与运行缓存，新增 `tmp/` 忽略；并增加全局 SQLite `*.db-shm`、`*.db-wal`、`*.db-journal` sidecar 忽略。文件仍留在本机，没有删除。当前 HEAD 未跟踪 `.packaging`、`dist`、`tmp`、`node_modules`、正式 DB、ZIP、EXE 或 DLL。

HEAD 中的历史截图属于 `docs/screenshots/` 下的 curated 项目验收图；这与 `tmp/` 浏览器 profile/capture 运行环境分开处理。当前主题资源入口 `src/app/styles.css` 引入 Tech、Fantasy、Minimal 和 typography 系统；`src/assets/theme/` 下 SVG/WebP 与 `docs/theme-assets.md` 是本轮待纳入成果。没有发现需要新增字体二进制；字体系统由 CSS 规则和系统字体栈实现。

## A. 必须保留

- `src/` 当前业务代码和三个主题；特别是 `technology-channel-system.css`、`fantasy-adventure-codex.css`、`typography-system.css` 及其导入的主题样式、纹理、SVG/WebP 素材和模型/肖像清单。
- `scripts/`、`tools/`、`tests/` 与有效配置；包括 `tools/packaging_history.py`、存储治理测试及文档。运行工具和规范入 Git，实际 CAS payload 不入 Git。
- `docs/theme-assets.md`、三个主题/字体完成报告，以及 `docs/packaging-storage-v2.md` 和迁移报告。
- `app_data/` 本机正式数据保留在本地；仓库仅保留空目录占位文件和忽略规则。
- `.packaging/` 的本地历史恢复能力保留；它已经被忽略，并且不在本地 Git 的任何可达对象历史中。
- 正式发布 ZIP 保留在 `.packaging/release/` 本地留档。GitHub Release 附件状态远端未知，不能据此删改。

## B. 应停止跟踪但本地保留

- 当前无已跟踪的 `.packaging/`、构建目录、浏览器 profile、数据库、ZIP/EXE/DLL 或 runtime 文件需要执行 `git rm --cached`。
- `tmp/` 下的浏览器预览 profile、Crashpad、缓存、临时截图和临时数据库，以及本机 `.packaging/` CAS 都继续只留在本地。新增 ignore 规则阻止后续误 add，不删除现有文件。
- `docs/audits/v901-identity-root-cause/before-report.json`（98,623,881 字节）和其他大型原始审计 JSON 仅保留本地待分类，不进入这次提交候选；未删除或改名。

## C. 当前分支删除候选

工作区已有 14 个删除项，均位于样式/展示层：12 个旧主题 CSS、`ThemeMotionLayer.tsx` 与其测试。当前 `src/app/styles.css` 已导入新主题系统且没有引用这些旧文件；当前测试中有断言确保旧动效层不渲染。远端 main 与本地 HEAD 完全一致，确认这些文件仍在远端当前树；可随本次正常提交从当前分支移除，旧 commit 历史仍可恢复。

没有证据表明要删除其他 tracked 源码、数据、配置或合法主题资源。仓库级缓存、release ZIP、Electron runtime 与正式 DB 在 HEAD 中均未跟踪。

## D. 远端已存在、需要进一步判断

远端当前文件树已核实，与本地 HEAD 一致。远端不存在本报告建议排除的运行时/缓存路径。GitHub Release 附件状态尚未核实；逐项记录见 [github-remote-cleanup-plan.md](github-remote-cleanup-plan.md)。

## E. 不确定，不处理

- `docs/audits/` 下 61 个本地生成/审计 JSON（合计约 155.9 MB）。最大报告 98.6 MB；其中部分旧 blob 仍在本地 Git 历史。审计证据是否需要作为 GitHub 当前文件应单独决定。
- 348 个未跟踪截图（约 90.3 MB）里，仅与纳入文档对应的最终主题截图纳入候选；未被当前文档引用的旧阶段截图不自动纳入。没有删除本地截图。
- `.git/objects` 中有 3 个 Git 自身临时对象文件（`git count-objects` 报 7.91 MiB garbage）。不手动清理 Git 内部对象。
- 对历史对象重写保持 `KEEP IN HISTORY`。本轮不使用 filter-repo/BFG，也不 force push。

## 忽略规则审计

| 内容 | 当前规则/状态 | 审计结论 |
|---|---|---|
| `.packaging/` | 已忽略 | 保持本地，不上传 |
| `app_data` 正式库、地图、备份、日志、temp | 有目录/扩展规则 | 保留本地，仅 `.gitkeep` tracked |
| `node_modules/`、`dist/`、`coverage/` | 已忽略 | 未误跟踪 |
| Python cache、日志、地图包 | 已忽略 | 未误跟踪 |
| `tmp/` 浏览器 profiles/cache | 本轮新增 | 保留文件，只停止出现在 Git 状态中 |
| SQLite WAL/SHM/journal | 本轮新增全局 sidecar 规则 | 静态正式 DB 文件与临时 sidecar 分开 |
| curated `docs/screenshots/` | 部分明确目录排除，当前有合法跟踪截图 | 只纳入文档引用的最终主题截图；不纳入 browser runtime |

## 文件大小与 Git 历史

- 当前项目目录文件逻辑长度约 6.069 GB，其中本地 `.packaging` 约 3.024 GB；包含本机数据与忽略目录，不代表 Git 上传量。
- `.git` 目录约 292,471,236 字节。`git count-objects -vH` 报告 7,354 个 loose objects、约 270.87 MiB loose 数据、0 pack，另有 3 个内部 garbage 文件约 7.91 MiB。
- HEAD 与所有本地 refs 可达 2,923 个 blob，原始总长 466,223,925 字节。当前 HEAD 最大 blob 为 `docs/audits/common-fact-closeout-reconciliation.json`（21,058,528 字节）。HEAD 前 50 与工作树前 50 清单见下方附录。
- 远端 refs（`main` 与其祖先 tag `v1.0.21`）中，不在当前 HEAD 的历史 blob 有 551 个、原始长度合计 14,354,553 字节；当前本地 loose-object 文件约 5,110,960 字节。其前 20 见附录。此物理大小只是本地对象布局，不等于 GitHub 服务端空间。
- 本机另有 `codex/pet-module-v1.0.14` 本地分支，故本地所有 refs 的历史对象总量高于远端。不得将本地独有 refs 的对象容量误报为 GitHub 当前历史体积。
- 历史中的 `.packaging` 路径为 0。历史中有 1,165 个 `tmp/` blob（原始 143,729,380 字节、当前 loose object 5,980,519 字节），主要是旧浏览器 profile/cache；HEAD 已不含这些路径。
- 远端 main 历史最大非 HEAD blob 为已删除的 `src/assets/technology-night-city.png`（2,201,295 字节，当前本机 loose object 2,188,513 字节）；未发现数百 MB / 数 GB 的远端历史误提交。远端历史重写不值得执行。

## 当前阶段结论

本报告记录本地与远端的基线审计。Release 附件元数据仍未知；没有对 Release、tag 或 branch 做直接修改。代码与治理文件已在本地提交为 `2ac60a72852702da996b2f0cc0e4fc53964f1adf`；普通 push 在 HTTPS/TLS 握手阶段失败，GitHub 尚未同步。详见 [github-final-publish-report.md](github-final-publish-report.md)。不重写历史、不 force push。



### 附录：当前工作树 tracked Top 50

| 字节 | 路径 |
|---:|---|
| 21058528 | docs/audits/common-fact-closeout-reconciliation.json |
| 3574157 | docs/audits/common-fact-uncertainty-groups.json |
| 2351160 | src/assets/anime-archive-cover-v2.png |
| 2282842 | src/assets/anime-map-archive.png |
| 2200752 | src/assets/anime-creature-archive.png |
| 2150203 | src/assets/technology-command-deck.png |
| 1854791 | docs/audits/common-fact-uncertainty-source-resolution.json |
| 1745788 | src/assets/technology-hud-archive.png |
| 1333252 | src/assets/technology-command-chamber-v2.png |
| 1312482 | docs/screenshots/pets-module/pets-technology-associations.png |
| 1310031 | docs/screenshots/pets-module/pets-technology.png |
| 1184824 | docs/screenshots/technology-integrated-glass/comparison-v1.png |
| 1070700 | docs/audits/project-data-2026-08-10/project_data_completeness.json |
| 1066526 | docs/screenshots/technology-integrated-glass/settings.png |
| 924561 | docs/screenshots/technology-command-center/comparison-v1.png |
| 843784 | docs/screenshots/interface-themes-v3/anime-settings.png |
| 829324 | docs/screenshots/technology-integrated-glass/home-v1.png |
| 827212 | docs/screenshots/release-v1.0.9/zip-extracted-home.png |
| 775133 | docs/screenshots/ui-final/anime-home.png |
| 770884 | docs/screenshots/home-playground/anime.png |
| 756956 | docs/screenshots/ui-final/technology-v2-comparison.png |
| 736680 | docs/screenshots/ui-final/anime-home-game-running.png |
| 732314 | docs/screenshots/ui-final/anime-home-game.png |
| 719236 | docs/screenshots/technology-command-center/home-v1.png |
| 707377 | docs/screenshots/comparison-classified-towers/comparison-page.png |
| 706607 | docs/screenshots/app/comparison-pairwise.png |
| 703542 | docs/screenshots/interface-themes-v3/technology-comparison.png |
| 703115 | docs/screenshots/ui-final/technology-v2-settings.png |
| 690391 | docs/screenshots/tower-portraits/growth-technology.png |
| 685070 | docs/screenshots/tower-portraits/hero-technology.png |
| 684775 | docs/screenshots/verification/hero-towers-page.png |
| 671693 | docs/screenshots/verification/hero-page-compaction-check.png |
| 655038 | docs/screenshots/ui-final/anime-home-snake-running.png |
| 633443 | docs/screenshots/verification/parse-inspection-after-fix.png |
| 624370 | docs/screenshots/technology-integrated-glass/monsters.png |
| 615420 | docs/screenshots/ui-final/technology-home.png |
| 615246 | docs/screenshots/tower-catalog-polish/growth-technology.png |
| 614632 | docs/screenshots/home-playground/technology.png |
| 614554 | docs/screenshots/release-v1.0.2/home.png |
| 614405 | docs/screenshots/release-v1.0.2/zip-extracted-home.png |
| 612788 | docs/screenshots/ui-final/technology-home-game-running.png |
| 610388 | docs/screenshots/ui-final/technology-home-game.png |
| 609608 | docs/screenshots/tower-catalog-grid/growth-towers.png |
| 608019 | docs/screenshots/technology-integrated-glass/maps.png |
| 604984 | docs/screenshots/tower-catalog-polish/hero-technology.png |
| 602906 | docs/screenshots/tower-catalog-grid/hero-towers.png |
| 584395 | docs/screenshots/text-compaction/after-classified-towers.png |
| 583955 | docs/screenshots/text-compaction/before-classified-towers.png |
| 578227 | docs/screenshots/technology-integrated-glass/growth-towers-final.png |
| 569808 | docs/screenshots/technology-redesign/before-home.png |


### 附录：HEAD tracked Top 50

| 字节 | 路径 |
|---:|---|
| 21058528 | docs/audits/common-fact-closeout-reconciliation.json |
| 3474179 | docs/audits/common-fact-uncertainty-groups.json |
| 2351160 | src/assets/anime-archive-cover-v2.png |
| 2282842 | src/assets/anime-map-archive.png |
| 2200752 | src/assets/anime-creature-archive.png |
| 2150203 | src/assets/technology-command-deck.png |
| 1816224 | docs/audits/common-fact-uncertainty-source-resolution.json |
| 1745788 | src/assets/technology-hud-archive.png |
| 1333252 | src/assets/technology-command-chamber-v2.png |
| 1312482 | docs/screenshots/pets-module/pets-technology-associations.png |
| 1310031 | docs/screenshots/pets-module/pets-technology.png |
| 1184824 | docs/screenshots/technology-integrated-glass/comparison-v1.png |
| 1066526 | docs/screenshots/technology-integrated-glass/settings.png |
| 1044233 | docs/audits/project-data-2026-08-10/project_data_completeness.json |
| 924561 | docs/screenshots/technology-command-center/comparison-v1.png |
| 843784 | docs/screenshots/interface-themes-v3/anime-settings.png |
| 829324 | docs/screenshots/technology-integrated-glass/home-v1.png |
| 827212 | docs/screenshots/release-v1.0.9/zip-extracted-home.png |
| 775133 | docs/screenshots/ui-final/anime-home.png |
| 770884 | docs/screenshots/home-playground/anime.png |
| 756956 | docs/screenshots/ui-final/technology-v2-comparison.png |
| 736680 | docs/screenshots/ui-final/anime-home-game-running.png |
| 732314 | docs/screenshots/ui-final/anime-home-game.png |
| 719236 | docs/screenshots/technology-command-center/home-v1.png |
| 707377 | docs/screenshots/comparison-classified-towers/comparison-page.png |
| 706607 | docs/screenshots/app/comparison-pairwise.png |
| 703542 | docs/screenshots/interface-themes-v3/technology-comparison.png |
| 703115 | docs/screenshots/ui-final/technology-v2-settings.png |
| 690391 | docs/screenshots/tower-portraits/growth-technology.png |
| 685070 | docs/screenshots/tower-portraits/hero-technology.png |
| 684775 | docs/screenshots/verification/hero-towers-page.png |
| 671693 | docs/screenshots/verification/hero-page-compaction-check.png |
| 655038 | docs/screenshots/ui-final/anime-home-snake-running.png |
| 633443 | docs/screenshots/verification/parse-inspection-after-fix.png |
| 624370 | docs/screenshots/technology-integrated-glass/monsters.png |
| 615420 | docs/screenshots/ui-final/technology-home.png |
| 615246 | docs/screenshots/tower-catalog-polish/growth-technology.png |
| 614632 | docs/screenshots/home-playground/technology.png |
| 614554 | docs/screenshots/release-v1.0.2/home.png |
| 614405 | docs/screenshots/release-v1.0.2/zip-extracted-home.png |
| 612788 | docs/screenshots/ui-final/technology-home-game-running.png |
| 610388 | docs/screenshots/ui-final/technology-home-game.png |
| 609608 | docs/screenshots/tower-catalog-grid/growth-towers.png |
| 608019 | docs/screenshots/technology-integrated-glass/maps.png |
| 604984 | docs/screenshots/tower-catalog-polish/hero-technology.png |
| 602906 | docs/screenshots/tower-catalog-grid/hero-towers.png |
| 584395 | docs/screenshots/text-compaction/after-classified-towers.png |
| 583955 | docs/screenshots/text-compaction/before-classified-towers.png |
| 578227 | docs/screenshots/technology-integrated-glass/growth-towers-final.png |
| 569808 | docs/screenshots/technology-redesign/before-home.png |


### 附录：本地所有 refs 中不在 HEAD 的最大 20 个 blob

此表包含本机 `codex/pet-module-v1.0.14` 分支等本地 refs，不代表 GitHub main 的历史。远端 main refs 的最大 20 个历史 blob见下表。

| 原始字节 | loose object 字节 | object id | 历史路径 |
|---:|---:|---|---|
| 98623881 | 10989307 | 3cb6c6b6ab56b3bae12f907431585b096a87bbc0 | docs/audits/v901-identity-root-cause/before-report.json |
| 9696114 | 961847 | 3020c3664bdf3cf5ed6132cb812f662311df6497 | tmp/edge-finished-tech-home/Crashpad/reports/ac3973cf-05c6-4e40-a823-e6d2b2c864fc.dmp |
| 5959621 | 585874 | bdea52276e10fd410c610f4fcb07cd64051b613a | docs/audits/v901-identity-root-cause/after-report.json |
| 4202496 | 156728 | 295549c48ef2ce22bf07363c58de462de50f5d74 | tmp/chrome4-tech-pets-1366/Default/Cache/Cache_Data/data_3 |
| 4202496 | 146596 | 269fb25d20a293eba0f37d5857e911af0672f383 | tmp/chrome4-fantasy-pets/Default/Cache/Cache_Data/data_3 |
| 4202496 | 31213 | f94bb55933848363640e3965a7e4206c69d899e9 | tmp/chrome4-fantasy-detail/Default/Cache/Cache_Data/data_3 |
| 4202496 | 156724 | 9158a1de92c981ce63be4955ec938a3a1ba4bec9 | tmp/chrome3-tech-pets/Default/Cache/Cache_Data/data_3 |
| 4202496 | 27237 | 18937b8096549dfd55075fe6f5565e8ee54daaef | tmp/chrome-fantasy-modal/ShaderCache/data_3 |
| 4202496 | 206253 | 417070aae5e4645985261aeca0abfd1d424c4145 | tmp/chrome-fantasy-modal/GrShaderCache/data_3 |
| 4202496 | 77890 | feded14ee5a42c172e78ad17642761b03fabb577 | tmp/chrome-fantasy-modal/Default/GPUCache/data_3 |
| 4202496 | 34085 | a37d8a3b37c88d4b9707811f31d5320183d5c02e | tmp/chrome-fantasy-modal/Default/Cache/Cache_Data/data_3 |
| 4015905 | 391104 | 90d81d535f883d4fe219a13848aab60a7e9390c8 | docs/audits/v901-semantic-integrity/after-reverse-report.json |
| 4005977 | 390809 | ff441b9e43ac86dcdcb7c49ef5bf73f9f646614b | docs/audits/v901-semantic-integrity/after-report.json |
| 3533296 | 362361 | a34108be23a2fdf32cfba52ffcf5cbdb6b65c2e0 | docs/audits/v901-identity-root-cause/after-related-units-report.json |
| 3445939 | 355579 | c6d195dbe7f13028f2cbc67b2392ebeec5d4fffa | docs/audits/v901-identity-root-cause/after-final-report.json |
| 3257919 | 321409 | c3ec645daf57249892ddf3c5d3d0b375d3a8aee2 | docs/audits/v901-identity-root-cause/final-reverse-report.json |
| 3248641 | 320227 | aaf4e11b15cce0197e77779ea839deb238524106 | docs/audits/v901-identity-root-cause/final-forward-report.json |
| 2628860 | 198461 | ed10302867b168153bc98bc3771c315f65b15dc0 | docs/audits/data-completion-2026-09-11/page-audit.json |
| 2604798 | 194601 | 471a77bff31481af8901312e5cd060313cb6065e | docs/audits/data-completeness-2026-09-10/pages/skill-data-audit.json |
| 2445164 | 229013 | 39bc9da8aa1a71ac61aea9aac26207c338a4d5cc | tmp/chrome5-fantasy-home-1366/Default/Cache/Cache_Data/f_000001 |

### 附录：远端 main 历史中不在 HEAD 的最大 20 个 blob

| 原始字节 | 本机 loose object 字节 | object id | 历史路径 |
|---:|---:|---|---|
| 2201295 | 2188513 | 3dc1f40cccc2564715de2418e6d61165c0b7df3d | src/assets/technology-night-city.png |
| 679877 | 77549 | 5543844aec6f0a71c4233cf21a4151aa29321a6c | docs/audits/project-data-latest/project_data_completeness.json |
| 287754 | 24156 | 9fe4e42261bace151d4ee1c3b6aa7b6ac9781e38 | docs/audits/project-data-latest/project_data_completeness.json |
| 265589 | 66498 | 172ec879e1d6eb831935a3e2060955b0009d5e99 | src/app/styles.css |
| 180133 | 44641 | 315bfbf6485546d57cd37918c664d28325c53427 | src/app/styles/theme-systems.css |
| 179821 | 9485 | 57d2acd37775309329e4850500fc95fd24550979 | docs/audits/version-data-integrity.json |
| 179821 | 9478 | 3efe43efa5065cb045ef41373ecde6832e669614 | docs/audits/version-data-integrity.json |
| 179758 | 49998 | 2e1e5f0478424e1fa53c830f4c4e7a43759f0071 | tools/build_player_tower_modules.py |
| 179598 | 44447 | dcbecf7736091d6185d8ce3ca14713be4fe731f7 | src/app/styles/theme-systems.css |
| 179543 | 44588 | ae8c8391028d8928a01fb49d02a695e7993a1f99 | src/app/styles/theme-systems.css |
| 179529 | 49964 | 543db9b72368cdbad1c3bc2a93f03eb09c2fc2ed | tools/build_player_tower_modules.py |
| 178916 | 44374 | 873c949b932dd040ca82e5a956500c574c09752c | src/app/styles/theme-systems.css |
| 178312 | 44247 | 800f38c2ab45ab172ef1f750d6d45ddbd01be774 | src/app/styles/theme-systems.css |
| 170648 | 47198 | f2608e9df33a930fec931a62645ed5501b2249d4 | tools/build_player_tower_modules.py |
| 166852 | 46175 | a57bfbcfb3e208d5f70087f7e53ea452fba4de8d | tools/build_player_tower_modules.py |
| 166816 | 46164 | 2d1f281ab121363659c25350ec9acc8fef4b27ad | tools/build_player_tower_modules.py |
| 140131 | 36485 | 3ade94949ece89ec1dd175f3ebfabd8451f921fe | package-lock.json |
| 140131 | 36500 | d24d2f5102ca1bff893729eddc45be692eb798a8 | package-lock.json |
| 140131 | 36499 | d24bfc46a36d55d255bb7451a940cf2591cd4a9c | package-lock.json |
| 140131 | 36497 | f13967133ab361ab033fafdc4ec8faa4c76a3439 | package-lock.json |
