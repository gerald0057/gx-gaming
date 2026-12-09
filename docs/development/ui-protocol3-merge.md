# UI 与 GX HID 3.0 合并预检

2026-12-09 在独立临时副本中预演。本页记录当日基线，供后续集成与复核。

## 基线

| 引用 | 提交 | 核对结果 |
| --- | --- | --- |
| UI 功能和原型 | `8c50efd` | 共同基线 `98ad2ec` 之后有三笔提交。设备选择与就绪标识在 `ffecf01`，地面侧光与轨迹修复在 `f86de44`，原型和资料在 `8c50efd` |
| 远端 `main` | `dcd7599` | 已包含 protocol 提交 `20c05d0`，两者的文件树完全相同 |
| protocol 开发分支 | `20c05d0` | 本地与远端一致。相对共同基线多五笔提交 |
| 本地 `main` | `bd7fd33` | 落后远端 16 笔，可快进。本次未移动该引用 |

## 合并结果

分别用远端 `main` 和 protocol 开发分支预演，得到相同的 10 个冲突文件。UI 三笔提交涉及 56 个文件，其中 46 个可自动合并。模型资产、地面侧光、轨迹纹理和就绪图标本身均无文本冲突。集成时可在独立分支保留 UI 提交历史，再将已核实的 protocol 开发提交合入该分支。验证通过后再更新目标分支。

| 冲突文件 | 需要带入合并结果的行为 |
| --- | --- |
| `web/src/app/driver.ts` | 保留显式点选、UID 隔离和空接收器等待。3.0 通过重新发现或物理重连刷新目标，按顺序处理插拔，只恢复用户选过的来源并重新核对 UID。命令会话重连后读取设备报告值，不自动重放旧输入 |
| `web/src/app/App.vue` | 保留轮盘、就绪标识和手动切换。接收器允许重新发现鼠标。3.0 命令会话区分已读取、已应答和失败，不显示已保存到 Flash。保留 USB 通信联调说明，移除面向用户的演示入口 |
| `web/src/features/orbit/QuickSettings.vue`、`web/src/features/mouse/MouseWorkspace.vue` | 保留主分支的两级能力判断与分项读写限制。CPI 仅展示设备公布的预置，电量独立只读，未知保持未知。保留 UI 对当前所选实例的绑定 |
| `web/tests/e2e/authorized-device.spec.ts`、`web/tests/e2e/smoke.spec.ts`、`web/tests/unit/app-session.test.ts`、`web/tests/unit/connection-service.test.ts` | 同时覆盖选择之前不打开设备、无鼠标时只读等待、多鼠标及替换 UID、手动重新发现、3.0 的只读能力和命令失败恢复 |
| `README.md`、`web/README.md` | 用新连接流程替换旧参数表单与演示入口说明。区分协议规范预留的 Flash 保存命令和当前 SDK、固件实际提供的功能 |

## 无文本冲突的适配点

在主分支 SDK 上直接覆盖 UI 的 56 个文件，`npm run typecheck` 出现 8 个错误。缺失接口包括 `GxClient.subscribe`、`Command.TARGETS_CHANGED` 和旧配置中的 `power`。主分支的 `protocol3.test.ts` 还有三处使用已移除的驱动参数 `demo`。两边各自的类型检查均通过。

- 将 `web/tests/e2e/hid-fixture.ts` 中的目标变化通知替换为 3.0 的重新发现流程。保留用户选择设备后才打开通道、替换 UID 重新选择等断言。
- 将 `web/tests/unit/protocol3.test.ts` 的会话来源移到测试夹具。保留固定 CPI、不可持久化、命令应答和电量回归。
- 更新 `web/tests/e2e/firmware-loopback.spec.ts` 使用新选择器，同时保留真实 C 处理函数的请求、响应和日志断言。无需为测试恢复正式页面的演示功能。

## 验证范围

- UI 快照已通过生产构建、类型、lint、格式、分层、114 项单元测试和 14 项有界面 Chrome 回归，其中包含硬件加速窗口的轨迹像素检查。
- 远端 `main` 在隔离副本通过生产构建、149 项单元测试和 13 项有界面 Chrome 回归，包含 7 项 C 与 TypeScript 联调和浏览器到 C 固件处理程序的测试。使用的 native 工具摘要与[联调契约](https://github.com/gerald0057/gx-gaming/blob/20c05d074c95be0bf13d94c449d9daa384f044b9/docs/protocol/mouse-usb-loopback-contract.md)的 2026-12-05 记录一致。
- 当前结果分别针对两条基线。完成适配后，在同一份合并候选代码上重跑两侧用例，并核对未改动 SDK、固件及协议文档。此次预演没有访问实物设备。

```sh
# 在完成适配的候选分支根目录执行。使用已核对的本机 C 联调工具。
export GX_MOUSE_LOOPBACK_TOOL=/tmp/mouse-webdrv-maintenance/firmware
npm run build && npm run test:unit
npm run lint && npm run format:check && npm run check:boundaries
npm run verify:packages
npm run test:e2e --workspace @gx-gaming/web -- --config playwright.ui.config.ts --headed --workers=1
```
