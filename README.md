# SuperWeb 网页助手

SuperWeb 是一个以 Chromium 浏览器扩展为交互界面、以本地 Python 服务为 Agent 运行时的网页助手原型。用户可以在当前页面旁打开悬浮窗，用自然语言提问、执行网页操作，或先生成计划再完成长程任务。

项目当前只接入兼容 OpenAI Chat Completions 协议的纯文本模型。网页观察以经过压缩的可访问性树为主；模型生成结构化决策，扩展负责在浏览器中验证并执行动作。

> 当前版本面向本地开发和原型验证。请先在测试账号和非敏感页面中使用，不要把未经审核的自动操作用于生产账号或不可逆流程。

## 核心能力

- 页面内悬浮窗：运行在扩展自己的 iframe 中，不向网页 DOM 注入 React 或业务节点。
- 会话管理：新建、选择、置顶、重命名、单项删除和多选删除，按最近使用时间排序。
- 跨标签页状态：同一浏览器窗口中的已启用标签页共享面板开关、会话数据和几何状态；窗口可切换为独立位置。
- 后台任务：可选择允许任务在切换标签页或最小化浏览器后继续；浏览器仍可能冻结或回收页面。
- 三种任务模式：
  - `Ask`：只读取上下文并回答，不执行页面动作。
  - `Action`：观察页面、执行动作并流式返回结果。
  - `Plan`：先生成可验收的步骤，等待用户接受、拒绝或提出修改，再逐步执行。
- 可审计执行过程：思考、动作、暂停、上下文压缩和计划进度会以状态轨迹显示；动作可展开查看理由与结果。
- 流式回复：后端使用 NDJSON 事件流，前端对突发的大块文本做节奏化显示。
- Markdown：支持常用行内语法、列表、代码块和表格。
- 网页引用：选中文本后可加入输入框，作为用户需求的引用上下文。
- 长程记忆：
  - 完整对话用于持久化和前端展示。
  - 语义记录用于模型上下文。
  - 上下文达到模型窗口的 80% 时自动压缩，压缩结果和后续对话继续共同维护。
  - 历史页面只保留页面摘要、动作、理由和相关高亮语义，不复用旧 `ref`。
- 任务笔记与文件工具：
  - Agent 可用命名笔记保留跨步骤关键信息。
  - 可在受限输出目录中创建文件。
  - 只能修改或删除当前会话由 SuperWeb 创建的文件。
- Token 统计：记录每个会话和历史累计用量；上下文压缩产生的 Token 也计入统计。
- 本地安全边界：
  - 后端只监听 `127.0.0.1`。
  - 扩展使用一次性配对码获取本地配对令牌。
  - API Key 由后端写入 Windows Credential Manager，扩展不持久化密钥。
  - 后端只允许已配对扩展的精确 `chrome-extension://<extension-id>` 来源访问受保护接口。
- 结构化日志：记录 HTTP 请求、模型尝试、流式事件、动作执行、观察变化、暂停/恢复、上下文压缩和浏览器端错误。

## 工作方式

```mermaid
flowchart LR
    U["用户"] --> P["扩展悬浮窗"]
    P --> B["MV3 Service Worker"]
    B --> O["页面观察\n可访问性树 + 元信息"]
    B --> API["本地 FastAPI"]
    API --> LLM["OpenAI 兼容模型"]
    LLM --> API
    API -->|"answer / actions / plan"| B
    B --> X["动作校验与执行"]
    X --> O
    API --> DB["SQLite\n会话、语义记录、用量"]
    API --> KC["Windows Credential Manager\nAPI Key"]
```

页面和扩展之间的结构保持隔离：

```text
网页
└── closed Shadow DOM
    └── iframe
        └── SuperWeb Panel
```

页面观察、动作执行和标签页调度位于扩展后台；会话、计划、上下文压缩、模型访问和工作区工具位于本地后端。长程任务状态不会只保存在某个面板页面中，因此关闭或重建 UI 不会直接丢失运行记录。

## 观察空间

每一轮会向模型提供与任务相关的页面信息：

- URL、标题、页面加载状态和视口元信息。
- 压缩后的整页可访问性语义树，包括屏幕外但已经挂载的节点。
- 可执行节点的稳定临时引用 `ref`。
- 当前浏览器窗口的标签页目录（仅在启用跨标签页任务时）。
- 最近动作结果、页面摘要、理由、高亮语义、任务笔记、计划状态和语义对话记录。

观察压缩遵循两个安全约束：

1. 所有可操作节点及其 `ref` 不会被普通文本压缩规则删除。
2. 节点超限时优先保留全部可操作节点，再分配剩余预算给结构和正文语义。

