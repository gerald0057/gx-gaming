<script setup lang="ts">
import { computed, onMounted, onBeforeUnmount, ref, shallowRef, watch } from 'vue';
import type { MouseConfiguration } from '@gx-gaming/mouse-model';
import {
  createAppDriver,
  defaultConnectionSettings,
  validateConnectionSettings,
  type AppDriver,
  type ConnectionSettings,
} from './driver';
import type { MouseDeviceSession, MouseModule } from './models';
import { useDeviceRegistry } from '../bindings/vue/use-device-registry';
import ConnectionDialog from '../components/ConnectionDialog.vue';
import MouseWorkspace from '../features/mouse/MouseWorkspace.vue';
import DeviceOrbit from '../features/orbit/DeviceOrbit.vue';
import QuickSettings from '../features/orbit/QuickSettings.vue';
import AudioPreview from '../features/orbit/AudioPreview.vue';
import { devices, productForDevice, type ProductId } from '../features/orbit/devices';
import { readOrbitRoute, writeOrbitRoute, type OrbitRoute } from '../features/orbit/navigation';
import { readState, storageKey } from '../features/orbit/settings.js';
import { sessionLight, type LocalSettings } from '../features/orbit/studio-light';
import '../features/orbit/driver.css';

const props = defineProps<{ driver?: AppDriver; previewOnly?: boolean }>();
const communicationTest =
  !props.previewOnly && new URLSearchParams(location.search).get('usb-loopback') === '1';
function entryRoute() {
  const value = readOrbitRoute(new URL(location.href));
  return props.previewOnly ? { ...value, instance: '', advanced: null } : value;
}
const route = shallowRef(entryRoute());
const orbit = ref<InstanceType<typeof DeviceOrbit>>();
const quickTabs = new Map<string, 'sensitivity' | 'bindings' | 'lighting'>();
const driver =
  props.driver ??
  createAppDriver({
    demo: !props.previewOnly && new URLSearchParams(location.search).get('demo') === '1',
  });
const registry = useDeviceRegistry(driver.manager);
const usbPreviews = shallowRef<ReadonlyMap<string, ProductId>>(new Map());
const waitingForMouse = ref(false);
const deviceCount = computed(() => registry.connectedCount.value + usbPreviews.value.size);
const usbPreviewSelected = computed(() =>
  [...usbPreviews.value.values()].includes(route.value.product),
);
const product = computed(() => devices.find((p) => p.id === route.value.product)!);
const base = import.meta.env.BASE_URL;
const assetRoot = new URL(
  base === './' || !base ? (props.previewOnly ? '../../' : './') : base,
  document.baseURI,
);
const posterRoot = new URL('prototypes/orbit/', assetRoot).href;
const local = ref<Record<string, LocalSettings>>(
  Object.fromEntries(devices.filter((p) => p.configurable).map((p) => [p.id, readState(p)])),
);
const remembered = new Map<ProductId, string>();
const assigned = computed(() =>
  registry.sessions.value.map((s) => ({ session: s, product: productForDevice(s.device)?.id })),
);
const instances = computed(() =>
  assigned.value
    .filter((entry) => entry.product === route.value.product)
    .map((entry) => entry.session),
);
const selected = computed(() => instances.value.find((s) => s.device.id === route.value.instance));
const ready = computed(() =>
  selected.value?.connectionState === 'ready' ? selected.value : undefined,
);
const commandSession = computed(() => ready.value?.configurationPersistence === 'none');
const editorKey = computed(() => product.value.id + ':' + (ready.value?.device.uid ?? 'local'));
const sessionDevice = computed(() => ready.value && instanceDevice(ready.value));
function instanceDevice(s: MouseDeviceSession) {
  return s.device.model === 'GX-M1' ? { ...s.device, name: 'GX Mouse' } : s.device;
}
const sessionMode = computed(() => route.value.instance !== '' && route.value.instance !== 'local');
const lights = computed(() =>
  devices.map((p) => {
    if (!p.configurable) return null;
    const session =
      route.value.product === p.id && route.value.studio
        ? ready.value
        : assigned.value.find(
            (entry) =>
              entry.product === p.id &&
              entry.session.device.id === remembered.get(p.id) &&
              entry.session.connectionState === 'ready',
          )?.session;
    return session && p.kind === 'mouse' ? sessionLight(session) : local.value[p.id]!.light;
  }),
);

const connectionOpen = ref(false);
const busy = ref(false);
const pairError = ref('');
const notice = ref('');
const connectionSettings = shallowRef<ConnectionSettings>(
  (() => {
    try {
      return validateConnectionSettings(
        JSON.parse(localStorage.getItem('gx-driver-connection-v1') ?? 'null'),
      );
    } catch {
      return defaultConnectionSettings();
    }
  })(),
);

