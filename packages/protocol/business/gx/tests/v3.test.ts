import { describe, expect, it } from 'vitest';
import {
  Command,
  decodeFrame,
  decodeRequest,
  decodeResponse,
  encodeFrame,
  encodeRequest,
  encodeResponse,
} from '../src/index.js';

describe('3.0 wire', () => {
  it('accepts only request and response flags', () => {
    for (const flags of [0, 3, 4, 8, 9, 10, 16, 255])
      expect(() => encodeFrame({ command: 1, seq: 0, flags, payload: new Uint8Array() })).toThrow();
  });
  it('encodes the compact info, state, source-free queries and CPI selection', () => {
    const info = {
      uid: new Uint8Array(16),
      firmwareVersion: 1,
      hardwareVersion: 0,
      kind: 1,
      featureMask: 255,
    };
    expect([...encodeResponse(Command.GET_INFO, 0, info).slice(28, 33)]).toEqual([255, 0, 0, 0, 0]);
    expect(
      decodeResponse(
        Command.GET_STATE,
        decodeFrame(encodeResponse(Command.GET_STATE, 0, { activeProfile: 3 })).payload,
      ),
    ).toEqual({ activeProfile: 3 });
    expect([...encodeRequest(Command.GET_RATE, 0, 0, { profile: 2 }).slice(4, 8)]).toEqual([
      0, 2, 0, 0,
    ]);
    expect(
      decodeRequest(
        decodeFrame(encodeRequest(Command.SET_CPI_STATE, 0, 0, { profile: 1, active: 7 })),
      ).args,
    ).toEqual({ profile: 1, active: 7 });
  });
  it('roundtrips every two-level capability and rejects unknown success IDs', () => {
    const caps = [
      { feature: 0, subMask: 3 },
      { feature: 1, subMask: 3, rates: [125, 1000] },
      { feature: 2, subMask: 3, values: [800, 26000] },
      { feature: 3, subMask: 63, maxProfiles: 4, maxNameBytes: 32 },
      { feature: 4, subMask: 3, controlCount: 5, actionMask: 2047 },
      {
        feature: 5,
        subMask: 7,
        maxCount: 4,
        maxActions: 32,
        totalBytes: 1536,
        repeatMask: 15,
        maxDelayMs: 65535,
        opcodeMask: 126,
      },
      { feature: 6, subMask: 127, zones: 1, effectMask: 31, speedMin: 1, speedMax: 1000 },
      {
        feature: 7,
        subMask: 63,
        lodValues: [1000, 2000],
        debounceMin: 0,
        debounceMax: 20,
        debounceStep: 1,
      },
    ] as const;
    for (const cap of caps)
      expect(
        decodeResponse(
          Command.GET_CAPS,
          decodeFrame(encodeResponse(Command.GET_CAPS, 0, cap)).payload,
        ),
      ).toEqual(cap);
    expect(encodeRequest(Command.GET_CAPS, 0, 0, { feature: 255 })[5]).toBe(255);
    const raw = encodeResponse(Command.GET_CAPS, 0, { feature: 0, subMask: 3 });
    raw[5] = 8;
    expect(() => decodeResponse(Command.GET_CAPS, decodeFrame(raw).payload)).toThrow();
  });
  it('enforces capability list capacities and zero padding', () => {
    const cases = [
      { feature: 1, subMask: 3, rates: Array(26).fill(1000) },
      { feature: 2, subMask: 3, values: Array(13).fill(800) },
      {
        feature: 7,
        subMask: 63,
        lodValues: Array(23).fill(1000),
        debounceMin: 0,
        debounceMax: 20,
        debounceStep: 1,
      },
    ] as const;
    for (const cap of cases) {
      const raw = encodeResponse(Command.GET_CAPS, 0, cap);
      expect(decodeResponse(Command.GET_CAPS, decodeFrame(raw).payload)).toEqual(cap);
      const field = cap.feature === 1 ? 'rates' : cap.feature === 2 ? 'values' : 'lodValues';
      expect(() =>
        encodeResponse(Command.GET_CAPS, 0, {
          ...cap,
          [field]: [
            ...('rates' in cap ? cap.rates : 'values' in cap ? cap.values : cap.lodValues),
            1,
          ],
        }),
      ).toThrow();
      raw[63] = 1;
      expect(() => decodeResponse(Command.GET_CAPS, decodeFrame(raw).payload)).toThrow();
    }
  });
  it('keeps macro data and read chunks at 54 bytes', () => {
    const args = { id: 0, offset: 0, data: new Uint8Array(54) };
    expect(decodeRequest(decodeFrame(encodeRequest(Command.MACRO_DATA, 0, 0, args))).args).toEqual(
      args,
    );
    expect(() =>
      encodeRequest(Command.MACRO_DATA, 0, 0, { ...args, data: new Uint8Array(55) }),
    ).toThrow();
    expect(() =>
      encodeRequest(Command.MACRO_READ, 0, 0, { id: 0, offset: 0, dataLength: 55 }),
    ).toThrow();
  });
  it('validates sparse lighting and sensor writes in both directions', () => {
    const lighting = {
      enabled: false,
      effect: 0,
      red: 1,
      green: 2,
      blue: 3,
      brightness: 0,
      speed: 0,
      idleSeconds: 0,
    };
    const args = { profile: 1, zone: 0, writeMask: 8, lighting };
    expect(
      decodeRequest(decodeFrame(encodeRequest(Command.SET_LIGHTING, 0, 0, args))).args,
    ).toEqual(args);
    for (const writeMask of [0, 1, 128, 9])
      expect(() => encodeRequest(Command.SET_LIGHTING, 0, 0, { ...args, writeMask })).toThrow();
    expect(() =>
      encodeRequest(Command.SET_LIGHTING, 0, 0, { ...args, lighting: { ...lighting, speed: 1 } }),
    ).toThrow();
    expect(() =>
      encodeRequest(Command.SET_SENSOR, 0, 0, {
        profile: 1,
        writeMask: 4,
        sensor: { lodUm: 0, flags: 2, debounceMs: 0 },
      }),
    ).toThrow();
    const raw = encodeRequest(Command.SET_SENSOR, 0, 0, {
      profile: 1,
      writeMask: 4,
      sensor: { lodUm: 0, flags: 1, debounceMs: 0 },
    });
    raw[13] = 2;
    expect(() => decodeRequest(decodeFrame(raw))).toThrow();
  });
  it('rejects retired commands and error-code hole 6', () => {
    for (const command of [0x10, 0x34, 0x35, 0x54, 0x55, 0x60, 0x80, 0x81, 0x82])
      expect(() =>
        decodeRequest(
          decodeFrame(encodeFrame({ command, seq: 0, flags: 1, payload: new Uint8Array() })),
        ),
      ).toThrow();
    expect(() => decodeResponse(Command.GET_STATE, Uint8Array.of(6))).toThrow('error code');
  });
});
