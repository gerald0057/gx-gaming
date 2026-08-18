# Web

GX-Gaming Vue 3 Web 配置应用。当前使用 Mock Transport 开发设备中心和鼠标配置体验，尚未接入真实 WebHID。

## 开发命令

```text
npm ci
npm run dev
```

## 质量检查

```text
npm run format:check
npm run lint
npm run typecheck
npm run test:unit
npm run build
```

E2E 测试默认使用本机 Chrome：

```text
npm run test:e2e
```

```text
web/
├── src/
│   ├── app/                 应用启动、路由和全局边界
│   ├── components/          通用 UI 组件
│   ├── features/
│   │   ├── mouse/           鼠标功能
│   │   ├── keyboard/        键盘扩展
│   │   └── audio/           电竞麦克风扩展
│   ├── device/              设备领域模型
│   ├── protocol/            TypeScript 协议实现
│   ├── transport/           WebHID 与 Mock Transport
│   ├── styles/              设计令牌和样式
│   └── assets/              本地资源
├── public/                  不经构建处理的静态资源
└── tests/
    ├── unit/
    ├── integration/
    └── e2e/
```

依赖方向和维护规则见 [Web 架构](../docs/architecture/web.md)。
