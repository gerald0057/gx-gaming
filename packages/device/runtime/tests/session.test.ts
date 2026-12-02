import { describe, expect, it } from 'vitest';
import { createConfigurationService } from '@gx-gaming/configuration';
import { createDeviceManager, createDeviceSession as createSession } from '../src/index.js';
import type { DeviceDefinition } from '@gx-gaming/device-contracts';

function createDeviceSession<T, C>(definition: DeviceDefinition<T, C>) {
  return createSession(definition, { writeMode: 'preview' });
}

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

function fixture(uid: string) {
  let stored = { value: 1 };
  let fail = false;
  let commitBarrier: Promise<void> | undefined;
  const definition: DeviceDefinition<{ value: number }, { slots: number }> = {
    device: {
      id: uid,
      uid,
      serialNumber: uid,
      kind: 'mouse',
      name: uid,
      model: 'test',
      sku: 'test',
      firmwareVersion: 'test',
      hardwareVersion: 'test',
      bootloaderVersion: 'test',
      protocolVersion: 'test',
      schemaVersion: 1,
      usbVid: 1,
      usbPid: 1,
      connectionMode: 'wired',
      available: true,
    },
    capabilities: { slots: 1 },
    isConfigurationEqual: (a, b) => a.value === b.value,
    createDefaultConfiguration: () => ({ value: 0 }),
    connect: async () => {},
    disconnect: async () => {},
    configuration: createConfigurationService(
      {
        read: async () => stored,
        apply: async () => {
          if (fail) throw new Error('Write failed');
        },
        commit: async (value) => {
          if (commitBarrier) await commitBarrier;
          if (fail) throw new Error('Write failed');
          stored = structuredClone(value);
          return stored;
        },
      },
      (value: unknown): asserts value is { value: number } => {
        if (
          !value ||
          typeof value !== 'object' ||
          !('value' in value) ||
          typeof value.value !== 'number'
        )
          throw new Error('Invalid configuration');
      },
    ),
  };
  return {
    definition,
    setFailure: () => {
      fail = true;
    },
    blockCommit: (barrier: Promise<void>) => {
      commitBarrier = barrier;
    },
  };
}

