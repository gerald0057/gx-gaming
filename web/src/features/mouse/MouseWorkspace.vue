<script setup lang="ts">
import type { DeviceSummary, MouseCapabilities, MouseConfiguration } from '../../device/models';

const props = defineProps<{
  capabilities: MouseCapabilities;
  configuration: MouseConfiguration;
  device: DeviceSummary;
  dirty: boolean;
  saving: boolean;
}>();

const emit = defineEmits<{
  update: [configuration: MouseConfiguration];
  save: [];
}>();

const updateCpi = (event: Event): void => {
  const target = event.target as HTMLInputElement;
  emit('update', {
    ...props.configuration,
    cpi: Number(target.value),
  });
};

const updateReportRate = (reportRate: number): void => {
  emit('update', {
    ...props.configuration,
    reportRate,
  });
};
</script>

<template>
  <section class="mouse-workspace" aria-labelledby="mouse-workspace-title">
    <div class="mouse-workspace__visual-panel">
      <div class="section-heading">
        <span>01 / DEVICE MAP</span>
        <h2 id="mouse-workspace-title">{{ device.name }}</h2>
      </div>

      <div class="mouse-shell" aria-label="Mouse button preview">
        <svg viewBox="0 0 300 440" aria-hidden="true">
          <path
            class="mouse-shell__body"
            d="M150 18C84 18 49 80 49 174v91c0 99 36 157 101 157s101-58 101-157v-91C251 80 216 18 150 18Z"
          />
          <path d="M150 20v140M50 176h200" />
          <rect x="137" y="67" width="26" height="61" rx="13" />
          <path class="mouse-shell__detail" d="M67 285c19 45 45 67 83 67s64-22 83-67" />
        </svg>
        <button class="mouse-hotspot mouse-hotspot--left" type="button" aria-label="Left button">
          01
        </button>
        <button class="mouse-hotspot mouse-hotspot--right" type="button" aria-label="Right button">
          02
        </button>
        <button class="mouse-hotspot mouse-hotspot--side" type="button" aria-label="Side button">
          04
        </button>
      </div>

      <div class="device-meta">
        <span>{{ capabilities.buttonCount }} BUTTONS</span>
        <span>{{ capabilities.profileCount }} ONBOARD PROFILES</span>
        <span>{{ device.model }} / FW {{ device.firmwareVersion }}</span>
      </div>
    </div>

    <div class="mouse-workspace__controls">
      <div class="section-heading section-heading--row">
        <div>
          <span>02 / PERFORMANCE</span>
          <h2>Tune the response</h2>
        </div>
        <span class="edit-state" :class="{ 'edit-state--dirty': dirty }">
          {{ dirty ? 'UNSAVED' : 'SYNCED' }}
        </span>
      </div>

      <article class="control-card">
        <div class="control-card__header">
          <div>
            <span class="control-label">SENSOR RESOLUTION</span>
            <h3>CPI</h3>
          </div>
          <output>{{ configuration.cpi.toLocaleString() }}</output>
        </div>

        <input
          class="range-control"
          type="range"
          :min="capabilities.cpi.min"
          :max="capabilities.cpi.max"
          :step="capabilities.cpi.step"
          :value="configuration.cpi"
          aria-label="CPI"
          @input="updateCpi"
        />

        <div class="range-meta">
          <span>{{ capabilities.cpi.min }}</span>
          <span>{{ capabilities.cpi.max.toLocaleString() }}</span>
        </div>
      </article>

      <article class="control-card">
        <div class="control-card__header">
          <div>
            <span class="control-label">USB RESPONSE</span>
            <h3>Polling rate</h3>
          </div>
          <output>{{ configuration.reportRate }} Hz</output>
        </div>

        <div class="segmented-control" aria-label="Polling rate">
          <button
            v-for="rate in capabilities.reportRates"
            :key="rate"
            :class="{ 'is-active': configuration.reportRate === rate }"
            type="button"
            @click="updateReportRate(rate)"
          >
            {{ rate }}
          </button>
        </div>
      </article>

      <article class="control-card control-card--profiles">
        <div>
          <span class="control-label">ONBOARD MEMORY</span>
          <h3>Active profile</h3>
        </div>
        <div class="profile-list">
          <button
            v-for="profile in capabilities.profileCount"
            :key="profile"
            :class="{ 'is-active': configuration.activeProfile === profile }"
            type="button"
            :aria-label="`Profile ${profile}`"
          >
            {{ profile.toString().padStart(2, '0') }}
          </button>
        </div>
      </article>

      <button class="save-button" type="button" :disabled="!dirty || saving" @click="emit('save')">
        <span>{{ saving ? 'SAVING TO DEVICE' : 'SAVE TO DEVICE' }}</span>
        <span aria-hidden="true">↗</span>
      </button>
    </div>
  </section>
</template>

<style scoped>
.mouse-workspace {
  display: grid;
  grid-template-columns: minmax(360px, 0.9fr) minmax(420px, 1.1fr);
  border: 1px solid var(--gx-border);
  border-radius: var(--gx-radius-large);
  background: var(--gx-surface);
}

.mouse-workspace__visual-panel,
.mouse-workspace__controls {
  padding: clamp(26px, 4vw, 48px);
}

