<script setup lang="ts">
import { computed } from 'vue';
import {
  cloneMouseConfiguration,
  createDefaultConfiguration,
  getActiveProfile,
  replaceActiveProfileSettings,
} from '../../device/mouse-configuration';
import type {
  DeviceSummary,
  MouseCapabilities,
  MouseConfiguration,
  MouseMacro,
  MouseModule,
  MouseProfileSettings,
} from '../../device/models';
import MouseButtonsPanel from './MouseButtonsPanel.vue';
import MouseDevicePanel from './MouseDevicePanel.vue';
import MouseLightingPanel from './MouseLightingPanel.vue';
import MouseMacrosPanel from './MouseMacrosPanel.vue';
import MousePerformancePanel from './MousePerformancePanel.vue';
import MouseProfilesPanel from './MouseProfilesPanel.vue';
import './mouse-controls.css';

const props = defineProps<{
  capabilities: MouseCapabilities;
  configuration: MouseConfiguration;
  device: DeviceSummary;
  activeModule: MouseModule;
  dirty: boolean;
  saving: boolean;
}>();

const emit = defineEmits<{
  update: [configuration: MouseConfiguration];
  save: [];
  selectModule: [module: MouseModule];
}>();

const modules: readonly { id: MouseModule; index: string; label: string }[] = [
  { id: 'performance', index: '01', label: 'Performance' },
  { id: 'buttons', index: '02', label: 'Buttons' },
  { id: 'macros', index: '03', label: 'Macros' },
  { id: 'lighting', index: '04', label: 'RGB' },
  { id: 'profiles', index: '05', label: 'Profiles' },
  { id: 'device', index: '06', label: 'Device' },
];

const activeProfile = computed(() => getActiveProfile(props.configuration));

const updateSettings = (settings: MouseProfileSettings): void => {
  emit('update', replaceActiveProfileSettings(props.configuration, settings));
};

const updateMacros = (macros: MouseMacro[]): void => {
  emit('update', { ...cloneMouseConfiguration(props.configuration), macros });
};

const factoryReset = (): void => {
  const defaultRate = props.capabilities.reportRates.includes(1000)
    ? 1000
    : (props.capabilities.reportRates[0] ?? 125);
  emit(
    'update',
    createDefaultConfiguration(
      props.capabilities.buttonIds,
      props.capabilities.profileCount,
      defaultRate,
    ),
  );
};
</script>

<template>
  <section class="mouse-workspace" aria-labelledby="mouse-workspace-title">
    <header class="mouse-workspace__header">
      <div>
        <span>ACTIVE DEVICE / {{ device.connectionMode.toUpperCase() }}</span>
        <h2 id="mouse-workspace-title">{{ device.name }}</h2>
        <p>{{ device.model }} · {{ device.uid }} · FW {{ device.firmwareVersion }}</p>
      </div>
      <div class="mouse-workspace__profile">
        <span>ACTIVE PROFILE</span>
        <strong>{{ activeProfile.name }}</strong>
      </div>
      <div class="sync-state" :data-state="dirty ? 'dirty' : saving ? 'saving' : 'synced'">
        <span></span>
        {{ dirty ? 'UNSAVED' : saving ? 'SAVING' : 'SYNCED' }}
      </div>
    </header>

    <nav class="mouse-tabs" aria-label="Mouse configuration modules">
      <button
        v-for="module in modules"
        :key="module.id"
        type="button"
        :class="{ 'is-active': activeModule === module.id }"
        :aria-current="activeModule === module.id ? 'page' : undefined"
        @click="emit('selectModule', module.id)"
      >
        <span>{{ module.index }}</span>
        {{ module.label }}
        <i v-if="dirty && activeModule !== module.id"></i>
      </button>
    </nav>

    <div class="mouse-workspace__content">
      <MousePerformancePanel
        v-if="activeModule === 'performance'"
        :capabilities="capabilities"
        :settings="activeProfile.settings"
        @update="updateSettings"
      />
      <MouseButtonsPanel
        v-else-if="activeModule === 'buttons'"
        :capabilities="capabilities"
        :settings="activeProfile.settings"
        :macros="configuration.macros"
        @update="updateSettings"
      />
      <MouseMacrosPanel
        v-else-if="activeModule === 'macros'"
        :capabilities="capabilities"
        :macros="configuration.macros"
        @update="updateMacros"
      />
      <MouseLightingPanel
        v-else-if="activeModule === 'lighting'"
        :capabilities="capabilities"
        :lighting="activeProfile.settings.lighting"
        @update="updateSettings({ ...activeProfile.settings, lighting: $event })"
      />
      <MouseProfilesPanel
        v-else-if="activeModule === 'profiles'"
        :capabilities="capabilities"
        :configuration="configuration"
        @update="emit('update', $event)"
      />
      <MouseDevicePanel
        v-else
        :device="device"
        :capabilities="capabilities"
        @factory-reset="factoryReset"
      />
    </div>

    <footer class="mouse-workspace__savebar">
      <div>
        <span :class="{ 'is-dirty': dirty }"></span>
        <p>
          <strong>{{
            dirty ? 'LOCAL CHANGES NOT STORED' : 'DEVICE CONFIGURATION IS CURRENT'
          }}</strong>
          <small>{{
            dirty
              ? 'Temporary settings are active until disconnect.'
              : 'Profile data matches onboard memory.'
          }}</small>
        </p>
      </div>
      <button type="button" :disabled="!dirty || saving" @click="emit('save')">
        <span>{{ saving ? 'SAVING TO DEVICE' : 'SAVE ALL TO DEVICE' }}</span>
        <span aria-hidden="true">↗</span>
      </button>
    </footer>
  </section>
