# SuperWeb 机械颜文字原型设计

## 1. 设计目标

桌宠是 SuperWeb Agent 的状态化入口，不是独立 Agent，也不是持续抢占注意力的装饰动画。

- 点击颜文字打开或关闭悬浮面板。
- 拖动颜文字调整停靠边和纵向位置。
- 用眼睛、嘴形和细微运动表达 Agent 的运行状态。
- 用户可以在对话中要求 Agent 做表情。
- 不进入网页可访问性树，不改变网页的观察与行动语义。

## 2. 视觉方向

角色采用“未来机器人显示屏上的宽扁颜文字”：

- 没有身体、实体外壳、背景面板、轨道和持续漂浮的装饰粒子；两条开放弧线构成颜文字本身的 `（ ）`，手势与闪光只在对应情绪中短暂出现。
- 两枚横向机械眼、一条嘴部曲线和一对机械括号构成全部主体。
- 冰蓝色线条在深色页面上自然发光，在浅色页面上由深色投影保证清晰度。
- 情绪通过眼睑、眼型、嘴形及极少量辅助符号表达；害羞时括号轻微内收，兴奋时括号轻微外张。
- 状态提示是独立的小型技术标签，不属于角色外壳，只在悬停或状态变化时短暂出现。

默认命中区域为 `118 × 70 px`，视觉线条只占其中一部分，保留足够拖动空间，同时不形成可见矩形容器。

## 3. 技术结构

```text
网页
├── closed Shadow DOM
│   └── PetHost
│       ├── 内联 SVG 机械颜文字
│       ├── 状态提示标签
│       └── 拖动命中层
└── closed Shadow DOM
    └── iframe
        └── React Panel

Background Service Worker
├── AgentRunRegistry
├── PetState 派生器
├── PET_STATE_CHANGED
└── PET_PLAY_EXPRESSION
```

角色使用原生 JavaScript、SVG、CSS 和 Web Animations API。React 仍只负责 iframe 内的面板 UI，网页侧不加载额外 React 运行时。

## 4. 状态与表情

语义状态和默认表情的映射：

| 状态 | 默认表情 | 持续运动 |
| --- | --- | --- |
| `idle` | `neutral` | 低幅微浮动、随机眨眼和偶发特殊待机动作 |
| `thinking` | `curious` | 视线扫描 |
| `planning` | `curious` | 轻微脉冲 |
| `acting` | `determined` | 高频机械扫描 |
| `compacting` | `blink` | 收束式闭眼 |
| `waiting_user` | `surprised` | 眼睛轻微放大 |
| `paused` | `sleepy` | 降低亮度与运动 |
| `success` | `excited` | 一次弹跳并显示兴奋符号 |
| `error` | `sad` | 一次水平轻震 |
| `sleeping` | `sleepy` | 停止主动待机 |

Agent 可调用的瞬时表情：

- `neutral`
- `happy`
- `shy`
- `blink`
- `wink`
- `curious`
- `excited`
- `surprised`
- `sad`
- `sleepy`
- `determined`
- `love`
- `cheer`
- `wave`
- `hug`
- `pout`
- `angry`
- `cry`
- `panic`
- `smug`
- `confused`
- `proud`
- `sparkly`
- `laugh`
- `nervous`
- `celebrate`
- `peek`
- `dance`
- `apologize`
- `thinking`
- `cat`
- `kiss`

瞬时表情拥有短暂锁定时间。普通的“正在思考”状态广播不会立即覆盖它；错误、等待确认、暂停、成功等高优先级终态可以接管表情。

## 5. 动画策略

动画不使用序列帧图片。CSS 和 Web Animations API 只改变 `transform`、`opacity` 和 SVG 线条显示状态，浏览器按当前屏幕刷新率插值；在 60 Hz、120 Hz 或更高刷新率显示器上都能保持连续运动。

### 持续动画

