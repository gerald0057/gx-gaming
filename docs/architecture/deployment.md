# 网页发布方案

更新：2026-12-05。当前为通信开发预览版，本轮仅整理本地提交，不推送、合并主分支或执行发布。

## 当前工程与发布范围

- origin为 `github.com/gerald0057/gx-gaming`，当前开发分支 `codex/layered-web-driver`；仓库已有GitHub Pages workflow和GitLab Pages配置。
- Vue／Vite静态产物为 `web/dist/`，不是仓库根目录的dist。资源基址为 `./`，页面使用Hash导航，可用于项目子路径部署。
- 发布轮盘、能力裁剪、WebHID授权／发现和当前鼠标通信测试界面；保留通信测试说明。
- SDK尚未实现06通知接收、10 Flash保存；扩展SET仍仅打印，GET固定。不能宣传为全部设置已应用或已保存。
- 固件已接原维护入口，但网页OTA／RF的codec、模式切换和重枚举尚未接入。最新电量mask05与通知未实现的差异见[共同契约](../protocol/mouse-usb-loopback-contract.md)。这些能力不列入本次发布通过范围。

## 首选：使用现有GitHub Pages

当前远端已在GitHub，优先复用 `.github/workflows/pages.yml`，不迁移仓库、不引入服务器或后端。需要自定义构建的Vite项目可通过GitHub Actions上传构建产物并部署。[GitHub官方说明](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages)

现有workflow在push到main或手动触发时执行：安装锁定依赖、格式／lint／分层／单测、构建，随后上传 `web/dist/` 并部署。build脚本包含Vue类型检查。当前workflow不跑Chrome E2E和SDK独立消费；本轮先本地验证，正式产品发布前再补CI门禁。没有native工具时，7项C联调会跳过，不能把CI单测绿色当作固件联调已运行。

实施顺序：

1. 本轮分组提交保留在开发分支，先评审代码和开发预览版范围。
2. 准备发布时，由维护者检查仓库Settings → Pages，将Source设为GitHub Actions；确认账户／仓库支持Pages及Actions部署权限。当前未读取或修改这些远端设置。[发布源配置](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)
3. 推送开发分支，完成PR评审。确认发布后再合并main；现有main-push workflow会自动部署。手动触发同样会发布，不作为只读检查。
4. Pages使用workflow产出的URL。若使用默认项目域名，预计为 `https://gerald0057.github.io/gx-gaming/`；这只是预期地址，本轮未确认站点已存在或可访问。
5. 记录发布commit和对应Actions run。开发预览版通过HTTPS页面验收后再分发地址。

## 页面验收

- HTTPS打开首页和Hash子页面；刷新后JS／CSS／GLB／灯区纹理无404，三维场景或降级界面正常。
- 使用桌面Chrome／Edge验证WebHID入口；以 `navigator.hid` 实际检测为准，不将移动端、Firefox或Safari列为已支持设备连接的平台。WebHID需要安全上下文及用户授权。[Chrome WebHID说明](https://developer.chrome.com/docs/capabilities/hid)
- 授权只由用户主动操作触发；Linux按[udev规则](../../contrib/udev/README.md)配置Vendor接口权限。
- 发布后的3.0实物设备先只读验证版本、UID、能力、电量与重连；SET只在测试固件及明确测试范围下验收。旧1.0实机记录不替代新协议验收。
- 确认通信测试提示、未知电量、打印ACK含义、失败后重新读取及多UID隔离。通知、Flash保存、OTA／RF另行实现并验收。
- 当前没有Service Worker离线方案，不承诺首次加载或刷新时断网可用。Three.js场景块约640kB（gzip162kB）的构建提示仍存在，先验证实际加载再按需要优化。

## 制品与回滚

只发布 `web/dist/`，不上传源码、node_modules、固件native程序、测试输出或本机配置。原生USB通信发生在浏览器与本机设备之间，不需要业务服务器。

同一份构建制品对应一个commit；保留Actions run及其制品，在保留期内可按平台支持方式重新部署旧产物。不要把“重新运行旧构建”写成“部署完全相同的制品”。若旧产物已过期，回退main到已验证版本的变更需另行审核，再重建发布并重新冒烟。

正式产品应尽早确定固定HTTPS域名。域名或端口变化会改变Origin，设备授权需重新确认；不要在发布后频繁切换入口。[WebHID权限与安全上下文](https://developer.chrome.com/docs/capabilities/hid)

## 备选托管

| 方式 | 当前资产 | 使用条件 |
|---|---|---|
| GitHub Pages | `.github/workflows/pages.yml` | 当前origin，最短发布路径 |
| GitLab Pages | `.gitlab-ci.yml` | 迁移／镜像到GitLab后确认Pages和Runner可用；现有tag为my-gitlab-runner |
| Nginx／Caddy | 同一份web/dist | 需要独立域名或内网发布时增加TLS和静态托管配置 |

GitLab现有流程将 `web/dist/` 移到 `public/`；部署语法需以目标实例版本核验，不能假定只有CI文件就已开通Pages。[GitLab Pages说明](https://docs.gitlab.com/user/project/pages/)

自建静态托管时HTML短缓存、哈希资源长缓存并启用压缩；仅部署前端时不增加账户服务、数据库或固件升级后端。运行时配置／固件清单等属于未来需求，当前未实现，不作为本次上线前置。
