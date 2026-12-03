# GX 电竞拟真设备轮盘实施计划

> 设计基线，2026-12-02。已确认电竞拟真风格、单型号立体轮盘、本地 Blender 真实三维模型、可动按键、呼吸灯和氛围灯。下列任务按可独立评审的产物排列。

**目标**　让用户在同一台设备模型上完成选型号、看材质、试按键、调灯效。相机在切换时运动，进入配置后稳定下来，给观察细微变化留出空间。

**架构**　Vue 管导航、焦点、表单和设备会话，一个 Three.js 场景负责模型、相机与光照。模型按型号或 SKU 复用，编辑草稿和保存操作归属具体 UID。本地 Blender 5.2.3 LTS 制作可编辑的 `.blend`，输出网页用的 `.glb` 与同机位静态图。实施范围为 UI worktree，协议协作点在阶段 5 标明。[已评审的设计与分镜](../../development/device-carousel-proposal.md)

**首批选型**　GX Mouse 使用已有的 GX-M1 设备定义（路由设备 ID `gx-m1-falcon`），五键、一个逻辑灯区。GX MK 键盘按 ANSI TKL 制作原创外观样件，便于看清普通键、长键和方向区。键盘布局及具体壳体材质是制作建议。获得 GX 工业设计资料后以实际型号为准。已有 Vector 用于验证第二型号切换、能力差异和独立草稿。

## 商品资料与制作依据

