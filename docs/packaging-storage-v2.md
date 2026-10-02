# .packaging 历史存储 V2

## 目的与边界

本地 .packaging 是构建、测试、发布和历史留存区，不是应用运行数据。正式 app_data、数据库、地图源文件、解析器业务结果及 release ZIP 继续按原路径使用。本系统只把明确选定的历史阶段转为 manifest + 内容寻址对象；它不会自动收集 app_data。

本地历史快照本身仍被 .gitignore 排除。GitHub 保存工具源码、测试、schema 说明和审计文档；CAS payload、工作区快照、release ZIP 不进入 Git。

## 目录结构

    .packaging/
      objects/sha256/<前两位>/<SHA-256>[.gz]
      snapshots/<snapshot-id>/
        manifest.json
        metadata.json
      milestones/<milestone-id>.json
      release-manifests/
      release/                 # 正式 ZIP 与校验记录，独立保留
      retained-history/        # 迁移审计材料
      work/<task-id>/          # 可丢弃工作区、恢复测试与预览

每个 object 的身份是未压缩原始字节的 SHA-256。压缩对象用 .gz 后缀；manifest 记录压缩方式及原始长度。相同 SHA 在任意 snapshot 中只引用同一个 object。对象写入同目录临时文件，完成后校验 SHA 与原始长度，再原子改名。

.json、.txt、.j、.slk、.md 等文本候选会尝试标准库 gzip；至少节省 5% 才保存压缩版。已压缩格式、图片、ZIP、数据库等默认原样保存。SQLite .db、有效 .wal、.shm 都按独立文件保存；不会仅凭名称或大小忽略它们。

## Manifest 内容

manifest.json 保存：

- schema 版本、snapshot ID、用途、来源路径、创建时间；
- map ID / map version / parser version / 审计上下文等 metadata；
- 每个相对路径的原始长度、SHA-256、object 路径、压缩状态、文件类型和 mtime；
- 空目录列表、目录 mtime、文件数、目录数和逻辑原始字节数。

metadata.json 是 manifest metadata 的单独可读副本。恢复与去重以 manifest 中的完整文件清单为准。文件相同但历史用途不同的 snapshot 各自保留路径关系和 metadata。

## 使用方式

从 PowerShell 项目根目录运行。命令只处理 .packaging 内的路径；恢复目标必须是此前不存在的 .packaging/work 子目录。工具拒绝路径穿越、符号链接和 Windows reparse point。

创建 snapshot。--metadata 可提供 UTF-8 JSON object，保留地图身份、阶段、审核和版本上下文：

```bash
python tools/packaging_history.py create --source .packaging/work/managed/example-task/data/before --id example-task-before --purpose "更新前完整工件" --metadata .packaging/work/managed/example-task/data/metadata.json --keep-milestone
```

完整校验 object 存在、可解压、SHA-256 和原始长度：

```bash
python tools/packaging_history.py verify --id example-task-before
```

恢复总是写入全新 work 目录，绝不覆盖旧目录：

```bash
python tools/packaging_history.py restore --id example-task-before --dest .packaging/work/restore-validation/example-task-before
```

与原目录逐文件比较相对路径、文件数、长度和 SHA-256：

```bash
python tools/packaging_history.py compare --id example-task-before --original .packaging/work/example-task/before --restored .packaging/work/restore-validation/example-task-before
```

`compare` 需要原目录仍存在，适合在退役之前做迁移对照。原历史目录已退役后，`restore` 会逐项按 manifest 校验恢复内容，不需要也不应重新制造一份永久原树。

完成恢复验证后，才可退役原展开目录。此命令要求 snapshot ID 和来源路径两项精确确认；再次校验 object 和源/恢复树，删除来源后还会复核 CAS，最后清理恢复测试目录：

```bash
python tools/packaging_history.py retire --id example-task-before --original .packaging/work/example-task/before --restored .packaging/work/restore-validation/example-task-before --confirm-retire example-task-before --confirm-source .packaging/work/example-task/before
```

单棵历史树也可用 migrate 按顺序执行 create → verify → restore → compare → retire → 删除后 verify。只有同时提供 --retire、精确 snapshot ID 和精确来源路径时才会删除原树：

```bash
python tools/packaging_history.py migrate --source .packaging/example-history --id example-history --purpose "历史快照用途" --metadata-json '{"parserVersion":"52","mapIds":["..."],"phase":"before"}' --keep-milestone --retire --confirm-retire example-history --confirm-source .packaging/example-history
```

若 Windows 拒绝发布默认 restore 目录，migrate 会保留原历史目录和 snapshot。可改用另一个此前不存在的 .packaging/work 子目录运行 restore，再把该路径传给 compare 和 retire；工具不会覆盖恢复目标。

建立长期里程碑只创建指向已验证 snapshot 的小型引用，不复制 payload：

```bash
python tools/packaging_history.py promote --id example-task-before --milestone reviewed-baseline-v1 --purpose "审核后的长期基线"
```

查看统计与执行 GC：

