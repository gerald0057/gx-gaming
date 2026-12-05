<script setup lang="ts">
import { allows } from './access';
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import type {
  MacroActionType,
  MacroRepeatMode,
  MouseCapabilities,
  MouseMacro,
  MouseMacroAction,
} from '@gx-gaming/mouse-model';

const props = defineProps<{
  capabilities: MouseCapabilities;
  macros: MouseMacro[];
}>();

const emit = defineEmits<{
  update: [macros: MouseMacro[]];
}>();

const allActionTypes: readonly MacroActionType[] = [
  'key-down',
  'key-up',
  'mouse-down',
  'mouse-up',
  'wheel',
  'delay',
];
const actionTypes = computed(() => props.capabilities.macroActionTypes ?? allActionTypes);
const selectedMacroId = ref(props.macros[0]?.id ?? '');
const recording = ref(false);
const recordingError = ref('');
const canRecord = computed(
  () => actionTypes.value.includes('key-down') && actionTypes.value.includes('key-up'),
);
let lastRecordedAt = 0;
let sequence = 0;

const createId = (prefix: string): string => `${prefix}-${Date.now()}-${sequence++}`;
const selectedMacro = computed(() => props.macros.find(({ id }) => id === selectedMacroId.value));
const actionCount = computed(() =>
  props.macros.reduce((sum, macro) => sum + macro.actions.length, 0),
);
const estimatedBytes = computed(() => actionCount.value * 12 + props.macros.length * 24);

watch(
  () => props.macros,
  (macros) => {
    if (!macros.some(({ id }) => id === selectedMacroId.value)) {
      selectedMacroId.value = macros[0]?.id ?? '';
    }
  },
);

const cloneMacros = (): MouseMacro[] =>
  props.macros.map((macro) => ({
    ...macro,
    actions: macro.actions.map((action) => ({ ...action })),
  }));

const updateMacro = (patch: Partial<MouseMacro>): void => {
  if (!allows(props.capabilities, 'macros', 1)) return;
  emit(
    'update',
    cloneMacros().map((macro) =>
      macro.id === selectedMacroId.value ? { ...macro, ...patch } : macro,
    ),
  );
};

const createMacro = (): void => {
  if (props.macros.length >= props.capabilities.macros.maxCount) return;
  let slot = 0;
  while (props.macros.some((macro) => macro.id === `macro-${slot}`)) slot++;
  const id = `macro-${slot}`;
  if (!allows(props.capabilities, 'macros', 1)) return;
  emit('update', [
    ...cloneMacros(),
    {
      id,
      name: `Macro ${props.macros.length + 1}`,
      repeatMode: 'once',
      repeatCount: 1,
      actions: [],
    },
  ]);
  selectedMacroId.value = id;
};

const deleteMacro = (): void => {
  if (!allows(props.capabilities, 'macros', 2)) return;
  const nextMacros = cloneMacros().filter(({ id }) => id !== selectedMacroId.value);
  emit('update', nextMacros);
  selectedMacroId.value = nextMacros[0]?.id ?? '';
};

const addActions = (actions: MouseMacroAction[]): void => {
  if (!selectedMacro.value) return;
  const available =
    props.capabilities.macros.maxActionsPerMacro - selectedMacro.value.actions.length;
  if (available <= 0) return;
  updateMacro({
    actions: [
      ...selectedMacro.value.actions.map((action) => ({ ...action })),
      ...actions.slice(0, available),
    ],
  });
};

const addAction = (): void => {
  const type = actionTypes.value.includes('delay') ? 'delay' : actionTypes.value[0];
  if (!type) return;
  const value =
    type === 'delay'
      ? Math.min(50, props.capabilities.macroMaxDelayMs ?? 65535)
      : type === 'wheel'
        ? 1
        : type.startsWith('key-')
          ? 'KeyA'
          : 'left';
  addActions([{ id: createId('action'), type, value }]);
};

const updateAction = (actionId: string, patch: Partial<MouseMacroAction>): void => {
  if (!selectedMacro.value) return;
  updateMacro({
    actions: selectedMacro.value.actions.map((action) =>
      action.id === actionId ? { ...action, ...patch } : { ...action },
    ),
  });
};

