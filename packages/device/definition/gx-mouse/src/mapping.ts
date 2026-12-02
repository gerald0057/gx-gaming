import {
  MacroActionCodec,
  Reader,
  Writer,
  type GxAction,
  type GxLighting,
  type GxMacroAction,
} from '@gx-gaming/gx-protocol';
import type {
  MouseButtonBinding,
  MouseButtonId,
  MouseLightingSettings,
  MouseMacro,
  MouseMacroAction,
} from '@gx-gaming/mouse-model';

export type MouseControls = Readonly<Record<MouseButtonId, number>>;
export const sdkMousePreset = {
  vendorId: 0xa700,
  productId: 0x1002,
  usagePage: 0x00ff,
  usage: 1,
  controls: { left: 0, right: 1, middle: 2, back: 3, forward: 4 } satisfies MouseControls,
};
export const sdkLegacyMouseControls: MouseControls = {
  left: 0,
  right: 1,
  middle: 3,
  back: 5,
  forward: 2,
};
export const sdk8313MouseControls: MouseControls = {
  left: 0,
  right: 1,
  middle: 4,
  back: 2,
  forward: 3,
};
export function numericId(value: string, prefix: 'profile' | 'macro'): number {
  const match = new RegExp(`^${prefix}-(\\d+)$`).exec(value);
  const id = match ? Number(match[1]) : NaN;
  if (
    !Number.isInteger(id) ||
    String(id) !== match?.[1] ||
    id < (prefix === 'profile' ? 1 : 0) ||
    id > 65535
  )
    throw new Error(`Invalid ${prefix} ID: ${value}`);
  return id;
}
const keyCodes: Record<string, number> = {
  Enter: 0x28,
  Escape: 0x29,
  Backspace: 0x2a,
  Tab: 0x2b,
  Space: 0x2c,
  Minus: 0x2d,
  Equal: 0x2e,
  BracketLeft: 0x2f,
  BracketRight: 0x30,
  Backslash: 0x31,
  Semicolon: 0x33,
  Quote: 0x34,
  Backquote: 0x35,
  Comma: 0x36,
  Period: 0x37,
  Slash: 0x38,
  CapsLock: 0x39,
  Insert: 0x49,
  Home: 0x4a,
  PageUp: 0x4b,
  Delete: 0x4c,
  End: 0x4d,
  PageDown: 0x4e,
  ArrowRight: 0x4f,
  ArrowLeft: 0x50,
  ArrowDown: 0x51,
  ArrowUp: 0x52,
  ControlLeft: 0xe0,
  ShiftLeft: 0xe1,
  AltLeft: 0xe2,
  MetaLeft: 0xe3,
  ControlRight: 0xe4,
  ShiftRight: 0xe5,
  AltRight: 0xe6,
  MetaRight: 0xe7,
};
for (let i = 0; i < 26; i++) keyCodes[`Key${String.fromCharCode(65 + i)}`] = 4 + i;
for (let i = 1; i <= 9; i++) keyCodes[`Digit${i}`] = 0x1d + i;
keyCodes.Digit0 = 0x27;
for (let i = 1; i <= 12; i++) keyCodes[`F${i}`] = 0x39 + i;
export function keyUsage(value: string): number {
  if (keyCodes[value] !== undefined) return 0x00070000 + keyCodes[value]!;
  const raw = /^HID:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/i.exec(value);
  if (!raw) throw new Error(`Unsupported keyboard code: ${value}`);
  return Number.parseInt(raw[1]!, 16) * 65536 + Number.parseInt(raw[2]!, 16);
}
function usageKey(value: number): string {
  if (value >>> 16 === 7) {
    const found = Object.entries(keyCodes).find(([, usage]) => usage === (value & 65535));
    if (found) return found[0];
  }
  return `HID:${(value >>> 16).toString(16)}:${(value & 65535).toString(16)}`;
}
const buttons = ['left', 'right', 'middle', 'back', 'forward'] as const;
const clicks = ['primary-click', 'secondary-click', 'middle-click', 'back', 'forward'] as const;
const media = {
  'media-play-pause': 0xcd,
  'media-volume-up': 0xe9,
  'media-volume-down': 0xea,
} as const;
export function bindingToWire(binding: MouseButtonBinding): GxAction {
  const action: GxAction = { kind: 0, arg0: 0, arg1: 0, arg2: 0 };
  const click = clicks.indexOf(binding.action as (typeof clicks)[number]);
  if (click >= 0) return { ...action, kind: 1, arg0: 1 << click };
  if (binding.action in media)
    return { ...action, kind: 2, arg0: 0x000c0000 + media[binding.action as keyof typeof media] };
  switch (binding.action) {
    case 'disabled':
      return action;
    case 'keyboard': {
      const parts = (binding.value ?? '').split('+');
      const key = parts.pop()!;
      let modifier = 0;
      for (const part of parts) {
        const mask = ({ Ctrl: 1, Shift: 2, Alt: 4, Meta: 8 } as Record<string, number>)[part];
        if (!mask) throw new Error(`Unknown modifier ${part}`);
        modifier |= mask;
      }
      return { ...action, kind: 2, arg0: keyUsage(key), arg1: modifier };
    }
    case 'cpi-cycle':
      return { ...action, kind: 4 };
    case 'cpi-up':
      return { ...action, kind: 4, arg0: 1 };
    case 'cpi-down':
      return { ...action, kind: 4, arg0: 2 };
    case 'profile-cycle':
      return { ...action, kind: 5 };
    case 'macro':
      return { ...action, kind: 6, arg0: numericId(binding.value ?? '', 'macro') };
    case 'cpi-clutch':
      return { ...action, kind: 8, arg0: Number(binding.value ?? '400') };
    case 'lighting-toggle':
      return { ...action, kind: 10 };
    case 'device-action':
      if (binding.deviceAction) return { ...binding.deviceAction };
      break;
  }
  throw new Error('Unrepresentable mouse binding');
}
export function bindingFromWire(buttonId: MouseButtonId, raw: GxAction): MouseButtonBinding {
  const base = { buttonId };
  if (raw.arg2 === 0) {
    if (raw.kind === 1 && raw.arg1 === 0) {
      const index = [1, 2, 4, 8, 16].indexOf(raw.arg0);
      if (index >= 0) return { ...base, action: clicks[index]! };
    }
    if (raw.kind === 2 && raw.arg1 <= 15) {
      const action = Object.entries(media).find(
        ([, usage]) => raw.arg0 === 0x000c0000 + usage,
      )?.[0] as keyof typeof media | undefined;
      if (action && !raw.arg1) return { ...base, action };
      const modifiers = ['Ctrl', 'Shift', 'Alt', 'Meta'].filter((_, i) => raw.arg1 & (1 << i));
      return { ...base, action: 'keyboard', value: [...modifiers, usageKey(raw.arg0)].join('+') };
    }
    if (raw.kind === 4 && raw.arg0 <= 2 && raw.arg1 === 0)
      return { ...base, action: (['cpi-cycle', 'cpi-up', 'cpi-down'] as const)[raw.arg0]! };
    if (raw.kind === 6 && raw.arg1 === 0)
      return { ...base, action: 'macro', value: `macro-${raw.arg0}` };
    if (raw.kind === 8 && raw.arg1 === 0)
      return { ...base, action: 'cpi-clutch', value: String(raw.arg0) };
    if (!raw.arg0 && !raw.arg1) {
      if (raw.kind === 0) return { ...base, action: 'disabled' };
      if (raw.kind === 5) return { ...base, action: 'profile-cycle' };
      if (raw.kind === 10) return { ...base, action: 'lighting-toggle' };
    }
  }
  return { ...base, action: 'device-action', deviceAction: { ...raw } };
}
export function macroToWire(macro: MouseMacro): Uint8Array {
  const w = new Writer(macro.actions.length * 12);
  for (const action of macro.actions) {
    let raw: GxMacroAction = { delayMs: action.delayBeforeMs ?? 0, opcode: 6, arg0: 0, arg1: 0 };
    if (action.type === 'device-action' && action.deviceAction) raw = { ...action.deviceAction };
    else if (action.type === 'delay') raw.delayMs = Number(action.value);
    else if (action.type === 'wheel') {
      raw.opcode = 5;
      const n = Number(action.value);
      if (!Number.isInteger(n) || n < -2147483648 || n > 2147483647)
        throw new Error('Invalid wheel action');
      raw.arg0 = n >>> 0;
    } else if (action.type.startsWith('key-')) {
      raw.opcode = action.type === 'key-down' ? 1 : 2;
      raw.arg0 = keyUsage(String(action.value));
    } else {
      const index = buttons.indexOf(action.value as MouseButtonId);
      if (index < 0) throw new Error('Unknown macro mouse button');
      raw.opcode = action.type === 'mouse-down' ? 3 : 4;
      raw.arg0 = 1 << index;
    }
    MacroActionCodec.write(w, raw);
  }
  return w.value();
}
export function macroFromWire(data: Uint8Array): MouseMacroAction[] {
  if (data.length % 12) throw new Error('Incomplete macro actions');
  const r = new Reader(data);
  const actions: MouseMacroAction[] = [];
  for (let i = 0; i < data.length / 12; i++) {
    const raw = MacroActionCodec.read(r),
      id = `action-${i}`;
    const before = raw.delayMs ? { delayBeforeMs: raw.delayMs } : {};
    if ((raw.opcode === 1 || raw.opcode === 2) && raw.arg1 === 0)
      actions.push({
        id,
        type: raw.opcode === 1 ? 'key-down' : 'key-up',
        value: usageKey(raw.arg0),
        ...before,
      });
    else if (
      (raw.opcode === 3 || raw.opcode === 4) &&
      raw.arg1 === 0 &&
      [1, 2, 4, 8, 16].includes(raw.arg0)
    )
      actions.push({
        id,
        type: raw.opcode === 3 ? 'mouse-down' : 'mouse-up',
        value: buttons[[1, 2, 4, 8, 16].indexOf(raw.arg0)]!,
        ...before,
      });
    else if (raw.opcode === 5 && raw.arg1 === 0)
      actions.push({ id, type: 'wheel', value: raw.arg0 | 0, ...before });
    else if (raw.opcode === 6 && raw.arg0 === 0 && raw.arg1 === 0)
      actions.push({ id, type: 'delay', value: raw.delayMs });
    else actions.push({ id, type: 'device-action', value: 'Device action', deviceAction: raw });
  }
  return actions;
}
const effects = ['off', 'static', 'breathing', 'spectrum', 'reactive'] as const;
export function lightingFromWire(raw: GxLighting): MouseLightingSettings {
  return {
    enabled: raw.enabled,
    effect: effects[raw.effect]!,
    color: `#${[raw.red, raw.green, raw.blue].map((v) => v.toString(16).padStart(2, '0')).join('')}`,
    brightness: raw.brightness,
    speed: raw.speed,
    idleTimeoutMinutes: raw.idleSeconds / 60,
    profileLinked: true,
  };
}
export function lightingToWire(value: MouseLightingSettings): GxLighting {
  return {
    enabled: value.enabled,
    effect: effects.indexOf(value.effect),
    red: parseInt(value.color.slice(1, 3), 16),
    green: parseInt(value.color.slice(3, 5), 16),
    blue: parseInt(value.color.slice(5, 7), 16),
    brightness: value.brightness,
    speed: value.speed,
    idleSeconds: Math.round(value.idleTimeoutMinutes * 60),
  };
}
export const repeatModes = ['once', 'count', 'while-pressed', 'toggle'] as const;
export const feature = (mask: number, bit: number) => Boolean(mask & (1 << bit));
