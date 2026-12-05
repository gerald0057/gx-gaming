<script setup lang="ts">
import { allows } from './access';
import { computed, ref } from 'vue';
import type {
  MouseBindingAction,
  MouseButtonId,
  MouseCapabilities,
  MouseMacro,
  MouseProfileSettings,
} from '@gx-gaming/mouse-model';

const props = defineProps<{
  capabilities: MouseCapabilities;
  settings: MouseProfileSettings;
  macros: MouseMacro[];
}>();

const emit = defineEmits<{
  update: [settings: MouseProfileSettings];
}>();

const buttonLabels: Record<MouseButtonId, string> = {
  left: 'Left click',
  right: 'Right click',
  middle: 'Middle click',
  back: 'Back side',
  forward: 'Forward side',
};

const actionLabels: Record<MouseBindingAction, string> = {
  'primary-click': 'Primary click',
  'secondary-click': 'Secondary click',
  'middle-click': 'Middle click',
  back: 'Browser back',
  forward: 'Browser forward',
  keyboard: 'Keyboard shortcut',
  'media-play-pause': 'Media play / pause',
  'media-volume-up': 'Volume up',
  'media-volume-down': 'Volume down',
  'cpi-cycle': 'CPI cycle',
  'cpi-up': 'CPI up',
  'cpi-down': 'CPI down',
  'cpi-clutch': 'CPI clutch',
  'profile-cycle': 'Profile cycle',
  'lighting-toggle': 'Lighting toggle',
  macro: 'Macro',
  disabled: 'Disabled',
  'device-action': 'Device action (preserved)',
};

const actions = computed(() =>
  (Object.keys(actionLabels) as MouseBindingAction[])
    .filter((action) =>
      action === 'device-action'
        ? selectedBinding.value?.action === action
        : !props.capabilities.supportedActions ||
          props.capabilities.supportedActions.includes(action),
    )
    .filter((action) => action !== 'macro' || props.macros.length > 0),
);
const selectedButtonId = ref<MouseButtonId>(props.capabilities.buttonIds[0] ?? 'left');
const safetyMessage = ref('');
const selectedBinding = computed(
  () =>
    props.settings.buttons.find(({ buttonId }) => buttonId === selectedButtonId.value) ??
    props.settings.buttons[0]!,
);

const emitBindings = (bindings: MouseProfileSettings['buttons']): void => {
  emit('update', { ...props.settings, buttons: bindings });
};

const updateBinding = (action: MouseBindingAction, value?: string): void => {
  safetyMessage.value = '';
  value ??=
    action === 'keyboard'
      ? 'KeyA'
      : action === 'macro'
        ? props.macros[0]?.id
        : action === 'cpi-clutch'
          ? String(props.capabilities.cpi.min)
          : undefined;
  if (
    !props.capabilities.access &&
    selectedButtonId.value === 'left' &&
    action !== 'primary-click'
  ) {
    const anotherPrimary = props.settings.buttons.some(
      ({ buttonId, action: currentAction }) =>
        buttonId !== selectedButtonId.value && currentAction === 'primary-click',
    );
    if (!anotherPrimary) {
      safetyMessage.value = 'Assign PRIMARY CLICK to another button before remapping LEFT CLICK.';
      return;
    }
  }

  emitBindings(
    props.settings.buttons.map((binding) =>
      binding.buttonId === selectedButtonId.value ? { ...binding, action, value } : { ...binding },
    ),
  );
};

const eventValue = (event: Event): string => (event.target as HTMLInputElement).value;
</script>

<template>
  <div class="mouse-panel">
    <div class="mouse-panel__intro">
      <div>
        <span class="mouse-panel__eyebrow">02 / BUTTONS</span>
        <h3>Five-button map</h3>
      </div>
      <p>Physical button IDs remain stable across profiles, bindings and firmware revisions.</p>
    </div>

    <p v-if="!allows(capabilities, 'buttons', 0)" role="note">未查询 · 本地测试输入</p>
    <fieldset :disabled="!allows(capabilities, 'buttons', 1)">
      <div class="button-layout">
        <div class="button-map">
          <svg viewBox="0 0 300 440" aria-hidden="true">
            <path
              class="button-map__body"
              d="M150 18C84 18 49 80 49 174v91c0 99 36 157 101 157s101-58 101-157v-91C251 80 216 18 150 18Z"
            />
            <path d="M150 20v140M50 176h200" />
            <rect x="137" y="67" width="26" height="61" rx="13" />
            <path class="button-map__detail" d="M67 285c19 45 45 67 83 67s64-22 83-67" />
          </svg>
          <button
            v-for="(buttonId, index) in capabilities.buttonIds"
            :key="buttonId"
            class="button-hotspot"
            :class="[`button-hotspot--${buttonId}`, { 'is-active': selectedButtonId === buttonId }]"
            type="button"
            :aria-label="buttonLabels[buttonId]"
            @click="selectedButtonId = buttonId"
          >
            {{ (index + 1).toString().padStart(2, '0') }}
          </button>
        </div>

        <div class="binding-editor">
          <div class="binding-editor__header">
            <div>
              <span class="mouse-card__label">SELECTED CONTROL</span>
              <h4>{{ buttonLabels[selectedButtonId] }}</h4>
            </div>
            <span>{{ selectedButtonId.toUpperCase() }}</span>
          </div>

          <div class="mouse-field">
            <label for="button-action">ASSIGNMENT</label>
            <select
              id="button-action"
              :value="selectedBinding.action"
              @change="updateBinding(eventValue($event) as MouseBindingAction)"
            >
              <option v-for="action in actions" :key="action" :value="action">
                {{ actionLabels[action] }}
              </option>
            </select>
          </div>

          <div v-if="selectedBinding.action === 'keyboard'" class="mouse-field">
            <label for="keyboard-value">KEY / SHORTCUT</label>
            <input
              id="keyboard-value"
              type="text"
              placeholder="Example: Control+Shift+M"
              :value="selectedBinding.value"
              @change="updateBinding('keyboard', eventValue($event))"
            />
          </div>

          <div v-if="selectedBinding.action === 'macro'" class="mouse-field">
            <label for="macro-binding">MACRO</label>
            <select
              id="macro-binding"
              :value="selectedBinding.value"
              @change="updateBinding('macro', eventValue($event))"
            >
              <option value="">Select a macro</option>
              <option v-for="macro in macros" :key="macro.id" :value="macro.id">
                {{ macro.name }}
              </option>
            </select>
          </div>

          <p v-if="safetyMessage" class="binding-warning" role="alert">{{ safetyMessage }}</p>
          <p class="mouse-help">
            APP LAUNCH AND LOCAL FILE ACTIONS REQUIRE A RESIDENT DESKTOP SERVICE AND ARE NOT EXPOSED
            BY WEBHID.
          </p>
        </div>
      </div>

      <div class="binding-summary">
        <button
          v-for="(binding, index) in settings.buttons"
          :key="binding.buttonId"
          type="button"
          :class="{ 'is-active': selectedButtonId === binding.buttonId }"
          @click="selectedButtonId = binding.buttonId"
        >
          <span
            >{{ (index + 1).toString().padStart(2, '0') }} /
            {{ buttonLabels[binding.buttonId] }}</span
          >
          <strong>{{ actionLabels[binding.action] }}</strong>
        </button>
      </div>
    </fieldset>
  </div>
