<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import DeviceCard from '../components/DeviceCard.vue';
import DeviceCategoryPreview from '../components/DeviceCategoryPreview.vue';
import DeviceInstanceSelector from '../components/DeviceInstanceSelector.vue';
import GxHeader from '../components/GxHeader.vue';
import { useDeviceRegistry } from '../bindings/vue/use-device-registry';
import { createDeviceManager, createDeviceSession } from '@gx-gaming/device-runtime';
import { createReferenceMouseDefinitions } from '@gx-gaming/reference-mouse';
import type { ConnectionState, DeviceKind } from '@gx-gaming/device-contracts';
import type { DeviceCatalogItem, MouseModule } from './models';
import type { MouseConfiguration } from '@gx-gaming/mouse-model';
import MouseWorkspace from '../features/mouse/MouseWorkspace.vue';

const deviceCatalog: readonly DeviceCatalogItem[] = [
  {
    kind: 'mouse',
    index: '01',
    title: 'Gaming Mouse',
    subtitle: 'Precision / Response / Control',
    capabilityLabel: 'CPI · POLLING · BUTTONS · MACROS',
    status: 'available',
  },
  {
    kind: 'keyboard',
    index: '02',
    title: 'Gaming Keyboard',
    subtitle: 'Actuation / Layers / Rapid Trigger',
    capabilityLabel: 'KEYMAP · ACTUATION · LIGHTING · MACROS',
    status: 'planned',
  },
  {
    kind: 'wireless-mic',
    index: '03',
    title: 'Wireless Mic',
    subtitle: 'Voice / Wireless / Monitor',
    capabilityLabel: 'GAIN · RF LINK · MONITOR · NOISE CONTROL',
    status: 'planned',
  },
  {
    kind: 'headset',
    index: '04',
    title: 'Gaming Headset',
    subtitle: 'Spatial / Voice / Immersion',
    capabilityLabel: 'EQ · SPATIAL · SIDETONE · WIRELESS',
    status: 'planned',
  },
];

const manager = createDeviceManager(createReferenceMouseDefinitions().map(createDeviceSession));
const registry = useDeviceRegistry(manager);
const selectedKind = ref<DeviceKind>('mouse');
const selectedDeviceId = ref(registry.sessions.value[0]?.device.id ?? '');
const selectedMouseModule = ref<MouseModule>('performance');
const pairNotice = ref('');
let pairNoticeTimer: number | undefined;

const currentCatalogItem = computed(
  () => deviceCatalog.find(({ kind }) => kind === selectedKind.value) ?? deviceCatalog[0]!,
);
const categorySessions = computed(() =>
  registry.sessions.value.filter(({ device }) => device.kind === selectedKind.value),
);
const selectedSession = computed(() =>
  registry.sessions.value.find(({ device }) => device.id === selectedDeviceId.value),
);
const connectionState = computed<ConnectionState>(() => {
  if (registry.sessions.value.some((session) => session.connectionState === 'connecting')) {
    return 'connecting';
  }
  if (registry.connectedCount.value > 0) {
    return 'ready';
  }
  if (registry.sessions.value.some((session) => session.connectionState === 'error')) {
    return 'error';
  }
  return 'disconnected';
});

const isDeviceKind = (value: string | undefined): value is DeviceKind =>
  deviceCatalog.some(({ kind }) => kind === value);
const mouseModules: readonly MouseModule[] = [
  'performance',
  'buttons',
  'macros',
  'lighting',
  'profiles',
  'device',
];
const isMouseModule = (value: string | undefined): value is MouseModule =>
  mouseModules.some((module) => module === value);

const writeRoute = (): void => {
  const deviceSegment = selectedDeviceId.value ? `/${selectedDeviceId.value}` : '';
  const moduleSegment = selectedKind.value === 'mouse' ? `/${selectedMouseModule.value}` : '';
  window.history.replaceState(
    null,
    '',
    `#/devices/${selectedKind.value}${deviceSegment}${moduleSegment}`,
  );
};

