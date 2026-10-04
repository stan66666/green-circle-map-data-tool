# 普通分享包永久发布规则

自 2026-10-04 起，所有普通分享包与对外发布包禁止携带开发项目的数据基座。开发数据库、地图、备份、Gold、Evidence、Snapshot、Audit、CAS、历史档案与恢复 ZIP 继续留在开发环境。

唯一普通分享入口是 `scripts/package-friends-release.ps1`（`npm run release:friends`）。使用当前 `package.json` 唯一版本源，以新的输出子目录区分交付批次，拒绝覆盖旧 ZIP。必须提供经 `tools/verify_final_closeout_receipt.py` 验证的 `-FinalCloseoutReceipt`，工作区必须干净，来源 HEAD 必须与 origin 同名分支相同；`AllowDirtyWorktree` 不能绕过普通分享规则。

示例：

```powershell
npm run release:friends -- -OutputRoot .packaging/release/final-YYYYMMDD -FinalCloseoutReceipt .packaging/final-closeout-YYYYMMDD/final-gate-receipt.json -BaselineVerificationMap C:\maps\old.w3x -VerificationMap C:\maps\new.w3x
```

程序组装只读取 Electron 运行库与 locales、当前 renderer、Electron 的 JS/CJS 构建入口、独立解析器。拒绝复制 seed-app-data、app_data、整个源码树或 .packaging；排除开发 source map。真实模型、头像和三主题显示资源继续保留。解析器 `_internal/tools` 是由既有构建脚本逐项选择的运行模块和最小规则配置，属于用户导入地图需要的运行依赖；它不是开发工具库或证据仓。`_internal/base_library.zip` 是 Python 必需标准运行库，属于唯一允许的嵌套 ZIP。

`tools/verify_friend_release_package.py` 自动审计成品和 ZIP：根文件逐项 allowlist，运行子树 allowlist，renderer 资源类型 allowlist；同时 denylist 拒绝数据库、W3X/W3M/MPQ、备份、证据、快照、审计、CAS、开发目录和内部档案。SQLite/地图文件头识别防止仅改扩展名混入。校验用户路径、干净来源声明、压缩包安全路径、重复条目、链接和 CRC。任何命中使发布失败，不生成可发布的有效 ZIP。

首次运行使用现有 openDatabase / migrations 在新用户本地初始化空库，不附带正式 DB 副本或最小开发 seed。成品 Gate 使用已打包 EXE、真实 main/preload/IPC，并在主入口开始前通过调试器仅指定隔离 appData，由程序自行选择用户目录。该环境预置旧版数据库，验证新版忽略旧库且不改动它。空库的 11 页面、三主题、模态框、Esc、焦点、窄窗口及减少动态必须通过；文件选择器返回值明确由验收模拟，后续真实导入、解析与对比必须成功，操作系统文件选择器外观不在自动化认证范围。空库没有可供打开的塔详情，详情与有数据下拉由同一 renderer 的源版本完整 smoke 证明。

`tests/test_verify_friend_release_package.py` 的原五个测试迁移为无基座规则，保留测试总量并强化为数据库、地图、备份、CAS、Evidence、Snapshot、Audit、档案、伪装数据库、用户路径、ZIP 往返与安全路径的负向断言。发布脚本保留 PrePackage / PackagedApp / Archive 三门禁；最终 ZIP 还须在新的独立目录再次真实启动。

`package-internal-preview.ps1` 是开发内部数据副本验收入口，不得作为普通分享或对外发布。内部数据验收脚本与旧 seed 准备脚本作为既有开发能力保留，不再被普通分享入口调用。
# v1.0.24 运行与验收补充

普通成品固定使用 `%APPDATA%/green-circle-map-manager-user-v1` 保存用户自行导入的数据；旧版的 `无聊的小工具` 与 `green-circle-map-manager` 目录保留，不自动读取或复制。该目录名不含发布版本，升级后用户地图仍然保留。

Electron 主入口和对比 Worker 的构建会自动冻结当前源码规则标识，与独立解析器采用同一算法。发布门禁必须传入两张不同的真实地图，仅供隔离运行验收，不得进入包内。只有空库启动检查通过不足以发布；必须通过真实导入、自动解析、界面开始对比、正反向比较、过期标识拒绝和重启保留检查。
