# Web 架构

Vue 仅在 L5：`web/src/app`、`bindings/vue`、`features` 和 `components`。

App 是装配入口：选择设备定义，创建纯 TypeScript 会话和管理器，注入 Vue 绑定。绑定通过 shallowRef 镜像快照，销毁时只取消订阅；App 卸载负责 dispose 管理器。

域类型来自 `@gx-gaming/mouse-model`，通用身份与快照来自 `@gx-gaming/device-contracts`，状态机来自 `@gx-gaming/device-runtime`。UI 不直接引用 HID、协议实现或其他包的 src/dist 文件。

Hash 表达当前品类、稳定设备 UID 和鼠标模块。切换品类、实例和模块不重新加载页面，配置状态由外部会话持有。

鼠标工作区包括 Performance、Buttons、Macros、Lighting、Profiles 和 Device。默认、重置与导入共用型号模型；配置写入错误保留草稿并在当前设备显示。GX区分设备报告值与本地测试输入，打印ACK不显示为硬件生效；失败后显式重新读取，重连不重放。

UI通过用户主动授权连接WebHID，支持GX 3.0设备与模拟器。能力决定页面和读写；CPI固定预置。最新规范采用全部SET预览RAM、独立10保存Flash；当前尚未实现保存，页面不展示为可用。电量连接／显式刷新查询；06通知仅文档预留，当前无接收通路或低电量通知验证。WebHID 浏览器差异和 Linux 权限属于 transport/平台边界，页面只展示对应状态。

构建、测试、格式与 CI 从仓库根目录执行，静态产物保持为 `web/dist/`。