function navigate(patch: Partial<OrbitRoute>, push = false) {
  route.value = { ...route.value, ...patch };
  writeOrbitRoute(route.value, push);
}
function identified(session: MouseDeviceSession) {
  return session.connectionState === 'connecting' || session.connectionState === 'ready';
}
function preferred(id: ProductId) {
  const list = assigned.value.filter((entry) => entry.product === id && identified(entry.session));
  return (
    list.find((entry) => entry.session.device.id === remembered.get(id)) ??
    list.find((entry) => entry.session.device.source === 'hid') ??
    list[0]
  )?.session;
}
function manualSelect(id: ProductId) {
  deferredDevice = '';
  navigate({ product: id, studio: false, instance: '', advanced: null });
}
function openProduct(id: ProductId) {
  const session = preferred(id);
  navigate(
    {
      product: id,
      studio: true,
      instance: session?.device.id ?? (!props.previewOnly && id === 'gx-mouse' ? 'local' : ''),
      advanced: null,
    },
    true,
  );
}
let deferredDevice = '';
let waitingBack = false;
function updatePresence(current: ReadonlyMap<string, ProductId>, waiting: boolean) {
  waitingForMouse.value = waiting;
  const previous = usbPreviews.value;
  usbPreviews.value = current;
  const added = [...current].find(([id]) => !previous.has(id));
  if (!added) return;
  const [id, product] = added;
  if (!route.value.studio) manualSelect(product);
  else if (route.value.product !== product) deferredDevice = id;
}
function follow(session: MouseDeviceSession) {
  const id = productForDevice(session.device)?.id;
  if (!id) return;
  const current = assigned.value.find(
    (entry) =>
      entry.product === id &&
      entry.session.device.id === remembered.get(id) &&
      identified(entry.session),
  )?.session;
  if (!current || (current.device.source === 'demo' && session.device.source === 'hid'))
    remembered.set(id, session.device.id);
  if (route.value.product !== id) navigate({ product: id, instance: '', advanced: null });
}
function onReturn() {
  const next = registry.sessions.value.find(
    (s) => s.device.uid === deferredDevice && identified(s),
  );
  const preview = usbPreviews.value.get(deferredDevice);
  deferredDevice = '';
  if (next) follow(next);
  else if (preview) manualSelect(preview);
}
function restoreRoute() {
  const previous = route.value;
  waitingBack = false;
  route.value = entryRoute();
  if (previous.studio && !route.value.studio) onReturn();
}
function back() {
  if (waitingBack) return;
  if (history.state?.gxFromOrbit) {
    waitingBack = true;
    history.back();
  } else {
    navigate({ studio: false, instance: '', advanced: null });
    onReturn();
  }
}
function selectInstance(id: string) {
  deferredDevice = '';
  if (id && id !== 'local') remembered.set(route.value.product, id);
  navigate({ instance: id, advanced: null });
}
let initialDiscovery = true;
watch(
  registry.sessions,
  (current, previous) => {
    const known = new Set(previous?.filter(identified).map((s) => s.device.uid));
    const added = current.filter(
      (s) => identified(s) && !known.has(s.device.uid) && productForDevice(s.device),
    );
    const next = added.find((s) => s.device.source === 'hid') ?? added[0];
    if (!next) return;
    notice.value = '';
    if (route.value.studio) {
      const id = productForDevice(next.device)!.id;
      if (next.device.id === route.value.instance && route.value.product === id)
        remembered.set(id, next.device.id);
      else if (
        route.value.product === id &&
        ((initialDiscovery && !route.value.instance) ||
          (next.device.source === 'demo' &&
            ((route.value.instance === 'gx-m1-falcon' && next.device.model === 'GX-M1') ||
              (route.value.instance === 'gx-m2-vector' && next.device.model === 'GX-M2W'))))
      ) {
        remembered.set(id, next.device.id);
        navigate({ instance: next.device.id });
      } else deferredDevice = next.device.uid;
    } else follow(next);
  },
  { immediate: true, flush: 'sync' },
);

