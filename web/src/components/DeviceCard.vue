<script setup lang="ts">
import type { DeviceKind } from '../device/models';

const props = defineProps<{
  kind: DeviceKind;
  title: string;
  subtitle: string;
  active?: boolean;
  disabled?: boolean;
}>();

const emit = defineEmits<{
  select: [kind: DeviceKind];
}>();

const select = (): void => {
  if (!props.disabled) {
    emit('select', props.kind);
  }
};
</script>

<template>
  <button
    class="device-card"
    :class="{ 'device-card--active': active }"
    :disabled="disabled"
    type="button"
    @click="select"
  >
    <span class="device-card__index"
      >0{{ kind === 'mouse' ? 1 : kind === 'keyboard' ? 2 : 3 }}</span
    >

    <span class="device-card__visual" aria-hidden="true">
      <svg v-if="kind === 'mouse'" viewBox="0 0 160 120">
        <path d="M80 9c-25 0-40 20-40 48v16c0 25 15 39 40 39s40-14 40-39V57C120 29 105 9 80 9Z" />
        <path d="M80 10v39" />
        <rect x="74" y="25" width="12" height="22" rx="6" />
      </svg>
      <svg v-else-if="kind === 'keyboard'" viewBox="0 0 160 120">
        <rect x="16" y="35" width="128" height="58" rx="6" />
        <path d="M28 48h104M28 61h104M28 74h104M43 86h74" />
      </svg>
      <svg v-else viewBox="0 0 160 120">
        <rect x="60" y="14" width="40" height="65" rx="20" />
        <path d="M48 59v2c0 20 12 31 32 31s32-11 32-31v-2M80 92v16M62 108h36" />
      </svg>
    </span>

    <span class="device-card__copy">
      <strong>{{ title }}</strong>
      <span>{{ subtitle }}</span>
    </span>

    <span class="device-card__state">{{
      disabled ? 'COMING SOON' : active ? 'ACTIVE' : 'OPEN'
    }}</span>
  </button>
</template>

<style scoped>
.device-card {
  position: relative;
  display: grid;
  min-height: 290px;
  padding: 22px;
  overflow: hidden;
  border: 1px solid var(--gx-border);
  border-radius: var(--gx-radius-large);
  background: linear-gradient(145deg, var(--gx-surface-raised), var(--gx-surface));
  color: var(--gx-text-primary);
  text-align: left;
  cursor: pointer;
  transition:
    transform var(--gx-motion-standard),
    border-color var(--gx-motion-standard),
    background var(--gx-motion-standard);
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

.device-card:hover:not(:disabled) {
  border-color: var(--gx-border-active);
  transform: translateY(-5px);
}

.device-card:hover:not(:disabled)::after {
  opacity: 1;
  transform: translateX(70%);
}

.device-card--active {
  border-color: var(--gx-border-active);
  background: linear-gradient(145deg, #1a1a1a, #0d0d0d);
}

.device-card:disabled {
  color: var(--gx-text-muted);
  cursor: default;
  opacity: 0.48;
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
  min-height: 155px;
}

.device-card__visual svg {
  width: min(76%, 180px);
  fill: none;
  stroke: currentcolor;
  stroke-linecap: round;
  stroke-linejoin: round;
  stroke-width: 1.4;
  filter: drop-shadow(0 16px 22px rgb(0 0 0 / 50%));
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
.device-card__state {
  color: var(--gx-text-muted);
}

.device-card__copy span {
  font-size: 0.78rem;
}

.device-card__state {
  margin-top: 18px;
}

.device-card--active .device-card__state {
  color: var(--gx-text-primary);
}
</style>
