# UI 独立工作区与开发方案

> 历史记录，保留当时方案和验证事实；不作为当前开发规范。现行协议见[GX HID 3.0](../protocol/hid-protocol-v3.md)，保存／预览、通知及能力定义以现行文档为准。

2026-12-03，正式网驱首页已接入轮盘与配置页。UI 分支使用驱动基线 `294d6dc` 和 HID 主机通知接口 `b62ef14`。设备插拔通知来自 `host.onDevicesChanged`，配置读写经按 UID 分开的设备会话执行。[正式页面与联调说明](../../web/README.md)

## 目标与基线

UI 与另一会话的 protocol 开发并行，分别维护文件、依赖、构建产物和开发服务。沿用现有 Vue 3、TypeScript、Vite 与黑白 GX Gaming 视觉，不另建前端工程。

| 项目 | UI 会话 | protocol 会话 |
|---|---|---|
| 目录 | `/home/zhuhy/.codex/worktrees/gx-gaming-ui/gx-gaming` | `/home/zhuhy/workspace/projects/ideas/gx-gaming` |
| 分支 | `codex/ui-development` | `codex/layered-web-driver` |
| 分叉点 | `e9227869cf0e80ab31ffcd96f8ae7e89e4412048` | 同一已提交分层基线 |
| 开发端口 | `5180`，严格占用检查 | 保持原设置 |
| UI E2E 端口 | `4180`，不复用已有服务 | 保持原设置 |

通过 Codex 原生工作区工具创建并附加到当前聊天。未复制、暂存或提交原目录中的未提交协议草案，也未切换原分支。

Git worktree 共用对象库与分支引用，但各自有 HEAD、index 和工作目录。不要在 UI 会话中执行原目录的 checkout、reset、stash、clean、全局 Git 配置或其他清理操作。

## 路线选择

推荐在完整仓库的独立 worktree 内，只开发 L5 UI，消费已提交的公开包与虚拟参考设备。现有分层已经支持这种方式，后续可按提交集成。

单独复制前端工程会增加 workspace 包、锁文件和构建配置的维护；在原目录切分文件仍会共用 index、依赖和产物，不满足当前隔离目标。

## 开发边界

| 路径 | UI 会话的职责 |
|---|---|
| `web/src/app/` | 应用装配、分类导航和具体设备选择 |
| `web/src/components/`、`web/src/styles/`、`web/src/assets/` | 通用控件、样式、视觉资产与可访问性 |
| `web/src/features/mouse/` | 性能、按键、宏、灯光、Profile、设备页面 |
| `web/src/bindings/vue/` | 通过公开会话接口订阅、派发交互、展示错误 |
| `web/tests/`、`web/playwright.ui.config.ts` | UI 单元测试与独立端口的浏览器验证 |
| 本文档与 UI 专属文档 | 记录 UI 方案与验收 |
| `packages/**` | 消费已有公开入口；本阶段不修改源码 |
| `protocol/**`、`docs/protocol/**`、共享架构及协议路线图 | 由 protocol 会话推进；不在本分支重写 |
| `web/package.json`、根 `package-lock.json` | 本次集成添加网页运行时依赖 Three.js 0.187.0 |

`node_modules` 在本 worktree 中按锁文件独立安装，不链接原目录的依赖。workspace 包链接必须解析到本 worktree 下的 `packages`；所有 `dist`、测试输出及 TypeScript 构建缓存也在本 worktree 生成。npm 离线内容缓存可共用。

## UI 开发顺序（建议）

1. **收口现有界面与导航。** 在现有设备中心和鼠标工作区上完善层级、尺寸、控件反馈、窄屏与 Reduced Motion。维持已有品牌与黑白视觉；键盘、无线麦和耳机保留预览入口。
2. **补齐操作状态。** 按现有快照区分设备确认值、编辑草稿、未保存、保存中、断开与错误；切换两台鼠标后分别保留草稿。按钮状态与恢复操作均来自会话接口，不在 Vue 中复刻设备状态机。当前快照只有 `saving`，不能由 `dirty` 推断普通 apply 已完成。针对断开与失败场景，在 `web/tests/fixtures` 包装现有定义即可模拟，无需改动共享包。
3. **逐面板完善交互。** 依次完善性能、按键、宏、灯光、Profile 和设备信息。选项按能力显示；先交付一个可评审面板，再复用确定的控件和布局。
4. **协议定稿后联调。** 由协议侧完成 codec、真实设备定义及运行时装配；UI 通过公开的模型、快照和服务对接。先验证读取、能力、修改与保存闭环，再处理维护入口。

