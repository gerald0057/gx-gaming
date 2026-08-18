<script setup lang="ts">
import { onMounted, ref } from 'vue';
import DeviceCard from '../components/DeviceCard.vue';
import GxHeader from '../components/GxHeader.vue';
import type {
  ConnectionState,
  DeviceKind,
  DeviceSnapshot,
  MouseConfiguration,
} from '../device/models';
import MouseWorkspace from '../features/mouse/MouseWorkspace.vue';
import { MockTransport } from '../transport/mock-transport';

const transport = new MockTransport();
const connectionState = ref<ConnectionState>('connecting');
const selectedDevice = ref<DeviceKind>('mouse');
const snapshot = ref<DeviceSnapshot>();
const configuration = ref<MouseConfiguration>();
const dirty = ref(false);
const saving = ref(false);
const errorMessage = ref('');

const connect = async (): Promise<void> => {
  connectionState.value = 'connecting';
  errorMessage.value = '';

  try {
    const connectedSnapshot = await transport.connect();
    snapshot.value = connectedSnapshot;
    configuration.value = { ...connectedSnapshot.configuration };
    connectionState.value = 'ready';
  } catch (error) {
    connectionState.value = 'error';
    errorMessage.value = error instanceof Error ? error.message : 'Unable to connect to device.';
  }
};

const updateConfiguration = async (nextConfiguration: MouseConfiguration): Promise<void> => {
  configuration.value = nextConfiguration;
  dirty.value = true;
  await transport.applyMouseConfiguration(nextConfiguration);
};

const saveConfiguration = async (): Promise<void> => {
  if (!configuration.value || !dirty.value) {
    return;
  }

  saving.value = true;
  try {
    configuration.value = await transport.commitMouseConfiguration(configuration.value);
    dirty.value = false;
  } finally {
    saving.value = false;
  }
};

onMounted(connect);
</script>

<template>
  <div id="top" class="app-shell">
    <GxHeader :state="connectionState" :device-name="snapshot?.device.model" />

    <main>
      <section class="hero" aria-labelledby="hero-title">
        <div class="hero__eyebrow">GX DEVICE CONTROL / 2026</div>
        <h1 id="hero-title">YOUR GEAR.<br /><span>YOUR RULES.</span></h1>
        <p>Precision hardware, configured directly in your browser.</p>
      </section>

      <section class="device-section" aria-labelledby="device-section-title">
        <div class="section-title-row">
          <div>
            <span>DEVICE CENTER</span>
            <h2 id="device-section-title">Choose your gear</h2>
          </div>
          <span class="demo-badge">MOCK MODE</span>
        </div>

        <div class="device-grid">
          <DeviceCard
            kind="mouse"
            title="Gaming Mouse"
            subtitle="Precision / Response / Control"
            :active="selectedDevice === 'mouse'"
            @select="selectedDevice = $event"
          />
          <DeviceCard
            kind="keyboard"
            title="Gaming Keyboard"
            subtitle="Keys / Layers / Rapid Trigger"
            disabled
          />
          <DeviceCard
            kind="audio"
            title="Gaming Mic"
            subtitle="Voice / Monitor / Lighting"
            disabled
          />
        </div>
      </section>

      <div v-if="connectionState === 'connecting'" class="loading-panel">
        CONNECTING MOCK DEVICE
      </div>

      <div v-else-if="connectionState === 'error'" class="error-panel">
        <span>{{ errorMessage }}</span>
        <button type="button" @click="connect">RETRY</button>
      </div>

      <MouseWorkspace
        v-else-if="snapshot && configuration && selectedDevice === 'mouse'"
        :capabilities="snapshot.capabilities"
        :configuration="configuration"
        :dirty="dirty"
        :saving="saving"
        @update="updateConfiguration"
        @save="saveConfiguration"
      />
    </main>

    <footer>
      <span>GX-Gaming / Web Configurator</span>
      <span>PHASE 0 · MOCK TRANSPORT</span>
    </footer>
  </div>
</template>

<style scoped>
.app-shell {
  min-height: 100vh;
}

main {
  width: min(1380px, calc(100% - 56px));
  margin: 0 auto;
  padding: 72px 0 90px;
}

.hero {
  padding: clamp(42px, 7vw, 96px) 0 clamp(70px, 9vw, 120px);
}

.hero__eyebrow,
.section-title-row > div > span,
.demo-badge,
footer {
  color: var(--gx-text-muted);
  font-family: var(--gx-font-mono);
  font-size: 0.66rem;
  letter-spacing: 0.14em;
}

.hero h1 {
  max-width: 980px;
  margin: 24px 0 20px;
  font-size: clamp(3.6rem, 10vw, 9.5rem);
  font-weight: 650;
  letter-spacing: -0.075em;
  line-height: 0.8;
}

.hero h1 span {
  color: transparent;
  -webkit-text-stroke: 1px #656565;
}

.hero p {
  margin: 0;
  color: var(--gx-text-muted);
  font-size: clamp(0.85rem, 1.3vw, 1rem);
}

.device-section {
  margin-bottom: 28px;
}

.section-title-row {
  display: flex;
  align-items: end;
  justify-content: space-between;
  margin-bottom: 24px;
}

.section-title-row h2 {
  margin: 6px 0 0;
  font-size: clamp(1.5rem, 3vw, 2.25rem);
  font-weight: 500;
}

.demo-badge {
  padding: 8px 11px;
  border: 1px solid var(--gx-border);
  border-radius: 999px;
}

.device-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 14px;
}

.loading-panel,
.error-panel {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 240px;
  border: 1px solid var(--gx-border);
  border-radius: var(--gx-radius-large);
  color: var(--gx-text-muted);
  font-family: var(--gx-font-mono);
  font-size: 0.7rem;
  letter-spacing: 0.12em;
}

.error-panel {
  gap: 18px;
}

.error-panel button {
  padding: 9px 12px;
  border: 1px solid var(--gx-text-primary);
  background: transparent;
  color: var(--gx-text-primary);
}

footer {
  display: flex;
  justify-content: space-between;
  width: min(1380px, calc(100% - 56px));
  margin: 0 auto;
  padding: 28px 0 34px;
  border-top: 1px solid var(--gx-border);
}

@media (max-width: 820px) {
  .device-grid {
    grid-template-columns: 1fr;
  }

  .hero h1 {
    line-height: 0.88;
  }
}

@media (max-width: 540px) {
  main,
  footer {
    width: min(100% - 32px, 1380px);
  }

  main {
    padding-top: 42px;
  }

  .hero h1 {
    font-size: 3.25rem;
  }

  footer {
    gap: 12px;
    flex-direction: column;
  }
}
</style>
