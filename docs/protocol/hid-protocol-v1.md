# GX HID 配置协议

文档版本：V1.0-draft.5　日期：2026-12-02

## 1. 协议帧格式

Vendor HID Input/Output 固定64字节，无ReportID，WebHID使用 `reportId=0`。帧由4字节头和60字节payload组成，由USB保证传输，不增加CRC。多字节整数采用Little Endian。

| 偏移 | 长度 | 字段 | 说明 |
|---|---:|---|---|
| 0 | 1 | magic | 固定 `0xA5` |
| 1 | 1 | command | 命令编号，见第4节 |
| 2 | 1 | seq | 0～255循环的请求序号；响应原样回显，通知填0 |
| 3 | 1 | flags | 消息类型和写入控制，见下表 |
| 4～63 | 60 | payload | 命令数据，未使用部分填0 |

| flags位 | 掩码 | 名称 | 定义 |
|---|---|---|---|
| bit0 | 01 | REQ | 请求 |
| bit1 | 02 | RESP | 响应 |
| bit2 | 04 | NOTIFY | 通知 |
| bit3 | 08 | PREVIEW | 0立即写入，1仅预览；默认0 |
| bit4～7 | F0 | 保留 | 填0 |

payload固定60字节，按命令字段解析；变长数据由命令内的name_len、count、data_len等字段确定长度，剩余字节填0。协议版本通过GET_PROTOCOL_VERSION读取。

REQ、RESP、NOTIFY必须且只能设置一个。响应回显请求的PREVIEW位；通知的PREVIEW为0。常用flags：01立即写入请求、09预览请求、02普通响应、0A预览响应、04通知。

同一物理链路顺序执行请求；按连接、command、seq匹配响应，通知不参与匹配。超时后停止新请求，确认设备请求已结束后再继续；旧连接响应丢弃。非法帧长度、字段或数据范围不执行。表中的命令、掩码、错误码和枚举编号为十六进制，偏移、长度和数量为十进制。

## 2. 错误码

A5配置响应的 `payload[0]` 为error_code，后续为命令返回数据。成功为00；无返回数据的成功响应及所有错误响应仅携带error_code，其余59字节填0。请求和通知不携带error_code。原OTA／RF沿用各自错误码。

| error_code | 名称 | 说明 |
|---|---|---|
| 00 | OK | 命令执行完成 |
| 01 | BUSY | 设备正在处理其他操作 |
| 02 | BAD_COMMAND | 命令不存在 |
| 03 | BAD_PARAMETER | 长度、字段、范围或引用错误 |
| 04 | UNSUPPORTED | 不支持的功能或写入方式 |
| 05 | APPLY_FAILED | 配置应用失败 |
| 06 | FLASH_FAILED | RAM配置已生效，Flash保存失败 |
| 07 | BAD_STATE | 当前状态不允许操作 |
| 08 | NOT_FOUND | 目标、Profile、宏或键位不存在 |
| 09 | NO_SPACE | 数量或存储容量不足 |

## 3. 协议字段

### 3.1 通用字段

| 字段／类型 | 定义 |
|---|---|
| u8 / u16 / u32 | 1／2／4字节无符号整数 |
| i32 | 4字节有符号补码整数 |
| BOOL | u8，0关闭，1开启 |
| UID | 16字节设备唯一标识 |
| target | u8，00本机，01～FE关联目标ID，FF保留；放在配置请求／通知payload内 |
| source | u8，0读取RAM配置，1读取Flash配置 |
| p | u16，非零Profile ID |
| id | u16，宏槽号，范围0～max_count-1 |
| name | name_len:u8 + UTF-8字节，最长32字节 |
| 保留字段 | 发送填0 |

配置payload按下表排列；目标路由由命令数据控制，不属于帧头。

| 消息 | payload |
|---|---|
| 请求 | target:u8 + 命令参数，参数最多59B |
| 响应 | error_code:u8 + 返回数据，数据最多59B；目标由对应请求确定 |
| 通知 | target:u8 + 事件数据，数据最多59B |

