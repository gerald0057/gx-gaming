import { describe, expect, it, vi } from 'vitest';
import { createDeviceSession } from '@gx-gaming/device-runtime';
import { Command, createGxClient, decodeFrame, decodeRequest } from '@gx-gaming/gx-protocol';
import { createGxSimulator } from '../src/simulator.js';
import { discoverGxMouseDefinitions, sdkMousePreset } from '../src/index.js';

async function setup(options?: Parameters<typeof createGxSimulator>[0]) {
  const simulator = createGxSimulator(options);
  const channel = simulator.openChannel();
  const send = vi.spyOn(channel, 'send');
  const client = createGxClient(channel);
  const definitions = await discoverGxMouseDefinitions(
    client,
    { vendorId: 0xa700, productId: 0x1000, productName: 'GX Simulator' },
    sdkMousePreset.controls,
  );
  const session = createDeviceSession(definitions[0]!);
  await session.connect();
  return { simulator, client, definitions, session, send };
}
describe('protocol 3.0 mouse sessions', () => {
  it('uses fixed device presets and reads no Flash snapshot', async () => {
    const x = await setup();
    try {
      const s = x.session.getSnapshot();
      expect(s.device.protocolVersion).toBe('3.0');
      expect(s.configurationPersistence).toBe('none');
      expect(s.status?.battery).toEqual({ percent: null, charge: 'unknown' });
      expect(s.configuration.power).toBeUndefined();
      expect(s.capabilities.cpi.editable).toBe(false);
      expect(s.configuration.profiles[0]!.settings.cpiStages.map((v) => v.x)).toEqual([
        800, 1200, 1800, 2500, 3200, 6400, 13000, 26000,
      ]);
      await expect(x.definitions[0]!.configuration.read('flash')).rejects.toThrow(
        /persistent|Flash|storage/i,
      );
      await expect(x.session.saveConfiguration()).rejects.toThrow(/persistent|storage/i);
      expect(x.send.mock.calls.some(([r]) => [0x10, 0x35, 0x54, 0x55].includes(r.data[1]!))).toBe(
        false,
      );
    } finally {
      await x.client.close();
    }
  });
  it('accepts print-only edits without inventing readback or replaying earlier inputs', async () => {
    const x = await setup();
    try {
      const original = structuredClone(x.session.getSnapshot().configuration);
      const changed = structuredClone(original);
      changed.profiles[0]!.settings.lighting.brightness = 80;
      await x.session.updateConfiguration(changed);
      expect(x.session.getSnapshot().errorMessage).toBe('');
      expect(
        x.session.getSnapshot().deviceConfiguration!.profiles[0]!.settings.lighting.brightness,
      ).toBe(75);
      expect(x.session.getSnapshot().configuration.profiles[0]!.settings.lighting.brightness).toBe(
        80,
      );
      expect(x.session.getSnapshot().dirty).toBe(false);
      x.send.mockClear();
      changed.profiles[0]!.settings.lighting.brightness = 75;
      await x.session.updateConfiguration(changed);
      expect(x.send.mock.calls.filter(([r]) => r.data[1] === Command.SET_LIGHTING)).toHaveLength(1);
      await x.session.refreshConfiguration(true);
      expect(x.session.getSnapshot().configuration).toEqual(original);
    } finally {
      await x.client.close();
    }
  });
  it('queries battery only on explicit refresh and isolates routed targets', async () => {
    const x = await setup();
    const other = createDeviceSession(x.definitions[1]!);
    try {
      await other.connect();
      x.simulator.setBattery(1, { percent: 80, charge: 2 });
      expect(x.session.getSnapshot().status?.battery).toEqual({ percent: null, charge: 'unknown' });
      await x.session.refreshConfiguration();
      expect(x.session.getSnapshot().status?.battery).toEqual({ percent: 80, charge: 'charging' });
      expect(other.getSnapshot().status?.battery).toEqual({ percent: null, charge: 'unknown' });
      expect(x.session.getSnapshot().dirty).toBe(false);
    } finally {
      await x.client.close();
    }
  });
  it.each(['connect', 'refresh'] as const)(
    'does not publish late battery status after disconnect during %s',
    async (phase) => {
      const x = await setup();
      let release!: () => void, entered!: () => void;
      const gate = new Promise<void>((resolve) => {
        release = resolve;
      });
      const started = new Promise<void>((resolve) => {
        entered = resolve;
      });
      try {
        if (phase === 'connect') await x.session.disconnect();
        x.definitions[0]!.readStatus = async () => {
          entered();
          await gate;
          return { battery: { percent: 80, charge: 'charging' } };
        };
        const reading = (
          phase === 'connect' ? x.session.connect() : x.session.refreshConfiguration()
        ).catch((e: unknown) => e);
        await started;
        const closing = x.session.disconnect();
        release();
        await reading;
        await closing;
        expect(x.session.getSnapshot().connectionState).toBe('disconnected');
        expect(x.session.getSnapshot().status).toEqual({});
      } finally {
        release();
        await x.client.close();
      }
    },
  );
  it('leaves a battery change pending until the next explicit status query', async () => {
    const x = await setup();
    try {
      x.simulator.setBattery(1, { percent: 80, charge: 2 });
      expect(x.session.getSnapshot().status?.battery?.percent).toBeNull();
      await x.session.refreshConfiguration();
      expect(x.session.getSnapshot().status?.battery?.percent).toBe(80);
    } finally {
      await x.client.close();
    }
  });
  it.each([
    { battery: 0, rate: 0, cpi: 0, profiles: 0, buttons: 0, macros: 0, lighting: 0, sensor: 0 },
    { rate: 2, cpi: 2, profiles: 2, buttons: 2, macros: 2, lighting: 16, sensor: 32 },
    { rate: 1, cpi: 1, profiles: 1, buttons: 1, macros: 1, lighting: 17, sensor: 33 },
  ])('does not query absent or write-only feature groups: %j', async (access) => {
    const simulator = createGxSimulator({ access });
    const channel = simulator.openChannel(),
      send = vi.spyOn(channel, 'send');
    const client = createGxClient(channel);
    try {
      const definitions = await discoverGxMouseDefinitions(
        client,
        { vendorId: 0xa700, productId: 0x1000, productName: 'Test' },
        sdkMousePreset.controls,
      );
      const session = createDeviceSession(definitions[0]!);
      await session.connect();
      expect(session.getSnapshot().connectionState).toBe('ready');
      const queryGroups: Record<number, keyof typeof access> = {
        0x30: 'rate',
        0x32: 'cpi',
        0x20: 'profiles',
        0x21: 'profiles',
        0x36: 'buttons',
        0x40: 'macros',
        0x44: 'macros',
        0x50: 'lighting',
        0x52: 'sensor',
      };
      for (const [report] of send.mock.calls) {
        const group = queryGroups[report.data[1]!];
        if (group && group in access) expect((access[group] ?? 0) & 1).toBe(1);
      }
    } finally {
      await client.close();
    }
  });
  it('sends exactly the changed lighting and sensor subfields, zeroing all others', async () => {
    const x = await setup();
    try {
      const value = structuredClone(x.session.getSnapshot().configuration);
      value.profiles[0]!.settings.lighting.brightness = 80;
      x.send.mockClear();
      await x.session.updateConfiguration(value);
      let frames = x.send.mock.calls.map(([r]) => decodeFrame(r.data));
      const lighting = frames.find((f) => f.command === Command.SET_LIGHTING)!;
      expect(decodeRequest(lighting)).toMatchObject({
        args: {
          writeMask: 16,
          lighting: {
            enabled: false,
            effect: 0,
            red: 0,
            green: 0,
            blue: 0,
            brightness: 80,
            speed: 0,
            idleSeconds: 0,
          },
        },
      });
      value.profiles[0]!.settings.sensor.angleSnapping = true;
      x.send.mockClear();
      await x.session.updateConfiguration(value);
      frames = x.send.mock.calls.map(([r]) => decodeFrame(r.data));
      expect(frames.filter((f) => f.command === Command.SET_LIGHTING)).toHaveLength(0);
      expect(decodeRequest(frames.find((f) => f.command === Command.SET_SENSOR)!)).toMatchObject({
        args: { writeMask: 8, sensor: { lodUm: 0, flags: 2, debounceMs: 0 } },
      });
    } finally {
      await x.client.close();
    }
  });
  it('rejects a read-only change before transmitting any mutations', async () => {
    const simulator = createGxSimulator({ access: { rate: 1, lighting: 17 } });
    const channel = simulator.openChannel(),
      send = vi.spyOn(channel, 'send'),
      client = createGxClient(channel);
    try {
      const definitions = await discoverGxMouseDefinitions(
        client,
        { vendorId: 0xa700, productId: 0x1000, productName: 'Test' },
        sdkMousePreset.controls,
      );
      await definitions[0]!.connect();
      const value = await definitions[0]!.configuration.read();
      value.profiles[0]!.settings.reportRate = 500;
      value.profiles[0]!.settings.lighting.brightness = 50;
      send.mockClear();
      await expect(definitions[0]!.configuration.apply(value)).rejects.toThrow(/Unsupported/);
      expect(send.mock.calls.filter(([r]) => [0x31, 0x51].includes(r.data[1]!))).toHaveLength(0);
    } finally {
      await client.close();
    }
  });
  it('creates profiles on a profile-only device without sending absent settings groups', async () => {
    const simulator = createGxSimulator({
      access: { battery: 0, rate: 0, cpi: 0, buttons: 0, macros: 0, lighting: 0, sensor: 0 },
    });
    const channel = simulator.openChannel(),
      send = vi.spyOn(channel, 'send'),
      client = createGxClient(channel);
    try {
      const definitions = await discoverGxMouseDefinitions(
        client,
        { vendorId: 0xa700, productId: 0x1000, productName: 'Test' },
        sdkMousePreset.controls,
      );
      await definitions[0]!.connect();
      const value = await definitions[0]!.configuration.read();
      value.profiles.push({
        ...structuredClone(value.profiles[0]!),
        id: 'profile-2',
        name: 'Second',
      });
      send.mockClear();
      await definitions[0]!.configuration.apply(value);
      expect((await definitions[0]!.configuration.read()).profiles).toHaveLength(2);
      expect(
        send.mock.calls.filter(([r]) => [0x31, 0x33, 0x37, 0x51, 0x53].includes(r.data[1]!)),
      ).toHaveLength(0);
    } finally {
      await client.close();
    }
  });
  it('accepts isolated write-only inputs without inventing readback or replaying other fields', async () => {
    const x = await setup({ access: { lighting: 16, sensor: 32 } });
    try {
      const value = structuredClone(x.session.getSnapshot().configuration);
      value.profiles[0]!.settings.lighting.brightness = 80;
      await x.session.updateConfiguration(value);
      expect(x.session.getSnapshot().configuration.profiles[0]!.settings.lighting.brightness).toBe(
        80,
      );
      expect(x.session.getSnapshot().capabilities.access!.lighting & 1).toBe(0);
      value.profiles[0]!.settings.sensor.debounceMs = 6;
      x.send.mockClear();
      await x.session.updateConfiguration(value);
      const commands = x.send.mock.calls.map(([r]) => r.data[1]);
      expect(commands).not.toContain(Command.SET_LIGHTING);
      expect(commands).not.toContain(Command.GET_LIGHTING);
      expect(commands).not.toContain(Command.GET_SENSOR);
      expect(commands).toContain(Command.SET_SENSOR);
    } finally {
      await x.client.close();
    }
  });
  it('keeps the initial ACK false for an identical configuration without mutations', async () => {
    const x = await setup();
    try {
      const initial = x.session.getSnapshot();
      expect(initial.commandAcknowledged).toBe(false);
      x.send.mockClear();
      await x.session.updateConfiguration(structuredClone(initial.configuration));
      expect(x.session.getSnapshot().commandAcknowledged).toBe(false);
      expect(x.session.getSnapshot().revision).toBe(initial.revision);
      expect(x.send).not.toHaveBeenCalled();
    } finally {
      await x.client.close();
    }
  });
  it('resets a scoped profile using only RESET_DEFAULTS when rate/CPI are read-only', async () => {
    const x = await setup({
      access: { profiles: 33, rate: 1, cpi: 1, buttons: 1, macros: 1, lighting: 1, sensor: 1 },
    });
    try {
      x.send.mockClear();
      await x.session.resetConfiguration('profile-1');
      const frames = x.send.mock.calls.map(([r]) => decodeFrame(r.data));
      const mutations = frames.filter((f) =>
        [
          0x22, 0x23, 0x24, 0x25, 0x26, 0x31, 0x33, 0x37, 0x41, 0x42, 0x43, 0x45, 0x46, 0x51, 0x53,
        ].includes(f.command),
      );
      expect(mutations).toHaveLength(1);
      expect(decodeRequest(mutations[0]!)).toMatchObject({
        command: Command.RESET_DEFAULTS,
        args: { profile: 1 },
      });
      expect(x.session.getSnapshot().deviceConfiguration).toEqual(
        x.session.getSnapshot().configuration,
      );
      expect(x.session.getSnapshot().commandAcknowledged).toBe(true);
    } finally {
      await x.client.close();
    }
  });
  it('requires reload after a failed SET even when retry input equals the optimistic snapshot', async () => {
    const x = await setup({ access: { rate: 1 } });
    try {
      const value = structuredClone(x.session.getSnapshot().configuration);
      value.profiles[0]!.settings.reportRate = 500;
      await expect(x.session.updateConfiguration(value)).rejects.toThrow(/Unsupported/);
      expect(x.session.getSnapshot().conflicted).toBe(true);
      await expect(
        x.session.updateConfiguration(x.session.getSnapshot().configuration),
      ).rejects.toThrow(/Reload/);
      expect(x.session.getSnapshot().commandAcknowledged).toBe(false);
      await x.session.refreshConfiguration(true);
      expect(x.session.getSnapshot().conflicted).toBe(false);
    } finally {
      await x.client.close();
    }
  });
});
