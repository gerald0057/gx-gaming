# Deployment

发布入口见[网页发布方案](../docs/architecture/deployment.md)。当前origin在GitHub，优先复用现有Pages workflow；GitLab和独立服务器作为备选。本轮仅整理提交，不执行发布。

```text
deployment/
├── gitlab-pages/  当前 GitLab Pages 发布配置
├── server/        后续 Nginx/Caddy 等静态托管配置
└── container/     可选静态服务器容器
```

所有方式部署同一份 `web/dist/`，具体原则见 [部署方案](../docs/architecture/deployment.md)。