鼠标USB直连时target=00表示鼠标；经dongle连接时target=00表示dongle，关联鼠标／键盘使用LIST_TARGETS返回的目标ID。按UID识别设备，重新连接或目标变化后重新读取目标列表。

PREVIEW用于SET、创建、重命名、删除、切换、重置及MACRO_END等配置变更：

| PREVIEW位 | 行为 |
|---|---|
| 0，默认 | 更新RAM并立即生效，将目标当前配置整体写入Flash；完成后返回OK |
| 1 | 仅更新RAM并立即生效，不写Flash；完成后返回OK |

查询、通知、宏上传过程及SYNC_FLASH的PREVIEW填0。SYNC_FLASH将目标当前RAM配置整体保存到Flash，包含此前预览修改；后续PREVIEW=0的配置变更也会保存当前配置。设备重启后加载Flash配置。

### 3.2 数据结构

以下字段按列出顺序紧密排列，无隐式对齐。

| 结构 | 长度 | 字段 |
|---|---:|---|
| DeviceInfo | 28 | uid[16]、firmware_version:u32、hardware_version:u16、kind:u8、preview_supported:BOOL、feature_mask:u32 |
| DeviceState | 6 | state:u8、dirty:BOOL、active_profile:u16、stored_active_profile:u16 |
| Target | 19 | target:u8、kind:u8、online:BOOL、uid[16] |
| Stage | 10 | index:u8、enabled:BOOL、x_cpi:u32、y_cpi:u32 |
| Action | 16 | kind:u8、reserved[3]、arg0:u32、arg1:u32、arg2:u32 |
| Lighting | 10 | enabled:BOOL、effect:u8、rgb[3]、brightness:u8、speed:u16、idle_s:u16 |
| Sensor | 8 | lod_um:u16、flags:u16、debounce_ms:u16、reserved:u16 |
| Power | 16 | idle_s:u32、sleep_s:u32、wake_sources:u32、led_off_s:u32 |
| Trigger | 6 | actuation_um:u16、rapid_trigger_um:u16、enabled:BOOL、reserved:u8 |
| MacroAction | 12 | delay_ms:u16、opcode:u8、reserved:u8、arg0:u32、arg1:u32 |

| 字段 | 取值 |
|---|---|
| kind（设备类型） | 01鼠标、02键盘、03接收器 |
| firmware_version | bit31～24为major，bit23～16为minor，bit15～0为patch |
| state | 00正常、01忙、02维护、03错误 |
| dirty | RAM配置与Flash有效配置是否不同 |
| feature_mask | bit0鼠标、1键盘、2Profile、3宏、4灯效、5Sensor、6电源、16现有OTA、17现有RF |
| Sensor.flags | bit0 MotionSync、1 AngleSnapping、2 RippleControl |
| Lighting.effect | 00关闭、01常亮、02呼吸、03光谱、04响应式 |
| Lighting.brightness | 0～100；RGB每通道0～255 |
| repeat | 00单次、01固定次数、02按住循环、03切换循环 |
| Power.idle_s / sleep_s / led_off_s | 秒；FFFFFFFF表示永不超时，其余值不超过Power能力中的timeout_max_s |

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

control、key、zone分别从0编号，小于control_count、key_count、zones。层号为0～layers-1，初始基础层为0；多个临时层按最近按下者优先，释放按原物理键绑定处理。鼠标至少保留一个主键绑定。删除仍被引用的宏／Profile 返回 BAD_PARAMETER。

MacroAction 的 delay_ms 表示执行前延时，0不等待；opcode：01/02键盘按下／释放（arg0为page<<16\|usage）、03/04鼠标按下／释放（arg0为按钮位图）、05滚轮（arg0/arg1为竖／横滚i32）、06延时（参数为0）。宏停止时释放其保持的按键。

### 3.4 能力数据

GET_CAPS命令参数为feature:u8，返回数据为feature:u8加对应字段。mask 的bit n表示编号n可用；未声明功能返回 UNSUPPORTED。网驱只控制逻辑回报率，不区分下位机的真／假8K实现。

