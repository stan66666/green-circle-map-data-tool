# `.packaging` 第二阶段历史快照退役计划

审计日期：2026-09-29（Asia/Shanghai）  
范围：仅审计并计划处理本报告列出的 10 个历史快照根目录；不重做全量 SHA-256 扫描，不运行地图解析，不改动业务代码、正式数据或发布包。

## 执行决定

初始只读盘点提出 8 项整目录退役候选和 2 项完整保留项。执行删除前，自动审核拒绝了八目录批量递归删除，原因是尚未证明每个大快照均可由现存正式数据安全替代；没有目录被删除。随后完成候选输出与当前正式工件的定向 SHA-256 对比，发现若干候选存在当前正式工件中没有的文件或内容差异。按“无法确认则保留”的原则，**本轮不删除任何候选目录**。先前提取的 4 份小型审计证据及清单保留作后续人工复核材料；没有按 SHA 对跨历史树做零散删除。

本轮删除释放空间为 **0 字节**。删除前 `.packaging` 为 **15,873,099,103 字节**、60,216 个文件、4,604 个子目录；只新增小型 `retained-history` 清单、审计证据副本和定向核验结果。这是逻辑文件长度，不是 NTFS 实际分配空间。

## 运行、构建和历史报告依赖

精确搜索 `src`、`scripts`、`tools`、测试、`package.json` 及构建配置后，没有发现当前应用运行时代码或正式构建配置读取本次八个退役目标。存在以下分析脚本引用：

| 位置 | 引用与用途 | 处置影响 |
|---|---|---|
| `scripts/analysis/complete-registered-data.py:14-15,20-28,43-52` | 将 `.packaging/verified-tower-damage-50` 当作新解析输出和发布前备份的**写入目标**；来源来自正式只读数据库和登记地图。 | 删除旧输出目录后，脚本仍可重新创建目标；它不是应用运行时输入。此任务不运行该解析脚本。 |
| `scripts/analysis/refresh-mammoth-damage.py:16-29,71-75` | 将 `.packaging/mammoth-damage-49` 作为新工件的写入暂存区；解析输入来自 `app_data` 现有工件。 | 删除旧快照不移除当前运行依赖；脚本可重建暂存输出。 |
| `scripts/analysis/refresh-common-fact-contexts.py:14-24,37-40` | 按当前 parserVersion 在 `.packaging/common-fact-contexts-<version>` 建立新暂存输出；读取正式地图工件。 | 指向 version 48 的旧目录不是当前输入；当前脚本输出版本由配置决定。 |
| `scripts/analysis/refresh-monster-release-data.py:14-25,34-37` | 将 `.packaging/monster-release-47` 作为新工件写入暂存区；读取正式地图工件。 | 删除旧快照不移除当前运行依赖；脚本可重新生成暂存输出。 |
| `scripts/analysis/report-data-completion.py:11-14,17-18,31-45` | **读取** `.packaging/data-completion-2026-09-11/before/<mapId>/artifacts`，与当前正式地图工件比较并生成历史报告。 | 属于仍可调用的历史报告输入，且审计文档也引用该备份；完整保留 `data-completion-2026-09-11`。 |
| `docs/audits/monster-rules-2026-09-11/统一规则结果.md:13` | 明确把 `.packaging/monster-rules-46/before/` 记作该轮更新前备份。 | 为避免让历史验收证据失去原路径及基线，完整保留 `monster-rules-46`。 |

通用脚本还使用 `.packaging` 根目录或受保护的 `audits`、`gate-reports`、`release`、`parser-dist` 等路径；它们没有读取本报告的八个退役目录。测试只要求 `.packaging` 根目录存在，未依赖这些历史目录。发布流程中的 `.packaging/release` 与本轮目标无关且不触碰。

## 候选目录逐项判定

