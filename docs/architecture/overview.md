# GX-Gaming 分层架构

## 原则

下层可独立打包、脱离 Vue 消费。依赖向下；同层依赖必须显式声明且无环。软件端口不代表已冻结的固件帧格式。

2026-12-02 方案已简化为[公版配置与现有维护协议](../superpowers/specs/2026-12-02-public-driver-protocol-design.md)：配置全功能且可裁剪，通过 flags.PREVIEW 控制立即写入或 RAM 预览，SYNC_FLASH 同步落盘；能力发现只提供逻辑控制。OTA/RF 沿用现有 FF/F0/F1／SDK 线协议，不重新设计。

详细字段见 [GX HID Protocol v1 简化版](../protocol/hid-protocol-v1.md)，当前为 V1.0-draft.5。A5 固定业务帧与顺序队列直接放在 business/gx，不引入 protocol/common、TLV Schema 或通用 RPC。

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

每台设备有稳定 UID、独立配置服务和会话。快照不包含原生句柄，订阅者得到副本。配置值必须支持 `structuredClone`；定义通过 `isConfigurationEqual` 注入模型的比较规则，运行时不假设配置采用 JSON。设备确认值和编辑草稿分别维护；保存捕获版本，较早的提交完成不会覆盖较新的编辑。

配置操作按设备串行，先排入写入队列再通知订阅者，允许订阅者继续发起编辑。连接和断开在独立的生命周期队列中执行；断开使旧连接代次失效，迟到响应不能改变当前会话，异步打开完成后也会依次关闭。写入失败保留草稿和错误信息。重新连接读取设备值，同时保留未保存草稿。订阅回调异常不会中断状态更新或资源清理。

维护操作先进入 preparing 并收敛配置队列，再进入 ota/rf-test；执行期间拒绝重连。维护结束后处于 recovering，必须重新连接确认状态才能恢复配置。HID 的独占租约隔离通道发送和接收，WebHID 适配器按原生句柄限制多个 host 重复占用；同一物理资源上的多个端点仍需由真实设备定义统一装配，不能靠 VID/PID 推断同一设备。

## 当前实现与待确认项

- 已实现：通用HID、WebHID、A5协议、能力发现、鼠标设备定义、HID模拟器、配置读写与Flash验证、多设备会话和Vue绑定。
- 已定义接口：业务配置端口、维护请求端口、OTA 与 RF 服务。
- 已确定方向：简化的新配置协议和帧内写入控制；不复刻 REA 配置限制，OTA/RF 按原协议保留。
- 尚未实现：现有OTA/RF适配和维护界面；键盘命令已有codec，GX MK目前提供本地预览，真实键盘型号适配待开发。鼠标配置尚未进行真实硬件验证，A5固件处理实现不在本仓库中。
- 待冻结：A5 配置字段与产品容量；维护的镜像、Boot 和 RF 细节按现有 SDK，不重新分配命令或 ReportID。

## 工程验证

根 workspace 管理版本与构建。包通过公开 exports 消费，TypeScript references 按直接依赖构建；生产源码不使用跨包相对导入。包依赖、上下层关系和依赖环由 `tools/check-boundaries.mjs` 检查。

`tools/verify-packages.mjs` 在临时目录消费打包后的 SDK，验证核心声明不需要 DOM/Vue，并执行一次配置闭环。

2026-12-03 已完成接收器只读通信验证：A700:1000、usagePage 00FF、usage 0001、64B Input/Output、无ReportID。浏览器完成版本握手和设备发现；通过Vendor HID复核GET_PROTOCOL_VERSION、GET_INFO、LIST_TARGETS，均返回error_code=00，command与seq匹配。协议为1.0，固件为1.0.0，设备类型为接收器，feature_mask为0x00030000。

该次目标列表仅返回接收器自身（target=0、kind=3、online=1），没有在线鼠标；原鼠标入口因此提示“No supported mouse target was found”，不能据此判定dongle握手失败。集成后的入口保留接收器链路并显示等待鼠标上线，该场景另通过模拟WebHID回归验证。本次未验证鼠标配置，也未执行配置写入、OTA或RF操作。

## 设备侧变化与断开

会话默认立即写入，可切换预览。编辑携带本地基线，发送前检查设备RAM，冲突不覆盖设备；接收配置通知后读取状态，保留并标记有冲突的本地草稿。重新配对按UID恢复草稿，重新验证Flash，恢复草稿不执行写入。

TARGETS_CHANGED使共享链路的旧路由、等待请求和排队请求全部失效；应用等待旧通道关闭后重新发现并核对UID，不重发旧写入。WebHID适配器通过onDevicesChanged提供不含原生事件和句柄的设备变更通知，上层重新枚举已授权设备。普通单设备断开则取消该目标的配置批次和未开始请求，保留兄弟设备的连接；失败宏上传检查偏移并尝试释放上传缓冲。已提交到设备的请求不能撤回，结果按设备响应和后续读回确定。