function saveLocal(value: LocalSettings) {
  const id = route.value.product;
  local.value[id] = value;
  if (!props.previewOnly && !route.value.instance && id === 'gx-mouse')
    navigate({ instance: 'local' });
  try {
    localStorage.setItem(storageKey(id), JSON.stringify(value));
  } catch {
    notice.value = '此预览仅在本次页面有效。';
  }
}
function edit(config: MouseConfiguration) {
  if (ready.value) void registry.updateConfiguration(ready.value.device.uid, config);
}
function setModule(module: MouseModule | null) {
  navigate({ advanced: module });
}
function pairDialog() {
  pairError.value = '';
  connectionOpen.value = true;
}
function saveSettings(settings: ConnectionSettings) {
  connectionSettings.value = validateConnectionSettings(settings);
  try {
    localStorage.setItem('gx-driver-connection-v1', JSON.stringify(settings));
  } catch {
    /* optional browser storage */
  }
}
async function connect(settings?: ConnectionSettings, mode: 'configure' | 'preview' = 'configure') {
  if (busy.value) return;
  busy.value = true;
  pairError.value = '';
  try {
    if (settings) {
      saveSettings(settings);
      if (!(await driver.pair(settings, mode)).length) return;
    } else await driver.loadDemo();
    connectionOpen.value = false;
    notice.value = '';
  } catch (error) {
    pairError.value = error instanceof Error ? error.message : String(error);
  } finally {
    busy.value = false;
  }
}
async function disconnect(uid: string) {
  try {
    await driver.disconnect(uid);
  } catch (error) {
    notice.value = error instanceof Error ? error.message : String(error);
  }
}

onMounted(async () => {
  window.addEventListener('popstate', restoreRoute);
  window.addEventListener('hashchange', restoreRoute);
  if (location.hash.startsWith('#/devices/')) writeOrbitRoute(route.value);
  if (!props.previewOnly) {
    try {
      await driver.initialize(
        () => connectionSettings.value,
        (message) => {
          notice.value = message;
        },
        updatePresence,
      );
    } catch (error) {
      notice.value = error instanceof Error ? error.message : String(error);
    }
  }
  initialDiscovery = false;
  // The interactive posters keep navigation available while authorized devices are read.
  // Starting WebGL afterwards keeps shader compilation off the initial HID handshake.
  orbit.value?.loadModels();
});
onBeforeUnmount(() => {
  window.removeEventListener('popstate', restoreRoute);
  window.removeEventListener('hashchange', restoreRoute);
  void driver.dispose();
});
</script>

