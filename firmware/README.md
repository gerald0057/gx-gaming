# Firmware

设备端配置能力的长期模块边界预留，非当前已实现目录。当前通信契约见[GX HID 3.0](../docs/protocol/hid-protocol-v3.md)：规范要求全部SET仅RAM预览、10独立写Flash；当前实现仍RAM／打印测试，Flash保存及电量通知尚未接入。本目录不代表完整键鼠固件工程。

```text
firmware/
├── config-service/  Vendor HID 命令分发和事务
├── profile/         Profile 领域逻辑
├── mouse/           CPI、回报率、按键和宏适配
├── storage/         原子持久化和版本迁移
└── platform/        MCU、USB 和 Flash 平台适配
```

固件的标准 HID 实时输入路径应与配置服务保持独立。
