# 项目目录清理盘点

- 盘点日期：2026-09-29
- 项目根目录：`C:\Users\wuhu~\Documents\绿色循环圈小工具`
- 统计口径：文件逻辑长度总和（非 NTFS 实际分配空间）；扫描含隐藏/忽略项、`.git`、`.packaging`、`node_modules`，不读取文件内容，不跟进 ReparsePoint。
- 首次扫描：100,792 个文件、10,395 个目录、21,776,385,322 字节；遍历 111,187 项；ReparsePoint 跳过 0，扫描错误 0。
- 批次完成、报告写入前：99,173 个文件、9,873 个目录、21,483,997,935 字节；遍历 109,046 项；ReparsePoint 跳过 0，扫描错误 0。
- 最终汇总包含两份本报告文件。

## 清理前后汇总

| 状态 | 逻辑字节 | 文件数 | 目录数 |
|---|---:|---:|---:|
| 清理前 | 21,776,385,322 | 100,792 | 10,395 |
| 清理后（含报告） | 21,483,984,254 | 99,173 | 9,873 |

清理批次从原有项目内容中移除了 292,387,387 字节（约 278.8 MiB）。最终全树扫描较首次盘点少 292,401,068 字节，差额来自两份报告增加的 18,643 字节和清理期间 `app_data` 目录减少的 32,324 字节。

清理前 `app_data` 为 6,556 个文件、1,646,547,530 字节；最终快照为 6,554 个文件、1,646,515,206 字节。清理命令没有将 `app_data` 设为目标。期间 `app_data/logs/comparison.jsonl` 于 2026-09-29 01:17:24（北京时间）写入了一条完成记录；两份减少文件的具体路径未在首次盘点中单独留档，原因尚未确认。

## 分类结果

| 分类 | 范围与处理 |
|---|---|
| 必须保留 | `app_data/maps`、`app_data/database`、`app_data/backups`、地图源与版本资料、解析/对比/审计证据、`.packaging` 发布包与备份、`.git`、源代码、官方主题素材、正式报告引用截图、主 `node_modules`。本次均未作为删除目标。 |
| 安全删除 | `tmp` 下 Chromium 纯缓存目录；经 SHA-256 确认且无正式文档引用的 4 张重复构造截图。 |
| 可重建但可选 | `dist` 属于构建产物。构建脚本清理并重建 `dist/renderer`；完成后仍为 180 个文件、34,841,116 字节，净回收为 0。 |
| 未知/复核 | `tmp` 中剩余 71,551,991 字节的 30 组浏览器配置，含历史、会话、崩溃记录和预览图；未删除。唯一截图、旧发布/审计副本也保留。 |

主依赖目录外的嵌套 `node_modules`（含 `scripts/assets/growth-model-cards/node_modules`）未删；构造输出没有按名称或扩展名批量删除。

## 清理前 Top 30 目录