</template>

<style scoped>
.mouse-workspace {
  overflow: hidden;
  border: 1px solid var(--gx-border);
  border-radius: var(--gx-radius-large);
  background: #0b0b0b;
}

.mouse-workspace__header {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto auto;
  gap: 28px;
  align-items: center;
  padding: 25px 28px;
  border-bottom: 1px solid var(--gx-border);
  background: linear-gradient(110deg, rgb(255 255 255 / 4%), transparent 32%), #0e0e0e;
}

.mouse-workspace__header > div:first-child > span,
.mouse-workspace__header p,
.mouse-workspace__profile span,
.sync-state,
.mouse-workspace__savebar {
  color: var(--gx-text-muted);
  font-family: var(--gx-font-mono);
  font-size: 0.59rem;
  letter-spacing: 0.09em;
}

.mouse-workspace__header h2 {
  margin: 6px 0 5px;
  font-size: clamp(1.8rem, 4vw, 3.3rem);
  font-weight: 600;
  letter-spacing: -0.05em;
}

.mouse-workspace__header p {
  margin: 0;
}

.mouse-workspace__profile {
  display: grid;
  gap: 7px;
  min-width: 150px;
  padding-left: 24px;
  border-left: 1px solid var(--gx-border);
}

.mouse-workspace__profile strong {
  font-size: 0.76rem;
}

.sync-state {
  display: flex;
  gap: 8px;
  align-items: center;
  min-width: 92px;
  padding: 10px 12px;
  border: 1px solid #303030;
  border-radius: 999px;
}

.sync-state span {
  width: 6px;
  height: 6px;
  background: var(--gx-status-ready);
  box-shadow: 0 0 9px var(--gx-status-ready);
}

.sync-state[data-state='dirty'] {
  color: #ff8585;
}

.sync-state[data-state='dirty'] span {
  background: var(--gx-status-error);
  box-shadow: 0 0 9px var(--gx-status-error);
  transform: rotate(45deg);
}

.sync-state[data-state='saving'] span {
  background: #ddb74d;
  box-shadow: 0 0 9px #ddb74d;
}

.mouse-tabs {
  display: grid;
  grid-template-columns: repeat(6, minmax(0, 1fr));
  border-bottom: 1px solid var(--gx-border);
  background: #090909;
}

.mouse-tabs button {
  position: relative;
  min-height: 58px;
  border: 0;
  border-right: 1px solid var(--gx-border);
  background: transparent;
  color: var(--gx-text-muted);
  font-size: 0.72rem;
  transition:
    color var(--gx-motion-fast),
    background var(--gx-motion-fast);
}

.mouse-tabs button:last-child {
  border-right: 0;
}

.mouse-tabs button:hover,
.mouse-tabs button.is-active {
  background: #141414;
  color: var(--gx-text-primary);
}

.mouse-tabs button.is-active::after {
  position: absolute;
  right: 18%;
  bottom: 0;
  left: 18%;
  height: 2px;
  background: var(--gx-text-primary);
  content: '';
}

.mouse-tabs span {
  margin-right: 8px;
  color: #5f5f5f;
  font-family: var(--gx-font-mono);
  font-size: 0.55rem;
}

.mouse-tabs i {
  position: absolute;
  top: 12px;
  right: 12px;
  width: 4px;
  height: 4px;
  background: var(--gx-status-error);
  transform: rotate(45deg);
}

.mouse-workspace__content {
  min-height: 620px;
  padding: clamp(22px, 4vw, 42px);
}

.mouse-workspace__savebar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 24px;
  padding: 16px 20px;
  border-top: 1px solid var(--gx-border);
  background: #090909;
}

.mouse-workspace__savebar > div {
  display: flex;
  gap: 12px;
  align-items: center;
}

.mouse-workspace__savebar > div > span {
  width: 7px;
  height: 7px;
  background: var(--gx-status-ready);
  box-shadow: 0 0 9px var(--gx-status-ready);
}

.mouse-workspace__savebar > div > span.is-dirty {
  background: var(--gx-status-error);
  box-shadow: 0 0 9px var(--gx-status-error);
  transform: rotate(45deg);
}

.mouse-workspace__savebar p {
  display: grid;
  gap: 4px;
  margin: 0;
}

.mouse-workspace__savebar strong {
  color: var(--gx-text-primary);
  font-size: 0.62rem;
}

.mouse-workspace__savebar small {
  font-size: 0.56rem;
}

.mouse-workspace__savebar button {
  display: flex;
  gap: 60px;
  align-items: center;
  justify-content: space-between;
  min-width: 250px;
  min-height: 48px;
  padding: 0 17px;
  border: 1px solid var(--gx-text-primary);
  border-radius: 7px;
  background: var(--gx-text-primary);
  color: var(--gx-background);
  font-family: var(--gx-font-mono);
  font-size: 0.64rem;
  font-weight: 700;
  letter-spacing: 0.08em;
}

.mouse-workspace__savebar button:disabled {
  border-color: #303030;
  background: #222;
  color: #6a6a6a;
}

@media (max-width: 760px) {
  .mouse-workspace__header {
    grid-template-columns: 1fr auto;
  }

  .mouse-workspace__profile {
    grid-row: 2;
    padding: 14px 0 0;
    border-top: 1px solid var(--gx-border);
    border-left: 0;
  }

  .mouse-tabs {
    display: flex;
    overflow-x: auto;
  }

  .mouse-tabs button {
    flex: 0 0 130px;
  }

  .mouse-workspace__savebar {
    align-items: stretch;
    flex-direction: column;
  }

  .mouse-workspace__savebar button {
    width: 100%;
  }
}
</style>
