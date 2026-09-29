# .packaging 深度空间审计

- 审计时间：2026-09-29 04:00:26（本机时间）
- 范围：C:\Users\wuhu~\Documents\绿色循环圈小工具\.packaging，仅递归该目录；reparse 跳过 0，扫描错误 0。
- 总量：18,445,503,263 字节（18.446 GB / 17.179 GiB），65,348 文件、5,723 目录、150 个一级项。
- 完整SHA-256：65,348/65,348，读取 18,445,503,263 字节；所有读操作限于.packaging。
- 逻辑文件长度，不是NTFS实际分配空间；ZIP按压缩档案计物理空间，成员长度仅列作逻辑值。只读，未删除/移动/改名/覆盖，未build/test/启动Electron/解析地图；唯一新增文件是本报告。

## 结论

空间主要是历轮地图解析、facts和审计快照，并非安装器：JSON 8.825 GB，GZ 2.926 GB，Warcraft J脚本 2.028 GB，数据库 1.129 GB。release目录 1.755 GB，其中版本ZIP 0.769 GB；release-transfer分片 0.194 GB。
裸.w3x/.w3m地图 2个、4,061,325 B（0.004 GB）。路径含artifacts/的解析/事实产物（不含DB）59,823个、15.002 GB；数据库类文件 79个、1.129 GB。
全文件哈希发现5206组重复、额外副本54,060个；每组留一份的内容级理论空间11.946 GB。副本可能承担不同历史溯源用途，不等于可删。 按哈希每种内容留一份后，唯一payload合计6,499,286,335 B（6.499 GB）；这是混合数据/构建内容的字节唯一值，不等于可删除或高价值内容净值。

## 互斥物理分类（每个路径只计一次）

| 类别 | 文件数 | 字节 | 比例 |
| --- | --- | --- | --- |
| 地图/解析facts | 59,825 | 15,006,501,044 | 81.4% |
| 数据库快照 | 79 | 1,128,866,328 | 6.1% |
| 安装/Portable ZIP | 4 | 768,500,794 | 4.2% |
| 解压Electron runtime | 161 | 728,175,578 | 3.9% |
| 其它预览/工件 | 3,989 | 451,945,980 | 2.5% |
| 发布分片 | 96 | 194,325,300 | 1.1% |
| App/Parser资源 | 464 | 110,292,707 | 0.6% |
| 审计/报告/日志 | 709 | 56,384,965 | 0.3% |
| 其它历史备份 | 17 | 510,114 | 0.0% |
| 发布元数据 | 4 | 453 | 0.0% |

### 交叉标签（相互重叠，不可相加）

| 标签 | 文件数 | 字节 | 说明 |
| --- | --- | --- | --- |
| Electron解压runtime | 159 | 728,175,576 | 解压版，不含ZIP |
| 发行ZIP | 4 | 768,500,794 | 压缩文件本身 |
| 地图解析artifacts（不含DB） | 59,823 | 15,002,439,719 | facts/raw/资料跨版本副本 |
| 裸.w3x/.w3m | 2 | 4,061,325 | 普通文件 |
| DB/sidecar | 79 | 1,128,866,328 | 独立SQLite路径 |
| backup/before/archive/history路径 | 29,360 | 7,251,446,481 | 包含地图/DB，交叉标签 |
| audit/report/log命名路径 | 3,192 | 225,156,229 | 按路径命名 |

### 扩展名Top 30

| 扩展名 | 数量 | 字节 |
| --- | --- | --- |
| .json | 35,996 | 8,824,577,875 |
| .gz | 296 | 2,925,808,029 |
| .j | 294 | 2,027,686,266 |
| .db | 51 | 1,128,321,024 |
| .zip | 8 | 774,078,714 |
| .txt | 2,380 | 466,552,217 |
| .exe | 6 | 461,703,562 |
| .slk | 2,353 | 455,791,395 |
| .part | 93 | 194,308,447 |
| (none) | 1,538 | 186,813,178 |
| .png | 988 | 176,417,450 |
| .md | 16,194 | 167,536,799 |
| .dll | 163 | 150,473,368 |
| .pak | 116 | 112,718,744 |
| .tga | 294 | 104,377,644 |
| .html | 13 | 45,525,012 |
| .wpm | 294 | 43,356,768 |
| .shd | 294 | 43,352,064 |
| .js | 1,244 | 26,675,173 |
| .dat | 2 | 21,753,120 |
| .w3e | 294 | 19,385,184 |
| .bdic | 33 | 14,914,944 |
| .mdx | 71 | 14,578,646 |
| .map | 35 | 10,512,199 |
| .w3a | 294 | 8,606,826 |
| .pyd | 39 | 7,851,552 |
| .w3x | 2 | 4,061,325 |
| .blp | 295 | 3,857,224 |
| .doo | 294 | 3,549,756 |
| .py | 70 | 3,442,763 |

## 一级目录和文件（全部）

