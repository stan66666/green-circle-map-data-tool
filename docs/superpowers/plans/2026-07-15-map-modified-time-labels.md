# Map Modified Time Labels Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Persist each map file's last-modified time and use it as the player-facing version label and sort order.

**Architecture:** Migration 6 adds nullable map metadata and an index. MapFileService captures the timestamp during read-only inspection; MapService and MapRepository persist it. A hash-safe backfill service fills existing rows, while a shared renderer formatter keeps labels consistent.

**Tech Stack:** TypeScript, Node file stat and SHA-256, SQLite migration, React, Vitest.

## Global Constraints

- Use file last-modified time, not creation time or import time.
- Never modify the source `.w3x` files.
- Never invent a timestamp when the file is missing or hash verification fails.
- Keep player labels Chinese and free of internal IDs or source evidence.

---

### Task 1: Migration 6 and repository contract

**Files:**
- Create: `src/database/migrations/006-map-file-modified-time.ts`
- Modify: `src/database/migrations/migrate.ts`
- Modify: `src/database/__tests__/migrations.test.ts`
- Modify: `src/modules/maps/types/map.ts`
- Modify: `src/modules/maps/repository/map-repository.ts`
- Modify: `src/modules/maps/repository/__tests__/map-repository.test.ts`

- [ ] Add failing tests for the new column, index, preserved data and modified-time ordering.
- [ ] Run the tests and confirm the schema and ordering assertions fail.
- [ ] Add Migration 6 and repository persistence with nullable historical values.
- [ ] Run migration and repository tests until green.

### Task 2: File inspection and safe existing-data backfill

**Files:**
- Modify: `src/modules/maps/services/map-file-service.ts`
- Modify: `src/modules/maps/services/map-service.ts`
- Create: `src/modules/maps/services/map-file-time-backfill-service.ts`
- Modify: `src/electron/main.ts`
- Create: `scripts/maps/backfill-map-modified-times.ts`
- Test: map file, map service and backfill service tests.

- [ ] Add failing tests for reading `mtime`, persisting it, hash-safe backfill and missing-file handling.
- [ ] Implement the minimal services and repository update method.
- [ ] Verify only matching map files receive timestamps.

### Task 3: Chinese labels and newest-first UI

**Files:**
- Create: `src/modules/maps/utils/map-display.ts`
- Modify: `src/modules/maps/pages/HomePage.tsx`
- Modify: `src/modules/maps/pages/MapsPage.tsx`
- Modify: `src/modules/maps/components/AddMapDialog.tsx`
- Modify: `src/modules/comparison/types/comparison.ts`
- Modify: `src/modules/comparison/services/comparison-service.ts`
- Modify: `src/modules/comparison/pages/ComparisonPage.tsx`
- Test: formatter, map page and comparison page tests.

- [ ] Add failing tests for the Chinese timestamp label, newest marker and dropdown order.
- [ ] Implement one shared label formatter and update the three player surfaces.
- [ ] Confirm unknown timestamps display “修改时间未找到”.

### Task 4: Formal database backfill and verification

- [ ] Record database hash, Migration version and counts.
- [ ] Close the running desktop app and open the formal database through the normal migration entry, creating an automatic backup.
- [ ] Run the hash-safe backfill service and verify the two expected timestamps.
- [ ] Run all tests, strict typecheck, renderer build, Electron build and dependency audit.
- [ ] Restart from the Desktop shortcut and verify the visible labels without creating business data.

