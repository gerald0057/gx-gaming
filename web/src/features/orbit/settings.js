import './settings.css';
import { DETAIL_BREATH_MS } from './lighting.js';

const lightDefaults = {
  mode: 'breathing',
  brightness: 0.8,
  color: '#64e6c5',
  periodMs: DETAIL_BREATH_MS,
};
const effects = { steady: '常亮', breathing: '呼吸', off: '关闭' };

// GX-M1 capabilities and defaults from the reference mouse definition.
const dpiRange = { min: 100, max: 32000, step: 50 };
export const commonDpi = [400, 800, 1600, 3200, 6400];
export const buttons = {
  left: '左键',
  right: '右键',
  middle: '滚轮中键',
  back: '后侧键',
  forward: '前侧键',
};
export const actions = {
  'primary-click': '左键单击',
  'secondary-click': '右键单击',
  'middle-click': '中键单击',
  back: '后退',
  forward: '前进',
  'cpi-cycle': '切换 DPI 档位',
  'media-play-pause': '播放 / 暂停',
  'media-volume-up': '增大音量',
  'media-volume-down': '减小音量',
  'lighting-toggle': '开关灯光',
  disabled: '禁用',
};
const standardBindings = {
  left: 'primary-click',
  right: 'secondary-click',
  middle: 'middle-click',
  back: 'back',
  forward: 'forward',
};

// The keyboard is the ANSI 87-key model. Its assignments execute inside the test
// area, without replacing any browser or operating-system keyboard bindings.
export const keys = {
  Escape: 'Esc',
  ...Object.fromEntries(Array.from({ length: 12 }, (_, i) => [`F${i + 1}`, `F${i + 1}`])),
  PrintScreen: 'Print Screen',
  ScrollLock: 'Scroll Lock',
  Pause: 'Pause',
  Backquote: '`',
  ...Object.fromEntries([...'1234567890'].map((n) => ['Digit' + n, n])),
  Minus: '−',
  Equal: '=',
  Backspace: 'Backspace',
  Insert: 'Insert',
  Home: 'Home',
  PageUp: 'Page Up',
  Tab: 'Tab',
  ...Object.fromEntries([...'QWERTYUIOP'].map((k) => ['Key' + k, k])),
  BracketLeft: '[',
  BracketRight: ']',
  Backslash: '\\',
  Delete: 'Delete',
  End: 'End',
  PageDown: 'Page Down',
  CapsLock: 'Caps Lock',
  ...Object.fromEntries([...'ASDFGHJKL'].map((k) => ['Key' + k, k])),
  Semicolon: ';',
  Quote: "'",
  Enter: 'Enter',
  ShiftLeft: '左 Shift',
  ...Object.fromEntries([...'ZXCVBNM'].map((k) => ['Key' + k, k])),
  Comma: ',',
  Period: '.',
  Slash: '/',
  ShiftRight: '右 Shift',
  ArrowUp: '↑',
  ControlLeft: '左 Ctrl',
  MetaLeft: '左 Win',
  AltLeft: '左 Alt',
  Space: '空格',
  AltRight: '右 Alt',
  MetaRight: '右 Win',
  ContextMenu: '菜单键',
  ControlRight: '右 Ctrl',
  ArrowLeft: '←',
  ArrowDown: '↓',
  ArrowRight: '→',
};

export const storageKey = (id) => 'gx.orbit.settings.v1:' + id;
const inRange = (value, min, max) => Math.min(max, Math.max(min, value));
const validDpi = (value) =>
  inRange(Math.round(value / dpiRange.step) * dpiRange.step, dpiRange.min, dpiRange.max);
const isColor = (value) => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);

export function readState(device) {
  let saved;
  try {
    saved = JSON.parse(localStorage.getItem(storageKey(device.id)));
  } catch {
    // Blocked storage and data from older drafts both fall back to a fresh preview.
  }
  const light = { ...lightDefaults };
  if (Object.hasOwn(effects, saved?.light?.mode)) light.mode = saved.light.mode;
  if (Number.isFinite(saved?.light?.brightness))
    light.brightness = inRange(saved.light.brightness, 0, 1);
  if (isColor(saved?.light?.color)) light.color = saved.light.color;
  if (Number.isFinite(saved?.light?.periodMs))
    light.periodMs = inRange(Math.round(saved.light.periodMs / 100) * 100, 500, 6000);
  const mouse = device.id === 'gx-mouse';
  const bindings = mouse ? { ...standardBindings } : {};
  for (const [code, value] of Object.entries(saved?.bindings ?? {})) {
    if (Object.hasOwn(mouse ? buttons : keys, code) && Object.hasOwn(mouse ? actions : keys, value))
      bindings[code] = value;
  }
  return { light, bindings, dpi: Number.isFinite(saved?.dpi) ? validDpi(saved.dpi) : 1600 };
}
