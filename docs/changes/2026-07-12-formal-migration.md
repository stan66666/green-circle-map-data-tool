# 51 条塔数据正式迁移报告

## 执行结果

- 正式迁移成功：51 条。
- 成长塔：17 条。
- 英雄塔：34 条。
- 跳过旧英雄塔目录中的剑圣重复：1 条。
- 失败：0 条。
- 迁移批次：`0b18a0e8-2aa8-43d9-a79e-37a6432e97fd`。
- 迁移前数据库 SHA-256：`7c794ee2db4260100f5f41b1d3d3d5dd9e76ac0bfc40621e820f47017ea41735`。
- 迁移后数据库 SHA-256：`d6b632bbc400e249e870c3d502e2f52b445134efb3363ba148c5d7702810cb0b`。
- 迁移前备份：`app_data/backups/green-circle-before-migration-2026-07-11T18-52-50-437Z.db`。

## 完整性

- 地图 1、成长塔 17、英雄塔 34、迁移批次 1。
- 剑圣成长塔 1、剑圣英雄塔 0。
- 两类塔内部 ID 重复均为 0。
- 攻击间隔非空 51，攻击速度非空 0。
- 不同上下限 37，相同上下限 14。
- 技能数组与 dry-run 原文一致 51/51。
- 来源文件和人工核对状态保存 51/51。
- 孤立地图关联 0，缺少关键字段 0。

## 防重与回滚

相同迁移命令第二次执行被“相同迁移批次已经执行，禁止重复迁移”拦截，正式表数量没有增加。

停止桌面程序后可运行：

```powershell
npm.cmd run migration:restore -- --backup "C:\Users\wuhu~\Documents\绿色循环圈小工具\app_data\backups\green-circle-before-migration-2026-07-11T18-52-50-437Z.db" --execute
```

恢复脚本会先为当前数据库再创建一份安全备份，未实际执行回滚。

## 桌面验收

正式数据库 Repository 和 Service 烟雾检查通过：首页统计 1/17/34，地图信息正确，两类塔列表、搜索、排序、地图筛选和详情读取正常，英雄塔无剑圣重复。结果位于正式迁移报告目录的 `desktop_data_smoke.json`。

Electron 的 Windows 启动权限请求被当前 Codex 使用额度限制拒绝，启动命令没有执行；Windows Computer Use 只读检查确认没有应用窗口，因此没有伪造截图。失败记录见 `docs/screenshots/post-migration/README.md`。