```bash
python tools/packaging_history.py report
python tools/packaging_history.py gc
python tools/packaging_history.py gc --apply
```

GC 默认 dry-run。--apply 只删除任何 snapshot / milestone / release manifest 都未引用的 object；引用 manifest 损坏或 object 缺失时会停止。运行 GC 前应确保没有正在写入 CAS 的任务。

## 创建、恢复和中断行为

- create 只在 snapshot manifest 原子落盘后发布 snapshot 目录。中断可能留下无引用 object；再次运行可复用并校验已有 object。
- 已存在 snapshot ID 不会覆盖。用途改变时应使用新 ID。
- object 写入后会重新解压或读取验证 SHA-256 与长度；已存在的同 SHA object 若校验失败则拒绝覆盖。
- restore 先完整 verify，再恢复到同盘临时目录，全部完成后原子改名到目标目录。目标已存在时 fail closed。
- compare 要求 original、restore 和 manifest 的路径集合、长度、SHA 完全一致。
- retire 只接受 manifest 中记载的原始来源根，并要求两项精确确认。失败时保留原目录；不完整 CAS 不会触发删除。
- Windows 只读属性仅在 CAS、恢复树和原树比对都通过后、即将退役时才清除；文件内容和 ACL 不改。
- 若 Windows 在目录删除期间中断，resume-retire 只接受 manifest 中路径和 SHA 完全匹配的原树残留子集，并先验证完整恢复树和 CAS；否则停止且保留内容。
- object 以内容 SHA 为身份，manifest 中相同 SHA 可跨任意快照复用；历史目录之间不做零散文件删除。

## 里程碑与保留策略

长期保留少量有明确历史意义的 milestone 引用：

- 四层公共事实正式基线；
- V8.8.x 历史正式基线；
- V9.0.1 最终语义 / 数据修复结果；
- 最近正式补充结果；
- 必要人工审核、独有数据库和正式发布记录。

其他解析施工轮次保留各自 manifest、metadata 和独有 object，不保留重复展开树。独有 DB、有效 WAL/SHM 和人工审核文件会留在 CAS 或正式审计文档，不因“能重新生成当前状态”而替代历史阶段。

三个正式发布 ZIP（v1.0.20、英文名 v1.0.21、v1.0.22）与校验记录独立保留，不纳入历史快照退役。

## 临时工作区生命周期与脚本规则

新任务用 `tools/storage_lifecycle.py begin` 创建 `.packaging/work/managed/<task-id>/data`。成功时默认登记一条小型 workspace event 后自动删除；失败最多保留最近 3 个、最长 14 天，超过 7 天仍处于 running 的目录可被 cleanup 识别。完整 CAS snapshot 还必须显式传入 `--keep-milestone`；普通 `HistoryStore.create()` 调用也拒绝隐式保留。

全目录副本不得直接作为永久 before / formal-backup。需要执行事务回滚的任务可以在 work 里短暂展开备份；完成发布后必须将历史证据写入 CAS，并清理展开副本。通用历史解析发布器只接受 work 路径，发布时显式要求 snapshot ID，把正式前状态和解析结果分别作为 snapshot 保存，再清理 work。

已按此规则调整的数据刷新脚本：complete-registered-data.py、refresh-common-fact-contexts.py、refresh-mammoth-damage.py、refresh-monster-release-data.py 默认把 staging 放进生命周期 workspace，不创建长期 snapshot；只有显式传入 `--keep-milestone` 才创建并 promote before/after CAS 快照。失败工作区使用有限保留策略。其余 legacy work 和历史目录不自动迁移，也不会被生命周期 cleanup 扫描。

例外是 parser 单图内部发布期间创建的同目录临时副本：它仅在短事务里用于恢复，发布完成立即移除，不作为历史备份。

## 旧历史恢复

历史目录退役后，使用其同名 snapshot ID 恢复。例如恢复原 .packaging/history-v43-v882：

```bash
python tools/packaging_history.py verify --id history-v43-v882
python tools/packaging_history.py restore --id history-v43-v882 --dest .packaging/work/restore-validation/history-v43-v882
```

恢复路径是临时副本。需长期查看时，应先比较并审核，再自行决定是否 promote milestone；不要把恢复目录当作新的正式基线。

## orphan 与空间检查

report 分开报告：

- 所有 snapshot 文件的逻辑原始字节；
- SHA 去重节省；
- 唯一原始 object 体积；
- CAS 实际 payload 体积与压缩节省；
- 未被引用的 object 数量和字节。

gc 不会按文件名、文件大小或扩展名判断重复。它从所有 snapshot、milestone 和 release manifest 收集引用；任一引用损坏、缺少对象或遇到 reparse point 都会停止，不删除任何内容。先审阅默认 dry-run 清单，再明确使用 --apply。

## GitHub 与忽略规则

.gitignore 已包含 .packaging/，本轮保持不变。不要提交 CAS payload 或本地历史快照。提交 tools/packaging_history.py、对应单元测试、schema / 使用文档和必要审计结论即可。
