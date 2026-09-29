# .packaging 第一阶段安全退役报告

执行日期：2026-09-29  
依据：`docs/packaging-retirement-plan.md` 的 “SAFE TO REMOVE AFTER USER APPROVAL” 清单  
执行范围：仅本轮明确授权的 30 个整目录/整项；未处理下一阶段约 10.79 GB 历史快照。

## 空间结果

| 项目 | 字节 | 十进制 GB |
|---|---:|---:|
| 清理前 `.packaging` | 18,445,503,263 | 18.446 |
| 清理后 `.packaging`（测试后复核） | 15,873,033,567 | 15.873 |
| 实际释放 | 2,572,469,696 | 2.572 |
| 审计计划预计释放 | 2,572,469,696 | 2.572 |

实际释放与计划预计完全相同，差异为 **0 B**。体积按递归枚举到的普通文件长度求和；未读取内容、未计算 SHA-256，且扫描中未发现重解析点。

## 删除的完整路径与删除前大小

以下 30 项均在删除前按绝对路径、目录/文件类型、目录内重解析点和字节数复核；删除按整目录或整文件执行。

| 完整项目路径（相对项目根） | 删除前字节 |
|---|---:|
| `.packaging/release/无聊的小工具-v1.0.21-Windows-x64` | 488,411,188 |
| `.packaging/release/无聊的小工具-v1.0.22-Windows-x64` | 497,777,035 |
| `.packaging/release/无聊的小工具-v1.0.21-Windows-x64.zip` | 194,308,447 |
| `.packaging/release-transfer` | 194,325,300 |
| `.packaging/parser-dist` | 24,926,402 |
| `.packaging/parser-build` | 9,193,579 |
| `.packaging/parser-runtime-tools` | 1,295,678 |
| `.packaging/spec` | 1,279 |
| `.packaging/ui-refinement` | 773,795,111 |
| `.packaging/latest-five-ui-1788898145180` | 33,175,933 |
| `.packaging/latest-five-ui-1788897625524` | 33,161,265 |
| `.packaging/latest-five-ui-1788897585817` | 31,682,856 |
| `.packaging/latest-five-ui-1788897540019` | 31,682,596 |
| `.packaging/latest-five-ui-1788897486107` | 22,717,122 |
| `.packaging/comparison-filters-1788935092846` | 27,493,288 |
| `.packaging/comparison-filters-1788934926289` | 26,445,169 |
| `.packaging/comparison-filters-1788934781379` | 22,630,539 |
| `.packaging/catalog-visual-check-20260904` | 21,499,964 |
| `.packaging/catalog-captures` | 2,634,530 |
| `.packaging/comparison-hierarchy` | 1,043,185 |
| `.packaging/model-alpha-before` | 15,028,285 |
| `.packaging/model-alpha-stage` | 14,452,788 |
| `.packaging/model-card-trial` | 31,490,041 |
| `.packaging/hero-model-cards` | 21,907,764 |
| `.packaging/growth-model-cards` | 9,706,958 |
| `.packaging/growth-model-cards-v901` | 10,123,469 |
| `.packaging/growth-model-render-v901` | 4,624,688 |
| `.packaging/growth-model-render-v901-hID1` | 166,125 |
| `.packaging/tower-portraits-v901` | 599,172 |
| `.packaging/github-object-transfer` | 26,169,940 |

删除的中文名 v1.0.21 ZIP 是与正式英文名 ZIP 等 SHA 的副本。此轮未重新计算 ZIP SHA；依照上一轮审计结论和本轮授权，仅移除了中文名 ZIP。其校验侧车文件保留。

## 保留项复核

清理后以下项目均存在：

- `.packaging` 根目录。
- 四个里程碑：`mechanism-closeout-p42`、`history-v43-v882`、`v901-semantic-history-52`、`latest-five-supplement-verified-20260909`。
- 审计保留项：`mammoth-data-audit`、`verified-tower-damage-audit`、`verified-tower-project-audit`、`latest-five-pet-check`、`latest-five-pet-portraits`、`audits`、`gate-reports`、`latest-five-untouched-before.json`。
- 下一阶段禁止退役的快照：`verified-tower-damage-50`、`mammoth-damage-49`、`common-fact-contexts-48`、`monster-release-47`、`monster-rules-46`、`v901-root-cause`、`data-completion-2026-09-11`、`latest-five-supplement-final-20260908`、`completeness-fix`、`target-field-v901`。

### Release ZIP 状态

| 版本 | 清理后文件 | 状态 |
|---|---|---|
| v1.0.20 | `.packaging/release/无聊的小工具-v1.0.20-Windows-x64.zip` | 保留，178,007,880 B；校验文件保留 |
| v1.0.21 | `.packaging/release/green-circle-map-data-tool-v1.0.21-Windows-x64.zip` | 正式英文名 ZIP 保留，194,308,447 B；SHA 校验文件和发布记录保留 |
| v1.0.22 | `.packaging/release/无聊的小工具-v1.0.22-Windows-x64.zip` | 保留，201,876,020 B；校验文件保留 |

v1.0.21 正式 ZIP 的 SHA 校验文件、中文名 ZIP 校验文件及 `.packaging/github-publication-v1.0.21.json` 发布记录均存在。两个解压运行目录按本轮授权移除；ZIP 未删除。

## app_data、数据库及项目文件

- 删除命令的目标均位于 `.packaging` 内；没有对 `app_data`、正式数据库、地图源文件、主题 UI、src/scripts/tools 或 Git 历史执行写入/清理操作。
- `npm run build` 成功；构建流程写入的是生成目录 `dist`。
- 常规 Vitest 为真实数据回归测试只读读取了 `app_data`：相关数据库连接使用 `readOnly: true`，地图档案测试使用目录枚举和文件读取。未发现测试对正式数据库或地图档案的写入调用。这里的“未触碰”指未写入或更改；测试确实有只读访问。
- 未运行地图解析或完整历史回归。

## 构建与测试

- `npm run build`：通过。TypeScript 检查、renderer 构建、renderer 输出完整性校验（127/127 资源可达）、Electron 主进程与 preload 构建均通过。
- `npm test`：部分通过。**88/89 个测试文件通过，437/438 个测试通过**。唯一失败为 `src/electron/__tests__/comparison-worker.test.ts`：esbuild 在当前 Windows 环境报 `Cannot read directory "../..": Access is denied`，并无法解析 `src/electron/comparison-worker.ts`。未为此修改业务代码。

## Git 状态与范围核验

- 清理前后 `git status --porcelain=v1 --untracked-files=no` 均为 109 条跟踪文件状态，状态文本指纹一致；没有因清理或构建产生新的跟踪文件改动。
- 项目已有的工作区状态保持原样。本报告是本轮新增的文档。
- 清理前后 `.packaging` 一级项差异与授权清单完全相符：移除了 27 个一级目录，以及 `release` 内两个解压目录和一个重复 ZIP；没有发现计划外删除或新增一级项。
- 本轮没有执行 `git clean`、`reset`、`checkout` 或 `restore`，也没有清理项目目录以外的内容。

### 执行核验说明

首次删除前检查因保留项文件名使用了与实际 release 不同的英文名而中止，未删除任何内容。随后依据审计报告确认 v1.0.20/v1.0.22 的实际中文文件名，重新核验全部保留项后才开始删除。最终所有授权目标均已移除，所有保护项均存在。

**本阶段已完成并停止。未处理下一阶段历史快照。**

