# 网驱协议文档索引

- [GX HID 3.0](hid-protocol-v3.md)：唯一现行帧、错误码、字段及命令规范。
- [3.0报文向量](hid-protocol-v3-vectors.json)：vectors为已实现REQ／RESP基线；reserved_vectors为尚未实现的06电量通知和10独立保存格式。
- [鼠标USB联合契约](mouse-usb-loopback-contract.md)：当前能力、固定测试数据与验证范围。
- [协议分层边界](../architecture/usb-protocol.md)：传输、协议、设备会话和UI的职责。

06通知预留NOTIFY=04、seq0、target+percent+charge，无独立81命令。通知未实现时不应声明Battery bit2；最新固件05声明与未实现发送存在差异，见联合契约。固件不发送、SDK接收未实现；历史测试不覆盖通知。

所有SET仅更新RAM作实时预览，Profile／宏修改也不自动持久化；独立10 SYNC_FLASH保存目标当前完整配置。现有SDK／固件尚未实现10及扩展配置真实RAM应用，打印桩的ACK不能作为应用或持久化证据。

hid-protocol-v2.md及其向量、superpowers中的旧方案／实施记录、REA源码分析均为历史参考，不定义当前接口。旧通知80／81／82、PREVIEW标志、source、Power配置、可编辑CPI及旧能力位不得用于3.0；10 SYNC_FLASH按最新决定恢复为独立保存命令，不恢复双写入模式。
