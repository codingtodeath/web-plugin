# SuperWeb 前端重构计划

## 目标与边界

本分支只做前端架构和视觉重构，不修改 Agent 能力、后端接口、浏览器权限、消息类型、任务语义或默认行为。

技术栈：

```text
WXT + React + TypeScript + CSS Modules + Design Tokens
```

保留扩展的隔离结构：

```text
网页
└── closed Shadow DOM
    └── iframe
        └── React Panel
```

React 只负责扩展页面中的 UI。以下能力继续独立于 React：

- AX 树采集与压缩。
- DOM 可操作性判断与语义补充。
- 页面动作执行和微批次校验。
- 循环检测与滚动策略。
- 标签页交接、后台任务注册和窗口几何同步。
- 后端通信、Chrome Storage 与持久化运行状态。

## 设计基线

### 产品对象

SuperWeb 是面向需要理解、核对并干预 Agent 行为的用户的“浏览器任务控制台”，不是一个缩小版聊天网站。界面首先要让用户清楚三件事：

1. 当前在哪个会话和页面。
2. Agent 正在思考、执行、暂停还是等待确认。
3. 用户现在能发送、继续、终止还是修改计划。

### Token

颜色：

| Token | 值 | 用途 |
| --- | --- | --- |
| `canvas` | `#F4F7FB` | 对话背景 |
| `surface` | `#FFFFFF` | 面板、输入框、弹层 |
| `graphite` | `#18212E` | 会话轨道、主文字 |
| `line` | `#D7DFEA` | 分隔和边框 |
| `ice` | `#65AFFF` | 执行、计划和焦点 |
| `amber` | `#C9822B` | 等待和警告 |
| `danger` | `#D64E61` | 终止和删除 |

字体：

- 标题：`Segoe UI Variable Display, Microsoft YaHei UI, sans-serif`。
- 正文：`Segoe UI Variable Text, Microsoft YaHei UI, sans-serif`。
- 状态与数字：`Bahnschrift, Cascadia Mono, monospace`。

几何：

- 4px 间距网格。
- 控件圆角 4px，弹层和输入区域 6px；不使用胶囊式大圆角。
- 左侧轨道保持紧凑，通过字重、细线和状态符号建立层级。
- 面板在最小尺寸下保持可用；会话目录和消息区域各自滚动，不挤压输入区。

动效：

- 只把持续动画用于真实运行状态。
- 思考、动作、规划和压缩统一使用轻微呼吸和轨迹推进。
- 遵守 `prefers-reduced-motion`，此时保留静态状态标记。

### 识别性元素

“执行轨迹线”是唯一重点视觉语言：冰蓝细线串联思考、动作、计划步骤和上下文压缩。其余区域保持克制，避免卡片堆叠。

## 信息架构

```text
┌──────────────────────────────────────────────────────────┐
│ Session rail │ Session title / page / token      controls│
│              ├───────────────────────────────────────────┤
│ New session  │                                           │
│ Multi-select │  Welcome / conversation                   │
│              │  ┆ thinking                               │
│ Sessions     │  ├ action                                  │
│   running ◌  │  └ answer                                  │
│   paused  ■  │                                           │
│              ├───────────────────────────────────────────┤
│              │ Plan progress / quotes                    │
│              │ Composer             Advanced   Send/Stop │
└──────────────────────────────────────────────────────────┘
```

## 组件边界

```text
PanelApp
├── SessionRail
│   ├── BrandUsage
│   ├── SessionToolbar
│   └── SessionListHost
├── SidebarResizer
├── SessionHeader
├── Conversation
├── PlanProgress
├── Composer
│   ├── QuoteList
│   ├── AdvancedPopover
│   └── SubmitControl
└── Dialogs
    ├── ConfirmDialog
    └── RenameDialog

SettingsApp
├── BackendSection
├── CredentialSection
├── ModelSection
├── WorkspaceSection
└── RuntimeSection
```

动态消息、会话条目、动作轨迹和计划内容在迁移期间仍由现有控制器写入专用 host。React 不重复保存这些状态；Service Worker 和后端仍是真相来源。

## 迁移步骤

### 阶段 0：冻结基线

- `main` 保存重构前的稳定版本。
- 前端 42 项测试、后端 66 项测试全部通过。
- 保存当前 Manifest 权限和 Host 权限。

验收：可随时切回 `main`；评测材料、数据库和日志不进入 Git。

### 阶段 1：引入构建系统

- 添加 WXT、React、TypeScript、CSS Modules。
- WXT 只生成 Panel、Settings 和 Manifest。
- 现有 background/content/策略模块由兼容复制步骤原样进入产物。
- 生成前后对比 Manifest，权限不得增加。

验收：

- `npm run build` 成功。
- `.output/chrome-mv3` 可作为已解压扩展加载。
- background、content 和 web accessible resources 路径有效。

### 阶段 2：建立协议类型