.mouse-workspace__visual-panel {
  border-right: 1px solid var(--gx-border);
  background:
    linear-gradient(rgb(255 255 255 / 2%) 1px, transparent 1px),
    linear-gradient(90deg, rgb(255 255 255 / 2%) 1px, transparent 1px), #0b0b0b;
  background-size: 32px 32px;
}

.section-heading span,
.control-label,
.range-meta,
.device-meta,
.edit-state {
  color: var(--gx-text-muted);
  font-family: var(--gx-font-mono);
  font-size: 0.64rem;
  letter-spacing: 0.12em;
}

.section-heading h2 {
  margin: 7px 0 0;
  font-size: clamp(1.4rem, 2.5vw, 2rem);
  font-weight: 500;
}

.section-heading--row {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
}

.edit-state {
  padding: 8px 10px;
  border: 1px solid var(--gx-border);
  border-radius: 999px;
}

.edit-state--dirty {
  border-color: var(--gx-text-primary);
  color: var(--gx-text-primary);
}

.mouse-shell {
  position: relative;
  display: grid;
  place-items: center;
  min-height: 480px;
}

.mouse-shell svg {
  width: min(72%, 280px);
  fill: none;
  stroke: #878787;
  stroke-width: 1.2;
  filter: drop-shadow(0 25px 25px rgb(0 0 0 / 60%));
}

.mouse-shell .mouse-shell__body {
  fill: rgb(16 16 16 / 65%);
  stroke: var(--gx-text-primary);
  stroke-width: 1.6;
}

.mouse-shell__detail {
  stroke: #3d3d3d;
}

.mouse-hotspot {
  position: absolute;
  display: grid;
  place-items: center;
  width: 32px;
  height: 32px;
  border: 1px solid #4c4c4c;
  border-radius: 50%;
  background: #0a0a0a;
  color: var(--gx-text-muted);
  font-family: var(--gx-font-mono);
  font-size: 0.6rem;
  transition: all var(--gx-motion-fast);
}

.mouse-hotspot:hover {
  border-color: var(--gx-text-primary);
  color: var(--gx-text-primary);
  box-shadow: 0 0 0 7px rgb(255 255 255 / 5%);
  transform: scale(1.08);
}

.mouse-hotspot--left {
  top: 23%;
  left: 27%;
}

.mouse-hotspot--right {
  top: 23%;
  right: 27%;
}

.mouse-hotspot--side {
  top: 49%;
  left: 22%;
}

.device-meta {
  display: flex;
  justify-content: space-between;
  padding-top: 18px;
  border-top: 1px solid var(--gx-border);
}

.mouse-workspace__controls {
  display: grid;
  gap: 20px;
  align-content: start;
}

.control-card {
  padding: 25px;
  border: 1px solid var(--gx-border);
  border-radius: var(--gx-radius-medium);
  background: var(--gx-surface-raised);
  transition: border-color var(--gx-motion-standard);
}

.control-card:hover {
  border-color: #3f3f3f;
}

.control-card__header,
.control-card--profiles {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.control-card h3 {
  margin: 5px 0 0;
  font-size: 1rem;
  font-weight: 500;
}

.control-card output {
  font-family: var(--gx-font-mono);
  font-size: 1.1rem;
}

.range-control {
  width: 100%;
  margin: 35px 0 11px;
  accent-color: var(--gx-text-primary);
}

.range-meta {
  display: flex;
  justify-content: space-between;
}

.segmented-control {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 6px;
  margin-top: 24px;
}

.segmented-control button,
.profile-list button {
  border: 1px solid var(--gx-border);
  background: #0b0b0b;
  color: var(--gx-text-muted);
  font-family: var(--gx-font-mono);
  transition: all var(--gx-motion-fast);
}

.segmented-control button {
  min-height: 42px;
  border-radius: 8px;
}

.segmented-control button:hover,
.segmented-control button.is-active,
.profile-list button:hover,
.profile-list button.is-active {
  border-color: var(--gx-border-active);
  color: var(--gx-text-primary);
}

.profile-list {
  display: flex;
  gap: 7px;
}

.profile-list button {
  width: 34px;
  height: 34px;
  border-radius: 50%;
}

.save-button {
  display: flex;
  align-items: center;
  justify-content: space-between;
  min-height: 56px;
  padding: 0 20px;
  border: 1px solid var(--gx-text-primary);
  border-radius: var(--gx-radius-small);
  background: var(--gx-text-primary);
  color: var(--gx-background);
  font-family: var(--gx-font-mono);
  font-size: 0.72rem;
  font-weight: 700;
  letter-spacing: 0.08em;
  transition: all var(--gx-motion-fast);
}

.save-button:hover:not(:disabled) {
  background: transparent;
  color: var(--gx-text-primary);
}

.save-button:active:not(:disabled) {
  transform: scale(0.99);
}

.save-button:disabled {
  border-color: var(--gx-border);
  background: var(--gx-border);
  color: var(--gx-text-muted);
}

@media (max-width: 900px) {
  .mouse-workspace {
    grid-template-columns: 1fr;
  }

  .mouse-workspace__visual-panel {
    border-right: 0;
    border-bottom: 1px solid var(--gx-border);
  }
}

@media (max-width: 520px) {
  .mouse-shell {
    min-height: 360px;
  }

  .device-meta,
  .control-card--profiles {
    align-items: flex-start;
    flex-direction: column;
    gap: 18px;
  }
}
</style>
