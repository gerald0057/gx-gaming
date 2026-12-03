# HID 与协议边界

配置线格式见 [GX HID 配置协议](../protocol/hid-protocol-v1.md) 和[报文示例](../protocol/hid-protocol-v1-vectors.json)。文档版本 V1.0-draft.5，只定义帧、错误码、字段和分组命令。

- 沿用现有64B、无ReportID的Vendor HID，不增加CRC。
- 新A5配置帧为4B头和60B payload：magic、command、seq、flags各1B。
- GET_PROTOCOL_VERSION读取协议主／次版本；payload按命令字段及内部数量／长度字段解析，尾部填0。
- flags的bit0／1／2分别为REQ／RESP／NOTIFY，必须且只能设置一个；bit3为PREVIEW。
- PREVIEW=0默认应用并写入Flash，1只更新RAM。SYNC_FLASH保存目标当前RAM配置。
- 配置请求和通知的payload首字节为target，响应首字节为error_code；其余为命令数据。
- 同一物理链路顺序处理请求，按连接、command、seq匹配响应。seq为独立1B序号。
- OTA／RF保留原FF／F0／F1及SDK格式、目标选择和校验，不包A5头。

HID包负责Report收发、复制、生命周期及独占。business/gx已实现A5帧、全部配置命令codec、共享请求队列、错误处理和通知；gx-mouse负责型号映射与Flash读回。应用提供可配置的WebHID入口和经过同一路径的模拟器。本轮未修改SDK或固件，原维护适配仍待实现。

WebHID入口通过 `onDevicesChanged(listener)` 通知设备列表变化，并返回取消订阅函数。原生connect／disconnect事件及HIDDevice不向上传递；应用收到通知后重新枚举已授权设备。
