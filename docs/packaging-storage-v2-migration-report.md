# `.packaging` 存储治理 V2 迁移报告

执行日期：2026-09-29（Asia/Shanghai）

## 结果摘要

- `.packaging` 从上一轮报告中的 **15,879,828,734 字节**降至 **3,024,187,590 字节**，实测减少 **12,855,641,144 字节（12.856 GB）**。
- 按现有项目清理报告、Phase 1 和 Phase 2 的已记录变动重构，V2 迁移前项目总量约 **18,918,244,189 字节（18.918 GB）**。迁移后项目复点为 **6,069,079,645 字节（6.069 GB）**；根目录基线是由历史检查点重构，不是本轮开始时对全项目即时扫描。项目净减少约 **12,849,164,544 字节（12.849 GB）**。
- 已把 14 棵历史快照转入 CAS，共 **7,844 个对象、14 个 snapshot、4 个 milestone**。14 棵原 expanded tree 均在逐文件恢复比较通过后退役。
- CAS 描述的原始逻辑内容为 **15,024,494,575 字节**；去除跨快照重复后的唯一逻辑内容为 **4,693,714,841 字节**；CAS payload 实占 **2,141,737,174 字节**。
- SHA 去重节省 **10,330,779,734 字节**；gzip 相对唯一未压缩 payload 额外节省 **2,551,977,667 字节**。两项均是 CAS 内容层面的节省统计；实际 `.packaging` 净释放量以首条实测值为准。
- GC 报告 **0 个 orphan object、0 字节**，`gc --apply` 未删除对象。

## 体积口径

| 项目 | 字节 | 十进制 GB |
|---|---:|---:|
| 项目清理报告记录的历史项目总量 | 21,483,984,254 | 21.484 |
| V2 迁移前项目总量（由历史记录重构） | 18,918,244,189 | 18.918 |
| V2 迁移后项目总量（文件长度复点） | 6,069,079,645 | 6.069 |
| V2 迁移前 `.packaging`（Phase 2 报告） | 15,879,828,734 | 15.880 |
| V2 迁移后 `.packaging`（文件长度复点） | 3,024,187,590 | 3.024 |
| `.packaging` 本轮实测净减少 | 12,855,641,144 | 12.856 |

项目迁移前重构口径：`21,483,984,254 - 2,572,469,696（Phase 1 实际减少）+ 6,729,631（Phase 2 增量）= 18,918,244,189` 字节。根目录复点统计的是可枚举的普通文件逻辑长度；它不是对盘上分配簇的测量。新建工具、测试、文档和构建产物计入当前总量。

## 新存储统计

| 指标 | 结果 |
|---|---:|
| 对象数 | 7,844 |
| Snapshot 数 | 14 |
| Milestone 数 | 4 |
| Snapshot 原始逻辑字节 | 15,024,494,575 |
| 唯一逻辑内容字节 | 4,693,714,841 |
| CAS payload 实际字节 | 2,141,737,174 |
| SHA 去重节省 | 10,330,779,734 |
| 压缩额外节省 | 2,551,977,667 |
| 使用压缩的文件引用 | 55,884 |
| Orphan object / bytes | 0 / 0 |

压缩采用 Python 标准库 gzip，只用于达到收益门槛的文本内容；已压缩媒体、压缩包和数据库等未做无意义二次压缩。内容以 SHA-256 寻址。manifest 保留各阶段独立的相对路径、原始长度、SHA、blob 地址及压缩状态。

## 已迁移并退役的 expanded trees

下列目录各自都有 `.packaging/snapshots/<snapshot-id>/manifest.json` 和 metadata；表中为迁移前原树逻辑字节数。每棵原树都是先 CAS 写入、verify、恢复到 work、按路径和 SHA 完整比较，再删除原树。

| Snapshot / 原目录名 | 原树字节 |
|---|---:|
| `history-v43-v882` | 1,679,419,401 |
| `common-fact-contexts-48` | 1,783,492,461 |
| `v901-semantic-history-52` | 1,907,935,090 |
| `mechanism-closeout-p42` | 639,141,983 |
| `latest-five-supplement-verified-20260909` | 513,467,428 |
| `verified-tower-damage-50` | 1,787,771,155 |
| `mammoth-damage-49` | 1,786,663,202 |
| `monster-release-47` | 1,780,991,219 |
| `monster-rules-46` | 1,740,338,420 |
| `v901-root-cause` | 509,085,250 |
| `data-completion-2026-09-11` | 409,410,701 |
| `latest-five-supplement-final-20260908` | 268,476,130 |
| `completeness-fix` | 163,323,668 |
| `target-field-v901` | 54,978,467 |
| **合计** | **15,024,494,575** |

