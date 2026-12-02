<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue';
import { sdk8313MouseControls, sdkLegacyMouseControls, sdkMousePreset } from '@gx-gaming/gx-mouse';
import {
  defaultConnectionSettings,
  validateConnectionSettings,
  type ConnectionSettings,
} from '../app/driver';
import type { MouseButtonId } from '@gx-gaming/mouse-model';
const props = defineProps<{
  supported: boolean;
  busy: boolean;
  error: string;
  settings: ConnectionSettings;
}>();
const emit = defineEmits<{
  close: [];
  connect: [settings: ConnectionSettings];
  save: [settings: ConnectionSettings];
}>();
const dialog = ref<HTMLDialogElement>();
const validationError = ref('');
const hex = (value: number) => value.toString(16).toUpperCase().padStart(4, '0');
const form = reactive({
  vendorId: hex(props.settings.vendorId),
  productId: hex(props.settings.productId),
  usagePage: hex(props.settings.usagePage),
  usage: hex(props.settings.usage),
  controls: { ...props.settings.controls },
});
const layoutPresets = {
  gpio: sdkMousePreset.controls,
  legacy: sdkLegacyMouseControls,
  '8313': sdk8313MouseControls,
};
const selectedPreset = ref(
  Object.entries(layoutPresets).find(([, controls]) =>
    Object.keys(controls).every(
      (key) => controls[key as MouseButtonId] === form.controls[key as MouseButtonId],
    ),
  )?.[0] ?? 'custom',
);
const fields = [
  { key: 'vendorId', label: 'Vendor ID (hex)' },
  { key: 'productId', label: 'Product ID (hex)' },
  { key: 'usagePage', label: 'Usage page (hex)' },
  { key: 'usage', label: 'Usage (hex)' },
] as const;
const buttons: { key: MouseButtonId; label: string }[] = [
  { key: 'left', label: 'Left control' },
  { key: 'right', label: 'Right control' },
  { key: 'middle', label: 'Middle control' },
  { key: 'back', label: 'Back control' },
  { key: 'forward', label: 'Forward control' },
];
function readSettings() {
  const value = defaultConnectionSettings();
  for (const field of fields) {
    if (!/^(?:0x)?[0-9a-f]{1,4}$/i.test(form[field.key])) throw new Error(`Invalid ${field.label}`);
    value[field.key] = parseInt(form[field.key].replace(/^0x/i, ''), 16);
  }
  value.controls = { ...form.controls };
  return validateConnectionSettings(value);
}
function submit(connect: boolean) {
  validationError.value = '';
  try {
    const value = readSettings();
    if (connect) emit('connect', value);
    else emit('save', value);
  } catch (error) {
    validationError.value = error instanceof Error ? error.message : String(error);
  }
}
function preset(event: Event) {
  const value = (event.target as HTMLSelectElement).value;
  if (value === 'custom') return;
  form.controls = { ...layoutPresets[value as keyof typeof layoutPresets] };
}
onMounted(() => {
  if (dialog.value?.isConnected) dialog.value.showModal();
  else dialog.value?.setAttribute('open', '');
});
</script>

<template>
  <dialog
    ref="dialog"
    class="connection-dialog"
    aria-labelledby="connection-title"
    @cancel.prevent="!busy && emit('close')"
  >
    <form @submit.prevent="submit(true)">
      <header>
        <div>
          <small>DEVICE CONNECTION</small>
          <h2 id="connection-title">Connect your mouse</h2>
        </div>
        <button
          type="button"
          aria-label="Close connection settings"
          :disabled="busy"
          @click="emit('close')"
        >
          ×
        </button>
      </header>
      <p>
        Choose the USB identity and button layout for your model. Defaults follow the SDK mouse
        demo.
      </p>
      <div class="connection-fields">
        <label v-for="field in fields" :key="field.key"
          >{{ field.label
          }}<input
            v-model="form[field.key]"
            :aria-label="field.label"
            :disabled="busy"
            autocomplete="off"
            spellcheck="false"
        /></label>
      </div>
      <label class="connection-preset"
        >Button layout<select
          v-model="selectedPreset"
          aria-label="Button layout preset"
          :disabled="busy"
          @change="preset"
        >
          <option value="custom">Custom</option>
          <option value="gpio">GX8315B2 GPIO</option>
          <option value="legacy">GX8315B2 legacy / GX8312B3 LP</option>
          <option value="8313">GX8313A3</option>
        </select></label
      >
      <div class="control-fields">
        <label v-for="button in buttons" :key="button.key"
          >{{ button.label
          }}<input
            v-model.number="form.controls[button.key]"
            :aria-label="button.label"
            type="number"
            min="0"
            max="65535"
            step="1"
            :disabled="busy"
            @input="selectedPreset = 'custom'"
        /></label>
      </div>
      <p class="connection-hint">
        Mouse USB default: A700:1002 · Usage 00FF:0001. You can override every value for a custom
        model.
      </p>
      <p v-if="!supported" class="connection-error" role="status">
        WebHID is unavailable in this browser. You can still save connection settings and use the
        demo devices.
      </p>
      <p v-if="validationError || error" class="connection-error" role="alert">
        {{ validationError || error }}
      </p>
      <footer>
        <button type="button" :disabled="busy" @click="submit(false)">Save settings</button
        ><button type="submit" :disabled="busy || !supported">
          {{ busy ? 'Connecting…' : 'Choose USB device' }}
        </button>
      </footer>
    </form>
  </dialog>
</template>

<style scoped>
.connection-dialog {
  width: min(720px, calc(100% - 32px));
  max-height: calc(100dvh - 32px);
  padding: 28px;
  border: 1px solid var(--gx-border);
  border-radius: 16px;
  background: #101010;
  color: var(--gx-text-primary);
}
.connection-dialog::backdrop {
  background: rgb(0 0 0 / 78%);
}
header,
footer {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 16px;
}
header small {
  font-family: var(--gx-font-mono);
  color: var(--gx-text-muted);
  letter-spacing: 0.12em;
  font-size: 0.6rem;
}
h2 {
  margin: 8px 0 0;
  font-size: 1.7rem;
}
p {
  color: var(--gx-text-muted);
  font-size: 0.8rem;
  line-height: 1.65;
}
label {
  display: grid;
  gap: 8px;
  font-size: 0.7rem;
  color: var(--gx-text-muted);
}
.connection-fields {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 16px;
  margin: 24px 0;
}
.control-fields {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 10px;
  margin: 18px 0;
}
input,
select {
  min-width: 0;
  width: 100%;
  padding: 12px;
  border: 1px solid var(--gx-border);
  border-radius: 6px;
  background: #070707;
  color: white;
  font-family: var(--gx-font-mono);
}
button {
  padding: 12px 16px;
  border: 1px solid #777;
  border-radius: 6px;
  background: transparent;
  color: white;
  cursor: pointer;
}
button:disabled {
  opacity: 0.45;
  cursor: default;
}
footer {
  margin-top: 24px;
}
footer button:last-child {
  background: white;
  color: black;
  font-weight: 600;
}
.connection-error {
  color: #ff9999;
}
.connection-hint {
  font-size: 0.7rem;
}
@media (max-width: 580px) {
  .connection-dialog {
    padding: 20px;
  }
  .control-fields {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
</style>
