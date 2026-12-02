<script setup lang="ts">
import { computed, ref } from 'vue';
import type { DeviceSummary } from '@gx-gaming/device-contracts';
import type { MouseCapabilities, MousePowerSettings } from '@gx-gaming/mouse-model';

const props = defineProps<{
  device: DeviceSummary;
  capabilities: MouseCapabilities;
  power?: MousePowerSettings | undefined;
}>();

const emit = defineEmits<{
  factoryReset: [];
  power: [value: MousePowerSettings];
}>();

const timeoutFields = [
  { key: 'idleSeconds', label: 'Idle timeout (seconds)' },
  { key: 'sleepSeconds', label: 'Sleep timeout (seconds)' },
  { key: 'ledOffSeconds', label: 'LED off timeout (seconds)' },
] as const;
const previousTimeouts = new Map<string, number>();
function setNever(key: 'idleSeconds' | 'sleepSeconds' | 'ledOffSeconds', never: boolean) {
  if (!props.power || !props.capabilities.power) return;
  if (never && props.power[key] !== 0xffffffff) previousTimeouts.set(key, props.power[key]);
  emit('power', {
    ...props.power,
    [key]: never
      ? 0xffffffff
      : (previousTimeouts.get(key) ?? Math.min(60, props.capabilities.power.timeoutMaxSeconds)),
  });
}

const confirmingReset = ref(false);
const copied = ref(false);

const capabilityItems = computed(() => [
  `${props.capabilities.buttonIds.length} programmable buttons`,
  `${props.capabilities.cpi.min.toLocaleString()}–${props.capabilities.cpi.max.toLocaleString()} CPI`,
  `${props.capabilities.cpi.maxStages} CPI stages`,
  `${Math.max(...props.capabilities.reportRates).toLocaleString()} Hz maximum report rate`,
  `${props.capabilities.profileCount} onboard profile slots`,
  `${props.capabilities.rgbZoneCount} RGB zone`,
  `${props.capabilities.macros.maxCount} onboard macros`,
  ...(props.capabilities.onboardStorageBytes
    ? [`${(props.capabilities.onboardStorageBytes / 1024).toFixed(0)} KB configuration storage`]
    : []),
]);

const hex = (value: number): string => `0x${value.toString(16).padStart(4, '0').toUpperCase()}`;

const copyUid = async (): Promise<void> => {
  await navigator.clipboard.writeText(props.device.uid);
  copied.value = true;
  window.setTimeout(() => {
    copied.value = false;
  }, 1600);
};

const reset = (): void => {
  if (!confirmingReset.value) {
    confirmingReset.value = true;
    return;
  }
  emit('factoryReset');
  confirmingReset.value = false;
};
</script>

<template>
  <div class="mouse-panel">
    <div class="mouse-panel__intro">
      <div>
        <span class="mouse-panel__eyebrow">06 / DEVICE</span>
        <h3>Identity & diagnostics</h3>
      </div>
      <p>Production identity, capability manifest, firmware and recoverable maintenance actions.</p>
    </div>

    <div class="identity-hero">
      <div>
        <span class="mouse-card__label">PRODUCT</span>
        <h4>{{ device.name }}</h4>
        <p>{{ device.sku }} · {{ device.connectionMode.toUpperCase() }}</p>
      </div>
      <div class="identity-hero__uid">
        <span>DEVICE UID</span>
        <strong>{{ device.uid }}</strong>
        <button type="button" @click="copyUid">{{ copied ? 'COPIED' : 'COPY' }}</button>
      </div>
    </div>

    <div class="mouse-grid">
      <section class="mouse-card identity-grid">
        <div>
          <span>MODEL ID</span><strong>{{ device.model }}</strong>
        </div>
        <div>
          <span>SERIAL NUMBER</span><strong>{{ device.serialNumber }}</strong>
        </div>
        <div>
          <span>USB VID / PID</span
          ><strong>{{ hex(device.usbVid) }} / {{ hex(device.usbPid) }}</strong>
        </div>
        <div>
          <span>HARDWARE REVISION</span><strong>{{ device.hardwareVersion }}</strong>
        </div>
        <div>
          <span>FIRMWARE</span><strong>{{ device.firmwareVersion }}</strong>
        </div>
        <div>
          <span>BOOTLOADER</span><strong>{{ device.bootloaderVersion }}</strong>
        </div>
        <div>
          <span>PROTOCOL</span><strong>{{ device.protocolVersion }}</strong>
        </div>
        <div>
          <span>CONFIG SCHEMA</span><strong>V{{ device.schemaVersion }}</strong>
        </div>
      </section>

      <section class="mouse-card capabilities-list">
        <div class="mouse-card__header">
          <div>
            <span class="mouse-card__label">CAPABILITY MANIFEST</span>
            <h4>Reported by device</h4>
          </div>
          <span class="manifest-state">VALID</span>
        </div>
        <ul>
          <li v-for="item in capabilityItems" :key="item">{{ item }}</li>
        </ul>
      </section>
    </div>

    <section v-if="power && capabilities.power" class="mouse-card power-settings">
      <div class="mouse-card__header">
        <div>
          <span class="mouse-card__label">POWER</span>
          <h4>Idle & sleep</h4>
        </div>
      </div>
      <div class="mouse-grid">
        <label v-for="field in timeoutFields" :key="field.key" class="mouse-field">
          {{ field.label }}
          <input
            class="mouse-input"
            type="number"
            :aria-label="field.label"
            :disabled="power[field.key] === 0xffffffff"
            :value="power[field.key] === 0xffffffff ? '' : power[field.key]"
            min="0"
            :max="capabilities.power.timeoutMaxSeconds"
            step="1"
            @change="
              emit('power', {
                ...power,
                [field.key]: Number(($event.target as HTMLInputElement).value),
              })
            "
          />
          <span
            ><input
              type="checkbox"
              :aria-label="`${field.label} never`"
              :checked="power[field.key] === 0xffffffff"
              @change="setNever(field.key, ($event.target as HTMLInputElement).checked)"
            />
            Never</span
          >
        </label>
      </div>
    </section>

    <section class="maintenance-card">
      <div>
        <span class="mouse-card__label">MAINTENANCE</span>
        <h4>Recovery actions</h4>
        <p>
          Restore device defaults using the selected write behavior. Preview changes need an
          explicit save.
        </p>
      </div>
      <div class="mouse-actions">
        <button class="mouse-button" type="button" disabled>FIRMWARE UPDATE · UNAVAILABLE</button>
        <button
          class="mouse-button mouse-button--danger"
          :class="{ 'is-confirming': confirmingReset }"
          type="button"
          @click="reset"
        >
          {{ confirmingReset ? 'CONFIRM FACTORY RESET' : 'FACTORY RESET' }}
        </button>
      </div>
    </section>
  </div>
