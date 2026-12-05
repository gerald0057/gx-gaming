# GX HID 配置协议

> 历史记录，保留当时方案和验证事实；不作为当前开发规范。现行协议见[GX HID 3.0](hid-protocol-v3.md)，保存／预览、通知及能力定义以现行文档为准。

协议版本：2.0　文档日期：2026-12-04

## 1. 协议帧格式

Vendor HID Input/Output 固定64字节，无ReportID，WebHID使用 `reportId=0`。多字节整数采用Little Endian。USB保证传输，不增加CRC。

| 偏移 | 长度 | 字段 | 定义 |
|---|---:|---|---|
| 0 | 1 | magic | A5 |
| 1 | 1 | command | 命令编号 |
| 2 | 1 | seq | 0～255循环；响应回显；通知为0 |
| 3 | 1 | flags | 01请求、02响应、04通知；消息类型必须且只能设置一个 |
| 4～63 | 60 | payload | 命令数据，未用部分填0 |

flags.bit3保留旧PREVIEW位置；2.0请求必须为0，置1返回UNSUPPORTED，错误响应回显该位。bit4～7保留，填0。帧头无version、length、target或status；版本通过GET_PROTOCOL_VERSION读取。

变长字段通过name_len、count、data_len确定长度。同一物理链路顺序执行请求，按连接、command、seq匹配响应。通知独立处理。超时后关闭链路，不自动重发写入；重新连接后核对UID。非法帧长度或标志不执行。本文命令号、位掩码和错误码采用十六进制，长度和数量为十进制。

## 2. 错误码

响应payload首字节为error_code。无数据成功及错误响应的其余59字节填0。请求／通知无error_code。OTA／RF沿用原错误码。

| 值 | 名称 | 定义 |
|---|---|---|
| 00 | OK | 命令已完成；打印测试命令仅表示参数已接受并打印 |
| 01 | BUSY | 正在处理其他操作 |
| 02 | BAD_COMMAND | 未定义命令 |
| 03 | BAD_PARAMETER | 字段、范围、长度或引用错误 |
| 04 | UNSUPPORTED | 已知但不支持的命令、source或PREVIEW |
| 05 | APPLY_FAILED | 应用失败 |
| 06 | FLASH_FAILED | 旧版保留，本轮不产生 |
| 07 | BAD_STATE | 当前状态不允许操作 |
| 08 | NOT_FOUND | 目标、Profile、宏或键位不存在 |
| 09 | NO_SPACE | 数量或容量不足 |

## 3. 协议字段

### 3.1 通用字段

| 字段 | 定义 |
|---|---|
| u8/u16/u32/i32 | 1/2/4字节无符号整数；i32为4字节有符号补码 |
| BOOL | u8；0关闭，1开启 |
| target | u8；00本机，01～FE关联目标，FF保留 |
| source | u8；仅0有效；1返回UNSUPPORTED，其他值BAD_PARAMETER；无Flash快照 |
| p | u16；非零Profile ID |
| id | u16；宏槽号，0～max_count-1 |
| name | name_len:u8 + UTF-8字节，最长32字节；按长度处理，可包含U+0000 |
| UID | 稳定16字节设备标识 |

请求payload为target加命令参数，响应为error_code加返回数据，通知为target加事件数据。三者后续字段最多59字节。结构紧密排列，无隐式对齐。

鼠标USB直连target=00；经dongle时00为接收器，鼠标使用LIST_TARGETS返回的目标ID。重新连接或TARGETS_CHANGED后重新发现并核对UID。上位机支持USB直连和USB dongle路由；本轮固件仅接通鼠标USB，不提供BLE直连或无线转发。

