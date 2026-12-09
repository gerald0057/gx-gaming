<script setup lang="ts">
import { computed, onMounted, onBeforeUnmount, reactive, ref, shallowRef, watch } from 'vue';
import type { MouseConfiguration } from '@gx-gaming/mouse-model';
import {
  createAppDriver,
  type AppDriver,
  type ConnectionPresence,
  type ConnectionResult,
} from './driver';
import type { MouseDeviceSession, MouseModule } from './models';
import { shortUid } from './device-label';
import { useDeviceRegistry } from '../bindings/vue/use-device-registry';
import ConnectionDialog from '../components/ConnectionDialog.vue';
import MouseWorkspace from '../features/mouse/MouseWorkspace.vue';
import DeviceOrbit from '../features/orbit/DeviceOrbit.vue';
import QuickSettings from '../features/orbit/QuickSettings.vue';
import AudioPreview from '../features/orbit/AudioPreview.vue';
import { devices, productForDevice, type ProductId } from '../features/orbit/devices';
import { readOrbitRoute, writeOrbitRoute, type OrbitRoute } from '../features/orbit/navigation';
import { sessionLight } from '../features/orbit/studio-light';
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
const driver = props.driver ?? createAppDriver();
const registry = useDeviceRegistry(driver.manager);
const presence = shallowRef<ConnectionPresence>({
  sources: [],
  recognized: new Map(),
  waiting: false,
  targetChoices: [],
  targetSource: '',
});
const deviceCount = computed(() => registry.connectedCount.value + presence.value.recognized.size);
const product = computed(() => devices.find((p) => p.id === route.value.product)!);
const productRecognized = computed(() =>
  [...presence.value.recognized.values()].includes(product.value.id),
);
const base = import.meta.env.BASE_URL;
const assetRoot = new URL(
  base === './' || !base ? (props.previewOnly ? '../../' : './') : base,
  document.baseURI,
);
const posterRoot = new URL('prototypes/orbit/', assetRoot).href;
const quickTabs = new Map<string, 'sensitivity' | 'bindings' | 'lighting'>();
const remembered = reactive(new Map<ProductId, string>());
function identified(session: MouseDeviceSession) {
  return session.connectionState === 'ready' || session.connectionState === 'connecting';
}
const assigned = computed(() =>
  registry.sessions.value.map((session) => ({
    session,
    product: productForDevice(session.device)?.id,
  })),
);
const instances = computed(() =>
  assigned.value
    .filter((entry) => entry.product === route.value.product)
    .map((entry) => entry.session),
);
const instanceUids = computed(() => instances.value.map((s) => s.device.uid));
const selected = computed(() => instances.value.find((s) => s.device.id === route.value.instance));
const ready = computed(() =>
  selected.value?.connectionState === 'ready' ? selected.value : undefined,
);
const commandSession = computed(() => ready.value?.configurationPersistence === 'none');
function instanceDevice(s: MouseDeviceSession) {
  return { ...s.device, name: productForDevice(s.device)?.name ?? s.device.name };
}
function preferred(id: ProductId) {
  const list = assigned.value.filter((entry) => entry.product === id && identified(entry.session));
  return (list.find((entry) => entry.session.device.id === remembered.get(id)) ?? list[0])?.session;
}
const configurableProduct = computed(() => {
  const session = preferred('gx-mouse');
  return !props.previewOnly &&
    session?.device.source === 'hid' &&
    session.connectionState === 'ready' &&
    session.mode === 'normal'
    ? 'gx-mouse'
    : null;
});
const lights = computed(() =>
  devices.map((p) => {
    const session =
      p.kind === 'mouse'
        ? route.value.product === p.id && route.value.studio
          ? ready.value
          : preferred(p.id)
        : undefined;
    return session?.connectionState === 'ready' ? sessionLight(session) : (p.defaultLight ?? null);
  }),
);

const connectionOpen = ref(false);
const busy = ref(false);
const rediscovering = ref(false);
async function rediscover() {
  rediscovering.value = true;
  notice.value = '';
  try {
    await driver.rediscover();
  } catch (error) {
    notice.value = error instanceof Error ? error.message : String(error);
  } finally {
    rediscovering.value = false;
  }
}
const pairError = ref('');
const notice = ref('');
const connectionLabel = computed(() => {
  if (busy.value) return '连接中…';
  const connected = registry.connectedCount.value;
  const recognized = presence.value.recognized.size;
  if (connected && recognized) return '已选设备 · ' + deviceCount.value;
  if (connected) return '已连接 · ' + connected;
  if (presence.value.waiting) return '接收器已连接，等待鼠标';
  if (recognized) return '已识别 · ' + recognized;
  return '连接设备';
});