</template>

<style scoped>
.identity-hero {
  display: flex;
  align-items: end;
  justify-content: space-between;
  gap: 30px;
  padding: 28px;
  border: 1px solid var(--gx-border);
  border-radius: var(--gx-radius-medium);
  background: linear-gradient(110deg, rgb(255 255 255 / 4%), transparent 35%), #0e0e0e;
}

.identity-hero h4 {
  margin: 8px 0 5px;
  font-size: clamp(2rem, 5vw, 4rem);
  font-weight: 600;
  letter-spacing: -0.055em;
}

.identity-hero p {
  margin: 0;
  color: var(--gx-text-muted);
  font-family: var(--gx-font-mono);
  font-size: 0.65rem;
}

.identity-hero__uid {
  display: grid;
  grid-template-columns: 1fr auto;
  gap: 7px 15px;
  min-width: 280px;
  padding: 14px;
  border: 1px solid #333;
  border-radius: 8px;
  background: #090909;
  font-family: var(--gx-font-mono);
}

.identity-hero__uid span {
  grid-column: 1 / -1;
  color: var(--gx-text-muted);
  font-size: 0.57rem;
  letter-spacing: 0.1em;
}

.identity-hero__uid strong {
  font-size: 0.72rem;
}

.identity-hero__uid button {
  border: 0;
  background: transparent;
  color: var(--gx-text-muted);
  font-size: 0.58rem;
}

.identity-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 18px 24px;
}

.identity-grid div {
  display: grid;
  gap: 5px;
}

.identity-grid span,
.capabilities-list li,
.diagnostics-grid,
.manifest-state {
  color: var(--gx-text-muted);
  font-family: var(--gx-font-mono);
  font-size: 0.58rem;
  letter-spacing: 0.08em;
}

.identity-grid strong {
  overflow: hidden;
  font-family: var(--gx-font-mono);
  font-size: 0.7rem;
  text-overflow: ellipsis;
}

.manifest-state {
  color: var(--gx-status-ready);
}

.capabilities-list ul {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px 20px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.capabilities-list li::before {
  margin-right: 8px;
  color: var(--gx-status-ready);
  content: '◆';
}

.diagnostics-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 10px;
}

.diagnostics-grid article {
  display: grid;
  grid-template-columns: auto 1fr auto;
  gap: 12px;
  align-items: center;
  padding: 16px;
  border: 1px solid var(--gx-border);
  border-radius: 8px;
  background: #0e0e0e;
}

.diagnostics-grid div {
  display: grid;
  gap: 5px;
}

.diagnostics-grid strong,
.diagnostics-grid b {
  color: var(--gx-text-primary);
  font-size: 0.62rem;
}

.diagnostics-grid small {
  font-size: 0.53rem;
}

.diagnostic-dot {
  width: 6px;
  height: 6px;
  background: var(--gx-status-ready);
  box-shadow: 0 0 9px var(--gx-status-ready);
}

.maintenance-card {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 30px;
  padding: 22px;
  border: 1px solid var(--gx-border);
  border-radius: var(--gx-radius-medium);
  background: #101010;
}

.maintenance-card h4 {
  margin: 6px 0;
  font-size: 1rem;
}

.maintenance-card p {
  margin: 0;
  color: var(--gx-text-muted);
  font-size: 0.7rem;
}

.mouse-button.is-confirming {
  border-color: var(--gx-status-error);
  background: rgb(255 91 91 / 8%);
  color: #ff8d8d;
}

@media (max-width: 780px) {
  .identity-hero,
  .maintenance-card {
    align-items: flex-start;
    flex-direction: column;
  }

  .identity-hero__uid {
    width: 100%;
    min-width: 0;
  }

  .diagnostics-grid {
    grid-template-columns: 1fr;
  }
}
</style>
