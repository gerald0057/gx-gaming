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
  GET_BATTERY: 0x06,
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
} as const;
const profile = uint(2, 1),
  id = u16;
export const DeviceInfoCodec = struct({
  uid: fixedBytes(16),
  firmwareVersion: u32,
  hardwareVersion: u16,
  kind: uint(1, 1, 3),
  featureMask: u32,
});
export const DeviceStateCodec = struct({ activeProfile: u16 });
const targetCodec = struct({
  target: uint(1, 0, 254),
  kind: uint(1, 1, 3),
  online: bool,
  uid: fixedBytes(16),
});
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
export const SensorCodec = struct({ lodUm: u16, flags: uint(2, 0, 7), debounceMs: u16 });
function checked<T>(codec: Codec<T>, validate: (value: T) => void): Codec<T> {
  return {
    read(r) {
      const value = codec.read(r);
      validate(value);
      return value;
    },
    write(w, value) {
      validate(value);
      codec.write(w, value);
    },
  };
}
function writeMask(mask: number, allowed: number) {
  integer(mask, 1, 0xffffffff);
  if ((mask & ~allowed) !== 0) throw new Error('Invalid write mask');
}
const setLighting = checked(
  struct({ profile, zone: u8, writeMask: u32, lighting: LightingCodec }),
  (v) => {
    writeMask(v.writeMask, 0x7e);
    const l = v.lighting;
    for (const [bit, value] of [
      [2, Number(l.enabled)],
      [4, l.effect],
      [8, l.red | l.green | l.blue],
      [16, l.brightness],
      [32, l.speed],
      [64, l.idleSeconds],
    ])
      if (!(v.writeMask & bit!) && value) throw new Error('Unselected lighting field must be zero');
  },
);
const setSensor = checked(struct({ profile, writeMask: u32, sensor: SensorCodec }), (v) => {
  writeMask(v.writeMask, 0x3e);
  const s = v.sensor;
  if (
    (!(v.writeMask & 2) && s.lodUm) ||
    (!(v.writeMask & 32) && s.debounceMs) ||
    s.flags & ~((v.writeMask >> 2) & 7)
  )
    throw new Error('Unselected sensor field must be zero');
});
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
const readProfile = struct({ profile });
const caps = {
  0: empty,
  1: struct({ rates: list(u16, 26) }),
  2: struct({ values: list(u32, 13) }),
  3: struct({ maxProfiles: u8, maxNameBytes: uint(1, 0, 32) }),
  4: struct({ controlCount: u16, actionMask: u32 }),
  5: struct({
    maxCount: u16,
    maxActions: u16,
    totalBytes: u32,
    repeatMask: u8,
    maxDelayMs: u16,
    opcodeMask: u16,
  }),
  6: struct({ zones: u8, effectMask: u32, speedMin: u16, speedMax: u16 }),
  7: struct({ lodValues: list(u16, 23), debounceMin: u16, debounceMax: u16, debounceStep: u16 }),
};
export type GxCapabilities = {
  [F in keyof typeof caps]: { feature: F; subMask: number } & (F extends 0
    ? object
    : ValueOf<(typeof caps)[F]>);
}[keyof typeof caps];
const capability: Codec<GxCapabilities> = {
  read(r) {
    const feature = integer(r.uint(1), 0, 7) as keyof typeof caps;
    return { feature, subMask: r.uint(4), ...caps[feature].read(r) } as GxCapabilities;
  },
  write(w, v) {
    const feature = integer(v.feature, 0, 7) as keyof typeof caps;
    w.uint(feature, 1);
    w.uint(v.subMask, 4);
    (caps[feature] as Codec<unknown>).write(w, v);
  },
};
const pair = <A, R>(request: Codec<A>, response: Codec<R>) => ({ request, response });
const percent: Codec<number> = {
  read(r) {
    const value = r.uint(1);
    if (value > 100 && value !== 255) throw new Error('Invalid battery percentage');
    return value;
  },
  write(w, value) {
    integer(value, 0, 255);
    if (value > 100 && value !== 255) throw new Error('Invalid battery percentage');
    w.uint(value, 1);
  },
};
export const BatteryCodec = struct({ percent, charge: uint(1, 0, 3) });
const commands = {
  0x01: pair(empty, DeviceInfoCodec),
  0x02: pair(struct({ feature: u8 }), capability),
  0x03: pair(empty, DeviceStateCodec),
  0x04: pair(struct({ startIndex: u16 }), list(targetCodec, 3)),
  0x05: pair(empty, struct({ major: u8, minor: u8 })),
  0x06: pair(empty, BatteryCodec),
  0x20: pair(struct({ startIndex: u16 }), list(profile, 29)),
  0x21: pair(readProfile, profileName),
  0x22: pair(profileName, empty),
  0x23: pair(profileName, empty),
  0x24: pair(struct({ profile }), empty),
  0x25: pair(struct({ profile }), empty),
  0x26: pair(struct({ profile: u16 }), empty),
  0x30: pair(readProfile, struct({ hz: u16 })),
  0x31: pair(struct({ profile, hz: u16 }), empty),
  0x32: pair(readProfile, struct({ active: u8 })),
  0x33: pair(struct({ profile, active: u8 }), empty),

  0x36: pair(struct({ profile, control: u16 }), ActionCodec),
  0x37: pair(struct({ profile, control: u16, action: ActionCodec }), empty),
  0x40: pair(struct({ id }), macroInfo),
  0x41: pair(macroInfo, empty),
  0x42: pair(chunk, struct({ nextOffset: u16 })),
  0x43: pair(struct({ id }), empty),
  0x44: pair(struct({ id, offset: u16, dataLength: uint(1, 0, 54) }), chunk),
  0x45: pair(struct({ id }), empty),
  0x46: pair(struct({ id }), empty),
  0x50: pair(struct({ profile, zone: u8 }), LightingCodec),
  0x51: pair(setLighting, empty),
  0x52: pair(readProfile, SensorCodec),
  0x53: pair(setSensor, empty),
};
export type GxCommand = keyof typeof commands;
export type GxRequest<C extends GxCommand> = ValueOf<(typeof commands)[C]['request']>;
export type GxResponse<C extends GxCommand> = ValueOf<(typeof commands)[C]['response']>;
export type GxDeviceInfo = ValueOf<typeof DeviceInfoCodec>;
export type GxDeviceState = ValueOf<typeof DeviceStateCodec>;
export type GxLighting = ValueOf<typeof LightingCodec>;
export type GxSensor = ValueOf<typeof SensorCodec>;

