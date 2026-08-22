# GX-Gaming 总体方案

## 1. 方案概述

GX-Gaming 使用静态 Web 应用直接配置本机 USB 设备：

```text
GitLab Pages / 独立静态服务器
                │ HTTPS
                ▼
        Vue Web 配置应用
                │ WebHID
                ▼
        Vendor Config HID
                │
                ▼
          设备配置服务
     ├─ Profile   ├─ CPI
     ├─ 回报率    ├─ 按键映射
     ├─ 宏        └─ 持久化

标准 Mouse/Keyboard HID ─────────> 操作系统输入栈
```

网页不参与实时输入路径；关闭网页后，设备继续正常工作。

## 2. 目标与边界

### 当前目标

- Vue 3、TypeScript、Vite 静态单页应用。
- GitLab Pages 自动构建与发布。
- Chrome/Edge 桌面浏览器通过 WebHID 配置设备。
- 首版支持鼠标：CPI、回报率、Profile、按键映射和宏。
- 同一 `dist/` 可部署到 GitLab Pages、Nginx、Caddy、对象存储或容器。

### 暂不包含

- 网页转发鼠标实时输入。
- 自定义 PC 内核驱动。
- Safari、Firefox 的原生 USB 配置支持。
- 用户账户、云同步和远程设备控制。
- 键盘、无线麦和电竞耳机的实际功能实现。

## 3. 关键设计决策

| 主题 | 决策 |
|---|---|
| USB 输入 | 使用标准 HID，由操作系统处理 |
| USB 配置 | 使用独立 Vendor-defined HID Interface |
| 浏览器通信 | WebHID，请求必须由用户动作触发 |
| Web 框架 | Vue 3 Composition API + TypeScript |
| 样式 | 原生 CSS、设计令牌，不引入重型 UI 库 |
| 页面形态 | 静态 SPA，优先 Hash Router 或无路由首版 |
| 协议 | 固定小帧头 + TLV + 命令域 |
| 配置保存 | RAM 预览、校验、原子提交、延迟写 Flash |
| 部署契约 | `dist/` 是唯一可部署产物 |
| 环境差异 | 通过外部运行时配置处理，不编入业务模块 |

## 4. 软件分层

```text
Presentation
  ├─ App Shell
  ├─ Device Center
  └─ Mouse Workspace

Domain
  ├─ Device Model
  ├─ Capability Model
  ├─ Profile Model
  └─ Mouse Configuration

Device SDK
  ├─ Device Client
  ├─ Command Service
  ├─ Protocol Codec
  └─ Transport Interface
       ├─ WebHID Transport
       └─ Mock Transport
```

约束：UI 不直接调用 `navigator.hid`；协议层不依赖 Vue；Mock 与真机使用相同 Device SDK。

## 5. 设备能力模型

网页连接后先读取能力，再生成配置项：

| 能力组 | 示例 |
|---|---|
| Identity | 型号、固件版本、序列号策略 |
| Profile | 数量、活动 Profile、板载存储能力 |
| Sensor | CPI 范围、步长、档位数、X/Y 独立能力 |
| Performance | 支持的回报率、传感器能力 |
| Buttons | 数量、物理位置、可绑定动作类型 |
| Macro | 槽位数、最大长度、循环限制 |
| Optional | 灯效、电量、无线状态、固件升级 |

前端不得假设所有型号具有相同 CPI、按键数或 Profile 数量。

## 6. 数据与状态

```text
设备当前配置
   │ READ
   ▼
Web 编辑副本
   │ BEGIN_EDIT
   ▼
设备 RAM 暂存配置
   ├─ APPLY_TEMPORARY
   ├─ VALIDATE
   ├─ COMMIT  ──> Flash
   └─ ABORT   ──> 原配置
```

- UI 始终区分：设备值、编辑值、未保存状态。
- Flash 保存使用版本号、CRC 和原子切换。
- Profile 切换或宏中断时，固件负责释放残留按键状态。

## 7. 可扩展路径

```text
设备中心
├─ Mouse      当前实现
├─ Keyboard   后续独立 Feature 模块
└─ Audio      后续独立 Feature 模块
```

新增设备品类只增加：能力定义、命令域、领域模型和页面模块，不修改 WebHID Transport 与基础帧协议。

## 8. 质量门槛

- TypeScript Strict 无错误。
- 协议 C/TypeScript 使用同一组测试向量。
- Mock 模式覆盖无硬件开发。
- 页面构建不依赖 GitLab 专用环境变量。
- 生产包不加载第三方运行时脚本。
- GitLab Pages 与普通静态服务器使用同一构建产物验证。
- USB 异常、断开、超时和配置回滚具有明确 UI 状态。

## 9. 关联文档

- [Web 架构](web.md)
- [鼠标公版功能模型](mouse-reference.md)
- [GX Gaming Logo 规范](brand-logo.md)
- [USB 配置协议](usb-protocol.md)
- [UI 与交互规范](ui-design.md)
- [部署方案](deployment.md)
- [安全边界](security.md)
