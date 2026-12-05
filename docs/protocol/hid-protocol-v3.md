# GX HID 配置协议

协议版本：3.0　文档日期：2026-12-05

当前开发规范包含06电量通知预留及10独立保存。现有通信桩／SDK尚未实现通知和Flash保存；已通过的REQ／RESP测试不代表这两项已实现。

## 1. 协议帧格式

Vendor HID Input/Output 固定64字节，无ReportID，WebHID使用 `reportId=0`。多字节整数采用Little Endian。USB保证传输，不增加CRC。

| 偏移 | 长度 | 字段 | 定义 |
|---|---:|---|---|
| 0 | 1 | magic | A5 |
| 1 | 1 | command | 命令编号 |
| 2 | 1 | seq | 0～255循环；响应回显；通知固定0 |
| 3 | 1 | flags | 01请求、02响应、04通知（仅06电量，预留） |
| 4～63 | 60 | payload | 命令数据，未用部分填0 |

flags必须为01、02或04之一，不能组合；bit3～7保留为0，无PREVIEW。04仅定义用于06电量通知，其他通知命令未定义。非法标志不执行、不回复。帧头无version、length、target或status；通过05读取版本03 00。

变长字段通过name_len、count、data_len确定长度。同一物理链路顺序执行请求，按连接、command、seq匹配响应。超时后关闭链路，不自动重发写入；重新连接后核对UID。非法帧长度或标志不执行。本文命令号、位掩码和错误码采用十六进制，长度和数量为十进制。

## 2. 错误码

响应payload首字节为error_code。无数据成功及错误响应的其余59字节填0。请求和通知无error_code。

| 值 | 名称 | 定义 |
|---|---|---|
| 00 | OK | 命令已完成；打印测试命令仅表示参数已接受并打印 |
| 01 | BUSY | 正在处理其他操作 |
| 02 | BAD_COMMAND | 未定义命令 |
| 03 | BAD_PARAMETER | 字段、范围、长度或引用错误 |
| 04 | UNSUPPORTED | 已定义但未开放的功能／子项 |
| 05 | APPLY_FAILED | 应用失败 |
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
| p | u16；非零Profile ID |
| id | u16；宏槽号，0～max_count-1 |
| name | name_len:u8 + UTF-8字节，最长32字节；按长度处理，可包含U+0000 |
| UID | 稳定16字节设备标识 |

请求payload为target加命令参数，响应为error_code加返回数据，通知为target加Battery；首字节之后最多59字节。结构紧密排列，无隐式对齐。

鼠标USB直连target=00；经dongle时00为接收器，鼠标使用LIST_TARGETS返回的目标ID。显式重新发现或重连后核对UID；仅预留06电量通知，不定义配置或目标变化通知。上位机支持USB直连和USB dongle路由；本轮固件仅接通鼠标USB，不提供BLE直连或无线转发。

### 3.2 数据结构

| 结构 | 长度 | 字段 |
|---|---:|---|
| DeviceInfo | 27 | uid[16]、firmware_version:u32、hardware_version:u16、kind:u8、feature_mask:u32 |
| DeviceState | 2 | active_profile:u16 |
| Target | 19 | target:u8、kind:u8、online:BOOL、uid[16] |
| Action | 16 | kind:u8、reserved[3]、arg0:u32、arg1:u32、arg2:u32 |
| Lighting | 10 | enabled:BOOL、effect:u8、rgb[3]、brightness:u8、speed:u16、idle_s:u16 |
| Sensor | 6 | lod_um:u16、flags:u16、debounce_ms:u16 |
| MacroAction | 12 | delay_ms:u16、opcode:u8、reserved:u8、arg0:u32、arg1:u32 |
| Battery | 2 | percent:u8、charge:u8 |

