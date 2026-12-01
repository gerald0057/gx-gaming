# HID 与私有协议边界

## 已实现的通用传输

`@gx-gaming/hid` 导出 ReportChannel 和平台后端契约；`@gx-gaming/hid/webhid` 导出浏览器适配器。

- Report 包含类型、ReportID 和 Uint8Array；发送时 ReportID 独立传给浏览器，不重复添加前缀。
- Input 的 DataView 按 byteOffset/byteLength 复制，防止暴露原生缓冲区。
- readFeature 返回平台提供的完整 Feature Report 字节，不擅自删除 ReportID 前缀。具体 codec 按协议解释。
- 写入与 Feature 读取有序执行；超时关闭通道，结果可能未知，不自动重发。
- 独占租约先收敛已接受的 I/O，阻止普通发送及观察者接收；释放后旧租约不能继续使用或关闭后续所有者的通道。
- 浏览器句柄只由适配器私有持有。公开描述符使用临时主机 ID，不能替代设备稳定 UID。

当前没有在真实硬件上验证。适配器测试仅替换浏览器 API 边界。

## 两条协议链路

```text
应用配置服务 → 业务协议实现 → ReportChannel
OTA / RF 私有功能 → 维护协议实现 → ReportChannel
```

业务端口提供泛型配置的 read/apply/commit，供可替换的客制实现适配；这些软件方法并未冻结 USB 命令值。

维护端口提供 domain/command/payload 的逻辑请求。字段字节宽度、字节序、响应格式和实际编码尚未确定。维护协议不导入 OTA/RF 功能；ENTER_OTA 由 OTA 功能定义并通过维护协议传输。

## 实现真实 codec 前必须确认

1. 采用已有固件协议还是全新协议；提供对应源码/规范或明确设计权限。
2. 两套协议的 Interface/Usage/ReportID、Report 类型与长度限制。
3. 帧格式、请求关联、响应码、版本协商、分片和完整性校验。
4. 应用态与 Bootloader 的身份关系、重新授权与重连策略。
5. OTA 镜像格式、真实性验证、存储上限和失败恢复。
6. RF 测试参数、统计格式、退出方式及与常规无线链路的资源冲突。

未确认上述内容时不以模拟设备数据或软件端口接口充当量产协议。
