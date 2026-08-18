# Phase 0：工程基线

> 状态：本地工程基线完成，待 GitLab CI/Pages 验证

## 目标

建立可持续开发、评审和发布的项目基线，不实现产品功能。

## 前置条件

- 产品首版范围确认为鼠标。
- 确认目标浏览器为 Chrome/Edge 桌面版。
- 确认设备将提供独立 Vendor Config HID Interface。

## 工作项

- 建立 Vue 3、TypeScript、Vite 项目。
- 开启 TypeScript Strict、Lint、Format 和基础测试。
- 建立模块边界：UI、Domain、Protocol、Transport。
- 建立 Mock Transport 和设备能力样例。
- 建立 GitLab Merge Request 检查流水线。
- 固化 Commit、分支、版本和文档更新规则。
- 记录关键架构决策，避免实现阶段反复摇摆。

## 交付物

- 可启动但不含真实设备功能的 Web 骨架。
- 类型检查、单元测试和生产构建命令。
- 基础 CI 检查。
- Mock 设备数据和错误状态。
- 更新后的架构文档。

## 验收标准

- 新环境按 README 可完成安装、检查和构建。
- UI、协议与 Transport 没有反向依赖。
- CI 对不合格提交返回失败。
- 生产构建只生成静态 `dist/`。
- 无 GitLab 专用 API 进入业务代码。

## 退出条件

工程基线通过评审，后续 UI 与协议开发可并行但不互相阻塞。
