<script setup lang="ts">
import { allows } from './access';
import { computed } from 'vue';
import type { MouseCapabilities, MouseProfileSettings } from '@gx-gaming/mouse-model';

const props = defineProps<{
  capabilities: MouseCapabilities;
  settings: MouseProfileSettings;
}>();

const emit = defineEmits<{
  update: [settings: MouseProfileSettings];
}>();

const activeStage = computed(
  () =>
    props.settings.cpiStages.find(({ id }) => id === props.settings.activeCpiStage) ??
    props.settings.cpiStages[0]!,
);

const emitSettings = (patch: Partial<MouseProfileSettings>): void => {
  emit('update', { ...props.settings, ...patch });
};

const updateStage = (
  stageId: number,
  patch: Partial<(typeof props.settings.cpiStages)[number]>,
): void => {
  const stages = props.settings.cpiStages.map((stage) =>
    stage.id === stageId ? { ...stage, ...patch } : { ...stage },
  );
  emitSettings({ cpiStages: stages });
};

const updateActiveCpi = (axis: 'x' | 'y', value: number): void => {
  const bounded = Math.min(props.capabilities.cpi.max, Math.max(props.capabilities.cpi.min, value));
  updateStage(
    activeStage.value.id,
    props.settings.linkCpiAxes ? { x: bounded, y: bounded } : { [axis]: bounded },
  );
};

const addStage = (): void => {
  if (props.settings.cpiStages.length >= props.capabilities.cpi.maxStages) return;
  const nextId = Math.max(0, ...props.settings.cpiStages.map(({ id }) => id)) + 1;
  const nextValue = Math.min(props.capabilities.cpi.max, activeStage.value.x * 2);
  emitSettings({
    cpiStages: [
      ...props.settings.cpiStages.map((stage) => ({ ...stage })),
      { id: nextId, enabled: true, x: nextValue, y: nextValue },
    ],
    activeCpiStage: nextId,
  });
};

const removeActiveStage = (): void => {
  if (props.settings.cpiStages.length <= 1) return;
  const stages = props.settings.cpiStages.filter(({ id }) => id !== activeStage.value.id);
  emitSettings({ cpiStages: stages, activeCpiStage: stages[0]!.id });
};

const updateSensor = (patch: Partial<MouseProfileSettings['sensor']>): void => {
  emitSettings({ sensor: { ...props.settings.sensor, ...patch } });
};

const eventNumber = (event: Event): number => Number((event.target as HTMLInputElement).value);
const eventChecked = (event: Event): boolean => (event.target as HTMLInputElement).checked;
const formatRate = (rate: number): string => (rate >= 1000 ? `${rate / 1000}K` : `${rate}`);
const formatInterval = (rate: number): string =>
  `${(1000 / rate).toFixed(rate >= 1000 ? 3 : 1)} ms`;
</script>

