# GX-Gaming

面向鼠标、键盘及后续音频设备的 Web 配置平台。源码采用 npm workspace 和多级目录，设备逻辑不依赖 Vue。

## 当前状态

- 已提取通用 HID 通道、WebHID 平台适配、配置服务、鼠标模型、参考设备定义与设备会话运行时。
- 页面通过 Vue 绑定订阅可序列化快照；应用入口选择设备定义并持有会话生命周期。
- 当前 UI 使用两台虚拟参考鼠标。参考设备区分临时配置和持久配置，断开后丢弃临时应用。
- 业务协议、维护协议及 OTA/RF 包的公共接口已经分离；真实固件帧、命令与维护流程尚未确认，未提供真机 codec。
- 通用 WebHID 可编程使用，但当前页面不使用虚拟 VID/PID 去匹配或操作真实硬件。

## 分层

| 层级 | 源码 | 职责 |
|---|---|---|
| L5 | `web/src/app`、`bindings/vue`、`features` | 装配、展示和 Vue 绑定 |
| L4 | `packages/device/{contracts,model,definition,runtime}` | 身份、型号校验、多设备会话与模式 |
| L3 | `packages/feature/config` | 框架无关配置服务 |
| L3 | `packages/feature/maintenance/{ota,rf-test}` | 独立维护功能接口，等待固件约定 |
| L2 | `packages/protocol/business/contracts` | 可替换业务配置端口 |
| L2 | `packages/protocol/maintenance` | 独立私有维护请求端口 |
| L1 | `packages/transport/hid` | Report 通道、独占租约、超时和 WebHID |

应用配置依赖业务协议，OTA/RF 依赖维护协议；两套协议互不依赖。只有 HID 的 WebHID 入口访问浏览器设备句柄。标准鼠标/键盘输入继续由操作系统处理。

[分层框图](docs/architecture/layered-architecture-proposal.svg)描述目标架构；[分层说明](docs/architecture/overview.md)记录实际实现边界。

## 开发

使用 Node.js 22.12 或更新的稳定偶数版本，在仓库根目录运行：

```sh
npm ci
npm run dev
```

```sh
npm run format:check
npm run lint
npm run check:boundaries
npm run typecheck
npm run test:unit
npm run verify:packages
npm run build
npm run test:e2e
```

`test:unit` 包含 Node 环境 SDK 测试和 Vue 组件测试。`verify:packages` 将 SDK 包打包到临时目录，在仓库外离线安装，并用仅 ES2022 的 TypeScript 配置及 Node 验证读取/编辑/保存流程，不安装 Vue。

生产产物为 `web/dist/`，可静态部署。GitLab/GitHub 流水线使用根目录锁文件；本轮未执行远端发布。

## 模块使用

每个可消费叶子包都有自己的 `package.json`、`src`、`dist` 和公开 exports。通过 `@gx-gaming/*` 入口引用，禁止跨包相对路径或私有源码导入。目录只是分组，不新增一层依赖。

`npm run check:boundaries` 检查生产源码中的静态/动态/类型导入、声明依赖、公开入口、向上依赖和依赖环。新增或移动包时同步更新根 workspaces、TypeScript references 和包的 `gxLayer`。

[Web 说明](web/README.md) · [HID/协议边界](docs/architecture/usb-protocol.md) · [开发环境](docs/development/environment.md)