`v901-root-cause` 首次移除时遇到一个只读 `.w3x` 文件，留下的唯一剩余项与 manifest 完全匹配。恢复树完整性再次验证后，`resume-retire` 仅清除该文件的只读属性并完成该目录退役；未改 ACL 或内容。其余 13 棵目录按迁移工具验证后正常退役。无计划外目录删除。

## 里程碑及未迁移内容

当前四个 milestone pointer：

- `history-v43-v882`
- `mechanism-closeout-p42`
- `latest-five-supplement-verified-20260909`
- `v901-semantic-history-52`

下列仍保留在原位置，没有在本轮迁移或删除：

- 其它历史/审计目录：`comparison-selection-check`、`latest-five-supplement-20260908`、`mammoth-data-audit`、`mechanism-closeout`、`mechanism-closeout-final`、`mechanism-closeout-release`、`standalone-closeout`、`standalone-closeout-final`、`standalone-closeout-p42`、`uncertainty-resolution`、`uncertainty-resolution-final`、`verified-tower-damage-audit`、`verified-tower-project-audit`。
- 受保护的审计和恢复证据：`audits`、`gate-reports`、`retained-history`、`latest-five-pet-check`、`latest-five-pet-portraits`、`latest-five-untouched-before.json`。
- 正式发布及其记录：`.packaging/release`、`.packaging/release-manifests`。

这些目录未包含在已验证迁移批次中，或是明确保留的正式审计/发布材料；没有据名称或相似内容推断其可删除。后续若要将它们转为 CAS，应单独核定历史语义、代码引用和恢复要求。

## 数据库唯一内容

迁移 manifests 中记录了 9 个不同 SHA-256 的 `.db` 对象，均独立保留；其中 V9.0.1 root-cause 的五个阶段数据库没有互相替代。完整 SHA 如下：

| Snapshot 路径 | 字节 | SHA-256 |
|---|---:|---|
| `history-v43-v882/staged.db` | 22,880,256 | `7516b3baa28eeccb707644e8513f973dc48cd3f4f51d3a9ca11b09480734523f` |
| `latest-five-supplement-final-20260908/staged.db` | 22,880,256 | `f1886192327610fc6e7d816da7fc7753acaa31f0f93feb9214327cd94fcfeacb` |
| `latest-five-supplement-verified-20260909/staged.db` | 22,880,256 | `f1dd998c8ce004ca7dc42d187660f7227daebdfde29a2cacfa2ea1e5ee7da0b0` |
| `v901-root-cause/comparison.db` | 23,076,864 | `5d2423b8edb797677e46bfffcf9e0304436a502aba15d2bf126b1176f5a2a964` |
| `v901-root-cause/production.db` | 17,047,552 | `685c3a40fabc0a95916c5a64f9f34a4e8c1c813447d02e713270bde1ded0362e` |
| `v901-root-cause/final-parser51/comparison.db` | 17,047,552 | `b34a2379cc5bd5da09a1a8cc7bce1ab58040fb552f99a50829c86733ae468cf3` |
| `v901-root-cause/final-parser51/workspace-comparison.db` | 17,047,552 | `5a8329d44efc1fdf2bff3b8a41d471abd4161a62f76464f5584700a8fcbfadb0` |
| `v901-root-cause/final-parser51/workspace-old-comparison.db` | 17,047,552 | `15ecb9120e19676838de5b6f5fc6eb404ad835ce5cdc156db016a657f096169f` |
| `v901-semantic-history-52/staged.db` | 24,018,944 | `52f5d028f30e84aa6a3c1bf6f0cf81c649a4b4d0e0300b742afdc35cdf669c10` |

本次扫描 snapshot manifests 未列出 `.wal` 或 `.shm` 文件。正式 `app_data` 不在迁移范围。

## 恢复验证与临时目录

- 14/14 snapshot 在原树仍存在时完成恢复及逐文件对照：相对路径集合、文件数、原始长度和 SHA-256 均一致；无差异。
- 代表性早期、中期和 V9.0.1 验证分别包括 `history-v43-v882`、`common-fact-contexts-48`、`v901-semantic-history-52` 与 `v901-root-cause`。它们属于上面的 14/14 全量验证，不是抽样替代。
- 删除原 expanded tree 后重新 verify CAS；`gc --apply` 后 orphan 仍为 0。
- `.packaging/work` 保留为空目录，子项数 **0**；验证恢复目录已清理。

