# `.packaging` 第二阶段历史快照退役报告

执行日期：2026-09-29（Asia/Shanghai）  
结论：**本轮未删除任何候选目录。** 自动审核拒绝了八目录批量递归删除，随后定向核验发现部分候选含有当前正式工件中不存在的文件或内容差异。按“无法确认则保留”执行。

## 清理结果

| 项目 | 结果 |
|---|---:|
| `.packaging` 基线大小 | 15,873,099,103 字节 |
| `.packaging` 报告后大小 | 15,879,828,734 字节 |
| 目录删除释放空间 | 0 字节 |
| `retained-history` 新增空间 | 6,729,631 字节 |
| 净变化 | 增加 6,729,631 字节 |
| 基线文件/目录数 | 60,216 文件 / 4,604 子目录 |
| 报告后文件/目录数 | 60,233 文件 / 4,607 子目录 |

前次 Phase 1 报告记录 `.packaging` 为 15,873,033,567 字节。本轮第一次 SQLite 只读比较时，两个 `.packaging` 历史数据库目录各出现 32 KB `-shm` 和空 `-wal` 侧文件，因此本轮基线比前次报告多 65,536 字节；它们仍位于原候选目录中，本轮未单独处理。以上均为逻辑文件长度。

## 自动审核与范围

尝试按计划删除 8 个完整候选目录时，自动审核拒绝了该操作，说明其理由为：批量递归删除多个 GB 的历史树，且现有记录没有证明每棵树都可由现存正式数据安全替代，而不只是有文档记载。删除命令未执行任何目录删除。没有用其他工具、脚本或间接路径绕过拦截。

拒绝后完成了候选产物与正式工件的定向内容核验，并把不确定项全部改为保留。**本轮实际删除路径：无。计划外删除：无。** 所有十个候选目录均存在。

## 十个候选目录的最终判定

| 目录 | 当前大小（字节） | 结果 | 依据 |
|---|---:|---|---|
| `.packaging/verified-tower-damage-50` | 1,787,771,155 | 保留待复核 | 17 图输出对比正式 `app_data`：17 个 formal-only 路径、797 个文件大小差异、136 个同大小文件 SHA 差异。 |
| `.packaging/mammoth-damage-49` | 1,786,663,202 | 保留待复核 | 同类 17 图对比：17 个 formal-only 路径、848 个文件大小差异、102 个同大小文件 SHA 差异。 |
| `.packaging/common-fact-contexts-48` | 1,783,492,461 | 保留待复核 | 同类 17 图对比：17 个 formal-only 路径、848 个文件大小差异、102 个同大小文件 SHA 差异。 |
| `.packaging/monster-release-47` | 1,780,991,219 | 保留待复核 | 同类 17 图对比：17 个 formal-only 路径、848 个文件大小差异、102 个同大小文件 SHA 差异。 |
| `.packaging/monster-rules-46` | 1,740,338,420 | 保留 | `docs/audits/monster-rules-2026-09-11/统一规则结果.md:13` 明确引用其 `before/` 为更新前备份。 |
| `.packaging/v901-root-cause` | 509,085,250 | 保留待复核 | 目录含 5 个不同阶段的数据库快照；根因报告不能替代这些独立数据库。两张地图源文件在正式源目录存在且 SHA 一致。 |
| `.packaging/data-completion-2026-09-11` | 409,410,701 | 保留 | `scripts/analysis/report-data-completion.py:11-45` 读取其 `before` 工件；验收文档也引用该备份。 |
| `.packaging/latest-five-supplement-final-20260908` | 268,476,130 | 保留待复核 | 与 2026-09-09 受保护里程碑的业务数据表相同，但 5 图工件比较发现 25 个文件大小差异和 10 个同大小文件 SHA 差异。 |
| `.packaging/completeness-fix` | 163,323,668 | 保留待复核 | 审计文件已复制，但 `latest` / `baseline` 与正式工件仍有 88 / 62 个文件大小差异、5 / 68 个同大小文件 SHA 差异；候选还缺少当前正式文件。 |
| `.packaging/target-field-v901` | 54,978,467 | 保留待复核 | 候选有 206 个 artifacts 文件，正式图有 204 个；候选独有 `player_profiles/growth_towers/冰龙塔1级.md` 和 `tower_database/growth_towers/hID1.json`，尚未证明能从最终结果恢复。 |

