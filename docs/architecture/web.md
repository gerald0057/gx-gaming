# Web 架构

Vue 仅在 L5：`web/src/app`、`bindings/vue`、`features` 和 `components`。

App 是装配入口：选择设备定义，创建纯 TypeScript 会话和管理器，注入 Vue 绑定。绑定通过 shallowRef 镜像快照，销毁时只取消订阅；App 卸载负责 dispose 管理器。

域类型来自 `@gx-gaming/mouse-model`，通用身份与快照来自 `@gx-gaming/device-contracts`，状态机来自 `@gx-gaming/device-runtime`。UI 不直接引用 HID、协议实现或其他包的 src/dist 文件。

Hash 表达当前品类、稳定设备 UID 和鼠标模块。切换品类、实例和模块不重新加载页面，配置状态由外部会话持有。

鼠标工作区包括 Performance、Buttons、Macros、Lighting、Profiles 和 Device。默认、重置与导入共用型号模型；配置写入错误保留草稿并在当前设备显示。保存中仍可编辑，新草稿不会被较旧的保存响应覆盖。

UI 当前使用虚拟参考设备；配对按钮为保留入口，真实设备需补齐协议与型号适配。WebHID 浏览器差异和 Linux 权限属于 transport/平台边界，页面只展示对应状态。

构建、测试、格式与 CI 从仓库根目录执行，静态产物保持为 `web/dist/`。
