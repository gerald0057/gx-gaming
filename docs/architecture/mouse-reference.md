# 鼠标公版功能模型

## 定位

公版 Web、领域模型和 Mock Transport 覆盖完整鼠标配置；真实设备根据 `GET_INFO` / `GET_CAPS` 返回值裁剪页面。不存在“网页支持即硬件支持”的隐式假设。

## 页面模块

| 模块 | 公版范围 |
|---|---|
| Performance | 1～5 档 CPI、X/Y 联动、125 Hz～8K、LOD、Motion Sync、Angle Snapping、Ripple Control、Debounce |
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

滚轮上/下是滚动动作，不计入五个实体按键。修改左键前必须保证其他按键已承担 Primary Click，固件还需提供物理恢复默认组合。

## 多设备隔离

- 会话主键为稳定 Device UID；浏览器临时 ID 只用于未完成量产写入的样机。
- 配置草稿按 `deviceUid + profileId` 隔离。
- 相同 VID/PID、型号和名称的多只鼠标仍分别显示短 UID。
- 拔插后使用 UID 恢复选择、草稿和错误上下文。
- Transport 私有持有 `HIDDevice`，页面状态只保存可序列化身份和配置。

## 保存与安全

配置帧的 `flags.PREVIEW=0` 默认应用并写入 Flash，`1` 只更新 RAM 以预览。`SYNC_FLASH` 将目标当前 RAM 配置整体写入 Flash；后续立即写入也包含此前预览修改。设备会话分别维护配置与保存结果。

宏必须限制数量、动作数、总字节数和重复模式。断开、错误或终止时固件释放所有键盘和鼠标按下状态。Maintenance 写操作仅在物理维护模式或受控授权下开放。