`ref` 只在当前页面快照内有效。历史高亮是语义记忆，不是执行目标；执行前仍会根据当前快照重新验证元素。

对于网页中没有暴露完整可访问性信息的非标准 JavaScript 控件，扩展会结合 DOM 语义、ARIA、原生属性和可操作性生成补充节点。纯视觉信息、Canvas 内容和缺少语义标注的复杂图形仍可能需要未来的多模态观察。

## 行动空间

模型当前可以返回一批最多 5 个动作：

| 动作 | 用途 |
| --- | --- |
| `click(ref)` | 点击当前快照中的可操作元素 |
| `type(ref, text, press_enter)` | 输入文本，可选择是否按 Enter |
| `scroll(direction)` | 为懒加载、虚拟列表或无限列表加载尚未挂载的内容 |
| `go_back()` | 返回当前标签页的上一页 |
| `switch_tab(tab_id)` | 切换到当前浏览器窗口内的另一个可用标签页 |
| `pet_expression(expression, duration_ms)` | 播放机器人表情；用于用户明确发起的互动，不操作网页 |
| `note_write(key, content)` | 写入或更新长程任务笔记 |
| `note_delete(key)` | 删除任务笔记 |
| `file_create(path, content)` | 在受限目录创建文件 |
| `file_update(file_id, content, mode)` | 修改当前会话创建的文件 |
| `file_delete(file_id)` | 删除当前会话创建的文件 |

动作不是盲目连续执行。每个页面动作后都会重新做轻量观察，并验证下一个目标的 `ref + role + name`、可见性、可操作性、所属容器和阻塞层。目标或页面语义明显变化时，剩余动作会被丢弃，Agent 使用新观察重新决策。动作计数、循环检测和日志均按单个实际执行的动作记录。

滚动是例外操作，不是常规阅读方式。它采用可恢复额度：只有观察到足够多且此前未出现的新语义节点时才恢复；连续滚动没有产生有效语义变化时会被禁用，避免滚动循环。

`pet_expression` 是窗口内的本地 UI 动作，目前支持 32 种表情与动作：`neutral`、`happy`、`shy`、`blink`、`wink`、`curious`、`excited`、`surprised`、`sad`、`sleepy`、`determined`、`love`、`cheer`、`wave`、`hug`、`pout`、`angry`、`cry`、`panic`、`smug`、`confused`、`proud`、`sparkly`、`laugh`、`nervous`、`celebrate`、`peek`、`dance`、`apologize`、`thinking`、`cat` 和 `kiss`。它不使用页面 `ref`，不重新采集可访问性树，也不会改变网页动作批次的页面指纹。提示词会限制模型只在用户明确要求互动或表达情绪时调用，避免干扰正常网页任务。

## 目录结构

```text
SuperWeb/
├── backend/
│   ├── app/
│   │   ├── main.py                 # FastAPI、鉴权和接口
│   │   ├── agent.py                # 提示词、结构化决策和流式解析
│   │   ├── observation.py          # 观察压缩与历史表示
│   │   ├── context_compaction.py   # 语义上下文压缩
│   │   ├── planner.py              # Plan 生成与校验
│   │   ├── session_store.py        # SQLite 会话与用量
│   │   ├── workspace_tools.py      # 笔记和受限文件工具
│   │   ├── security.py             # 配对令牌和凭据库
│   │   └── logging_config.py       # 结构化日志
│   ├── tests/
│   ├── requirements.txt
│   └── requirements-dev.txt
├── frontend/
│   ├── entrypoints/                # WXT 的 Panel 与 Settings 入口
│   ├── src/
│   │   ├── panel/                  # React Panel 组件
│   │   ├── settings/               # React 设置页组件
│   │   ├── controllers/            # 兼容现有协议的界面控制器
│   │   ├── styles/                 # Design Token、运行样式和主题
│   │   └── types/                  # 前后台消息类型
│   ├── wxt.config.ts               # Manifest V3 构建配置
│   ├── manifest.baseline.json      # 权限回归对照
│   ├── background.js               # Agent 编排和浏览器动作
│   ├── content.js                  # 面板注入、选择引用和几何交互
│   ├── *-policy.js / *-state.js    # 可独立测试的策略模块
│   ├── *.test.js
│   └── package.json
├── pytest.ini
└── 启动后端.bat
```

运行时数据库、日志、浏览器配置和本地评测材料不属于源码发布内容，已由 `.gitignore` 排除。

## 环境要求

