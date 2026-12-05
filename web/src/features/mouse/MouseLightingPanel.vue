<script setup lang="ts">
import { allows } from './access';
import type { MouseCapabilities, MouseLightingSettings } from '@gx-gaming/mouse-model';

const props = defineProps<{
  capabilities: MouseCapabilities;
  lighting: MouseLightingSettings;
}>();

const emit = defineEmits<{
  update: [lighting: MouseLightingSettings];
}>();

const update = (patch: Partial<MouseLightingSettings>): void => {
  emit('update', { ...props.lighting, ...patch });
};

const eventValue = (event: Event): string => (event.target as HTMLInputElement).value;
const eventNumber = (event: Event): number => Number(eventValue(event));
const eventChecked = (event: Event): boolean => (event.target as HTMLInputElement).checked;
</script>

<template>
  <div class="mouse-panel">
    <div class="mouse-panel__intro">
      <div>
        <span class="mouse-panel__eyebrow">04 / RGB</span>
        <h3>One-zone lighting</h3>
      </div>
      <p>{{ capabilities.rgbZoneCount }} ZONE · 本地输入示意 · Profile-aware state</p>
    </div>

    <p v-if="!allows(capabilities, 'lighting', 0)" role="note">
      未查询 · 本地测试输入，不是设备读回
    </p>
    <div class="lighting-layout">
      <div class="lighting-preview" :style="{ '--preview-color': lighting.color }">
        <div class="lighting-preview__mouse">
          <svg viewBox="0 0 300 440" aria-hidden="true">
            <path
              d="M150 18C84 18 49 80 49 174v91c0 99 36 157 101 157s101-58 101-157v-91C251 80 216 18 150 18Z"
            />
            <path d="M150 20v140M50 176h200" />
            <rect x="137" y="67" width="26" height="61" rx="13" />
          </svg>
          <span :class="{ 'is-on': lighting.enabled && lighting.effect !== 'off' }"></span>
        </div>
        <div>
          <span class="mouse-card__label">LOCAL INPUT</span>
          <strong>{{ lighting.effect.toUpperCase() }}</strong>
          <small>{{ lighting.color.toUpperCase() }} · {{ lighting.brightness }}%</small>
        </div>
      </div>

      <div class="lighting-controls">
        <label class="mouse-toggle">
          LIGHTING ENABLED
          <input
            type="checkbox"
            :disabled="!allows(capabilities, 'lighting', 1)"
            :checked="lighting.enabled"
            @change="update({ enabled: eventChecked($event) })"
          />
        </label>

        <div class="effect-grid">
          <button
            v-for="effect in capabilities.lightingEffects"
            :key="effect"
            class="mouse-button"
            :class="{ 'is-active': lighting.effect === effect }"
            type="button"
            :disabled="!allows(capabilities, 'lighting', 2)"
            @click="update({ effect })"
          >
            {{ effect }}
          </button>
        </div>

        <div class="mouse-grid">
          <div class="mouse-field">
            <label for="lighting-color">COLOR</label>
            <div class="color-field">
              <input
                id="lighting-color"
                type="color"
                :disabled="!allows(capabilities, 'lighting', 3)"
                :value="lighting.color"
                @change="update({ color: eventValue($event) })"
              />
              <input
                type="text"
                :disabled="!allows(capabilities, 'lighting', 3)"
                :value="lighting.color"
                @change="update({ color: eventValue($event) })"
              />
            </div>
          </div>

          <div class="mouse-field">
            <label for="lighting-brightness">BRIGHTNESS · {{ lighting.brightness }}%</label>
            <input
              id="lighting-brightness"
              class="mouse-range"
              type="range"
              min="0"
              max="100"
              :disabled="!allows(capabilities, 'lighting', 4)"
              :value="lighting.brightness"
              @change="update({ brightness: eventNumber($event) })"
            />
          </div>

          <div class="mouse-field">
            <label for="lighting-speed">EFFECT SPEED · {{ lighting.speed }}</label>
            <input
              id="lighting-speed"
              class="mouse-range"
              type="range"
              :min="capabilities.lightingSpeed?.min ?? 0"
              :max="capabilities.lightingSpeed?.max ?? 100"
              :disabled="!allows(capabilities, 'lighting', 5)"
              :value="lighting.speed"
              @change="update({ speed: eventNumber($event) })"
            />
          </div>

          <div class="mouse-field">
            <label for="lighting-idle">IDLE OFF TIMER</label>
            <select
              id="lighting-idle"
              :disabled="!allows(capabilities, 'lighting', 6)"
              :value="lighting.idleTimeoutMinutes"
              @change="update({ idleTimeoutMinutes: eventNumber($event) })"
            >
              <option
                v-if="![0, 1, 5, 10, 30].includes(lighting.idleTimeoutMinutes)"
                :disabled="!allows(capabilities, 'lighting', 6)"
                :value="lighting.idleTimeoutMinutes"
              >
                {{ Math.round(lighting.idleTimeoutMinutes * 60) }} seconds
              </option>
              <option :value="0">0 seconds</option>
              <option :value="1">1 minute</option>
              <option :value="5">5 minutes</option>
              <option :value="10">10 minutes</option>
              <option :value="30">30 minutes</option>
            </select>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.lighting-layout {
  display: grid;
  grid-template-columns: minmax(300px, 0.8fr) minmax(380px, 1.2fr);
  overflow: hidden;
  border: 1px solid var(--gx-border);
  border-radius: var(--gx-radius-medium);
  background: #0d0d0d;
}

