# GX-Gaming

面向鼠标、键盘及后续音频设备的 Web 配置平台。源码采用 npm workspace 和多级目录，设备逻辑不依赖 Vue。

## 当前状态

- 已实现固定64B的A5上位机协议、全部分组命令编解码、按物理链路排队、设备发现和payload目标路由。
- GX HID 3.0：Profile、回报率和固定CPI选择保留当前RAM状态；改键、宏、灯效、Sensor仅打印应答，GET返回固定测试值。只读电量独立于配置；06电量通知已文档预留，当前固件不发送、SDK接收未实现；最新规范为全部SET仅RAM预览、10独立保存Flash（尚未实现）；无Power超时、PREVIEW标志或Flash快照读回。
- 正式首页采用设备轮盘，鼠标配置通过独立UID会话接入。点击“连接设备”中的“体验演示设备”或访问 `?demo=1` 可加载两台经过同一HID协议链路的模拟鼠标。
- 配对设置可修改VID/PID、usagePage/usage和五个按键的control编号，并保存到当前浏览器。默认值来自gx83xx_sdk的mouse_demo及板级定义。
- 按UID隔离设备和本地测试输入。重新读取／重连恢复设备报告值，不重放测试输入；目标变化先关闭旧路由并重新核对UID。
- OTA/RF保留原协议和独立接口，页面尚未启用。3.0需配套固件；本轮先进行native C/TS和浏览器联合验证，不烧录或操作真实设备。
- 已完成A700:1000接收器的只读版本握手、身份读取和目标枚举。仅连接dongle时保留链路并等待鼠标上线；已授权设备通过HID适配器的变更通知重新发现。旧1.0已完成鼠标USB通信测试，不能作为3.0实机验证证据。
- 四款设备使用独立三维资产；GX MK与离线鼠标提供浏览器本地预览，音频设备保留概念展示。真实鼠标支持常用设置与完整配置面板，本地测试输入与设备报告值分开展示。

## 分层

| 层级 | 源码 | 职责 |
|---|---|---|
| L5 | `web/src/app`、`bindings/vue`、`features` | 装配、展示和 Vue 绑定 |
| L4 | `packages/device/{contracts,model,definition,runtime}` | 身份、型号校验、多设备会话与模式；`definition/gx-mouse`适配协议设备 |
| L3 | `packages/feature/config` | 框架无关配置服务 |
| L3 | `packages/feature/maintenance/{ota,rf-test}` | 独立维护功能接口，等待固件约定 |
| L2 | `packages/protocol/business/{contracts,gx}` | 可替换配置端口与A5协议实现 |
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

`test:unit` 包含 Node 环境 SDK 测试和 Vue 组件测试。`verify:packages` 将 SDK 包打包到临时目录，在仓库外离线安装，并用仅 ES2022 的 TypeScript 配置及 Node 验证发现／固定CPI／RAM配置流程，不安装 Vue。

生产产物为 `web/dist/`，可静态部署。GitLab/GitHub 流水线使用根目录锁文件；本轮未执行远端发布。滑块在完成一次操作后提交，避免拖动过程反复发送命令。

## 模块使用

每个可消费叶子包都有自己的 `package.json`、`src`、`dist` 和公开 exports。通过 `@gx-gaming/*` 入口引用，禁止跨包相对路径或私有源码导入。目录只是分组，不新增一层依赖。

`npm run check:boundaries` 检查生产源码中的静态/动态/类型导入、声明依赖、公开入口、向上依赖和依赖环。新增或移动包时同步更新根 workspaces、TypeScript references 和包的 `gxLayer`。

[Web 说明](web/README.md) · [HID Protocol 3.0](docs/protocol/hid-protocol-v3.md) · [HID/协议边界](docs/architecture/usb-protocol.md) · [联合联调契约](docs/protocol/mouse-usb-loopback-contract.md) · [开发环境](docs/development/environment.md)
