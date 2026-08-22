# GX Gaming Logo 规范

## 主标识

网页主标识采用横向 `GX GAMING` 字标：宽体 `G` 提供稳定感，实心几何 `X` 作为视觉中心，较小的 `GAMING` 位于右侧。`X` 的左下至右上主笔形成速度方向，较短的副笔保证字符识别。

生产实现使用 [`GxWordmark.vue`](../../web/src/components/GxWordmark.vue) 提供响应式 SVG 容器，并加载经过透明化和边界裁切的 [`gx-gaming-wordmark.png`](../../web/src/assets/gx-gaming-wordmark.png)。该资产来自确认后的最终参考图，保证 `GX`、剑锋及 `GAMING` 的形状和比例保持一致。

## 比例与尺寸

| 项目             | 规范                           |
| ---------------- | ------------------------------ |
| SVG `viewBox`    | `0 0 649 171`                  |
| 桌面 Header 宽度 | `232px`                        |
| 移动 Header 宽度 | `184px`                        |
| 推荐显示高度     | `40–56px`                      |
| 完整字标最小高度 | `28px`                         |
| 安全区           | 四周至少保留 Logo 高度的 `20%` |

需要调整尺寸时，在父级覆盖 `--gx-wordmark-width` 和 `--gx-wordmark-mobile-width`，不要修改 SVG 坐标或拉伸宽高比。

```css
.product-header {
  --gx-wordmark-width: 220px;
  --gx-wordmark-mobile-width: 168px;
}
```

## 颜色

Logo 主资产为透明底白色字标：

- 深色背景使用原始白色字标；
- 浅色背景需要另行导出黑色资产，不使用 CSS 滤镜反相；
- 不使用渐变、描边、阴影或发光；
- 状态色不得应用到完整 Logo，可用于 Logo 旁的小面积状态指示。

Logo 与背景的对比度建议不低于 `4.5:1`。

## 网页集成

Vue 页面优先直接使用组件：

```vue
<script setup lang="ts">
import GxWordmark from "@/components/GxWordmark.vue";
</script>

<template>
  <a class="brand" href="/" aria-label="GX Gaming 首页">
    <GxWordmark />
  </a>
</template>
```

SVG 本身作为装饰元素并设置了 `aria-hidden="true"`。用于链接或导航时，父元素必须提供可访问名称。

## 动效

- 首次进入：`420ms` 短距离淡入；
- Hover：整体最多水平移动 `2px`，仅主笔轻微加速；
- 不旋转、不闪烁、不循环播放；
- 必须遵循 `prefers-reduced-motion`。

## 可选交付形式

1. **Vue 组件（推荐）**：通过 SVG 容器加载最终透明 PNG，支持响应式尺寸、Hover 和无障碍属性。
2. **透明 PNG**：作为当前视觉母版，不得重新压缩、拉伸或改变宽高比。
3. **独立 SVG**：仅在获得与母版逐像素一致的正式矢量源文件后替换当前资产。

## 禁止项

- 不得非等比拉伸、压缩或旋转；
- 不得在 Logo 内加入纹理、噪点、渐变和多色分区；
- 不得单独改变 `GAMING` 字距或替换为系统字体；
- 不得让动画改变 `X` 的字符识别；
- 不得在安全区内叠放状态文字、设备名称或连接图标。