| 路径 | 类别 | 字节 | 文件 | 目录 | mtime | 用途 |
| --- | --- | --- | --- | --- | --- | --- |
| v901-semantic-history-52 | 目录 | 1,907,935,090 | 7,313 | 19 | 2026-09-20 16:55:37 | 解析根因/语义审计快照 |
| verified-tower-damage-50 | 目录 | 1,787,771,155 | 6,896 | 18 | 2026-09-13 16:33:53 | 塔伤害验证地图快照 |
| mammoth-damage-49 | 目录 | 1,786,663,202 | 6,878 | 18 | 2026-09-13 11:00:47 | 猛犸伤害审计快照 |
| common-fact-contexts-48 | 目录 | 1,783,492,461 | 6,878 | 18 | 2026-09-13 03:14:45 | 通用事实层上下文快照 |
| monster-release-47 | 目录 | 1,780,991,219 | 6,878 | 18 | 2026-09-12 21:54:21 | 版本安装/portable包和解压发布目录 |
| release | 目录 | 1,754,689,470 | 1,045 | 2 | 2026-09-12 22:16:53 | 版本安装/portable包和解压发布目录 |
| monster-rules-46 | 目录 | 1,740,338,420 | 6,896 | 18 | 2026-09-11 22:43:45 | 怪物规则审计快照 |
| history-v43-v882 | 目录 | 1,679,419,401 | 6,887 | 19 | 2026-09-05 01:47:32 | 历史版本/正式备份 |
| ui-refinement | 目录 | 773,795,111 | 1,470 | 26 | 2026-09-08 17:49:23 | UI预览运行副本/种子数据 |
| mechanism-closeout-p42 | 目录 | 639,141,983 | 3,245 | 2 | 2026-09-03 20:55:25 | 机制审计正式备份 |
| latest-five-supplement-verified-20260909 | 目录 | 513,467,428 | 2,036 | 6 | 2026-09-09 04:08:12 | 历史审计/实验/解析内容，按路径复核 |
| v901-root-cause | 目录 | 509,052,482 | 1,730 | 6 | 2026-09-20 01:12:21 | 解析根因/语义审计快照 |
| data-completion-2026-09-11 | 目录 | 409,410,701 | 1,629 | 5 | 2026-09-11 16:47:22 | 数据补全前后快照 |
| latest-five-supplement-final-20260908 | 目录 | 268,443,362 | 1,017 | 5 | 2026-09-08 23:15:29 | 历史审计/实验/解析内容，按路径复核 |
| release-transfer | 目录 | 194,325,300 | 96 | 0 | 2026-09-09 23:18:24 | 发布分片与日志 |
| completeness-fix | 目录 | 163,323,668 | 616 | 5 | 2026-09-11 16:42:24 | 数据完整性修复副本 |
| audits | 目录 | 132,149,043 | 456 | 8 | 2026-09-04 21:07:28 | 历史审计/实验/解析内容，按路径复核 |
| comparison-selection-check | 目录 | 124,692,252 | 343 | 12 | 2026-09-04 02:08:31 | 历史审计/实验/解析内容，按路径复核 |
| target-field-v901 | 目录 | 54,978,467 | 207 | 1 | 2026-09-20 21:10:19 | 解析根因/语义审计快照 |
| latest-five-ui-1788898145180 | 目录 | 33,175,933 | 57 | 1 | 2026-09-09 04:09:12 | UI预览运行副本 |
| latest-five-ui-1788897625524 | 目录 | 33,161,265 | 57 | 1 | 2026-09-09 04:00:30 | UI预览运行副本 |
| latest-five-ui-1788897585817 | 目录 | 31,682,856 | 55 | 1 | 2026-09-09 03:59:49 | UI预览运行副本 |
| latest-five-ui-1788897540019 | 目录 | 31,682,596 | 55 | 1 | 2026-09-09 03:59:04 | UI预览运行副本 |
| model-card-trial | 目录 | 31,490,041 | 1,274 | 2 | 2026-09-06 02:08:35 | 历史审计/实验/解析内容，按路径复核 |
| comparison-filters-1788935092846 | 目录 | 27,493,288 | 58 | 1 | 2026-09-09 14:25:35 | 对比页面预览副本 |
| comparison-filters-1788934926289 | 目录 | 26,445,169 | 55 | 1 | 2026-09-09 14:22:29 | 对比页面预览副本 |
| github-object-transfer | 目录 | 26,169,940 | 181 | 0 | 2026-09-09 23:19:32 | 历史审计/实验/解析内容，按路径复核 |
| parser-dist | 目录 | 24,926,402 | 82 | 1 | 2026-09-12 22:13:53 | 历史审计/实验/解析内容，按路径复核 |
| latest-five-ui-1788897486107 | 目录 | 22,717,122 | 5 | 1 | 2026-09-09 03:58:11 | UI预览运行副本 |
| comparison-filters-1788934781379 | 目录 | 22,630,539 | 5 | 1 | 2026-09-09 14:19:44 | 对比页面预览副本 |
| hero-model-cards | 目录 | 21,907,764 | 202 | 1 | 2026-09-08 12:57:30 | 历史审计/实验/解析内容，按路径复核 |
| catalog-visual-check-20260904 | 目录 | 21,499,964 | 4 | 1 | 2026-09-04 02:27:06 | 图鉴截图验收 |
| model-alpha-before | 目录 | 15,028,285 | 54 | 2 | 2026-09-08 17:40:31 | 历史审计/实验/解析内容，按路径复核 |
| model-alpha-stage | 目录 | 14,452,788 | 56 | 2 | 2026-09-08 17:42:16 | 历史审计/实验/解析内容，按路径复核 |
| growth-model-cards-v901 | 目录 | 10,123,469 | 108 | 1 | 2026-09-20 21:51:38 | 解析根因/语义审计快照 |
| growth-model-cards | 目录 | 9,706,958 | 105 | 1 | 2026-09-06 02:18:40 | 塔模型渲染素材 |
| parser-build | 目录 | 9,193,579 | 16 | 1 | 2026-09-04 12:47:41 | 历史审计/实验/解析内容，按路径复核 |
| growth-model-render-v901 | 目录 | 4,624,688 | 19 | 0 | 2026-09-20 22:16:36 | 解析根因/语义审计快照 |
| catalog-captures | 目录 | 2,634,530 | 7 | 0 | 2026-09-04 02:37:24 | 图鉴截图验收 |
| mammoth-data-audit | 目录 | 2,203,009 | 3 | 0 | 2026-09-13 15:53:15 | 猛犸伤害审计快照 |
| verified-tower-damage-audit | 目录 | 2,064,718 | 4 | 0 | 2026-09-13 16:34:08 | 塔伤害验证地图快照 |
| mammoth-comparison.json | 文件 | 1,836,775 | 1 | 0 | 2026-09-13 11:01:16 | 猛犸伤害审计快照 |
| gate-reports | 目录 | 1,720,719 | 165 | 0 | 2026-09-12 22:16:52 | 历史审计/实验/解析内容，按路径复核 |
| mechanism-closeout-release | 目录 | 1,314,385 | 10 | 1 | 2026-09-03 20:55:25 | 版本安装/portable包和解压发布目录 |
| parser-runtime-tools | 目录 | 1,295,678 | 17 | 1 | 2026-09-12 22:13:46 | 历史审计/实验/解析内容，按路径复核 |
| context-real-comparison.json | 文件 | 1,269,874 | 1 | 0 | 2026-09-13 03:17:41 | 历史审计/实验/解析内容，按路径复核 |
| package-comparison-check.json | 文件 | 1,267,037 | 1 | 0 | 2026-09-12 17:27:45 | 历史审计/实验/解析内容，按路径复核 |
| mechanism-delta-preflight.json | 文件 | 1,043,702 | 1 | 0 | 2026-09-03 06:51:59 | 历史审计/实验/解析内容，按路径复核 |
| comparison-hierarchy | 目录 | 1,043,185 | 3 | 0 | 2026-09-04 11:53:50 | 历史审计/实验/解析内容，按路径复核 |
| hero-alpha-0.png | 文件 | 757,150 | 1 | 0 | 2026-09-08 17:44:26 | 历史审计/实验/解析内容，按路径复核 |
| hero-alpha-15.png | 文件 | 724,062 | 1 | 0 | 2026-09-08 17:44:26 | 历史审计/实验/解析内容，按路径复核 |
| growth-alpha-0.png | 文件 | 686,009 | 1 | 0 | 2026-09-08 17:44:26 | 历史审计/实验/解析内容，按路径复核 |
| tower-portraits-v901 | 目录 | 599,172 | 54 | 0 | 2026-09-20 21:48:44 | 解析根因/语义审计快照 |
| screenshots | 目录 | 452,068 | 1 | 0 | 2026-08-30 03:31:36 | 历史审计/实验/解析内容，按路径复核 |
| latest-five-untouched-before.json | 文件 | 328,644 | 1 | 0 | 2026-09-08 23:02:53 | 历史审计/实验/解析内容，按路径复核 |
| verified-tower-project-audit | 目录 | 220,488 | 4 | 0 | 2026-09-13 16:38:29 | 塔伤害验证地图快照 |
| hero-alpha-30.png | 文件 | 214,437 | 1 | 0 | 2026-09-08 17:44:26 | 历史审计/实验/解析内容，按路径复核 |
| demon-decoded.png | 文件 | 166,695 | 1 | 0 | 2026-09-08 17:39:37 | 历史审计/实验/解析内容，按路径复核 |
| demon-raw.png | 文件 | 166,693 | 1 | 0 | 2026-09-08 17:39:52 | 历史审计/实验/解析内容，按路径复核 |
| growth-model-render-v901-hID1 | 目录 | 166,125 | 2 | 0 | 2026-09-20 21:53:25 | 解析根因/语义审计快照 |
| common-fact-full-47.json | 文件 | 157,174 | 1 | 0 | 2026-09-12 22:09:22 | 历史审计/实验/解析内容，按路径复核 |
| latest-five-pet-portraits | 目录 | 153,064 | 15 | 0 | 2026-09-08 23:01:43 | 历史审计/实验/解析内容，按路径复核 |
| context-common-full.json | 文件 | 141,261 | 1 | 0 | 2026-09-13 03:17:38 | 历史审计/实验/解析内容，按路径复核 |
| demon-source.blp | 文件 | 106,223 | 1 | 0 | 2026-09-08 17:39:25 | 历史审计/实验/解析内容，按路径复核 |
| latest-five-pet-check | 目录 | 100,546 | 2 | 0 | 2026-09-08 23:05:34 | 历史审计/实验/解析内容，按路径复核 |
| growth-alpha-15.png | 文件 | 99,952 | 1 | 0 | 2026-09-08 17:44:26 | 历史审计/实验/解析内容，按路径复核 |
| v1.0.21-packaged-smoke.png | 文件 | 46,612 | 1 | 0 | 2026-09-09 17:21:18 | 历史审计/实验/解析内容，按路径复核 |
| release-v1.0.21-r2.log | 文件 | 33,905 | 1 | 0 | 2026-09-09 17:21:41 | 版本安装/portable包和解压发布目录 |
| share-package-1.0.22.log | 文件 | 19,703 | 1 | 0 | 2026-09-12 22:16:53 | 历史审计/实验/解析内容，按路径复核 |
| mammoth-screenshot.log | 文件 | 14,070 | 1 | 0 | 2026-09-13 15:52:10 | 猛犸伤害审计快照 |
| context-all-tests.log | 文件 | 12,800 | 1 | 0 | 2026-09-13 03:16:53 | 历史审计/实验/解析内容，按路径复核 |
| release-v1.0.18-r2.stderr.log | 文件 | 12,318 | 1 | 0 | 2026-09-03 12:45:41 | 版本安装/portable包和解压发布目录 |
| mechanism-closeout-final | 目录 | 12,075 | 1 | 0 | 2026-09-03 20:55:23 | 机制审计正式备份 |
| release-v1.0.18-r2.stdout.log | 文件 | 11,545 | 1 | 0 | 2026-09-03 12:45:38 | 版本安装/portable包和解压发布目录 |
| comparison-filters-build.log | 文件 | 11,375 | 1 | 0 | 2026-09-09 14:23:44 | 对比页面预览副本 |
| context-build-final.log | 文件 | 11,375 | 1 | 0 | 2026-09-13 10:38:31 | 历史审计/实验/解析内容，按路径复核 |
| context-build.log | 文件 | 11,375 | 1 | 0 | 2026-09-13 03:20:49 | 历史审计/实验/解析内容，按路径复核 |
| latest-five-build.log | 文件 | 11,375 | 1 | 0 | 2026-09-09 03:58:47 | 历史审计/实验/解析内容，按路径复核 |
| mammoth-build.log | 文件 | 11,375 | 1 | 0 | 2026-09-13 11:00:22 | 猛犸伤害审计快照 |
| release-v1.0.18.stdout.log | 文件 | 10,986 | 1 | 0 | 2026-09-03 12:32:23 | 版本安装/portable包和解压发布目录 |
| data-audit-47.log | 文件 | 10,812 | 1 | 0 | 2026-09-12 22:02:32 | 历史审计/实验/解析内容，按路径复核 |
| mammoth-data-audit.log | 文件 | 9,718 | 1 | 0 | 2026-09-13 15:53:15 | 猛犸伤害审计快照 |
| context-page-tests.log | 文件 | 7,977 | 1 | 0 | 2026-09-13 03:15:15 | 历史审计/实验/解析内容，按路径复核 |
| latest-five-vitest.log | 文件 | 7,279 | 1 | 0 | 2026-09-08 23:14:12 | 历史审计/实验/解析内容，按路径复核 |
| review-comparison-filters.mjs | 文件 | 7,223 | 1 | 0 | 2026-09-09 14:24:38 | 对比页面预览副本 |
| release-v1.0.21.log | 文件 | 6,372 | 1 | 0 | 2026-09-09 17:15:02 | 版本安装/portable包和解压发布目录 |
| github-object-transfer.log | 文件 | 6,027 | 1 | 0 | 2026-09-09 17:46:03 | 历史审计/实验/解析内容，按路径复核 |
| render-growth-models-electron.cjs | 文件 | 5,793 | 1 | 0 | 2026-09-20 21:54:27 | 塔模型渲染素材 |
| catalog-visual-check.mjs | 文件 | 5,599 | 1 | 0 | 2026-09-04 02:27:01 | 图鉴截图验收 |
| release-v1.0.18.stderr.log | 文件 | 4,869 | 1 | 0 | 2026-09-03 12:32:24 | 版本安装/portable包和解压发布目录 |
| github-object-transfer.py | 文件 | 3,942 | 1 | 0 | 2026-09-09 22:21:37 | 历史审计/实验/解析内容，按路径复核 |
| upload-release-parts-resume.log | 文件 | 3,824 | 1 | 0 | 2026-09-09 23:11:05 | 版本安装/portable包和解压发布目录 |
| context-complete-tests.log | 文件 | 3,730 | 1 | 0 | 2026-09-13 10:36:43 | 历史审计/实验/解析内容，按路径复核 |
| latest-five-vitest-final.log | 文件 | 3,672 | 1 | 0 | 2026-09-09 04:09:30 | 历史审计/实验/解析内容，按路径复核 |
| refresh_closeout_common_facts.py | 文件 | 3,381 | 1 | 0 | 2026-09-03 07:35:21 | 历史审计/实验/解析内容，按路径复核 |
| latest-five-supplement-20260908 | 目录 | 3,280 | 1 | 1 | 2026-09-08 23:02:54 | 历史审计/实验/解析内容，按路径复核 |
| upload-release-zip.log | 文件 | 3,194 | 1 | 0 | 2026-09-09 22:41:44 | 版本安装/portable包和解压发布目录 |
| update-reviewed-formula-baseline.py | 文件 | 2,904 | 1 | 0 | 2026-09-12 22:03:47 | 历史审计/实验/解析内容，按路径复核 |
| mechanism_delta_preflight.py | 文件 | 2,456 | 1 | 0 | 2026-09-03 06:51:41 | 历史审计/实验/解析内容，按路径复核 |
| context-python-all.log | 文件 | 2,372 | 1 | 0 | 2026-09-13 03:17:17 | 历史审计/实验/解析内容，按路径复核 |
| context-common-full.log | 文件 | 2,217 | 1 | 0 | 2026-09-13 03:17:38 | 历史审计/实验/解析内容，按路径复核 |
| cleanup-release-transfer.py | 文件 | 2,108 | 1 | 0 | 2026-09-09 23:23:20 | 发布分片与日志 |
| context-version-audit.log | 文件 | 2,088 | 1 | 0 | 2026-09-13 03:16:30 | 历史审计/实验/解析内容，按路径复核 |
| mammoth-integrity.log | 文件 | 2,073 | 1 | 0 | 2026-09-13 15:51:51 | 猛犸伤害审计快照 |
| latest-five-published-audit.log | 文件 | 1,980 | 1 | 0 | 2026-09-09 04:09:58 | 历史审计/实验/解析内容，按路径复核 |
| latest-five-staged-audit.log | 文件 | 1,974 | 1 | 0 | 2026-09-09 04:07:42 | 历史审计/实验/解析内容，按路径复核 |
| upload-release-parts.py | 文件 | 1,968 | 1 | 0 | 2026-09-09 22:55:44 | 版本安装/portable包和解压发布目录 |
| finalize-release.py | 文件 | 1,929 | 1 | 0 | 2026-09-09 23:29:17 | 版本安装/portable包和解压发布目录 |
| upload-release-zip.py | 文件 | 1,797 | 1 | 0 | 2026-09-09 22:40:07 | 版本安装/portable包和解压发布目录 |
| github-publish-refs.py | 文件 | 1,717 | 1 | 0 | 2026-09-09 22:24:07 | 历史审计/实验/解析内容，按路径复核 |
| model-alpha-review.mjs | 文件 | 1,702 | 1 | 0 | 2026-09-08 17:44:01 | 历史审计/实验/解析内容，按路径复核 |
| context-python-final.log | 文件 | 1,677 | 1 | 0 | 2026-09-13 03:20:38 | 历史审计/实验/解析内容，按路径复核 |
| cleanup-release-transfer.log | 文件 | 1,431 | 1 | 0 | 2026-09-09 23:21:14 | 发布分片与日志 |
| spec | 目录 | 1,279 | 1 | 0 | 2026-09-04 12:47:41 | 历史审计/实验/解析内容，按路径复核 |
| github-publication-v1.0.21.json | 文件 | 1,168 | 1 | 0 | 2026-09-09 23:30:20 | 历史审计/实验/解析内容，按路径复核 |
| common-fact-full-47.log | 文件 | 1,042 | 1 | 0 | 2026-09-12 22:09:22 | 历史审计/实验/解析内容，按路径复核 |
| context-common-final.log | 文件 | 1,018 | 1 | 0 | 2026-09-13 03:21:37 | 历史审计/实验/解析内容，按路径复核 |
| context-unit-tests.log | 文件 | 960 | 1 | 0 | 2026-09-13 03:12:11 | 历史审计/实验/解析内容，按路径复核 |
| mammoth-common-audit.log | 文件 | 935 | 1 | 0 | 2026-09-13 15:53:48 | 猛犸伤害审计快照 |
| release-v1.0.18-verification.json | 文件 | 931 | 1 | 0 | 2026-09-03 12:52:30 | 版本安装/portable包和解压发布目录 |
| standalone-closeout-final | 目录 | 812 | 2 | 0 | 2026-09-03 20:55:25 | 历史审计/实验/解析内容，按路径复核 |
| standalone-closeout | 目录 | 812 | 2 | 0 | 2026-09-03 20:55:25 | 历史审计/实验/解析内容，按路径复核 |
| release-v1.0.21-notes.md | 文件 | 753 | 1 | 0 | 2026-09-09 17:22:58 | 版本安装/portable包和解压发布目录 |
| context-real-comparison.log | 文件 | 731 | 1 | 0 | 2026-09-13 03:17:41 | 历史审计/实验/解析内容，按路径复核 |
| mammoth-comparison.log | 文件 | 730 | 1 | 0 | 2026-09-13 11:01:16 | 猛犸伤害审计快照 |
| upload-release-parts.log | 文件 | 729 | 1 | 0 | 2026-09-09 22:55:37 | 版本安装/portable包和解压发布目录 |
| latest-five-regression.log | 文件 | 591 | 1 | 0 | 2026-09-09 04:00:50 | 历史审计/实验/解析内容，按路径复核 |
| context-screenshot.log | 文件 | 586 | 1 | 0 | 2026-09-13 10:34:55 | 历史审计/实验/解析内容，按路径复核 |
| mammoth-ui-tests.log | 文件 | 561 | 1 | 0 | 2026-09-13 11:00:34 | 猛犸伤害审计快照 |
| context-final-target-tests.log | 文件 | 420 | 1 | 0 | 2026-09-13 03:20:16 | 历史审计/实验/解析内容，按路径复核 |
| github-object-transfer-resume.log | 文件 | 374 | 1 | 0 | 2026-09-09 22:22:34 | 历史审计/实验/解析内容，按路径复核 |
| mammoth-refresh.log | 文件 | 308 | 1 | 0 | 2026-09-13 11:01:01 | 猛犸伤害审计快照 |
| v1.0.21-smoke.stderr.log | 文件 | 295 | 1 | 0 | 2026-09-09 17:21:16 | 历史审计/实验/解析内容，按路径复核 |
| context-last-tests.log | 文件 | 247 | 1 | 0 | 2026-09-13 10:34:56 | 历史审计/实验/解析内容，按路径复核 |
| context-page-final.log | 文件 | 247 | 1 | 0 | 2026-09-13 10:38:28 | 历史审计/实验/解析内容，按路径复核 |
| context-summary-tests.log | 文件 | 247 | 1 | 0 | 2026-09-13 10:37:33 | 历史审计/实验/解析内容，按路径复核 |
| context-unit-tests-full.log | 文件 | 246 | 1 | 0 | 2026-09-13 03:14:33 | 历史审计/实验/解析内容，按路径复核 |
| mammoth-python-tests.log | 文件 | 176 | 1 | 0 | 2026-09-13 11:00:07 | 猛犸伤害审计快照 |
| v1.0.21-smoke.stdout.log | 文件 | 153 | 1 | 0 | 2026-09-09 17:21:18 | 历史审计/实验/解析内容，按路径复核 |
| context-python-tests.log | 文件 | 115 | 1 | 0 | 2026-09-13 03:12:12 | 历史审计/实验/解析内容，按路径复核 |
| context-backfill-final.log | 文件 | 109 | 1 | 0 | 2026-09-13 10:34:56 | 历史审计/实验/解析内容，按路径复核 |
| evidence-precheck-47.json | 文件 | 97 | 1 | 0 | 2026-09-12 22:03:48 | 历史审计/实验/解析内容，按路径复核 |
| evidence-precheck-47.log | 文件 | 97 | 1 | 0 | 2026-09-12 22:03:48 | 历史审计/实验/解析内容，按路径复核 |
| mammoth-evidence-gate.json | 文件 | 97 | 1 | 0 | 2026-09-13 15:53:57 | 猛犸伤害审计快照 |
| mammoth-evidence-gate.log | 文件 | 97 | 1 | 0 | 2026-09-13 15:53:57 | 猛犸伤害审计快照 |
| assemble-v1.0.21-watch.log | 文件 | 90 | 1 | 0 | 2026-09-09 23:15:37 | 历史审计/实验/解析内容，按路径复核 |
| standalone-closeout-p42 | 目录 | 0 | 0 | 0 | 2026-09-03 20:55:25 | 历史审计/实验/解析内容，按路径复核 |
| uncertainty-resolution | 目录 | 0 | 0 | 0 | 2026-09-03 20:55:25 | 历史审计/实验/解析内容，按路径复核 |
| mechanism-closeout | 目录 | 0 | 0 | 0 | 2026-09-03 20:55:23 | 机制审计正式备份 |
| uncertainty-resolution-final | 目录 | 0 | 0 | 0 | 2026-09-03 20:55:25 | 历史审计/实验/解析内容，按路径复核 |

## Top 30最大目录

| # | 路径 | 字节 | 文件 | 目录 | 用途 |
| --- | --- | --- | --- | --- | --- |
| 1 | v901-semantic-history-52 | 1,907,935,090 | 7,313 | 19 | 解析根因/语义审计快照 |
| 2 | verified-tower-damage-50 | 1,787,771,155 | 6,896 | 18 | 塔伤害验证地图快照 |
| 3 | mammoth-damage-49 | 1,786,663,202 | 6,878 | 18 | 猛犸伤害审计快照 |
| 4 | common-fact-contexts-48 | 1,783,492,461 | 6,878 | 18 | 通用事实层上下文快照 |
| 5 | monster-release-47 | 1,780,991,219 | 6,878 | 18 | 版本安装/portable包和解压发布目录 |
| 6 | release | 1,754,689,470 | 1,045 | 2 | 版本安装/portable包和解压发布目录 |
| 7 | monster-rules-46 | 1,740,338,420 | 6,896 | 18 | 怪物规则审计快照 |
| 8 | history-v43-v882 | 1,679,419,401 | 6,887 | 19 | 历史版本/正式备份 |
| 9 | v901-semantic-history-52/formal-backup | 944,705,426 | 3,646 | 18 | 解析根因/语义审计快照 |
| 10 | verified-tower-damage-50/before | 893,668,436 | 3,439 | 17 | 塔伤害验证地图快照 |
| 11 | mammoth-damage-49/before | 892,994,766 | 3,439 | 17 | 猛犸伤害审计快照 |
| 12 | common-fact-contexts-48/before | 890,497,661 | 3,439 | 17 | 通用事实层上下文快照 |
| 13 | monster-release-47/before | 890,493,558 | 3,439 | 17 | 版本安装/portable包和解压发布目录 |
| 14 | monster-rules-46/before | 849,829,156 | 3,439 | 17 | 怪物规则审计快照 |
| 15 | history-v43-v882/formal-backup | 828,049,939 | 3,439 | 17 | 历史版本/正式备份 |
| 16 | ui-refinement | 773,795,111 | 1,470 | 26 | UI预览运行副本/种子数据 |
| 17 | mechanism-closeout-p42 | 639,141,983 | 3,245 | 2 | 机制审计正式备份 |
| 18 | mechanism-closeout-p42/formal-backup | 617,451,046 | 3,236 | 16 | 机制审计正式备份 |
| 19 | latest-five-supplement-verified-20260909 | 513,467,428 | 2,036 | 6 | 历史审计/实验/解析内容，按路径复核 |
| 20 | v901-root-cause | 509,052,482 | 1,730 | 6 | 解析根因/语义审计快照 |
| 21 | release/无聊的小工具-v1.0.22-Windows-x64 | 497,777,035 | 532 | 2 | 版本安装/portable包和解压发布目录 |
| 22 | release/无聊的小工具-v1.0.21-Windows-x64 | 488,411,188 | 505 | 2 | 版本安装/portable包和解压发布目录 |
| 23 | data-completion-2026-09-11 | 409,410,701 | 1,629 | 5 | 数据补全前后快照 |
| 24 | latest-five-supplement-final-20260908 | 268,443,362 | 1,017 | 5 | 历史审计/实验/解析内容，按路径复核 |
| 25 | latest-five-supplement-verified-20260909/formal-backup | 244,975,702 | 1,015 | 5 | 历史审计/实验/解析内容，按路径复核 |
| 26 | v901-root-cause/final-parser51 | 207,560,571 | 618 | 3 | 解析根因/语义审计快照 |
| 27 | data-completion-2026-09-11/before | 198,270,677 | 812 | 4 | 数据补全前后快照 |
| 28 | release-transfer | 194,325,300 | 96 | 0 | 发布分片与日志 |
| 29 | completeness-fix | 163,323,668 | 616 | 5 | 数据完整性修复副本 |
| 30 | release/无聊的小工具-v1.0.22-Windows-x64/resources | 133,800,728 | 454 | 3 | 版本安装/portable包和解压发布目录 |

