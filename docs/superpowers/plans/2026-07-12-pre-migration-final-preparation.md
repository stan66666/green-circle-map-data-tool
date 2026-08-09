# 正式迁移前最后准备实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 无损保存塔的攻击上下限和攻击间隔，安全登记真实地图，重新生成预计新增 51 条的 dry-run 与人工验收报告，但不执行正式塔数据迁移。

**Architecture:** 第 3 版迁移只为成长塔和英雄塔增加三个可空数值列；两套业务模块继续完全隔离，共用页面只负责展示和输入。地图登记通过现有 MapFileService、MapService 和 MapRepository 完成，旧数据只通过迁移分析工具读取。

**Tech Stack:** TypeScript 严格模式、React、Electron、node:sqlite、Vitest、Python unittest。

## Global Constraints

- 不修改原始 `.w3x` 地图和 `data/` 旧数据。
- 不执行正式旧数据迁移，不向 `growth_towers` 或 `hero_towers` 写入 51 条候选。
- 旧攻击间隔只写入 `attack_interval`，不得写入 `attack_speed`。
- 技能数组完整保留旧 JSON 原文。
- 地图哈希不等于指定 SHA-256 时立即停止。

---

### Task 1: 塔字段全链路

**Files:**
- Create: `src/database/migrations/003-tower-attack-bounds-and-interval.ts`
- Modify: `src/database/migrations/migrate.ts`
- Modify: `src/database/__tests__/migrations.test.ts`
- Modify: `src/modules/growth-towers/**`
- Modify: `src/modules/hero-towers/**`
- Modify: `src/shared/components/towers/TowerManagementPage.tsx`
- Test: 两套 Repository、Service 和页面现有测试

**Interfaces:**
- Produces: `attackMin`、`attackMax`、`attackInterval` 三个可空数值字段。

- [ ] 先补数据库、Repository、Service 和页面失败测试。
- [ ] 运行专项测试并确认因新字段缺失失败。
- [ ] 实现第 3 版迁移和两套业务链路。
- [ ] 验证快照包含三个新字段且攻击区间校验有效。

### Task 2: 旧数据无损映射与报告

**Files:**
- Modify: `scripts/migration/lib/types.ts`
- Modify: `scripts/migration/lib/legacy-mapper.ts`
- Modify: `scripts/migration/lib/migration-runner.ts`
- Modify: `scripts/migration/lib/report-writer.ts`
- Test: `scripts/migration/lib/__tests__/*.test.ts`

**Interfaces:**
- Produces: 上下限相同则四处正确映射；不同则 `attack` 留空；攻击间隔进入独立字段；技能数组不变。

- [ ] 先补相同上下限、不同上下限、攻击间隔和技能原文测试。
- [ ] 运行测试确认旧映射不能满足新断言。
- [ ] 实现映射、正式迁移列和 51 条验收表生成。
- [ ] 验证 14 条相同、37 条不同、51 条攻击间隔。

### Task 3: 安全登记地图

**Files:**
- Create: `scripts/maps/register-current-map.ts`
- Test: `scripts/maps/__tests__/register-current-map.test.ts`
- Modify: `package.json`

**Interfaces:**
- Consumes: `MapFileService.inspect`、`MapService.prepareMap`、`MapService.confirmMap`。
- Produces: 一条真实 `maps` 记录和独立地图数据目录。

- [ ] 编写哈希不一致停止、哈希一致走 Service 的失败测试。
- [ ] 实现安全命令入口，禁止直接 SQL 登记。
- [ ] 对 `maps_inbox/qcloud_20191880.w3x` 重新计算哈希。
- [ ] 哈希完全一致后执行一次登记并核对数据库。

### Task 4: Dry-run 与最终验证

**Files:**
- Create: `app_data/migration/previews/<时间>/manual_acceptance_report.md`
- Create: `app_data/migration/previews/<时间>/manual_acceptance_report.csv`
- Modify: `docs/changes/2026-07-12-pre-migration-final-preparation.md`

**Interfaces:**
- Produces: 原始 52、候选 51、成长 17、英雄 34、重复 1、预计新增 51、无法分类 0。

- [ ] 运行 dry-run，数量不一致立即停止。
- [ ] 输出全部 51 条候选和剑圣重复项。
- [ ] 核对正式塔表仍为 0 条。
- [ ] 运行 46+ 新测试、70 项旧测试、严格检查、三段构建和安全审计。
