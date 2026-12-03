<script setup lang="ts">
import type { Product } from './devices';
defineProps<{ product: Product; posterRoot: string }>();
const details = {
  'gx-headset': { title: '折角悬架', alt: '近侧耳罩上方的 Y 形支架和六角轴帽' },
  'gx-mic': { title: '背夹夹口', alt: '无线麦克风背夹与机身之间的夹持间隙' },
};
</script>
<template>
  <figure
    v-if="product.id === 'gx-headset' || product.id === 'gx-mic'"
    class="gx-detail-figure"
    :data-product="product.id"
  >
    <div class="gx-detail-crop">
      <img
        :src="posterRoot + product.id + '.webp'"
        :alt="details[product.id].alt"
        draggable="false"
      />
    </div>
    <figcaption>
      <h3>{{ details[product.id].title }}</h3>
    </figcaption>
  </figure>
</template>