## Top 10目录层级展开

| 父目录 | 层 | 子项 | 字节 | 文件 | 目录 | 用途 |
| --- | --- | --- | --- | --- | --- | --- |
| v901-semantic-history-52 | 二 | v901-semantic-history-52/formal-backup | 944,705,426 | 3,646 | 18 | 解析根因/语义审计快照 |
| v901-semantic-history-52/formal-backup | 三 | v901-semantic-history-52/formal-backup/7961faf2-4336-4922-8a3f-540e8a8e1e68 | 52,924,646 | 203 | 1 | 解析根因/语义审计快照 |
| v901-semantic-history-52/formal-backup | 三 | v901-semantic-history-52/formal-backup/5af54bd3-b387-4ed6-982d-5cc1d3e5d355 | 52,864,338 | 203 | 1 | 解析根因/语义审计快照 |
| v901-semantic-history-52 | 二 | v901-semantic-history-52/7961faf2-4336-4922-8a3f-540e8a8e1e68 | 52,575,362 | 204 | 1 | 解析根因/语义审计快照 |
| v901-semantic-history-52/7961faf2-4336-4922-8a3f-540e8a8e1e68 | 三 | v901-semantic-history-52/7961faf2-4336-4922-8a3f-540e8a8e1e68/artifacts | 52,575,362 | 204 | 8 | 解析根因/语义审计快照 |
| v901-semantic-history-52 | 二 | v901-semantic-history-52/017fa366-23ee-4d51-9cfd-d238667d3cf1 | 52,560,575 | 204 | 1 | 解析根因/语义审计快照 |
| v901-semantic-history-52/017fa366-23ee-4d51-9cfd-d238667d3cf1 | 三 | v901-semantic-history-52/017fa366-23ee-4d51-9cfd-d238667d3cf1/artifacts | 52,560,575 | 204 | 8 | 解析根因/语义审计快照 |
| verified-tower-damage-50 | 二 | verified-tower-damage-50/before | 893,668,436 | 3,439 | 17 | 塔伤害验证地图快照 |
| verified-tower-damage-50/before | 三 | verified-tower-damage-50/before/7961faf2-4336-4922-8a3f-540e8a8e1e68 | 52,900,313 | 203 | 1 | 塔伤害验证地图快照 |
| verified-tower-damage-50/before | 三 | verified-tower-damage-50/before/017fa366-23ee-4d51-9cfd-d238667d3cf1 | 52,886,344 | 203 | 1 | 塔伤害验证地图快照 |
| verified-tower-damage-50 | 二 | verified-tower-damage-50/7961faf2-4336-4922-8a3f-540e8a8e1e68 | 52,925,050 | 204 | 1 | 塔伤害验证地图快照 |
| verified-tower-damage-50/7961faf2-4336-4922-8a3f-540e8a8e1e68 | 三 | verified-tower-damage-50/7961faf2-4336-4922-8a3f-540e8a8e1e68/artifacts | 52,924,214 | 203 | 8 | 塔伤害验证地图快照 |
| verified-tower-damage-50/7961faf2-4336-4922-8a3f-540e8a8e1e68 | 三 | verified-tower-damage-50/7961faf2-4336-4922-8a3f-540e8a8e1e68/parse.log | 836 | 1 | 0 | 塔伤害验证地图快照 |
| verified-tower-damage-50 | 二 | verified-tower-damage-50/017fa366-23ee-4d51-9cfd-d238667d3cf1 | 52,911,125 | 204 | 1 | 塔伤害验证地图快照 |
| verified-tower-damage-50/017fa366-23ee-4d51-9cfd-d238667d3cf1 | 三 | verified-tower-damage-50/017fa366-23ee-4d51-9cfd-d238667d3cf1/artifacts | 52,910,289 | 203 | 8 | 塔伤害验证地图快照 |
| verified-tower-damage-50/017fa366-23ee-4d51-9cfd-d238667d3cf1 | 三 | verified-tower-damage-50/017fa366-23ee-4d51-9cfd-d238667d3cf1/parse.log | 836 | 1 | 0 | 塔伤害验证地图快照 |
| mammoth-damage-49 | 二 | mammoth-damage-49/before | 892,994,766 | 3,439 | 17 | 猛犸伤害审计快照 |
| mammoth-damage-49/before | 三 | mammoth-damage-49/before/7961faf2-4336-4922-8a3f-540e8a8e1e68 | 52,856,100 | 203 | 1 | 猛犸伤害审计快照 |
| mammoth-damage-49/before | 三 | mammoth-damage-49/before/017fa366-23ee-4d51-9cfd-d238667d3cf1 | 52,842,376 | 203 | 1 | 猛犸伤害审计快照 |
| mammoth-damage-49 | 二 | mammoth-damage-49/7961faf2-4336-4922-8a3f-540e8a8e1e68 | 52,900,313 | 203 | 1 | 猛犸伤害审计快照 |
| mammoth-damage-49/7961faf2-4336-4922-8a3f-540e8a8e1e68 | 三 | mammoth-damage-49/7961faf2-4336-4922-8a3f-540e8a8e1e68/artifacts | 52,900,313 | 203 | 8 | 猛犸伤害审计快照 |
| mammoth-damage-49 | 二 | mammoth-damage-49/017fa366-23ee-4d51-9cfd-d238667d3cf1 | 52,886,344 | 203 | 1 | 猛犸伤害审计快照 |
| mammoth-damage-49/017fa366-23ee-4d51-9cfd-d238667d3cf1 | 三 | mammoth-damage-49/017fa366-23ee-4d51-9cfd-d238667d3cf1/artifacts | 52,886,344 | 203 | 8 | 猛犸伤害审计快照 |
| common-fact-contexts-48 | 二 | common-fact-contexts-48/before | 890,497,661 | 3,439 | 17 | 通用事实层上下文快照 |
| common-fact-contexts-48/before | 三 | common-fact-contexts-48/before/7961faf2-4336-4922-8a3f-540e8a8e1e68 | 52,707,893 | 203 | 1 | 通用事实层上下文快照 |
| common-fact-contexts-48/before | 三 | common-fact-contexts-48/before/017fa366-23ee-4d51-9cfd-d238667d3cf1 | 52,698,386 | 203 | 1 | 通用事实层上下文快照 |
| common-fact-contexts-48 | 二 | common-fact-contexts-48/7961faf2-4336-4922-8a3f-540e8a8e1e68 | 52,856,102 | 203 | 1 | 通用事实层上下文快照 |
| common-fact-contexts-48/7961faf2-4336-4922-8a3f-540e8a8e1e68 | 三 | common-fact-contexts-48/7961faf2-4336-4922-8a3f-540e8a8e1e68/artifacts | 52,856,102 | 203 | 8 | 通用事实层上下文快照 |
| common-fact-contexts-48 | 二 | common-fact-contexts-48/017fa366-23ee-4d51-9cfd-d238667d3cf1 | 52,842,378 | 203 | 1 | 通用事实层上下文快照 |
| common-fact-contexts-48/017fa366-23ee-4d51-9cfd-d238667d3cf1 | 三 | common-fact-contexts-48/017fa366-23ee-4d51-9cfd-d238667d3cf1/artifacts | 52,842,378 | 203 | 8 | 通用事实层上下文快照 |
| monster-release-47 | 二 | monster-release-47/before | 890,493,558 | 3,439 | 17 | 版本安装/portable包和解压发布目录 |
| monster-release-47/before | 三 | monster-release-47/before/7961faf2-4336-4922-8a3f-540e8a8e1e68 | 52,707,625 | 203 | 1 | 版本安装/portable包和解压发布目录 |
| monster-release-47/before | 三 | monster-release-47/before/017fa366-23ee-4d51-9cfd-d238667d3cf1 | 52,698,197 | 203 | 1 | 版本安装/portable包和解压发布目录 |
| monster-release-47 | 二 | monster-release-47/7961faf2-4336-4922-8a3f-540e8a8e1e68 | 52,707,893 | 203 | 1 | 版本安装/portable包和解压发布目录 |
| monster-release-47/7961faf2-4336-4922-8a3f-540e8a8e1e68 | 三 | monster-release-47/7961faf2-4336-4922-8a3f-540e8a8e1e68/artifacts | 52,707,893 | 203 | 8 | 版本安装/portable包和解压发布目录 |
| monster-release-47 | 二 | monster-release-47/017fa366-23ee-4d51-9cfd-d238667d3cf1 | 52,698,386 | 203 | 1 | 版本安装/portable包和解压发布目录 |
| monster-release-47/017fa366-23ee-4d51-9cfd-d238667d3cf1 | 三 | monster-release-47/017fa366-23ee-4d51-9cfd-d238667d3cf1/artifacts | 52,698,386 | 203 | 8 | 版本安装/portable包和解压发布目录 |
| release | 二 | release/无聊的小工具-v1.0.22-Windows-x64 | 497,777,035 | 532 | 2 | 版本安装/portable包和解压发布目录 |
| release/无聊的小工具-v1.0.22-Windows-x64 | 三 | release/无聊的小工具-v1.0.22-Windows-x64/无聊的小工具.exe | 225,448,960 | 1 | 0 | 版本安装/portable包和解压发布目录 |
| release/无聊的小工具-v1.0.22-Windows-x64 | 三 | release/无聊的小工具-v1.0.22-Windows-x64/resources | 133,800,728 | 454 | 3 | 版本安装/portable包和解压发布目录 |
| release | 二 | release/无聊的小工具-v1.0.21-Windows-x64 | 488,411,188 | 505 | 2 | 版本安装/portable包和解压发布目录 |
| release/无聊的小工具-v1.0.21-Windows-x64 | 三 | release/无聊的小工具-v1.0.21-Windows-x64/无聊的小工具.exe | 225,448,960 | 1 | 0 | 版本安装/portable包和解压发布目录 |
| release/无聊的小工具-v1.0.21-Windows-x64 | 三 | release/无聊的小工具-v1.0.21-Windows-x64/resources | 124,436,093 | 428 | 3 | 版本安装/portable包和解压发布目录 |
| release | 二 | release/无聊的小工具-v1.0.22-Windows-x64.zip | 201,876,020 | 1 | 0 | 版本安装/portable包和解压发布目录 |
| monster-rules-46 | 二 | monster-rules-46/before | 849,829,156 | 3,439 | 17 | 怪物规则审计快照 |
| monster-rules-46/before | 三 | monster-rules-46/before/7961faf2-4336-4922-8a3f-540e8a8e1e68 | 52,823,631 | 203 | 1 | 怪物规则审计快照 |
| monster-rules-46/before | 三 | monster-rules-46/before/017fa366-23ee-4d51-9cfd-d238667d3cf1 | 52,814,838 | 203 | 1 | 怪物规则审计快照 |
| monster-rules-46 | 二 | monster-rules-46/7961faf2-4336-4922-8a3f-540e8a8e1e68 | 52,708,461 | 204 | 1 | 怪物规则审计快照 |
| monster-rules-46/7961faf2-4336-4922-8a3f-540e8a8e1e68 | 三 | monster-rules-46/7961faf2-4336-4922-8a3f-540e8a8e1e68/artifacts | 52,707,625 | 203 | 8 | 怪物规则审计快照 |
| monster-rules-46/7961faf2-4336-4922-8a3f-540e8a8e1e68 | 三 | monster-rules-46/7961faf2-4336-4922-8a3f-540e8a8e1e68/parse.log | 836 | 1 | 0 | 怪物规则审计快照 |
| monster-rules-46 | 二 | monster-rules-46/017fa366-23ee-4d51-9cfd-d238667d3cf1 | 52,699,033 | 204 | 1 | 怪物规则审计快照 |
| monster-rules-46/017fa366-23ee-4d51-9cfd-d238667d3cf1 | 三 | monster-rules-46/017fa366-23ee-4d51-9cfd-d238667d3cf1/artifacts | 52,698,197 | 203 | 8 | 怪物规则审计快照 |
| monster-rules-46/017fa366-23ee-4d51-9cfd-d238667d3cf1 | 三 | monster-rules-46/017fa366-23ee-4d51-9cfd-d238667d3cf1/parse.log | 836 | 1 | 0 | 怪物规则审计快照 |
| history-v43-v882 | 二 | history-v43-v882/formal-backup | 828,049,939 | 3,439 | 17 | 历史版本/正式备份 |
| history-v43-v882/formal-backup | 三 | history-v43-v882/formal-backup/7961faf2-4336-4922-8a3f-540e8a8e1e68 | 49,032,740 | 203 | 1 | 历史版本/正式备份 |
| history-v43-v882/formal-backup | 三 | history-v43-v882/formal-backup/819987a4-bede-4d98-b56d-75c2f149c7f0 | 48,976,490 | 203 | 1 | 历史版本/正式备份 |
| history-v43-v882 | 二 | history-v43-v882/7961faf2-4336-4922-8a3f-540e8a8e1e68 | 49,031,904 | 203 | 1 | 历史版本/正式备份 |
| history-v43-v882/7961faf2-4336-4922-8a3f-540e8a8e1e68 | 三 | history-v43-v882/7961faf2-4336-4922-8a3f-540e8a8e1e68/artifacts | 49,031,904 | 203 | 8 | 历史版本/正式备份 |
| history-v43-v882 | 二 | history-v43-v882/017fa366-23ee-4d51-9cfd-d238667d3cf1 | 49,017,261 | 203 | 1 | 历史版本/正式备份 |
| history-v43-v882/017fa366-23ee-4d51-9cfd-d238667d3cf1 | 三 | history-v43-v882/017fa366-23ee-4d51-9cfd-d238667d3cf1/artifacts | 49,017,261 | 203 | 8 | 历史版本/正式备份 |
| v901-semantic-history-52/formal-backup | 二 | v901-semantic-history-52/formal-backup/7961faf2-4336-4922-8a3f-540e8a8e1e68 | 52,924,646 | 203 | 1 | 解析根因/语义审计快照 |
| v901-semantic-history-52/formal-backup/7961faf2-4336-4922-8a3f-540e8a8e1e68 | 三 | v901-semantic-history-52/formal-backup/7961faf2-4336-4922-8a3f-540e8a8e1e68/artifacts | 52,924,646 | 203 | 8 | 解析根因/语义审计快照 |
| v901-semantic-history-52/formal-backup | 二 | v901-semantic-history-52/formal-backup/5af54bd3-b387-4ed6-982d-5cc1d3e5d355 | 52,864,338 | 203 | 1 | 解析根因/语义审计快照 |
| v901-semantic-history-52/formal-backup/5af54bd3-b387-4ed6-982d-5cc1d3e5d355 | 三 | v901-semantic-history-52/formal-backup/5af54bd3-b387-4ed6-982d-5cc1d3e5d355/artifacts | 52,864,338 | 203 | 8 | 解析根因/语义审计快照 |
| v901-semantic-history-52/formal-backup | 二 | v901-semantic-history-52/formal-backup/819987a4-bede-4d98-b56d-75c2f149c7f0 | 52,864,229 | 203 | 1 | 解析根因/语义审计快照 |
| v901-semantic-history-52/formal-backup/819987a4-bede-4d98-b56d-75c2f149c7f0 | 三 | v901-semantic-history-52/formal-backup/819987a4-bede-4d98-b56d-75c2f149c7f0/artifacts | 52,864,229 | 203 | 8 | 解析根因/语义审计快照 |
| verified-tower-damage-50/before | 二 | verified-tower-damage-50/before/7961faf2-4336-4922-8a3f-540e8a8e1e68 | 52,900,313 | 203 | 1 | 塔伤害验证地图快照 |
| verified-tower-damage-50/before/7961faf2-4336-4922-8a3f-540e8a8e1e68 | 三 | verified-tower-damage-50/before/7961faf2-4336-4922-8a3f-540e8a8e1e68/artifacts | 52,900,313 | 203 | 8 | 塔伤害验证地图快照 |
| verified-tower-damage-50/before | 二 | verified-tower-damage-50/before/017fa366-23ee-4d51-9cfd-d238667d3cf1 | 52,886,344 | 203 | 1 | 塔伤害验证地图快照 |
| verified-tower-damage-50/before/017fa366-23ee-4d51-9cfd-d238667d3cf1 | 三 | verified-tower-damage-50/before/017fa366-23ee-4d51-9cfd-d238667d3cf1/artifacts | 52,886,344 | 203 | 8 | 塔伤害验证地图快照 |
| verified-tower-damage-50/before | 二 | verified-tower-damage-50/before/819987a4-bede-4d98-b56d-75c2f149c7f0 | 52,839,766 | 203 | 1 | 塔伤害验证地图快照 |
| verified-tower-damage-50/before/819987a4-bede-4d98-b56d-75c2f149c7f0 | 三 | verified-tower-damage-50/before/819987a4-bede-4d98-b56d-75c2f149c7f0/artifacts | 52,839,766 | 203 | 8 | 塔伤害验证地图快照 |

