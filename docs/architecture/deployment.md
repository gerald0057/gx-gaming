# 部署方案

## 核心部署契约

```text
源码 ──> npm scripts ──> dist/ ──> 任意 HTTPS 静态托管
```

`dist/` 是唯一部署接口。Web 业务代码不感知 GitLab CI、Pages、Nginx 或容器。

## 当前：GitLab Pages

```text
Push / Merge Request
        │
        ▼
GitLab Runner
  ├─ 安装锁定依赖
  ├─ 类型检查
  ├─ 单元测试
  ├─ 生产构建
  └─ 产出 dist/
        │
        ▼
GitLab Pages HTTPS
```

约束：

- 默认分支发布生产环境。
- Merge Request 只执行检查，预览环境作为可选项。
- Pages 发布目录直接指向 `dist/`。
- 生产域名一旦用于 WebHID，应保持稳定。
- GitLab Pages 项目路径部署时使用相对资源基址。

## 后续：独立服务器

迁移只替换 `dist/` 的托管位置：

```text
方案 A：dist/ ──> Nginx/Caddy 目录
方案 B：dist/ ──> 对象存储 + CDN
方案 C：dist/ ──> 轻量静态服务器容器
```

不改变：

- Vue 组件和领域模型。
- WebHID Transport。
- USB 配置协议。
- 构建命令和构建产物。
- 页面与设备之间的数据路径。

仅新增或替换：

- TLS 证书与域名。
- 静态服务器配置。
- 缓存、压缩和安全响应头。
- 发布流水线的上传步骤。

## 为迁移预留的设计

| 问题 | 处理方式 |
|---|---|
| 子路径与根路径 | 资源使用相对基址 |
| SPA 刷新 | 首版使用 Hash Router 或单页导航 |
| 环境配置 | 外部运行时配置文件，不写入组件 |
| 固件下载地址 | 运行时配置提供相对或绝对 URL |
| GitLab 变量 | 只用于流水线，不在应用内读取 GitLab 专属变量 |
| 缓存 | HTML/运行时配置短缓存，哈希资源长缓存 |
| 回滚 | 保留可部署的历史 `dist/` 制品 |

## 运行时配置

预留一个部署时可替换的配置文件，内容只包含非秘密信息：

```text
app name
release channel
firmware manifest URL
support URL
telemetry enable flag
```

禁止在其中放置密钥、设备万能口令或固件签名私钥。

## HTTPS 与 Origin

- WebHID 运行在安全上下文。
- 默认 GitLab Pages 域名可用于研发验证。
- 产品化前尽早绑定固定自定义域名。
- 更换域名等于更换 Origin，用户需要重新授权设备。
- 自建服务器必须使用浏览器信任的有效证书。

## 服务器静态托管要求

| 能力 | 要求 |
|---|---|
| TLS | 必需 |
| HTTP/2 或 HTTP/3 | 推荐，非功能依赖 |
| Brotli/Gzip | 推荐 |
| MIME | JS、CSS、SVG、Wasm 等类型正确 |
| Cache-Control | HTML 与配置短缓存，哈希资产长缓存 |
| CSP | 只允许本站脚本和必要连接 |
| Clickjacking | 禁止非预期 iframe 嵌入 |
| Logs | 不记录 USB 配置内容和按键数据 |

## 发布与回滚

```text
build-id / commit SHA
      ├─ dist artifact
      ├─ test report
      └─ release metadata
```

- 每个发布产物可追溯到 Commit。
- 部署不在服务器现场重新构建。
- 回滚直接重新发布上一份已验证 `dist/`。
- 生产发布前执行真实设备冒烟测试。

## 迁移验收

同一份 `dist/` 同时通过：

1. GitLab Pages 加载与资源路径检查。
2. 普通静态服务器加载检查。
3. 设备连接、读取、临时应用和保存。
4. 刷新、断网缓存和重新授权提示。
5. 版本展示与制品回滚。