| 排名 | 逻辑字节 | 文件数 | 目录数 | 路径 |
|---:|---:|---:|---:|---|
| 1 | 18,445,503,263 | 65,348 | 5,724 | `.packaging` |
| 2 | 1,907,935,090 | 7,313 | 562 | `.packaging/v901-semantic-history-52` |
| 3 | 1,787,771,155 | 6,896 | 512 | `.packaging/verified-tower-damage-50` |
| 4 | 1,786,663,202 | 6,878 | 512 | `.packaging/mammoth-damage-49` |
| 5 | 1,783,492,461 | 6,878 | 512 | `.packaging/common-fact-contexts-48` |
| 6 | 1,780,991,219 | 6,878 | 512 | `.packaging/monster-release-47` |
| 7 | 1,754,689,470 | 1,045 | 60 | `.packaging/release` |
| 8 | 1,740,338,420 | 6,896 | 512 | `.packaging/monster-rules-46` |
| 9 | 1,679,419,401 | 6,887 | 513 | `.packaging/history-v43-v882` |
| 10 | 1,646,515,206 | 6,554 | 598 | `app_data` |
| 11 | 1,006,500,620 | 3,762 | 331 | `app_data/maps` |
| 12 | 944,705,426 | 3,646 | 273 | `.packaging/v901-semantic-history-52/formal-backup` |
| 13 | 893,668,436 | 3,439 | 256 | `.packaging/verified-tower-damage-50/before` |
| 14 | 892,994,766 | 3,439 | 256 | `.packaging/mammoth-damage-49/before` |
| 15 | 890,497,661 | 3,439 | 256 | `.packaging/common-fact-contexts-48/before` |
| 16 | 890,493,558 | 3,439 | 256 | `.packaging/monster-release-47/before` |
| 17 | 849,829,156 | 3,439 | 256 | `.packaging/monster-rules-46/before` |
| 18 | 828,049,939 | 3,439 | 256 | `.packaging/history-v43-v882/formal-backup` |
| 19 | 773,795,111 | 1,470 | 704 | `.packaging/ui-refinement` |
| 20 | 639,141,983 | 3,245 | 243 | `.packaging/mechanism-closeout-p42` |
| 21 | 617,451,046 | 3,236 | 241 | `.packaging/mechanism-closeout-p42/formal-backup` |
| 22 | 612,491,107 | 2,770 | 257 | `app_data/backups` |
| 23 | 542,720,055 | 13,132 | 870 | `node_modules` |
| 24 | 513,467,428 | 2,036 | 152 | `.packaging/latest-five-supplement-verified-20260909` |
| 25 | 509,052,482 | 1,730 | 128 | `.packaging/v901-root-cause` |
| 26 | 497,777,035 | 532 | 30 | `.packaging/release/无聊的小工具-v1.0.22-Windows-x64` |
| 27 | 488,411,188 | 505 | 29 | `.packaging/release/无聊的小工具-v1.0.21-Windows-x64` |
| 28 | 409,410,701 | 1,629 | 122 | `.packaging/data-completion-2026-09-11` |
| 29 | 392,821,834 | 845 | 116 | `docs` |
| 30 | 365,220,884 | 85 | 4 | `node_modules/electron` |

## 清理后 Top 30 目录

| 排名 | 逻辑字节 | 文件数 | 目录数 | 路径 |
|---:|---:|---:|---:|---|
| 1 | 18,445,503,263 | 65,348 | 5,724 | `.packaging` |
| 2 | 1,907,935,090 | 7,313 | 562 | `.packaging/v901-semantic-history-52` |
| 3 | 1,787,771,155 | 6,896 | 512 | `.packaging/verified-tower-damage-50` |
| 4 | 1,786,663,202 | 6,878 | 512 | `.packaging/mammoth-damage-49` |
| 5 | 1,783,492,461 | 6,878 | 512 | `.packaging/common-fact-contexts-48` |
| 6 | 1,780,991,219 | 6,878 | 512 | `.packaging/monster-release-47` |
| 7 | 1,754,689,470 | 1,045 | 60 | `.packaging/release` |
| 8 | 1,740,338,420 | 6,896 | 512 | `.packaging/monster-rules-46` |
| 9 | 1,679,419,401 | 6,887 | 513 | `.packaging/history-v43-v882` |
| 10 | 1,646,547,530 | 6,556 | 598 | `app_data` |
| 11 | 1,006,500,620 | 3,762 | 331 | `app_data/maps` |
| 12 | 944,705,426 | 3,646 | 273 | `.packaging/v901-semantic-history-52/formal-backup` |
| 13 | 893,668,436 | 3,439 | 256 | `.packaging/verified-tower-damage-50/before` |
| 14 | 892,994,766 | 3,439 | 256 | `.packaging/mammoth-damage-49/before` |
| 15 | 890,497,661 | 3,439 | 256 | `.packaging/common-fact-contexts-48/before` |
| 16 | 890,493,558 | 3,439 | 256 | `.packaging/monster-release-47/before` |
| 17 | 849,829,156 | 3,439 | 256 | `.packaging/monster-rules-46/before` |
| 18 | 828,049,939 | 3,439 | 256 | `.packaging/history-v43-v882/formal-backup` |
| 19 | 773,795,111 | 1,470 | 704 | `.packaging/ui-refinement` |
| 20 | 639,141,983 | 3,245 | 243 | `.packaging/mechanism-closeout-p42` |
| 21 | 617,451,046 | 3,236 | 241 | `.packaging/mechanism-closeout-p42/formal-backup` |
| 22 | 612,491,107 | 2,770 | 257 | `app_data/backups` |
| 23 | 542,720,055 | 13,132 | 870 | `node_modules` |
| 24 | 513,467,428 | 2,036 | 152 | `.packaging/latest-five-supplement-verified-20260909` |
| 25 | 509,052,482 | 1,730 | 128 | `.packaging/v901-root-cause` |
| 26 | 497,777,035 | 532 | 30 | `.packaging/release/无聊的小工具-v1.0.22-Windows-x64` |
| 27 | 488,411,188 | 505 | 29 | `.packaging/release/无聊的小工具-v1.0.21-Windows-x64` |
| 28 | 409,410,701 | 1,629 | 122 | `.packaging/data-completion-2026-09-11` |
| 29 | 390,595,677 | 843 | 116 | `docs` |
| 30 | 365,220,884 | 85 | 4 | `node_modules/electron` |

