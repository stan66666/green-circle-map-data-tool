# Automatic Map Parsing and Chinese Tower Comparison Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 用户添加 `.w3x` 地图后，由桌面程序自动生成该地图的独立塔数据工件，并以纯中文界面对比英雄塔、成长塔和技能变化。

**Architecture:** Electron 主进程根据数据库中的地图记录启动固定 Python 解析入口，工件先写入临时目录，完整性审计通过后再原子发布到该地图的数据目录。比较服务只读取两张已发布地图的内部工件，以稳定塔身份和稳定技能身份匹配，在 IPC 边界删除内部编号、来源、行号和程序内容，只向 React 页面返回玩家可读的中文变化。

**Tech Stack:** Python 3、React、TypeScript strict、Electron、SQLite、Zustand、Vitest、unittest

## Global Constraints

- 使用现有项目目录，不新建项目文件夹，不修改原始 `.w3x`。
- 不覆盖 `data/current`、`data/baseline`、正式 51 条塔数据或其他地图工件。
- 英雄塔和成长塔始终分开；剑圣只归成长塔。
- 玩家界面不得出现地图内部编号、技能内部编号、来源文件、行号、可信度、人工核对、原始字段或程序内容。
- 不猜测技能文字或效果；缺失显示“未找到”，证据不完整时显示“当前无法确认”。
- 保留 `null`、`0` 与“未找到”的差异，不以显示名称作为跨地图唯一身份。
- 本轮不开发怪物、波次、Boss、对局记录、图表或无关界面美化。
- 所有新行为严格按 RED、GREEN、REFACTOR 执行。

---

### Task 1: Registered Map Artifact Pipeline

**Files:**
- Create: `tools/parse_registered_map.py`
- Create: `tests/test_parse_registered_map.py`
- Reuse: `tools/import_map_version.py`
- Reuse: `tools/tower_output_layout.py`
- Reuse: `tools/build_chinese_skill_text_index.py`
- Reuse: `tools/build_raw_evidence_layer.py`
- Reuse: `tools/extract_hero_skill_panels.py`
- Reuse: `tools/build_fact_layer.py`
- Reuse: `tools/build_player_tower_modules.py`

**Interfaces:**
- Consumes: `parse_registered_map(map_path, output_directory, expected_sha256, map_id, parser_version, profile_schema_version)`
- Produces: `<output_directory>/artifacts/manifest.json`, `raw/`, `evidence/`, `player_profiles/`, `audit/`

- [ ] **Step 1: Write failing Python tests** for hash mismatch, cache hit, separate hashes, failed staging cleanup, atomic publish, hero/growth separation, Sword Master exclusion, and manifest completeness.
- [ ] **Step 2: Run RED** with `python -m unittest tests.test_parse_registered_map -v`; expect import or missing-function failures.
- [ ] **Step 3: Implement the minimum orchestrator** using a fixed pipeline, SHA-256 verification, staging directory, audit gates, manifest versions, and `os.replace` publication without altering the map or historical directories.
- [ ] **Step 4: Run GREEN** with `python -m unittest tests.test_parse_registered_map -v`; expect all Task 1 tests to pass.
- [ ] **Step 5: Run legacy extraction tests** with `python -m unittest discover -s tests -p "test_*.py"`; expect no regression.

### Task 2: Stable Internal Skill Identity

**Files:**
- Modify: `tools/build_player_tower_modules.py`
- Modify: `tests/test_build_player_tower_modules.py`
- Create: `src/modules/comparison/types/map-artifact.ts`

**Interfaces:**
- Consumes: hero trigger/learned ability identity and growth ability identity already present in extraction records.
- Produces: internal `skillKey` in artifact JSON; renderer-facing tower/profile types do not contain this field.

- [ ] **Step 1: Write failing tests** proving hero and growth skills retain stable internal keys, order and original Chinese content, while Sword Master remains absent from hero output.
- [ ] **Step 2: Run RED** with `python -m unittest tests.test_build_player_tower_modules -v`; expect missing `skillKey` assertions.
- [ ] **Step 3: Add the minimum internal key fields** without changing player-visible names, descriptions or existing source values.
- [ ] **Step 4: Run GREEN** and the complete Python suite.
- [ ] **Step 5: Define strict TypeScript artifact types** for manifest, tower category, completeness, internal tower profiles and internal skill profiles.

### Task 3: Electron Map Artifact Service

**Files:**
- Create: `src/modules/maps/types/map-artifact.ts`
- Create: `src/modules/maps/services/map-artifact-runner.ts`
- Create: `src/modules/maps/services/map-artifact-service.ts`
- Create: `src/modules/maps/services/__tests__/map-artifact-service.test.ts`
- Modify: `src/modules/maps/repository/map-repository.ts`

**Interfaces:**
- Produces: `getStatus(mapId)`, `listStatuses()`, `ensureParsed(mapId, force?)` and deduplicated in-flight jobs.
- Security: service resolves the stored map path and data directory from `MapRepository`; callers supply only map ID.

- [ ] **Step 1: Write failing Vitest cases** for missing map, changed hash, cache reuse, parser-version rebuild, concurrent click deduplication, failed process safety and safe Chinese errors.
- [ ] **Step 2: Run RED** with `npm test -- src/modules/maps/services/__tests__/map-artifact-service.test.ts`.
- [ ] **Step 3: Implement repository lookup, fixed `spawn` arguments, manifest validation and in-flight job tracking.** Do not use shell command strings or renderer-provided paths.
- [ ] **Step 4: Run GREEN** and map module tests.

