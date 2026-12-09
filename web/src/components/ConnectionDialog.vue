<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import type { DeviceChoice } from '../app/driver';

const props = defineProps<{
  supported: boolean;
  busy: boolean;
  error: string;
  sources: readonly DeviceChoice[];
  targets: readonly DeviceChoice[];
}>();
const emit = defineEmits<{
  close: [];
  pair: [];
  source: [id: string];
  target: [uid: string];
}>();
const dialog = ref<HTMLDialogElement>();
const choosingTarget = computed(() => props.targets.length > 0);
const choices = computed(() => (choosingTarget.value ? props.targets : props.sources));

onMounted(() => {
  if (dialog.value?.isConnected && typeof dialog.value.showModal === 'function')
    dialog.value.showModal();
  else dialog.value?.setAttribute('open', '');
});
</script>

<template>
  <dialog
    ref="dialog"
    class="connection-dialog"
    aria-labelledby="connection-title"
    aria-describedby="connection-description"
    @cancel.prevent="!busy && emit('close')"
  >
    <header>
      <h2 id="connection-title">{{ choosingTarget ? '选择接收器中的鼠标' : '连接 GX 设备' }}</h2>
      <button type="button" class="close" aria-label="关闭" :disabled="busy" @click="emit('close')">
        ×
      </button>
    </header>
    <p id="connection-description">
      {{
        !supported
          ? '当前浏览器无法连接设备。请在桌面版 Chrome 或 Edge 中通过 HTTPS 或 localhost 打开此页面。'
          : choosingTarget
            ? '选择要配置的鼠标。'
            : sources.length
              ? '选择要连接的设备。'
              : '尚未发现已授权的设备。首次连接时，请在浏览器中选择设备。'
      }}
    </p>
    <ul
      v-if="choices.length"
      class="choices"
      :aria-label="choosingTarget ? '在线鼠标' : '可用设备'"
    >
      <li v-for="choice in choices" :key="choice.id">
        <button
          class="choice"
          type="button"
          :disabled="busy || !supported"
          @click="choosingTarget ? emit('target', choice.id) : emit('source', choice.id)"
        >
          <span class="label"
            ><strong>{{ choice.name }}</strong
            ><small v-if="choice.detail">{{ choice.detail }}</small></span
          >
          <span class="arrow" aria-hidden="true">→</span>
        </button>
      </li>
    </ul>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <p v-if="busy" role="status" class="working">正在连接…</p>
    <footer v-if="supported && !choosingTarget">
      <button type="button" class="pair" :disabled="busy" @click="emit('pair')">选择新设备</button>
    </footer>
  </dialog>
</template>

<style scoped>
.connection-dialog {
  width: min(420px, calc(100% - 32px));
  max-height: calc(100dvh - 40px);
  padding: clamp(22px, 4vw, 32px);
  border: 1px solid var(--gx-border);
  border-radius: 16px;
  background: #101313;
  color: var(--gx-text-primary);
  box-shadow: 0 20px 80px #0008;
}
.connection-dialog::backdrop {
  background: rgb(0 0 0 / 76%);
}
header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
}
h2 {
  margin: 0;
  font-size: 1.45rem;
}
p {
  margin: 16px 0;
  font-size: 0.85rem;
  line-height: 1.65;
  color: var(--gx-text-muted);
}
button {
  cursor: pointer;
  color: inherit;
  font: inherit;
}
button:disabled {
  opacity: 0.48;
  cursor: default;
}
button:focus-visible {
  outline: 2px solid #80e9ce;
  outline-offset: 3px;
}
.close {
  align-self: flex-start;
  flex: none;
  width: 34px;
  height: 34px;
  border-radius: 50%;
  border: 1px solid var(--gx-border);
  background: transparent;
  font-size: 1.3rem;
}
.choices {
  display: grid;
  gap: 6px;
  list-style: none;
  margin: 20px 0;
  padding: 0;
}
.choice {
  width: 100%;
  padding: 13px 15px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  text-align: start;
  border: 1px solid var(--gx-border);
  border-radius: 9px;
  background: #191e1d;
}
.choice:enabled:hover {
  border-color: #5f9186;
}
.label {
  display: grid;
  min-width: 0;
  gap: 3px;
  overflow-wrap: anywhere;
}
.label small {
  color: var(--gx-text-muted);
}
.arrow {
  color: #80e9ce;
}
footer {
  display: flex;
  justify-content: flex-end;
  margin-top: 22px;
}
.pair {
  padding: 10px 17px;
  border: 0;
  border-radius: 7px;
  background: #d8f6eb;
  color: #10241d;
  font-weight: 650;
}
.error {
  color: #ffafaa;
}
.working {
  color: #9fe9d4;
}
</style>
