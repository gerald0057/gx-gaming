import { describe, expect, it } from 'vitest';
import {
  createGxClient,
  Command,
  decodeFrame,
  decodeResponse,
  encodeResponse,
} from '@gx-gaming/gx-protocol';
import { discoverGxMouseDefinitions, sdkMousePreset } from '../src/index.js';
import { createGxSimulator } from '../src/simulator.js';

async function setup(
  onMutation?: () => Promise<void>,
  transform?: (data: Uint8Array) => Uint8Array,
) {
  const simulator = createGxSimulator();
  const connection = simulator.openChannel();
  const physical = {
    ...connection,
    async send(report: Parameters<typeof connection.send>[0]) {
      if (
        [
          0x22, 0x23, 0x24, 0x25, 0x26, 0x31, 0x33, 0x37, 0x41, 0x42, 0x43, 0x45, 0x46, 0x51, 0x53,
        ].includes(report.data[1]!)
      )
        await onMutation?.();
      await connection.send(report);
    },
  };
  const channel = transform
    ? {
        ...physical,
        subscribe: (listener: Parameters<typeof physical.subscribe>[0]) =>
          physical.subscribe((report) => listener({ ...report, data: transform(report.data) })),
      }
    : physical;
  const client = createGxClient(channel);
  const definitions = await discoverGxMouseDefinitions(
    client,
    { vendorId: 0xa700, productId: 0x1002, productName: 'GX Mouse' },
    sdkMousePreset.controls,
  );
  return { simulator, client, definitions };
}

describe('protocol 3.0 mouse definition over binary HID', () => {
  it('discovers separate UIDs and target capabilities without BLE', async () => {
    const { definitions, client } = await setup();
    try {
      expect(definitions).toHaveLength(2);
      expect(definitions[0]!.device.uid).not.toBe(definitions[1]!.device.uid);
      expect(definitions[0]!.device.connectionMode).toBe('wireless-2.4g');
      expect(definitions[0]!.capabilities.reportRates).toContain(8000);
      expect(definitions[1]!.capabilities.reportRates).not.toContain(8000);
      await definitions[0]!.connect();
      const config = await definitions[0]!.configuration.read();
      expect(config.profiles[0]!.settings.cpiStages[0]!.x).toBe(800);
      expect(config.macros[0]!.name).toBe('Test');
    } finally {
      await client.close();
    }
  });
  it('rejects old protocol before sending configuration queries', async () => {
    await expect(
      setup(undefined, (data) => {
        const frame = decodeFrame(data);
        return frame.command === Command.GET_PROTOCOL_VERSION
          ? encodeResponse(Command.GET_PROTOCOL_VERSION, frame.seq, { major: 1, minor: 0 })
          : data;
      }),
    ).rejects.toThrow(/Unsupported GX protocol 1.0/);
  });
  it('rejects imported aliases and fixed CPI edits before sending mutations', async () => {
    const { definitions, client } = await setup();
    const device = definitions[0]!;
    try {
      await device.connect();
      const value = await device.configuration.read();
      value.macros[0]!.id = 'macro-00';
      await expect(device.configuration.apply(value)).rejects.toThrow(/ID/);
      const profile = await device.configuration.read();
      profile.profiles[0]!.id = profile.activeProfileId = 'profile-01';
      await expect(device.configuration.apply(profile)).rejects.toThrow(/ID/);
      const edited = await device.configuration.read();
      edited.profiles[0]!.settings.cpiStages[0]!.x =
        edited.profiles[0]!.settings.cpiStages[0]!.y = 850;
      await expect(device.configuration.apply(edited)).rejects.toThrow(/Fixed CPI/);
      expect((await device.configuration.read()).profiles[0]!.name).toBe('Default');
    } finally {
      await client.close();
    }
  });
  it('validates advertised name-byte and macro-opcode limits before other changes persist', async () => {
    let writes = 0;
    const { definitions, client } = await setup(
      async () => {
        writes++;
      },
      (data) => {
        const frame = decodeFrame(data);
        if (frame.command !== Command.GET_CAPS || frame.payload[0]) return data;
        const cap = decodeResponse(Command.GET_CAPS, frame.payload);
        if (cap.feature === 3) cap.maxNameBytes = 10;
        if (cap.feature === 5) cap.opcodeMask = 0x46;
        return encodeResponse(Command.GET_CAPS, frame.seq, cap);
      },
    );
    try {
      const device = definitions[0]!;
      await device.connect();
      const value = await device.configuration.read();
      value.profiles[0]!.name = '中文名称';
      await expect(device.configuration.apply(value)).rejects.toThrow(/name/i);
      const macro = await device.configuration.read();
      macro.profiles[0]!.name = 'Changed';
      macro.macros.push({
        id: 'macro-1',
        name: 'Mouse',
        repeatMode: 'once',
        repeatCount: 1,
        actions: [{ id: 'a', type: 'mouse-down', value: 'left' }],
      });
      await expect(device.configuration.apply(macro)).rejects.toThrow(/opcode|action/i);
      expect(writes).toBe(0);
    } finally {
      await client.close();
    }
  });

  it('blocks profile renaming when the target does not advertise profile management', async () => {
    let writes = 0;
    const { definitions, client } = await setup(
      async () => {
        writes++;
      },
      (data) => {
        const frame = decodeFrame(data);
        if (frame.command !== Command.GET_INFO || frame.payload[0]) return data;
        const info = decodeResponse(Command.GET_INFO, frame.payload);
        info.featureMask &= ~8;
        return encodeResponse(Command.GET_INFO, frame.seq, info);
      },
    );
    try {
      const device = definitions[0]!;
      await device.connect();
      const value = await device.configuration.read();
      value.profiles[0]!.name = 'Changed';
      await expect(device.configuration.apply(value)).rejects.toThrow(/profile/i);
      expect(writes).toBe(0);
    } finally {
      await client.close();
    }
  });

  it.each(['error', 'offset'] as const)(
    'aborts a macro upload after a recoverable %s reply and allows the next upload',
    async (fault) => {
      let first = true;
      const { definitions, client } = await setup(undefined, (data) => {
        const frame = decodeFrame(data);
        if (first && frame.command === Command.MACRO_DATA && !frame.payload[0]) {
          first = false;
          return fault === 'error'
            ? encodeResponse(Command.MACRO_DATA, frame.seq, { nextOffset: 0 }, 3)
            : encodeResponse(Command.MACRO_DATA, frame.seq, { nextOffset: 1 });
        }
        return data;
      });
      try {
        const device = definitions[0]!;
        await device.connect();
        const value = await device.configuration.read();
        value.macros.push({
          id: 'macro-1',
          name: 'Upload',
          repeatMode: 'once',
          repeatCount: 1,
          actions: [{ id: 'a', type: 'key-down', value: 'KeyA' }],
        });
        await expect(device.configuration.apply(value, {})).rejects.toThrow();
        await device.configuration.apply(value, {});
        expect((await device.configuration.read()).macros).toHaveLength(1);
      } finally {
        await client.close();
      }
    },
  );
});
