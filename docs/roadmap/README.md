# GX-Gaming Roadmap

Roadmap 按可独立验收的阶段拆分。每个阶段使用独立文档，完成一个阶段不等于必须立即启动下一阶段。

| 阶段 | 目标 | 主要结果 |
|---|---|---|
| [Phase 0](phase-0-foundation.md) | 工程基线 | 规范、决策、质量门槛 |
| [Phase 1](phase-1-ui-prototype.md) | 鼠标 UI 原型 | Mock 驱动的现代化配置页面 |
| [Phase 2](phase-2-protocol.md) | USB 配置协议 | 协议规范、编解码和模拟器 |
| [Phase 3](phase-3-webhid-mouse.md) | 真机 WebHID | 固定CPI、回报率和通信闭环 |
| [Phase 4](phase-4-mouse-features.md) | 完整鼠标功能 | Profile、按键映射和宏 |
| [Phase 5](phase-5-gitlab-release.md) | GitLab 正式发布 | HTTPS、CI/CD、发布与回滚 |
| [Phase 6](phase-6-server-readiness.md) | 服务器迁移准备 | 同产物跨托管环境验证 |
| [Phase 7](phase-7-device-expansion.md) | 品类扩展 | 键盘、无线麦和电竞耳机框架 |

## 全局原则

- 先形成可运行闭环，再增加功能面。
- 协议、领域模型、Transport 与 UI 保持单向依赖。
- 每阶段必须具有 Mock 或自动化验证手段。
- 阶段交付必须更新对应方案文档。
- 未满足退出条件时，不把问题延后到下一个阶段掩盖。
