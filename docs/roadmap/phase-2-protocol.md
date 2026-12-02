# Phase 2：USB 配置协议

## 目标

形成全功能、可裁剪且经过测试的公版 Vendor HID 配置协议，不依赖最终 UI。依据[2026-12-02 公版方案](../superpowers/specs/2026-12-02-public-driver-protocol-design.md)，REA 配置只提供需求参考；OTA/RF 保留原协议。

## 前置条件

- USB Composite Device 接口划分确定。
- MCU USB HID Report 大小和 RAM 预算明确。
- 鼠标首版能力与参数范围明确。

## 工作项

- 固化4B帧头、1B序号、flags位掩码与字节序；目标和错误码放在payload。
- 通过GET_PROTOCOL_VERSION读取协议版本，按命令定义payload内部的数量和长度字段。
- 固化 System、Device、Profile、Mouse、Macro 命令域。
- 定义 feature mask、固定能力结构和 GET/SET 字段。
- 定义flags.PREVIEW与SYNC_FLASH。
- 实现默认立即写入、可选 RAM 预览和当前配置同步 Flash。
- 完整定义 Profile、宏、灯效及 Sensor／电源控制，能力声明支持客制裁剪。
- 将回报率作为能力声明的逻辑控制项，不在网驱区分真／假 8K。
- 对接原维护协议和 OTA／RF 功能，建立共享物理链路业务请求队列。
- 为宏定义 BEGIN/DATA/END，不增加 CRC。
- 建立 C 与 TypeScript 编解码器。
- 建立跨语言黄金测试向量。
- 建立 USB 设备模拟器和异常注入。
- 执行边界、截断、非法字段和模糊测试。

## 交付物

- 版本化协议规范。
- C/TypeScript 协议包。
- 测试向量和设备模拟器。
- 固件 RAM/Flash 预算结果。
- 协议兼容性说明。

## 验收标准

- C 与 TypeScript 对全部测试向量逐字节一致。
- 未知命令／能力被明确拒绝，不误入维护入口。
- 非法长度、命令和参数被明确拒绝。
- 不完整宏上传不替换已有宏配置。
- 写入类型和 Flash 同步语义明确，保存完成后返回成功，失败有明确错误码。
- 完整 Demo 与裁剪固件使用一致的能力发现和命令契约。
- 新增命令不要求修改基础帧结构。

## 退出条件

协议版本冻结为首个开发版本，固件和 Web 可分别实现，不再依赖口头约定。