- Windows 10 或更新版本。
- Python 3.11 或更新版本。
- Chrome、Edge 或其他支持 Manifest V3 和 `chrome.debugger` 的 Chromium 浏览器。
- 一个兼容 OpenAI Chat Completions 的纯文本模型服务。
- Node.js 20 或更新版本，用于 WXT、React、TypeScript 构建和前端测试。

## 安装与启动

### 1. 准备 Python 环境

推荐在仓库根目录创建虚拟环境：

```powershell
py -3.11 -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
python -m pip install -r .\backend\requirements.txt
```

开发和运行后端测试时安装：

```powershell
python -m pip install -r .\backend\requirements-dev.txt
```

### 2. 启动后端

双击根目录的 `启动后端.bat`。脚本按以下顺序选择 Python：

1. 环境变量 `SUPERWEB_PYTHON` 指定的解释器。
2. 仓库根目录 `.venv\Scripts\python.exe`。
3. 当前终端 `PATH` 中的 `python.exe`，包括已经激活的 Conda 或其他虚拟环境。
4. Windows Python Launcher `py -3`。

默认地址为：

```text
http://127.0.0.1:17861
```

如需修改端口：

```bat
set SUPERWEB_PORT=17862
启动后端.bat
```

扩展设置页的后端地址必须使用相同端口。端口已占用时，脚本会明确退出，不会静默选择其他端口。

也可以手动启动：

```powershell
cd .\backend
python -m uvicorn app.main:app --host 127.0.0.1 --port 17861
```

健康检查：

```text
http://127.0.0.1:17861/health
```

根路径 `/` 和 `/favicon.ico` 没有提供网页，浏览器直接访问它们返回 404 是正常行为。

### 3. 构建并加载扩展

安装前端依赖并生成 Chrome MV3 产物：

```powershell
cd .\frontend
npm install
npm run build
```

1. 打开 `chrome://extensions` 或 `edge://extensions`。
2. 开启“开发者模式”。
3. 点击“加载已解压的扩展程序”。
4. 选择 `frontend\.output\chrome-mv3` 目录。
5. 建议将 SuperWeb 固定到浏览器工具栏。
6. 修改源码后重新运行 `npm run build`，在扩展管理页点击“重新加载”，再刷新已经打开的网页。

浏览器内置页（例如新标签页、设置页、扩展商店和 `chrome://` 页面）禁止普通内容脚本注入，因此不能显示悬浮窗或读取页面观察。

### 4. 首次配对和模型设置

1. 启动后端，复制终端中显示的一次性配对码。
2. 打开扩展设置页。
3. 确认后端地址。
4. 输入配对码完成当前扩展与本地后端的配对。
5. 填写模型服务的 API Base URL 和 API Key。
6. 点击“获取模型”，从返回列表中选择模型。
7. 保存设置。

API Key 只在设置时传给本机后端一次，随后由 Windows Credential Manager 保存。会话数据库、浏览器 Storage、Agent 请求和日志都不应包含明文密钥。

## 使用说明

### 普通任务

打开任意 `http` 或 `https` 页面，点击工具栏中的 SuperWeb 图标。首页不会预先创建空会话；发送第一条消息后才创建并持久化会话。

高级设置中可以选择 `Ask`、`Action` 或 `Plan`。动作任务默认不设置总步数上限，由完成判断、循环检测、滚动策略、目标验证和用户终止共同控制。

### Plan 任务

Plan 模式会先显示“规划中”，随后把计划作为可审阅内容放入对话：

- 接受：开始执行。
- 拒绝：终止计划。
- 直接输入意见：后端结合原需求和意见重新规划。

执行中可展开任务清单查看已完成、当前和后续步骤。阶段成果会写入计划状态，必要时也会写入任务笔记。

### 暂停、后台运行和标签页

- 未开启后台运行时，切换标签页会暂停与原页面绑定的任务。
- 开启后台运行后，用户切换标签页或最小化浏览器不会主动暂停。
- 标签页失效、关闭、被浏览器回收，或任务需要用户确认时，仍会暂停或终止。
- 同一窗口可启用跨标签页任务，Agent 使用标签页目录和 `switch_tab` 明确选择目标。
- 不同浏览器窗口默认隔离；一个窗口主动打开扩展后才加入同步范围。
- 从已同步窗口拖出的标签页会把同步资格迁移到新窗口。

后台运行受 Chromium 的资源调度约束，只能尽力保持，不能承诺页面永不被冻结。

## 数据与安全

### 本地数据

默认运行数据：

```text
backend/data/superweb.db
backend/logs/superweb.log
```

数据库保存会话、完整消息、语义上下文、计划、任务笔记、文件登记和 Token 用量。删除全部会话不会清零历史累计 Token；累计量使用独立账本维护。