第一至第四项的逐文件校验摘要保存在 `.packaging/retained-history/output-tree-verification.json`；latest-five 核验保存在 `.packaging/retained-history/latest-five-tree-verification.json`。没有重跑全量 `.packaging` SHA 扫描，也没有运行地图解析。

## 运行依赖和真实引用

精确搜索源码、工具、测试和构建配置后，没有发现当前应用运行时代码或正式构建配置读取本报告中的历史快照。找到的代码引用如下：

| 位置 | 用途 | 当前判定 |
|---|---|---|
| `scripts/analysis/complete-registered-data.py:14-52` | `verified-tower-damage-50` 是解析输出及发布前备份的写入目标。 | 不属于运行时读取；目录仍保留。 |
| `scripts/analysis/refresh-mammoth-damage.py:16-75` | `mammoth-damage-49` 是从正式工件生成新暂存内容的目标路径。 | 不属于运行时读取；目录仍保留。 |
| `scripts/analysis/refresh-common-fact-contexts.py:14-40` | 按当前 parserVersion 写入 `common-fact-contexts-<version>`。 | version 48 是历史输出；目录仍保留。 |
| `scripts/analysis/refresh-monster-release-data.py:14-37` | `monster-release-47` 是重建工件的输出路径。 | 不属于运行时读取；目录仍保留。 |
| `scripts/analysis/report-data-completion.py:11-45` | 读取 `data-completion-2026-09-11/before` 生成历史对比。 | 真实历史报告输入；完整保留。 |
| `docs/audits/monster-rules-2026-09-11/统一规则结果.md:13` | 引用 `monster-rules-46/before`。 | 审计证据引用；完整保留。 |

测试对 `.packaging` 的引用是把根目录用作临时夹具位置，没有发现对其他候选目录的测试依赖。发布脚本使用的 `.packaging/release` 和门禁目录不在本轮范围，均保留。

## 审计证据副本

删除前已复制并逐一核对 SHA-256，共 4 份、6,706,110 字节。由于原目录最终保留，这些副本目前是留作后续复核的保险副本。

| 保留文件 | 字节 | SHA-256 核对 |
|---|---:|---|
| `.packaging/retained-history/audits/latest-five-reparse-report.json` | 11,016 | 与来源一致 |
| `.packaging/retained-history/audits/completeness-fix-skill-data-audit.json` | 2,677,997 | 与来源一致 |
| `.packaging/retained-history/audits/completeness-fix-skill-data-audit.md` | 8,587 | 与来源一致 |
| `.packaging/retained-history/audits/v901-target-field-comparison-after-publish.json` | 4,008,510 | 与来源一致 |

十个候选根目录的清单在 `.packaging/retained-history/manifests/`。清单记录原始字节数、文件数、用途、引用和复核状态。

## 保护项核验

以下目录/文件均仍存在：

- 固定里程碑：`mechanism-closeout-p42`、`history-v43-v882`、`v901-semantic-history-52`、`latest-five-supplement-verified-20260909`。
- 审计留档：`mammoth-data-audit`、`verified-tower-damage-audit`、`verified-tower-project-audit`、`latest-five-pet-check`、`latest-five-pet-portraits`、`audits`、`gate-reports`、`latest-five-untouched-before.json`。
- `.packaging` 根目录及十个候选目录均保留。

正式发布 ZIP 与校验记录均仍存在：

| 文件 | 字节 | 状态 |
|---|---:|---|
| `release/无聊的小工具-v1.0.20-Windows-x64.zip` | 178,007,880 | 存在；`.sha256.txt` 记录存在 |
| `release/green-circle-map-data-tool-v1.0.21-Windows-x64.zip` | 194,308,447 | 存在；正式英文名 SHA-256 记录存在 |
| `release/无聊的小工具-v1.0.22-Windows-x64.zip` | 201,876,020 | 存在；`.sha256.txt` 记录存在 |

本轮未改动、移动或重新打包任何 release。

## `app_data`、正式数据库与源文件

