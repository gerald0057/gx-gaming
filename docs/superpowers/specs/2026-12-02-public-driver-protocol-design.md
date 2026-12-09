# GX 公版网驱方案

> 历史方案。当前执行范围以[GX HID 3.0](../../protocol/hid-protocol-v3.md)为准；下文保存／预览及完整电源配置不属于当前接入。

更新：2026-12-03。原始版本为V1.0-draft.5；现行版本见[GX HID 3.0](../../protocol/hid-protocol-v3.md)。

## 配置协议

- 固定64B：4B帧头、60B payload，不增加CRC。
- GET_PROTOCOL_VERSION读取协议版本；变长数据长度由各命令payload定义，尾部填0。
- seq为独立1B序号，同一链路顺序处理，按连接、command、seq匹配。
- 固定GET/SET字段，按功能分组；完整配置功能按能力裁剪。
- flags用REQ／RESP／NOTIFY标识消息类型，用PREVIEW控制立即写入或RAM预览。
- 配置请求／通知的target和响应的error_code均在payload内。
- SYNC_FLASH将目标当前RAM配置统一保存到Flash。
- 不设置独立预览会话、开始／取消、续租或自动回滚。
- 回报率按逻辑Hz控制，不区分下位机真／假8K。

## 维护协议

OTA/RF继续使用提供源码中的FF/F0/F1及对应SDK协议，保留现有格式、命令和校验。配置帧不封装维护报文，不新建维护命令空间。

## 架构

保留UI、设备、功能、协议、HID、平台六层。配置和维护独立，原生句柄仅在HID适配器内；每设备状态独立，同一物理资源统一协调。目录继续采用 transport/hid、protocol/business、protocol/maintenance、feature/config、feature/maintenance、device/model/definition/runtime 等多级组织。

基础SDK拆包、A5配置codec、鼠标上位机、可配置WebHID入口和HID模拟器已实现。A700:1000接收器已完成只读版本握手、身份读取和目标枚举；鼠标配置硬件验证及原OTA/RF适配仍待完成。固件处理实现不在本仓库中。