| feature | 响应字段（不含首字节feature） |
|---|---|
| 01 Mouse | cpi_min:u32、cpi_max:u32、cpi_step:u32、max_stages:u8、independent_xy:BOOL、control_count:u16、action_mask:u32、rate_count:u8、rates_hz:u16[rate_count]；rate_count≤18 |
| 02 Keyboard | layers:u8、key_count:u16、action_mask:u32、advanced_mask:u16、travel_min_um:u16、travel_max_um:u16、travel_step_um:u16 |
| 03 Profile | max_profiles:u8、max_name_bytes:u8（≤32） |
| 04 Macro | max_count:u16、max_actions:u16、total_bytes:u32、repeat_mask:u8、max_delay_ms:u16、opcode_mask:u16 |
| 05 Lighting | zones:u8、effect_mask:u32、speed_min:u16、speed_max:u16 |
| 06 Sensor | feature_flags:u32、lod_count:u8、lod_um:u16[lod_count]、debounce_min:u16、debounce_max:u16、debounce_step:u16；lod_count≤23 |
| 07 Power | wake_sources:u32、timeout_max_s:u32 |

Keyboard.advanced_mask：bit0可设置触发行程，bit1可设置快速触发。Sensor.feature_flags：bit0 LOD、1 MotionSync、2 AngleSnapping、3 RippleControl、4 debounce。CPI和触发行程须满足 min/max/step；不支持独立XY时必须关联。附加键位／布局由型号定义。

## 4. 命令说明

第4.1～4.6节表格只列命令参数和成功返回数据：请求在参数前加target，响应在返回数据前加error_code。表中“空”表示该部分无字段；空参数请求仅包含target，空数据响应仅包含error_code，其余字节填0。所有配置变更通过flags的PREVIEW位控制写入。

### 4.1 系统与Flash同步

| command | 名称 | 命令参数 | 成功返回数据 |
|---|---|---|---|
| 01 | GET_INFO | 空 | DeviceInfo |
| 02 | GET_CAPS | feature:u8 | 第3.4节能力数据 |
| 03 | GET_STATE | 空 | DeviceState |
| 04 | LIST_TARGETS | start_index:u16 | count:u8 + 最多3个Target，count=0结束 |
| 05 | GET_PROTOCOL_VERSION | 空 | major:u8、minor:u8，当前为1、0 |
| 10 | SYNC_FLASH | 空，PREVIEW=0 | 空；当前目标全部RAM配置及宏写入Flash后返回OK |

### 4.2 Profile

| command | 名称 | 命令参数 | 成功返回数据 |
|---|---|---|---|
| 20 | LIST_PROFILES | source:u8、start_index:u16 | count:u8 + 最多29个p:u16，count=0结束 |
| 21 | GET_PROFILE | source:u8、p:u16 | p:u16、name |
| 22 | CREATE_PROFILE | p:u16、name | 空；初始化型号默认配置，重复ID拒绝 |
| 23 | RENAME_PROFILE | p:u16、name | 空 |
| 24 | DELETE_PROFILE | p:u16 | 空；不得删除当前／最后一个Profile |
| 25 | SELECT_PROFILE | p:u16 | 空 |
| 26 | RESET_DEFAULTS | p:u16，0表示整台设备配置 | 空；整台重置包含宏和引用，不改变身份或固件 |

### 4.3 鼠标

| command | 名称 | 命令参数 | 成功返回数据 |
|---|---|---|---|
| 30 / 31 | GET / SET_RATE | GET:source:u8、p:u16；SET:p:u16、hz:u16 | GET:hz:u16；SET:空 |
| 32 / 33 | GET / SET_CPI_STATE | GET:source:u8、p:u16；SET:p:u16、count:u8、active:u8、link_xy:BOOL | GET:count:u8、active:u8、link_xy:BOOL；SET:空 |
| 34 / 35 | GET / SET_CPI_STAGE | GET:source:u8、p:u16、index:u8；SET:p:u16、Stage | GET:Stage；SET:空 |
| 36 / 37 | GET / SET_BUTTON | GET:source:u8、p:u16、control:u16；SET:p:u16、control:u16、Action | GET:Action；SET:空 |