| 结构 | 长度 | 字段 |
|---|---:|---|
| DeviceInfo | 28 | uid[16]、firmware_version:u32、hardware_version:u16、kind:u8、preview_supported:BOOL（保留，0）、feature_mask:u32 |
| DeviceState | 6 | state:u8、dirty:BOOL（保留，0）、active_profile:u16、stored_active_profile:u16（保留，等于active_profile，不代表Flash） |
| Target | 19 | target:u8、kind:u8、online:BOOL、uid[16] |
| Stage | 10 | index:u8、enabled:BOOL（1）、x_cpi:u32、y_cpi:u32（等于X） |
| Action | 16 | kind:u8、reserved[3]、arg0:u32、arg1:u32、arg2:u32 |
| Lighting | 10 | enabled:BOOL、effect:u8、rgb[3]、brightness:u8、speed:u16、idle_s:u16 |
| Sensor | 8 | lod_um:u16、flags:u16、debounce_ms:u16、reserved:u16 |
| MacroAction | 12 | delay_ms:u16、opcode:u8、reserved:u8、arg0:u32、arg1:u32 |
| Trigger | 6 | actuation_um:u16、rapid_trigger_um:u16、enabled:BOOL、reserved:u8 |
| Battery | 2 | percent:u8、charge:u8 |

| 字段 | 定义 |
|---|---|
| kind | 01鼠标、02键盘、03接收器 |
| firmware_version | bit31～24 major、23～16 minor、15～0 patch |
| state | 00正常、01忙、02维护、03错误 |
| feature_mask | bit0鼠标、1键盘、2Profile、3宏、4灯效、5Sensor、6保留（0）、7电量查询、16原OTA、17原RF |
| Sensor.flags | bit0 MotionSync、1 AngleSnapping、2 RippleControl |
| Lighting.effect | 00关闭、01常亮、02呼吸、03光谱、04响应式 |
| Lighting.brightness | 0～100；RGB各通道0～255 |
| repeat | 00单次、01固定次数、02按住循环、03切换循环 |
| Battery.percent | 0～100；FF未知；其他值非法 |
| Battery.charge | 0未知、1未充电、2充电、3充满 |

电量独立于配置，不产生dirty。USB连接不代表正在充电。没有有效换算或充电检测来源时分别返回FF、0，不以测试常量冒充实测。

### 3.3 按键动作

Action 未使用参数填0，参数范围由能力和型号定义约束。

| kind | 动作 | 参数 |
|---|---|---|
| 00 | 禁用 | 全0 |
| 01 | 鼠标按键 | arg0为按钮位图，bit0主键、1次键、2中键 |
| 02 | 键盘／Consumer | arg0=(usage_page<<16)\|usage，arg1为键盘modifier |
| 03 | 滚轮 | arg0竖滚、arg1横滚，按i32解释 |
| 04 | CPI切换 | arg0：0循环、1增加、2减少 |
| 05 | 下一个Profile | 全0 |
| 06 | 宏 | arg0为宏槽号 |
| 07 | 指定Profile | arg0为Profile ID |
| 08 | CPI临时切换 | arg0为按住期间CPI，释放恢复 |
| 09 | 回报率循环 | 按能力列表循环 |
| 0A | 灯效开关 | 全0 |
| 0B | 临时层 | arg0为按住期间的层号，释放恢复 |
| 0C | 切换层 | arg0为目标层，按下时在目标层和0层间切换 |
| 0D | 选择层 | arg0为基础层号 |

control、key、zone分别从0编号，小于control_count、key_count、zones。层号为0～layers-1，初始基础层为0；多个临时层按最近按下者优先，释放按原物理键绑定处理。上位机编辑模型保留至少一个主键绑定及有效引用；打印stub只校验动作形状／参数，不维护主键或引用模型。

MacroAction 的 delay_ms 表示执行前延时，0不等待；opcode：01/02键盘按下／释放（arg0为page<<16\|usage）、03/04鼠标按下／释放（arg0为按钮位图）、05滚轮（arg0/arg1为竖／横滚i32）、06延时（参数为0）。宏停止时释放其保持的按键。

### 3.4 能力数据

GET_CAPS参数为feature:u8，响应为feature:u8加对应字段。未声明功能返回UNSUPPORTED。feature_mask仅声明命令接口可用；本轮改键、宏、灯效及Sensor是打印测试接口，不表示真实业务已经接入。电量由bit7直接声明，无单独能力结构。07旧Power能力已停用。