## 发布包版本

根据release文件夹/ZIP名称识别版本。mtime只是文件/目录时间，不证明已交付；v1.0.21说明写有分享包，v1.0.22有share-package门禁日志但不证明已发送；v1.0.20外发状态未知。

| 版本 | 解压路径 | 解压字节 | ZIP字节 | runtime | App | parser | 地图/事实 | DB | 目录mtime | 重建判断 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1.0.21 | release/无聊的小工具-v1.0.21-Windows-x64 | 488,411,188 | 388,616,894 | 364,087,182 | 27,803,806 | 24,466,829 | 49,132,155 | 22,921,216 | 2026-09-09 17:19:03 | 通常可重建，复现未验证 |
| 1.0.22 | release/无聊的小工具-v1.0.22-Windows-x64 | 497,777,035 | 201,876,020 | 364,088,394 | 33,095,670 | 24,926,402 | 52,696,201 | 22,970,368 | 2026-09-12 22:14:00 | 通常可重建，复现未验证 |

### ZIP与内嵌清单（成员逻辑长度不加进物理体积）

| 版本 | 路径 | 压缩字节 | mtime | SHA-256 | 成员/逻辑长度 | DB数量/长度 | 地图事实成员/长度 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1.0.21 | release/green-circle-map-data-tool-v1.0.21-Windows-x64.zip | 194,308,447 | 2026-09-09 17:21:38 | d4a0d8fd362e849db6d6e5c207c6db83c9115a38dfa897d7458e6e2e9b11ad17 | 505/488,411,188 | 3/22,921,216 | 204/49,132,155 |
| 1.0.20 | release/无聊的小工具-v1.0.20-Windows-x64.zip | 178,007,880 | 2026-09-05 02:46:23 | ad654816fcd3ab0c4887a9713fa3a817235fe30885a8f0c26da9355bce13c0ad | 447/470,887,546 | 3/22,913,024 | 204/49,015,072 |
| 1.0.21 | release/无聊的小工具-v1.0.21-Windows-x64.zip | 194,308,447 | 2026-09-09 17:21:38 | d4a0d8fd362e849db6d6e5c207c6db83c9115a38dfa897d7458e6e2e9b11ad17 | 505/488,411,188 | 3/22,921,216 | 204/49,132,155 |
| 1.0.22 | release/无聊的小工具-v1.0.22-Windows-x64.zip | 201,876,020 | 2026-09-12 22:16:49 | 3d905f7c7a28e9485006945c50bc19370a0d6f6deba6a6e279a98624b51ac780 | 532/497,777,035 | 3/22,970,368 | 204/52,696,201 |
- 共6个EXE、0个MSI；未见独立MSI/setup。两个约225MB主EXE在v1.0.21/22解压目录，其余主要是解析器。
- v1.0.21分片93个、194,308,447 B、序号连续=True；串接哈希与同版ZIP相同=True。

## Electron runtime/app.asar/renderer重复

| 版本对比 | 同路径同SHA runtime文件 | 重复字节 |
| --- | --- | --- |
| 1.0.21↔1.0.22 | 397 | 423,140,650 |

| 版本对比 | 同路径同SHA renderer文件 | 重复字节 |
| --- | --- | --- |
| 1.0.21↔1.0.22 | 119 | 24,165,507 |
- app.asar=0；default_app.asar=2。应用资源使用resources/app目录，未发现正式app.asar。

## 地图数据

| 路径 | 字节 | SHA-256 | mtime |
| --- | --- | --- | --- |
| v901-root-cause/qcloud_20195651.w3x | 1,917,859 | 7bb05beb48a779156d2b7ad3239905afb7d92335d3153f9e8a883456c3287689 | 2026-09-04 16:52:02 |
| v901-root-cause/qcloud_20196412.w3x | 2,143,466 | 6b5be02ceaf906ceba16a93a74676567c2737c9b36dcc26d7a7695945d374938 | 2026-09-17 15:50:04 |
- artifacts总计（不含DB）59,823文件/15,002,439,719 B；raw子树7,938文件/3,176,894,449 B。识别到18个UUID标识。
- common_facts内.gz有296份、2.926 GB，这是压缩事实JSON，不是原始地图。ZIP内嵌地图事实逻辑长度已含于ZIP压缩体积。

## 数据库快照

| 路径 | 字节 | SHA-256 | mtime | 用途 |
| --- | --- | --- | --- | --- |
| audits/v881-v882.db | 22,880,256 | 4cdbed4c3c40b1f608c89d36f0a36e383da990c6323ca8ff8152258898a1ebec | 2026-09-04 20:57:37 | 工作/对比DB |
| audits/v881-v882.db-shm | 32,768 | fd4c9fda9cd3f9ae7c962b0ddf37232294d55580e1aa165aa06129b8549389eb | 2026-09-04 21:08:52 | 工作/对比DB |
| audits/v881-v882.db-wal | 0 | e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855 | 2026-09-04 21:07:28 | 工作/对比DB |
| catalog-visual-check-20260904/runtime/app_data/database/green-circle.db | 21,467,136 | bb355b2bf1c02ec19e0211c7b70626b9aaca1c361e6975b5f4f395a098636780 | 2026-09-04 02:27:07 | 工作/对比DB |
| catalog-visual-check-20260904/runtime/app_data/database/green-circle.db-shm | 32,768 | fd4c9fda9cd3f9ae7c962b0ddf37232294d55580e1aa165aa06129b8549389eb | 2026-09-04 02:27:07 | 工作/对比DB |
| catalog-visual-check-20260904/runtime/app_data/database/green-circle.db-wal | 0 | e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855 | 2026-09-04 02:27:07 | 工作/对比DB |
| comparison-filters-1788934781379/runtime/app_data/database/green-circle.db | 22,597,632 | 011d5586cfbf20c102d7686d122039f46cf27ce6997daad94c62819bdf42b071 | 2026-09-09 14:19:42 | 工作/对比DB |
| comparison-filters-1788934781379/runtime/app_data/database/green-circle.db-shm | 32,768 | fd4c9fda9cd3f9ae7c962b0ddf37232294d55580e1aa165aa06129b8549389eb | 2026-09-09 14:19:42 | 工作/对比DB |
| comparison-filters-1788934781379/runtime/app_data/database/green-circle.db-wal | 0 | e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855 | 2026-09-09 14:19:42 | 工作/对比DB |
| comparison-filters-1788934926289/runtime/app_data/database/green-circle.db | 22,597,632 | 011d5586cfbf20c102d7686d122039f46cf27ce6997daad94c62819bdf42b071 | 2026-09-09 14:22:06 | 工作/对比DB |
| comparison-filters-1788935092846/runtime/app_data/database/green-circle.db | 22,597,632 | 011d5586cfbf20c102d7686d122039f46cf27ce6997daad94c62819bdf42b071 | 2026-09-09 14:24:53 | 工作/对比DB |
| comparison-selection-check/freeze-after-r2/runtime/app_data/database/green-circle.db | 21,467,136 | bb355b2bf1c02ec19e0211c7b70626b9aaca1c361e6975b5f4f395a098636780 | 2026-09-03 21:21:38 | 工作/对比DB |
| comparison-selection-check/freeze-after/runtime/app_data/database/green-circle.db | 21,467,136 | bb355b2bf1c02ec19e0211c7b70626b9aaca1c361e6975b5f4f395a098636780 | 2026-09-03 21:19:17 | 工作/对比DB |
| comparison-selection-check/freeze-before/runtime/app_data/database/green-circle.db | 21,467,136 | bb355b2bf1c02ec19e0211c7b70626b9aaca1c361e6975b5f4f395a098636780 | 2026-09-03 21:11:05 | 工作/对比DB |
| comparison-selection-check/freeze-final/runtime/app_data/database/green-circle.db | 21,467,136 | bb355b2bf1c02ec19e0211c7b70626b9aaca1c361e6975b5f4f395a098636780 | 2026-09-03 21:32:22 | 工作/对比DB |
| history-v43-v882/staged.db | 22,880,256 | 7516b3baa28eeccb707644e8513f973dc48cd3f4f51d3a9ca11b09480734523f | 2026-09-04 21:37:39 | 工作/对比DB |
| history-v43-v882/staged.db-shm | 32,768 | fd4c9fda9cd3f9ae7c962b0ddf37232294d55580e1aa165aa06129b8549389eb | 2026-09-05 01:41:09 | 工作/对比DB |
| history-v43-v882/staged.db-wal | 0 | e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855 | 2026-09-04 21:38:44 | 工作/对比DB |
| latest-five-supplement-final-20260908/staged.db | 22,880,256 | f1886192327610fc6e7d816da7fc7753acaa31f0f93feb9214327cd94fcfeacb | 2026-09-08 23:15:29 | 工作/对比DB |
| latest-five-supplement-verified-20260909/staged.db | 22,880,256 | f1dd998c8ce004ca7dc42d187660f7227daebdfde29a2cacfa2ea1e5ee7da0b0 | 2026-09-09 04:05:00 | 工作/对比DB |
| latest-five-supplement-verified-20260909/staged.db-shm | 32,768 | fd4c9fda9cd3f9ae7c962b0ddf37232294d55580e1aa165aa06129b8549389eb | 2026-09-09 04:07:15 | 工作/对比DB |
| latest-five-supplement-verified-20260909/staged.db-wal | 0 | e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855 | 2026-09-09 04:06:06 | 工作/对比DB |
| latest-five-ui-1788897486107/runtime/app_data/database/green-circle.db | 22,597,632 | cb7f9cc99bfa0a796c61a2047a8af875331833d07445775052f2b5ff4ac098d9 | 2026-09-09 03:58:06 | 工作/对比DB |
| latest-five-ui-1788897486107/runtime/app_data/database/green-circle.db-shm | 32,768 | 764449a864c371a6d075e591010d49d34acfb0d8b7f6b00fefe3f6e822982585 | 2026-09-09 03:58:06 | 工作/对比DB |
| latest-five-ui-1788897486107/runtime/app_data/database/green-circle.db-wal | 86,552 | 0038e875e63a3704e942990ffd2a5cf6217a551cf007f8c7c884b18b8648c629 | 2026-09-09 03:58:06 | 工作/对比DB |
| latest-five-ui-1788897540019/runtime/app_data/database/green-circle.db | 22,605,824 | 282af1a170cd8ad51955d3fd609bf0c9e02ead52efdf35c422965357b405ec90 | 2026-09-09 03:59:04 | 工作/对比DB |
| latest-five-ui-1788897585817/runtime/app_data/database/green-circle.db | 22,605,824 | 622961e5faf0e3eaf2f96c3c98720b96b8fca15e7dcb71899b055300d60c5043 | 2026-09-09 03:59:49 | 工作/对比DB |
| latest-five-ui-1788897625524/runtime/app_data/database/green-circle.db | 22,605,824 | f3af73a3223a3f4eaca37f943da89e893c1d38888522fb6eb4ce94c299db9e52 | 2026-09-09 04:00:30 | 工作/对比DB |
| latest-five-ui-1788898145180/runtime/app_data/database/green-circle.db | 22,605,824 | 27aed03b8d4d1a45f3d12e1e43c5da78b0cdbd43919bf5717994c40115caaca0 | 2026-09-09 04:09:11 | 工作/对比DB |
| release/无聊的小工具-v1.0.21-Windows-x64/resources/seed-app-data/database/green-circle.db | 22,888,448 | bcca3f32d2f15250a788caabf3fb89b91244007d7a5f7eef57173389721e2cd6 | 2026-09-09 17:19:01 | 发布种子DB |
| release/无聊的小工具-v1.0.21-Windows-x64/resources/seed-app-data/database/green-circle.db-shm | 32,768 | fd4c9fda9cd3f9ae7c962b0ddf37232294d55580e1aa165aa06129b8549389eb | 2026-09-09 17:21:18 | 发布种子DB |
| release/无聊的小工具-v1.0.21-Windows-x64/resources/seed-app-data/database/green-circle.db-wal | 0 | e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855 | 2026-09-09 17:21:18 | 发布种子DB |
| release/无聊的小工具-v1.0.22-Windows-x64/resources/seed-app-data/database/green-circle.db | 22,937,600 | b57596331002f77fe9448ba83f16066277a56b68b06bb759a923b508c2e7e867 | 2026-09-12 22:13:58 | 发布种子DB |
| release/无聊的小工具-v1.0.22-Windows-x64/resources/seed-app-data/database/green-circle.db-shm | 32,768 | fd4c9fda9cd3f9ae7c962b0ddf37232294d55580e1aa165aa06129b8549389eb | 2026-09-12 22:16:33 | 发布种子DB |
| release/无聊的小工具-v1.0.22-Windows-x64/resources/seed-app-data/database/green-circle.db-wal | 0 | e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855 | 2026-09-12 22:16:33 | 发布种子DB |
| ui-refinement/archive-1788582522079/runtime/app_data/database/green-circle.db | 22,597,632 | f5b66f67e1ccc06d255c3c068003ccec71dcf214ddf18071cdd463083203f9c6 | 2026-09-05 12:28:42 | 工作/对比DB |
| ui-refinement/archive-1788582640587/runtime/app_data/database/green-circle.db | 22,597,632 | f5b66f67e1ccc06d255c3c068003ccec71dcf214ddf18071cdd463083203f9c6 | 2026-09-05 12:30:40 | 工作/对比DB |
| ui-refinement/archive-1788582640587/runtime/app_data/database/green-circle.db-shm | 32,768 | fd4c9fda9cd3f9ae7c962b0ddf37232294d55580e1aa165aa06129b8549389eb | 2026-09-05 12:30:40 | 工作/对比DB |
| ui-refinement/archive-1788582640587/runtime/app_data/database/green-circle.db-wal | 0 | e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855 | 2026-09-05 12:30:40 | 工作/对比DB |
| ui-refinement/archive-1788582670946/runtime/app_data/database/green-circle.db | 22,597,632 | f5b66f67e1ccc06d255c3c068003ccec71dcf214ddf18071cdd463083203f9c6 | 2026-09-05 12:31:11 | 工作/对比DB |
| ui-refinement/archive-1788582784585/runtime/app_data/database/green-circle.db | 22,597,632 | f5b66f67e1ccc06d255c3c068003ccec71dcf214ddf18071cdd463083203f9c6 | 2026-09-05 12:33:04 | 工作/对比DB |
| ui-refinement/archive-1788583007718/runtime/app_data/database/green-circle.db | 22,597,632 | f5b66f67e1ccc06d255c3c068003ccec71dcf214ddf18071cdd463083203f9c6 | 2026-09-05 12:36:48 | 工作/对比DB |
| ui-refinement/archive-1788612416653/runtime/app_data/database/green-circle.db | 22,597,632 | f5b66f67e1ccc06d255c3c068003ccec71dcf214ddf18071cdd463083203f9c6 | 2026-09-05 20:46:57 | 工作/对比DB |
| ui-refinement/archive-1788612522115/runtime/app_data/database/green-circle.db | 22,597,632 | f5b66f67e1ccc06d255c3c068003ccec71dcf214ddf18071cdd463083203f9c6 | 2026-09-05 20:48:42 | 工作/对比DB |
| ui-refinement/archive-1788613469926/runtime/app_data/database/green-circle.db | 22,597,632 | f5b66f67e1ccc06d255c3c068003ccec71dcf214ddf18071cdd463083203f9c6 | 2026-09-05 21:04:30 | 工作/对比DB |
| ui-refinement/archive-1788613644966/runtime/app_data/database/green-circle.db | 22,597,632 | f5b66f67e1ccc06d255c3c068003ccec71dcf214ddf18071cdd463083203f9c6 | 2026-09-05 21:07:25 | 工作/对比DB |
| ui-refinement/archive-1788613862042/runtime/app_data/database/green-circle.db | 22,597,632 | f5b66f67e1ccc06d255c3c068003ccec71dcf214ddf18071cdd463083203f9c6 | 2026-09-05 21:11:02 | 工作/对比DB |
| ui-refinement/growth-1788648247045/runtime/app_data/database/green-circle.db | 22,597,632 | f5b66f67e1ccc06d255c3c068003ccec71dcf214ddf18071cdd463083203f9c6 | 2026-09-06 06:44:07 | 工作/对比DB |
| ui-refinement/growth-1788648389392/runtime/app_data/database/green-circle.db | 22,597,632 | 64a976e76c56afb9e874d611565a771451d8c5b0887bd121f6856163a3bfcba8 | 2026-09-06 06:46:29 | 工作/对比DB |
| ui-refinement/growth-1788648464383/runtime/app_data/database/green-circle.db | 22,597,632 | 64a976e76c56afb9e874d611565a771451d8c5b0887bd121f6856163a3bfcba8 | 2026-09-06 06:47:44 | 工作/对比DB |
| ui-refinement/growth-1788648552588/runtime/app_data/database/green-circle.db | 22,597,632 | f5b66f67e1ccc06d255c3c068003ccec71dcf214ddf18071cdd463083203f9c6 | 2026-09-06 06:49:12 | 工作/对比DB |
| ui-refinement/growth-1788842238216/runtime/app_data/database/green-circle.db | 22,597,632 | f5b66f67e1ccc06d255c3c068003ccec71dcf214ddf18071cdd463083203f9c6 | 2026-09-08 12:37:18 | 工作/对比DB |
| ui-refinement/growth-1788842364038/runtime/app_data/database/green-circle.db | 22,597,632 | f5b66f67e1ccc06d255c3c068003ccec71dcf214ddf18071cdd463083203f9c6 | 2026-09-08 12:39:24 | 工作/对比DB |
| ui-refinement/growth-1788860822312/runtime/app_data/database/green-circle.db | 22,597,632 | f5b66f67e1ccc06d255c3c068003ccec71dcf214ddf18071cdd463083203f9c6 | 2026-09-08 17:47:02 | 工作/对比DB |
| ui-refinement/growth-1788860908150/runtime/app_data/database/green-circle.db | 22,597,632 | f5b66f67e1ccc06d255c3c068003ccec71dcf214ddf18071cdd463083203f9c6 | 2026-09-08 17:48:28 | 工作/对比DB |
| ui-refinement/growth-1788860963892/runtime/app_data/database/green-circle.db | 22,597,632 | f5b66f67e1ccc06d255c3c068003ccec71dcf214ddf18071cdd463083203f9c6 | 2026-09-08 17:49:24 | 工作/对比DB |
| ui-refinement/hero-1788844098063/runtime/app_data/database/green-circle.db | 22,597,632 | f5b66f67e1ccc06d255c3c068003ccec71dcf214ddf18071cdd463083203f9c6 | 2026-09-08 13:08:18 | 工作/对比DB |
| ui-refinement/hero-1788860766200/runtime/app_data/database/green-circle.db | 22,597,632 | f5b66f67e1ccc06d255c3c068003ccec71dcf214ddf18071cdd463083203f9c6 | 2026-09-08 17:46:06 | 工作/对比DB |
| ui-refinement/review-1788562214109/runtime/app_data/database/green-circle.db | 22,597,632 | f5b66f67e1ccc06d255c3c068003ccec71dcf214ddf18071cdd463083203f9c6 | 2026-09-05 06:50:14 | 工作/对比DB |
| ui-refinement/review-1788562439508/runtime/app_data/database/green-circle.db | 22,597,632 | f5b66f67e1ccc06d255c3c068003ccec71dcf214ddf18071cdd463083203f9c6 | 2026-09-05 06:53:59 | 工作/对比DB |
| ui-refinement/review-1788562630262/runtime/app_data/database/green-circle.db | 22,597,632 | f5b66f67e1ccc06d255c3c068003ccec71dcf214ddf18071cdd463083203f9c6 | 2026-09-05 06:57:10 | 工作/对比DB |
| ui-refinement/review-1788562656419/runtime/app_data/database/green-circle.db | 22,597,632 | f5b66f67e1ccc06d255c3c068003ccec71dcf214ddf18071cdd463083203f9c6 | 2026-09-05 06:57:36 | 工作/对比DB |
| ui-refinement/review-1788562789820/runtime/app_data/database/green-circle.db | 22,597,632 | f5b66f67e1ccc06d255c3c068003ccec71dcf214ddf18071cdd463083203f9c6 | 2026-09-05 06:59:50 | 工作/对比DB |
| v901-root-cause/comparison.db | 23,076,864 | 5d2423b8edb797677e46bfffcf9e0304436a502aba15d2bf126b1176f5a2a964 | 2026-09-19 18:10:36 | 工作/对比DB |
| v901-root-cause/comparison.db-shm | 32,768 | fd4c9fda9cd3f9ae7c962b0ddf37232294d55580e1aa165aa06129b8549389eb | 2026-09-19 18:10:37 | 工作/对比DB |
| v901-root-cause/comparison.db-wal | 0 | e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855 | 2026-09-19 18:10:37 | 工作/对比DB |
| v901-root-cause/final-parser51/comparison.db | 17,047,552 | b34a2379cc5bd5da09a1a8cc7bce1ab58040fb552f99a50829c86733ae468cf3 | 2026-09-20 00:57:56 | 工作/对比DB |
| v901-root-cause/final-parser51/comparison.db-shm | 32,768 | fd4c9fda9cd3f9ae7c962b0ddf37232294d55580e1aa165aa06129b8549389eb | 2026-09-20 01:01:30 | 工作/对比DB |
| v901-root-cause/final-parser51/comparison.db-wal | 0 | e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855 | 2026-09-20 01:00:57 | 工作/对比DB |
| v901-root-cause/final-parser51/workspace-comparison.db | 17,047,552 | 5a8329d44efc1fdf2bff3b8a41d471abd4161a62f76464f5584700a8fcbfadb0 | 2026-09-20 01:14:11 | 工作/对比DB |
| v901-root-cause/final-parser51/workspace-comparison.db-shm | 32,768 | fd4c9fda9cd3f9ae7c962b0ddf37232294d55580e1aa165aa06129b8549389eb | 2026-09-20 01:14:12 | 工作/对比DB |
| v901-root-cause/final-parser51/workspace-comparison.db-wal | 0 | e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855 | 2026-09-20 01:14:12 | 工作/对比DB |
| v901-root-cause/final-parser51/workspace-old-comparison.db | 17,047,552 | 15ecb9120e19676838de5b6f5fc6eb404ad835ce5cdc156db016a657f096169f | 2026-09-20 01:14:29 | 工作/对比DB |
| v901-root-cause/final-parser51/workspace-old-comparison.db-shm | 32,768 | fd4c9fda9cd3f9ae7c962b0ddf37232294d55580e1aa165aa06129b8549389eb | 2026-09-20 01:14:35 | 工作/对比DB |
| v901-root-cause/final-parser51/workspace-old-comparison.db-wal | 0 | e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855 | 2026-09-20 01:14:30 | 工作/对比DB |
| v901-root-cause/production.db | 17,047,552 | 685c3a40fabc0a95916c5a64f9f34a4e8c1c813447d02e713270bde1ded0362e | 2026-09-19 18:00:56 | 工作/对比DB |
| v901-semantic-history-52/staged.db | 24,018,944 | 52f5d028f30e84aa6a3c1bf6f0cf81c649a4b4d0e0300b742afdc35cdf669c10 | 2026-09-20 16:32:09 | 工作/对比DB |
| v901-semantic-history-52/staged.db-shm | 32,768 | fd4c9fda9cd3f9ae7c962b0ddf37232294d55580e1aa165aa06129b8549389eb | 2026-09-20 16:45:31 | 工作/对比DB |
| v901-semantic-history-52/staged.db-wal | 0 | e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855 | 2026-09-20 16:33:07 | 工作/对比DB |

