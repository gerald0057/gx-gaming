import { describe, expect, it } from 'vitest';
import { createGxClient } from '@gx-gaming/gx-protocol';
import { discoverGxMouseDefinitions, sdkMousePreset } from '@gx-gaming/gx-mouse';
import { createGxSimulator } from '@gx-gaming/gx-mouse/simulator';
import { createDeviceSession } from '../src/index.js';

async function setup() {
  const simulator = createGxSimulator();
  const client = createGxClient(simulator.openChannel());
  const definitions = await discoverGxMouseDefinitions(
    client,
    { vendorId: 0xa700, productId: 0x1002, productName: 'Test' },
    sdkMousePreset.controls,
  );
  const session = createDeviceSession(definitions[0]!);
  await session.connect();
  return { client, simulator, definitions, session };
}

describe('nonpersistent GX command sessions', () => {
  it('retains rate/preset/Profile state only until power cycle', async () => {
    const { client, simulator, session } = await setup();
    try {
      const value = session.getSnapshot().configuration;
      value.profiles[0]!.settings.reportRate = 500;
      value.profiles[0]!.settings.activeCpiStage = 4;
      value.profiles[0]!.name = 'Mine';
      await session.updateConfiguration(value);
      await session.refreshConfiguration(true);
      expect(session.getSnapshot().configuration.profiles[0]).toMatchObject({
        name: 'Mine',
        settings: { reportRate: 500, activeCpiStage: 4 },
      });
      simulator.powerCycle();
      expect(session.getSnapshot().connectionState).toBe('disconnected');
      expect(session.getSnapshot().status).toEqual({});
    } finally {
      await client.close();
    }
  });
  it('disconnects all routed targets and drops successful test drafts on reconnect', async () => {
    const { client, definitions, session } = await setup();
    const other = createDeviceSession(definitions[1]!);
    try {
      await other.connect();
      const value = session.getSnapshot().configuration;
      value.profiles[0]!.settings.lighting.brightness = 80;
      await session.updateConfiguration(value);
      await session.disconnect();
      await session.connect();
      expect(session.getSnapshot().configuration.profiles[0]!.settings.lighting.brightness).toBe(
        75,
      );
      await client.close();
      expect(other.getSnapshot().connectionState).toBe('disconnected');
    } finally {
      await session.disconnect();
      await other.disconnect();
      await client.close();
    }
  });
  it('a test edit does not replay or overwrite unrelated externally changed rate', async () => {
    const { client, session } = await setup();
    try {
      const value = session.getSnapshot().configuration;
      await client.target(1).request(0x31, { profile: 1, hz: 2000 });
      value.profiles[0]!.settings.lighting.brightness = 40;
      await session.updateConfiguration(value);
      expect((await client.target(1).request(0x30, { profile: 1 })).hz).toBe(2000);
      await session.refreshConfiguration(true);
      expect(session.getSnapshot().configuration.profiles[0]!.settings.reportRate).toBe(2000);
      expect(session.getSnapshot().configuration.profiles[0]!.settings.lighting.brightness).toBe(
        75,
      );
    } finally {
      await client.close();
    }
  });
  it('cancels an active batch and queued edits while a sibling remains usable', async () => {
    const { client, definitions, session } = await setup();
    let release!: () => void, entered!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const started = new Promise<void>((resolve) => {
      entered = resolve;
    });
    const definition = definitions[0]!;
    const apply = definition.configuration.apply;
    definition.configuration.apply = async (...args) => {
      entered();
      await gate;
      return apply(...args);
    };
    try {
      const value = session.getSnapshot().configuration;
      value.profiles[0]!.name = 'Canceled';
      const first = session.updateConfiguration(value).catch((e: unknown) => e);
      await started;
      const queued = structuredClone(value);
      queued.profiles[0]!.name = 'Also canceled';
      const second = session.updateConfiguration(queued).catch((e: unknown) => e);
      await session.disconnect();
      release();
      expect(await first).toBeInstanceOf(Error);
      expect(await second).toBeInstanceOf(Error);
      await definitions[1]!.connect();
      const peer = await definitions[1]!.configuration.read();
      peer.profiles[0]!.settings.reportRate = 1000;
      await definitions[1]!.configuration.apply(peer);
      expect((await definitions[1]!.configuration.read()).profiles[0]!.settings.reportRate).toBe(
        1000,
      );
      expect((await client.target(1).request(0x21, { profile: 1 })).name).toBe('Default');
    } finally {
      release();
      await client.close();
    }
  });
});