| feature | 响应字段（不含feature） |
|---|---|
| 01 Mouse | cpi_min:u32、cpi_max:u32、cpi_step:u32、max_stages:u8、independent_xy:BOOL（0）、control_count:u16、action_mask:u32、rate_count:u8、rates_hz:u16[rate_count]；rate_count≤18 |
| 02 Keyboard | layers:u8、key_count:u16、action_mask:u32、advanced_mask:u16、travel_min_um:u16、travel_max_um:u16、travel_step_um:u16 |
| 03 Profile | max_profiles:u8、max_name_bytes:u8（≤32） |
| 04 Macro | max_count:u16、max_actions:u16、total_bytes:u32、repeat_mask:u8、max_delay_ms:u16、opcode_mask:u16 |
| 05 Lighting | zones:u8、effect_mask:u32、speed_min:u16、speed_max:u16 |
| 06 Sensor | feature_flags:u32、lod_count:u8、lod_um:u16[lod_count]、debounce_min:u16、debounce_max:u16、debounce_step:u16；lod_count≤23 |

CPI仅支持设备固定预置查询及选择，不支持编辑档位值、数量、启停或独立XY；预置以32/34读回为准。Sensor.feature_flags：bit0 LOD、1 MotionSync、2 AngleSnapping、3 RippleControl、4 debounce。Keyboard.advanced_mask：bit0触发行程、1快速触发。布局control编号由型号定义。网驱管理逻辑回报率能力，不区分下位机真／假8K实现。

## 4. 命令说明

下表省略请求target和响应error_code。空参数请求仅带target；空成功响应仅带error_code。01～06允许维护忙期间查询。2.0无全量保存、预览或配置Flash读回。

### 4.1 系统与电量

| 命令 | 名称 | 参数 | 成功返回 |
|---|---|---|---|
| 01 | GET_INFO | 空 | DeviceInfo |
| 02 | GET_CAPS | feature:u8 | 第3.4节能力数据 |
| 03 | GET_STATE | 空 | DeviceState |
| 04 | LIST_TARGETS | start_index:u16 | count:u8 + 最多3个Target；count=0结束 |
| 05 | GET_PROTOCOL_VERSION | 空 | major:u8、minor:u8，当前2、0 |
| 06 | GET_BATTERY | 空 | Battery；仅目标声明bit7时支持 |

### 4.2 Profile

| 命令 | 名称 | 参数 | 成功返回 |
|---|---|---|---|
| 20 | LIST_PROFILES | source:u8、start_index:u16 | count:u8 + 最多29个p:u16；count=0结束 |
| 21 | GET_PROFILE | source:u8、p:u16 | p:u16、name |
| 22 | CREATE_PROFILE | p:u16、name | 空；重复ID拒绝 |
| 23 | RENAME_PROFILE | p:u16、name | 空 |
| 24 | DELETE_PROFILE | p:u16 | 空；不得删除当前／最后一个Profile |
| 25 | SELECT_PROFILE | p:u16 | 空 |
| 26 | RESET_DEFAULTS | p:u16；0表示全部Profile | 空；重置RAM目录、回报率和CPI选择，不改变身份及固件 |

Profile目录、名称、当前选择、每Profile回报率和活动CPI仅保留于当前RAM，不声明跨重启保存。

### 4.3 鼠标

| 命令 | 名称 | 参数 | 成功返回 |
|---|---|---|---|
| 30 / 31 | GET / SET_RATE | GET:source:u8、p:u16；SET:p:u16、hz:u16 | GET:hz:u16；SET:空 |
| 32 / 33 | GET / SET_CPI_STATE | GET:source:u8、p:u16；SET:p:u16、count:u8、active:u8、link_xy:BOOL | GET:count:u8、active:u8、link_xy:BOOL；SET:空 |
| 34 | GET_CPI_STAGE | source:u8、p:u16、index:u8 | Stage |
| 36 / 37 | GET / SET_BUTTON | GET:source:u8、p:u16、control:u16；SET:p:u16、control:u16、Action | GET:Action；SET:空 |

active为0～count-1。33仅切换活动档：先校验count为1～max_stages、active<count、link_xy为BOOL；非法值返回BAD_PARAMETER。通过基本校验后，count必须等于固定档数且link_xy为1，否则UNSUPPORTED。37仅打印；36始终返回型号固定测试映射，不受SET影响。