| 参考物 | 可核实的商品细节 | 用于 GX 的观察与决策 |
| --- | --- | --- |
| Logitech G502 X PLUS | 官方产品页提供 3D 图集，说明其为 8 颗 LED 的阵列。指南用相同视角展示多种指示色。[产品页](https://www.logitechg.com/en-us/shop/p/g502-x-plus-wireless-lightforce) · [指南第 9 页](https://www.logitech.com/assets/66193/2/g502-x-artanis-web-qsg.pdf#page=9) | 看灯带如何嵌入壳体、按钮缝如何在黑色表面上显形。调色验收固定相机与白平衡，便于比较。 |
| Razer Cobra Pro | 影片先交代侧面轮廓，再转到底缘灯带特写。手册给出滚轮、标志与底灯位置，以及亮度开关、常亮和呼吸效果。[商品影片与文字稿](https://www.razer.com/gaming-mice/razer-cobra-pro) · [灯位规格](https://dl.razerzone.com/master-guides/RazerSynapse3/COBRAPRO-00000175-en.pdf#page=7) · [亮度与灯效](https://dl.razerzone.com/master-guides/RazerSynapse3/COBRAPRO-00000175-en.pdf#page=24) | 学习底缘导光件与桌面之间的距离、明暗过渡，以及转入时显露侧键的机位。GX Mouse 的预览部位统一受自己的单灯区驱动。 |
| SteelSeries Aerox 3 Wireless Onyx | 官方说明三区 RGB 透过穿孔外壳，并展示壳体与内部件。[产品图与分解图](https://steelseries.com/gaming-mice/aerox-3-2022) | 重点看壳壁如何挡光。GX 外壳按实际遮挡建模；同一光源在不同可见部位可以有不同亮度。 |
| Razer BlackWidow V4 Pro | 官方说明逐键光透过透明轴壳，机身两侧与可拆腕托拥有底光。手册区分呼吸、触发后衰减、向相邻键传播三种行为。[结构说明](https://www.razer.com/newsroom/product-news/experience-ultimate-control-and-immersion-with-the-new-razer-blackwidow-v4-pro) · [手册第 22 页](https://dl.razerzone.com/master-guides/RazerSynapse3/BLACKWIDOWV4PRO-00000653-en.pdf#page=22) · [官方演示](https://www.youtube.com/watch?v=IBtSx1BAhnI) | 分开制作字符透光、键间漏光和底缘导光条。用单次按下、持续按住和松开检查机械动作与灯光时序。 |
| HyperX Alloy Origins PBT | 外露 LED 配合 PBT 键帽及铝制机身。[产品说明](https://row.hyperx.com/products/hyperx-alloy-origins-pbt-mechanical-gaming-keyboard) | 取两个相邻键作近景样块，从低角度检查键帽裙边遮光、键间亮部和邻近表面的染色。 |
| SteelSeries PrismCaps | 这款可替换键帽通过字符与半透明侧壁出光，官方列出兼容的键盘型号。[结构与兼容型号](https://steelseries.com/blog/prismcaps-pudding-style-pbt-doubleshot-keycaps-specs-520) | 作为键帽材质对照。首轮样件用实体键裙与透光字符；如果目标 GX 键帽使用半透明侧壁，再调整实际出光面。 |

看动态效果可从官方展示中的 Breathing、Static 和 Reactive 三项入手，对照周期性变化、恒定亮度与输入触发三种表现。[Razer Chroma 灯效展示](https://www.razer.com/eu-en/chroma)

公开商品照和影片适合确定灯的位置、遮挡关系和镜头语言。GX 的绝对亮度、呼吸周期、按键行程和延迟需用样机或工程参数校准。厂商的多灯区、特定键材和灯效数量只归属于对应参考产品。

## 从样机或设计资料采集什么

- **几何**　优先工业 CAD，其次为带比例尺的顶、侧、正视以及三分之四视角照片。记录长宽高、底缘离桌高度、左右键的转轴方向、滚轮宽度和键帽行程；键盘额外记录布局、配列与长键尺寸。
- **光学**　同机位、固定曝光与白平衡、同一块中性桌面，拍关灯、红色低亮、青色高亮三组。加拍侧面近景。留一段完整呼吸视频，记录周期、最低亮度和亮度滑杆位置；响应式录下触发及其后的衰减。
- **缺少样机时的交付**　用真实尺寸逻辑制作原创概念几何，保留光口与枢轴可调整的源文件，并将参考周期标为网页预览值。首轮外观可评审，精确型号复原待有对应证据后校准。

## 制作顺序

| 阶段 | 工作与主要落点 | 可评审交付与通过条件 |
| --- | --- | --- |
| 1 · 比例和机位 | 在 `art/blender/` 建立 GX Mouse 与 GX MK 白模，把可动部件原点放在铰点或行程轴。锁定俯视、侧视、三分之四三个机位。 | 两件实比例白模、三个固定角度、鼠标五键分件表和键盘布局图。前侧键与滚轮在定格画面中均可辨识。 |
| 2 · GX Mouse 拟真样件 | 同一份 `.blend` 完成壳体分缝、倒角、哑光塑料、橡胶滚轮和有厚度的导光件。同步导出 `web/public/models/gx-mouse/gx-mouse.glb` 及海报。将 Three.js 声明在 `web/package.json` 并同步根锁文件，加载首个模型，建立浏览器与 Blender 的对照机位。 | 第一件交付包含**可旋转的网页模型**，以及相同机位的关灯、常亮、完整呼吸循环。关灯能辨壳体与滚轮，高亮能看清光带边界、侧键缝和桌面局部受光。 |
| 3 · 立体轮盘 | 在 `web/src/app/App.vue` 接入设备舞台。复用单一画布和相机，用户切换时旧型号沿弧线后退，新型号旋转并靠近，从小到大占据中心。模型外保留原生按钮、型号、连接状态和同型号实例选择。 | 一鼠一键可前后切换，沿用分镜的 620 ms 初始节奏。快速连切停在最后一次选择；同型号换实例只换数据。减少动态效果时直接定位，手机横滑切换、纵向照常滚动。 |
| 4 · 鼠标配置联动 | 在 `MouseLightingPanel.vue` 与 `MouseButtonsPanel.vue` 将现有设置接到同一个模型。输入取当前 Profile 的 `enabled/effect/color/brightness/speed` 和设备能力。模型点击映射为 `left/right/middle/back/forward`，滚轮转动与中键按压分别驱动。 | GX Mouse 演示关灯、常亮、呼吸、光谱和响应式；Vector 仅展示其支持的关灯、常亮和呼吸。调色、改速即时可见，切换设备或 Profile 后预览跟随新草稿。拖动查看外观时不触发按键绑定。 |
| 5 · 键盘和动作 | 制作 `art/blender/gx-mk.blend` 与对应 GLB。按键独立位移并可同时保持，中性棚光下检查键帽、字符和定位面。用实际键位标识从网页事件定位模型节点。 | 用 A、Shift、Space 验证短按、长按、组合键和失焦复位；两相邻键对比受光，低视角查看底缘。先交付网页试按和模型预览。真实设备动作镜像在设备层能按 UID 提供事件后接入。 |
| 6 · 性能、降级与回归 | 当前型号按需加载，邻项先用海报。静态停稳时停止连续绘制，动态灯效可见时才更新；页面隐藏时暂停。加载失败、WebGL 不可用或上下文丢失时保留海报、切换和配置。 | 在记录型号的桌面与较弱 GPU 上预热后各采样 30 秒，记录画布大小、DPR、P95 帧时、首次可见时间和绘制调用。首轮预算为桌面 16.7 ms、较弱设备 33.3 ms 的 P95 帧时，据实测调节像素比、Bloom 分辨率及透明材质。 |

键盘建模可在阶段 2 的材质与曝光定下来后并行开展。只有建模源文件、发布用 GLB 与海报进入资产目录，商品参考资料保留原始链接。

## 灯光制作与验收

| 光的作用 | 网页实现 | 固定镜头下检查 |
| --- | --- | --- |
| 棚光交代材质 | 中性环境贴图配窄轮廓高光；Blender 与网页共用 HDRI、朝向、视角及 sRGB 输出。优先对齐 Khronos PBR Neutral 色调映射；额外棚灯在两端分别设置。 | 先看关灯图。塑料、橡胶和导光件靠不同宽度的高光可辨，键缝清楚，暗部有层次。 |
| 设备灯与呼吸 | 发光芯和导光件按实际出光面分组。常亮固定强度，呼吸用平滑重复的亮度曲线。亮度控制峰值，速度控制周期。首轮预览可试 4 秒一周期，实测后替换。 | 固定色相，比较 0%、25%、50%、100% 各档；观察低谷、上升、峰值和下降。关灯或亮度为零时设备光归零，棚光稳定。 |
| 氛围光与溢光 | 暗色桌面建立接触阴影。用随发光强度变化的局部照明或遮罩表现壳边、键间和桌面染色；少量 Bloom 只处理明亮边缘。展台背景氛围明暗单独调节。 | 峰值时灯芯最亮、近处受光次之、远处衰减。关闭设备光后其染色消失；关闭 Bloom 后仍能看清光口、出光方向和接触阴影。 |
| 按压反馈 | 页面试按驱动对应键的压下和回弹；支持响应式的设备可同步触发亮起与衰减。渲染逐帧更新留在 UI，只有实际配置改动走现有会话 API。 | 按住时部件维持下压，松开、指针取消或页面失焦后复位。持续播放呼吸时，配置更新次数保持稳定。 |

材质导出、发光强度、色彩管理与后处理分别按官方文档核对。颜色贴图按 sRGB 处理，粗糙度、法线等按数据读取，后处理只做一次输出转换。[Blender glTF 导出](https://docs.blender.org/manual/en/latest/addons/scene_gltf2.html) · [Three.js GLTFLoader](https://threejs.org/docs/pages/GLTFLoader.html) · [Three.js 色彩管理](https://threejs.org/manual/pages/color-management.html) · [Khronos PBR Neutral](https://github.com/KhronosGroup/ToneMapping/blob/main/PBR_Neutral/README.md) · [Three.js Bloom](https://threejs.org/docs/pages/UnrealBloomPass.html)

## 执行检查

- [ ] **资产复检**　用 Blender 重新打开源文件，再单独加载导出的 GLB。检查尺寸、节点与枢轴、灯区映射、贴图、三个固定视角，以及鼠标五键与键盘长键行程。
- [ ] **画面对照**　同一机位、曝光、画布大小及动画相位并排比较实物参考、Blender 和网页。评审轮廓、键缝、材质高光、出光边界和溢光范围；有样机视频时比较呼吸周期。网页像素回归另行固定浏览器、GPU 和 DPR。
- [ ] **会话回归**　在 `web/tests/e2e/smoke.spec.ts` 保留双鼠标草稿、能力差异、显式保存和配置深链覆盖。加入连切时旧模型迟到、无 WebGL 配置、减少动态效果以及模型下载失败的用例。按键同时按下与灯区归零分别在组件或状态层验证。
- [ ] **工作区验证**　在 UI worktree 运行 `npm run check:boundaries`、`npm run lint`、`npm run test:unit`、`npm run build`，然后执行 `npm run test:e2e --workspace @gx-gaming/web -- --config playwright.ui.config.ts`。视觉与帧时单列实测结果。

首个评审节点为 GX Mouse 在网页中的同机位对照和呼吸视频。通过后，再把经确认的棚光、材质及相机应用到键盘和第二型号。
