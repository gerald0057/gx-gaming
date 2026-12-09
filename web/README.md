# Web

正式入口为 `/`，开发、检查和构建从仓库根目录执行。

## 连接与浏览

- 点击「连接设备」。首次使用时在浏览器选择器授权 GX 设备，已有授权时直接在页面点选，也可以选择新设备。页面自动识别支持的硬件和接口，连接过程中无需设置参数。
- 直连鼠标或接收器下只有一只在线鼠标时，轮盘转到对应型号。接收器下有多只鼠标时，按名称和短编号选择要配置的那一只。仅接入接收器时，显示「接收器已连接，等待鼠标」，并监听上线事件。
- 页面刷新后会重新列出已授权的设备，等待本次选择。浏览其他型号不会更换写入目标。配置页绑定选中的硬件实例，同型号设备的草稿和保存操作按 UID 隔离。
- 鼠标读取配置成功后开放灵敏度、按键、灯光和高级设置。默认立即保存。选择「预览后保存」时先更新设备 RAM，点击「保存到设备」才同步 Flash。遇到冲突可明确保存或重新读取。
- 所有型号均可浏览三维外观。GX MK、GX Headset 和 GX Mic 可按已授权的厂商及完整商品名识别，当前没有配置会话。离线浏览无可编辑参数。原型路径 `/prototypes/orbit/` 仅展示外观，不连接设备。
- 首页使用石墨灰地面和固定的冷灰色侧光。悬停时设备上浮，地面投影变宽、变淡。进入配置页时地面淡出。已就绪鼠标的青色弧线独立显示，点击设备或调节图标可进入配置。在开发服务的 `/prototypes/floor/` 可以对照原背景，正式首页只显示选定效果。

## 代码与验证

- `src/app/App.vue` 管理轮盘、选择器及配置页。
- `src/app/driver.ts` 通过 SDK 的 WebHID 适配器发现设备、识别接收器目标并按 UID 管理会话。网页不持有原生 HIDDevice。
- `src/features/orbit/` 提供三维展示、型号匹配和常用设置，`src/features/mouse/` 提供高级设置。
- `src/bindings/vue/use-device-registry.ts` 将会话快照绑定到 Vue，按 UID 执行配置操作。
- 自动化测试使用独立设备夹具，正式入口仅连接真实硬件。

```sh
npm ci
npm run dev
npm run test:unit
npm run build
npm run test:e2e
```

轮盘轨迹的像素回归可在有图形桌面的 UI worktree 单独运行。无头 Chrome 可能使用软件渲染，屏幕上出现的显卡绘制问题需要在硬件加速的窗口核对。

```sh
npm run build
npm run test:e2e --workspace @gx-gaming/web -- --config playwright.ui.config.ts --headed --grep 'visible floor tracks'
```
