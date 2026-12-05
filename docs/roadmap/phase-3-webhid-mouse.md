# Phase 3：WebHID 鼠标通信闭环

范围以[GX HID 3.0](../protocol/hid-protocol-v3.md)和[共同联调契约](../protocol/mouse-usb-loopback-contract.md)为准。

- 保留USB直连和经dongle目标路由架构；当前固件仅接通鼠标USB，无BLE直连或SmartRF转发。3.0按一级分组和二级子项mask裁剪，无PREVIEW标志／source或双模式字段；所有SET仅RAM预览、10独立保存（待实现）；仅预留06/NOTIFY电量状态，当前两端未实现通知。
- 实现版本、身份、能力、固定CPI预置和电量只读发现。
- Profile目录、回报率和CPI选择维持当前RAM状态，当前桩无跨重启保存；独立10写Flash需另行实现验证。
- 改键、宏、灯效和Sensor仅打印SET参数，GET固定测试数据，页面不把ACK显示为已应用。
- 不恢复模拟Flash快照、双保存模式或Power超时配置；按新规范接入全部SET的RAM预览与10真实保存；电量未知如实显示。
- 验证UID隔离、断连取消、错误码、参数边界、宏分块和页面刷新不重放本地输入。
- native C/TS及生产浏览器回归先行；3.0实机与真实业务效果后续独立验收。

2026-12-03旧1.0实机USB通信记录保留为历史证据，不覆盖3.0及真实功能／持久化测试。
