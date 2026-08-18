# Firmware

设备端配置能力的模块边界预留。本目录不代表完整键鼠固件工程。

```text
firmware/
├── config-service/  Vendor HID 命令分发和事务
├── profile/         Profile 领域逻辑
├── mouse/           CPI、回报率、按键和宏适配
├── storage/         原子持久化和版本迁移
└── platform/        MCU、USB 和 Flash 平台适配
```

固件的标准 HID 实时输入路径应与配置服务保持独立。
