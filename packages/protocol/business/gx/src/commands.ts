import {
  Reader,
  Writer,
  bool,
  bytes,
  empty,
  fixedBytes,
  integer,
  list,
  name,
  reserved,
  struct,
  u8,
  u16,
  u32,
  uint,
  type Codec,
  type ValueOf,
} from './binary.js';
import { Flag, encodeFrame, type GxFrame } from './frame.js';

export const Command = {
  GET_INFO: 0x01,
  GET_CAPS: 0x02,
  GET_STATE: 0x03,
  LIST_TARGETS: 0x04,
  GET_PROTOCOL_VERSION: 0x05,
  SYNC_FLASH: 0x10,
  LIST_PROFILES: 0x20,
  GET_PROFILE: 0x21,
  CREATE_PROFILE: 0x22,
  RENAME_PROFILE: 0x23,
  DELETE_PROFILE: 0x24,
  SELECT_PROFILE: 0x25,
  RESET_DEFAULTS: 0x26,
  GET_RATE: 0x30,
  SET_RATE: 0x31,
  GET_CPI_STATE: 0x32,
  SET_CPI_STATE: 0x33,
  GET_CPI_STAGE: 0x34,
  SET_CPI_STAGE: 0x35,
  GET_BUTTON: 0x36,
  SET_BUTTON: 0x37,
  GET_MACRO_INFO: 0x40,
  MACRO_BEGIN: 0x41,
  MACRO_DATA: 0x42,
  MACRO_END: 0x43,
  MACRO_READ: 0x44,
  MACRO_DELETE: 0x45,
  MACRO_ABORT: 0x46,
  GET_LIGHTING: 0x50,
  SET_LIGHTING: 0x51,
  GET_SENSOR: 0x52,
  SET_SENSOR: 0x53,
  GET_POWER: 0x54,
  SET_POWER: 0x55,
  GET_LAYER: 0x60,
  SET_LAYER: 0x61,
  GET_KEY: 0x62,
  SET_KEY: 0x63,
  GET_TRIGGER: 0x64,
  SET_TRIGGER: 0x65,
  CONFIG_CHANGED: 0x80,
  BATTERY_CHANGED: 0x81,
  TARGETS_CHANGED: 0x82,
} as const;
const profile = uint(2, 1),
  source = uint(1, 0, 1),
  id = u16;