.lighting-preview {
  display: grid;
  place-items: center;
  min-height: 570px;
  padding: 34px;
  border-right: 1px solid var(--gx-border);
  background:
    radial-gradient(
      circle at 50% 58%,
      color-mix(in srgb, var(--preview-color) 12%, transparent),
      transparent 28%
    ),
    linear-gradient(rgb(255 255 255 / 2%) 1px, transparent 1px),
    linear-gradient(90deg, rgb(255 255 255 / 2%) 1px, transparent 1px), #090909;
  background-size:
    auto,
    30px 30px,
    30px 30px,
    auto;
  text-align: center;
}

.lighting-preview__mouse {
  position: relative;
}

.lighting-preview svg {
  width: min(210px, 65vw);
  fill: #0e0e0e;
  stroke: #8a8a8a;
  stroke-width: 1.4;
}

.lighting-preview__mouse span {
  position: absolute;
  right: 26%;
  bottom: 18%;
  left: 26%;
  height: 8px;
  border-radius: 50%;
  background: var(--preview-color);
  opacity: 0;
  filter: blur(7px);
  transition: opacity 250ms ease;
}

.lighting-preview__mouse span.is-on {
  opacity: 0.9;
  box-shadow: 0 0 36px 14px var(--preview-color);
}

.lighting-preview strong,
.lighting-preview small {
  display: block;
  margin-top: 8px;
  font-family: var(--gx-font-mono);
}

.lighting-preview strong {
  font-size: 0.9rem;
}

.lighting-preview small {
  color: var(--gx-text-muted);
  font-size: 0.58rem;
}

.lighting-controls {
  display: grid;
  gap: 20px;
  align-content: center;
  padding: clamp(28px, 5vw, 58px);
}

.effect-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(100px, 1fr));
  gap: 7px;
}

.color-field {
  display: grid;
  grid-template-columns: 48px 1fr;
  gap: 8px;
}

.color-field input[type='color'] {
  width: 48px;
  min-height: 42px;
  padding: 4px;
  border: 1px solid #343434;
  background: #0a0a0a;
}

@media (max-width: 820px) {
  .lighting-layout {
    grid-template-columns: 1fr;
  }

  .lighting-preview {
    min-height: 430px;
    border-right: 0;
    border-bottom: 1px solid var(--gx-border);
  }
}
</style>
