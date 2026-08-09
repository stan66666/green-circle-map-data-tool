# 新项目目录方案

新桌面程序直接建立在当前项目根目录，不新建第二个项目文件夹。旧数据目录继续保留。

```text
绿色循环圈小工具/
├─ src/
│  ├─ app/                    # 应用入口、路由、布局和全局状态
│  ├─ modules/
│  │  ├─ maps/               # 地图管理，独立页面、服务、类型、仓库接口
│  │  ├─ growth-towers/      # 成长塔，完全独立
│  │  ├─ hero-towers/        # 英雄塔，完全独立
│  │  ├─ battle-records/     # 对局记录
│  │  ├─ comparison/         # 对比计算与结果保存
│  │  ├─ import-export/      # 导入、导出和预览
│  │  ├─ backup/             # 整库备份和恢复
│  │  └─ settings/           # 本地设置
│  ├─ database/
│  │  ├─ connection/         # SQLite 连接
│  │  ├─ migrations/         # 只增不改的迁移文件
│  │  └─ schema/             # 数据库类型和公共接口
│  ├─ electron/              # 主进程、预加载桥接和窗口生命周期
│  └─ shared/                # 无业务归属的组件、工具和类型
├─ app_data/
│  ├─ database/              # 开发环境 SQLite 数据库
│  ├─ maps/                  # 每个地图版本的独立数据目录
│  ├─ backups/               # 新程序备份
│  └─ logs/                  # 新程序日志
├─ docs/                     # 架构、旧结构和实施计划
├─ data/                     # 旧仓库，保留，迁移前只读
├─ maps_inbox/               # 原始地图，保留，只读
├─ tools/                    # 旧解析脚本，保留
├─ tests/                    # 旧 Python 测试，保留
├─ electron.vite.config.ts   # Electron/Vite 构建配置
├─ package.json
└─ tsconfig*.json
```

## 依赖方向

页面组件只调用 Zustand 状态和模块 Service。Service 负责业务判断，通过预加载桥接调用 Electron 主进程。SQLite 只在主进程打开，Renderer 不接触文件系统和数据库连接。

```text
页面 -> Zustand -> 模块 Service -> 预加载桥接 -> IPC -> Repository -> SQLite
```

地图文件只读。添加地图时生成 SHA-256、写入数据库并创建 `app_data/maps/<地图记录ID>/`；第一版不修改原图，也不自动解析地图内容。