export const DeviceInfoCodec = struct({
  uid: fixedBytes(16),
  firmwareVersion: u32,
  hardwareVersion: u16,
  kind: uint(1, 1, 3),
  previewSupported: bool,
  featureMask: u32,
});
export const DeviceStateCodec = struct({
  state: uint(1, 0, 3),
  dirty: bool,
  activeProfile: u16,
  storedActiveProfile: u16,
});
const targetCodec = struct({
  target: uint(1, 0, 254),
  kind: uint(1, 1, 3),
  online: bool,
  uid: fixedBytes(16),
});
const stage = struct({ index: u8, enabled: bool, x: u32, y: u32 });
export interface GxAction {
  kind: number;
  arg0: number;
  arg1: number;
  arg2: number;
}
export const ActionCodec: Codec<GxAction> = {
  read(r) {
    const kind = integer(r.uint(1), 0, 13);
    r.zero(3);
    return { kind, arg0: r.uint(4), arg1: r.uint(4), arg2: r.uint(4) };
  },
  write(w, v) {
    w.uint(integer(v.kind, 0, 13), 1);
    w.zero(3);
    w.uint(v.arg0, 4);
    w.uint(v.arg1, 4);
    w.uint(v.arg2, 4);
  },
};
export const LightingCodec = struct({
  enabled: bool,
  effect: uint(1, 0, 4),
  red: u8,
  green: u8,
  blue: u8,
  brightness: uint(1, 0, 100),
  speed: u16,
  idleSeconds: u16,
});
export const SensorCodec = reserved(
  struct({ lodUm: u16, flags: uint(2, 0, 7), debounceMs: u16 }),
  2,
);
export const PowerCodec = struct({
  idleSeconds: u32,
  sleepSeconds: u32,
  wakeSources: u32,
  ledOffSeconds: u32,
});
const trigger = reserved(struct({ actuationUm: u16, rapidTriggerUm: u16, enabled: bool }), 1);
export const MacroActionCodec: Codec<{
  delayMs: number;
  opcode: number;
  arg0: number;
  arg1: number;
}> = {
  read(r) {
    const delayMs = r.uint(2),
      opcode = integer(r.uint(1), 1, 6);
    r.zero(1);
    return { delayMs, opcode, arg0: r.uint(4), arg1: r.uint(4) };
  },
  write(w, v) {
    w.uint(v.delayMs, 2);
    w.uint(integer(v.opcode, 1, 6), 1);
    w.zero(1);
    w.uint(v.arg0, 4);
    w.uint(v.arg1, 4);
  },
};
const macroInfo = struct({ id, repeat: uint(1, 0, 3), repeatCount: u16, actionCount: u16, name });
const chunk = struct({ id, offset: u16, data: bytes(54) });
const profileName = struct({ profile, name });
const readProfile = struct({ source, profile });
const caps = {
  1: struct({
    cpiMin: u32,
    cpiMax: u32,
    cpiStep: u32,
    maxStages: u8,
    independentXY: bool,
    controlCount: u16,
    actionMask: u32,
    rates: list(u16, 18),
  }),
  2: struct({
    layers: u8,
    keyCount: u16,
    actionMask: u32,
    advancedMask: u16,
    travelMinUm: u16,
    travelMaxUm: u16,
    travelStepUm: u16,
  }),
  3: struct({ maxProfiles: u8, maxNameBytes: uint(1, 0, 32) }),
  4: struct({
    maxCount: u16,
    maxActions: u16,
    totalBytes: u32,
    repeatMask: u8,
    maxDelayMs: u16,
    opcodeMask: u16,
  }),
  5: struct({ zones: u8, effectMask: u32, speedMin: u16, speedMax: u16 }),
  6: struct({
    featureFlags: u32,
    lodValues: list(u16, 23),
    debounceMin: u16,
    debounceMax: u16,
    debounceStep: u16,
  }),
  7: struct({ wakeSources: u32, timeoutMaxSeconds: u32 }),
};
export type GxCapabilities = {
  [F in keyof typeof caps]: { feature: F } & ValueOf<(typeof caps)[F]>;
}[keyof typeof caps];
const capability: Codec<GxCapabilities> = {
  read(r) {
    const feature = integer(r.uint(1), 1, 7) as keyof typeof caps;
    return { feature, ...caps[feature].read(r) } as GxCapabilities;
  },
  write(w, v) {
    const feature = integer(v.feature, 1, 7) as keyof typeof caps;
    w.uint(feature, 1);
    (caps[feature] as Codec<unknown>).write(w, v);
  },
};
const pair = <A, R>(request: Codec<A>, response: Codec<R>) => ({ request, response });
const commands = {
  0x01: pair(empty, DeviceInfoCodec),
  0x02: pair(struct({ feature: uint(1, 1, 7) }), capability),
  0x03: pair(empty, DeviceStateCodec),
  0x04: pair(struct({ startIndex: u16 }), list(targetCodec, 3)),
  0x05: pair(empty, struct({ major: u8, minor: u8 })),
  0x10: pair(empty, empty),
  0x20: pair(struct({ source, startIndex: u16 }), list(profile, 29)),
  0x21: pair(readProfile, profileName),
  0x22: pair(profileName, empty),
  0x23: pair(profileName, empty),
  0x24: pair(struct({ profile }), empty),
  0x25: pair(struct({ profile }), empty),
  0x26: pair(struct({ profile: u16 }), empty),
  0x30: pair(readProfile, struct({ hz: u16 })),
  0x31: pair(struct({ profile, hz: u16 }), empty),
  0x32: pair(readProfile, struct({ count: u8, active: u8, linkXY: bool })),
  0x33: pair(struct({ profile, count: u8, active: u8, linkXY: bool }), empty),
  0x34: pair(struct({ source, profile, index: u8 }), stage),
  0x35: pair(struct({ profile, stage }), empty),
  0x36: pair(struct({ source, profile, control: u16 }), ActionCodec),
  0x37: pair(struct({ profile, control: u16, action: ActionCodec }), empty),
  0x40: pair(struct({ source, id }), macroInfo),
  0x41: pair(macroInfo, empty),
  0x42: pair(chunk, struct({ nextOffset: u16 })),
  0x43: pair(struct({ id }), empty),
  0x44: pair(struct({ source, id, offset: u16, dataLength: uint(1, 0, 54) }), chunk),
  0x45: pair(struct({ id }), empty),
  0x46: pair(struct({ id }), empty),
  0x50: pair(struct({ source, profile, zone: u8 }), LightingCodec),
  0x51: pair(struct({ profile, zone: u8, lighting: LightingCodec }), empty),
  0x52: pair(readProfile, SensorCodec),
  0x53: pair(struct({ profile, sensor: SensorCodec }), empty),
  0x54: pair(struct({ source }), PowerCodec),
  0x55: pair(PowerCodec, empty),
  0x60: pair(struct({ source, profile, layer: u8 }), struct({ name })),
  0x61: pair(struct({ profile, layer: u8, name }), empty),
  0x62: pair(struct({ source, profile, layer: u8, key: u16 }), ActionCodec),
  0x63: pair(struct({ profile, layer: u8, key: u16, action: ActionCodec }), empty),
  0x64: pair(struct({ source, profile, layer: u8, key: u16 }), trigger),
  0x65: pair(struct({ profile, layer: u8, key: u16, trigger }), empty),
};
export type GxCommand = keyof typeof commands;
export type GxRequest<C extends GxCommand> = ValueOf<(typeof commands)[C]['request']>;
export type GxResponse<C extends GxCommand> = ValueOf<(typeof commands)[C]['response']>;
export type GxDeviceInfo = ValueOf<typeof DeviceInfoCodec>;
export type GxDeviceState = ValueOf<typeof DeviceStateCodec>;
export type GxLighting = ValueOf<typeof LightingCodec>;
export type GxSensor = ValueOf<typeof SensorCodec>;
export type GxPower = ValueOf<typeof PowerCodec>;
export type GxMacroInfo = ValueOf<typeof macroInfo>;
export type GxMacroAction = ValueOf<typeof MacroActionCodec>;
export type GxStage = ValueOf<typeof stage>;
export function commandCodec<C extends GxCommand>(
  command: C,
): { request: Codec<GxRequest<C>>; response: Codec<GxResponse<C>> } {
  const codec = commands[command];
  if (!codec) throw new Error(`Unknown configuration command ${command}`);
  return codec as { request: Codec<GxRequest<C>>; response: Codec<GxResponse<C>> };
}
export class GxDeviceError extends Error {
  constructor(
    readonly code: number,
    readonly command?: number,
  ) {
    const names = [
      'OK',
      'BUSY',
      'BAD_COMMAND',
      'BAD_PARAMETER',
      'UNSUPPORTED',
      'APPLY_FAILED',
      'FLASH_FAILED',
      'BAD_STATE',
      'NOT_FOUND',
      'NO_SPACE',
    ];
    super(`Device ${names[code] ?? `error ${code}`}`);
    this.name = 'GxDeviceError';
  }
}
const previewCommands = new Set<number>([
  0x22, 0x23, 0x24, 0x25, 0x26, 0x31, 0x33, 0x35, 0x37, 0x43, 0x45, 0x51, 0x53, 0x55, 0x61, 0x63,
  0x65,
]);
function validatePreview(command: number, preview: boolean) {
  if (preview && !previewCommands.has(command))
    throw new Error('PREVIEW is invalid for this command');
}
export type DecodedGxRequest = {
  [C in GxCommand]: { command: C; target: number; args: GxRequest<C> };
}[GxCommand];
export function encodeRequest<C extends GxCommand>(
  command: C,
  seq: number,
  target: number,
  args: GxRequest<C>,
  preview = false,
): Uint8Array {
  validatePreview(command, preview);
  const w = new Writer();
  w.uint(integer(target, 0, 254), 1);
  commandCodec(command).request.write(w, args);
  return encodeFrame({
    command,
    seq,
    flags: Flag.REQ | (preview ? Flag.PREVIEW : 0),
    payload: w.value(),
  });
}
export function decodeRequest(frame: GxFrame): DecodedGxRequest {
  if ((frame.flags & 7) !== Flag.REQ) throw new Error('Expected request');
  const command = frame.command as GxCommand;
  validatePreview(command, Boolean(frame.flags & Flag.PREVIEW));
  const r = new Reader(frame.payload);
  const target = integer(r.uint(1), 0, 254);
  const args = commandCodec(command).request.read(r);
  r.finish();
  return { target, command, args } as DecodedGxRequest;
}
export function encodeResponse<C extends GxCommand>(
  command: C,
  seq: number,
  value: GxResponse<C>,
  errorCode = 0,
  preview = false,
): Uint8Array {
  const w = new Writer();
  w.uint(integer(errorCode, 0, 9), 1);
  if (!errorCode) commandCodec(command).response.write(w, value);
  return encodeFrame({
    command,
    seq,
    flags: Flag.RESP | (preview ? Flag.PREVIEW : 0),
    payload: w.value(),
  });
}
export function decodeResponse<C extends GxCommand>(
  command: C,
  payload: Uint8Array,
): GxResponse<C> {
  const r = new Reader(payload),
    code = integer(r.uint(1), 0, 9);
  if (code) {
    r.finish();
    throw new GxDeviceError(code, command);
  }
  const value = commandCodec(command).response.read(r);
  r.finish();
  return value;
}
const notificationCodecs = {
  0x80: DeviceStateCodec,
  0x81: struct({ percent: u8, charge: uint(1, 0, 3) }),
  0x82: empty,
};
export type GxNotification = {
  [C in keyof typeof notificationCodecs]: {
    command: C;
    target: number;
    data: ValueOf<(typeof notificationCodecs)[C]>;
  };
}[keyof typeof notificationCodecs];
export function decodeNotification(frame: GxFrame): GxNotification {
  if ((frame.flags & 7) !== Flag.NOTIFY) throw new Error('Expected notification');
  const codec = notificationCodecs[frame.command as keyof typeof notificationCodecs];
  if (!codec) throw new Error('Unknown configuration notification');
  const r = new Reader(frame.payload),
    target = integer(r.uint(1), 0, 254);
  const data = codec.read(r);
  r.finish();
  return { command: frame.command, target, data } as GxNotification;
}
export function encodeNotification(value: GxNotification): Uint8Array {
  const w = new Writer();
  w.uint(integer(value.target, 0, 254), 1);
  (notificationCodecs[value.command] as Codec<unknown>).write(w, value.data);
  return encodeFrame({ command: value.command, seq: 0, flags: Flag.NOTIFY, payload: w.value() });
}
