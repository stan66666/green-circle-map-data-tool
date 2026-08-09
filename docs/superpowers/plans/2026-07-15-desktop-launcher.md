# Desktop Launcher Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a no-console Windows desktop shortcut that starts the existing Electron application from the current project directory.

**Architecture:** Keep startup behavior in one project-local VBS launcher that resolves its own directory. Create a Desktop `.lnk` targeting the fixed Windows Script Host executable with the launcher path as its only argument.

**Tech Stack:** Windows Script Host, Windows Shell shortcut COM API, Python unittest smoke test.

## Global Constraints

- Do not create a new project folder.
- Do not copy or modify maps or database data.
- Do not show a command prompt during normal startup.
- Validate the exact Desktop invocation path.

---

### Task 1: Project-local launcher

**Files:**
- Create: `tests/test_desktop_launcher.py`
- Create: `启动绿色循环圈地图工具.vbs`

- [ ] Add a failing test that invokes `/smoke-test` with Desktop as the working directory.
- [ ] Run the test and confirm it fails because the launcher does not exist.
- [ ] Implement the minimal self-locating VBS launcher with dependency checks and hidden Electron startup.
- [ ] Save the VBS as UTF-16 little-endian with BOM for Windows Script Host compatibility.
- [ ] Run the launcher test and the full Python suite.

### Task 2: Desktop shortcut and real launch

**Files:**
- Create: `%USERPROFILE%\Desktop\绿色循环圈地图工具.lnk`

- [ ] Create the shortcut through the Windows Shell COM API.
- [ ] Set target to the fixed system `wscript.exe`, argument to the project launcher, working directory to the project root, and icon to Electron.
- [ ] Read the shortcut back and verify every field.
- [ ] Invoke the shortcut and confirm the Electron application window appears and responds.