const changeActionType = (action: MouseMacroAction, type: MacroActionType): void => {
  const category = (value: MacroActionType) => value.split('-')[0];
  const defaults = { delay: 50, wheel: 1, key: 'KeyA', mouse: 'left' };
  updateAction(action.id, {
    type,
    value:
      category(action.type) === category(type)
        ? action.value
        : defaults[category(type) as keyof typeof defaults],
  });
};

const removeAction = (actionId: string): void => {
  if (!selectedMacro.value) return;
  updateMacro({ actions: selectedMacro.value.actions.filter(({ id }) => id !== actionId) });
};

const moveAction = (index: number, offset: -1 | 1): void => {
  if (!selectedMacro.value) return;
  const target = index + offset;
  if (target < 0 || target >= selectedMacro.value.actions.length) return;
  const actions = selectedMacro.value.actions.map((action) => ({ ...action }));
  [actions[index], actions[target]] = [actions[target]!, actions[index]!];
  updateMacro({ actions });
};

const recordEvent = (event: KeyboardEvent, type: 'key-down' | 'key-up'): void => {
  if (!recording.value || event.repeat) return;
  if (event.code === 'Escape') {
    event.preventDefault();
    stopRecording();
    return;
  }

  event.preventDefault();
  const now = performance.now();
  const actions: MouseMacroAction[] = [];
  const delay = Math.round(now - lastRecordedAt);
  const pause = lastRecordedAt && delay > 8 ? delay : 0;
  if (pause > (props.capabilities.macroMaxDelayMs ?? 65535)) {
    recordingError.value = 'Recording stopped: pause exceeds device delay capability.';
    stopRecording();
    return;
  }
  const standaloneDelay = pause > 0 && actionTypes.value.includes('delay');
  if (standaloneDelay) actions.push({ id: createId('action'), type: 'delay', value: pause });
  actions.push({
    id: createId('action'),
    type,
    value: event.code,
    ...(pause && !standaloneDelay ? { delayBeforeMs: pause } : {}),
  });
  lastRecordedAt = now;
  addActions(actions);
};

const keyDownHandler = (event: KeyboardEvent): void => recordEvent(event, 'key-down');
const keyUpHandler = (event: KeyboardEvent): void => recordEvent(event, 'key-up');

const startRecording = (): void => {
  if (!selectedMacro.value || !canRecord.value) return;
  recordingError.value = '';
  recording.value = true;
  lastRecordedAt = 0;
  window.addEventListener('keydown', keyDownHandler, { capture: true });
  window.addEventListener('keyup', keyUpHandler, { capture: true });
};

const stopRecording = (): void => {
  recording.value = false;
  window.removeEventListener('keydown', keyDownHandler, { capture: true });
  window.removeEventListener('keyup', keyUpHandler, { capture: true });
};

const eventValue = (event: Event): string => (event.target as HTMLInputElement).value;
const eventNumber = (event: Event): number => Number(eventValue(event));

onBeforeUnmount(stopRecording);
</script>

