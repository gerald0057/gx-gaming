<script setup lang="ts">
import { allows } from '../mouse/access';
import { computed, ref, watch } from 'vue';
import { getActiveProfile, replaceActiveProfileSettings } from '@gx-gaming/mouse-model';
import type {
  MouseBindingAction,
  MouseConfiguration,
  MouseProfileSettings,
  LightingEffect,
} from '@gx-gaming/mouse-model';
import type { MouseDeviceSession } from '../../app/models';
import type { Product, ModelLight } from './devices';
import { keys, buttons, actions, commonDpi } from './settings.js';
import { sessionLight, type LocalSettings } from './studio-light';

const props = defineProps<{
  product: Product;
  local: LocalSettings;
  session?: MouseDeviceSession;
  savedTab?: Tab | undefined;
}>();
const emit = defineEmits<{
  local: [settings: LocalSettings];
  update: [config: MouseConfiguration];
  advanced: [];
  testLight: [];
  tab: [tab: Tab];
}>();
const mouse = computed(() => props.product.kind === 'mouse');
const profile = computed(
  () => props.session && getActiveProfile(props.session.configuration).settings,
);
const stage = computed(() =>
  profile.value?.cpiStages.find((s) => s.id === profile.value?.activeCpiStage),
);
const caps = computed(() => props.session?.capabilities);
const cpiRange = computed(() => caps.value?.cpi ?? { min: 100, max: 32000, step: 50 });
const dpi = computed(() => stage.value?.x ?? props.local.dpi);
const presets = computed(() =>
  caps.value?.cpi.editable === false
    ? [...(caps.value.cpi.presets ?? [])]
    : commonDpi.filter(
        (v) =>
          v >= cpiRange.value.min &&
          v <= cpiRange.value.max &&
          (v - cpiRange.value.min) % cpiRange.value.step === 0,
      ),
);
const light = computed(() => (props.session ? sessionLight(props.session) : props.local.light));
const speedRange = computed(() => caps.value?.lightingSpeed ?? { min: 0, max: 100 });
const tabLabels = { sensitivity: '灵敏度', bindings: '按键', lighting: '灯光' };
type Tab = keyof typeof tabLabels;
const tabs = computed<Tab[]>(() => [
  ...(mouse.value && allows(caps.value, 'cpi') && (!caps.value || stage.value)
    ? ['sensitivity' as const]
    : []),
  ...(!caps.value || (allows(caps.value, 'buttons') && caps.value.buttonIds.length)
    ? ['bindings' as const]
    : []),
  ...(!caps.value || (allows(caps.value, 'lighting') && caps.value.rgbZoneCount > 0)
    ? ['lighting' as const]
    : []),
]);
const active = ref<Tab>(props.savedTab ?? (mouse.value ? 'sensitivity' : 'bindings'));
watch(active, (tab) => emit('tab', tab));
watch(
  tabs,
  (list) => {
    if (list.length && !list.includes(active.value)) active.value = list[0]!;
  },
  { immediate: true },
);
const modes: Record<string, string> = {
  steady: '常亮',
  breathing: '呼吸',
  off: '关闭',
  spectrum: '光谱',
  reactive: '响应',
};
const effects = computed(() =>
  caps.value
    ? caps.value.lightingEffects.map((e) => (e === 'static' ? 'steady' : e))
    : ['steady', 'breathing', 'off'],
);
const source = ref(mouse.value ? 'back' : 'KeyW');
const result = ref('');
const sourceOptions = computed<Record<string, string>>(() =>
  mouse.value
    ? Object.fromEntries(
        Object.entries(buttons).filter(
          ([id]) => !caps.value || caps.value.buttonIds.some((b) => b === id),
        ),
      )
    : keys,
);
watch(
  sourceOptions,
  (choices) => {
    if (!Object.hasOwn(choices, source.value)) source.value = Object.keys(choices)[0] ?? '';
  },
  { immediate: true },
);
const binding = computed(() => profile.value?.buttons.find((b) => b.buttonId === source.value));
const output = computed(() =>
  props.session
    ? (binding.value?.action ?? '')
    : (props.local.bindings[source.value] ?? source.value),
);
const outputOptions = computed<Record<string, string>>(() => {
  if (!mouse.value) return keys;
  const supported = caps.value?.supportedActions;
  return Object.fromEntries(
    Object.entries(actions).filter(([id]) => !supported || supported.some((a) => a === id)),
  );
});
const locked = computed(
  () =>
    !!props.session &&
    (props.session.connectionState !== 'ready' ||
      props.session.mode !== 'normal' ||
      props.session.conflicted),
);
function changeProfile(patch: Partial<MouseProfileSettings>) {
  if (props.session && profile.value && !locked.value)
    emit(
      'update',
      replaceActiveProfileSettings(props.session.configuration, { ...profile.value, ...patch }),
    );
}
function changeDpi(value: number) {
  if (!Number.isFinite(value) || !allows(caps.value, 'cpi', 1)) return;
  if (caps.value?.cpi.editable === false && profile.value) {
    const selected = profile.value.cpiStages.find((stage) => stage.x === value);
    if (selected) changeProfile({ activeCpiStage: selected.id });
    return;
  }
  const { min, max, step } = cpiRange.value;
  const x = Math.min(max, Math.max(min, min + Math.round((value - min) / step) * step));
  if (props.session && profile.value && stage.value) {
    changeProfile({
      cpiStages: profile.value.cpiStages.map((s) =>
        s.id === stage.value!.id ? { ...s, x, y: profile.value!.linkCpiAxes ? x : s.y } : s,
      ),
    });
  } else if (!props.session) emit('local', { ...props.local, dpi: x });
}
function changeBinding(value: string) {
  result.value = '';
  if (!allows(caps.value, 'buttons', 1) || !Object.hasOwn(outputOptions.value, value)) return;
  if (profile.value) {
    const updated = profile.value.buttons.map((b) =>
      b.buttonId === source.value
        ? { buttonId: b.buttonId, action: value as MouseBindingAction }
        : b,
    );
    if (!caps.value?.access && !updated.some((b) => b.action === 'primary-click')) {
      result.value = '请先给另一个按键分配左键单击。';
      return;
    }
    changeProfile({ buttons: updated });
  } else
    emit('local', { ...props.local, bindings: { ...props.local.bindings, [source.value]: value } });
}
function changeLight(patch: Partial<ModelLight>, speed?: number) {
  if (profile.value) {
    const lighting = { ...profile.value.lighting };
    if (patch.mode) {
      lighting.effect = (patch.mode === 'steady' ? 'static' : patch.mode) as LightingEffect;
      if (allows(caps.value, 'lighting', 1)) lighting.enabled = patch.mode !== 'off';
    }
    if (patch.color) lighting.color = patch.color;
    if (patch.brightness !== undefined) lighting.brightness = Math.round(patch.brightness * 100);
    if (speed !== undefined) lighting.speed = speed;
    changeProfile({ lighting });
  } else emit('local', { ...props.local, light: { ...props.local.light, ...patch } });
}
function onKeyTest(code: string) {
  if (Object.hasOwn(keys, code))
    result.value =
      sourceOptions.value[code] + ' → ' + outputOptions.value[props.local.bindings[code] ?? code];
}
function keyTest(event: KeyboardEvent) {
  if (
    event.key === 'Enter' ||
    event.key === ' ' ||
    event.key === 'Escape' ||
    event.key === 'Tab' ||
    event.metaKey ||
    event.ctrlKey ||
    event.altKey ||
    !Object.hasOwn(keys, event.code)
  )
    return;
  event.preventDefault();
  event.stopPropagation();
  onKeyTest(event.code);
}
function tabKey(e: KeyboardEvent, index: number) {
  const count = tabs.value.length;
  const next = (
    {
      ArrowRight: (index + 1) % count,
      ArrowLeft: (index + count - 1) % count,
      Home: 0,
      End: count - 1,
    } as Record<string, number>
  )[e.key];
  if (next === undefined) return;
  e.preventDefault();
  e.stopPropagation();
  active.value = tabs.value[next]!;
  (e.currentTarget as HTMLElement).parentElement?.querySelectorAll('button')[next]?.focus();
}
function field(e: Event) {
  return e.target as HTMLInputElement;
}
function position(value: number, min: number, max: number) {
  return { '--gx-control-position': (100 * (value - min)) / Math.max(1, max - min) + '%' };
}
</script>
<template>
  <div class="gx-config">
    <div class="gx-config-top">
      <div class="gx-config-tabs" role="tablist" aria-label="设备设置">
        <button
          v-for="(tab, i) in tabs"
          :id="'gx-tab-' + tab"
          :key="tab"
          type="button"
          role="tab"
          aria-controls="gx-setting-content"
          :aria-selected="active === tab"
          :tabindex="active === tab ? 0 : -1"
          @click="active = tab"
          @keydown="tabKey($event, i)"
        >
          {{ tabLabels[tab] }}
        </button>
      </div>
      <button v-if="session" type="button" class="gx-text-button" @click="emit('advanced')">
        高级设置 ↗
      </button>
      <span v-else class="gx-local-note">浏览器本地预览</span>
    </div>
    <p
      v-if="
        caps?.access &&
        !allows(
          caps,
          active === 'sensitivity' ? 'cpi' : active === 'bindings' ? 'buttons' : 'lighting',
          0,
        )
      "
      role="note"
    >
      未查询 · 本地测试输入，不是设备读回
    </p>
    <fieldset
      v-if="tabs.length"
      id="gx-setting-content"
      role="tabpanel"
      :aria-labelledby="'gx-tab-' + active"
      class="gx-config-panel"
      :disabled="locked"
    >
      <div v-if="active === 'sensitivity'" class="gx-setting-layout">
        <div class="gx-setting-intro">
          <h3>{{ profile?.linkCpiAxes === false ? '指针灵敏度 · X 轴' : '指针灵敏度' }}</h3>
          <output v-if="caps?.cpi.editable === false" aria-label="当前固定CPI"
            >{{ dpi.toLocaleString() }} DPI</output
          >
          <label v-else class="gx-dpi-readout"
            ><input
              type="number"
              aria-label="灵敏度数值"
              :min="cpiRange.min"
              :max="cpiRange.max"
              :step="cpiRange.step"
              :value="dpi"
              @change="
                changeDpi(field($event).valueAsNumber);
                field($event).value = String(dpi);
              "
            /><span>DPI</span></label
          >
        </div>
        <div class="gx-setting-fields">
          <input
            v-if="caps?.cpi.editable !== false"
            type="range"
            class="gx-range"
            aria-label="指针灵敏度"
            :min="cpiRange.min"
            :max="cpiRange.max"
            :step="cpiRange.step"
            :value="dpi"
            :style="position(dpi, cpiRange.min, cpiRange.max)"
            @input="!session && changeDpi(field($event).valueAsNumber)"
            @change="session && changeDpi(field($event).valueAsNumber)"
          />
          <div v-if="caps?.cpi.editable !== false" class="gx-range-ends">
            <span>{{ cpiRange.min.toLocaleString() }}</span
            ><span>{{ cpiRange.max.toLocaleString() }}</span>
          </div>
          <div class="gx-dpi-presets" aria-label="常用 DPI" role="group">
            <span>{{ caps?.cpi.editable === false ? '固定预置' : '常用值' }}</span
            ><button
              v-for="n in presets"
              :key="n"
              type="button"
              :disabled="!allows(caps, 'cpi', 1)"
              :aria-pressed="dpi === n"
              @click="changeDpi(n)"
            >
              {{ n.toLocaleString() }}
            </button>
          </div>
        </div>
      </div>
      <div v-else-if="active === 'bindings'" class="gx-setting-layout">
        <div class="gx-setting-intro">
          <h3>{{ mouse ? '按键指派' : '键位映射' }}</h3>
        </div>
        <div class="gx-setting-fields">
          <div class="gx-binding-row">
            <label class="gx-select-field"
              >{{ mouse ? '鼠标按键' : '物理按键'
              }}<select v-model="source" @change="result = ''">
                <option v-for="(label, id) in sourceOptions" :key="id" :value="id">
                  {{ label }}
                </option>
              </select></label
            >
            <span aria-hidden="true" class="gx-mapping-arrow">→</span>
            <label class="gx-select-field"
              >{{ mouse ? '绑定动作' : '预览输出键'
              }}<select
                :disabled="!allows(caps, 'buttons', 1)"
                :value="output"
                @change="
                  changeBinding(field($event).value);
                  field($event).value = output;
                "
              >
                <option v-if="!Object.hasOwn(outputOptions, output)" :value="output" disabled>
                  {{ output }}
                </option>
                <option v-for="(label, id) in outputOptions" :key="id" :value="id">
                  {{ label }}
                </option>
              </select></label
            >
          </div>
          <button
            v-if="!mouse"
            type="button"
            class="gx-key-tester"
            @click="onKeyTest(source)"
            @keydown="keyTest"
          >
            试按所选键
          </button>
          <output class="gx-key-result" aria-live="polite">{{ result }}</output>
        </div>
      </div>
      <div v-else class="gx-setting-layout">
        <div class="gx-setting-intro">
          <h3>{{ mouse ? '机身灯带' : '键盘背光' }}</h3>
        </div>
        <div class="gx-setting-fields">
          <div class="gx-light-modes" role="group" aria-label="灯光效果">
            <button
              v-for="mode in effects"
              :key="mode"
              type="button"
              :disabled="
                !allows(caps, 'lighting', 2) || (mode === 'off' && !allows(caps, 'lighting', 1))
              "
              :aria-pressed="light.mode === mode"
              @click="changeLight({ mode })"
            >
              {{ modes[mode] }}
            </button>
          </div>
          <button
            v-if="light.mode === 'reactive'"
            type="button"
            class="gx-key-tester"
            @click="emit('testLight')"
          >
            试亮
          </button>
          <div class="gx-light-adjustments">
            <label class="gx-color-field"
              ><input
                type="color"
                aria-label="灯光颜色"
                :value="light.color"
                :disabled="
                  !allows(caps, 'lighting', 3) || light.mode === 'off' || light.mode === 'spectrum'
                "
                @input="!session && changeLight({ color: field($event).value })"
                @change="session && changeLight({ color: field($event).value })"
              /><span>颜色</span></label
            >
            <label class="gx-light-range"
              ><span>亮度</span
              ><input
                type="range"
                class="gx-range"
                aria-label="亮度"
                min="0"
                max="100"
                :disabled="!allows(caps, 'lighting', 4) || light.mode === 'off'"
                :value="Math.round(light.brightness * 100)"
                :style="position(light.brightness, 0, 1)"
                @input="!session && changeLight({ brightness: field($event).valueAsNumber / 100 })"
                @change="session && changeLight({ brightness: field($event).valueAsNumber / 100 })"
              /><output>{{ Math.round(light.brightness * 100) }}%</output></label
            >
            <label
              v-if="session && profile && light.mode !== 'off' && light.mode !== 'steady'"
              class="gx-light-range gx-period"
              ><span>灯效速度</span
              ><input
                type="range"
                aria-label="灯效速度"
                :disabled="!allows(caps, 'lighting', 5)"
                class="gx-range"
                :min="speedRange.min"
                :max="speedRange.max"
                :value="profile.lighting.speed"
                :style="position(profile.lighting.speed, speedRange.min, speedRange.max)"
                @change="changeLight({}, field($event).valueAsNumber)"
              /><output>{{ profile.lighting.speed }}</output></label
            >
            <label
              v-else-if="!session && light.mode === 'breathing'"
              class="gx-light-range gx-period"
              ><span>呼吸周期</span
              ><input
                type="range"
                class="gx-range"
                aria-label="呼吸周期"
                min="500"
                max="6000"
                step="100"
                :value="light.periodMs"
                :style="position(light.periodMs!, 500, 6000)"
                @input="changeLight({ periodMs: field($event).valueAsNumber })"
              /><output>{{ (light.periodMs! / 1000).toFixed(1) }} 秒</output></label
            >
          </div>
        </div>
      </div>
    </fieldset>
  </div>
</template>
<style scoped>
fieldset.gx-config-panel {
  border: 0;
  margin: 0;
  min-width: 0;
}
</style>