<template>
  <div class="mouse-panel">
    <div class="mouse-panel__intro">
      <div>
        <span class="mouse-panel__eyebrow">01 / PERFORMANCE</span>
        <h3>Sensor & response</h3>
      </div>
      <p>Capability-driven sensitivity, report interval and sensor processing.</p>
    </div>

    <p v-if="capabilities.commandTestFeatures?.includes('sensor')" role="note">
      Sensor 扩展仅打印参数，查询返回固定测试值。
    </p>
    <div v-if="allows(capabilities, 'cpi')" class="mouse-card mouse-card--wide">
      <div class="mouse-card__header">
        <div>
          <span class="mouse-card__label">SENSITIVITY STAGES</span>
          <h4>CPI</h4>
        </div>
        <output>{{
          allows(capabilities, 'cpi', 0) ? activeStage?.x.toLocaleString() : '未查询 · 本地输入'
        }}</output>
      </div>

      <div class="cpi-stages">
        <button
          v-for="(stage, index) in settings.cpiStages"
          :key="stage.id"
          class="cpi-stage"
          :class="{ 'is-active': settings.activeCpiStage === stage.id }"
          type="button"
          :disabled="!allows(capabilities, 'cpi', 1)"
          :aria-label="`CPI stage ${index + 1}`"
          @click="emitSettings({ activeCpiStage: stage.id })"
        >
          <span>0{{ index + 1 }}</span>
          <strong>{{ stage.x.toLocaleString() }}</strong>
          <small>{{ stage.enabled ? 'ENABLED' : 'OFF' }}</small>
        </button>
        <button
          v-if="!capabilities.access && capabilities.cpi.editable !== false"
          class="cpi-stage cpi-stage--add"
          type="button"
          :disabled="settings.cpiStages.length >= capabilities.cpi.maxStages"
          @click="addStage"
        >
          ＋ STAGE
        </button>
      </div>

      <div v-if="!capabilities.access && capabilities.cpi.editable !== false" class="cpi-editor">
        <div class="mouse-field">
          <label for="cpi-x">CPI {{ settings.linkCpiAxes ? 'X / Y' : 'X AXIS' }}</label>
          <input
            id="cpi-x"
            class="mouse-range"
            type="range"
            :min="capabilities.cpi.min"
            :max="capabilities.cpi.max"
            :step="capabilities.cpi.step"
            :value="activeStage.x"
            aria-label="CPI"
            @change="updateActiveCpi('x', eventNumber($event))"
          />
          <input
            type="number"
            :min="capabilities.cpi.min"
            :max="capabilities.cpi.max"
            :step="capabilities.cpi.step"
            :value="activeStage.x"
            @change="updateActiveCpi('x', eventNumber($event))"
          />
        </div>

        <div v-if="!settings.linkCpiAxes" class="mouse-field">
          <label for="cpi-y">CPI Y AXIS</label>
          <input
            id="cpi-y"
            class="mouse-range"
            type="range"
            :min="capabilities.cpi.min"
            :max="capabilities.cpi.max"
            :step="capabilities.cpi.step"
            :value="activeStage.y"
            aria-label="CPI Y"
            @change="updateActiveCpi('y', eventNumber($event))"
          />
          <input
            type="number"
            :min="capabilities.cpi.min"
            :max="capabilities.cpi.max"
            :step="capabilities.cpi.step"
            :value="activeStage.y"
            @change="updateActiveCpi('y', eventNumber($event))"
          />
        </div>
      </div>

      <div
        v-if="!capabilities.access && capabilities.cpi.editable !== false"
        class="mouse-actions cpi-actions"
      >
        <label v-if="capabilities.cpi.independentAxes" class="mouse-toggle cpi-link">
          LINK X / Y
          <input
            type="checkbox"
            :checked="settings.linkCpiAxes"
            @change="
              emitSettings({
                linkCpiAxes: eventChecked($event),
                cpiStages: settings.cpiStages.map((s) => ({
                  ...s,
                  y: eventChecked($event) ? s.x : s.y,
                })),
              })
            "
          />
        </label>
        <button class="mouse-button mouse-button--danger" type="button" @click="removeActiveStage">
          REMOVE STAGE
        </button>
      </div>
    </div>

    <p v-if="capabilities.commandTestFeatures?.includes('sensor')" role="note">
      Sensor 扩展仅打印参数，查询返回固定测试值。
    </p>
    <div v-if="allows(capabilities, 'rate')" class="mouse-card mouse-card--wide">
      <div class="mouse-card__header">
        <div>
          <span class="mouse-card__label">USB RESPONSE</span>
          <h4>Polling rate</h4>
        </div>
        <output>{{
          allows(capabilities, 'rate', 0)
            ? formatRate(settings.reportRate) + ' HZ'
            : '未查询 · 本地输入'
        }}</output>
      </div>

      <div class="report-rate-grid" aria-label="Polling rate">
        <button
          v-for="rate in capabilities.reportRates"
          :key="rate"
          class="report-rate"
          :class="{ 'is-active': settings.reportRate === rate, 'is-extreme': rate >= 4000 }"
          type="button"
          :disabled="!allows(capabilities, 'rate', 1)"
          :aria-label="`${rate} Hz`"
          @click="emitSettings({ reportRate: rate })"
        >
          <strong>{{ formatRate(rate) }}</strong>
          <span>{{ formatInterval(rate) }}</span>
        </button>
      </div>
      <p v-if="settings.reportRate >= 4000" class="rate-warning">
        HIGH PERFORMANCE MODE · Increased host load and device power consumption
      </p>
    </div>

    <p v-if="allows(capabilities, 'sensor') && !allows(capabilities, 'sensor', 0)" role="note">
      Sensor 未查询 · 本地测试输入
    </p>
    <div v-if="allows(capabilities, 'sensor')" class="mouse-grid mouse-grid--three">
      <div class="mouse-card sensor-card">
        <span class="mouse-card__label">TRACKING</span>
        <h4>Lift-off distance</h4>
        <div class="lod-options">
          <button
            v-for="distance in capabilities.sensor.liftOffDistances"
            :key="distance"
            class="mouse-button"
            :class="{ 'is-active': settings.sensor.liftOffDistance === distance }"
            type="button"
            :disabled="!allows(capabilities, 'sensor', 1)"
            @click="updateSensor({ liftOffDistance: distance })"
          >
            {{ distance }} MM
          </button>
        </div>
      </div>

      <div class="mouse-card sensor-card">
        <span class="mouse-card__label">CLICK RESPONSE</span>
        <h4>Debounce</h4>
        <output>{{ settings.sensor.debounceMs }} MS</output>
        <input
          class="mouse-range"
          type="range"
          :min="capabilities.sensor.debounce.min"
          :max="capabilities.sensor.debounce.max"
          :step="capabilities.sensor.debounce.step"
          :value="settings.sensor.debounceMs"
          aria-label="Debounce"
          :disabled="!allows(capabilities, 'sensor', 5)"
          @change="updateSensor({ debounceMs: eventNumber($event) })"
        />
      </div>

      <div class="mouse-card sensor-card sensor-toggles">
        <span class="mouse-card__label">SENSOR PROCESSING</span>
        <label v-if="capabilities.sensor.motionSync" class="mouse-toggle">
          MOTION SYNC
          <input
            type="checkbox"
            :disabled="!allows(capabilities, 'sensor', 2)"
            :checked="settings.sensor.motionSync"
            @change="updateSensor({ motionSync: eventChecked($event) })"
          />
        </label>
        <label v-if="capabilities.sensor.angleSnapping" class="mouse-toggle">
          ANGLE SNAPPING
          <input
            type="checkbox"
            :disabled="!allows(capabilities, 'sensor', 3)"
            :checked="settings.sensor.angleSnapping"
            @change="updateSensor({ angleSnapping: eventChecked($event) })"
          />
        </label>
        <label v-if="capabilities.sensor.rippleControl" class="mouse-toggle">
          RIPPLE CONTROL
          <input
            type="checkbox"
            :disabled="!allows(capabilities, 'sensor', 4)"
            :checked="settings.sensor.rippleControl"
            @change="updateSensor({ rippleControl: eventChecked($event) })"
          />
        </label>
      </div>
    </div>
  </div>
