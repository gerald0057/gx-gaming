# GX-Gaming 分层架构

## 原则

下层可独立打包、脱离 Vue 消费。依赖向下；同层依赖必须显式声明且无环。软件端口不代表已冻结的固件帧格式。

2026-12-04采用[GX HID 3.0](../protocol/hid-protocol-v3.md)：A5帧和物理链路队列不变，Profile／回报率／固定CPI使用RAM状态，扩展配置为打印命令／固定查询值。电量是独立运行状态，不进入配置草稿。最新契约要求所有SET只更新RAM作预览、10独立保存；当前GX代码仍声明无持久化，尚未接入10及扩展SET的真实RAM应用。通用持久化端口不代表GX已经支持。

应用配置和维护协议并行。OTA/RF沿用既有报文，不随3.0重设计。业务协议中不增加通用RPC、TLV或共享codec层。

## 当前源码

```text
packages/
├── transport/hid/                       # L1：ReportChannel；./webhid 为浏览器入口
├── protocol/
│   ├── business/contracts/              # L2：可替换配置端口
│   ├── business/gx/                     # L2：A5帧、命令编解码与共享请求队列
│   └── maintenance/                     # L2：独立私有维护端口
├── feature/
│   ├── config/                          # L3：校验、复制与配置操作
│   └── maintenance/
│       ├── ota/                         # L3：升级服务接口
│       └── rf-test/                     # L3：测试服务接口
└── device/
    ├── contracts/                       # L4：身份、定义、泛型快照
    ├── model/mouse/                     # L4：鼠标类型、默认值与统一校验
    ├── definition/reference-mouse/      # L4：纯配置端口测试夹具
    ├── definition/gx-mouse/             # L4：真实鼠标适配与可选HID模拟器
    └── runtime/                         # L4：会话、管理器与模式
web/src/
├── app/                                 # L5：装配与路由
├── bindings/vue/                        # L5：订阅与交互错误展示
├── features/orbit/                      # L5：设备轮盘、三维渲染与常用设置
├── features/mouse/                      # L5：完整鼠标配置面板
└── components/                          # L5：通用 UI
```

目标分层图见 [SVG](layered-architecture-proposal.svg)。具体A5业务codec已位于 business/gx；HID模拟器和真实WebHID复用相同协议客户端。

## 状态与隔离

每台设备有稳定 UID、独立配置服务和会话。快照不包含原生句柄，订阅者得到副本。配置值必须支持 `structuredClone`；定义通过 `isConfigurationEqual` 注入模型的比较规则，运行时不假设配置采用 JSON。设备报告值和本地测试输入分别维护；GX打印ACK不代表硬件生效。通用持久化型号的保存捕获版本，较早的提交完成不会覆盖较新的编辑。

配置操作按设备串行，先排入写入队列再通知订阅者，允许订阅者继续发起编辑。连接和断开在独立的生命周期队列中执行；断开使旧连接代次失效，迟到响应不能改变当前会话，异步打开完成后也会依次关闭。写入失败保留草稿和错误信息。GX重新读取／重连丢弃本地测试输入并恢复设备报告值，不重放；通用持久化型号按其定义处理草稿。订阅回调异常不会中断状态更新或资源清理。

通用维护服务接口预留状态机，当前GX设备不开放维护操作。接口流程先进入 preparing 并收敛配置队列，再进入 ota/rf-test；执行期间拒绝重连。维护结束后处于 recovering，必须重新连接确认状态才能恢复配置。HID 的独占租约隔离通道发送和接收，WebHID 适配器按原生句柄限制多个 host 重复占用；同一物理资源上的多个端点仍需由真实设备定义统一装配，不能靠 VID/PID 推断同一设备。

## 当前实现与待确认项

- 已实现：通用HID、WebHID、A5协议、能力发现、鼠标设备定义、HID模拟器、RAM配置与打印测试闭环、多设备会话和Vue绑定。
- 已定义接口：业务配置端口、维护请求端口、OTA 与 RF 服务。
- 已确定方向：3.0两级能力、部分字段写入和06电量通知预留；不复刻 REA 配置限制，OTA/RF 按原协议保留。
- 尚未实现：现有OTA/RF适配和维护界面；3.0没有键盘配置codec，GX MK目前提供本地预览，真实键盘型号适配待开发。3.0尚未进行实机验证，旧1.0实机结果仅为历史证据，A5固件处理实现不在本仓库中。
- 已定义：3.0帧、命令和模拟能力容量；06电量通知仅预留，SDK尚未实现接收、固件尚未发送。待实现：全部SET真实RAM应用、10独立Flash保存及真实电量来源；维护的镜像、Boot 和 RF 细节按现有 SDK，不重新分配命令或 ReportID。

## 工程验证

根 workspace 管理版本与构建。包通过公开 exports 消费，TypeScript references 按直接依赖构建；生产源码不使用跨包相对导入。包依赖、上下层关系和依赖环由 `tools/check-boundaries.mjs` 检查。

`tools/verify-packages.mjs` 在临时目录消费打包后的 SDK，验证核心声明不需要 DOM/Vue，并执行一次配置闭环。

2026-12-03 已完成接收器只读通信验证：A700:1000、usagePage 00FF、usage 0001、64B Input/Output、无ReportID。浏览器完成版本握手和设备发现；通过Vendor HID复核GET_PROTOCOL_VERSION、GET_INFO、LIST_TARGETS，均返回error_code=00，command与seq匹配。协议为1.0，固件为1.0.0，设备类型为接收器，feature_mask为0x00030000。

该次目标列表仅返回接收器自身（target=0、kind=3、online=1），没有在线鼠标；原鼠标入口因此提示“No supported mouse target was found”，不能据此判定dongle握手失败。集成后的入口保留接收器链路并显示等待鼠标上线，该场景另通过模拟WebHID回归验证。本次未验证鼠标配置，也未执行配置写入、OTA或RF操作。

## 设备侧变化与断开

GX规范没有双保存模式、PREVIEW标志、Flash快照读取或配置通知。所有SET均只改RAM，独立10写Flash；当前SDK／固件尚未接入保存，扩展配置仍打印测试。编辑携带上一份本地输入作为差量基线，仅发送此次改动。失败后阻止后续写入，显式重新读取后恢复；重连按UID识别设备，不恢复并重放旧输入。

3.0当前实现仅有请求／响应；文档预留06/flags04电量通知，Battery bit2实现状态差异见联合契约，上位机接收通路尚未实现。没有目标或配置通知。目标变化通过显式重新发现或HID重连触发；关闭旧通道并重新核对UID，不重发旧写入。WebHID适配器通过onDevicesChanged提供不含原生事件和句柄的设备变更通知，上层重新枚举已授权设备。普通单设备断开则取消该目标的配置批次和未开始请求，保留兄弟设备的连接；失败宏上传检查偏移并尝试释放上传缓冲。已提交到设备的请求不能撤回，结果按设备响应和后续读回确定。
