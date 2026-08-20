<script setup lang="ts">
import type { ConnectionState } from '../device/models';

defineProps<{
  state: ConnectionState;
  connectedCount: number;
  deviceName?: string | undefined;
}>();

const stateLabels: Record<ConnectionState, string> = {
  connecting: 'CONNECTING',
  ready: 'ONLINE',
  disconnected: 'OFFLINE',
  error: 'ERROR',
};
</script>

<template>
  <header class="gx-header">
    <a class="gx-header__brand" href="#top" aria-label="GX-Gaming home">
      <span class="gx-header__mark">GX</span>
      <span>GX-Gaming</span>
    </a>

    <div class="gx-header__status" :data-state="state">
      <span class="gx-header__status-dot" aria-hidden="true"></span>
      <span>{{ connectedCount }} DEVICE{{ connectedCount === 1 ? '' : 'S' }}</span>
      <span class="gx-header__divider">/</span>
      <span>{{ deviceName ?? 'NO SELECTION' }}</span>
      <strong>{{ stateLabels[state] }}</strong>
    </div>
  </header>
</template>

<style scoped>
.gx-header {
  position: sticky;
  top: 0;
  z-index: 20;
  display: flex;
  align-items: center;
  justify-content: space-between;
  min-height: 68px;
  padding: 0 38px;
  border-bottom: 1px solid var(--gx-border);
  background: color-mix(in srgb, var(--gx-background) 88%, transparent);
  backdrop-filter: blur(18px);
}

.gx-header__brand {
  display: inline-flex;
  gap: 12px;
  align-items: center;
  color: var(--gx-text-primary);
  font-size: 0.9rem;
  font-weight: 700;
  letter-spacing: 0.08em;
  text-decoration: none;
}

.gx-header__mark {
  display: grid;
  place-items: center;
  width: 32px;
  height: 32px;
  border: 1px solid var(--gx-text-primary);
  font-size: 0.72rem;
  letter-spacing: 0;
}

.gx-header__status {
  display: flex;
  gap: 9px;
  align-items: center;
  color: var(--gx-text-muted);
  font-family: var(--gx-font-mono);
  font-size: 0.68rem;
  letter-spacing: 0.08em;
}

.gx-header__status strong {
  color: var(--gx-text-primary);
  font-weight: 600;
}

.gx-header__divider {
  color: #454545;
}

.gx-header__status-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--gx-status-neutral);
  box-shadow: 0 0 10px currentcolor;
}

.gx-header__status[data-state='ready'] .gx-header__status-dot {
  color: var(--gx-status-ready);
  background: var(--gx-status-ready);
}

.gx-header__status[data-state='error'] .gx-header__status-dot {
  color: var(--gx-status-error);
  background: var(--gx-status-error);
}

@media (max-width: 640px) {
  .gx-header {
    padding: 0 20px;
  }

  .gx-header__status > span:not(.gx-header__status-dot) {
    display: none;
  }
}
</style>
