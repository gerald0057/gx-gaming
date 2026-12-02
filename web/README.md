# Web

Vue 3 配置界面。开发、安装、检查和构建从仓库根目录执行，统一使用根锁文件。

- `src/app/App.vue`：应用装配，通过连接服务管理真实设备与可选模拟设备，并在卸载时释放管理器。
- `src/app/driver.ts`：WebHID 连接、协议发现、目标会话及重连草稿恢复。
- `src/bindings/vue/use-device-registry.ts`：接收外部管理器并订阅快照；绑定销毁只取消订阅，不关闭外部会话。
- `src/app/models.ts`：页面分类、导航与鼠标快照类型。
- `src/features/mouse`：配置交互；默认、重置和 JSON 导入使用同一个型号模型。
- `src/components`：通用组件。

网页不拼接 USB 帧，也不持有 HIDDevice。旧的 `src/device`、`src/transport` 和 `src/protocol` 已迁出，SDK 通过公开 workspace 包入口消费。

```sh
# 仓库根目录
npm ci
npm run dev
npm run test:unit
npm run build
npm run test:e2e
```

首页默认连接真实设备。配对对话框提供可修改的USB标识、HID usage和五按键映射；SDK默认A700:1002、usage 00FF:0001、GPIO映射0/1/2/3/4。选择旧版板型会切换对应按键预设。点击TRY DEMO或访问 `?demo=1` 可加载两台HID协议模拟鼠标。

上位机默认立即写入；预览仅更新RAM，保存同步Flash。电源超时的Never使用0xFFFFFFFF。断连草稿按UID恢复，恢复时不写设备；冲突需要明确保存或重新读取。页面维护入口尚未启用，不代表已支持真实OTA/RF。
