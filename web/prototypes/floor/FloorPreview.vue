<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import DeviceOrbit from '../../src/features/orbit/DeviceOrbit.vue';
import AudioPreview from '../../src/features/orbit/AudioPreview.vue';
import { devices, type ProductId } from '../../src/features/orbit/devices';
import '../../src/features/orbit/driver.css';
import './floor.css';

const url = new URL(location.href);
const product = ref<ProductId>(
  devices.find((d) => d.id === url.searchParams.get('device'))?.id ?? 'gx-mouse',
);
const studio = ref(false);
const grazing = ref(url.searchParams.get('floor') !== 'original');
const selected = computed(() => devices.find((d) => d.id === product.value)!);
const lights = devices.map((d) => d.defaultLight ?? null);
const posterRoot = new URL('../orbit/', document.baseURI).href;
const orbit = ref<InstanceType<typeof DeviceOrbit>>();
function chooseFloor(on: boolean) {
  grazing.value = on;
  const address = new URL(location.href);
  if (on) address.searchParams.delete('floor');
  else address.searchParams.set('floor', 'original');
  history.replaceState(history.state, '', address);
}
function select(id: ProductId) {
  product.value = id;
  const address = new URL(location.href);
  address.searchParams.set('device', id);
  history.replaceState(history.state, '', address);
}
function open(id: ProductId) {
  select(id);
  studio.value = true;
}
onMounted(() => orbit.value?.loadModels());
</script>
<template>
  <DeviceOrbit
    ref="orbit"
    :original-floor="!grazing"
    :product="product"
    :studio="studio"
    :configurable-product="null"
    :lights="lights"
    :poster-root="posterRoot"
    @select="select"
    @open="open"
    @back="studio = false"
  >
    <template #toolbar>
      <div v-if="!studio" class="floor-switch" role="group" aria-label="背景对照">
        <button type="button" :aria-pressed="!grazing" @click="chooseFloor(false)">原背景</button>
        <button type="button" :aria-pressed="grazing" @click="chooseFloor(true)">地面侧光</button>
      </div>
    </template>
    <template v-if="studio">
      <AudioPreview v-if="selected.upcoming" :product="selected" :poster-root="posterRoot" />
      <div v-else class="connection-state">产品外观展示</div>
    </template>
  </DeviceOrbit>
</template>
