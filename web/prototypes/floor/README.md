# 轮盘地面对照原型

在 UI worktree 的开发服务打开 [地面对照](http://127.0.0.1:5180/prototypes/floor/)。右上角可以切换原背景和地面侧光，已选设备、镜头和轮盘位置都会保留。[直接查看 GX MK](http://127.0.0.1:5180/prototypes/floor/?device=gx-mk)。

模型、光带、机位、字体、拖动和点击沿用现有轮盘。侧光方案在石墨灰地面上增加一束固定的冷灰色光，沿用原轨迹的形状。每个设备有独立的近似接触阴影，悬停时阴影仍投在地面。开启减少动态效果时，设备直接到达终态。无 WebGL 时，设备海报沿用同一套地面坐标。

正式首页已默认使用地面侧光，和本页共用地面样式与投影。背景切换仅供这个开发入口使用。此页不创建硬件会话，也未加入正式站点的构建入口。可在[桌面对照图](../../../docs/development/orbit-floor/comparison.webp)、[手机截图](../../../docs/development/orbit-floor/mobile.webp)和[轮盘录像](../../../docs/development/orbit-floor/walkthrough.mp4)中离线查看。
