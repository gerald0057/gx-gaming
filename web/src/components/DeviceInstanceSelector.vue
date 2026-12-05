<script setup lang="ts">
import type { DeviceKind } from '@gx-gaming/device-contracts';
import type { MouseDeviceSession } from '../app/models';

defineProps<{
  kind: DeviceKind;
  sessions: MouseDeviceSession[];
  selectedDeviceId?: string | undefined;
}>();

const emit = defineEmits<{
  select: [deviceId: string];
  pair: [];
}>();
</script>

<template>
  <section class="device-selector" aria-label="Connected devices">
    <div class="device-selector__label">
      <span>AVAILABLE DEVICES</span>
      <strong>{{ kind.replace('-', ' ') }}</strong>
    </div>

    <div v-if="sessions.length" class="device-selector__list">
      <button
        v-for="(session, index) in sessions"
        :key="session.device.id"
        class="device-instance"
        :class="{ 'device-instance--active': selectedDeviceId === session.device.id }"
        type="button"
        :aria-pressed="selectedDeviceId === session.device.id"
        @click="emit('select', session.device.id)"
      >
        <span class="device-instance__number">{{ (index + 1).toString().padStart(2, '0') }}</span>
        <span class="device-instance__copy">
          <strong>{{ session.device.name }}</strong>
          <small
            >{{ session.device.source === 'demo' ? 'DEMO' : 'USB' }} · {{ session.device.model }} ·
            {{ session.connectionState }}</small
          >
        </span>
        <span v-if="session.dirty || session.conflicted" class="device-instance__dirty"
          >UNSAVED</span
        >
        <span v-else class="device-instance__status" :data-state="session.connectionState"></span>
      </button>
    </div>

    <div v-else class="device-selector__empty">NO CONNECTED DEVICE</div>

    <button class="device-selector__pair" type="button" @click="emit('pair')">
      <span>＋</span>
      PAIR DEVICE
    </button>
  </section>
</template>

<style scoped>
.device-selector {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  gap: 18px;
  align-items: stretch;
  margin: 16px 0 28px;
  padding: 12px;
  border: 1px solid var(--gx-border);
  border-radius: var(--gx-radius-medium);
  background: #0b0b0b;
}

.device-selector__label {
  display: grid;
  min-width: 148px;
  padding: 9px 10px;
  align-content: center;
}

.device-selector__label span,
.device-instance small,
.device-instance__number,
.device-instance__dirty,
.device-selector__empty,
.device-selector__pair {
  color: var(--gx-text-muted);
  font-family: var(--gx-font-mono);
  font-size: 0.6rem;
  letter-spacing: 0.1em;
  text-transform: uppercase;
}

.device-selector__label strong {
  margin-top: 5px;
  font-size: 0.8rem;
  font-weight: 600;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.device-selector__list {
  display: flex;
  gap: 8px;
  min-width: 0;
  overflow-x: auto;
}

.device-instance {
  display: grid;
  grid-template-columns: auto minmax(118px, 1fr) auto;
  gap: 10px;
  align-items: center;
  min-width: 225px;
  padding: 10px 12px;
  border: 1px solid transparent;
  border-radius: var(--gx-radius-small);
  background: #111;
  color: var(--gx-text-primary);
  text-align: left;
  transition:
    border-color var(--gx-motion-fast),
    background var(--gx-motion-fast);
}

.device-instance:hover,
.device-instance--active {
  border-color: #555;
  background: #181818;
}

.device-instance--active {
  border-color: #4a4a4a;
  box-shadow: inset 2px 0 0 var(--gx-status-ready);
}

.device-instance__number {
  color: #626262;
}

.device-instance__copy {
  display: grid;
  gap: 3px;
  min-width: 0;
}

.device-instance__copy strong,
.device-instance__copy small {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.device-instance__copy strong {
  font-size: 0.76rem;
  font-weight: 600;
}

.device-instance__status {
  width: 6px;
  height: 6px;
  background: var(--gx-status-neutral);
}

.device-instance__status[data-state='ready'] {
  background: var(--gx-status-ready);
  box-shadow: 0 0 9px var(--gx-status-ready);
}

.device-instance__status[data-state='error'] {
  background: var(--gx-status-error);
}

.device-instance__dirty {
  display: flex;
  gap: 7px;
  align-items: center;
  color: var(--gx-text-primary);
}

.device-instance__dirty::before {
  width: 6px;
  height: 6px;
  background: var(--gx-status-error);
  box-shadow: 0 0 8px var(--gx-status-error);
  content: '';
  transform: rotate(45deg);
}

.device-selector__empty {
  display: grid;
  place-items: center start;
}

.device-selector__pair {
  min-width: 132px;
  padding: 0 15px;
  border: 1px dashed #3e3e3e;
  border-radius: var(--gx-radius-small);
  background: transparent;
  transition:
    border-color var(--gx-motion-fast),
    color var(--gx-motion-fast);
}

.device-selector__pair:hover {
  border-color: var(--gx-text-primary);
  color: var(--gx-text-primary);
}

@media (max-width: 760px) {
  .device-selector {
    grid-template-columns: 1fr;
  }

  .device-selector__label {
    min-width: 0;
  }

  .device-selector__pair {
    min-height: 44px;
  }
}
</style>
