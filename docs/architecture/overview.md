# GX-Gaming 分层架构

## 原则

下层可独立打包、脱离 Vue 消费。依赖向下；同层依赖必须显式声明且无环。软件端口不代表已冻结的固件帧格式。

## 当前源码

```text
packages/
├── transport/hid/                       # L1：ReportChannel；./webhid 为浏览器入口
├── protocol/
│   ├── business/contracts/              # L2：可替换配置端口
│   └── maintenance/                     # L2：独立私有维护端口
├── feature/
│   ├── config/                          # L3：校验、复制与配置操作
│   └── maintenance/
│       ├── ota/                         # L3：升级服务接口
│       └── rf-test/                     # L3：测试服务接口
└── device/
    ├── contracts/                       # L4：身份、定义、泛型快照
    ├── model/mouse/                     # L4：鼠标类型、默认值与统一校验
    ├── definition/reference-mouse/      # L4：虚拟设备和配置端口实现
    └── runtime/                         # L4：会话、管理器与模式
web/src/
├── app/                                 # L5：装配与路由
├── bindings/vue/                        # L5：订阅与交互错误展示
├── features/mouse/                      # L5：鼠标配置面板
└── components/                          # L5：通用 UI
```

目标分层图见 [SVG](layered-architecture-proposal.svg)。未来具体业务 codec 放在 business 下的独立实现目录；不为尚未确定的协议建立虚假实现。

## 状态与隔离

每台设备有稳定 UID、独立配置服务和会话。快照不包含原生句柄，订阅者得到副本。配置值必须支持 `structuredClone`；定义通过 `isConfigurationEqual` 注入模型的比较规则，运行时不假设配置采用 JSON。设备确认值和编辑草稿分别维护；保存捕获版本，较早的提交完成不会覆盖较新的编辑。

配置操作按设备串行，先排入写入队列再通知订阅者，允许订阅者继续发起编辑。连接和断开在独立的生命周期队列中执行；断开使旧连接代次失效，迟到响应不能改变当前会话，异步打开完成后也会依次关闭。写入失败保留草稿和错误信息。重新连接读取设备值，同时保留未保存草稿。订阅回调异常不会中断状态更新或资源清理。

维护操作先进入 preparing 并收敛配置队列，再进入 ota/rf-test；执行期间拒绝重连。维护结束后处于 recovering，必须重新连接确认状态才能恢复配置。HID 的独占租约隔离通道发送和接收，WebHID 适配器按原生句柄限制多个 host 重复占用；同一物理资源上的多个端点仍需由真实设备定义统一装配，不能靠 VID/PID 推断同一设备。

## 当前实现与待确认项

- 已实现：通用 HID、WebHID 适配器、配置服务、鼠标模型、虚拟参考设备、设备运行时、Vue 绑定与依赖检查。
- 已定义接口：业务配置端口、维护请求端口、OTA 与 RF 服务。
- 尚未实现：目标固件的业务/维护 codec、真实身份握手、OTA 私有命令、RF 私有命令及实际维护界面。
- 待确认：沿用已有固件协议，或为网驱制定新协议；随后确认 ReportID、帧字段、命令空间、版本兼容、镜像验证和 Bootloader 关联。

## 工程验证

根 workspace 管理版本与构建。包通过公开 exports 消费，TypeScript references 按直接依赖构建；生产源码不使用跨包相对导入。包依赖、上下层关系和依赖环由 `tools/check-boundaries.mjs` 检查。

`tools/verify-packages.mjs` 在临时目录消费打包后的 SDK，验证核心声明不需要 DOM/Vue，并执行一次配置闭环。