- 定义 `AgentEvent`、`RunState`、`SessionSummary`、`PanelGeometry`、`PlanState` 和 Chrome 消息信封。
- 类型只描述现有协议，不改变消息字段。
- 兼容控制器可以继续使用动态对象；新组件不得发明第二套协议。

验收：`tsc --noEmit` 通过，现有消息名称快照测试通过。

### 阶段 3：迁移 Panel 外壳

- 用 React 组件渲染稳定 DOM host。
- 保留所有当前元素 ID，控制器无需修改协议。
- 将旧文件改为 `panel-controller.js` 兼容层，在 React mount 后加载。
- CSS 改用 Token、CSS Modules 和少量动态内容所需的全局样式。

验收：功能矩阵中所有 Panel 功能均可达；关闭按钮仍有 content-script 本地降级路径。

### 阶段 4：迁移 Settings

- 用 React 组件渲染设置表单。
- 保持原有 Storage key、配对、凭据状态、模型获取和后台运行行为。
- 控制器在 React mount 后加载，不把 API Key 放入 React 持久状态。

验收：配对、保存密钥、获取模型、更改输出目录和后台开关均保持原行为。

### 阶段 5：视觉精修

- 会话轨道、欢迎页、消息、Markdown 表格、执行轨迹、计划进度、输入区和弹层统一到设计 Token。
- 适配窄面板、宽面板、目录最小宽度和内容溢出。
- 增加键盘焦点和 reduced-motion 样式。
- 不增加新按钮、新信息或新的设置项。

验收：在默认、最小和放大尺寸进行截图检查；无内容遮挡、滚动区域争抢或输入区下沉。

### 阶段 6：后台模块化准备

- 把公共协议、Token 和纯策略暴露为 TypeScript 模块。
- 保留现有 Service Worker 作为稳定执行入口。
- background 的实际拆分单独按“观察 / 动作 / 运行注册 / 标签页 / API”推进；每拆一个域先补消息契约测试。

说明：本视觉分支不重写 4000 多行 Service Worker。UI 和后台同时重写会让回归原因无法定位，也违背“不要漏功能”的目标。模块边界和类型先落地，后台拆分在 UI 行为稳定后进行。

## 功能验收矩阵

| 域 | 必须保留的行为 | 验证方式 |
| --- | --- | --- |
| 面板开关 | 打开、关闭、本地关闭降级、同窗口同步、独立位置 | 自动测试 + 浏览器 |
| 几何 | 拖动、缩放、缩放页适配、目录拖动、独立位置 | 自动测试 + 三尺寸截图 |
| 首页 | 未发送不创建会话、六点动画、模板管理、点击即发送 | 浏览器 |
| 会话 | 最近使用排序、选择、置顶、重命名、删除、多选删除 | 浏览器 + 静态测试 |
| 会话状态 | 后台运行旋转符号、暂停红色方块、关闭 Tab 终止 | 自动测试 + 浏览器 |
| 消息 | 用户/助手、流式文本、Markdown、表格、错误和内部提示隐藏 | 自动测试 + 浏览器 |
| 执行轨迹 | 思考、动作闪烁、展开理由、当前动作状态、压缩状态 | 浏览器 |
| 输入 | 引用、Enter/Shift+Enter、发送、继续、方形终止按钮 | 浏览器 |
| 高级 | Ask、Action、Plan、跨标签页 | 自动测试 + 浏览器 |
| Plan | 规划中、计划审阅、接受、拒绝、修改、步骤清单和恢复 | 自动测试 + 浏览器 |
| Token | 会话用量、历史累计、跨 Tab 同步、删除会话不清零 | 后端测试 + 浏览器 |
| 设置 | 后端地址、配对、API Key 保险库、模型列表、输出目录、后台运行 | 自动测试 + 浏览器 |
| 可访问性 | 标签、键盘焦点、dialog、switch、reduced motion | 静态检查 + 浏览器 |
| 安全 | React 不持久化密钥、权限不增加、远程代码为零 | Manifest 对比 + grep |

## 风险控制

- 每一阶段独立提交，失败时可以只回退该阶段。
- 不删除稳定入口，直到 WXT 产物通过构建和功能矩阵。
- 不在同一提交中同时修改 UI、消息协议和动作执行。
- 不用 React state 复制 Service Worker 的运行注册表。
- 不增加 NPM 运行时依赖，除 React；Markdown 继续使用现有受控渲染器。
- 不引入远程字体、CDN、遥测或第三方 UI 组件库。

## 完成定义

- GitHub 上保留 `main` 稳定基线和独立重构分支。
- WXT 产物可加载，Manifest 权限与基线相同。
- Panel 和 Settings 使用 React + TypeScript。
- 样式来自统一 Token 和 CSS Modules。
- 现有前后端测试全部通过，并新增构建、Manifest 和 React 外壳测试。
- 功能矩阵无缺项，界面没有新增产品功能。
