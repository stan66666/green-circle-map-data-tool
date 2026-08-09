# Player Tower Profile UI Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 在英雄塔和成长塔页面展示当前地图的纯中文玩家档案，并保持正式数据库与原始数据不变。

**Architecture:** Python 生成器增加结构化玩家档案；Electron 主进程通过固定路径只读加载，使用地图哈希、塔分类和稳定身份匹配；React 详情组件只接收无内部身份的展示类型。英雄塔与成长塔数据库模块保持独立，共用只读展示组件。

**Tech Stack:** Python、React、TypeScript、Electron、Vitest、Testing Library

## Global Constraints

- 不修改原始地图和正式塔数据。
- 玩家界面不显示内部编号、来源、核对状态、原始数据或程序片段。
- 未找到的数据必须明确显示“未找到”。
- 不开发对局、怪物、图表和版本对比页面。

---

### Task 1: 结构化玩家档案

**Files:**
- Modify: `tools/build_player_tower_modules.py`
- Modify: `tests/test_build_player_tower_modules.py`
- Generate: `data/current/tower_database/player_modules/player_profiles.json`

**Interfaces:**
- Produces: `player_profiles.json`，包含 `schema_version`、`map_sha256`、`hero_towers`、`growth_towers`。

- [ ] 先增加失败测试，断言结构化档案包含三十四座英雄塔、十七座成长塔、正确地图哈希和完整技能字段。
- [ ] 运行 `python -m unittest tests.test_build_player_tower_modules -v`，确认因档案不存在失败。
- [ ] 最小实现结构化档案生成，保留内部稳定身份但不写来源和行号。
- [ ] 重新运行专项测试并确认通过。

### Task 2: 只读档案接口

**Files:**
- Create: `src/modules/tower-player-profiles/types/tower-player-profile.ts`
- Create: `src/modules/tower-player-profiles/services/tower-player-profile-reader.ts`
- Create: `src/modules/tower-player-profiles/services/tower-player-profiles-client.ts`
- Create: `src/modules/tower-player-profiles/services/__tests__/tower-player-profile-reader.test.ts`
- Create: `src/electron/ipc/tower-player-profiles-ipc.ts`
- Create: `src/electron/ipc/__tests__/tower-player-profiles-ipc.test.ts`
- Modify: `src/electron/ipc/channels.ts`
- Modify: `src/electron/main.ts`
- Modify: `src/electron/preload-api.ts`
- Modify: `src/shared/types/desktop-api.ts`
- Modify: `src/electron/__tests__/preload-api.test.ts`

**Interfaces:**
- Consumes: `{ mapHash, category, towerId }`。
- Produces: `Promise<TowerPlayerProfile | null>`，返回值不含塔内部身份。

- [ ] 先写读取器、通信参数校验和预加载白名单失败测试。
- [ ] 运行对应 Vitest 文件，确认因接口不存在失败。
- [ ] 实现固定文件读取、严格运行时校验、安全错误和白名单方法。
- [ ] 运行专项测试并确认通过。

### Task 3: 玩家详情页面

**Files:**
- Create: `src/shared/components/towers/TowerPlayerProfileDialog.tsx`
- Modify: `src/shared/components/towers/TowerManagementPage.tsx`
- Modify: `src/modules/hero-towers/pages/HeroTowersPage.tsx`
- Modify: `src/modules/growth-towers/pages/GrowthTowersPage.tsx`
- Modify: `src/app/styles.css`
- Modify: `src/app/__tests__/TowerPages.test.tsx`

**Interfaces:**
- Consumes: `loadPlayerProfile(tower)`。
- Produces: 纯中文塔本体与技能详情对话框。

- [ ] 先增加失败页面测试，断言中文技能可见且内部编号、来源、核对状态和原始数据不可见。
- [ ] 运行页面专项测试，确认因玩家详情不存在失败。
- [ ] 实现加载、错误、重试、塔本体和技能详情；列表及表单移除内部展示字段。
- [ ] 运行页面专项测试并确认通过。

### Task 4: 完整验证

**Files:**
- No production file changes expected.

**Interfaces:**
- Consumes: 已生成档案和桌面应用。
- Produces: 自动测试、构建、数据库保护与实际界面验收结果。

- [ ] 运行 Python 全部测试、Vitest 全部测试、TypeScript 严格检查和三端构建。
- [ ] 重新生成档案并确认结果稳定、正式数据库哈希和数量不变。
- [ ] 启动 Electron，检查英雄塔、成长塔列表和至少一座普通塔、一座证据不足塔的详情。
- [ ] 保存实际截图到 `docs/screenshots/player-tower-profiles/`。