describe('framework-independent device sessions', () => {
  it('isolates snapshots and configuration across devices', async () => {
    const a = createDeviceSession(fixture('A').definition);
    const b = createDeviceSession(fixture('B').definition);
    const manager = createDeviceManager([a, b]);
    await manager.initialize();
    await a.updateConfiguration({ value: 8 });
    expect(a.getSnapshot().dirty).toBe(true);
    expect(b.getSnapshot().configuration.value).toBe(1);
    a.getSnapshot().configuration.value = 99;
    expect(a.getSnapshot().configuration.value).toBe(8);
    await a.saveConfiguration();
    expect(a.getSnapshot().deviceConfiguration).toEqual({ value: 8 });
    expect(b.getSnapshot().dirty).toBe(false);
  });

  it('preserves an edit made while an earlier revision is saving', async () => {
    const f = fixture('A');
    const barrier = deferred();
    f.blockCommit(barrier.promise);
    const session = createDeviceSession(f.definition);
    await session.connect();
    await session.updateConfiguration({ value: 2 });
    const saving = session.saveConfiguration();
    const laterEdit = session.updateConfiguration({ value: 3 });
    expect(session.getSnapshot().configuration.value).toBe(3);
    barrier.resolve();
    await saving;
    await laterEdit;
    expect(session.getSnapshot().configuration.value).toBe(3);
    expect(session.getSnapshot().deviceConfiguration).toEqual({ value: 2 });
    expect(session.getSnapshot().dirty).toBe(true);
  });

  it('keeps a failed write recoverable and does not mark the draft saved', async () => {
    const f = fixture('A');
    const session = createDeviceSession(f.definition);
    await session.connect();
    f.setFailure();
    await expect(session.updateConfiguration({ value: 9 })).rejects.toThrow('Write failed');
    await expect(session.saveConfiguration()).rejects.toThrow('Write failed');
    expect(session.getSnapshot()).toMatchObject({
      dirty: true,
      saving: false,
      errorMessage: 'Write failed',
      deviceConfiguration: { value: 1 },
    });
  });

  it('ignores a stale save completion after disconnect', async () => {
    const f = fixture('A');
    const barrier = deferred();
    f.blockCommit(barrier.promise);
    const session = createDeviceSession(f.definition);
    await session.connect();
    await session.updateConfiguration({ value: 4 });
    const saving = session.saveConfiguration();
    await Promise.resolve();
    await session.disconnect();
    barrier.resolve();
    await expect(saving).rejects.toThrow(/canceled/);
    expect(session.getSnapshot()).toMatchObject({
      connectionState: 'disconnected',
      dirty: true,
      saving: false,
      deviceConfiguration: { value: 1 },
    });
  });

  it('excludes configuration and a second maintenance operation until recovery', async () => {
    const session = createDeviceSession(fixture('A').definition);
    await session.connect();
    const barrier = deferred();
    const operation = session.runExclusive('ota', async () => {
      await barrier.promise;
      throw new Error('Upgrade interrupted');
    });
    await expect(session.connect()).rejects.toThrow(/maintenance/i);
    await expect(session.updateConfiguration({ value: 7 })).rejects.toThrow(/mode/i);
    await expect(session.runExclusive('rf-test', async () => {})).rejects.toThrow(/mode/i);
    barrier.resolve();
    await expect(operation).rejects.toThrow('Upgrade interrupted');
    expect(session.getSnapshot().mode).toBe('recovering');
    await expect(session.updateConfiguration({ value: 7 })).rejects.toThrow(/mode/i);
    await session.connect();
    expect(session.getSnapshot().mode).toBe('normal');
  });

  it('cancels a queued connection when disconnect is requested immediately', async () => {
    const f = fixture('A');
    let connected = false;
    f.definition.connect = async () => {
      connected = true;
    };
    f.definition.disconnect = async () => {
      connected = false;
    };
    const session = createDeviceSession(f.definition);
    const opening = session.connect();
    await session.disconnect();
    await opening;
    expect(connected).toBe(false);
    expect(session.getSnapshot().connectionState).toBe('disconnected');
  });

  it('closes an interrupted asynchronous open before allowing another connection', async () => {
    const f = fixture('A');
    const openingBarrier = deferred();
    const opened = deferred();
    const closingBarrier = deferred();
    const closing = deferred();
    let connected = false;
    f.definition.connect = async () => {
      opened.resolve();
      await openingBarrier.promise;
      connected = true;
    };
    f.definition.disconnect = async () => {
      closing.resolve();
      await closingBarrier.promise;
      connected = false;
    };
    const session = createDeviceSession(f.definition);
    const firstOpen = session.connect();
    await opened.promise;
    const close = session.disconnect();
    const secondOpen = session.connect();
    openingBarrier.resolve();
    await closing.promise;
    expect(session.getSnapshot().connectionState).toBe('connecting');
    closingBarrier.resolve();
    await Promise.all([firstOpen, close, secondOpen]);
    expect(connected).toBe(true);
    expect(session.getSnapshot().connectionState).toBe('ready');
  });

  it('preserves device write order when an observer submits a second edit', async () => {
    const f = fixture('A');
    const writes: number[] = [];
    f.definition.configuration.apply = async (value) => {
      writes.push(value.value);
    };
    const session = createDeviceSession(f.definition);
    await session.connect();
    let nextEdit: Promise<void> | undefined;
    session.subscribe((snapshot) => {
      if (snapshot.revision === 1) nextEdit = session.updateConfiguration({ value: 3 });
    });
    await session.updateConfiguration({ value: 2 });
    await nextEdit;
    expect(writes).toEqual([2, 3]);
    expect(session.getSnapshot().configuration.value).toBe(3);
  });

  it('keeps session and manager observers from interrupting state transitions', async () => {
    const session = createDeviceSession(fixture('A').definition);
    const manager = createDeviceManager([session]);
    const failure = () => {
      throw new Error('Observer failed');
    };
    expect(() => session.subscribe(failure)).not.toThrow();
    expect(() => manager.subscribe(failure)).not.toThrow();
    await session.connect();
    await session.updateConfiguration({ value: 2 });
    await session.saveConfiguration();
    expect(session.getSnapshot()).toMatchObject({ saving: false, dirty: false });
    await manager.dispose();
  });

  it('uses model equality for structured configuration values such as Map', async () => {
    let stored = new Map([['value', 1]]);
    let commits = 0;
    const definition: DeviceDefinition<Map<string, number>, { slots: number }> = {
      ...fixture('A').definition,
      createDefaultConfiguration: () => new Map([['value', 0]]),
      isConfigurationEqual: (a, b) => a.size === b.size && [...a].every(([k, v]) => b.get(k) === v),
      configuration: createConfigurationService(
        {
          read: async () => stored,
          apply: async () => {},
          commit: async (value) => {
            commits++;
            stored = value;
            return value;
          },
        },
        (value: unknown): asserts value is Map<string, number> => {
          if (!(value instanceof Map)) throw new Error('Invalid map');
        },
      ),
    };
    const session = createDeviceSession(definition);
    await session.connect();
    await session.updateConfiguration(new Map([['value', 2]]));
    expect(session.getSnapshot().dirty).toBe(true);
    await session.saveConfiguration();
    expect(commits).toBe(1);
    expect(stored.get('value')).toBe(2);
    expect(session.getSnapshot().dirty).toBe(false);
  });
});