### Task 4: Pure Comparison Engine

**Files:**
- Create: `src/modules/comparison/types/comparison.ts`
- Create: `src/modules/comparison/services/tower-comparison-service.ts`
- Create: `src/modules/comparison/services/__tests__/tower-comparison-service.test.ts`

**Interfaces:**
- Consumes: two ready artifact manifests and their internal player profiles.
- Produces: `TowerComparisonReport` containing only Chinese map labels, tower labels, skill labels, field labels, old/new display values, change type and category.

- [ ] **Step 1: Write failing tests** for tower add/delete/change, skill add/delete/rename/change, category isolation, `null` versus `0`, Warcraft markup normalization, incomplete-domain uncertainty, unchanged towers and output-field whitelist.
- [ ] **Step 2: Run RED** with `npm test -- src/modules/comparison/services/__tests__/tower-comparison-service.test.ts`.
- [ ] **Step 3: Implement deterministic matching and comparison** by internal tower/skill key, with name fallback treated as uncertain and no internal evidence returned.
- [ ] **Step 4: Run GREEN** and verify serialized results contain no internal IDs, source paths, line numbers or code fragments.

### Task 5: IPC, Preload And Automatic Trigger

**Files:**
- Create: `src/electron/ipc/map-artifacts-ipc.ts`
- Create: `src/electron/ipc/comparison-ipc.ts`
- Create: `src/electron/ipc/__tests__/map-artifacts-ipc.test.ts`
- Create: `src/electron/ipc/__tests__/comparison-ipc.test.ts`
- Modify: `src/electron/ipc/maps-ipc.ts`
- Modify: `src/electron/ipc/channels.ts`
- Modify: `src/electron/preload-api.ts`
- Modify: `src/electron/__tests__/preload-api.test.ts`
- Modify: `src/shared/types/desktop-api.ts`
- Modify: `src/electron/main.ts`

**Interfaces:**
- Exposes only: list parse statuses, start/retry parse by map ID, list comparable maps, compare two map IDs.
- Map confirmation triggers `ensureParsed(savedMap.id)` after successful registration; database registration remains successful even if parsing later reports a safe failure state.

- [ ] **Step 1: Write failing IPC/preload tests** for method whitelist, runtime ID validation, automatic post-confirm trigger, duplicate handler protection and safe error serialization.
- [ ] **Step 2: Run RED** on the new IPC and preload test files.
- [ ] **Step 3: Implement minimal channels and registration** through the existing IPC architecture; never expose arbitrary invoke, paths, Python or filesystem APIs.
- [ ] **Step 4: Run GREEN** and all Electron tests.

### Task 6: Chinese Comparison Store And Page

**Files:**
- Create: `src/modules/comparison/services/comparison-client.ts`
- Create: `src/modules/comparison/store/comparison-store.ts`
- Create: `src/modules/comparison/pages/ComparisonPage.tsx`
- Create: `src/modules/comparison/__tests__/comparison-store.test.ts`
- Create: `src/modules/comparison/__tests__/ComparisonPage.test.tsx`
- Modify: `src/app/App.tsx`
- Modify: `src/app/styles.css`
- Modify: `src/modules/maps/pages/MapsPage.tsx`

**Interfaces:**
- Store actions: `initialize`, `selectBaseline`, `selectCurrent`, `parseMap`, `compare`, `setCategoryFilter`, `setChangedOnly`, `reset`.
- Page displays only Chinese status, summary and per-tower change modules.

- [ ] **Step 1: Write failing store/page tests** for selectors, parse statuses, unavailable comparisons, filters, unchanged state, grouped tower modules and forbidden technical text.
- [ ] **Step 2: Run RED** on comparison tests.
- [ ] **Step 3: Implement the minimum usable page** with old/new map selectors, parse controls, status, compare action, category filters and per-tower Chinese changes.
- [ ] **Step 4: Add restrained responsive styles** using existing app conventions; no charts or decorative redesign.
- [ ] **Step 5: Run GREEN**, accessibility assertions and the full renderer suite.

### Task 7: Real Map Acceptance And Full Verification

**Files:**
- Create: `docs/reports/automatic-map-comparison-acceptance.md`
- Create: `docs/screenshots/automatic-map-comparison/` screenshots when the Windows capture path works.

**Interfaces:**
- Old map: `qcloud_20191880`, SHA-256 `619695781a68d987f9fd61da7d0ce7af56c3c732ba0e1cbee37b4a2c8f877996`.
- New map: `qcloud_20192511`, SHA-256 `b78fe905a418b054fcad014d7ce01a2aab487cb293403f0d686b4c00ddffab09`.

- [ ] **Step 1: Record formal database hash, migration and business counts** before parsing; parsing must not write tower or battle tables.
- [ ] **Step 2: Parse both real maps through the same Electron-owned service entry** and verify independent manifests, audit results, map hashes and cache reuse.
- [ ] **Step 3: Compare the two real maps** and inspect every tower module for category, skill names, missing fields and forbidden technical output; do not invent or manually patch map-derived values.
- [ ] **Step 4: Run all verification commands:** Python tests, Vitest, TypeScript strict checks, renderer build, Electron main build, preload build and dependency audit.
- [ ] **Step 5: Start Electron and perform actual UI acceptance** without modifying original maps or formal tower tables; save screenshots if capture succeeds.
- [ ] **Step 6: Recompute formal database and original map hashes** and record final counts, parse results, comparison summary, unresolved fields and next recommended step.