- 空闲微浮动周期约 3.8 秒，位移不超过 1.25 px。
- 思考扫描周期约 1.4 秒。
- 行动扫描周期约 760 ms。
- 害羞红晕和兴奋符号只在相应表情期间出现。

### 随机待机

- 每 2.6–5.4 秒触发一次眨眼。
- 大约每三次待机动作，从 `wink`、`shy`、`curious`、`happy`、`wave`、`cat`、`sparkly`、`peek`、`smug` 和 `dance` 中随机选择一次。
- 页面不可见时停止待机计时和 CSS 动画，重新可见后再调度。
- 用户悬停时可触发短暂的好奇表情，点击时先做一次 wink，再切换面板。

眼睛、嘴、括号分别使用不同周期和相位的亚像素漂移，避免整个角色像一张刚性贴图。挥手、拥抱、庆祝、探头、道歉和跳舞会显示双手；爱心、泪滴、汗滴、怒气、思考气泡和闪光只在对应情绪中出现。

Agent 运行状态也有独立反馈：思考显示漂浮思考点，规划显示闪光，点击显示准星和伸手，输入显示键位与双手敲击，滚动显示双箭头并上下移动，导航显示前进箭头，切换标签显示叠页，笔记和文件动作分别显示笔与文档。

### 一次性动作

眨眼和 wink 使用 6 个关键帧控制闭合速度；害羞、开心和兴奋使用 4–6 个关键帧控制细微位移和回弹。关键帧描述运动节奏，并不把动画限制为 6 帧，实际渲染仍由浏览器按刷新率连续插值。

检测到 `prefers-reduced-motion: reduce` 后停止循环和一次性位移动画，只保留静态表情切换。

## 6. Agent 表情动作

动作格式：

```json
{"name":"pet_expression","expression":"wink","duration_ms":1200,"reason":"回应用户的互动请求"}
```

执行规则：

- 只在用户明确要求机器人互动或表达情绪时使用。
- 普通网页任务中不得作为装饰动作调用。
- 不需要页面 `ref`，不触碰 DOM 动作执行器。
- 只广播到任务所属的浏览器窗口，不跨浏览器窗口串扰。
- 不采集新的页面观察，不改变 URL、标签页或可交互节点指纹。
- 仍作为一个真实动作进入轨迹、日志、循环检测与会话历史。
- 支持出现在微批次中；其前后页面指纹不变，不会无故取消其他独立动作。

## 7. 页面与截图兼容

- 宿主使用唯一 ID `superweb-pet-host` 和 closed Shadow DOM。
- 宿主及子树设置 `aria-hidden="true"`，不会成为 Agent 的候选控件。
- 页面侧只存在一个 fixed 宿主节点，SVG 不进入网页自身样式树。
- 命中区域外均为 `pointer-events: none`。
- 使用 `visualViewport` 和页面缩放补偿保持不同缩放页面中的物理尺寸一致。
- 截图前可通过 `SUPERWEB_SET_PET_CAPTURE_VISIBILITY` 临时隐藏角色。
- 新浏览器窗口只有加入 SuperWeb 同步集合后才显示角色。

## 8. 状态一致性

每条语义状态消息包含 Service Worker 实例 `epoch` 和递增 `revision`。角色拒绝同一实例内倒序到达的状态；Service Worker 重启后允许新 `epoch` 重新建立状态。

表情动作是瞬时事件，不覆盖 AgentRunRegistry 的任务真相。任务状态变化后仍由注册表重新派生正确的 `thinking`、`acting`、`paused` 等状态。

## 9. 验收项

- 浅色和深色页面上都能辨认线条，不依赖可见外壳。
- 空闲时会自然眨眼并偶发特殊动作，不持续闪烁。
- `shy`、`blink`、`wink` 等表情可由 Agent 动作触发。
- 表情动作不触发可访问性树采集或网页动作执行器。
- 点击、拖动、缩放补偿、窗口同步、截图隐藏和 reduced motion 保持兼容。
- 前端测试、类型检查、生产构建和后端测试全部通过。
