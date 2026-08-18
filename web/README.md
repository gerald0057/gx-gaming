# Web

Vue Web 应用的预留目录。本阶段不包含实现代码。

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