## 正式发布与 app_data

三个正式 ZIP 仍存在，文件 SHA-256 为：

| 文件 | 字节 | SHA-256 | 状态 |
|---|---:|---|---|
| `无聊的小工具-v1.0.20-Windows-x64.zip` | 178,007,880 | `AD654816FCD3AB0C4887A9713FA3A817235FE30885A8F0C26DA9355BCE13C0AD` | 保留 |
| `green-circle-map-data-tool-v1.0.21-Windows-x64.zip` | 194,308,447 | `D4A0D8FD362E849DB6D6E5C207C6DB83C9115A38DFA897D7458E6E2E9B11AD17` | 保留正式英文名 ZIP |
| `无聊的小工具-v1.0.22-Windows-x64.zip` | 201,876,020 | `3D905F7C7A28E9485006945C50BC19370A0D6F6DEBA6A6E279A98624B51AC780` | 保留 |

三个版本的 `.sha256.txt` sidecar 均存在。正式数据库 `app_data/database/green-circle.db` 当前为 24,145,920 字节，SHA-256 为 `4805e77a7aff86e462dfbafff96bffcbbcea8ece626b6530f16218fd0443d08a`，与 Phase 2 报告中的主库哈希一致。本任务没有打开 SQLite、运行地图解析或修改 `app_data`、地图源、正式发布 ZIP、业务逻辑或 UI。

## 构建、测试、Git

- `npm run build`：通过，TypeScript 检查、Renderer、Electron 主进程和 preload 均完成。
- `python -m unittest discover -s tests -p test_packaging_history.py -v`：8 项通过。
- 修改后 Python AST 检查和两个受影响 `.mjs` 的 `node --check` 均通过。
- 未运行全量 `npm test`。Phase 2 报告记录了当前 Windows 环境下 `comparison-worker.test.ts` 的既有 `Access is denied` 环境错误；本轮未为此改动业务逻辑。
- `.gitignore` 中的 `.packaging/` 规则保持存在；CAS payload 留在本地，不纳入 GitHub。
- 本轮没有执行 Git 清理、回退或改写历史。预期源码改动限定为 `tools/reparse_history.py`、`scripts/analysis/review-latest-five-ui.mjs` 的归档/临时目录路径；新增存储工具、相关分析脚本、测试和文档供纳入 Git。Git 工作区在任务开始前已有大量修改，Phase 2 报告记录 4,320 个状态项；本报告写入后当前为 4,328 个状态项、staged 0。现有其它脏状态均保留，未尝试清理。没有发现本轮之外的目录删除。

## 未来避免膨胀

- 普通临时输出写入 `.packaging/work/<task-id>`，成功后默认清理；UI review 可用 `GREEN_CIRCLE_RETAIN_REVIEW=1` 明确要求暂留。
- 历史节点必须显式调用 `tools/packaging_history.py create`，再 `verify`；只有经确认的长期节点才用 `promote` 建立 milestone pointer。
- `tools/reparse_history.py` 及相关数据完成脚本改用 work + snapshot，发布前备份进入 CAS；报告流程需要旧快照时临时恢复到 work，结束自动清理。
- `retire` 仅能在 CAS 已校验、恢复和逐文件比较通过后，对明确源路径以双重确认退役；中断时 `resume-retire` 只接受 manifest 精确子集。`gc` 默认 dry-run，只有显式 `--apply` 才可删除 orphan。

常用命令（在项目根目录运行）：

```powershell
python tools/packaging_history.py report
python tools/packaging_history.py create --source .packaging/work/<task-id> --id <snapshot-id> --purpose "用途说明"
python tools/packaging_history.py verify --id <snapshot-id>
python tools/packaging_history.py restore --id <snapshot-id> --dest .packaging/work/restore-<snapshot-id>
python tools/packaging_history.py compare --id <snapshot-id> --original .packaging/work/<task-id> --restored .packaging/work/restore-<snapshot-id>
python tools/packaging_history.py promote --id <snapshot-id> --milestone <milestone-name> --purpose "长期保留原因"
python tools/packaging_history.py gc
python tools/packaging_history.py gc --apply
```

恢复目标必须是 `.packaging/work` 下尚不存在的目录。不要把 CAS 对象当作普通目录文件编辑，也不要对尚未验证的 orphan 执行 `gc --apply`。