| 字段 | 定义 |
|---|---|
| kind | 01鼠标、02键盘、03接收器 |
| firmware_version | bit31～24 major、23～16 minor、15～0 patch |
| feature_mask | 一级能力；bit编号等于第3.4节feature_id，各组sub_mask非零时自动置位 |
| Sensor.flags | bit0 MotionSync、1 AngleSnapping、2 RippleControl |
| Lighting.effect | 00关闭、01常亮、02呼吸、03光谱、04响应式 |
| Lighting.brightness | 0～100；RGB各通道0～255 |
| repeat | 00单次、01固定次数、02按住循环、03切换循环 |
| Battery.percent | 0～100；FF未知；其他值非法 |
| Battery.charge | 0未知、1未充电、2充电、3充满 |

电量独立于配置。USB连接不代表正在充电。没有有效换算或充电检测来源时分别返回FF、0，不以测试常量冒充实测。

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
| 08 | CPI临时切换 | arg0必须属于固件CPI列表，释放恢复 |
| 09 | 回报率循环 | 按能力列表循环 |
| 0A | 灯效开关 | 全0 |
| 0B | 临时层 | arg0为按住期间的层号，释放恢复 |
| 0C | 切换层 | arg0为目标层，按下时在目标层和0层间切换 |
| 0D | 选择层 | arg0为基础层号 |

control、zone从0编号，小于control_count、zones。0B～0D键盘层动作本轮不支持。上位机编辑模型保留至少一个主键绑定及有效引用；打印stub只校验动作形状／参数，不维护主键或引用模型。

MacroAction 的 delay_ms 表示执行前延时，0不等待；opcode：01/02键盘按下／释放（arg0为page<<16\|usage）、03/04鼠标按下／释放（arg0为按钮位图）、05滚轮（arg0/arg1为竖／横滚i32）、06延时（参数为0）。宏停止时释放其保持的按键。

### 3.4 能力数据

GET_CAPS请求feature_id:u8，响应feature_id:u8、sub_mask:u32及该组参数。一级能力由各组sub_mask非零自动派生；默认FF仅表示模拟接口可用，不代表真实硬件业务已接入。未知或未支持feature_id返回UNSUPPORTED。

| feature_id | 分组 | sub_mask各bit（从0开始） | 参数（不含ID和mask） |
|---|---|---|---|
| 00 | Battery | percent、charge、notify（bit2；实现后声明） | 空 |
| 01 | Rate | GET、SET | count:u8、rates_hz:u16[count]；最多26 |
| 02 | CPI | GET_ACTIVE、SELECT | count:u8、values:u32[count]；最多13 |
| 03 | Profile | query、create、rename、delete、select、reset | max_count:u8、name_max:u8（≤32） |
| 04 | Buttons | GET、SET | control_count:u16、action_mask:u32 |
| 05 | Macro | query、upload、delete | count:u16、max_actions:u16、total_bytes:u32、repeat_modes:u8、max_delay:u16、opcodes:u16 |
| 06 | Lighting | query、enable、effect、RGB、brightness、speed、idle | zones:u8、effects:u32、speed_min:u16、speed_max:u16 |
| 07 | Sensor | query、LOD、MotionSync、Angle、Ripple、debounce | lod_count:u8、lod_um:u16[lod_count]、debounce_min:u16、debounce_max:u16、debounce_step:u16；LOD最多23 |

缺失分组不查询、不写入。没有query位时不发送该组GET；本地测试输入不得展示成设备报告值。Battery查询仍组合返回两个字段，不支持的字段或读数未知分别为FF／0；不把未知当作功能不支持。CPI只支持CAPS列表查询及活动档选择，不提供编辑或XY字段。网驱仅管理逻辑回报率，不区分真／假8K。

## 4. 命令说明

下表省略请求target和响应error_code。空参数请求仅带target；空成功响应仅带error_code。所有SET仅更新目标RAM，作为实时预览，不自动写Flash；仅10 SYNC_FLASH执行持久化。没有PREVIEW标志、source读回选择或维护忙状态观察。

### 4.1 系统与电量

