# 成长塔、英雄塔管理与旧数据迁移设计

## 本轮范围

实现成长塔与英雄塔两套完全独立的 CRUD、检索、排序、地图版本筛选、详情和删除确认；建立旧数据分析、字段映射、dry-run、校验及正式迁移代码。正式迁移命令只实现并测试，本轮禁止对 `app_data/database/green-circle.db` 执行正式迁移。

## 已核对的旧数据事实

- `data/current/growth_towers/growth_towers.csv/json`：17 条成长塔。
- `data/current/hero_towers/hero_towers.csv/json`：35 条英雄分类记录。
- `h02S` 同时存在于两类，名称均为“剑圣塔1级”；用户已确认它属于成长塔，因此 dry-run 保留成长记录并跳过英雄重复记录。
- 去除上述跨类重复后，候选数据为成长塔 17 条、英雄塔 34 条，共 51 个唯一地图单位 ID。
- 技能表为成长塔 139 条、英雄塔 73 条；原始字段证据为成长塔 4119 条、英雄塔 1024 条。
- 旧数据 51 条都有数值等级、费用、攻击范围和攻击间隔，全部标记需要人工核对。
- 攻击字段均为字符串区间。14 条成长塔区间两端相等，可以无损转为单值；3 条成长塔和 34 条英雄塔为非等值区间，不能无损写入当前 `attack REAL`。
- 旧字段是攻击间隔，不是攻击速度；两者关系未在来源中定义，因此不写入 `attack_speed`。

## 唯一性

两张塔表各增加 `internal_id`、`legacy_id`、`identity_key`。Service 按以下顺序生成 `identity_key`：地图内部 ID、旧稳定编号、塔名+类型+等级组合。数据库分别建立 `(map_id, identity_key)` 唯一索引，名称不作为全局唯一键。

## CRUD 边界

GrowthTowerRepository 与 HeroTowerRepository 分开实现，不共享业务基类。Service 负责必填字段、数值范围、JSON、地图存在性和重复判断。Repository 负责参数化 SQL、事务、更新/删除前快照。Renderer 仅调用类型化 IPC。

成长塔和英雄塔可以共享无业务含义的表格、筛选栏、详情和表单组件，但各自使用独立 Zustand store、客户端 Service、IPC 通道、主进程 Service、Repository 和数据库表。

## 迁移边界

迁移输入只读。分析器以拆分 JSON 为主记录源，以 CSV 和 `version_info.json` 做数量、版本、文件哈希和字段一致性校验。映射规则保存在代码和报告中；无法判断的值写入 `fieldIssues` 或 `unresolved`，不塞入 `skill_data` 或 `tags` 掩盖缺口。

dry-run 以只读方式打开新数据库，通过旧地图 SHA-256 查找目标 `maps` 记录。当前新数据库地图数为 0，因此预览会把全部候选记录标记为“目标地图未登记，暂不可写入”，不会创建地图或塔。

正式迁移命令执行顺序：复制数据库备份、打开连接并执行 schema migration、检查批次指纹、开始事务、登记批次、写入两张独立塔表、数量核对、提交。任一步失败回滚数据库；旧文件永远不修改。

## 测试与验收

测试覆盖两套 Repository 和 Service 的新增、修改、删除、快照、重复、地图隔离；覆盖迁移字段映射、跨类重复、dry-run 只读、批次防重和事务回滚。完成前运行新旧全部测试、严格类型检查、三段构建和依赖审计。