<template>
  <aside v-if="communicationTest || commandSession" class="loopback-banner" role="note">
    <strong>USB 通信联调 · 协议 3.0</strong> · Profile、回报率和固定 CPI 使用当前 RAM 状态。
    改键、宏、灯效和 Sensor 仅打印，GET 返回固定测试值；编辑值不代表硬件已应用。未接入 Flash
    持久化。
  </aside>
  <DeviceOrbit
    ref="orbit"
    :product="route.product"
    :studio="route.studio"
    :lights="lights"
    :poster-root="posterRoot"
    @select="manualSelect"
    @open="openProduct"
    @back="back"
  >
    <template v-if="!previewOnly" #toolbar>
      <button class="connect-orbit" type="button" aria-haspopup="dialog" @click="pairDialog">
        <span v-if="deviceCount || waitingForMouse" class="status-dot"></span
        >{{
          deviceCount
            ? '设备连接 · ' + deviceCount
            : waitingForMouse
              ? '接收器已连接 · 等待鼠标'
              : '连接设备'
        }}
      </button>
      <button
        v-if="waitingForMouse || deviceCount"
        type="button"
        class="connect-orbit"
        @click="driver.rediscover(connectionSettings).catch((error) => (pairError = String(error)))"
      >
        重新发现鼠标
      </button>
    </template>
    <template v-if="route.studio">
      <div v-if="usbPreviewSelected" class="instance-line">
        <span role="status">USB 已识别 · {{ product.name }}</span>
      </div>
      <div
        v-if="!previewOnly && product.kind === 'mouse' && (instances.length || sessionMode)"
        class="instance-line"
      >
        <label
          >当前设备
          <select
            aria-label="当前设备"
            :value="route.instance || 'local'"
            @change="selectInstance(($event.target as HTMLSelectElement).value)"
          >
            <option value="local">本地预览</option>
            <option v-if="sessionMode && !selected" :value="route.instance">等待设备连接</option>
            <option v-for="s in instances" :key="s.device.uid" :value="s.device.id">
              {{ instanceDevice(s).name }} · {{ s.device.uid.slice(-6)
              }}{{ s.device.source === 'demo' ? ' · 演示' : ''
              }}{{
                s.connectionState === 'connecting' ? ' · 读取中' : !identified(s) ? ' · 离线' : ''
              }}
            </option>
          </select>
        </label>
        <span v-if="ready" role="status">{{
          commandSession
            ? ready.errorMessage
              ? '命令失败'
              : ready.saving
                ? '命令传输中'
                : ready.commandAcknowledged
                  ? '命令已应答'
                  : '设备已读取'
            : ready.conflicted
              ? '草稿待确认'
              : ready.saving
                ? communicationTest
                  ? '模拟数据传输中'
                  : '写入中'
                : ready.dirty
                  ? communicationTest
                    ? '模拟快照待同步'
                    : '待保存'
                  : communicationTest
                    ? '模拟快照已同步'
                    : ready.device.source === 'demo'
                      ? '演示设备已同步'
                      : '设备已同步'
        }}</span>
      </div>
      <div
        v-if="sessionMode && product.kind === 'mouse' && !ready"
        class="connection-state"
        role="status"
      >
        {{ selected?.connectionState === 'connecting' ? '正在读取设备配置…' : '等待此设备连接' }}
        <button
          v-if="selected?.connectionState !== 'connecting'"
          type="button"
          class="gx-text-button"
          @click="pairDialog"
        >
          连接设备
        </button>
      </div>
      <template v-else-if="product.configurable">
        <template v-if="route.advanced && ready && product.kind === 'mouse'">
          <button type="button" class="gx-text-button back-basic" @click="setModule(null)">
            ← 常用设置
          </button>
          <MouseWorkspace
            :key="ready.device.uid"
            :capabilities="ready.capabilities"
            :configuration="ready.configuration"
            :device="sessionDevice!"
            :dirty="ready.dirty"
            :saving="ready.saving"
            :write-mode="ready.writeMode"
            :preview-supported="ready.previewSupported"
            :conflicted="ready.conflicted"
            :communication-test="communicationTest"
            :configuration-persistence="ready.configurationPersistence"
            :status="ready.status"
            :active-module="route.advanced"
            @update="edit"
            @select-module="setModule"
            @save="registry.saveConfiguration(ready!.device.uid)"
            @write-mode="registry.setWriteMode(ready!.device.uid, $event)"
            @reload="registry.refreshConfiguration(ready!.device.uid)"
            @reset="registry.resetConfiguration(ready!.device.uid, $event)"
            @disconnect="disconnect(ready!.device.uid)"
          />
        </template>
        <template v-else>
          <QuickSettings
            :key="editorKey"
            :saved-tab="quickTabs.get(editorKey)"
            :product="product"
            :local="local[product.id]!"
            v-bind="ready && product.kind === 'mouse' ? { session: ready } : {}"
            @tab="quickTabs.set(editorKey, $event)"
            @test-light="orbit?.testLight()"
            @local="saveLocal"
            @update="edit"
            @advanced="setModule('performance')"
          />
          <div v-if="ready && product.kind === 'mouse' && commandSession" class="session-actions">
            <p>扩展项仅打印；编辑值是本地测试输入，重新读取可查看设备返回值。</p>
            <button
              type="button"
              :disabled="ready.saving"
              @click="registry.refreshConfiguration(ready.device.uid)"
            >
              重新读取
            </button>
          </div>
          <div v-else-if="ready && product.kind === 'mouse'" class="session-actions">
            <label
              >写入方式
              <select
                aria-label="写入方式"
                :value="ready.writeMode"
                :disabled="ready.saving"
                @change="
                  registry.setWriteMode(
                    ready!.device.uid,
                    ($event.target as HTMLSelectElement).value === 'preview'
                      ? 'preview'
                      : 'immediate',
                  )
                "
              >
                <option value="immediate">
                  {{ communicationTest ? '更新两份模拟快照' : '立即保存' }}
                </option>
                <option value="preview" :disabled="!ready.previewSupported">
                  {{ communicationTest ? '仅更新模拟RAM' : '预览后保存' }}
                </option>
              </select></label
            >
            <button
              v-if="ready.writeMode === 'preview' || ready.dirty || ready.conflicted"
              type="button"
              :disabled="ready.saving || (!ready.dirty && !ready.conflicted)"
              @click="registry.saveConfiguration(ready.device.uid)"
            >
              {{ communicationTest ? '同步测试快照' : '保存到设备' }}
            </button>
            <button
              v-if="ready.conflicted || ready.errorMessage"
              type="button"
              :disabled="ready.saving"
              @click="registry.refreshConfiguration(ready.device.uid)"
            >
              重新读取
            </button>
          </div>
        </template>
      </template>
      <AudioPreview v-else :product="product" :poster-root="posterRoot" />
      <p v-if="selected?.errorMessage" class="driver-error" role="alert">
        {{ selected.errorMessage }}
      </p>
    </template>
  </DeviceOrbit>
  <div v-if="notice" class="driver-notice" role="status">
    {{ notice }} <button type="button" aria-label="关闭提示" @click="notice = ''">×</button>
  </div>
  <ConnectionDialog
    v-if="connectionOpen"
    :settings="connectionSettings"
    :supported="driver.webHidSupported"
    :busy="busy"
    :error="pairError"
    @connect="connect"
    @demo="connect()"
    @save="
      saveSettings($event);
      connectionOpen = false;
    "
    @close="connectionOpen = false"
  />
</template>