| 命令 | 名称 | 参数 | 成功返回 |
|---|---|---|---|
| 01 | GET_INFO | 空 | DeviceInfo |
| 02 | GET_CAPS | feature_id:u8 | 第3.4节能力数据 |
| 03 | GET_STATE | 空 | DeviceState |
| 04 | LIST_TARGETS | start_index:u16 | count:u8 + 最多3个Target；count=0结束 |
| 05 | GET_PROTOCOL_VERSION | 空 | major:u8、minor:u8，当前3、0 |
| 06 | GET_BATTERY | 空 | Battery；按Battery组子项能力返回 |

### 4.2 独立保存

| 命令 | 名称 | 参数 | 成功返回 |
|---|---|---|---|
| 10 | SYNC_FLASH | 空（请求仅含target） | 空（仅error_code=00） |

将指定target的当前完整RAM配置写入Flash，包括Profile目录、名称、活动Profile及各Profile配置、按键、宏、灯效和Sensor等该目标支持的配置；不保存电量等运行状态。SET及Profile创建／重命名／删除／选择／重置、宏上传完成／删除均只修改RAM。GET读取当前RAM，不额外提供Flash快照读取。

SET成功仅表示RAM更新完成；SYNC_FLASH成功必须在本次配置写入Flash完成后返回，失败返回APPLY_FAILED，不支持持久化返回UNSUPPORTED。未同步的修改不保证跨重启保留。保存同一目标的配置，不能保存dongle关联的其他目标。

当前通信桩：Profile／回报率／CPI仍为RAM模型，扩展SET仍只打印，尚未实现RAM应用；10尚未接入SDK／固件，旧native产物返回BAD_COMMAND。上述为待实现契约，不得将打印ACK或旧测试视为RAM应用／Flash成功。

### 4.3 Profile

| 命令 | 名称 | 参数 | 成功返回 |
|---|---|---|---|
| 20 | LIST_PROFILES | start_index:u16 | count:u8 + 最多29个p:u16；count=0结束 |
| 21 | GET_PROFILE | p:u16 | p:u16、name |
| 22 | CREATE_PROFILE | p:u16、name | 空；重复ID拒绝 |
| 23 | RENAME_PROFILE | p:u16、name | 空 |
| 24 | DELETE_PROFILE | p:u16 | 空；不得删除当前／最后一个Profile |
| 25 | SELECT_PROFILE | p:u16 | 空 |
| 26 | RESET_DEFAULTS | p:u16；0表示全部Profile | 空；重置RAM目录、回报率和CPI选择，不改变身份及固件 |

Profile操作仅修改RAM；正式持久化通过10统一同步。当前通信桩只提供RAM模型，重启不保留。

### 4.4 鼠标

| 命令 | 名称 | 参数 | 成功返回 |
|---|---|---|---|
| 30 / 31 | GET / SET_RATE | GET:p:u16；SET:p:u16、hz:u16 | GET:hz:u16；SET:空 |
| 32 / 33 | GET / SET_CPI_STATE | GET:p:u16；SET:p:u16、active:u8 | GET:active:u8；SET:空 |
| 36 / 37 | GET / SET_BUTTON | GET:p:u16、control:u16；SET:p:u16、control:u16、Action | GET:Action；SET:空 |

active为0～CAPS CPI count-1；越界返回BAD_PARAMETER。37仅打印，36返回型号固定测试映射，不受SET影响。

### 4.5 宏（当前打印测试）

| 命令 | 名称 | 参数 | 成功返回 |
|---|---|---|---|
| 40 | GET_MACRO_INFO | id:u16 | id:u16、repeat:u8、repeat_count:u16、action_count:u16、name |
| 41 | MACRO_BEGIN | id:u16、repeat:u8、repeat_count:u16、action_count:u16、name | 空；准备action_count×12B上传缓冲 |
| 42 | MACRO_DATA | id:u16、offset:u16、data_len:u8、data[data_len]，data_len≤54 | next_offset:u16 |
| 43 | MACRO_END | id:u16 | 空；完整校验后仅打印动作，不修改GET测试数据 |
| 44 | MACRO_READ | id:u16、offset:u16、data_len:u8，data_len≤54 | id:u16、offset:u16、data_len:u8、data[data_len] |
| 45 | MACRO_DELETE | id:u16 | 空；仅打印，不修改GET测试数据 |
| 46 | MACRO_ABORT | id:u16 | 空；取消未完成上传 |

