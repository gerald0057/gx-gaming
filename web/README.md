# Web

Vue 3 配置界面。开发、安装、检查和构建从仓库根目录执行，统一使用根锁文件。

- `src/app/App.vue`：应用装配，创建参考设备会话并在卸载时释放管理器。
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

当前展示虚拟参考鼠标；真实配对与私有协议需要目标固件约定。页面中的占位维护入口不代表已支持真实 OTA/RF。