<template>
  <div class="mouse-panel">
    <div class="mouse-panel__intro">
      <div>
        <span class="mouse-panel__eyebrow">03 / MACROS</span>
        <h3>Onboard command editor</h3>
      </div>
      <p>
        {{ macros.length }} / {{ capabilities.macros.maxCount }} MACROS ·
        {{ estimatedBytes.toLocaleString() }} /
        {{ capabilities.macros.totalStorageBytes.toLocaleString() }} BYTES
      </p>
    </div>

    <div class="macro-layout">
      <aside class="macro-list">
        <button
          v-for="macro in macros"
          :key="macro.id"
          type="button"
          :class="{ 'is-active': macro.id === selectedMacroId }"
          @click="selectedMacroId = macro.id"
        >
          <span>{{ macro.actions.length.toString().padStart(2, '0') }} ACTIONS</span>
          <strong>{{ macro.name }}</strong>
          <small>{{ macro.repeatMode.replace('-', ' ') }}</small>
        </button>
        <button
          class="macro-list__add"
          type="button"
          :disabled="
            !allows(capabilities, 'macros', 1) || macros.length >= capabilities.macros.maxCount
          "
          @click="createMacro"
        >
          ＋ NEW MACRO
        </button>
      </aside>

      <section v-if="selectedMacro" class="macro-editor">
        <p v-if="!allows(capabilities, 'macros', 0)" role="note">未查询 · 本地测试输入</p>
        <div class="macro-editor__toolbar">
          <div class="mouse-field macro-name">
            <label for="macro-name">MACRO NAME</label>
            <input
              id="macro-name"
              type="text"
              :disabled="!allows(capabilities, 'macros', 1)"
              :value="selectedMacro.name"
              @change="updateMacro({ name: eventValue($event) })"
            />
          </div>
          <button
            class="mouse-button record-button"
            :class="{ 'is-recording': recording }"
            type="button"
            :disabled="!allows(capabilities, 'macros', 1) || !canRecord"
            @click="recording ? stopRecording() : startRecording()"
          >
            {{ recording ? '■ STOP · ESC' : '● RECORD KEYS' }}
          </button>
          <button
            class="mouse-button mouse-button--danger"
            type="button"
            :disabled="!allows(capabilities, 'macros', 2)"
            @click="deleteMacro"
          >
            DELETE
          </button>
        </div>

        <p v-if="recordingError" role="alert">{{ recordingError }}</p>
        <div class="repeat-row">
          <div class="mouse-field">
            <label for="repeat-mode">REPEAT MODE</label>
            <select
              id="repeat-mode"
              :disabled="!allows(capabilities, 'macros', 1)"
              :value="selectedMacro.repeatMode"
              @change="updateMacro({ repeatMode: eventValue($event) as MacroRepeatMode })"
            >
              <option v-for="mode in capabilities.macros.repeatModes" :key="mode" :value="mode">
                {{ mode.replace('-', ' ') }}
              </option>
            </select>
          </div>
          <div v-if="selectedMacro.repeatMode === 'count'" class="mouse-field">
            <label for="repeat-count">REPEAT COUNT</label>
            <input
              id="repeat-count"
              type="number"
              min="1"
              max="65535"
              :disabled="!allows(capabilities, 'macros', 1)"
              :value="selectedMacro.repeatCount"
              @change="updateMacro({ repeatCount: eventNumber($event) })"
            />
          </div>
        </div>

        <div v-if="selectedMacro.actions.length" class="macro-actions">
          <div
            v-for="(action, index) in selectedMacro.actions"
            :key="action.id"
            class="macro-action-row"
          >
            <span>{{ (index + 1).toString().padStart(2, '0') }}</span>
            <select
              class="mouse-select"
              :disabled="!allows(capabilities, 'macros', 1)"
              :value="action.type"
              @change="changeActionType(action, eventValue($event) as MacroActionType)"
            >
              <option v-if="action.type === 'device-action'" value="device-action">
                Device action (preserved)
              </option>
              <option v-for="type in actionTypes" :key="type" :value="type">
                {{ type.replace('-', ' ') }}
              </option>
            </select>
            <input
              class="mouse-input"
              :type="action.type === 'delay' || action.type === 'wheel' ? 'number' : 'text'"
              :disabled="!allows(capabilities, 'macros', 1) || action.type === 'device-action'"
              :value="action.value"
              @change="
                updateAction(action.id, {
                  value:
                    action.type === 'delay' || action.type === 'wheel'
                      ? eventNumber($event)
                      : eventValue($event),
                })
              "
            />
            <small v-if="action.delayBeforeMs !== undefined" style="grid-column: 2 / -1"
              >Pre-delay: {{ action.delayBeforeMs }} ms</small
            >
            <div class="macro-action-row__tools">
              <button
                type="button"
                :disabled="!allows(capabilities, 'macros', 1)"
                aria-label="Move action up"
                @click="moveAction(index, -1)"
              >
                ↑
              </button>
              <button
                type="button"
                :disabled="!allows(capabilities, 'macros', 1)"
                aria-label="Move action down"
                @click="moveAction(index, 1)"
              >
                ↓
              </button>
              <button
                type="button"
                :disabled="!allows(capabilities, 'macros', 1)"
                aria-label="Delete action"
                @click="removeAction(action.id)"
              >
                ×
              </button>
            </div>
          </div>
        </div>
        <div v-else class="mouse-empty">NO ACTIONS · RECORD KEYS OR ADD AN ACTION</div>

        <button
          class="mouse-button add-action"
          type="button"
          :disabled="
            !allows(capabilities, 'macros', 1) ||
            selectedMacro.actions.length >= capabilities.macros.maxActionsPerMacro
          "
          @click="addAction"
        >
          ＋ ADD ACTION
        </button>
      </section>

      <section v-else class="mouse-empty">CREATE A MACRO TO BEGIN</section>
    </div>
  </div>