const readRoute = (): void => {
  const [kind, deviceId, module] = window.location.hash.replace(/^#\/devices\/?/, '').split('/');
  if (isDeviceKind(kind)) {
    selectedKind.value = kind;
  }

  const matchingSessions = registry.sessions.value.filter(
    ({ device }) => device.kind === selectedKind.value,
  );
  selectedDeviceId.value = matchingSessions.some(({ device }) => device.id === deviceId)
    ? (deviceId ?? '')
    : (matchingSessions[0]?.device.id ?? '');
  if (isMouseModule(module)) {
    selectedMouseModule.value = module;
  }
};

const selectKind = (kind: DeviceKind): void => {
  selectedKind.value = kind;
  const matchingSessions = registry.sessions.value.filter(({ device }) => device.kind === kind);
  if (!matchingSessions.some(({ device }) => device.id === selectedDeviceId.value)) {
    selectedDeviceId.value = matchingSessions[0]?.device.id ?? '';
  }
  writeRoute();
};

const selectDevice = (deviceId: string): void => {
  selectedDeviceId.value = deviceId;
  writeRoute();
};

const selectMouseModule = (module: MouseModule): void => {
  selectedMouseModule.value = module;
  writeRoute();
};

const updateConfiguration = async (configuration: MouseConfiguration): Promise<void> => {
  if (selectedSession.value) {
    await registry.updateConfiguration(selectedSession.value.device.uid, configuration);
  }
};

const saveConfiguration = async (): Promise<void> => {
  if (selectedSession.value) {
    await registry.saveConfiguration(selectedSession.value.device.uid);
  }
};

const showPairNotice = (): void => {
  pairNotice.value = 'WEBHID PAIRING RESERVED · MOCK DEVICES ACTIVE';
  window.clearTimeout(pairNoticeTimer);
  pairNoticeTimer = window.setTimeout(() => {
    pairNotice.value = '';
  }, 3200);
};

onMounted(async () => {
  readRoute();
  window.addEventListener('hashchange', readRoute);
  await registry.initialize();
  readRoute();
  writeRoute();
});

onBeforeUnmount(() => {
  void manager.dispose();
  window.removeEventListener('hashchange', readRoute);
  window.clearTimeout(pairNoticeTimer);
});
</script>

<template>
  <div id="top" class="app-shell">
    <GxHeader
      :state="connectionState"
      :connected-count="registry.connectedCount.value"
      :device-name="selectedSession?.device.name"
    />

    <main>
      <section class="hero" aria-labelledby="hero-title">
        <div class="hero__eyebrow">GX DEVICE CONTROL / MULTI-DEVICE SYSTEM</div>
        <h1 id="hero-title">YOUR GEAR.<br /><span>YOUR RULES.</span></h1>
        <p>One control surface. Every connected device. Zero context loss.</p>
      </section>

      <section class="device-section" aria-labelledby="device-section-title">
        <div class="section-title-row">
          <div>
            <span>DEVICE ECOSYSTEM</span>
            <h2 id="device-section-title">Select a system</h2>
          </div>
          <div class="section-status">
            <span>{{ registry.connectedCount.value.toString().padStart(2, '0') }} ONLINE</span>
            <span>MOCK MODE</span>
          </div>
        </div>

        <div class="device-deck">
          <DeviceCard
            v-for="item in deviceCatalog"
            :key="item.kind"
            :kind="item.kind"
            :index="item.index"
            :title="item.title"
            :subtitle="item.subtitle"
            :capability-label="item.capabilityLabel"
            :device-count="
              registry.sessions.value.filter(({ device }) => device.kind === item.kind).length
            "
            :active="selectedKind === item.kind"
            :planned="item.status === 'planned'"
            @select="selectKind"
          />
        </div>
      </section>

      <DeviceInstanceSelector
        :kind="selectedKind"
        :sessions="categorySessions"
        :selected-device-id="selectedDeviceId"
        @select="selectDevice"
        @pair="showPairNotice"
      />

      <Transition name="notice">
        <div v-if="pairNotice" class="pair-notice" role="status">{{ pairNotice }}</div>
      </Transition>

      <div
        v-if="selectedKind === 'mouse' && selectedSession?.connectionState === 'connecting'"
        class="loading-panel"
      >
        CONNECTING {{ selectedSession.device.model }}
      </div>

      <div
        v-else-if="selectedKind === 'mouse' && selectedSession?.connectionState === 'error'"
        class="error-panel"
      >
        <span>{{ selectedSession.errorMessage }}</span>
        <button type="button" @click="registry.initialize">RETRY</button>
      </div>

      <div
        v-if="selectedSession?.errorMessage && selectedSession.connectionState === 'ready'"
        class="error-panel"
        role="alert"
      >
        {{ selectedSession.errorMessage }}
      </div>

      <MouseWorkspace
        v-if="selectedKind === 'mouse' && selectedSession?.connectionState === 'ready'"
        :key="selectedSession.device.id"
        :device="selectedSession.device"
        :capabilities="selectedSession.capabilities"
        :configuration="selectedSession.configuration"
        :active-module="selectedMouseModule"
        :dirty="selectedSession.dirty"
        :saving="selectedSession.saving"
        @update="updateConfiguration"
        @save="saveConfiguration"
        @select-module="selectMouseModule"
      />

      <DeviceCategoryPreview v-if="selectedKind !== 'mouse'" :item="currentCatalogItem" />
    </main>

    <footer>
      <span>GX-Gaming / Web Configurator</span>
      <span>MULTI-DEVICE CORE · MOCK TRANSPORT</span>
    </footer>
  </div>
</template>

<style scoped>
.app-shell {
  min-height: 100vh;
}

main {
  width: min(1480px, calc(100% - 56px));
  margin: 0 auto;
  padding: 64px 0 90px;
}

.hero {
  padding: clamp(38px, 6vw, 80px) 0 clamp(58px, 7vw, 96px);
}

.hero__eyebrow,
.section-title-row > div > span,
.section-status,
footer {
  color: var(--gx-text-muted);
  font-family: var(--gx-font-mono);
  font-size: 0.66rem;
  letter-spacing: 0.14em;
}

.hero h1 {
  max-width: 980px;
  margin: 24px 0 20px;
  font-size: clamp(3.6rem, 9vw, 8.8rem);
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
  margin-bottom: 34px;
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

.section-status {
  display: flex;
  gap: 8px;
}

.section-status span {
  padding: 8px 11px;
  border: 1px solid var(--gx-border);
  border-radius: 999px;
}

.device-deck {
  display: flex;
  gap: 12px;
  align-items: stretch;
}

.device-deck:hover :deep(.device-card:not(:hover):not(.device-card--active)) {
  flex-grow: 0.86;
  opacity: 0.58;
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

.pair-notice {
  position: fixed;
  right: 28px;
  bottom: 28px;
  z-index: 30;
  padding: 13px 16px;
  border: 1px solid var(--gx-text-primary);
  background: #0b0b0b;
  font-family: var(--gx-font-mono);
  font-size: 0.64rem;
  letter-spacing: 0.1em;
  box-shadow: 0 18px 44px rgb(0 0 0 / 55%);
}

.notice-enter-active,
.notice-leave-active {
  transition:
    opacity 180ms ease,
    transform 180ms ease;
}

.notice-enter-from,
.notice-leave-to {
  opacity: 0;
  transform: translateY(8px);
}

footer {
  display: flex;
  justify-content: space-between;
  width: min(1480px, calc(100% - 56px));
  margin: 0 auto;
  padding: 28px 0 34px;
  border-top: 1px solid var(--gx-border);
}

@media (max-width: 1120px) {
  .device-deck {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .device-deck :deep(.device-card) {
    min-height: 300px;
  }
}

@media (max-width: 640px) {
  main,
  footer {
    width: min(100% - 32px, 1480px);
  }

  main {
    padding-top: 42px;
  }

  .hero h1 {
    font-size: 3.25rem;
    line-height: 0.88;
  }

  .device-deck {
    display: flex;
    margin-right: -16px;
    padding-right: 16px;
    overflow-x: auto;
    scroll-snap-type: x mandatory;
  }

  .device-deck :deep(.device-card) {
    flex: 0 0 min(82vw, 310px);
    min-width: min(82vw, 310px);
    scroll-snap-align: start;
  }

  .section-title-row,
  footer {
    align-items: flex-start;
    flex-direction: column;
    gap: 16px;
  }
}
</style>