## 备份/审计/日志与保留分类
- backup/before/archive/snapshot/restore/history路径标签 29360文件、7,251,446,481 B；含maps和DB，不可与其它类别相加。
- audit/report/gate/log等路径标签 3192文件、225,156,229 B；日志/JSONL 216个。MD/TXT大量是地图资料，不是普通日志。
- KEEP：真实地图、DB、raw/facts、before/formal-backup、历史审计基线。KEEP ONE COPY（待确认）：正式发布ZIP。解压runtime/renderer/parser通常可重建但未验证。UNKNOWN：用途或外发状态不清的试验副本。

## 完全重复SHA-256

完整文件哈希：重复组5206，含重复路径59,266、额外副本54,060；每组留一份节省11,946,216,928 B（11.946 GB）。

| # | 单文件B | 副本数 | 理论重复B | SHA-256 | 代表路径（最多4） |
| --- | --- | --- | --- | --- | --- |
| 1 | 22,597,632 | 24 | 519,745,536 | f5b66f67e1ccc06d255c3c068003ccec71dcf214ddf18071cdd463083203f9c6 | ui-refinement/archive-1788582522079/runtime/app_data/database/green-circle.db<br>ui-refinement/archive-1788582640587/runtime/app_data/database/green-circle.db<br>ui-refinement/archive-1788582670946/runtime/app_data/database/green-circle.db<br>ui-refinement/archive-1788582784585/runtime/app_data/database/green-circle.db |
| 2 | 225,448,960 | 2 | 225,448,960 | 67cff2ce5ac7976408aac30e17e9266443a351b44ec1ee613b444867a78dc9d7 | release/无聊的小工具-v1.0.21-Windows-x64/无聊的小工具.exe<br>release/无聊的小工具-v1.0.22-Windows-x64/无聊的小工具.exe |
| 3 | 194,308,447 | 2 | 194,308,447 | d4a0d8fd362e849db6d6e5c207c6db83c9115a38dfa897d7458e6e2e9b11ad17 | release/green-circle-map-data-tool-v1.0.21-Windows-x64.zip<br>release/无聊的小工具-v1.0.21-Windows-x64.zip |
| 4 | 6,972,862 | 26 | 174,321,550 | e8081a3d3f331be957cf1ecad536f2faf9eaf7d6303cc7053290a1361a2e2ed8 | audits/full-v882/artifacts/raw/war3map.j<br>common-fact-contexts-48/017fa366-23ee-4d51-9cfd-d238667d3cf1/artifacts/raw/war3map.j<br>common-fact-contexts-48/before/017fa366-23ee-4d51-9cfd-d238667d3cf1/artifacts/raw/war3map.j<br>completeness-fix/017fa366-23ee-4d51-9cfd-d238667d3cf1/artifacts/raw/war3map.j |
| 5 | 6,971,798 | 22 | 146,407,758 | a067bf391b212f9f2e246a5c49713b2f26e1b3e82f7ec047419cc95434ba4624 | audits/full-v881/artifacts/raw/war3map.j<br>common-fact-contexts-48/7961faf2-4336-4922-8a3f-540e8a8e1e68/artifacts/raw/war3map.j<br>common-fact-contexts-48/before/7961faf2-4336-4922-8a3f-540e8a8e1e68/artifacts/raw/war3map.j<br>completeness-fix/baseline/artifacts/raw/war3map.j |
| 6 | 6,968,735 | 20 | 132,405,965 | be449a4603fb9116d7f864a6bc18e37a87221e6493497161dd83f347d8ef3974 | common-fact-contexts-48/5af54bd3-b387-4ed6-982d-5cc1d3e5d355/artifacts/raw/war3map.j<br>common-fact-contexts-48/before/5af54bd3-b387-4ed6-982d-5cc1d3e5d355/artifacts/raw/war3map.j<br>data-completion-2026-09-11/5af54bd3-b387-4ed6-982d-5cc1d3e5d355/artifacts/raw/war3map.j<br>data-completion-2026-09-11/before/5af54bd3-b387-4ed6-982d-5cc1d3e5d355/artifacts/raw/war3map.j |
| 7 | 10,370,728 | 13 | 124,448,736 | 0aaf9d3c780aca2fde4f943c2a22bd68cdccc786d19420705ad1823f51f05eee | common-fact-contexts-48/017fa366-23ee-4d51-9cfd-d238667d3cf1/artifacts/player_profiles/comparison_evidence.json<br>common-fact-contexts-48/before/017fa366-23ee-4d51-9cfd-d238667d3cf1/artifacts/player_profiles/comparison_evidence.json<br>completeness-fix/latest/artifacts/player_profiles/comparison_evidence.json<br>data-completion-2026-09-11/017fa366-23ee-4d51-9cfd-d238667d3cf1/artifacts/player_profiles/comparison_evidence.json |
| 8 | 6,968,737 | 18 | 118,468,529 | fe1d283fcc0ce9c036ff98a792558b578c25dc2899ceac23afc5d32ee19f4dea | common-fact-contexts-48/before/f209a262-4f72-4c9b-b7f4-75af2a9c8036/artifacts/raw/war3map.j<br>common-fact-contexts-48/f209a262-4f72-4c9b-b7f4-75af2a9c8036/artifacts/raw/war3map.j<br>history-v43-v882/f209a262-4f72-4c9b-b7f4-75af2a9c8036/artifacts/raw/war3map.j<br>history-v43-v882/formal-backup/f209a262-4f72-4c9b-b7f4-75af2a9c8036/artifacts/raw/war3map.j |
| 9 | 6,968,736 | 18 | 118,468,512 | 3a561cd5c6946cd736d25cf1aaeba694a8b114bc03ed3cc4c971668ddd27957b | common-fact-contexts-48/819987a4-bede-4d98-b56d-75c2f149c7f0/artifacts/raw/war3map.j<br>common-fact-contexts-48/before/819987a4-bede-4d98-b56d-75c2f149c7f0/artifacts/raw/war3map.j<br>history-v43-v882/819987a4-bede-4d98-b56d-75c2f149c7f0/artifacts/raw/war3map.j<br>history-v43-v882/formal-backup/819987a4-bede-4d98-b56d-75c2f149c7f0/artifacts/raw/war3map.j |
| 10 | 6,968,968 | 17 | 111,503,488 | 66f31231e03f74c4eee0ca5963cafb1eb1c1c6101554ee2ac0e036dcffd1a43c | common-fact-contexts-48/before/fa24c4f3-aa5a-4225-bf0b-c194995732cf/artifacts/raw/war3map.j<br>common-fact-contexts-48/fa24c4f3-aa5a-4225-bf0b-c194995732cf/artifacts/raw/war3map.j<br>data-completion-2026-09-11/before/fa24c4f3-aa5a-4225-bf0b-c194995732cf/artifacts/raw/war3map.j<br>data-completion-2026-09-11/fa24c4f3-aa5a-4225-bf0b-c194995732cf/artifacts/raw/war3map.j |
| 11 | 355,026 | 294 | 104,022,618 | 769824d682126939e5b73133972cb5543e51730300654131afdbece6700cdbdb | audits/full-v881/artifacts/raw/war3mapPreview.tga<br>audits/full-v882/artifacts/raw/war3mapPreview.tga<br>common-fact-contexts-48/017fa366-23ee-4d51-9cfd-d238667d3cf1/artifacts/raw/war3mapPreview.tga<br>common-fact-contexts-48/44034ea2-1d28-4bf0-9da3-549072827188/artifacts/raw/war3mapPreview.tga |
| 12 | 6,969,440 | 15 | 97,572,160 | 087835e61c47f9825b26d84d3f639fc44da5897b6cd0eeb9c116701833830ea1 | common-fact-contexts-48/before/c302b47d-5734-4c55-997c-06a7efd5d3f9/artifacts/raw/war3map.j<br>common-fact-contexts-48/c302b47d-5734-4c55-997c-06a7efd5d3f9/artifacts/raw/war3map.j<br>history-v43-v882/c302b47d-5734-4c55-997c-06a7efd5d3f9/artifacts/raw/war3map.j<br>history-v43-v882/formal-backup/c302b47d-5734-4c55-997c-06a7efd5d3f9/artifacts/raw/war3map.j |
| 13 | 6,969,179 | 15 | 97,568,506 | 6cf040c8342ec736e0fd172ad3d384a9d283ea0af91995317344b5bd2854f15d | common-fact-contexts-48/before/f8db1bb5-a01e-40f2-8011-caa3d08c56d4/artifacts/raw/war3map.j<br>common-fact-contexts-48/f8db1bb5-a01e-40f2-8011-caa3d08c56d4/artifacts/raw/war3map.j<br>history-v43-v882/f8db1bb5-a01e-40f2-8011-caa3d08c56d4/artifacts/raw/war3map.j<br>history-v43-v882/formal-backup/f8db1bb5-a01e-40f2-8011-caa3d08c56d4/artifacts/raw/war3map.j |
| 14 | 6,969,159 | 15 | 97,568,226 | 6aaab56d94358679aba3b68b126fe6b6525dfee49eb4c0deac162a164440fada | common-fact-contexts-48/b01e5ffc-31bb-4574-aea1-57d2776b2275/artifacts/raw/war3map.j<br>common-fact-contexts-48/before/b01e5ffc-31bb-4574-aea1-57d2776b2275/artifacts/raw/war3map.j<br>history-v43-v882/b01e5ffc-31bb-4574-aea1-57d2776b2275/artifacts/raw/war3map.j<br>history-v43-v882/formal-backup/b01e5ffc-31bb-4574-aea1-57d2776b2275/artifacts/raw/war3map.j |
| 15 | 6,969,157 | 15 | 97,568,198 | 5e8b66a2a01e9cb0702f783603957dd334cdca3479271bb2dba28ff382e8b830 | common-fact-contexts-48/4b71b5ae-da9d-40d9-90ce-9452ca29eb35/artifacts/raw/war3map.j<br>common-fact-contexts-48/before/4b71b5ae-da9d-40d9-90ce-9452ca29eb35/artifacts/raw/war3map.j<br>history-v43-v882/4b71b5ae-da9d-40d9-90ce-9452ca29eb35/artifacts/raw/war3map.j<br>history-v43-v882/formal-backup/4b71b5ae-da9d-40d9-90ce-9452ca29eb35/artifacts/raw/war3map.j |
| 16 | 6,969,148 | 15 | 97,568,072 | f225438d10db86bc2bc28788d6a3217e9e3eb04648237ccced0f608ac71424ee | common-fact-contexts-48/44034ea2-1d28-4bf0-9da3-549072827188/artifacts/raw/war3map.j<br>common-fact-contexts-48/before/44034ea2-1d28-4bf0-9da3-549072827188/artifacts/raw/war3map.j<br>history-v43-v882/44034ea2-1d28-4bf0-9da3-549072827188/artifacts/raw/war3map.j<br>history-v43-v882/formal-backup/44034ea2-1d28-4bf0-9da3-549072827188/artifacts/raw/war3map.j |
| 17 | 6,968,750 | 15 | 97,562,500 | 2ee8af61d4d3e4374000579badd3d59784f7b619321e37bfb013dd83efbd48fd | common-fact-contexts-48/before/f7e1a768-b1c3-4223-aee6-56e1a5bf92b8/artifacts/raw/war3map.j<br>common-fact-contexts-48/f7e1a768-b1c3-4223-aee6-56e1a5bf92b8/artifacts/raw/war3map.j<br>history-v43-v882/f7e1a768-b1c3-4223-aee6-56e1a5bf92b8/artifacts/raw/war3map.j<br>history-v43-v882/formal-backup/f7e1a768-b1c3-4223-aee6-56e1a5bf92b8/artifacts/raw/war3map.j |
| 18 | 6,966,238 | 15 | 97,527,332 | 86afb9287d08ddee269bb8b4023f601fd78a3c0d63a6d96adb483d57cc8369c1 | common-fact-contexts-48/before/d29d68a2-4248-4041-8c66-6a906e6b343f/artifacts/raw/war3map.j<br>common-fact-contexts-48/d29d68a2-4248-4041-8c66-6a906e6b343f/artifacts/raw/war3map.j<br>history-v43-v882/d29d68a2-4248-4041-8c66-6a906e6b343f/artifacts/raw/war3map.j<br>history-v43-v882/formal-backup/d29d68a2-4248-4041-8c66-6a906e6b343f/artifacts/raw/war3map.j |
| 19 | 6,964,807 | 15 | 97,507,298 | ddf83df62434ebbb2ffa27e94705b3f31657ccfb0b0d4311b33850be7c0cac97 | common-fact-contexts-48/5c1106ee-7347-4d6e-9039-4995922bea10/artifacts/raw/war3map.j<br>common-fact-contexts-48/before/5c1106ee-7347-4d6e-9039-4995922bea10/artifacts/raw/war3map.j<br>history-v43-v882/5c1106ee-7347-4d6e-9039-4995922bea10/artifacts/raw/war3map.j<br>history-v43-v882/formal-backup/5c1106ee-7347-4d6e-9039-4995922bea10/artifacts/raw/war3map.j |
| 20 | 6,963,812 | 15 | 97,493,368 | 47f95ccb5ea52b9ac086cce6167fc4614c19d8d3aa87e49762336d0c0ebf62bd | common-fact-contexts-48/847a516b-74db-4e06-aa1b-33840baf5ba7/artifacts/raw/war3map.j<br>common-fact-contexts-48/before/847a516b-74db-4e06-aa1b-33840baf5ba7/artifacts/raw/war3map.j<br>history-v43-v882/847a516b-74db-4e06-aa1b-33840baf5ba7/artifacts/raw/war3map.j<br>history-v43-v882/formal-backup/847a516b-74db-4e06-aa1b-33840baf5ba7/artifacts/raw/war3map.j |
| 21 | 6,890,051 | 15 | 96,460,714 | e3394333a2d11e450ca18460a1dc171388f0f88866df92ed2bec2608e2c7e461 | common-fact-contexts-48/a8b28dcf-8d49-4986-bc8d-5fb002209a40/artifacts/raw/war3map.j<br>common-fact-contexts-48/before/a8b28dcf-8d49-4986-bc8d-5fb002209a40/artifacts/raw/war3map.j<br>history-v43-v882/a8b28dcf-8d49-4986-bc8d-5fb002209a40/artifacts/raw/war3map.j<br>history-v43-v882/formal-backup/a8b28dcf-8d49-4986-bc8d-5fb002209a40/artifacts/raw/war3map.j |
| 22 | 6,887,519 | 15 | 96,425,266 | 6c9fb1455e823812386707e7b98cd0d3c84b6bdd98ded9fda6db6a089d911375 | common-fact-contexts-48/b47f4674-19ce-44df-9579-f77b41bcd284/artifacts/raw/war3map.j<br>common-fact-contexts-48/before/b47f4674-19ce-44df-9579-f77b41bcd284/artifacts/raw/war3map.j<br>history-v43-v882/b47f4674-19ce-44df-9579-f77b41bcd284/artifacts/raw/war3map.j<br>history-v43-v882/formal-backup/b47f4674-19ce-44df-9579-f77b41bcd284/artifacts/raw/war3map.j |
| 23 | 477,021 | 189 | 89,679,948 | 9bced6e9c23fc19e366b8b5101f5cb465f5a1847fa1a543de794ea7ea76c520d | audits/full-v882/artifacts/raw/Units__CampaignUnitStrings.txt<br>common-fact-contexts-48/017fa366-23ee-4d51-9cfd-d238667d3cf1/artifacts/raw/Units__CampaignUnitStrings.txt<br>common-fact-contexts-48/44034ea2-1d28-4bf0-9da3-549072827188/artifacts/raw/Units__CampaignUnitStrings.txt<br>common-fact-contexts-48/4b71b5ae-da9d-40d9-90ce-9452ca29eb35/artifacts/raw/Units__CampaignUnitStrings.txt |
| 24 | 21,467,136 | 5 | 85,868,544 | bb355b2bf1c02ec19e0211c7b70626b9aaca1c361e6975b5f4f395a098636780 | catalog-visual-check-20260904/runtime/app_data/database/green-circle.db<br>comparison-selection-check/freeze-after/runtime/app_data/database/green-circle.db<br>comparison-selection-check/freeze-after-r2/runtime/app_data/database/green-circle.db<br>comparison-selection-check/freeze-before/runtime/app_data/database/green-circle.db |
| 25 | 10,370,728 | 9 | 82,965,824 | c604dac6b63072610580e60b4e202640fc3bac211b49214bb4283e22cf0a5e97 | common-fact-contexts-48/7961faf2-4336-4922-8a3f-540e8a8e1e68/artifacts/player_profiles/comparison_evidence.json<br>common-fact-contexts-48/before/7961faf2-4336-4922-8a3f-540e8a8e1e68/artifacts/player_profiles/comparison_evidence.json<br>completeness-fix/baseline/artifacts/player_profiles/comparison_evidence.json<br>data-completion-2026-09-11/7961faf2-4336-4922-8a3f-540e8a8e1e68/artifacts/player_profiles/comparison_evidence.json |
| 26 | 10,364,284 | 8 | 72,549,988 | d94c25781d3e77908c1582293b40c935540a6bbb2d8fc65adc371ad97fd5a51a | common-fact-contexts-48/5af54bd3-b387-4ed6-982d-5cc1d3e5d355/artifacts/player_profiles/comparison_evidence.json<br>common-fact-contexts-48/before/5af54bd3-b387-4ed6-982d-5cc1d3e5d355/artifacts/player_profiles/comparison_evidence.json<br>data-completion-2026-09-11/5af54bd3-b387-4ed6-982d-5cc1d3e5d355/artifacts/player_profiles/comparison_evidence.json<br>mammoth-damage-49/before/5af54bd3-b387-4ed6-982d-5cc1d3e5d355/artifacts/player_profiles/comparison_evidence.json |
| 27 | 10,349,022 | 8 | 72,443,154 | 9c5b6898dbca19868f07c34c116d672277d03d2b4e480c8c5950ec834e08f361 | common-fact-contexts-48/before/fa24c4f3-aa5a-4225-bf0b-c194995732cf/artifacts/player_profiles/comparison_evidence.json<br>common-fact-contexts-48/fa24c4f3-aa5a-4225-bf0b-c194995732cf/artifacts/player_profiles/comparison_evidence.json<br>data-completion-2026-09-11/fa24c4f3-aa5a-4225-bf0b-c194995732cf/artifacts/player_profiles/comparison_evidence.json<br>mammoth-damage-49/before/fa24c4f3-aa5a-4225-bf0b-c194995732cf/artifacts/player_profiles/comparison_evidence.json |
| 28 | 337,956 | 204 | 68,605,068 | 527ef405445694b9ad36bb68fe9e5a60933222329a3dd8d0a0e6d563d8e64c45 | audits/full-v882/artifacts/raw/Units__UnitUI.slk<br>common-fact-contexts-48/017fa366-23ee-4d51-9cfd-d238667d3cf1/artifacts/raw/Units__UnitUI.slk<br>common-fact-contexts-48/44034ea2-1d28-4bf0-9da3-549072827188/artifacts/raw/Units__UnitUI.slk<br>common-fact-contexts-48/4b71b5ae-da9d-40d9-90ce-9452ca29eb35/artifacts/raw/Units__UnitUI.slk |
| 29 | 947,767 | 71 | 66,343,690 | ae9ecb64f7376c3954ad2747dde6fc8752adb0081194fa0287cccc7154533ca7 | common-fact-contexts-48/5af54bd3-b387-4ed6-982d-5cc1d3e5d355/artifacts/raw/Units__CampaignAbilityStrings.txt<br>common-fact-contexts-48/819987a4-bede-4d98-b56d-75c2f149c7f0/artifacts/raw/Units__CampaignAbilityStrings.txt<br>common-fact-contexts-48/before/5af54bd3-b387-4ed6-982d-5cc1d3e5d355/artifacts/raw/Units__CampaignAbilityStrings.txt<br>common-fact-contexts-48/before/819987a4-bede-4d98-b56d-75c2f149c7f0/artifacts/raw/Units__CampaignAbilityStrings.txt |
| 30 | 313,325 | 178 | 55,458,525 | 35632f33606ecd162788294c44e3513831829526ad25265ae1d3be54f4897d32 | common-fact-contexts-48/44034ea2-1d28-4bf0-9da3-549072827188/artifacts/raw/Units__UnitBalance.slk<br>common-fact-contexts-48/4b71b5ae-da9d-40d9-90ce-9452ca29eb35/artifacts/raw/Units__UnitBalance.slk<br>common-fact-contexts-48/5af54bd3-b387-4ed6-982d-5cc1d3e5d355/artifacts/raw/Units__UnitBalance.slk<br>common-fact-contexts-48/819987a4-bede-4d98-b56d-75c2f149c7f0/artifacts/raw/Units__UnitBalance.slk |

