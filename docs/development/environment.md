# 本地开发环境与 Doctor

## 用途

`tools/doctor` 是无 npm 依赖的 Bash 检查工具，可在 Web 工程尚未生成时运行。

```text
tools/doctor
tools/doctor --strict
tools/doctor --help
```

默认模式只在必需条件失败时返回非零；`--strict` 会将警告也视为非零结果，适合 CI 或开发环境验收。

## 检查项

| 类别 | 内容 | 级别 |
|---|---|---|
| Shell | Bash 可用性 | 必需 |
| Git | Git、仓库、分支、工作区、origin | Git 必需，其余提示 |
| Node | `.nvmrc` 指定的最低 major | 必需 |
| npm | npm 可用性 | 必需 |
| Web 工程 | package、lockfile、node_modules | 按阶段提示 |
| Browser | Chrome、Edge 或 Chromium | 真机开发警告 |
| TLS | OpenSSL | HTTPS 测试提示 |
| Linux USB | udev、hidraw 访问权限 | 真机开发警告 |
| Workspace | 可用磁盘空间 | 警告 |

## 当前基线

- Node.js：22.12 或更新的稳定偶数版本。
- Vue：3.5.x。
- Vite：8.x。
- TypeScript：6.0.x；待 ESLint 工具链正式支持后再评估 TypeScript 7。
- npm：使用 lockfile 固定完整依赖树。
- Git：能够读取和提交当前仓库。
- 浏览器：支持 WebHID 的 Chrome、Edge 或 Chromium 桌面版。
- Linux 真机调试：可能需要针对 GX VID/PID 的 udev 规则。

具体版本以根目录 `package.json`、`package-lock.json` 和各工作区的 `package.json` 为准。

## 结果解释

| 标记 | 含义 |
|---|---|
| PASS | 已满足 |
| WARN | 当前可继续，但对应功能可能受限 |
| FAIL | 核心开发条件缺失 |
| INFO | 环境信息或尚未进入对应阶段 |

没有连接 USB 设备属于 INFO，不视为环境错误；存在 `hidraw` 设备但无读写权限属于 WARN。

## 后续扩展

当项目进入实现阶段，Doctor 可继续增加以下检查：

- `npm ci` 后依赖一致性。
- Vue 类型检查和生产构建脚本是否存在。
- Playwright 浏览器安装状态。
- GX 设备 VID/PID 与 udev 规则匹配。
- GitLab Pages 远端和发布权限。

Doctor 只进行只读诊断，不安装依赖、不修改权限，也不自动配置 Git remote。