日志采用轮转文件。客户端只上报经过清洗的事件元数据；敏感字段会做掩码处理。提交问题时请仍先检查日志中是否含有页面或任务的隐私信息。

### 权限说明

扩展使用：

- `activeTab` / `tabs`：识别和切换标签页。
- `scripting`：注入面板和页面辅助逻辑。
- `debugger`：读取浏览器可访问性树并执行受验证的输入动作。
- `storage`：保存非敏感设置、UI 状态和本地配对令牌。
- 本机 HTTP Host 权限：访问用户配置的 `127.0.0.1` / `localhost` 后端。

内容脚本的 Storage 访问被限制，网页侧脚本不能读取扩展设置或配对令牌。配对令牌只授权当前扩展来源调用本机后端，不能替代 Windows 用户权限，也不应复制给其他程序。

## 测试

后端：

```powershell
$env:PYTEST_DISABLE_PLUGIN_AUTOLOAD = "1"
python -m pytest backend\tests -q
```

前端：

```powershell
cd .\frontend
npm test
```

前端测试会依次运行现有 Node 测试、TypeScript 类型检查、WXT 生产构建和 Manifest 权限对比。覆盖观察节点选择、DOM 控件补充、原生下拉框、动作微批次、滚动策略、循环检测、标签页交接、后台运行、窗口同步、会话 UI 状态、Markdown 表格、流式节奏和安全约束。

## 日志与排障

### 扩展提示“无法连接模型服务”

依次检查：

1. `http://127.0.0.1:17861/health` 是否返回 `{"status":"ok"}`。
2. 扩展设置中的后端地址和启动端口是否一致。
3. 当前扩展是否已配对；重新加载扩展可能导致扩展 ID 变化。
4. API Base URL、模型名和凭据是否有效。
5. 系统代理环境变量是否错误地代理了本机或模型请求。
6. `backend/logs/superweb.log` 中同一 `request_id` / `run_id` 的失败阶段。

模型请求使用有限次指数退避重试。认证错误、请求格式错误等确定性 4xx 不会无限重试。

### 面板或内容脚本行为仍是旧版本

扩展重新加载不会替换已经注入到旧页面中的内容脚本。请同时：

1. 在扩展管理页重新加载扩展。
2. 刷新所有需要使用 SuperWeb 的网页。
3. 必要时关闭旧面板后重新打开。

### 页面能看见控件但 Agent 找不到

可能原因包括：

- 控件只在鼠标悬浮后创建，当前可访问性树中尚不存在。
- Canvas、远程桌面或图片中的控件没有 DOM/AX 语义。
- 页面使用关闭的 Shadow DOM 或跨域 iframe，浏览器没有暴露完整信息。
- 页面仍在异步加载，观察发生得过早。
- 控件存在但被遮挡、禁用或没有可点击区域。

日志中的观察来源、节点数量、补充 DOM 控件、动作目标指纹和页面变化原因可以帮助区分观察缺失、执行失败与模型推理问题。

## 开发约束

- 不要把 API Key、配对码、数据库、日志、浏览器用户目录或评测轨迹提交到 Git。
- 不要让 React 或其他 UI 框架成为后台任务真相来源。
- 不要把旧可访问性 `ref` 作为后续动作目标。
- 新动作必须同时补充：数据模型、提示词、执行器、结果日志、循环策略和测试。
- 调整观察压缩时，必须保证全部可操作节点及其 `ref` 的保留优先级。
- 修改跨标签页逻辑时，必须验证窗口隔离、标签页拖出/拖入、标签页关闭和后台运行。
- 对页面执行不可逆动作前，应增加明确确认机制；当前原型不适合自动完成支付、删除账号等高风险操作。

## 当前限制

- 仅支持纯文本模型，没有截图、OCR、视觉定位或音频能力。
- Chromium 可能冻结后台页面，后台运行无法完全规避浏览器生命周期。
- 可访问性树质量依赖网站语义实现；纯视觉或动态悬浮内容可能不可见。
- Agent 动作仍可能因页面更新、遮挡、权限弹窗和跨域内容失败。
- 本地安全方案针对单用户 Windows 原型，不是多租户服务器鉴权方案。
- 项目尚未发布到扩展商店，也没有自动更新通道。

## 设计与研究文档

- [前端重构计划](docs/frontend-redesign-plan.md)
- [SVG 桌宠原型设计](docs/svg-pet-prototype-design.md)
- [桌宠行为研究与第三方许可证说明](docs/PET_BEHAVIOR_RESEARCH_AND_LICENSES.md)

## 版本与许可

当前为原型版本 `0.1.0`。仓库暂未声明开源许可证；在许可证补充前，默认保留所有权利。