### 4.4 键盘

| command | 名称 | 命令参数 | 成功返回数据 |
|---|---|---|---|
| 60 / 61 | GET / SET_LAYER | GET:source:u8、p:u16、layer:u8；SET:p:u16、layer:u8、name | GET:name；SET:空 |
| 62 / 63 | GET / SET_KEY | GET:source:u8、p:u16、layer:u8、key:u16；SET:p:u16、layer:u8、key:u16、Action | GET:Action；SET:空 |
| 64 / 65 | GET / SET_TRIGGER | GET:source:u8、p:u16、layer:u8、key:u16；SET:p:u16、layer:u8、key:u16、Trigger | GET:Trigger；SET:空 |

### 4.5 宏打印测试

| 命令 | 名称 | 参数 | 成功返回 |
|---|---|---|---|
| 40 | GET_MACRO_INFO | source:u8、id:u16 | id:u16、repeat:u8、repeat_count:u16、action_count:u16、name |
| 41 | MACRO_BEGIN | id:u16、repeat:u8、repeat_count:u16、action_count:u16、name | 空；准备action_count×12B上传缓冲 |
| 42 | MACRO_DATA | id:u16、offset:u16、data_len:u8、data[data_len]，data_len≤54 | next_offset:u16 |
| 43 | MACRO_END | id:u16 | 空；完整校验后仅打印动作，不修改GET测试数据 |
| 44 | MACRO_READ | source:u8、id:u16、offset:u16、data_len:u8，data_len≤54 | id:u16、offset:u16、data_len:u8、data[data_len] |
| 45 | MACRO_DELETE | id:u16 | 空；仅打印，不修改GET测试数据 |
| 46 | MACRO_ABORT | id:u16 | 空；取消未完成上传 |

DATA必须按offset顺序；next_offset=offset+data_len。宏总动作长度不超过65535B及设备容量。固定次数repeat_count≥1，其他repeat模式为0。GET/READ采用同一份固定测试数据；其他未定义测试槽返回NOT_FOUND。上传缓冲仅用于分块校验，END/ABORT后释放，不是设备宏存储。

### 4.6 灯效和Sensor打印测试

| 命令 | 名称 | 参数 | 成功返回 |
|---|---|---|---|
| 50 / 51 | GET / SET_LIGHTING | GET:source:u8、p:u16、zone:u8；SET:p:u16、zone:u8、Lighting | GET:Lighting；SET:空 |
| 52 / 53 | GET / SET_SENSOR | GET:source:u8、p:u16；SET:p:u16、Sensor | GET:Sensor；SET:空 |

SET仅校验并打印；GET返回固定测试值，不保留SET数据，不表示物理灯效、Sensor参数已经生效。

### 4.7 通知及停用命令

| 命令 | 名称 | 事件数据（不含target） |
|---|---|---|
| 80 | CONFIG_CHANGED | DeviceState |
| 81 | BATTERY_CHANGED | Battery；与06字段一致 |
| 82 | TARGETS_CHANGED | 空；重新发现并核对UID |

通知flags=04、seq=0。10 SYNC_FLASH、35 SET_CPI_STAGE、54 GET_POWER、55 SET_POWER及GET_CAPS(07)在2.0返回UNSUPPORTED。C0～EF保留客制命令，使用A5帧及payload目标选择。

### 4.8 现有OTA与RF命令

以下使用原始维护报文，保留现有格式、目标选择、错误码及校验规则。dongle本机OTA、经dongle升级mouse等目标由原维护命令及其payload控制，不套A5帧或新增target前缀。

| 原报文 | 功能 |
|---|---|
| FF 60 | 进入原ROM／DFU Boot |
| FF 64 / FF 68 / FF 70 | 原升级开始／数据／状态 |
| FF 71～77 | 原远端OTA分支，仅在现有固件已启用时使用 |
| F0 | 旧ROM Boot入口，保持原80回复 |
| F1及原SDK命令 | 原RF测试／找设备，参数和子命令以对应SDK为准 |
