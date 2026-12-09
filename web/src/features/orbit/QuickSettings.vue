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
import type { ModelLight } from './devices';
import { buttons, actions, commonDpi } from './settings.js';
import { sessionLight } from './studio-light';

const props = defineProps<{
  session: MouseDeviceSession;
  savedTab?: Tab | undefined;
}>();
const emit = defineEmits<{
  update: [config: MouseConfiguration];
  advanced: [];
  testLight: [];
  tab: [tab: Tab];
}>();
const profile = computed(() => getActiveProfile(props.session.configuration).settings);
const stage = computed(() =>
  profile.value.cpiStages.find((s) => s.id === profile.value.activeCpiStage),
);
const caps = computed(() => props.session.capabilities);
const cpiRange = computed(() => caps.value.cpi);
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
const light = computed(() => sessionLight(props.session));
const speedRange = computed(() => caps.value.lightingSpeed ?? { min: 0, max: 100 });
const tabLabels = { sensitivity: '灵敏度', bindings: '按键', lighting: '灯光' };
type Tab = keyof typeof tabLabels;
const tabs = computed<Tab[]>(() => [
  ...(stage.value && allows(caps.value, 'cpi') ? ['sensitivity' as const] : []),
  ...(allows(caps.value, 'buttons') && caps.value.buttonIds.length ? ['bindings' as const] : []),
  ...(allows(caps.value, 'lighting') && caps.value.rgbZoneCount > 0 ? ['lighting' as const] : []),
]);
const active = ref<Tab>(props.savedTab ?? 'sensitivity');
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
  caps.value.lightingEffects.map((e) => (e === 'static' ? 'steady' : e)),
);
const source = ref('back');
const result = ref('');
const sourceOptions = computed<Record<string, string>>(() =>
  Object.fromEntries(
    Object.entries(buttons).filter(([id]) => caps.value.buttonIds.some((b) => b === id)),
  ),
);
watch(
  sourceOptions,
  (choices) => {
    if (!Object.hasOwn(choices, source.value)) source.value = Object.keys(choices)[0] ?? '';
  },
  { immediate: true },
);
const output = computed(
  () => profile.value.buttons.find((b) => b.buttonId === source.value)?.action ?? '',
);
const outputOptions = computed<Record<string, string>>(() => {
  const supported = caps.value.supportedActions;
  return Object.fromEntries(
    Object.entries(actions).filter(([id]) => !supported || supported.some((a) => a === id)),
  );
});
const locked = computed(
  () =>
    props.session.connectionState !== 'ready' ||
    props.session.mode !== 'normal' ||
    props.session.conflicted,
);
function changeProfile(patch: Partial<MouseProfileSettings>) {
  if (!locked.value)
    emit(
      'update',
      replaceActiveProfileSettings(props.session.configuration, { ...profile.value, ...patch }),
    );
}
function changeDpi(value: number) {
  const current = stage.value;
  if (!current || !Number.isFinite(value) || !allows(caps.value, 'cpi', 1)) return;
  if (caps.value.cpi.editable === false) {
    const next = profile.value.cpiStages.find((item) => item.x === value);
    if (next) changeProfile({ activeCpiStage: next.id });
    return;
  }
  const { min, max, step } = cpiRange.value;
  const x = Math.min(max, Math.max(min, min + Math.round((value - min) / step) * step));
  changeProfile({
    cpiStages: profile.value.cpiStages.map((s) =>
      s.id === current.id ? { ...s, x, y: profile.value.linkCpiAxes ? x : s.y } : s,
    ),
  });
}
function changeBinding(value: string) {
  result.value = '';
  if (!allows(caps.value, 'buttons', 1) || !Object.hasOwn(outputOptions.value, value)) return;
  const buttons = profile.value.buttons.map((b) =>
    b.buttonId === source.value ? { buttonId: b.buttonId, action: value as MouseBindingAction } : b,
  );
  if (!caps.value.access && !buttons.some((b) => b.action === 'primary-click')) {
    result.value = '请先给另一个按键分配左键单击。';
    return;
  }
  changeProfile({ buttons });
}
function changeLight(patch: Partial<ModelLight>, speed?: number) {
  const lighting = { ...profile.value.lighting };
  if (patch.mode) {
    lighting.effect = (patch.mode === 'steady' ? 'static' : patch.mode) as LightingEffect;
    if (allows(caps.value, 'lighting', 1)) lighting.enabled = patch.mode !== 'off';
  }
  if (patch.color) lighting.color = patch.color;
  if (patch.brightness !== undefined) lighting.brightness = Math.round(patch.brightness * 100);
  if (speed !== undefined) lighting.speed = speed;
  changeProfile({ lighting });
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
      <button type="button" class="gx-text-button" @click="emit('advanced')">高级设置 ↗</button>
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
      <div v-if="active === 'sensitivity' && stage" class="gx-setting-layout">
        <div class="gx-setting-intro">
          <h3>{{ profile?.linkCpiAxes === false ? '指针灵敏度 · X 轴' : '指针灵敏度' }}</h3>
          <output v-if="caps?.cpi.editable === false" aria-label="当前固定CPI"
            >{{ stage.x.toLocaleString() }} DPI</output
          >
          <label v-else class="gx-dpi-readout"
            ><input
              type="number"
              aria-label="灵敏度数值"
              :min="cpiRange.min"
              :max="cpiRange.max"
              :step="cpiRange.step"
              :value="stage.x"
              @change="
                changeDpi(field($event).valueAsNumber);
                field($event).value = String(stage.x);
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
            :value="stage.x"
            :style="position(stage.x, cpiRange.min, cpiRange.max)"
            @change="changeDpi(field($event).valueAsNumber)"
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
              :aria-pressed="stage.x === n"
              @click="changeDpi(n)"
            >
              {{ n.toLocaleString() }}
            </button>
          </div>
        </div>
      </div>
      <div v-else-if="active === 'bindings'" class="gx-setting-layout">
        <div class="gx-setting-intro">
          <h3>按键指派</h3>
        </div>
        <div class="gx-setting-fields">
          <div class="gx-binding-row">
            <label class="gx-select-field"
              >鼠标按键<select v-model="source" @change="result = ''">
                <option v-for="(label, id) in sourceOptions" :key="id" :value="id">
                  {{ label }}
                </option>
              </select></label
            >
            <span aria-hidden="true" class="gx-mapping-arrow">→</span>
            <label class="gx-select-field"
              >绑定动作<select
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
          <output class="gx-binding-result" aria-live="polite">{{ result }}</output>
        </div>
      </div>
      <div v-else class="gx-setting-layout">
        <div class="gx-setting-intro">
          <h3>机身灯带</h3>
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
            class="gx-light-test"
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
                @change="changeLight({ color: field($event).value })"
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
                @change="changeLight({ brightness: field($event).valueAsNumber / 100 })"
              /><output>{{ Math.round(light.brightness * 100) }}%</output></label
            >
            <label
              v-if="light.mode !== 'off' && light.mode !== 'steady'"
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