| 目录 | 当前字节 | 判定 | 依据与处理 |
|---|---:|---|---|
| `.packaging/verified-tower-damage-50` | 1,787,771,155 | **KEEP — 未证明可退役** | 对 17 张地图的候选 `artifacts/` 与当前正式 `app_data` 对比：17 个 formal-only 文件路径，797 个共同路径文件大小不同、136 个同大小文件 SHA 不同。审计文档和最终数据库不能代替这些精确工件；保留。 |
| `.packaging/mammoth-damage-49` | 1,786,663,202 | **KEEP — 未证明可退役** | 对 17 张地图的候选 `artifacts/` 与当前正式 `app_data` 对比：17 个 formal-only 文件路径，848 个共同路径文件大小不同、102 个同大小文件 SHA 不同。审计文档和最终数据库不能代替这些精确工件；保留。 |
| `.packaging/common-fact-contexts-48` | 1,783,492,461 | **KEEP — 未证明可退役** | 同批对比：17 个 formal-only 文件路径，848 个共同路径文件大小不同、102 个同大小文件 SHA 不同。受保护里程碑和结项报告记录了最终状态，但没有证明中间事实工件全部可重建；保留。 |
| `.packaging/monster-release-47` | 1,780,991,219 | **KEEP — 未证明可退役** | 同批对比：17 个 formal-only 文件路径，848 个共同路径文件大小不同、102 个同大小文件 SHA 不同。验收报告保留结论但不包含这些全部工件；保留。 |
| `.packaging/monster-rules-46` | 1,740,338,420 | **KEEP ONE MILESTONE — 本轮 KEEP** | 验收记录第 13 行将其 `before/` 作为更新前备份；此前全量哈希审计只证明若干子树重复，未证明整个基线树与受保护基线等价。保留原完整快照以维持审计可追溯性。 |
| `.packaging/v901-root-cause` | 509,085,250 | **KEEP — 中间数据库唯一** | 根因报告虽已保存，但目录内 5 个数据库是不同阶段且逻辑内容不同的取证工件，未找到其完整数据库副本。不能用报告文字或源地图替代这些数据库，保留。 |
| `.packaging/data-completion-2026-09-11` | 409,410,701 | **KEEP ONE MILESTONE — 本轮 KEEP** | 被 `report-data-completion.py` 读取，并被 `docs/audits/data-completion-2026-09-11/validation.md` 引用作 parser 45 之前数据备份。保留全目录以保障历史报告可重跑。 |
| `.packaging/latest-five-supplement-final-20260908` | 268,476,130 | **KEEP — 精确工件不等价** | 业务数据库的关键表逐表相同，`maps` 表只有 `data_directory` 差异；但对 5 张地图的候选工件与后续受保护核验工件对比，25 个文件大小不同、10 个同大小文件 SHA 不同。`reparse-report.json` 已复制，但不足以替代精确解析工件；保留。 |
| `.packaging/completeness-fix` | 163,323,668 | **KEEP — 工件存在差异** | 独有技能审计已复制；对 `latest` / `baseline` 与当前正式地图工件的定向比对仍发现 88 / 62 个文件大小差异、5 / 68 个同大小文件 SHA 差异，且候选缺少当前文件。审计副本不等于完整工件替代，保留。 |
| `.packaging/target-field-v901` | 54,978,467 | **KEEP — 候选含正式库没有的文件** | 完整发布后比较 JSON 已复制；但候选 artifacts 有 206 个文件，当前正式地图 artifacts 为 204 个，候选独有 `player_profiles/growth_towers/冰龙塔1级.md` 和 `tower_database/growth_towers/hID1.json`。没有证明两文件可由现有最终结果取回，保留。 |

## 里程碑和正式数据保护依据