- 没有运行地图解析，没有写入正式数据库或地图源文件。
- 正式主数据库 `app_data/database/green-circle.db` 大小仍为 24,145,920 字节，SHA-256 为 `4805e77a7aff86e462dfbafff96bffcbbcea8ece626b6530f16218fd0443d08a`，与核验前主文件哈希一致。
- `app_data` 文件数和逻辑大小核验为 6,556 / 1,646,547,974 字节，前后相同；文件清单指纹不同。SQLite 只读比较及之后的测试将 `green-circle.db-shm` 侧文件的最后写入时间推进至 `2026-09-28T22:54:57.0978045Z`；主数据库 `.db` 内容哈希没有变化。为避免进一步触碰受保护数据目录，没有删除或改写该侧文件。故不能声称 `app_data` 文件系统完全未触碰，实际影响限于 SQLite 共享内存侧文件时间/状态。
- 正式地图源文件目录没有计划内变更；17 张候选地图源均存在。两张 `v901-root-cause` 归档源地图与正式源文件的 SHA-256 相同。

## 构建和测试

| 验证 | 结果 |
|---|---|
| `npm run build` | **通过**：TypeScript 检查、Renderer 构建、Electron 主进程和 preload 构建通过；Renderer 127/127 资源可达，24,084,789 字节。 |
| `npm test` | **部分通过**：89 个测试文件中 88 个通过；438 项中 437 项通过。唯一失败为 `src/electron/__tests__/comparison-worker.test.ts`，esbuild 报 `Cannot read directory "../..": Access is denied` 并无法解析 `comparison-worker.ts`。未改动业务代码来绕过该环境权限错误。 |

## Git 状态与改动边界

- 清理前 Git 状态（含既有用户更改）共 4,320 行，基线 SHA-256：`e94b77ced94cb07ee802fcdc8f06c7b20179009695a19c4f4201f118268a9226b`。
- 构建和测试后，排除本轮新增的计划与报告两份文档后，Git 状态仍为 4,320 行且 SHA-256 与基线完全一致。`src`、`scripts`、`tools`、主题 UI、配置、Git 历史没有本轮计划外改动。
- 新增文件仅为本计划、此报告，以及被 `.gitignore` 排除的 `.packaging/retained-history/` 清单/证据副本/核验结果。没有执行 `git clean`、`reset`、`checkout` 或 `restore`。

## `.packaging` 当前最大一级目录 Top 20

| 一级目录 | 字节 | 文件数 |
|---|---:|---:|
| `v901-semantic-history-52` | 1,907,935,090 | 7,313 |
| `verified-tower-damage-50` | 1,787,771,155 | 6,896 |
| `mammoth-damage-49` | 1,786,663,202 | 6,878 |
| `common-fact-contexts-48` | 1,783,492,461 | 6,878 |
| `monster-release-47` | 1,780,991,219 | 6,878 |
| `monster-rules-46` | 1,740,338,420 | 6,896 |
| `history-v43-v882` | 1,679,419,401 | 6,887 |
| `mechanism-closeout-p42` | 639,141,983 | 3,245 |
| `release` | 574,192,800 | 7 |
| `latest-five-supplement-verified-20260909` | 513,467,428 | 2,036 |
| `v901-root-cause` | 509,085,250 | 1,732 |
| `data-completion-2026-09-11` | 409,410,701 | 1,629 |
| `latest-five-supplement-final-20260908` | 268,476,130 | 1,019 |
| `completeness-fix` | 163,323,668 | 616 |
| `audits` | 132,149,043 | 456 |
| `comparison-selection-check` | 124,692,252 | 343 |
| `target-field-v901` | 54,978,467 | 207 |
| `retained-history` | 6,729,631 | 17 |
| `mammoth-data-audit` | 2,203,009 | 3 |
| `verified-tower-damage-audit` | 2,064,718 | 4 |

## 下一步

**本轮安全删除清单为空。** 需用户决定的八项是：`verified-tower-damage-50`、`mammoth-damage-49`、`common-fact-contexts-48`、`monster-release-47`、`v901-root-cause`、`latest-five-supplement-final-20260908`、`completeness-fix`、`target-field-v901`。当前证据不足以证明删除完整目录不会丢失精确历史工件或独有数据库。建议下一轮对这些目录逐一追溯到对应 Git 源码版本、解析器版本和唯一人工审核结果，再决定是否保留某个完整里程碑或退役整轮。

`monster-rules-46` 与 `data-completion-2026-09-11` 有明确文档/脚本依赖，继续完整保留。