</template>

<style scoped>
.macro-layout {
  display: grid;
  grid-template-columns: 250px minmax(0, 1fr);
  gap: 14px;
}

.macro-list {
  display: grid;
  gap: 7px;
  align-content: start;
}

.macro-list button {
  display: grid;
  gap: 5px;
  min-height: 76px;
  padding: 12px 14px;
  border: 1px solid var(--gx-border);
  border-radius: 8px;
  background: #0d0d0d;
  color: var(--gx-text-muted);
  text-align: left;
}

.macro-list button.is-active {
  border-color: #777;
  background: #181818;
  box-shadow: inset 2px 0 0 var(--gx-text-primary);
}

.macro-list span,
.macro-list small {
  font-family: var(--gx-font-mono);
  font-size: 0.57rem;
  letter-spacing: 0.08em;
}

.macro-list strong {
  color: var(--gx-text-primary);
  font-size: 0.78rem;
}

.macro-list .macro-list__add {
  place-items: center;
  min-height: 50px;
  border-style: dashed;
  text-align: center;
}

.macro-editor {
  display: grid;
  gap: 18px;
  align-content: start;
  min-width: 0;
  padding: 22px;
  border: 1px solid var(--gx-border);
  border-radius: var(--gx-radius-medium);
  background: #101010;
}

.macro-editor__toolbar,
.repeat-row {
  display: grid;
  grid-template-columns: minmax(180px, 1fr) auto auto;
  gap: 9px;
  align-items: end;
}

.repeat-row {
  grid-template-columns: minmax(180px, 280px) minmax(120px, 180px);
}

.record-button.is-recording {
  border-color: var(--gx-status-error);
  color: #ff8585;
}

.macro-actions {
  display: grid;
  gap: 6px;
  max-height: 420px;
  overflow-y: auto;
}

.macro-action-row {
  display: grid;
  grid-template-columns: 32px minmax(125px, 0.55fr) minmax(150px, 1fr) auto;
  gap: 7px;
  align-items: center;
  padding: 8px;
  border: 1px solid #292929;
  border-radius: 7px;
  background: #0a0a0a;
}

.macro-action-row > span {
  color: #646464;
  font-family: var(--gx-font-mono);
  font-size: 0.6rem;
  text-align: center;
}

.macro-action-row__tools {
  display: flex;
  gap: 3px;
}

.macro-action-row__tools button {
  width: 30px;
  height: 30px;
  border: 1px solid #303030;
  background: #101010;
  color: var(--gx-text-muted);
}

.macro-action-row__tools button:hover {
  border-color: #777;
  color: var(--gx-text-primary);
}

.add-action {
  width: 100%;
  border-style: dashed;
}

@media (max-width: 800px) {
  .macro-layout {
    grid-template-columns: 1fr;
  }

  .macro-list {
    grid-template-columns: repeat(auto-fit, minmax(160px, 1fr));
  }

  .macro-editor__toolbar {
    grid-template-columns: 1fr;
  }

  .macro-action-row {
    grid-template-columns: 28px 1fr;
  }

  .macro-action-row__tools {
    grid-column: 2;
  }
}
</style>