export type GxMacroInfo = ValueOf<typeof macroInfo>;
export type GxMacroAction = ValueOf<typeof MacroActionCodec>;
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
      undefined,
      'BAD_STATE',
      'NOT_FOUND',
      'NO_SPACE',
    ];
    super(`Device ${names[code] ?? `error ${code}`}`);
    this.name = 'GxDeviceError';
  }
}
function validateErrorCode(value: number): number {
  integer(value, 0, 9);
  if (value === 6) throw new Error('Invalid protocol error code');
  return value;
}
export type DecodedGxRequest = {
  [C in GxCommand]: { command: C; target: number; args: GxRequest<C> };
}[GxCommand];
export function encodeRequest<C extends GxCommand>(
  command: C,
  seq: number,
  target: number,
  args: GxRequest<C>,
): Uint8Array {
  const w = new Writer();
  w.uint(integer(target, 0, 254), 1);
  commandCodec(command).request.write(w, args);
  return encodeFrame({
    command,
    seq,
    flags: Flag.REQ,
    payload: w.value(),
  });
}
export function decodeRequest(frame: GxFrame): DecodedGxRequest {
  if (frame.flags !== Flag.REQ) throw new Error('Expected request');
  const command = frame.command as GxCommand;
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
): Uint8Array {
  const w = new Writer();
  w.uint(validateErrorCode(errorCode), 1);
  if (!errorCode) commandCodec(command).response.write(w, value);
  return encodeFrame({
    command,
    seq,
    flags: Flag.RESP,
    payload: w.value(),
  });
}
export function decodeResponse<C extends GxCommand>(
  command: C,
  payload: Uint8Array,
): GxResponse<C> {
  const r = new Reader(payload),
    code = validateErrorCode(r.uint(1));
  if (code) {
    r.finish();
    throw new GxDeviceError(code, command);
  }
  const value = commandCodec(command).response.read(r);
  r.finish();
  return value;
}
