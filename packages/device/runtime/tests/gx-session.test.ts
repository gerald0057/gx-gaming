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

describe('confirmed wire persistence in device sessions', () => {
  it('uses immediate writes by default and confirms Flash before showing synced', async () => {
    const { client, definitions, session } = await setup();
    try {
      expect(session.getSnapshot().writeMode).toBe('immediate');
      const copy = session.getSnapshot().configuration;
      copy.profiles[0]!.settings.reportRate = 500;
      await session.updateConfiguration(copy);
      expect(session.getSnapshot()).toMatchObject({ dirty: false, saving: false });
      expect(
        (await definitions[0]!.configuration.read('flash')).profiles[0]!.settings.reportRate,
      ).toBe(500);
    } finally {
      await session.disconnect();
      await client.close();
    }
  });

  it('keeps preview dirty across a reconnect and uses explicit save for Flash', async () => {
    const { client, definitions, session } = await setup();
    try {
      session.setWriteMode('preview');
      const copy = session.getSnapshot().configuration;
      copy.profiles[0]!.settings.reportRate = 500;
      await session.updateConfiguration(copy);
      expect(session.getSnapshot().dirty).toBe(true);
      expect(
        (await definitions[0]!.configuration.read('flash')).profiles[0]!.settings.reportRate,
      ).toBe(1000);
      await session.disconnect();
      await session.connect();
      expect(session.getSnapshot()).toMatchObject({ dirty: true });
      expect(session.getSnapshot().configuration.profiles[0]!.settings.reportRate).toBe(500);
      await session.saveConfiguration();
      expect(session.getSnapshot().dirty).toBe(false);
    } finally {
      await session.disconnect();
      await client.close();
    }
  });

  it('marks every target disconnected when the shared physical link is unplugged', async () => {
    const { client, simulator, definitions, session } = await setup();
    const second = createDeviceSession(definitions[1]!);
    await second.connect();
    try {
      session.setWriteMode('preview');
      const copy = session.getSnapshot().configuration;
      copy.profiles[0]!.settings.reportRate = 500;
      await session.updateConfiguration(copy);
      simulator.powerCycle();
      expect(session.getSnapshot()).toMatchObject({ connectionState: 'disconnected', dirty: true });
      expect(second.getSnapshot().connectionState).toBe('disconnected');
    } finally {
      await session.disconnect();
      await second.disconnect();
      await client.close();
    }
  });

  it('does not overwrite an unconfirmed draft when Flash readback disagrees with a success reply', async () => {
    const { client, definitions, session } = await setup();
    await session.disconnect();
    const definition = definitions[0]!,
      read = definition.configuration.read;
    const originalFlash = await read('flash');
    definition.configuration.read = (source) =>
      source === 'flash' ? Promise.resolve(structuredClone(originalFlash)) : read(source);
    const checked = createDeviceSession(definition);
    await checked.connect();
    try {
      const copy = checked.getSnapshot().configuration;
      copy.profiles[0]!.settings.reportRate = 500;
      await expect(checked.updateConfiguration(copy)).rejects.toThrow(/readback/i);
      expect(checked.getSnapshot().dirty).toBe(true);
      expect(checked.getSnapshot().configuration.profiles[0]!.settings.reportRate).toBe(500);
    } finally {
      await checked.disconnect();
      await client.close();
    }
  });
  it('keeps a failed reset as an unsaved RAM draft and allows an explicit save', async () => {
    let fail = false;
    const simulator = createGxSimulator({
      persist: async () => {
        if (fail) throw new Error('Flash failed');
      },
    });
    const client = createGxClient(simulator.openChannel());
    const definitions = await discoverGxMouseDefinitions(
      client,
      { vendorId: 1, productId: 1, productName: 'Reset' },
      sdkMousePreset.controls,
    );
    const session = createDeviceSession(definitions[0]!);
    await session.connect();
    try {
      const value = session.getSnapshot().configuration;
      value.profiles[0]!.name = 'Mine';
      await session.updateConfiguration(value);
      fail = true;
      await expect(session.resetConfiguration()).rejects.toMatchObject({ code: 6 });
      expect(session.getSnapshot()).toMatchObject({ dirty: true, saving: false });
      expect(session.getSnapshot().configuration.profiles[0]!.name).toBe('Profile 1');
      fail = false;
      await session.saveConfiguration();
      expect(session.getSnapshot().dirty).toBe(false);
    } finally {
      await session.disconnect();
      await client.close();
    }
  });

  it('accepts unchanged imported values regardless of JSON property order without writing Flash', async () => {
    const { client, session } = await setup();
    try {
      const value = session.getSnapshot().configuration;
      value.power = {
        ledOffSeconds: value.power!.ledOffSeconds,
        wakeSources: value.power!.wakeSources,
        sleepSeconds: value.power!.sleepSeconds,
        idleSeconds: value.power!.idleSeconds,
      };
      await session.updateConfiguration(value);
      expect(session.getSnapshot().dirty).toBe(false);
    } finally {
      await session.disconnect();
      await client.close();
    }
  });

  it('rejects a stale edit after a physical setting changed and can reload without overwriting it', async () => {
    const { client, session } = await setup();
    try {
      const value = session.getSnapshot().configuration;
      await client.target(1).request(0x31, { profile: 1, hz: 2000 });
      value.profiles[0]!.settings.lighting.brightness = 40;
      await expect(session.updateConfiguration(value)).rejects.toThrow(/changed|conflict/i);
      expect((await client.target(1).request(0x30, { source: 1, profile: 1 })).hz).toBe(2000);
      await session.refreshConfiguration(true);
      expect(session.getSnapshot().configuration.profiles[0]!.settings.reportRate).toBe(2000);
    } finally {
      await session.disconnect();
      await client.close();
    }
  });

  it('cancels an active target batch and queued edits while keeping a sibling usable', async () => {
    let release!: () => void,
      started!: () => void,
      writes = 0;
    const barrier = new Promise<void>((resolve) => {
      release = resolve;
    });
    const entered = new Promise<void>((resolve) => {
      started = resolve;
    });
    const simulator = createGxSimulator({
      persist: async () => {
        writes++;
        if (writes === 1) {
          started();
          await barrier;
        }
      },
    });
    const client = createGxClient(simulator.openChannel());
    const definitions = await discoverGxMouseDefinitions(
      client,
      { vendorId: 1, productId: 1, productName: 'Cancel' },
      sdkMousePreset.controls,
    );
    const session = createDeviceSession(definitions[0]!);
    await session.connect();
    try {
      const value = session.getSnapshot().configuration;
      value.profiles[0]!.name = 'Mine';
      value.profiles[0]!.settings.reportRate = 500;
      const first = session.updateConfiguration(value).catch((error: unknown) => error);
      await entered;
      const later = structuredClone(value);
      later.profiles[0]!.name = 'Later';
      const second = session.updateConfiguration(later).catch((error: unknown) => error);
      await session.disconnect();
      release();
      expect(await first).toBeInstanceOf(Error);
      expect(await second).toBeInstanceOf(Error);
      expect(writes).toBe(1);
      expect((await client.target(1).request(0x30, { source: 1, profile: 1 })).hz).toBe(1000);
      await definitions[1]!.connect();
      const peer = await definitions[1]!.configuration.read();
      peer.profiles[0]!.settings.reportRate = 1000;
      await definitions[1]!.configuration.apply(peer);
      expect(writes).toBe(2);
    } finally {
      release();
      await session.disconnect();
      await client.close();
    }
  });
});
