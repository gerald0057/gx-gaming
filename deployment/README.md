# Deployment

部署资产的预留目录。

```text
deployment/
├── gitlab-pages/  当前 GitLab Pages 发布配置
├── server/        后续 Nginx/Caddy 等静态托管配置
└── container/     可选静态服务器容器
```

所有方式部署同一份 `dist/`，具体原则见 [部署方案](../docs/architecture/deployment.md)。
