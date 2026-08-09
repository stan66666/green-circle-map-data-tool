# Prominent Tower Comparison Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make confirmed tower changes immediately visible with changed-first ordering, red new values, struck old values and focused Chinese text highlighting.

**Architecture:** Keep the existing comparison report contract intact. Add a pure renderer text-difference helper, make the comparison store default to changed-only and stable changed-first ordering, then update the existing page and stylesheet without changing parser or database data.

**Tech Stack:** React, TypeScript, Zustand, CSS, Vitest, Testing Library.

---

### Task 1: Default filtering and ordering

**Files:**
- Modify: `src/modules/comparison/store/comparison-store.ts`
- Test: `src/modules/comparison/__tests__/comparison-store.test.ts`

- [ ] Add failing tests proving changed-only is enabled by default and unchanged towers move to the end when all towers are shown.
- [ ] Run the store test and confirm the new assertions fail for the missing behavior.
- [ ] Implement a stable status-priority sort on a copied array and change the initial filter state.
- [ ] Run the store tests until green.

### Task 2: Focused Chinese value highlighting

**Files:**
- Create: `src/modules/comparison/utils/text-diff.ts`
- Create: `src/modules/comparison/utils/__tests__/text-diff.test.ts`

- [ ] Add failing tests for short-value full highlighting, long-description middle-fragment highlighting, unchanged text and added/removed values.
- [ ] Run the helper test and confirm failure because the helper does not exist.
- [ ] Implement a Unicode-safe common-prefix/common-suffix comparison that returns plain and changed segments without altering either source string.
- [ ] Run helper tests until green.

### Task 3: Prominent comparison page

**Files:**
- Modify: `src/modules/comparison/pages/ComparisonPage.tsx`
- Modify: `src/app/styles.css`
- Test: `src/modules/comparison/__tests__/ComparisonPage.test.tsx`

- [ ] Add failing page tests for the prominent summary, default-hidden unchanged tower, red confirmed state, struck old value, red new fragment and uncertain styling.
- [ ] Run the page test and confirm failures are caused by missing presentation behavior.
- [ ] Render the new summary, status count, old/new semantic classes and text segments through the shared helper.
- [ ] Add restrained red and yellow styles, responsive wrapping and unchanged-tower de-emphasis.
- [ ] Run page tests until green.

### Task 4: Verification

- [ ] Run comparison tests, all new-project tests and all old Python tests.
- [ ] Run TypeScript strict checks and renderer/Electron/preload builds.
- [ ] Confirm the formal database hash and business counts are unchanged.
- [ ] Start the desktop app when Windows automation permission is available and inspect the real comparison page without creating business data.