## 清理后 Top 50 文件

| 排名 | 逻辑字节 | 路径 |
|---:|---:|---|
| 1 | 225,448,960 | `.packaging/release/无聊的小工具-v1.0.22-Windows-x64/无聊的小工具.exe` |
| 2 | 225,448,960 | `.packaging/release/无聊的小工具-v1.0.21-Windows-x64/无聊的小工具.exe` |
| 3 | 225,448,960 | `node_modules/electron/dist/electron.exe` |
| 4 | 201,876,020 | `.packaging/release/无聊的小工具-v1.0.22-Windows-x64.zip` |
| 5 | 194,308,447 | `.packaging/release/无聊的小工具-v1.0.21-Windows-x64.zip` |
| 6 | 194,308,447 | `.packaging/release/green-circle-map-data-tool-v1.0.21-Windows-x64.zip` |
| 7 | 178,007,880 | `.packaging/release/无聊的小工具-v1.0.20-Windows-x64.zip` |
| 8 | 98,623,881 | `docs/audits/v901-identity-root-cause/before-report.json` |
| 9 | 25,616,896 | `node_modules/electron/dist/dxcompiler.dll` |
| 10 | 25,616,896 | `.packaging/release/无聊的小工具-v1.0.21-Windows-x64/dxcompiler.dll` |
| 11 | 25,616,896 | `.packaging/release/无聊的小工具-v1.0.22-Windows-x64/dxcompiler.dll` |
| 12 | 24,520,544 | `node_modules/@typescript/typescript-win32-x64/lib/tsc.exe` |
| 13 | 24,145,920 | `app_data/database/green-circle.db` |
| 14 | 24,018,944 | `.packaging/v901-semantic-history-52/staged.db` |
| 15 | 23,076,864 | `.packaging/v901-root-cause/comparison.db` |
| 16 | 22,937,600 | `.packaging/release/无聊的小工具-v1.0.22-Windows-x64/resources/seed-app-data/database/green-circle.db` |
| 17 | 22,888,448 | `.packaging/release/无聊的小工具-v1.0.21-Windows-x64/resources/seed-app-data/database/green-circle.db` |
| 18 | 22,880,256 | `.packaging/latest-five-supplement-final-20260908/staged.db` |
| 19 | 22,880,256 | `.packaging/audits/v881-v882.db` |
| 20 | 22,880,256 | `.packaging/history-v43-v882/staged.db` |
| 21 | 22,880,256 | `.packaging/latest-five-supplement-verified-20260909/staged.db` |
| 22 | 22,605,824 | `.packaging/latest-five-ui-1788897540019/runtime/app_data/database/green-circle.db` |
| 23 | 22,605,824 | `.packaging/latest-five-ui-1788897585817/runtime/app_data/database/green-circle.db` |
| 24 | 22,605,824 | `.packaging/latest-five-ui-1788897625524/runtime/app_data/database/green-circle.db` |
| 25 | 22,605,824 | `.packaging/latest-five-ui-1788898145180/runtime/app_data/database/green-circle.db` |
| 26 | 22,597,632 | `.packaging/ui-refinement/review-1788562630262/runtime/app_data/database/green-circle.db` |
| 27 | 22,597,632 | `.packaging/ui-refinement/growth-1788648552588/runtime/app_data/database/green-circle.db` |
| 28 | 22,597,632 | `.packaging/ui-refinement/growth-1788648464383/runtime/app_data/database/green-circle.db` |
| 29 | 22,597,632 | `.packaging/ui-refinement/review-1788562214109/runtime/app_data/database/green-circle.db` |
| 30 | 22,597,632 | `.packaging/ui-refinement/archive-1788612522115/runtime/app_data/database/green-circle.db` |
| 31 | 22,597,632 | `.packaging/ui-refinement/archive-1788582640587/runtime/app_data/database/green-circle.db` |
| 32 | 22,597,632 | `.packaging/ui-refinement/review-1788562789820/runtime/app_data/database/green-circle.db` |
| 33 | 22,597,632 | `.packaging/ui-refinement/archive-1788582670946/runtime/app_data/database/green-circle.db` |
| 34 | 22,597,632 | `.packaging/ui-refinement/review-1788562439508/runtime/app_data/database/green-circle.db` |
| 35 | 22,597,632 | `.packaging/ui-refinement/archive-1788613469926/runtime/app_data/database/green-circle.db` |
| 36 | 22,597,632 | `.packaging/ui-refinement/hero-1788844098063/runtime/app_data/database/green-circle.db` |
| 37 | 22,597,632 | `.packaging/ui-refinement/archive-1788613644966/runtime/app_data/database/green-circle.db` |
| 38 | 22,597,632 | `.packaging/ui-refinement/growth-1788648247045/runtime/app_data/database/green-circle.db` |
| 39 | 22,597,632 | `.packaging/ui-refinement/archive-1788582522079/runtime/app_data/database/green-circle.db` |
| 40 | 22,597,632 | `.packaging/ui-refinement/growth-1788648389392/runtime/app_data/database/green-circle.db` |
| 41 | 22,597,632 | `.packaging/latest-five-ui-1788897486107/runtime/app_data/database/green-circle.db` |
| 42 | 22,597,632 | `.packaging/ui-refinement/growth-1788860822312/runtime/app_data/database/green-circle.db` |
| 43 | 22,597,632 | `.packaging/ui-refinement/growth-1788842238216/runtime/app_data/database/green-circle.db` |
| 44 | 22,597,632 | `.packaging/comparison-filters-1788934781379/runtime/app_data/database/green-circle.db` |
| 45 | 22,597,632 | `.packaging/ui-refinement/archive-1788613862042/runtime/app_data/database/green-circle.db` |
| 46 | 22,597,632 | `.packaging/comparison-filters-1788934926289/runtime/app_data/database/green-circle.db` |
| 47 | 22,597,632 | `.packaging/ui-refinement/review-1788562656419/runtime/app_data/database/green-circle.db` |
| 48 | 22,597,632 | `.packaging/ui-refinement/archive-1788583007718/runtime/app_data/database/green-circle.db` |
| 49 | 22,597,632 | `.packaging/ui-refinement/hero-1788860766200/runtime/app_data/database/green-circle.db` |
| 50 | 22,597,632 | `.packaging/ui-refinement/archive-1788612416653/runtime/app_data/database/green-circle.db` |

## 批次记录

| 批次 | 删除内容 | 文件 | 目录 | 回收逻辑字节 |
|---|---|---:|---:|---:|
| 1 | 30 组浏览器配置中的 275 个纯缓存目录；递归包含 247 个缓存子目录 | 1,615 | 522 | 290,142,587 |
| 2 | 旧 renderer 产物由项目构建流程原位重建 | 0 净删除 | 0 净删除 | 0 净回收 |
| 3 | SHA-256 重复且无正式文档引用的构造截图 | 4 | 0 | 2,244,800 |
| 合计 |  | 1,619 | 522 | 292,387,387 |

清理批次、验证和保留项说明见 [项目目录清理报告](project-cleanup-report.md)。
