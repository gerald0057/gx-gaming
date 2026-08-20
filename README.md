# GX-Gaming

GX-Gaming 是面向电竞键鼠及后续音频设备的 Web 配置平台。

设备通过 USB 连接 PC：标准 HID 接口继续承担实时输入，独立的 Vendor HID 接口承担配置；用户通过浏览器访问 Vue 应用，并使用 WebHID 完成 CPI、回报率、按键、宏和 Profile 等配置。

## 当前状态

- 已完成基础目录规划和方案文档。
- Phase 0 正在执行：Vue 工程、Mock Transport、测试和 GitLab CI 已建立。
- 当前部署目标为 GitLab Pages。
- 架构保证同一份静态构建产物可迁移到独立服务器。
- 首个设备品类为鼠标；键盘、无线麦和电竞耳机保留可导航的扩展边界。
- 设备类型与物理设备实例分离，同类多个设备可同时连接并独立编辑。

## 方案入口

- [总体架构](docs/architecture/overview.md)
- [Web 架构](docs/architecture/web.md)
- [USB 配置协议](docs/architecture/usb-protocol.md)
- [UI 与交互规范](docs/architecture/ui-design.md)
- [部署方案](docs/architecture/deployment.md)
- [安全边界](docs/architecture/security.md)
- [本地开发环境与 Doctor](docs/development/environment.md)
- [Roadmap 总览](docs/roadmap/README.md)

## 环境检查

```text
tools/doctor
```

该工具只执行只读诊断，不安装依赖或修改系统配置。

## Web 开发

```text
cd web
npm ci
npm run dev
```

生产校验：

```text
npm run format:check
npm run lint
npm run typecheck
npm run test:unit
npm run build
```

## 目录结构

```text
gx-gaming/
├── docs/           方案与分阶段 Roadmap
├── web/            Vue Web 应用预留目录
├── protocol/       协议规范与跨语言测试向量
├── firmware/       设备端配置服务边界
├── deployment/     GitLab Pages 与服务器部署资产
└── tools/          调试、协议检查和设备辅助工具
```

目录中的 `.gitkeep` 仅用于在尚未生成代码时保留结构。
