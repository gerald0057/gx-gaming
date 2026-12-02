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

async function setup(persist?: () => Promise<void>, transform?: (data: Uint8Array) => Uint8Array) {
  const simulator = createGxSimulator(persist ? { persist } : {});
  const physical = simulator.openChannel();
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

describe('mouse definition over binary HID', () => {
  it('discovers separate UIDs, routed capabilities and existing configurations', async () => {
    const { definitions, client } = await setup();
    try {
      expect(definitions).toHaveLength(2);
      expect(definitions[0]!.device.uid).not.toBe(definitions[1]!.device.uid);
      expect(definitions[0]!.capabilities.reportRates).toContain(8000);
      expect(definitions[1]!.capabilities.reportRates).not.toContain(8000);
      await definitions[0]!.connect();
      const config = await definitions[0]!.configuration.read();
      expect(config.profiles[0]!.settings.cpiStages[0]!.x).toBe(400);
      expect(config.profiles[0]!.settings.buttons[0]!.action).toBe('primary-click');
      expect(config.macros[0]!.name).toBe('Quick Command');
    } finally {
      await client.close();
    }
  });

  it('applies previews only to RAM and syncs the whole configuration to Flash', async () => {
    const { definitions, client } = await setup();
    const device = definitions[0]!;
    try {
      await device.connect();
      const value = await device.configuration.read();
      value.profiles[0]!.settings.reportRate = 500;
      await device.configuration.apply(value, { preview: true });
      expect((await device.configuration.read()).profiles[0]!.settings.reportRate).toBe(500);
      expect((await device.configuration.read('flash')).profiles[0]!.settings.reportRate).toBe(
        1000,
      );
      expect(await client.target(1).request(Command.GET_STATE, undefined)).toMatchObject({
        dirty: true,
      });
      await device.configuration.commit(value);
      expect((await device.configuration.read('flash')).profiles[0]!.settings.reportRate).toBe(500);
      expect(await client.target(1).request(Command.GET_STATE, undefined)).toMatchObject({
        dirty: false,
      });
    } finally {
      await client.close();
    }
  });

  it('persists by default and preserves preview edits when a later immediate write saves RAM', async () => {
    const { definitions, client } = await setup();
    const device = definitions[0]!;
    try {
      await device.connect();
      const value = await device.configuration.read();
      value.profiles[0]!.settings.reportRate = 500;
      await device.configuration.apply(value, { preview: true });
      value.profiles[0]!.settings.cpiStages[0]!.x = 800;
      value.profiles[0]!.settings.cpiStages[0]!.y = 800;
      await device.configuration.apply(value);
      const stored = await device.configuration.read('flash');
      expect(stored.profiles[0]!.settings.reportRate).toBe(500);
      expect(stored.profiles[0]!.settings.cpiStages[0]!.x).toBe(800);
      expect(
        (await definitions[1]!.configuration.read('flash')).profiles[0]!.settings.cpiStages[0]!.x,
      ).toBe(400);
    } finally {
      await client.close();
    }
  });

  it('does not claim Flash success when persistence fails after RAM application', async () => {
    let fail = false;
    const { definitions, client } = await setup(async () => {
      if (fail) throw new Error('Flash I/O failed');
    });
    try {
      const device = definitions[0]!;
      await device.connect();
      const value = await device.configuration.read();
      value.profiles[0]!.settings.reportRate = 500;
      fail = true;
      await expect(device.configuration.apply(value)).rejects.toMatchObject({ code: 6 });
      expect((await device.configuration.read()).profiles[0]!.settings.reportRate).toBe(500);
      expect((await device.configuration.read('flash')).profiles[0]!.settings.reportRate).toBe(
        1000,
      );
    } finally {
      await client.close();
    }
  });

  it('uploads a multi-chunk macro, renames profiles, and preserves its binding on readback', async () => {
    const { definitions, client } = await setup();
    const device = definitions[0]!;
    try {
      await device.connect();
      const value = await device.configuration.read();
      value.profiles[0]!.name = '游戏';
      value.macros.push({
        id: 'macro-1',
        name: '连击',
        repeatMode: 'count',
        repeatCount: 3,
        actions: Array.from({ length: 12 }, (_, i) => ({
          id: `event-${i}`,
          type: i % 2 ? 'key-up' : 'key-down',
          value: 'KeyA',
        })),
      });
      value.profiles[0]!.settings.buttons[3] = {
        buttonId: 'back',
        action: 'macro',
        value: 'macro-1',
      };
      await device.configuration.apply(value, { preview: true });
      await device.configuration.commit(value);
      const read = await device.configuration.read('flash');
      expect(read.profiles[0]!.name).toBe('游戏');
      expect(read.macros[1]).toMatchObject({ name: '连击', repeatMode: 'count', repeatCount: 3 });
      expect(read.macros[1]!.actions).toHaveLength(12);
      expect(read.profiles[0]!.settings.buttons[3]).toMatchObject({
        action: 'macro',
        value: read.macros[1]!.id,
      });
    } finally {
      await client.close();
    }
  });
  it('uses device defaults in a preview reset without erasing Flash or another target', async () => {
    const { definitions, client } = await setup();
    const device = definitions[0]!;
    try {
      await device.connect();
      const reset = await device.configuration.reset!({ preview: true });
      expect(reset.macros).toHaveLength(0);
      expect((await device.configuration.read('flash')).macros).toHaveLength(1);
      await device.configuration.commit(reset);
      expect((await device.configuration.read('flash')).macros).toHaveLength(0);
      expect((await definitions[1]!.configuration.read()).activeProfileId).toBe('profile-2');
    } finally {
      await client.close();
    }
  });

  it('persists the SDK never-timeout value without treating it as a duration above the device limit', async () => {
    const { definitions, client } = await setup();
    const device = definitions[0]!;
    try {
      await device.connect();
      const value = await device.configuration.read();
      value.power = {
        ...value.power!,
        idleSeconds: 0xffffffff,
        sleepSeconds: 0xffffffff,
        ledOffSeconds: 0xffffffff,
      };
      await device.configuration.apply(value);
      expect((await device.configuration.read('flash')).power).toMatchObject({
        idleSeconds: 0xffffffff,
        sleepSeconds: 0xffffffff,
        ledOffSeconds: 0xffffffff,
      });
    } finally {
      await client.close();
    }
  });
  it('rejects imported aliases of macro and profile IDs before any durable write', async () => {
    let writes = 0;
    const { definitions, client } = await setup(async () => {
      writes++;
    });
    const device = definitions[0]!;
    try {
      await device.connect();
      const value = await device.configuration.read();
      value.macros[0]!.id = 'macro-00';
      await expect(device.configuration.apply(value)).rejects.toThrow(/ID/);
      const profile = await device.configuration.read();
      profile.profiles[0]!.id = 'profile-01';
      profile.activeProfileId = 'profile-01';
      await expect(device.configuration.apply(profile)).rejects.toThrow(/ID/);
      expect(writes).toBe(0);
      expect((await device.configuration.read('flash')).macros).toHaveLength(1);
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
        if (cap.feature === 4) cap.opcodeMask = 0x46;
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

  it('rejects missing power before persisting another imported section', async () => {
    let writes = 0;
    const { definitions, client } = await setup(async () => {
      writes++;
    });
    try {
      const device = definitions[0]!;
      await device.connect();
      const value = await device.configuration.read();
      delete value.power;
      value.profiles[0]!.name = 'Changed';
      await expect(device.configuration.apply(value)).rejects.toThrow(/power/i);
      expect(writes).toBe(0);
    } finally {
      await client.close();
    }
  });

  it('writes only the changed CPI stage for one completed gesture', async () => {
    let writes = 0;
    const { definitions, client } = await setup(async () => {
      writes++;
    });
    try {
      const device = definitions[0]!;
      await device.connect();
      const value = await device.configuration.read();
      value.profiles[0]!.settings.cpiStages[2]!.x += 50;
      value.profiles[0]!.settings.cpiStages[2]!.y += 50;
      await device.configuration.apply(value);
      expect(writes).toBe(1);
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
        info.featureMask &= ~4;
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
        await expect(device.configuration.apply(value, { preview: true })).rejects.toThrow();
        await device.configuration.apply(value, { preview: true });
        expect((await device.configuration.read()).macros).toHaveLength(2);
      } finally {
        await client.close();
      }
    },
  );
  it('persists the current preview on an explicit immediate apply even when RAM already matches', async () => {
    const { definitions, client } = await setup();
    const device = definitions[0]!;
    try {
      await device.connect();
      const value = await device.configuration.read();
      value.profiles[0]!.settings.reportRate = 500;
      await device.configuration.apply(value, { preview: true });
      await device.configuration.apply(value);
      expect((await device.configuration.read('flash')).profiles[0]!.settings.reportRate).toBe(500);
    } finally {
      await client.close();
    }
  });
});
