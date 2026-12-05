<script setup lang="ts">
import type { DeviceKind } from '@gx-gaming/device-contracts';
import DeviceVisual from './DeviceVisual.vue';

const props = defineProps<{
  kind: DeviceKind;
  title: string;
  subtitle: string;
  capabilityLabel: string;
  index: string;
  deviceCount: number;
  active?: boolean;
  planned?: boolean;
}>();

const emit = defineEmits<{
  select: [kind: DeviceKind];
}>();

const select = (): void => {
  emit('select', props.kind);
};
</script>

<template>
  <button
    class="device-card"
    :class="{ 'device-card--active': active, 'device-card--planned': planned }"
    :aria-pressed="active"
    type="button"
    @click="select"
  >
    <span class="device-card__index">{{ index }}</span>

    <span class="device-card__visual" aria-hidden="true">
      <DeviceVisual :kind="kind" />
    </span>

    <span class="device-card__copy">
      <strong>{{ title }}</strong>
      <span>{{ subtitle }}</span>
      <small>{{ capabilityLabel }}</small>
    </span>

    <span class="device-card__state">
      <span class="device-card__state-dot"></span>
      {{ planned ? 'SYSTEM PREVIEW' : `${deviceCount} CONNECTED` }}
    </span>
  </button>
</template>

<style scoped>
.device-card {
  position: relative;
  display: grid;
  flex: 1 1 0;
  min-width: 0;
  min-height: 320px;
  padding: 22px;
  overflow: hidden;
  border: 1px solid var(--gx-border);
  border-radius: var(--gx-radius-large);
  background: linear-gradient(145deg, var(--gx-surface-raised), var(--gx-surface));
  color: var(--gx-text-primary);
  text-align: left;
  cursor: pointer;
  transition:
    flex-grow 440ms cubic-bezier(0.22, 1, 0.36, 1),
    transform 240ms ease,
    border-color 320ms ease,
    background 320ms ease,
    opacity 320ms ease;
}

.device-card::after {
  position: absolute;
  inset: 0;
  background: linear-gradient(115deg, transparent 30%, rgb(255 255 255 / 7%), transparent 65%);
  content: '';
  opacity: 0;
  transform: translateX(-70%);
  transition:
    opacity var(--gx-motion-standard),
    transform 520ms ease;
}

.device-card:hover {
  border-color: var(--gx-border-active);
  transform: translateY(-5px);
}

.device-card:hover::after {
  opacity: 1;
  transform: translateX(70%);
}

.device-card--active {
  flex-grow: 2.15;
  border-color: #4b4b4b;
  background: linear-gradient(145deg, #1a1a1a, #0d0d0d);
  box-shadow: inset 0 2px 0 #8c8c8c;
}

.device-card--planned:not(.device-card--active) {
  color: #a1a1a1;
  opacity: 0.72;
}

.device-card__index,
.device-card__state {
  position: relative;
  z-index: 1;
  font-family: var(--gx-font-mono);
  font-size: 0.66rem;
  letter-spacing: 0.12em;
}

.device-card__index {
  position: absolute;
  top: 20px;
  right: 20px;
  color: var(--gx-text-muted);
}

.device-card__visual {
  display: grid;
  place-items: center;
  min-height: 176px;
  transition: transform 440ms cubic-bezier(0.22, 1, 0.36, 1);
}

.device-card__visual > * {
  width: min(92%, 238px);
  filter: drop-shadow(0 16px 22px rgb(0 0 0 / 50%));
}

.device-card:hover .device-card__visual,
.device-card--active .device-card__visual {
  transform: translateY(-4px) scale(1.035);
}

.device-card__copy {
  display: grid;
  gap: 5px;
  align-self: end;
}

.device-card__copy strong {
  font-size: 1.15rem;
  font-weight: 600;
}

.device-card__copy span,
.device-card__copy small,
.device-card__state {
  color: var(--gx-text-muted);
}

.device-card__copy span {
  font-size: 0.78rem;
}

.device-card__copy small {
  max-height: 0;
  overflow: hidden;
  font-family: var(--gx-font-mono);
  font-size: 0.58rem;
  letter-spacing: 0.09em;
  opacity: 0;
  transition:
    max-height 360ms ease,
    opacity 260ms ease;
}

.device-card--active .device-card__copy small {
  max-height: 2rem;
  opacity: 1;
}

.device-card__state {
  display: flex;
  gap: 8px;
  align-items: center;
  margin-top: 18px;
}

.device-card__state-dot {
  width: 5px;
  height: 5px;
  background: var(--gx-status-ready);
  box-shadow: 0 0 9px var(--gx-status-ready);
}

.device-card--planned .device-card__state-dot {
  background: var(--gx-status-neutral);
  box-shadow: none;
}

.device-card--active .device-card__state {
  color: var(--gx-text-primary);
}
</style>