现有页面的具体收口项包括：同型号实例显示短 UID；无宏或无灯光能力时隐藏对应模块；Profile 达到容量时给出明确反馈；设备页硬编码 PASS 标明模拟，避免被当作实测诊断。

每一步以现有单元测试、构建和必要的浏览器交互验证为准，不为了预期功能添加新框架。

## 建立工作区时的接口与联调问题

建立工作区时，UI 侧使用已提交的配置服务、鼠标模型、reference-mouse 与 device-runtime。现有模拟器支持无硬件开发，包含多个鼠标实例与能力差异。

原目录中的新协议文档仍在演进。已提交代码的临时 apply／显式保存行为，不能直接代表未来固件的预览与 Flash 持久化语义。在协议及公共 TS 接口定稿前，不据草案改写 UI 的保存语义，不宣称已接真实硬件。

需要联调时明确：预览与立即持久化、保存完成及失败的含义；同一 dongle 下关联目标的展示；动态能力及容量；错误映射与恢复方式。OTA/RF 的现有占位入口不能当作已实现功能。

## 启动与验证

在 UI worktree 根目录使用 Node.js 22.12 或更高版本执行。

```sh
npm ci
npm run build:packages
npm run dev --workspace @gx-gaming/web -- --host 127.0.0.1 --port 5180 --strictPort
```

开发地址：`http://127.0.0.1:5180/`。端口占用时明确失败，避免静默换端口或停止其他会话进程。

```sh
npm run check:boundaries
npm run format:check
npm run lint
npm run typecheck
npm run test:unit
npm run build
npm run test:e2e --workspace @gx-gaming/web -- --config playwright.ui.config.ts
```

E2E 使用已构建的本目录 `web/dist`，配置在 `4180` 启动独立 preview，端口占用即失败。不要使用默认 E2E 配置复用另一会话的 `4173` 服务。

验收：两个工作目录保持不同分支；UI 的依赖链接不指向原目录；边界、类型、单元测试和构建通过；浏览器覆盖首页、设备切换隔离、能力差异、保存与面板导航。

## 建立时验证记录

- 36 项单元测试通过（SDK 31 项、Vue 5 项），6 项 Chrome E2E 通过。
- 生产构建及 Vue 类型检查、lint、格式与依赖边界检查通过。
- 11 个 workspace 包链接均指向 UI worktree 内部，两个目录的 `node_modules` 独立。
- Browser 插件未提供，使用仓库现有 Playwright/Chrome 流程验证首页、双设备草稿隔离、能力、保存及模块导航；尚未开展视觉改版或真机验证。

## 集成方式

UI 和 protocol 分别提交各自负责的路径。协议侧形成稳定提交后，在 UI 分支合并明确的协议提交，处理公开 API 变化并重新验证；UI 验收后再集成回共同开发分支。所有 merge／cherry-pick 仅在明确的目标工作区执行，不替另一活跃会话切分支或处理未提交文件。

## 2026-12-03 正式页面验证

- 在驱动基线 `b62ef14` 上通过 95 项 SDK 单测、14 项 Vue 单测和 11 项 Chrome 端到端测试。浏览器从生产构建加载轮盘及配置页，覆盖桌面、窄屏和 WebGL 降级。
- 通过模拟 WebHID 验证授权后自动发现、接收器仅返回自身时的等待状态、目标变化、双鼠标 UID 隔离，以及重连恢复草稿。此前真机只读握手的记录见[架构说明](../architecture/overview.md)。
- Blender 复核了四个可编辑源文件及四个 GLB。键鼠检查包含动作和灯区，音频模型检查包含耳罩左右灯区及无线麦正面指示灯。
