# Web 架构

## 技术基线

| 项目 | 选择 |
|---|---|
| Framework | Vue 3 Composition API |
| Language | TypeScript Strict |
| Build | Vite |
| Styling | 原生 CSS + CSS Variables |
| State | Composables；达到明确复杂度后再评估 Pinia |
| Unit Test | Vitest |
| Browser Test | Playwright |
| USB | WebHID |
| Output | 纯静态 `dist/` |

## 目录职责

```text
web/src/
├── app/                 启动、路由和全局错误边界
├── components/          无设备业务的通用组件
├── features/
│   ├── mouse/           首版鼠标功能
│   ├── keyboard/        后续扩展占位
│   ├── wireless-mic/    后续无线麦扩展占位
│   └── headset/         后续电竞耳机扩展占位
├── device/              设备、能力和 Profile 领域模型
├── protocol/            编解码、命令和错误映射
├── transport/           WebHID 与 Mock 适配器
├── styles/              设计令牌、布局和动画
└── assets/              本地字体、图形和设备资源
```

## 依赖方向

```text
components/features
        ↓
device/domain
        ↓
protocol/client
        ↓
transport interface
```

禁止反向依赖；`protocol/` 和 `transport/` 不导入 Vue 组件或页面状态。

## 运行状态

| 状态 | UI 行为 |
|---|---|
| Unsupported | 提示使用受支持浏览器 |
| Idle | 显示“连接设备” |
| Permission | 等待浏览器设备选择 |
| Connecting | 禁用修改操作 |
| Ready | 读取能力和活动 Profile |
| Editing | 显示未保存状态 |
| Applying | 暂时禁用冲突操作 |
| Disconnected | 保留编辑副本并提示重连 |
| Error | 显示可恢复动作与错误编号 |

## 多设备与页面状态

- 应用保持单页运行，使用 Hash 路由表达当前设备类型和设备实例，兼容纯静态托管。
- `DeviceKind` 表示鼠标、键盘、无线麦和耳机等类型；设备实例由独立 `deviceId` 标识。
- 同一类型允许同时存在多个物理设备，每个实例独立维护配置草稿、Dirty、Saving 和错误状态。
- 全局设备注册中心只暴露可序列化会话；`HIDDevice` 句柄由 Transport 层私有持有。
- 切换设备类型或物理设备不重新加载页面，不中断其他设备的 WebHID 会话。
- 协议层最终应提供稳定设备 UID；浏览器会话 ID 只作为无法读取 UID 时的临时回退。

## 维护规则

- 组件只接受已类型化的 Props 和事件。
- 协议错误先转换为领域错误，再展示给用户。
- 不在页面组件中拼装 USB 字节帧。
- 不在 Store 中保存 `HIDDevice` 等浏览器原生句柄。
- 大型鼠标示意图优先使用 SVG，热点坐标与业务按键 ID 分离。
- 首版不引入通用表单生成器；稳定重复模式出现后再抽象。
- 依赖升级采用锁文件、合并请求和构建验证，不自动跨 major。

## 浏览器策略

- 首版支持当前稳定版 Chrome/Edge 桌面端。
- 启动时检测 `navigator.hid` 和安全上下文。
- `requestDevice()` 只在明确用户点击事件中调用。
- 已授权设备通过 `getDevices()` 恢复。
- Origin 变更视为重新授权事件。
- Linux 权限问题提供独立诊断说明，不在网页中尝试绕过。
