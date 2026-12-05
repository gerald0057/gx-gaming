# GX Mouse 与 GX MK 模型

用 Blender 5.2.3 LTS 打开下列源文件。两件资产均为原创电竞外设概念造型，按米建模，Blender 界面以毫米显示。文件中包含可编辑的零件、材质、产品相机和摄影棚。按空格可播放 4 秒的按键和呼吸灯演示，按 F12 可从已设好的角度渲染。

| 模型 | 源文件 | 网页资产 | 棚拍预览 |
| --- | --- | --- | --- |
| GX Mouse，右手五键鼠标 | [gx-mouse.blend](gx-mouse.blend) | [gx-mouse.glb](../../web/public/models/gx-mouse/gx-mouse.glb) | [gx-mouse.webp](../../web/public/models/gx-mouse/gx-mouse.webp) |
| GX MK，ANSI US 87 键键盘 | [gx-mk.blend](gx-mk.blend) | [gx-mk.glb](../../web/public/models/gx-mk/gx-mk.glb) | [gx-mk.webp](../../web/public/models/gx-mk/gx-mk.webp) |

[两件模型的四秒渲染演示](model-preview.mp4) · [鼠标左键按到底的修改前后对照](gx-mouse-press.webp)

**动作与灯光。** Blender 时间线以 24 fps 循环，第 1 帧最亮、第 49 帧最暗。鼠标演示五键按压和滚轮转动，键盘演示 A、左 Shift 与空格，A 与 Shift 有共同按住的时间段。Cycles 使用发光导光件照亮邻近壳体和桌面，独立棚灯维持产品轮廓。

两侧主键的前后投影长约 47.7 mm。左键第 18 帧、右键第 35 帧处于满按状态，前端分别下降约 1.63 mm 与 1.43 mm。导出的 `extras.pressAngleDeg` 记录各自主键绕局部 X 轴的满按角，便于网页复用这段已验证的行程。

**网页接口。** 两件 GLB 均带 PBR 材质、机械动作剪辑和节点自定义属性。机械动作按 24 fps 采样后使用线性插值，保留源动画的缓入、保持和回弹。呼吸灯曲线位于 Blender 的材质动画中；接入网页时由配置驱动 GLB 的自发光材质。摄影棚与地面仅在源文件内。两个 GLB 都采用 glTF 的 Y 向上坐标系。

- 鼠标根节点为 `GX_Mouse`。外形为长 124.61、宽 66.14、高 40.24 mm。前部有 USB-C 凹槽，底部在两块脚贴之间设有传感器窗口。五个活动件的 `extras.controlId` 为 `left`、`right`、`middle`、`back` 和 `forward`。滚轮转轴是中键托架的子节点，标有 `extras.motion = "roll"`。导光件标有 `lightZone = "main"`，材质为 `GXMouse_Lightguide_Main`。
- 键盘根节点为 `GX_MK`。外形为宽 362.06、深 140.58、高 33.75 mm。`Key_<code>` 的 `controlId` 使用 KeyboardEvent.code。字标附着在键帽上，`Glow_<code>` 固定在板上。键下灯芯和对应字标有相同的 `lightZone`，左右导光条使用 `side.l`、`side.r`。同类灯件共用材质，运行时单键变色时要为目标键分配独立材质或逐键颜色数据。

将 Blender 5.2.3 加到 PATH 后，在仓库根目录重建或复核资产。

```sh
blender -b -noaudio --factory-startup --python-exit-code 1 --python art/blender/build_models.py -- all
python3 art/blender/check_models.py
```

将 `all` 换成 `mouse` 或 `keyboard` 可重建单件。重建会重写相应的源文件、GLB 和预览，手工编辑后的版本请先另存。验证会读取两个源文件，分别在空场景里重新导入两个 GLB，检查尺寸、活动部件随动、灯区、发光材质和资产自包含性，并检查鼠标单键、双键按压时的间隙和实际动画行程。

## 轮盘中的音频概念模型

GX Headset 与 GX Mic 是两件预告模型的暂定名称。耳机以折角 Y 形支架连接头梁和盾形耳罩，左侧的分段麦杆向前伸出。无线麦保留背夹和防风罩。发射器正面中央的圆角指示灯使用独立发光材质，灯区为 `main`。轮盘读取 GLB，加载期间使用同一模型渲染的透明海报。

[耳机造型修改前后及轮盘远景对照](gx-headset-comparison.webp)

| 模型 | Blender 源文件 | 网页资产 | 透明海报 |
| --- | --- | --- | --- |
| 电竞耳机 | [gx-headset.blend](gx-headset.blend) | [gx-headset.glb](../../web/public/models/gx-headset/gx-headset.glb) | [gx-headset.webp](../../web/public/prototypes/orbit/gx-headset.webp) |
| 无线麦克风 | [gx-mic.blend](gx-mic.blend) | [gx-mic.glb](../../web/public/models/gx-mic/gx-mic.glb) | [gx-mic.webp](../../web/public/prototypes/orbit/gx-mic.webp) |

在仓库根目录运行下列命令可重建这两件概念模型与海报。

```sh
blender -b -noaudio --factory-startup --python-exit-code 1 --python art/blender/build_audio_teasers.py
```

在命令末尾加上 `-- --only-headset` 可单独重建耳机，加上 `-- --only-mic` 可单独重建无线麦。

修改灯窗造型或海报机位后，重建海报，再生成与它对齐的灯区遮罩。下例仅更新 GX Mic。省略末尾的 `-- gx-mic` 可更新四台设备。此命令使用 ImageMagick 的 `convert` 和 `identify`。

```sh
blender -b --factory-startup -noaudio --python-exit-code 1 --python art/blender/build_poster_masks.py -- gx-mic
```