- 四层事实收尾和正式历史基线继续由 `.packaging/mechanism-closeout-p42`、`.packaging/history-v43-v882` 与对应验收文档保留。
- V9.0.1 最终语义阶段继续由 `.packaging/v901-semantic-history-52` 和 `docs/audits/v901-semantic-integrity/` 保留。
- 最新补充阶段的正式核验继续由 `.packaging/latest-five-supplement-verified-20260909` 保留。只读数据库比对确认候选与该里程碑的业务数据表相同，路径差异仅为 `maps.data_directory`；另对 5 张地图逐文件比对后发现解析工件仍有差异，因此候选整目录暂时保留。
- 当前正式数据库 `.\app_data\database\green-circle.db` 为 24,145,920 字节，基线 SHA-256 为 `4805e77a7aff86e462dfbafff96bffcbbcea8ece626b6530f16218fd0443d08a`。当前库记录 18 个地图系列、836 条成长塔记录、624 条英雄塔记录；本计划不改库。
- SQLite `mode=ro` 对比后观察到目标历史库旁存在 32 KB `-shm` 和空 `-wal` 侧文件；对比打开期间这些侧文件的写入时间被刷新。正式 `green-circle.db` 主文件 SHA-256 与大小保持不变。`app_data/database/green-circle.db-shm` 与空 `green-circle.db-wal` 也可见，其中 `-shm` 写入时间落在只读检查窗口；常规测试后 `-shm` 写入时间再次前移至 `2026-09-28T22:54:57.0978045Z`。`app_data` 文件数和逻辑字节数保持为 6,556 / 1,646,547,974；文件系统清单指纹前后不同。因为 `app_data` 属于保护范围，本计划不移除这两个侧文件。最终报告将如实说明这是 SQLite 侧文件影响，不宣称 `app_data` 文件系统完全未触碰。
- 五个主快照均涉及的 17 个地图 ID，在当前 `app_data/maps/<id>/source/` 下都有 `.w3x` 来源文件。`v901-root-cause` 内两张原图与当前登记源图 SHA-256 相同。
- 正式发布 ZIP、校验记录、`audits`、`gate-reports`、四个固定里程碑、`latest-five-untouched-before.json`、整个 `app_data`、源码/脚本/配置、主题界面、Git 历史全部不在退役范围。

## 提取证据和退役后清单

计划在删除前提取下列独有审计证据到 `.packaging/retained-history/audits/`：

| 来源 | 目标文件 | 字节 | 删除前 SHA-256 |
|---|---|---:|---|
| `latest-five-supplement-final-20260908/reparse-report.json` | `latest-five-reparse-report.json` | 11,016 | `28516c51cf2a8e6cf151b246b33e7c2130431e3dc109b861bd95f81d51bebd46` |
| `completeness-fix/audit/skill-data-audit.json` | `completeness-fix-skill-data-audit.json` | 2,677,997 | `923e8910dff1ed037d95d42af3f927dc81c71594b917eb35876b20a0f2dd4f2e` |
| `completeness-fix/audit/skill-data-audit.md` | `completeness-fix-skill-data-audit.md` | 8,587 | `5017553a9d4695e0c36d2506ad381ff59ac9be8640181741d9f27bc58fe60179` |
| `target-field-v901/comparison-after-publish.json` | `v901-target-field-comparison-after-publish.json` | 4,008,510 | `419f8d7b57d2709f9e1fd4c2078748589e32ca59abc456137e1386216b3f48d0` |

同时为每个候选根目录写入短清单，记录原始字节/文件/目录数、历史用途、替代证据位置、源图和数据库核验结论、处置决定。所有清单在整目录删除前完成。

### 本轮安全删除清单

**空。** 首次八目录删除动作被自动审核拒绝后，没有通过其他方式重试或绕过。定向内容核验未能证明这些整树均可安全替代；八项全部保留，列为下一轮需更细分来源追溯/人工确认的候选。要解除该状态，需先对每个目录把独有人工判断、解析器版本、输入来源和可恢复输出逐项对账，并重新提交明确范围。

### 必须完整保留

- `.packaging/monster-rules-46`
- `.packaging/data-completion-2026-09-11`
- `.packaging` 根目录、四个固定里程碑、所有受保护审计/门禁和正式 ZIP/校验记录。
- 本轮其余 8 个历史目录也全部保留，具体原因见逐目录判定和 `.packaging/retained-history/output-tree-verification.json`。

## 删除边界与验证

退役前逐项重新核对绝对路径、是否存在 reparse point、真实大小与本表一致；任一不一致则停止该项。只用项目 `.packaging` 内的明确整目录路径，不使用 Git 清理/重置命令，不递归操作项目外位置。

因没有目录退役，本轮仅验证保留项、正式 ZIP/校验记录、正式数据库主文件 SHA-256、`app_data` 文件清单、源码引用和 Git 状态，并运行构建/常规测试。最终报告列出自动审核拒绝、定向内容差异、侧文件影响、0 字节释放及后续处理建议。
