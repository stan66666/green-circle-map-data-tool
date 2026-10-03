# 项目最终卫生审查

日期：2026-10-03（Asia/Shanghai）。Project Hygiene = PASS；底层恢复点 `74bf33fd16ce37ff60173c36f2040672639130f4` 已普通推送 private origin/main 并复核 0/0。

## 范围与分类

扫描 1198 个已跟踪文件（源码、测试、配置、脚本、文档、UI 资源）。本地未跟踪审计/截图另做路径盘点，保留原位，不参与源码发布；dist/node_modules/CAS/正式数据不当作死代码候选。

| 分类 | 数量 |
|---|---:|
| KEEP | 1178 |
| DELETE | 0 |
| MERGE | 5 |
| ARCHIVE | 0 |
| REVIEW | 15 |

数量按审查起始的已跟踪文件口径，新增发布核验工具和本报告/冻结文档单独记录。自动搜索初筛 51 项无显式文本引用，其中 36 项属于测试发现入口，转 KEEP；15 项离线工具为 REVIEW。没有把动态 import、测试发现或类型包当成无消费者证明。

## 实际清理与依赖证据

实际删除文件：无。实际合并：`scripts/release-gate.ps1` 删除旧 411-test 已知失败豁免分支，合并为严格 Python 门禁；`scripts/package-friends-release.ps1` 移除对该豁免的调用。`scripts/StorageLifecycle.psm1` 与 `scripts/analysis/verify-packaged-add-and-compare.ts` 合并发布临时目录的短 workspace ID 支持，默认生命周期行为保留。`tests/test_release_gate_scripts.py` 对应更新为拒绝失败和 skip，测试数量不减少。旧失败分支只由打包入口和旧测试调用，5 个旧失败已在最终底层验收修复；用户要求 0 FAIL / ERROR / SKIP，因此继续保留豁免没有发布价值。旧失败报告仍保留。

成品施工中发现 Windows 长路径导致临时基座清理失败；缩短本轮专用 workspace ID 和运行目录，并对经过边界校验的临时路径使用 Windows 扩展路径。失败日志保留，不改系统长路径策略，不触碰正式数据。修复后重跑正式全量测试，再从新的 clean commit 构建。

`vitest.config.ts` 合并对 `.packaging` 的精确排除，防止临时源码副本进入正式测试发现。默认排除项保留，正式 548 项测试没有缩减；重复副本发现的失败轨迹留在本地审计。

新增两项必要发布核验工具：完整回归收据必须匹配 clean commit、全部源码 SHA 和当前规则；新构建的 frozen Parser 在专用打包 workspace 中重解析单一基座，拒绝新规则配旧 Snapshot。PackagedApp 和 Archive 两道成品门禁继续强制执行。

所有 40 项活动 CSS 仍在 styles.css 导入链；本轮不做视觉重构。service/adapter/helper、兼容入口、共享类型、证据/知识/覆盖/备份链路具有运行或测试价值，保留。未证实可删的离线诊断工具保留 REVIEW，清单在本地机器报告。TODO/FIXME 文本扫描无活动命中。依赖 5 production + 19 development 全部保留：concurrently/cross-env/wait-on 有 package scripts 消费，@types 由 TypeScript 类型发现消费，其余为运行、构建或测试入口；未做 lockfile 升级。

## 前后统计与验证

| 项目 | 前 | 后 |
|---|---:|---:|
| 源码/测试/配置/资源逻辑字节（不含 docs） | 34074796 | 34085718 |
| scripts 文件 | 75 | 77 |
| UI 资源/CSS | 221 | 221 |
| production / development dependencies | 5 / 19 | 5 / 19 |
| Python | 531 PASS | 531 PASS，0 FAIL/ERROR/SKIP |
| TypeScript | 548 PASS | 549 PASS，0 FAIL/pending |
| build | PASS | PASS |
| 正式 SHA | 44/44 不变 | 44/44 不变 |

最终审核 8 MB JSON 原件保留 CAS 与本地审计，Git 使用约 80 KB 可移植摘要和原件 SHA；逐事件 ID/分类、Gold migration、旧 FAIL/REVIEW 历史不删除。仓库没有新增完整 Raw Evidence/Mechanic Graph/Resolution ledger、DB/W3X/冻结二进制/截图/日志/ZIP。