## Top 50最大文件
| # | 路径 | 字节 | 扩展名 | 版本/归属 | 用途 | SHA-256 |
|---|---|---:|---|---|---|---|
| 1 | release/无聊的小工具-v1.0.21-Windows-x64/无聊的小工具.exe | 225,448,960 | .exe | 发布版本 1.0.21 | Electron桌面应用主程序 | 67cff2ce5ac7976408aac30e17e9266443a351b44ec1ee613b444867a78dc9d7 |
| 2 | release/无聊的小工具-v1.0.22-Windows-x64/无聊的小工具.exe | 225,448,960 | .exe | 发布版本 1.0.22 | Electron桌面应用主程序 | 67cff2ce5ac7976408aac30e17e9266443a351b44ec1ee613b444867a78dc9d7 |
| 3 | release/无聊的小工具-v1.0.22-Windows-x64.zip | 201,876,020 | .zip | 发布版本 1.0.22 | Windows x64发布归档 | 3d905f7c7a28e9485006945c50bc19370a0d6f6deba6a6e279a98624b51ac780 |
| 4 | release/green-circle-map-data-tool-v1.0.21-Windows-x64.zip | 194,308,447 | .zip | 发布版本 1.0.21 | Windows x64发布归档 | d4a0d8fd362e849db6d6e5c207c6db83c9115a38dfa897d7458e6e2e9b11ad17 |
| 5 | release/无聊的小工具-v1.0.21-Windows-x64.zip | 194,308,447 | .zip | 发布版本 1.0.21 | Windows x64发布归档 | d4a0d8fd362e849db6d6e5c207c6db83c9115a38dfa897d7458e6e2e9b11ad17 |
| 6 | release/无聊的小工具-v1.0.20-Windows-x64.zip | 178,007,880 | .zip | 发布版本 1.0.20 | Windows x64发布归档 | ad654816fcd3ab0c4887a9713fa3a817235fe30885a8f0c26da9355bce13c0ad |
| 7 | release/无聊的小工具-v1.0.21-Windows-x64/dxcompiler.dll | 25,616,896 | .dll | 发布版本 1.0.21 | 发布、审计或构建工件，按路径判定 | 1085707889573af5b32e7644d47a7c5f0809ed0818217d75f6eaedee37a2a767 |
| 8 | release/无聊的小工具-v1.0.22-Windows-x64/dxcompiler.dll | 25,616,896 | .dll | 发布版本 1.0.22 | 发布、审计或构建工件，按路径判定 | 1085707889573af5b32e7644d47a7c5f0809ed0818217d75f6eaedee37a2a767 |
| 9 | v901-semantic-history-52/staged.db | 24,018,944 | .db | v9.0.1审计树 | SQLite数据库快照/sidecar | 52f5d028f30e84aa6a3c1bf6f0cf81c649a4b4d0e0300b742afdc35cdf669c10 |
| 10 | v901-root-cause/comparison.db | 23,076,864 | .db | v9.0.1审计树 | SQLite数据库快照/sidecar | 5d2423b8edb797677e46bfffcf9e0304436a502aba15d2bf126b1176f5a2a964 |
| 11 | release/无聊的小工具-v1.0.22-Windows-x64/resources/seed-app-data/database/green-circle.db | 22,937,600 | .db | 发布版本 1.0.22 | SQLite数据库快照/sidecar | b57596331002f77fe9448ba83f16066277a56b68b06bb759a923b508c2e7e867 |
| 12 | release/无聊的小工具-v1.0.21-Windows-x64/resources/seed-app-data/database/green-circle.db | 22,888,448 | .db | 发布版本 1.0.21 | SQLite数据库快照/sidecar | bcca3f32d2f15250a788caabf3fb89b91244007d7a5f7eef57173389721e2cd6 |
| 13 | audits/v881-v882.db | 22,880,256 | .db | 审计快照 audits | SQLite数据库快照/sidecar | 4cdbed4c3c40b1f608c89d36f0a36e383da990c6323ca8ff8152258898a1ebec |
| 14 | history-v43-v882/staged.db | 22,880,256 | .db | 审计快照 history-v43-v882 | SQLite数据库快照/sidecar | 7516b3baa28eeccb707644e8513f973dc48cd3f4f51d3a9ca11b09480734523f |
| 15 | latest-five-supplement-final-20260908/staged.db | 22,880,256 | .db | 审计快照 latest-five-supplement-final-20260908 | SQLite数据库快照/sidecar | f1886192327610fc6e7d816da7fc7753acaa31f0f93feb9214327cd94fcfeacb |
| 16 | latest-five-supplement-verified-20260909/staged.db | 22,880,256 | .db | 审计快照 latest-five-supplement-verified-20260909 | SQLite数据库快照/sidecar | f1dd998c8ce004ca7dc42d187660f7227daebdfde29a2cacfa2ea1e5ee7da0b0 |
| 17 | latest-five-ui-1788897540019/runtime/app_data/database/green-circle.db | 22,605,824 | .db | 审计快照 latest-five-ui-1788897540019 | SQLite数据库快照/sidecar | 282af1a170cd8ad51955d3fd609bf0c9e02ead52efdf35c422965357b405ec90 |
| 18 | latest-five-ui-1788897585817/runtime/app_data/database/green-circle.db | 22,605,824 | .db | 审计快照 latest-five-ui-1788897585817 | SQLite数据库快照/sidecar | 622961e5faf0e3eaf2f96c3c98720b96b8fca15e7dcb71899b055300d60c5043 |
| 19 | latest-five-ui-1788897625524/runtime/app_data/database/green-circle.db | 22,605,824 | .db | 审计快照 latest-five-ui-1788897625524 | SQLite数据库快照/sidecar | f3af73a3223a3f4eaca37f943da89e893c1d38888522fb6eb4ce94c299db9e52 |
| 20 | latest-five-ui-1788898145180/runtime/app_data/database/green-circle.db | 22,605,824 | .db | 审计快照 latest-five-ui-1788898145180 | SQLite数据库快照/sidecar | 27aed03b8d4d1a45f3d12e1e43c5da78b0cdbd43919bf5717994c40115caaca0 |
| 21 | comparison-filters-1788934781379/runtime/app_data/database/green-circle.db | 22,597,632 | .db | 审计快照 comparison-filters-1788934781379 | SQLite数据库快照/sidecar | 011d5586cfbf20c102d7686d122039f46cf27ce6997daad94c62819bdf42b071 |
| 22 | comparison-filters-1788934926289/runtime/app_data/database/green-circle.db | 22,597,632 | .db | 审计快照 comparison-filters-1788934926289 | SQLite数据库快照/sidecar | 011d5586cfbf20c102d7686d122039f46cf27ce6997daad94c62819bdf42b071 |
| 23 | comparison-filters-1788935092846/runtime/app_data/database/green-circle.db | 22,597,632 | .db | 审计快照 comparison-filters-1788935092846 | SQLite数据库快照/sidecar | 011d5586cfbf20c102d7686d122039f46cf27ce6997daad94c62819bdf42b071 |
| 24 | latest-five-ui-1788897486107/runtime/app_data/database/green-circle.db | 22,597,632 | .db | 审计快照 latest-five-ui-1788897486107 | SQLite数据库快照/sidecar | cb7f9cc99bfa0a796c61a2047a8af875331833d07445775052f2b5ff4ac098d9 |
| 25 | ui-refinement/archive-1788582522079/runtime/app_data/database/green-circle.db | 22,597,632 | .db | 审计快照 ui-refinement | SQLite数据库快照/sidecar | f5b66f67e1ccc06d255c3c068003ccec71dcf214ddf18071cdd463083203f9c6 |
| 26 | ui-refinement/archive-1788582640587/runtime/app_data/database/green-circle.db | 22,597,632 | .db | 审计快照 ui-refinement | SQLite数据库快照/sidecar | f5b66f67e1ccc06d255c3c068003ccec71dcf214ddf18071cdd463083203f9c6 |
| 27 | ui-refinement/archive-1788582670946/runtime/app_data/database/green-circle.db | 22,597,632 | .db | 审计快照 ui-refinement | SQLite数据库快照/sidecar | f5b66f67e1ccc06d255c3c068003ccec71dcf214ddf18071cdd463083203f9c6 |
| 28 | ui-refinement/archive-1788582784585/runtime/app_data/database/green-circle.db | 22,597,632 | .db | 审计快照 ui-refinement | SQLite数据库快照/sidecar | f5b66f67e1ccc06d255c3c068003ccec71dcf214ddf18071cdd463083203f9c6 |
| 29 | ui-refinement/archive-1788583007718/runtime/app_data/database/green-circle.db | 22,597,632 | .db | 审计快照 ui-refinement | SQLite数据库快照/sidecar | f5b66f67e1ccc06d255c3c068003ccec71dcf214ddf18071cdd463083203f9c6 |
| 30 | ui-refinement/archive-1788612416653/runtime/app_data/database/green-circle.db | 22,597,632 | .db | 审计快照 ui-refinement | SQLite数据库快照/sidecar | f5b66f67e1ccc06d255c3c068003ccec71dcf214ddf18071cdd463083203f9c6 |
| 31 | ui-refinement/archive-1788612522115/runtime/app_data/database/green-circle.db | 22,597,632 | .db | 审计快照 ui-refinement | SQLite数据库快照/sidecar | f5b66f67e1ccc06d255c3c068003ccec71dcf214ddf18071cdd463083203f9c6 |
| 32 | ui-refinement/archive-1788613469926/runtime/app_data/database/green-circle.db | 22,597,632 | .db | 审计快照 ui-refinement | SQLite数据库快照/sidecar | f5b66f67e1ccc06d255c3c068003ccec71dcf214ddf18071cdd463083203f9c6 |
| 33 | ui-refinement/archive-1788613644966/runtime/app_data/database/green-circle.db | 22,597,632 | .db | 审计快照 ui-refinement | SQLite数据库快照/sidecar | f5b66f67e1ccc06d255c3c068003ccec71dcf214ddf18071cdd463083203f9c6 |
| 34 | ui-refinement/archive-1788613862042/runtime/app_data/database/green-circle.db | 22,597,632 | .db | 审计快照 ui-refinement | SQLite数据库快照/sidecar | f5b66f67e1ccc06d255c3c068003ccec71dcf214ddf18071cdd463083203f9c6 |
| 35 | ui-refinement/growth-1788648247045/runtime/app_data/database/green-circle.db | 22,597,632 | .db | 审计快照 ui-refinement | SQLite数据库快照/sidecar | f5b66f67e1ccc06d255c3c068003ccec71dcf214ddf18071cdd463083203f9c6 |
| 36 | ui-refinement/growth-1788648389392/runtime/app_data/database/green-circle.db | 22,597,632 | .db | 审计快照 ui-refinement | SQLite数据库快照/sidecar | 64a976e76c56afb9e874d611565a771451d8c5b0887bd121f6856163a3bfcba8 |
| 37 | ui-refinement/growth-1788648464383/runtime/app_data/database/green-circle.db | 22,597,632 | .db | 审计快照 ui-refinement | SQLite数据库快照/sidecar | 64a976e76c56afb9e874d611565a771451d8c5b0887bd121f6856163a3bfcba8 |
| 38 | ui-refinement/growth-1788648552588/runtime/app_data/database/green-circle.db | 22,597,632 | .db | 审计快照 ui-refinement | SQLite数据库快照/sidecar | f5b66f67e1ccc06d255c3c068003ccec71dcf214ddf18071cdd463083203f9c6 |
| 39 | ui-refinement/growth-1788842238216/runtime/app_data/database/green-circle.db | 22,597,632 | .db | 审计快照 ui-refinement | SQLite数据库快照/sidecar | f5b66f67e1ccc06d255c3c068003ccec71dcf214ddf18071cdd463083203f9c6 |
| 40 | ui-refinement/growth-1788842364038/runtime/app_data/database/green-circle.db | 22,597,632 | .db | 审计快照 ui-refinement | SQLite数据库快照/sidecar | f5b66f67e1ccc06d255c3c068003ccec71dcf214ddf18071cdd463083203f9c6 |
| 41 | ui-refinement/growth-1788860822312/runtime/app_data/database/green-circle.db | 22,597,632 | .db | 审计快照 ui-refinement | SQLite数据库快照/sidecar | f5b66f67e1ccc06d255c3c068003ccec71dcf214ddf18071cdd463083203f9c6 |
| 42 | ui-refinement/growth-1788860908150/runtime/app_data/database/green-circle.db | 22,597,632 | .db | 审计快照 ui-refinement | SQLite数据库快照/sidecar | f5b66f67e1ccc06d255c3c068003ccec71dcf214ddf18071cdd463083203f9c6 |
| 43 | ui-refinement/growth-1788860963892/runtime/app_data/database/green-circle.db | 22,597,632 | .db | 审计快照 ui-refinement | SQLite数据库快照/sidecar | f5b66f67e1ccc06d255c3c068003ccec71dcf214ddf18071cdd463083203f9c6 |
| 44 | ui-refinement/hero-1788844098063/runtime/app_data/database/green-circle.db | 22,597,632 | .db | 审计快照 ui-refinement | SQLite数据库快照/sidecar | f5b66f67e1ccc06d255c3c068003ccec71dcf214ddf18071cdd463083203f9c6 |
| 45 | ui-refinement/hero-1788860766200/runtime/app_data/database/green-circle.db | 22,597,632 | .db | 审计快照 ui-refinement | SQLite数据库快照/sidecar | f5b66f67e1ccc06d255c3c068003ccec71dcf214ddf18071cdd463083203f9c6 |
| 46 | ui-refinement/review-1788562214109/runtime/app_data/database/green-circle.db | 22,597,632 | .db | 审计快照 ui-refinement | SQLite数据库快照/sidecar | f5b66f67e1ccc06d255c3c068003ccec71dcf214ddf18071cdd463083203f9c6 |
| 47 | ui-refinement/review-1788562439508/runtime/app_data/database/green-circle.db | 22,597,632 | .db | 审计快照 ui-refinement | SQLite数据库快照/sidecar | f5b66f67e1ccc06d255c3c068003ccec71dcf214ddf18071cdd463083203f9c6 |
| 48 | ui-refinement/review-1788562630262/runtime/app_data/database/green-circle.db | 22,597,632 | .db | 审计快照 ui-refinement | SQLite数据库快照/sidecar | f5b66f67e1ccc06d255c3c068003ccec71dcf214ddf18071cdd463083203f9c6 |
| 49 | ui-refinement/review-1788562656419/runtime/app_data/database/green-circle.db | 22,597,632 | .db | 审计快照 ui-refinement | SQLite数据库快照/sidecar | f5b66f67e1ccc06d255c3c068003ccec71dcf214ddf18071cdd463083203f9c6 |
| 50 | ui-refinement/review-1788562789820/runtime/app_data/database/green-circle.db | 22,597,632 | .db | 审计快照 ui-refinement | SQLite数据库快照/sidecar | f5b66f67e1ccc06d255c3c068003ccec71dcf214ddf18071cdd463083203f9c6 |