</template>

<style scoped>
.button-layout {
  display: grid;
  grid-template-columns: minmax(320px, 0.9fr) minmax(360px, 1.1fr);
  overflow: hidden;
  border: 1px solid var(--gx-border);
  border-radius: var(--gx-radius-medium);
  background: #0b0b0b;
}

.button-map {
  position: relative;
  display: grid;
  place-items: center;
  min-height: 540px;
  border-right: 1px solid var(--gx-border);
  background:
    linear-gradient(rgb(255 255 255 / 2%) 1px, transparent 1px),
    linear-gradient(90deg, rgb(255 255 255 / 2%) 1px, transparent 1px), #090909;
  background-size: 28px 28px;
}

.button-map svg {
  width: min(62%, 250px);
  fill: none;
  stroke: #777;
  stroke-width: 1.2;
}

.button-map__body {
  fill: rgb(255 255 255 / 2%);
  stroke: var(--gx-text-primary);
  stroke-width: 1.7;
}

.button-map__detail {
  stroke: #3d3d3d;
}

.button-hotspot {
  position: absolute;
  display: grid;
  place-items: center;
  width: 34px;
  height: 34px;
  border: 1px solid #454545;
  border-radius: 50%;
  background: #090909;
  color: var(--gx-text-muted);
  font-family: var(--gx-font-mono);
  font-size: 0.58rem;
}

.button-hotspot:hover,
.button-hotspot.is-active {
  border-color: var(--gx-text-primary);
  color: var(--gx-text-primary);
  box-shadow: 0 0 0 7px rgb(255 255 255 / 5%);
}

.button-hotspot--left {
  top: 20%;
  left: 26%;
}

.button-hotspot--right {
  top: 20%;
  right: 26%;
}

.button-hotspot--middle {
  top: 28%;
  left: calc(50% - 17px);
}

.button-hotspot--back {
  top: 48%;
  left: 20%;
}

.button-hotspot--forward {
  top: 58%;
  left: 20%;
}

.binding-editor {
  display: grid;
  gap: 20px;
  align-content: start;
  padding: clamp(28px, 5vw, 56px);
}

.binding-editor__header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  padding-bottom: 22px;
  border-bottom: 1px solid var(--gx-border);
}

.binding-editor__header h4 {
  margin: 7px 0 0;
  font-size: 1.55rem;
  font-weight: 550;
}

.binding-editor__header > span {
  color: #666;
  font-family: var(--gx-font-mono);
  font-size: 0.62rem;
  letter-spacing: 0.1em;
}

.binding-warning {
  margin: 0;
  padding: 12px;
  border-left: 2px solid var(--gx-status-error);
  background: rgb(255 91 91 / 7%);
  color: #ff8d8d;
  font-family: var(--gx-font-mono);
  font-size: 0.65rem;
  line-height: 1.6;
}

.binding-summary {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 8px;
}

.binding-summary button {
  display: grid;
  gap: 8px;
  min-height: 84px;
  padding: 13px;
  border: 1px solid var(--gx-border);
  border-radius: 8px;
  background: #0d0d0d;
  color: var(--gx-text-muted);
  text-align: left;
}

.binding-summary button.is-active {
  border-color: #777;
  background: #171717;
}

.binding-summary span {
  font-family: var(--gx-font-mono);
  font-size: 0.57rem;
}

.binding-summary strong {
  color: var(--gx-text-primary);
  font-size: 0.73rem;
  font-weight: 550;
}

@media (max-width: 820px) {
  .button-layout {
    grid-template-columns: 1fr;
  }

  .button-map {
    min-height: 440px;
    border-right: 0;
    border-bottom: 1px solid var(--gx-border);
  }

  .binding-summary {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
</style>