DATA必须按offset顺序；next_offset=offset+data_len。宏总动作长度不超过65535B及设备容量。固定次数repeat_count≥1，其他repeat模式为0。GET/READ采用同一份固定测试数据；其他未定义测试槽返回NOT_FOUND。上传缓冲仅用于分块校验，END/ABORT后释放，不是设备宏存储。

### 4.6 灯效和Sensor（当前打印测试）

| 命令 | 名称 | 参数 | 成功返回 |
|---|---|---|---|
| 50 / 51 | GET / SET_LIGHTING | GET:p:u16、zone:u8；SET:p:u16、zone:u8、write_mask:u32、Lighting | GET:Lighting；SET:空 |
| 52 / 53 | GET / SET_SENSOR | GET:p:u16；SET:p:u16、write_mask:u32、Sensor | GET:Sensor；SET:空 |

SET仅校验并打印；GET返回固定测试值，不保留SET数据，不表示物理灯效、Sensor参数已经生效。

### 4.7 子项写入与扩展

Lighting／Sensor的write_mask使用第3.4节相同位号。mask必须非零；query位或未知位返回BAD_PARAMETER；选中已定义但未开放子项返回UNSUPPORTED。未选中字段必须为0；Sensor.flags逐位对应MotionSync／Angle／Ripple，未选中的flag必须为0。GET保持固定值结构，无对应能力的字段为0。上位机每次仅编码本次变更的子项，不重放先前测试输入。

原34、35、54、55、60～65、80～82及其他未定义请求命令统一BAD_COMMAND，不保留2.0兼容分支。C0～EF保留客制命令。键盘层动作0B～0D不代表已定义键盘配置命令。

### 4.8 电量通知（预留）

复用06命令，通过flags区分查询、响应和通知，不增加81专用命令。

| command | flags | seq | payload |
|---|---|---|---|
| 06 | 01 REQ | 请求序号 | target:u8 |
| 06 | 02 RESP | 回显请求序号 | error_code:u8、Battery |
| 06 | 04 NOTIFY | 0 | target:u8、Battery |

通知为完整电量状态，percent／charge沿用第3.2节定义，其余字节填0。Battery子能力bit2=1才声明通知支持；bit0／1决定对应字段是否有效，未支持或未知分别填FF／0。通知未实现时应清零bit2。原联调基线为03；2026-12-05核对的固件源码／native已声明05但仍无通知发送，属于待对齐的能力声明差异，不代表通知可用。当前SDK仅实现REQ／RESP，尚未实现NOTIFY接收通路。预留格式不是已实现能力，启用前须同步完成SDK接收与固件发送验证。

未来实现时，电量百分比或充电状态变化可触发通知；不逐次上报ADC原始采样。上位机按已发现的连接和target隔离状态，独立于待处理请求分发通知，不匹配／完成请求、不回复ACK、不重发配置。目标未知或连接已失效时不更新会话。

低电量阈值和提示策略由产品／UI决定，不增加阈值字段；未知电量不触发低电量告警。连接、重连及显式刷新仍通过06查询，通知不代替首次状态读取。

### 4.9 维护入口

OTA／RF沿用原报文，不套A5头或重新分配命令。当前固件protocol分流F0／FF60到原Boot入口、F1到RF入口、FF64到原app OTA入口，由现有task调用原处理函数及ACK／跳转流程；FF68数据沿main原路径进入既有DFU窗口，不占网驱单RX槽。USB驱动及OTA／RF的发送完成、重启机制保持原行为。

上位机只有独立维护服务契约，尚未实现相应codec、模式切换与重新枚举，不发送维护命令。固件入口已接通不等于网页OTA／RF可用，实机升级、重启及重新枚举需另行验证。