## 理论清理估算（不执行）

| 情景 | 估算空间 | 假设/风险 |
| --- | --- | --- |
| 保守 | 388,616,894 B (0.389 GB) | 每版留一个ZIP、留全部解压版和数据；仅移除已哈希相同的v1.0.21 ZIP别名与完全可重组的分片。确认没有不同分享链接/续传用途。 |
| 中等 | 877,028,082 B (0.877 GB) | 保留每版一个ZIP和全部历史数据；假设可从v1.0.21 ZIP恢复其488,411,188 B解压目录。逐文件SHA未验证。 |
| 激进（只算发行物） | 1,249,344,409 B (1.249 GB) | 仅保留v1.0.22 ZIP及解压版，保留历史数据；旧版外发状态未知，不是安全删除结论。 |

按“只留最新数据”删除历史快照无法安全估算：多轮快照混有唯一DB、raw、facts、before与formal-backup。文件级哈希去重理论值必须保留原路径/版本映射，直接去重会破坏审计语义。

## 未知与限制
- v1.0.20/21/22名字表明正式发布候选；v1.0.21说明声称分享包。是否仍需给朋友重发须用户确认。
- 仅凭目录名、文件时间、哈希和ZIP目录判断用途；未读取项目源码验证可重建，未检查外部 Git/分享链接。ZIP内容只查看元数据，无解压。
- 所有清理空间只是情景估算，本轮未执行任何清理。

## 版本快照相对路径与目录指纹对照

只对七个最大地图/审计历史根按相对路径、文件大小与SHA-256复核；共读取 12,466,610,948 字节。共同文件是同路径、同长度、同哈希；覆盖率按较小根目录总字节计算。完全相同的子目录树会保留目录名结构。

| 根目录A | 根目录B | 同路径同SHA文件/较小文件数 | 共同字节 | 较小树覆盖率 |
|---|---|---:|---:|---:|
| common-fact-contexts-48 | monster-release-47 | 6657/6878 | 1,353,879,369 | 76.0% |
| mammoth-damage-49 | common-fact-contexts-48 | 6657/6878 | 1,250,961,154 | 70.1% |
| mammoth-damage-49 | monster-release-47 | 6572/6878 | 1,173,762,293 | 65.9% |
| monster-release-47 | monster-rules-46 | 5493/6878 | 952,280,260 | 54.7% |
| common-fact-contexts-48 | monster-rules-46 | 5478/6878 | 952,273,675 | 54.7% |
| verified-tower-damage-50 | common-fact-contexts-48 | 6317/6878 | 958,734,036 | 53.8% |
| verified-tower-damage-50 | mammoth-damage-49 | 6317/6878 | 958,734,036 | 53.7% |
| verified-tower-damage-50 | monster-release-47 | 6232/6878 | 881,535,175 | 49.5% |
| mammoth-damage-49 | monster-rules-46 | 5410/6878 | 772,952,923 | 44.4% |
| verified-tower-damage-50 | monster-rules-46 | 5212/6896 | 694,115,158 | 39.9% |
| v901-semantic-history-52 | history-v43-v882 | 3692/6887 | 420,699,257 | 25.1% |
| v901-semantic-history-52 | monster-rules-46 | 2506/6896 | 307,173,516 | 17.7% |
| v901-semantic-history-52 | monster-release-47 | 2489/6878 | 307,166,053 | 17.2% |
| v901-semantic-history-52 | common-fact-contexts-48 | 2489/6878 | 307,166,053 | 17.2% |
| v901-semantic-history-52 | mammoth-damage-49 | 2489/6878 | 307,166,053 | 17.2% |
| v901-semantic-history-52 | verified-tower-damage-50 | 2506/6896 | 307,173,516 | 17.2% |
| monster-rules-46 | history-v43-v882 | 1879/6887 | 213,989,919 | 12.7% |
| monster-release-47 | history-v43-v882 | 1862/6878 | 213,982,456 | 12.7% |
| mammoth-damage-49 | history-v43-v882 | 1862/6878 | 213,982,456 | 12.7% |
| common-fact-contexts-48 | history-v43-v882 | 1862/6878 | 213,982,456 | 12.7% |

