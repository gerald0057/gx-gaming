<script setup lang="ts">
import type { DeviceKind } from '@gx-gaming/device-contracts';

defineProps<{
  kind: DeviceKind;
}>();
</script>

<template>
  <svg class="device-visual" viewBox="0 0 240 168" fill="none" aria-hidden="true">
    <g v-if="kind === 'mouse'" class="device-visual__hardware">
      <path class="device-visual__ghost" d="M43 143 23 155m174-12 20 12M57 31 41 17m142 14 16-14" />
      <path
        class="device-visual__body"
        d="m120 12-42 8-25 29-7 66 21 37h106l21-37-7-66-25-29-42-8Z"
      />
      <path d="m120 12-1 58M78 20l15 49-40-20m109-29-15 49 40-20M46 115l51-17h46l51 17" />
      <path class="device-visual__detail" d="m67 152 30-54-4-29m80 83-30-54 4-29M103 119h34" />
      <path class="device-visual__signal" d="M113 35h14v28h-14zM109 126h22" />
    </g>

    <g v-else-if="kind === 'keyboard'" class="device-visual__hardware">
      <path class="device-visual__ghost" d="m29 131-14 14m196-14 14 14M47 36l-12-13m158 13 12-13" />
      <path class="device-visual__body" d="m34 38 172 5 18 87-19 18H31l-15-17 18-93Z" />
      <path d="m34 38 12 14 160-9m-176 89 184 1M42 63h150M38 82h166M34 101h174M30 120h182" />
      <path
        class="device-visual__detail"
        d="M62 54 47 132m45-77-8 77m39-76-1 76m33-75 8 75m20-74 20 74"
      />
      <path class="device-visual__signal" d="M77 118h72l7 13H70l7-13Z" />
    </g>

    <g v-else-if="kind === 'wireless-mic'" class="device-visual__hardware">
      <path class="device-visual__ghost" d="M31 39h24m-24 14h33m145-14h-24m24 14h-33" />
      <path
        class="device-visual__body"
        d="m92 22 28-12 28 12 8 45-15 26v52l-21 13-21-13V93L84 67l8-45Z"
      />
      <path d="m92 22 28 14 28-14M86 54h68M99 93h42m-42 28h42M120 36v22" />
      <path
        class="device-visual__detail"
        d="m95 32 8 25m42-25-8 25m-19 36v52M78 74c-12 7-18 18-18 31m102-31c12 7 18 18 18 31"
      />
      <path
        class="device-visual__signal"
        d="M70 82c-8 6-12 14-12 23m112-23c8 6 12 14 12 23M53 72c-13 9-20 20-20 33m154-33c13 9 20 20 20 33"
      />
    </g>

    <g v-else class="device-visual__hardware">
      <path class="device-visual__ghost" d="m35 125-17 13m187-13 17 13M63 33 49 19m128 14 14-14" />
      <path class="device-visual__body" d="M47 99V75c0-39 30-63 73-63s73 24 73 63v24" />
      <path
        d="m47 76 19-17 17 7v71l-15 16-23-8-8-35 10-34Zm146 0-19-17-17 7v71l15 16 23-8 8-35-10-34Z"
      />
      <path
        class="device-visual__detail"
        d="M57 62c7-25 29-39 63-39s56 14 63 39M83 82l-18 10v39l18 6m74-55 18 10v39l-18 6"
      />
      <path class="device-visual__signal" d="m174 137-16 10-26 1m-3-5 8 10m-8-10 10-7" />
    </g>
  </svg>
</template>

<style scoped>
.device-visual {
  width: 100%;
  overflow: visible;
  stroke: currentcolor;
  stroke-linecap: square;
  stroke-linejoin: bevel;
  stroke-width: 1.35;
  vector-effect: non-scaling-stroke;
}

.device-visual__body {
  fill: rgb(255 255 255 / 2%);
  stroke: var(--gx-text-primary);
  stroke-width: 1.7;
}

.device-visual__detail {
  stroke: #575757;
  stroke-dasharray: 3 4;
}

.device-visual__ghost {
  stroke: #363636;
}

.device-visual__signal {
  stroke: var(--gx-text-primary);
  transition:
    opacity 320ms ease,
    filter 320ms ease;
}
</style>