</template>

<style scoped>
.cpi-stages,
.report-rate-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(112px, 1fr));
  gap: 8px;
}

.cpi-stage,
.report-rate {
  display: grid;
  gap: 5px;
  min-height: 76px;
  padding: 12px;
  border: 1px solid #303030;
  border-radius: 8px;
  background: #0a0a0a;
  color: var(--gx-text-muted);
  text-align: left;
}

.cpi-stage span,
.cpi-stage small,
.report-rate span,
.rate-warning {
  color: var(--gx-text-muted);
  font-family: var(--gx-font-mono);
  font-size: 0.58rem;
  letter-spacing: 0.08em;
}

.cpi-stage strong,
.report-rate strong {
  color: var(--gx-text-primary);
  font-family: var(--gx-font-mono);
  font-size: 0.9rem;
}

.cpi-stage.is-active,
.report-rate.is-active {
  border-color: #8b8b8b;
  background: #191919;
  box-shadow: inset 0 2px 0 var(--gx-text-primary);
}

.cpi-stage--add {
  place-items: center;
  border-style: dashed;
  text-align: center;
}

.cpi-editor {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 20px;
  margin-top: 24px;
}

.cpi-actions {
  justify-content: space-between;
  margin-top: 18px;
}

.cpi-link {
  min-width: 160px;
}

.report-rate {
  position: relative;
  min-height: 68px;
  text-align: center;
}

.report-rate.is-extreme::after {
  position: absolute;
  top: 7px;
  right: 7px;
  width: 4px;
  height: 4px;
  background: var(--gx-status-ready);
  content: '';
}

.rate-warning {
  margin: 16px 0 0;
  color: #d8b24c;
}

.sensor-card {
  display: grid;
  gap: 14px;
  align-content: start;
}

.sensor-card h4 {
  margin: -4px 0 4px;
  font-size: 0.92rem;
  font-weight: 550;
}

.sensor-card output {
  font-family: var(--gx-font-mono);
  font-size: 1.15rem;
}

.lod-options {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 6px;
}

@media (max-width: 620px) {
  .cpi-editor {
    grid-template-columns: 1fr;
  }
}
</style>