let manualRevision = 0;
let deferredSession = '';
let waitingBack = false;
function navigate(patch: Partial<OrbitRoute>, push = false) {
  route.value = { ...route.value, ...patch };
  writeOrbitRoute(route.value, push);
}
function manualSelect(id: ProductId) {
  manualRevision++;
  deferredSession = '';
  navigate({ product: id, studio: false, instance: '', advanced: null });
}
function openProduct(id: ProductId) {
  manualRevision++;
  navigate(
    { product: id, studio: true, instance: preferred(id)?.device.id ?? '', advanced: null },
    true,
  );
}
function reveal(id: ProductId, instance: string) {
  if (instance) remembered.set(id, instance);
  if (route.value.studio && route.value.product === id) {
    navigate({
      instance,
      advanced:
        route.value.instance && route.value.instance !== instance ? null : route.value.advanced,
    });
  } else {
    navigate({ product: id, studio: false, instance: '', advanced: null });
  }
}
function returnToOrbit() {
  const next = registry.sessions.value.find(
    (s) => s.device.id === deferredSession && identified(s),
  );
  deferredSession = '';
  const id = next && productForDevice(next.device)?.id;
  if (id && next) reveal(id, next.device.id);
}
function restoreRoute() {
  manualRevision++;
  const previous = route.value;
  waitingBack = false;
  route.value = entryRoute();
  if (previous.studio && !route.value.studio) returnToOrbit();
}
function back() {
  if (waitingBack) return;
  if (history.state?.gxFromOrbit) {
    waitingBack = true;
    history.back();
  } else {
    manualRevision++;
    navigate({ studio: false, instance: '', advanced: null });
    returnToOrbit();
  }
}
function selectInstance(id: string) {
  if (!instances.value.some((s) => s.device.id === id)) return;
  manualRevision++;
  remembered.set(route.value.product, id);
  navigate({ instance: id, advanced: null });
}

// A receiver that the user selected can acquire a mouse later. Keep an open
// editor pinned to its UID when that happens.
watch(
  registry.sessions,
  (current, previous) => {
    if (busy.value) return;
    const known = new Set(previous?.filter(identified).map((s) => s.device.uid));
    const next = current.find(
      (s) => identified(s) && !known.has(s.device.uid) && productForDevice(s.device),
    );
    const id = next && productForDevice(next.device)?.id;
    if (!next || !id) return;
    if (
      route.value.studio &&
      (route.value.product !== id ||
        (route.value.instance && route.value.instance !== next.device.id))
    )
      deferredSession = next.device.id;
    else reveal(id, next.device.id);
  },
  { flush: 'sync' },
);