CPI档号为0～count-1，count至少为1，active指向启用档位。扩展档位填入合法默认值；启用关联时各档Y=X，关联后的SET_STAGE必须X=Y。

### 4.4 键盘

| command | 名称 | 命令参数 | 成功返回数据 |
|---|---|---|---|
| 60 / 61 | GET / SET_LAYER | GET:source:u8、p:u16、layer:u8；SET:p:u16、layer:u8、name | GET:name；SET:空 |
| 62 / 63 | GET / SET_KEY | GET:source:u8、p:u16、layer:u8、key:u16；SET:p:u16、layer:u8、key:u16、Action | GET:Action；SET:空 |
| 64 / 65 | GET / SET_TRIGGER | GET:source:u8、p:u16、layer:u8、key:u16；SET:p:u16、layer:u8、key:u16、Trigger | GET:Trigger；SET:空 |

### 4.5 宏

| command | 名称 | 命令参数 | 成功返回数据 |
|---|---|---|---|
| 40 | GET_MACRO_INFO | source:u8、id:u16 | id:u16、repeat:u8、repeat_count:u16、action_count:u16、name |
| 41 | MACRO_BEGIN | id:u16、repeat:u8、repeat_count:u16、action_count:u16、name | 空；准备action_count×12B上传缓冲 |
| 42 | MACRO_DATA | id:u16、offset:u16、data_len:u8、data[data_len]，data_len≤54 | next_offset:u16 |
| 43 | MACRO_END | id:u16 | 空；验证完整长度和动作后，按PREVIEW应用／保存 |
| 44 | MACRO_READ | source:u8、id:u16、offset:u16、data_len:u8，data_len≤54 | id:u16、offset:u16、data_len:u8、data[data_len] |
| 45 | MACRO_DELETE | id:u16 | 空 |
| 46 | MACRO_ABORT | id:u16 | 空；只取消未完成上传，不回滚配置 |

BEGIN/DATA/ABORT的PREVIEW填0，不触发Flash保存。DATA按offset顺序传输；END前旧宏不变。总动作长度不超过65535B及设备容量；空宏允许保存，执行无动作。固定次数repeat_count≥1，其他repeat模式填0。读取到结尾可返回宏数据data_len=0。

### 4.6 灯效、Sensor与电源

| command | 名称 | 命令参数 | 成功返回数据 |
|---|---|---|---|
| 50 / 51 | GET / SET_LIGHTING | GET:source:u8、p:u16、zone:u8；SET:p:u16、zone:u8、Lighting | GET:Lighting；SET:空 |
| 52 / 53 | GET / SET_SENSOR | GET:source:u8、p:u16；SET:p:u16、Sensor | GET:Sensor；SET:空 |
| 54 / 55 | GET / SET_POWER | GET:source:u8；SET:Power | GET:Power；SET:空 |

### 4.7 通知与扩展

| command | 名称 | 事件数据（不含target） |
|---|---|---|
| 80 | CONFIG_CHANGED | DeviceState |
| 81 | BATTERY_CHANGED | percent:u8（FF未知）、charge:u8（0未知/1未充/2充电/3充满） |
| 82 | TARGETS_CHANGED | 空；重新读取目标列表 |

通知payload为target:u8加表中事件数据，flags=04、seq=0。C0～EF保留给客制命令，在A5帧内使用；目标选择及参数由各命令payload定义，响应首字节仍为error_code。

### 4.8 现有OTA与RF命令

以下使用原始维护报文，保留现有格式、目标选择、错误码及校验规则。dongle本机OTA、经dongle升级mouse等目标由原维护命令及其payload控制，不套A5帧或新增target前缀。

| 原报文 | 功能 |
|---|---|
| FF 60 | 进入原ROM／DFU Boot |
| FF 64 / FF 68 / FF 70 | 原升级开始／数据／状态 |
| FF 71～77 | 原远端OTA分支，仅在现有固件已启用时使用 |
| F0 | 旧ROM Boot入口，保持原80回复 |
| F1及原SDK命令 | 原RF测试／找设备，参数和子命令以对应SDK为准 |
