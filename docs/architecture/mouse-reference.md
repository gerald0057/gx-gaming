# 鼠标公版功能模型

## 定位

通用参考模型用于UI开发，GX接入范围以[3.0协议](../protocol/hid-protocol-v3.md)为准。真实设备根据 `GET_INFO` / `GET_CAPS` 返回值裁剪页面。不存在“网页支持即硬件支持”的隐式假设。

## 页面模块

| 模块 | 公版范围 |
|---|---|
| Performance | CAPS固定CPI预置及活动档选择、能力声明的回报率、LOD、Motion Sync、Angle Snapping、Ripple Control、Debounce |
| Buttons | 左键、右键、中键、后侧键、前侧键及动作/宏绑定 |
| Macros | 录制、动作编辑、延时、重复模式、容量限制和按键引用 |
| RGB | 单 Zone 开关、静态、呼吸、Spectrum、Reactive、亮度、速度、空闲关闭 |
| Profiles | 激活、重命名、复制、删除、重置、导入和导出 |
| Device | UID、序列号、型号、SKU、VID/PID、版本、能力、诊断和恢复出厂 |

页面路径保持单页：

```text
#/devices/mouse/:deviceId/performance
#/devices/mouse/:deviceId/buttons
#/devices/mouse/:deviceId/macros
#/devices/mouse/:deviceId/lighting
#/devices/mouse/:deviceId/profiles
#/devices/mouse/:deviceId/device
```

## 五按键约定

| ID | 物理输入 |
|---|---|
| `left` | 左键 |
| `right` | 右键 |
| `middle` | 滚轮中键 |
| `back` | 后侧键 |
| `forward` | 前侧键 |

滚轮上/下是滚动动作，不计入五个实体按键。上位机编辑模型要求至少一个Primary Click及有效引用；当前固件打印stub只校验参数，不维护引用模型，也未验证真实恢复组合。

## 多设备隔离

- 会话主键为稳定 Device UID；浏览器临时 ID 只用于未完成量产写入的样机。
- 配置草稿按 `deviceUid + profileId` 隔离。
- 相同 VID/PID、型号和名称的多只鼠标仍分别显示短 UID。
- 拔插后使用UID核对身份；GX重新读取设备值，丢弃本地测试输入，不自动重放。
- Transport 私有持有 `HIDDevice`，页面状态只保存可序列化身份和配置。

## 当前GX命令语义

Profile目录、回报率和CPI选择保留RAM；改键、宏、灯效及Sensor SET仅打印，GET返回固定测试值。最新规范要求所有SET更新RAM作预览，独立10 SYNC_FLASH写入目标完整配置；没有PREVIEW标志、source或Flash快照。当前10未实现，打印ACK仅表示应答，失败后显式重新读取。通用参考模型的持久化接口不代表GX能力。

电量为独立只读状态。06同时定义查询和预留通知，flags区分消息类型；通知未实现时应清零能力bit2；最新固件05差异见联合契约，固件不发送、SDK接收未实现。低电量判断属于产品／UI，未知电量不告警。

宏必须限制数量、动作数、总字节数和重复模式。真实宏执行实现需在断开、错误或终止时释放其保持的按键；当前仅通信打印测试，不声明已实现执行器。固件OTA／RF已接原入口，上位机尚未接入，不能视为网页功能可用。
