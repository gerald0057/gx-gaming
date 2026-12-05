# 鼠标USB协议3.0联合契约

更新日期：2026-12-05。人类用户已在固件会话确认3.0，基础REQ／RESP布局已共同验证，06电量通知及10独立Flash保存为后续文档修订；正式可交付说明见[GX HID 3.0](hid-protocol-v3.md)。原2.0记录归档于实施计划和备份，不作为3.0证据。

## 连接和模拟范围

A700:1002、00FF:0001、64B Input/Output、ReportID0；当前USB固件仅target0。协议和上位机保留经dongle关联目标路由，尚无真实无线转发或BLE直连。Profile目录、每Profile回报率和当前CPI档保留RAM；改键、宏、灯效及Sensor SET只打印，GET固定测试值。现有桩无Flash存储模型；最新规范要求所有SET仅更新RAM作预览、10独立保存，尚未接入，打印ACK不代表RAM应用。仅预留06/flags04电量通知，当前固件不发送，当前SDK未实现接收。电量连接／显式刷新查询，目标仅显式发现／HID重连；不自动重放本地输入。

## 冻结数据

- INFO27B、STATE仅active_profile:u16、CAPS feature_id:u8+sub_mask:u32+组参数；当前实现frame flags仅01/02；文档另预留06的flags04通知，seq0、payload=target+percent+charge，无error_code／ACK；version03 00。
- 一级mask由非零submask派生，默认FF。分组Battery/Rate/CPI/Profile/Buttons/Macro/Lighting/Sensor编号0..7；原联调／TS模拟器子mask03/03/03/3F/03/07/7F/3F。Battery notify为bit2，真实实现后才能声明；最新固件源码及native电量mask为05，但发送尚未实现，列为待对齐差异。
- Rate默认[125,250,500,1000,2000,4000,8000]；CPI[800,1200,1800,2500,3200,6400,13000,26000]，初始rate1000、CPI active0。CAPS单包Rate最多26、CPI13、Sensor LOD23。
- Profile初始1/Default、最多4个、UTF8名称32B，按长度支持BOM/NUL。native UID47584849445631001112131415161718。
- Battery默认FF/00未知，无可靠换算／充电来源；Mock可独立测已知值，不冒充实测。
- Button默认五键control0..4、Action.kind1、arg0依次1/2/4/8/16；actionMask7FF。Action08临时CPI必须属于CAPS列表。
- Lighting zone0、effects1F、speed1..1000；固定GET enabled1/effect1/RGB100,230,197/brightness75/speed500/idle60。
- Sensor固定GET LOD1000/flags1/debounce4（6B）；CAPS LOD1000/2000、debounce0..20 step1。
- Macro4槽、每槽32动作、每动作12B、总1536B，repeat mask0F、delay65535、opcode7E。固定slot0/Test/1动作delay25 opcode6，其余槽GET NOT_FOUND；上传和删除不改变GET fixture。DATA/READ最多54B。
- 所有GET删除source；CPI32仅active，33仅profile+active；旧34/35/54/55/60..65/80..82统一BAD_COMMAND。10已恢复定义为SYNC_FLASH，当前native未实现，仍返回BAD_COMMAND；不再把10列为规范停用命令。未知CAPS id返回UNSUPPORTED。错误码保留空洞6，不重排其他数值。
- 灯效/Sensor SET增加write_mask，必须非0、无query／未知位；已定义但未开放位UNSUPPORTED。未选字段（含Sensor flags各bit）必须0。只发本次变更项，不重放先前打印输入。
- Profile卡片重置直接发送26/p，整机重置发送26/0；不经SET_RATE/CPI或扩展SET重建默认值。相同配置提交不产生请求、revision或新ACK。
- 缺组不显示；无query位不发送该GET、不把本地输入当设备读回；无写位不发SET。失败后显式reload，拒绝排队／后续写入，不自动重试。
- 最新固件已将F0／FF60、F1、FF64分流到既有OTA／RF处理入口；FF68沿main原路径进入DFU窗口。ACK／跳转沿用原模块，不宣称新增发送完成保证。上位机维护codec／重新枚举仍未接入；没有A5维护忙观察或异步轮询。

## 验收入口

使用固件tests/native/build_native.py构建本机stdio工具（每行128hex，stdout128hex或DROP，stderr参数日志），以GX_MOUSE_LOOPBACK_TOOL指向新产物执行根tests/firmware及生产Chrome用例。旧2.0的6项和实机655次记录不复用。3.0本机联合证据见下节；不宣称物理业务通过。

## 3.0验证记录（2026-12-04，REQ／RESP基线）

- 以下记录不包含后续06 NOTIFY、10 SYNC_FLASH及扩展SET的真实RAM应用；这些能力需单独实现和验证。
- SDK126项通过（含7项真实C／TS native联合），Vue23项通过，生产Chrome13项通过，包含浏览器→SDK→真实C handler、桌面／移动布局、控制台、资源加载和目标重发现。
- 构建／类型、Lint、格式、分层、12个SDK包在仓库外独立消费检查通过。
- Review修复先复现失败再通过：Profile卡片reset-only能力误发SET；相同输入零SET假ACK；空接收器在attach发布边界拔插的旧opening Promise竞态。独立审查已复核。
- 最终native：`/tmp/mouse-webdrv-v3/firmware`；SHA-256 `e8a602244170df17a937c219d730fa262109ad39a154afdc8145e6ff411229e9`。
- 执行：`GX_MOUSE_LOOPBACK_TOOL=/tmp/mouse-webdrv-v3/firmware npm run test:unit`；生产构建后执行 `GX_MOUSE_LOOPBACK_TOOL=/tmp/mouse-webdrv-v3/firmware npm run test:e2e --workspace @gx-gaming/web`。
- 旧2.0测试记录不作为本轮证据。未提交／推送／烧录／操作实机；真实电量、物理业务、无线转发及OTA／RF不属于本轮通过范围。原Three.js延迟场景块约640kB（gzip162kB）体积提示保留。

## 当前源码与原验证基线的差异（2026-12-05）

- 本轮重新验证使用 `/tmp/mouse-webdrv-maintenance/firmware`，SHA-256 `604ac6a04ca0ee1894fe3f01510a9ac06a76014a3ac7e881085498e7714ad5d8`。只运行native工具，不操作物理USB设备。
- 实测GET_CAPS(00)返回子mask05；与原TS模拟器／向量的03不同。当前百分比和充电读数仍未知，NOTIFY发送与SDK接收尚未实现；不得把bit2置位当作低电量通知已可用。
- 10独立Flash保存及扩展SET真实RAM应用尚未实现。既有7项C／TS联合用例只证明其覆盖的REQ／RESP路径，不验证新增通知、保存或维护实机闭环。
- 固件源码已接入原维护入口，上位机仍未接通OTA／RF；不能再将固件状态写为吞包占位，也不能将入口测试当作实机升级成功。

### 本轮提交前复核

2026-12-05使用上述604ac6a native重新运行：SDK126项（含真实C联合7项）、Vue23项、生产Chrome13项通过；类型、构建、lint、格式、分层和12包仓库外独立消费检查通过。本轮未访问物理HID、烧录、推送或部署。保存／通知与维护实机能力仍不在通过范围。