完整相同的子目录树组数：739。最大的20组（每组列最多6个路径）：

| 单目录估算字节 | 相同目录路径 |
|---:|---|
| 10,889,413 | v901-semantic-history-52/formal-backup/7961faf2-4336-4922-8a3f-540e8a8e1e68/artifacts/raw<br>mammoth-damage-49/before/7961faf2-4336-4922-8a3f-540e8a8e1e68/artifacts/raw<br>history-v43-v882/formal-backup/7961faf2-4336-4922-8a3f-540e8a8e1e68/artifacts/raw<br>monster-rules-46/before/7961faf2-4336-4922-8a3f-540e8a8e1e68/artifacts/raw<br>verified-tower-damage-50/before/7961faf2-4336-4922-8a3f-540e8a8e1e68/artifacts/raw<br>monster-release-47/before/7961faf2-4336-4922-8a3f-540e8a8e1e68/artifacts/raw |
| 10,888,832 | monster-rules-46/before/017fa366-23ee-4d51-9cfd-d238667d3cf1/artifacts/raw<br>history-v43-v882/formal-backup/017fa366-23ee-4d51-9cfd-d238667d3cf1/artifacts/raw<br>common-fact-contexts-48/before/017fa366-23ee-4d51-9cfd-d238667d3cf1/artifacts/raw<br>v901-semantic-history-52/formal-backup/017fa366-23ee-4d51-9cfd-d238667d3cf1/artifacts/raw<br>verified-tower-damage-50/before/017fa366-23ee-4d51-9cfd-d238667d3cf1/artifacts/raw<br>mammoth-damage-49/before/017fa366-23ee-4d51-9cfd-d238667d3cf1/artifacts/raw |
| 10,884,763 | monster-rules-46/before/c302b47d-5734-4c55-997c-06a7efd5d3f9/artifacts/raw<br>history-v43-v882/formal-backup/c302b47d-5734-4c55-997c-06a7efd5d3f9/artifacts/raw<br>verified-tower-damage-50/before/c302b47d-5734-4c55-997c-06a7efd5d3f9/artifacts/raw<br>common-fact-contexts-48/before/c302b47d-5734-4c55-997c-06a7efd5d3f9/artifacts/raw<br>v901-semantic-history-52/formal-backup/c302b47d-5734-4c55-997c-06a7efd5d3f9/artifacts/raw<br>monster-release-47/before/c302b47d-5734-4c55-997c-06a7efd5d3f9/artifacts/raw |
| 10,884,700 | monster-rules-46/before/819987a4-bede-4d98-b56d-75c2f149c7f0/artifacts/raw<br>mammoth-damage-49/before/819987a4-bede-4d98-b56d-75c2f149c7f0/artifacts/raw<br>verified-tower-damage-50/before/819987a4-bede-4d98-b56d-75c2f149c7f0/artifacts/raw<br>common-fact-contexts-48/before/819987a4-bede-4d98-b56d-75c2f149c7f0/artifacts/raw<br>monster-release-47/before/819987a4-bede-4d98-b56d-75c2f149c7f0/artifacts/raw<br>history-v43-v882/formal-backup/819987a4-bede-4d98-b56d-75c2f149c7f0/artifacts/raw |
| 10,884,653 | verified-tower-damage-50/before/44034ea2-1d28-4bf0-9da3-549072827188/artifacts/raw<br>mammoth-damage-49/before/44034ea2-1d28-4bf0-9da3-549072827188/artifacts/raw<br>common-fact-contexts-48/before/44034ea2-1d28-4bf0-9da3-549072827188/artifacts/raw<br>monster-release-47/before/44034ea2-1d28-4bf0-9da3-549072827188/artifacts/raw<br>history-v43-v882/formal-backup/44034ea2-1d28-4bf0-9da3-549072827188/artifacts/raw<br>monster-rules-46/before/44034ea2-1d28-4bf0-9da3-549072827188/artifacts/raw |
| 10,884,636 | monster-release-47/before/5af54bd3-b387-4ed6-982d-5cc1d3e5d355/artifacts/raw<br>common-fact-contexts-48/before/5af54bd3-b387-4ed6-982d-5cc1d3e5d355/artifacts/raw<br>mammoth-damage-49/before/5af54bd3-b387-4ed6-982d-5cc1d3e5d355/artifacts/raw<br>verified-tower-damage-50/before/5af54bd3-b387-4ed6-982d-5cc1d3e5d355/artifacts/raw<br>v901-semantic-history-52/formal-backup/5af54bd3-b387-4ed6-982d-5cc1d3e5d355/artifacts/raw<br>history-v43-v882/formal-backup/5af54bd3-b387-4ed6-982d-5cc1d3e5d355/artifacts/raw |
| 10,884,607 | monster-rules-46/before/b01e5ffc-31bb-4574-aea1-57d2776b2275/artifacts/raw<br>mammoth-damage-49/before/b01e5ffc-31bb-4574-aea1-57d2776b2275/artifacts/raw<br>v901-semantic-history-52/formal-backup/b01e5ffc-31bb-4574-aea1-57d2776b2275/artifacts/raw<br>verified-tower-damage-50/before/b01e5ffc-31bb-4574-aea1-57d2776b2275/artifacts/raw<br>monster-release-47/before/b01e5ffc-31bb-4574-aea1-57d2776b2275/artifacts/raw<br>common-fact-contexts-48/before/b01e5ffc-31bb-4574-aea1-57d2776b2275/artifacts/raw |
| 10,884,601 | mammoth-damage-49/before/f7e1a768-b1c3-4223-aee6-56e1a5bf92b8/artifacts/raw<br>history-v43-v882/formal-backup/f7e1a768-b1c3-4223-aee6-56e1a5bf92b8/artifacts/raw<br>verified-tower-damage-50/before/f7e1a768-b1c3-4223-aee6-56e1a5bf92b8/artifacts/raw<br>monster-rules-46/before/f7e1a768-b1c3-4223-aee6-56e1a5bf92b8/artifacts/raw<br>common-fact-contexts-48/before/f7e1a768-b1c3-4223-aee6-56e1a5bf92b8/artifacts/raw<br>v901-semantic-history-52/formal-backup/f7e1a768-b1c3-4223-aee6-56e1a5bf92b8/artifacts/raw |
| 10,884,583 | verified-tower-damage-50/before/f209a262-4f72-4c9b-b7f4-75af2a9c8036/artifacts/raw<br>mammoth-damage-49/before/f209a262-4f72-4c9b-b7f4-75af2a9c8036/artifacts/raw<br>monster-release-47/before/f209a262-4f72-4c9b-b7f4-75af2a9c8036/artifacts/raw<br>common-fact-contexts-48/before/f209a262-4f72-4c9b-b7f4-75af2a9c8036/artifacts/raw<br>monster-rules-46/before/f209a262-4f72-4c9b-b7f4-75af2a9c8036/artifacts/raw<br>history-v43-v882/formal-backup/f209a262-4f72-4c9b-b7f4-75af2a9c8036/artifacts/raw |
| 10,884,542 | history-v43-v882/formal-backup/f8db1bb5-a01e-40f2-8011-caa3d08c56d4/artifacts/raw<br>monster-release-47/before/f8db1bb5-a01e-40f2-8011-caa3d08c56d4/artifacts/raw<br>monster-rules-46/before/f8db1bb5-a01e-40f2-8011-caa3d08c56d4/artifacts/raw<br>mammoth-damage-49/before/f8db1bb5-a01e-40f2-8011-caa3d08c56d4/artifacts/raw<br>v901-semantic-history-52/formal-backup/f8db1bb5-a01e-40f2-8011-caa3d08c56d4/artifacts/raw<br>verified-tower-damage-50/before/f8db1bb5-a01e-40f2-8011-caa3d08c56d4/artifacts/raw |
| 10,884,508 | monster-release-47/before/4b71b5ae-da9d-40d9-90ce-9452ca29eb35/artifacts/raw<br>verified-tower-damage-50/before/4b71b5ae-da9d-40d9-90ce-9452ca29eb35/artifacts/raw<br>v901-semantic-history-52/formal-backup/4b71b5ae-da9d-40d9-90ce-9452ca29eb35/artifacts/raw<br>common-fact-contexts-48/before/4b71b5ae-da9d-40d9-90ce-9452ca29eb35/artifacts/raw<br>monster-rules-46/before/4b71b5ae-da9d-40d9-90ce-9452ca29eb35/artifacts/raw<br>history-v43-v882/formal-backup/4b71b5ae-da9d-40d9-90ce-9452ca29eb35/artifacts/raw |
| 10,884,322 | history-v43-v882/formal-backup/fa24c4f3-aa5a-4225-bf0b-c194995732cf/artifacts/raw<br>common-fact-contexts-48/before/fa24c4f3-aa5a-4225-bf0b-c194995732cf/artifacts/raw<br>monster-release-47/before/fa24c4f3-aa5a-4225-bf0b-c194995732cf/artifacts/raw<br>mammoth-damage-49/before/fa24c4f3-aa5a-4225-bf0b-c194995732cf/artifacts/raw<br>v901-semantic-history-52/formal-backup/fa24c4f3-aa5a-4225-bf0b-c194995732cf/artifacts/raw<br>verified-tower-damage-50/before/fa24c4f3-aa5a-4225-bf0b-c194995732cf/artifacts/raw |
| 10,882,032 | monster-rules-46/before/d29d68a2-4248-4041-8c66-6a906e6b343f/artifacts/raw<br>v901-semantic-history-52/formal-backup/d29d68a2-4248-4041-8c66-6a906e6b343f/artifacts/raw<br>monster-release-47/before/d29d68a2-4248-4041-8c66-6a906e6b343f/artifacts/raw<br>verified-tower-damage-50/before/d29d68a2-4248-4041-8c66-6a906e6b343f/artifacts/raw<br>common-fact-contexts-48/before/d29d68a2-4248-4041-8c66-6a906e6b343f/artifacts/raw<br>mammoth-damage-49/before/d29d68a2-4248-4041-8c66-6a906e6b343f/artifacts/raw |
| 10,875,106 | verified-tower-damage-50/before/5c1106ee-7347-4d6e-9039-4995922bea10/artifacts/raw<br>monster-release-47/before/5c1106ee-7347-4d6e-9039-4995922bea10/artifacts/raw<br>monster-rules-46/before/5c1106ee-7347-4d6e-9039-4995922bea10/artifacts/raw<br>v901-semantic-history-52/formal-backup/5c1106ee-7347-4d6e-9039-4995922bea10/artifacts/raw<br>mammoth-damage-49/before/5c1106ee-7347-4d6e-9039-4995922bea10/artifacts/raw<br>history-v43-v882/formal-backup/5c1106ee-7347-4d6e-9039-4995922bea10/artifacts/raw |
| 10,872,141 | v901-semantic-history-52/formal-backup/847a516b-74db-4e06-aa1b-33840baf5ba7/artifacts/raw<br>monster-release-47/before/847a516b-74db-4e06-aa1b-33840baf5ba7/artifacts/raw<br>verified-tower-damage-50/before/847a516b-74db-4e06-aa1b-33840baf5ba7/artifacts/raw<br>history-v43-v882/formal-backup/847a516b-74db-4e06-aa1b-33840baf5ba7/artifacts/raw<br>common-fact-contexts-48/before/847a516b-74db-4e06-aa1b-33840baf5ba7/artifacts/raw<br>mammoth-damage-49/before/847a516b-74db-4e06-aa1b-33840baf5ba7/artifacts/raw |
| 10,734,765 | verified-tower-damage-50/before/a8b28dcf-8d49-4986-bc8d-5fb002209a40/artifacts/raw<br>history-v43-v882/formal-backup/a8b28dcf-8d49-4986-bc8d-5fb002209a40/artifacts/raw<br>v901-semantic-history-52/formal-backup/a8b28dcf-8d49-4986-bc8d-5fb002209a40/artifacts/raw<br>monster-release-47/before/a8b28dcf-8d49-4986-bc8d-5fb002209a40/artifacts/raw<br>monster-rules-46/before/a8b28dcf-8d49-4986-bc8d-5fb002209a40/artifacts/raw<br>common-fact-contexts-48/before/a8b28dcf-8d49-4986-bc8d-5fb002209a40/artifacts/raw |
| 10,730,711 | monster-release-47/before/b47f4674-19ce-44df-9579-f77b41bcd284/artifacts/raw<br>mammoth-damage-49/before/b47f4674-19ce-44df-9579-f77b41bcd284/artifacts/raw<br>verified-tower-damage-50/before/b47f4674-19ce-44df-9579-f77b41bcd284/artifacts/raw<br>common-fact-contexts-48/before/b47f4674-19ce-44df-9579-f77b41bcd284/artifacts/raw<br>v901-semantic-history-52/formal-backup/b47f4674-19ce-44df-9579-f77b41bcd284/artifacts/raw<br>history-v43-v882/formal-backup/b47f4674-19ce-44df-9579-f77b41bcd284/artifacts/raw |
| 12,684,942 | common-fact-contexts-48/before/7961faf2-4336-4922-8a3f-540e8a8e1e68/artifacts/player_profiles<br>monster-rules-46/before/7961faf2-4336-4922-8a3f-540e8a8e1e68/artifacts/player_profiles<br>mammoth-damage-49/before/7961faf2-4336-4922-8a3f-540e8a8e1e68/artifacts/player_profiles<br>monster-release-47/before/7961faf2-4336-4922-8a3f-540e8a8e1e68/artifacts/player_profiles<br>common-fact-contexts-48/7961faf2-4336-4922-8a3f-540e8a8e1e68/artifacts/player_profiles<br>monster-rules-46/7961faf2-4336-4922-8a3f-540e8a8e1e68/artifacts/player_profiles |
| 12,684,942 | monster-release-47/before/017fa366-23ee-4d51-9cfd-d238667d3cf1/artifacts/player_profiles<br>mammoth-damage-49/before/017fa366-23ee-4d51-9cfd-d238667d3cf1/artifacts/player_profiles<br>monster-rules-46/before/017fa366-23ee-4d51-9cfd-d238667d3cf1/artifacts/player_profiles<br>common-fact-contexts-48/before/017fa366-23ee-4d51-9cfd-d238667d3cf1/artifacts/player_profiles<br>common-fact-contexts-48/017fa366-23ee-4d51-9cfd-d238667d3cf1/artifacts/player_profiles<br>monster-release-47/017fa366-23ee-4d51-9cfd-d238667d3cf1/artifacts/player_profiles |
| 12,678,089 | monster-release-47/before/5af54bd3-b387-4ed6-982d-5cc1d3e5d355/artifacts/player_profiles<br>common-fact-contexts-48/before/5af54bd3-b387-4ed6-982d-5cc1d3e5d355/artifacts/player_profiles<br>mammoth-damage-49/before/5af54bd3-b387-4ed6-982d-5cc1d3e5d355/artifacts/player_profiles<br>monster-rules-46/before/5af54bd3-b387-4ed6-982d-5cc1d3e5d355/artifacts/player_profiles<br>common-fact-contexts-48/5af54bd3-b387-4ed6-982d-5cc1d3e5d355/artifacts/player_profiles<br>monster-release-47/5af54bd3-b387-4ed6-982d-5cc1d3e5d355/artifacts/player_profiles |
