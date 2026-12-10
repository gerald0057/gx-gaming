<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue';
import wordmark from '../../assets/gx-gaming-wordmark.png';
import type { ProductId, ModelLight } from './devices';
import { mountOrbit } from './controller.js';
import ConfigurationMarker from './ConfigurationMarker.vue';
import './style.css';
import './ground.css';
const props = defineProps<{
  product: ProductId;
  studio: boolean;
  configurableProduct: ProductId | null;
  lights: (ModelLight | null)[];
  posterRoot: string;
  originalFloor?: boolean;
}>();
const emit = defineEmits<{ select: [id: ProductId]; open: [id: ProductId]; back: [] }>();
const root = ref<HTMLElement>();
let orbit: ReturnType<typeof mountOrbit> | undefined;
onMounted(() => {
  orbit = mountOrbit(root.value!, {
    onSelect: (id: ProductId) => emit('select', id),
    onOpen: (id: ProductId) => emit('open', id),
    onBack: () => emit('back'),
  });
  orbit.setConfigurable(props.configurableProduct);
  orbit.setLights(props.lights);
  orbit.setRoute(props.product, props.studio, true);
});
watch(
  () => [props.product, props.studio],
  () => orbit?.setRoute(props.product, props.studio),
);
watch(
  () => props.lights,
  (lights) => orbit?.setLights(lights),
);
watch(
  () => props.configurableProduct,
  (id) => orbit?.setConfigurable(id),
);
// Only the design comparison toggles this at rest. Wait for `hidden` to update.
watch(
  () => props.originalFloor,
  () => orbit?.redrawGround(),
  { flush: 'post' },
);
defineExpose({
  loadModels: () => orbit?.loadModels(),
  testLight: () => orbit?.testLight(),
});
onBeforeUnmount(() => orbit?.dispose());
</script>
<template>
  <main
    ref="root"
    class="orbit"
    :class="{ 'grazing-light': !originalFloor }"
    aria-label="Device carousel"
  >
    <div class="atmosphere" aria-hidden="true"></div>
    <div class="floor" aria-hidden="true">
      <div v-for="ring in 2" :key="ring" class="floor-track"><i></i></div>
    </div>
    <div class="studio-surface" :hidden="originalFloor" aria-hidden="true"></div>
    <canvas class="ground-shadows" :hidden="originalFloor" aria-hidden="true"></canvas>
    <header class="masthead">
      <img class="wordmark" :src="wordmark" alt="GX Gaming" />
      <button id="back-orbit" type="button" lang="zh-CN" hidden>
        <span aria-hidden="true">←</span> 返回
      </button>
      <slot name="toolbar" />
    </header>

    <div
      id="scene"
      class="scene"
      role="button"
      aria-label="打开 GX Mouse。使用左右方向键切换设备。"
      tabindex="0"
    >
      <ConfigurationMarker />
      <div class="projections" aria-hidden="true">
        <div class="projection" data-projection="0">
          <img :src="posterRoot + 'gx-mouse.webp'" alt="" draggable="false" />
        </div>
      </div>
      <canvas id="stage" aria-hidden="true"></canvas>
    </div>
    <div class="identity">
      <h1>YOUR GEAR.<br /><span>YOUR RULES.</span></h1>
    </div>
    <div class="product" aria-live="polite" aria-atomic="true">
      <h2 id="model">GX Mouse</h2>
      <p id="detail" lang="zh-CN">电竞鼠标</p>
    </div>
    <nav class="transport" aria-label="Rotate devices">
      <button id="previous" class="arrow" type="button" aria-label="Previous device">
        <svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="m14 6-6 6 6 6" /></svg>
      </button>
      <div class="position" role="group" aria-label="Select a device"></div>
      <button id="next" class="arrow" type="button" aria-label="Next device">
        <svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="m10 6 6 6-6 6" /></svg>
      </button>
    </nav>
    <p class="hint">
      <svg viewBox="0 0 28 16" fill="none" aria-hidden="true">
        <path d="M2 8h24M6 4 2 8l4 4m16-8 4 4-4 4" /></svg
      ><span lang="zh-CN">拖动旋转<span class="open-hint"> · 点击设备</span></span>
    </p>
    <section id="studio" class="studio" aria-labelledby="studio-name" lang="zh-CN" hidden inert>
      <div class="studio-hero">
        <div class="studio-title">
          <p id="studio-type"></p>
          <h2 id="studio-name" tabindex="-1"></h2>
        </div>
      </div>
      <div id="studio-settings"><slot /></div>
    </section>
  </main>
</template>
