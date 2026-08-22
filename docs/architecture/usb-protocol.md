# USB 配置协议

## USB 结构

```text
USB Composite Device
├── Standard Mouse HID       操作系统实时输入
├── Standard Keyboard HID    组合设备时可选
├── Consumer Control HID     多媒体功能时可选
└── Vendor Config HID        GX-Gaming 配置协议
```

配置接口必须独立于标准键鼠 Interface，使用 Vendor-defined Usage Page，避免浏览器访问受保护的键盘或鼠标集合。

## 协议目标

- MCU 端固定内存、少拷贝、无动态分配也可实现。
- 基础协议稳定，设备能力和命令可增量扩展。
- 浏览器、设备模拟器和固件共享测试向量。
- 支持小参数、Profile、宏和未来固件升级类大对象。
- 固件承担最终权限、范围和一致性校验。

## 逻辑帧

```text
┌──────────┬─────────┬──────┬─────┬───────┬────────┐
│ ReportID │ Version │ Type │ Seq │ Flags │ Length │
├──────────┴─────────┴──────┴─────┴───────┴────────┤
│ Command Domain / Command                          │
├───────────────────────────────────────────────────┤
│ TLV Payload                                       │
└───────────────────────────────────────────────────┘
```

- 初始物理 Report 目标为 64 字节，但逻辑协议不得写死该值。
- 所有多字节字段固定字节序。
- `Seq` 关联请求与响应。
- `Flags` 表达分片、最终包、事件、错误和需要确认等属性。
- TLV 中未知类型可跳过，保证向前兼容。

## 消息类型

| 类型 | 用途 |
|---|---|
| Request | Web 请求设备操作 |
| Response | 设备返回状态与数据 |
| Event | 设备主动通知状态变化 |
| Chunk | 大对象分片 |

## 命令域

| 范围 | 领域 |
|---|---|
| `0x00` | System：版本、能力、状态、错误 |
| `0x10` | Device：身份、电量、固件信息 |
| `0x20` | Profile：读取、切换、复制、提交 |
| `0x30` | Mouse：CPI、回报率、传感器参数 |
| `0x40` | Keyboard：矩阵、层、按键映射 |
| `0x50` | Macro：元数据、动作和绑定 |
| `0x60` | Lighting：灯效和颜色 |
| `0x70` | Audio：麦克风和音频参数 |
| `0xF0` | Maintenance：诊断和升级入口 |

首版只实现 System、Device、Profile、Mouse 和 Macro。

## 基础命令集合

```text
GET_PROTOCOL_INFO
GET_CAPABILITIES
GET_DEVICE_INFO
GET_STATUS

BEGIN_EDIT
GET_PARAMETER
SET_PARAMETER
VALIDATE_EDIT
APPLY_TEMPORARY
COMMIT_EDIT
ABORT_EDIT

LIST_PROFILES
GET_ACTIVE_PROFILE
SWITCH_PROFILE

BEGIN_OBJECT
WRITE_CHUNK
END_OBJECT
ABORT_OBJECT
```

## 事务规则

1. `BEGIN_EDIT` 返回事务 ID 和当前配置版本。
2. 写操作必须携带事务 ID。
3. 固件在 RAM 暂存区校验配置。
4. `APPLY_TEMPORARY` 只改变运行状态，不写 Flash。
5. `COMMIT_EDIT` 比较配置版本并原子持久化。
6. 超时、断开或 `ABORT_EDIT` 丢弃暂存配置。

## 扩展规则

- 基础帧 major 版本不匹配时拒绝配置。
- minor 版本通过能力位和未知 TLV 跳过实现兼容。
- 新品类增加命令域，不修改基础 Transport。
- 新参数由能力描述声明，网页不得盲发。
- 大对象使用长度、偏移和最终摘要校验。
- 错误码分为 Transport、Protocol、Validation、Storage 和 Device 五类。

## 鼠标首版数据

| 模块 | 参数 |
|---|---|
| CPI | 1～5 档、当前档、X/Y 值、范围、步长和轴联动 |
| Rate | 按连接模式返回 125/250/500/1K/2K/4K/8K 支持列表 |
| Sensor | LOD、Motion Sync、Angle Snapping、Ripple Control、Debounce |
| Buttons | 左中右键和两个侧键的稳定物理 ID、逻辑动作、宏绑定 |
| Profile | 名称、索引、活动状态、配置版本 |
| Macro | 键盘/鼠标动作、延时、重复规则和存储限制 |
| Lighting | 单 RGB Zone、效果、颜色、亮度、速度和空闲策略 |

## 设备身份与能力

量产设备必须通过 Vendor Config HID 返回稳定身份，网页不得用产品名称区分同型号设备。

| 字段 | 约束 |
|---|---|
| Device UID | 设备生命周期内唯一且只读 |
| Serial Number | 量产写入、售后可查询 |
| Model / SKU | 区分产品和销售变体 |
| VID / PID | 与当前枚举值一致 |
| HW / FW / Bootloader | 独立版本字段 |
| Protocol / Schema | 用于兼容检查和配置迁移 |
| Capability Hash | 标识能力描述版本 |

能力描述至少声明按键 ID、CPI 范围、回报率列表、Profile 数量、Macro 上限、RGB Zone、传感器特性和板载存储。网页只发送能力范围内的参数；固件仍需独立校验。

2K/4K/8K 同时要求标准鼠标输入 Interface、USB 速度、传感器采样和固件数据链路支持，不得仅通过配置协议宣称支持。

## 验证要求

- C 与 TypeScript 编解码结果逐字节一致。
- 覆盖最大/最小长度、未知 TLV、截断帧和乱序分片。
- 模糊测试无越界、死循环和未受限内存分配。
- 非法 CPI、回报率、按键 ID 和宏必须由固件拒绝。
- 超时或断开后，事务和宏执行状态可安全清理。
