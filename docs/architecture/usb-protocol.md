# HID 与协议边界

唯一现行线格式见[GX HID 3.0](../protocol/hid-protocol-v3.md)和[报文示例](../protocol/hid-protocol-v3-vectors.json)。历史文档不作为当前开发契约。

- Vendor HID固定64B，无ReportID、无CRC；4B头为magic、command、seq、flags，payload为60B。
- 帧头没有version、length、target或status；05读取版本03 00。数量和长度保留在对应命令参数中。
- flags为REQ=01、RESP=02；另预留NOTIFY=04，仅用于06电量状态。三者互斥，其他位为0，无PREVIEW。
- 请求payload首字节为target，响应首字节为error_code；预留电量通知为target+percent+charge，seq=0，无error_code和ACK。
- 同一物理链路顺序执行请求，按连接、command、seq匹配响应；通知独立分发，不完成待处理请求。
- 两级能力按分组和子项裁剪。GET无source；CPI仅查询能力中的固定列表并选择active，不编辑档位或XY。
- Lighting／Sensor的SET通过write_mask选择字段，未选字段为0。所有SET只更新RAM作实时预览，Profile和宏修改同样不自动保存；10 SYNC_FLASH独立同步目标完整配置。GET读取RAM，无source或Flash快照。
- Battery notify子能力bit2仅应在实现后声明；最新固件05能力差异见联合契约。当前固件不发送，SDK接收尚未实现；连接和显式刷新读取06，不根据USB连接推断充电。
- 当前SDK／固件尚未实现10及扩展配置真实RAM应用，现有扩展SET只打印、GET固定；不宣称持久化通过。
- 没有配置或目标变化A5通知。目标通过显式重新发现／HID重连核对UID。
- OTA／RF保留原FF／F0／F1及SDK格式，不套A5头。固件已分流到既有维护入口，FF68沿原DFU窗口路径；ACK／跳转沿用原行为。上位机尚未实现维护codec和重新枚举，不发送维护命令。

HID包只负责Report收发、复制、生命周期及独占。business/gx负责A5编解码、共享请求队列和错误处理；gx-mouse负责能力与型号映射；设备会话隔离状态，UI负责低电量阈值和提示。预留通知启用前须同步补齐两端实现并验证。

WebHID入口通过 `onDevicesChanged(listener)` 提供物理插拔通知并返回取消订阅函数。这是浏览器连接事件，不是A5协议通知；原生事件和HIDDevice不向上传递。