function updatePresence(value: ConnectionPresence) {
  const previous = presence.value;
  presence.value = value;
  if (
    value.targetSource &&
    (value.targetSource !== previous.targetSource ||
      (value.targetChoices.length > 1 && !previous.targetChoices.length))
  ) {
    pairError.value = '';
    connectionOpen.value = true;
  } else if (previous.targetSource && !value.targetSource && !busy.value) {
    connectionOpen.value = false;
  }
}
function edit(config: MouseConfiguration) {
  if (ready.value) void registry.updateConfiguration(ready.value.device.uid, config);
}
function setModule(advanced: MouseModule | null) {
  navigate({ advanced });
}
async function connect(operation: () => Promise<ConnectionResult>) {
  if (busy.value) return;
  const revision = manualRevision;
  busy.value = true;
  pairError.value = '';
  notice.value = '';
  try {
    const result = await operation();
    if (result.kind === 'selected') {
      if (result.instance) remembered.set(result.product, result.instance);
      if (revision === manualRevision) reveal(result.product, result.instance);
      deferredSession = '';
      connectionOpen.value = false;
    } else if (result.kind !== 'cancelled') {
      connectionOpen.value = result.kind === 'targets' || result.kind === 'sources';
    }
  } catch (error) {
    pairError.value = error instanceof Error ? error.message : String(error);
    connectionOpen.value = true;
  } finally {
    busy.value = false;
  }
}
function pairDialog() {
  pairError.value = '';
  if (driver.webHidSupported && !presence.value.sources.length) void connect(() => driver.pair());
  else connectionOpen.value = true;
}
function closeDialog() {
  driver.dismissTargets();
  connectionOpen.value = false;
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
      await driver.initialize(updatePresence, (message) => {
        notice.value = message;
      });
    } catch (error) {
      notice.value = error instanceof Error ? error.message : String(error);
    }
  }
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
    :configurable-product="configurableProduct"
    :poster-root="posterRoot"
    @select="manualSelect"
    @open="openProduct"
    @back="back"
  >
    <template v-if="!previewOnly" #toolbar>
      <button
        class="connect-orbit"
        type="button"
        aria-haspopup="dialog"
        :title="presence.waiting && deviceCount ? '另有接收器正在等待鼠标' : undefined"
        :disabled="busy"
        @click="pairDialog"
      >
        <span v-if="deviceCount || presence.waiting" class="status-dot"></span>
        {{ connectionLabel }}
      </button>
      <button
        v-if="presence.waiting || registry.connectedCount.value"
        :disabled="busy || rediscovering"
        type="button"
        class="connect-orbit"
        @click="rediscover"
      >
        重新发现鼠标
      </button>
    </template>
    <template v-if="route.studio">
      <div v-if="productRecognized" class="instance-line">
        <span role="status">已识别 · {{ product.name }}</span>
      </div>
      <div
        v-if="!previewOnly && product.kind === 'mouse' && instances.length"
        class="instance-line"
      >
        <label v-if="instances.length > 1"
          >当前设备
          <select
            aria-label="当前设备"
            :value="route.instance"
            @change="selectInstance(($event.target as HTMLSelectElement).value)"
          >
            <option v-if="!selected" disabled value="">选择已连接的鼠标</option>
            <option v-for="s in instances" :key="s.device.uid" :value="s.device.id">
              {{ instanceDevice(s).name }} · {{ shortUid(s.device.uid, instanceUids)
              }}{{ !identified(s) ? ' · 离线' : '' }}
            </option>
          </select>
        </label>
        <span v-else-if="selected"
          >{{ instanceDevice(selected).name }} ·
          {{ shortUid(selected.device.uid, instanceUids) }}</span
        >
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
                    : '设备已同步'
        }}</span>
      </div>
      <template v-if="!previewOnly && ready && product.kind === 'mouse'">
        <template v-if="route.advanced">
          <button type="button" class="gx-text-button back-basic" @click="setModule(null)">
            ← 常用设置
          </button>
          <MouseWorkspace
            :key="ready.device.uid"
            :capabilities="ready.capabilities"
            :configuration="ready.configuration"
            :device="instanceDevice(ready)"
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
            :key="ready.device.uid"
            :saved-tab="quickTabs.get(ready.device.uid)"
            :session="ready"
            @tab="quickTabs.set(ready!.device.uid, $event)"
            @test-light="orbit?.testLight()"
            @update="edit"
            @advanced="setModule('performance')"
          />
          <div v-if="commandSession" class="session-actions">
            <p>扩展项仅打印；编辑值是本地测试输入，重新读取可查看设备返回值。</p>
            <button
              type="button"
              :disabled="ready.saving"
              @click="registry.refreshConfiguration(ready.device.uid)"
            >
              重新读取
            </button>
          </div>
          <div v-else class="session-actions">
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
      <div
        v-else-if="product.kind === 'mouse' || product.kind === 'keyboard'"
        class="connection-state"
        role="status"
      >
        <span v-if="previewOnly">产品外观展示</span>
        <span v-else-if="product.kind === 'keyboard'">键盘配置暂未开放。</span>
        <span v-else-if="selected?.connectionState === 'connecting'">正在读取设备配置…</span>
        <span v-else-if="selected">这只鼠标已离线，重新连接后可继续配置。</span>
        <span v-else>连接 GX Mouse 后可调整灵敏度、按键和灯光。</span>
      </div>
      <AudioPreview v-else :product="product" :poster-root="posterRoot" />
      <p v-if="ready?.errorMessage" class="driver-error" role="alert">
        {{ ready.errorMessage }}
      </p>
    </template>
  </DeviceOrbit>
  <div v-if="notice" class="driver-notice" role="status">
    {{ notice }} <button type="button" aria-label="关闭提示" @click="notice = ''">×</button>
  </div>
  <ConnectionDialog
    v-if="connectionOpen"
    :sources="presence.sources"
    :targets="presence.targetChoices"
    :supported="driver.webHidSupported"
    :busy="busy"
    :error="pairError"
    @pair="connect(() => driver.pair())"
    @source="(id) => connect(() => driver.connectSource(id))"
    @target="(uid) => connect(() => driver.selectTarget(presence.targetSource, uid))"
    @close="closeDialog"
  />
</template>
