import { describe, expect, it } from 'vitest';
import { createDeviceSession } from '@gx-gaming/device-runtime';
import { discoverGxMouseDefinitions, sdkMousePreset } from '@gx-gaming/gx-mouse';
import {
  Command,
  encodeFrame,
  decodeFrame,
  MacroActionCodec,
  Writer,
} from '@gx-gaming/gx-protocol';
import { exchangeNativeReport, openNativeFirmware } from './native-hid.js';
const executable = process.env.GX_MOUSE_LOOPBACK_TOOL;
const identity = {
  vendorId: 0xa700,
  productId: 0x1002,
  productName: 'GX Mouse USB Communication Test',
};
const expected = [800, 1200, 1800, 2500, 3200, 6400, 13000, 26000];

describe.skipIf(!executable)('real C firmware / TypeScript protocol 3.0', () => {
  it('discovers the native C target and initializes one device view with unknown battery', async () => {
    const f = openNativeFirmware(executable!);
    try {
      const target = f.client.target(0);
      expect(await target.request(Command.GET_PROTOCOL_VERSION, undefined)).toEqual({
        major: 3,
        minor: 0,
      });
      const info = await target.request(Command.GET_INFO, undefined);
      expect(info).toMatchObject({ kind: 1, featureMask: 0xff });
      expect(await target.request(Command.GET_BATTERY, undefined)).toEqual({
        percent: 255,
        charge: 0,
      });
      expect(await target.request(Command.LIST_TARGETS, { startIndex: 0 })).toEqual([
        { target: 0, kind: 1, online: true, uid: info.uid },
      ]);
      expect(await target.request(Command.LIST_TARGETS, { startIndex: 1 })).toEqual([]);
      const [definition] = await discoverGxMouseDefinitions(
        f.client,
        identity,
        sdkMousePreset.controls,
      );
      const session = createDeviceSession(definition!);
      await session.connect();
      const snapshot = session.getSnapshot();
      expect(snapshot.connectionState).toBe('ready');
      expect(snapshot.configurationPersistence).toBe('none');
      expect(snapshot.status?.battery).toEqual({ percent: null, charge: 'unknown' });
      expect(snapshot.configuration.profiles[0]!.settings.cpiStages.map((s) => s.x)).toEqual(
        expected,
      );
      expect(snapshot.configuration.macros[0]).toMatchObject({
        name: 'Test',
        actions: [{ type: 'delay', value: 25 }],
      });
      expect(f.requests.some((r) => [0x10, 0x35, 0x54, 0x55].includes(r[1]!))).toBe(false);
      await session.disconnect();
    } finally {
      await f.close();
    }
  });
  it('manages RAM profiles, report rate and fixed CPI selection with C UTF8 name handling', async () => {
    const f = openNativeFirmware(executable!);
    const t = f.client.target(0);
    try {
      const name = ' \ufeffA\0B ';
      await t.request(Command.CREATE_PROFILE, { profile: 2, name: 'USB 联调' });
      await t.request(Command.RENAME_PROFILE, { profile: 2, name });
      expect((await t.request(Command.GET_PROFILE, { profile: 2 })).name).toBe(name);
      await t.request(Command.SELECT_PROFILE, { profile: 2 });
      await t.request(Command.SET_RATE, { profile: 2, hz: 500 });
      await t.request(Command.SET_CPI_STATE, { profile: 2, active: 4 });
      expect(await t.request(Command.GET_RATE, { profile: 2 })).toEqual({ hz: 500 });
      expect(await t.request(Command.GET_CPI_STATE, { profile: 2 })).toEqual({
        active: 4,
      });
      expect(await t.request(Command.GET_STATE, undefined)).toMatchObject({
        activeProfile: 2,
      });
      expect(await t.request(Command.GET_RATE, { profile: 1 })).toEqual({ hz: 1000 });
      await t.request(Command.SELECT_PROFILE, { profile: 1 });
      await t.request(Command.DELETE_PROFILE, { profile: 2 });
      expect(await t.request(Command.LIST_PROFILES, { startIndex: 0 })).toEqual([1]);
      await t.request(Command.RESET_DEFAULTS, { profile: 0 });
      expect((await t.request(Command.GET_CPI_STATE, { profile: 1 })).active).toBe(0);
    } finally {
      await f.close();
    }
  });
  it('prints complete SET arguments and macro chunks while GET fixtures remain fixed', async () => {
    const f = openNativeFirmware(executable!);
    const t = f.client.target(0);
    try {
      const light = await t.request(Command.GET_LIGHTING, { profile: 1, zone: 0 });
      const sensor = await t.request(Command.GET_SENSOR, { profile: 1 });
      const button = await t.request(Command.GET_BUTTON, { profile: 1, control: 3 });
      await t.request(Command.SET_LIGHTING, {
        profile: 1,
        zone: 0,
        writeMask: 24,
        lighting: {
          enabled: false,
          effect: 0,
          red: 255,
          green: 0,
          blue: 0,
          brightness: 80,
          speed: 0,
          idleSeconds: 0,
        },
      });
      await t.request(Command.SET_SENSOR, {
        profile: 1,
        writeMask: 58,
        sensor: { lodUm: 2000, flags: 6, debounceMs: 7 },
      });
      await t.request(Command.SET_BUTTON, {
        profile: 1,
        control: 3,
        action: { kind: 1, arg0: 16, arg1: 0, arg2: 0 },
      });
      expect(await t.request(Command.GET_LIGHTING, { profile: 1, zone: 0 })).toEqual(light);
      expect(await t.request(Command.GET_SENSOR, { profile: 1 })).toEqual(sensor);
      expect(await t.request(Command.GET_BUTTON, { profile: 1, control: 3 })).toEqual(button);
      const writer = new Writer(72);
      for (let i = 0; i < 6; i++)
        MacroActionCodec.write(writer, {
          delayMs: i * 10,
          opcode: i + 1,
          arg0: i === 5 ? 0 : i === 4 ? 0x80000000 : i < 2 ? 0x70004 : 1,
          arg1: 0,
        });
      const data = writer.value();
      await t.request(Command.MACRO_BEGIN, {
        id: 1,
        name: 'USB\0回环',
        repeat: 0,
        repeatCount: 0,
        actionCount: 6,
      });
      expect(
        await t.request(Command.MACRO_DATA, { id: 1, offset: 0, data: data.slice(0, 54) }),
      ).toEqual({ nextOffset: 54 });
      expect(
        await t.request(Command.MACRO_DATA, { id: 1, offset: 54, data: data.slice(54) }),
      ).toEqual({ nextOffset: 72 });
      await t.request(Command.MACRO_END, { id: 1 });
      await expect(t.request(Command.GET_MACRO_INFO, { id: 1 })).rejects.toMatchObject({
        code: 8,
      });
      await t.request(Command.MACRO_DELETE, { id: 0 });
      expect(await t.request(Command.GET_MACRO_INFO, { id: 0 })).toMatchObject({
        name: 'Test',
        actionCount: 1,
      });
      expect([
        ...(await t.request(Command.MACRO_READ, { id: 0, offset: 0, dataLength: 12 })).data,
      ]).toEqual([25, 0, 6, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
      await t.request(Command.MACRO_BEGIN, {
        id: 1,
        name: 'Abort',
        repeat: 0,
        repeatCount: 0,
        actionCount: 1,
      });
      await t.request(Command.MACRO_ABORT, { id: 1 });
      expect(f.stderr()).toContain('brightness=80');
      expect(f.stderr()).toContain('MACRO');
    } finally {
      await f.close();
    }
  });
  it('rejects old opcodes, unknown groups, invalid preset and write masks', async () => {
    const f = openNativeFirmware(executable!);
    const t = f.client.target(0);
    const raw = async (command: number, payload: number[]) =>
      decodeFrame(
        await exchangeNativeReport(
          f.channel,
          encodeFrame({ command, seq: 200, flags: 1, payload: Uint8Array.from(payload) }),
        ),
      ).payload[0];
    try {
      for (const c of [
        0x10, 0x34, 0x35, 0x54, 0x55, 0x60, 0x61, 0x62, 0x63, 0x64, 0x65, 0x80, 0x81, 0x82, 0x7f,
      ])
        expect(await raw(c, [0])).toBe(2);
      for (const feature of [8, 255])
        await expect(t.request(Command.GET_CAPS, { feature })).rejects.toMatchObject({ code: 4 });
      await expect(
        t.request(Command.SET_CPI_STATE, { profile: 1, active: 8 }),
      ).rejects.toMatchObject({ code: 3 });
      expect(await t.request(Command.GET_CPI_STATE, { profile: 1 })).toEqual({ active: 0 });
      // bypass host mask validation to exercise the C parser and handler directly
      expect(await raw(0x51, [0, 1, 0, 0, 0, 0, 0, 0])).toBe(3);
      expect(await raw(0x51, [0, 1, 0, 0, 1, 0, 0, 0])).toBe(3);
      expect(await raw(0x51, [0, 1, 0, 0, 128, 0, 0, 0])).toBe(3);
      expect(await raw(0x51, [0, 1, 0, 0, 16, 0, 0, 0, 1, 0, 0, 0, 0, 80, 0, 0, 0, 0])).toBe(3);
      await expect(
        t.request(Command.SET_BUTTON, {
          profile: 1,
          control: 3,
          action: { kind: 8, arg0: 950, arg1: 0, arg2: 0 },
        }),
      ).rejects.toMatchObject({ code: 3 });
      await t.request(Command.SET_BUTTON, {
        profile: 1,
        control: 3,
        action: { kind: 8, arg0: 1200, arg1: 0, arg2: 0 },
      });
    } finally {
      await f.close();
    }
  });
  it('rejects an exchange when the native process exits', async () => {
    const f = openNativeFirmware(executable!);
    try {
      const pending = f.client.target(0).request(Command.GET_INFO, undefined);
      f.process.kill();
      await expect(pending).rejects.toThrow(/EPIPE|closed|disconnect|protocol/i);
    } finally {
      await f.close();
    }
  });
  it('requires reload after a rejected SET instead of confirming an empty retry', async () => {
    const f = openNativeFirmware(executable!);
    try {
      const [definition] = await discoverGxMouseDefinitions(
        f.client,
        identity,
        sdkMousePreset.controls,
      );
      const session = createDeviceSession(definition!);
      await session.connect();
      const invalid = session.getSnapshot().configuration;
      invalid.profiles[0]!.settings.buttons[3] = {
        buttonId: 'back',
        action: 'device-action',
        deviceAction: { kind: 4, arg0: 3, arg1: 0, arg2: 0 },
      };
      const first = session.updateConfiguration(invalid).catch((error: unknown) => error);
      const queuedInput = structuredClone(invalid);
      queuedInput.profiles[0]!.settings.buttons[3] = { buttonId: 'back', action: 'forward' };
      const queued = session.updateConfiguration(queuedInput).catch((error: unknown) => error);
      expect(await first).toMatchObject({ code: 3 });
      expect(await queued).toBeInstanceOf(Error);
      expect(String(await queued)).toMatch(/reload/i);
      const count = f.requests.filter((r) => r[1] === Command.SET_BUTTON).length;
      expect(count).toBe(1);
      await expect(session.updateConfiguration(invalid)).rejects.toThrow(/reload/i);
      expect(f.requests.filter((r) => r[1] === Command.SET_BUTTON)).toHaveLength(count);
      await session.refreshConfiguration(true);
      expect(session.getSnapshot().commandAcknowledged).toBe(false);
      const valid = session.getSnapshot().configuration;
      valid.profiles[0]!.settings.buttons[3] = { buttonId: 'back', action: 'forward' };
      await session.updateConfiguration(valid);
      expect(session.getSnapshot().commandAcknowledged).toBe(true);
      expect(f.requests.filter((r) => r[1] === Command.SET_BUTTON)).toHaveLength(count + 1);
    } finally {
      await f.close();
    }
  });
  it('routes scoped Profile reset through command26 without replaying SET commands', async () => {
    const f = openNativeFirmware(executable!);
    try {
      const [definition] = await discoverGxMouseDefinitions(
        f.client,
        identity,
        sdkMousePreset.controls,
      );
      const session = createDeviceSession(definition!);
      await session.connect();
      await f.client.target(0).request(Command.CREATE_PROFILE, { profile: 2, name: 'Scoped' });
      await f.client.target(0).request(Command.SET_RATE, { profile: 2, hz: 500 });
      await session.refreshConfiguration(true);
      const start = f.requests.length;
      await session.resetConfiguration('profile-2');
      const frames = f.requests.slice(start);
      expect(frames.filter((r) => r[1] === Command.RESET_DEFAULTS)).toHaveLength(1);
      expect([...frames.find((r) => r[1] === Command.RESET_DEFAULTS)!.slice(4, 7)]).toEqual([
        0, 2, 0,
      ]);
      expect(
        frames.some((r) => [0x31, 0x33, 0x37, 0x41, 0x42, 0x43, 0x51, 0x53].includes(r[1]!)),
      ).toBe(false);
      expect(
        session.getSnapshot().configuration.profiles.find((p) => p.id === 'profile-2')!.settings
          .reportRate,
      ).toBe(1000);
    } finally {
      await f.close();
    }
  });
});