Known-Good 726、54/9/2/26、Fresh confirmed gameplay 0、21 reviews、36 read_ok_empty、source failure 0、Worker/cache/reverse/Snapshot/backup restore 均再次通过。初次比较与缓存写入并行导致 interrupted_or_running，失败收据保留；待缓存结束后按顺序复验通过，未改底层。源数据 SHA 全程保护；新图不登记。

## 冻结与发布边界

底层已按 [冻结规则](bottom-layer-freeze.md) 正式冻结。本提交完成卫生/稳定源码 checkpoint，普通推送后由本地执行收据验证远端 SHA。成品 ZIP、直接启动、三主题资源、隐私、SHA 和桌面放置仍属于提交后的独立验收；本报告不预写它们通过。最终状态在同一 `.packaging/audits/stable-final-20261003/` 执行收据及交付说明中记录。

施工前已有三项无关修改与旧未跟踪材料保留；打包使用同历史的独立 clean committed checkout，禁止从脏工作区打包。到稳定分享包交付后停止，不开始 UI 精装修。

成品基座重解析会由 Parser 自动保存原图副本。发布收尾在身份验证后剥离该专用临时 source 目录，ZIP 门禁继续要求没有 W3X/W3M；失败收据保留。

成品门禁的旧“全地图完整覆盖”要求与已冻结的 Unknown 边界不相容。核对 Known-Good 726 后，发布验证改为严格要求已提取工件覆盖完整、真实来源失败 0、36 合法空成员、unresolvedArtifacts=0（语义未确认工件仍保留 Unknown）、领域未归属 0；原地图 coverageComplete=false 和所有 review issues 原样记录。没有放宽底层或宣称全地图覆盖。

稳定成品添加/比较验收暴露内置无原图基座的可复现 ENOENT。按冻结文档的功能 Bug 条款做最小 Comparison 修复，原图 SHA 核对仅对合法内置基座使用快照证明，普通用户地图仍严格核对实际原图。当前 adapter 身份更新，三个隔离样本重新提取并按当前身份完整回归，旧快照和失败收据保留。新增 1 项正反向/缺失/篡改功能回归，TypeScript 549 项；测试没有删除或 skip。

不同版本之间的已知到缺失等知识状态退化属于 unknown 比较输出，发布脚本原样记录并检查其 gameplayDirection=unknown；不把它们当成来源读取失败，也不为了通过门禁删除。实际 source_inventory 逐侧确认 member failure=0、read_ok_empty=36；同源缓存和完整比较证据继续约束真正 Parser/采集退化。

冻结 Parser 进程遇到深层 Windows 路径限制，仅修正调用参数的扩展路径处理，正式源码模式和系统设置保持原状。已有调用测试扩展覆盖普通/coverage-only 冻结模式，测试总数仍为 549；真实成品解析、比较、备份恢复再次通过，失败日志保留。当前规则身份不变，因此复用已匹配的完整 Gold/Worker/cache/reverse/Snapshot 证据。

成品验收脚本在基座目录重定位后仍使用旧仓库对象读取来源清单，造成 ENOENT；仅修正验收脚本，使用已重定位的隔离目录。实际冻结解析成功，原失败日志保留；完整 Python 531/531、TypeScript 549/549 与构建再次通过，底层规则身份未变。

分享数据库副本虽然已匿名化并删除个人历史，SQLite 未使用页面仍保留旧路径。修复仅对发布副本执行 VACUUM 后再截断 WAL；已有回归关闭 secure_delete 并检查整个 DB 文件字节，修复前 FAIL、修复后 PASS。正式 DB 与正式地图不改写，底层规则身份不受该发布副本处理影响。

成品功能门禁已通过后，目录检查的 SQLite URI 拼接与 Windows 扩展路径冲突；仅修正发布验收工具的只读 URI 编码，并扩展已有测试覆盖空格、中文、井号和扩展路径。工具目录计入 Parser 内容摘要，因此按新身份重新提取三个隔离样本并重验完整 Gold/Worker/cache/reverse/backup；没有重写旧快照身份，28 份 Parser 运行源码及比较逻辑不变，原收据保留，完整回归再次通过。
