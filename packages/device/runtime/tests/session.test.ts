import { afterEach, describe, expect, it, vi } from 'vitest';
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

type Tuning = { value: number; color: number; transaction: number };
async function tuningFixture(persistent = false) {
  let ram: Tuning = { value: 1, color: 0, transaction: 0 };
  const writes: { target: Tuning; base: Tuning | undefined; at: number }[] = [];
  const reads: number[] = [];
  let applyGate: Promise<void> | undefined, readGate: Promise<void> | undefined;
  let failure = false;
  const definition: DeviceDefinition<Tuning, { slots: number }> = {
    ...fixture('tuning').definition,
    configurationPersistence: persistent ? 'flash' : 'none',
    createDefaultConfiguration: () => ({ value: 0, color: 0, transaction: 0 }),
    isConfigurationEqual: (a, b) => JSON.stringify(a) === JSON.stringify(b),
    configuration: createConfigurationService(
      {
        async read() {
          reads.push(Date.now());
          const result = structuredClone(ram);
          if (readGate) await readGate;
          return result;
        },
        async apply(value, options) {
          writes.push({
            target: structuredClone(value),
            base: structuredClone(options?.base),
            at: Date.now(),
          });
          if (applyGate) await applyGate;
          if (failure) throw new Error('Write failed');
          ram = structuredClone(value);
        },
        async commit(value) {
          return value;
        },
        async reset() {
          ram = { value: 1, color: 0, transaction: 0 };
          return ram;
        },
      },
      (value: unknown): asserts value is Tuning => {
        if (!value || typeof value !== 'object') throw new Error('Invalid configuration');
      },
    ),
  };
  Object.assign(definition, {
    canCoalesceUpdate: (a: Tuning, b: Tuning) => a.transaction === b.transaction,
  });
  const session = createSession(definition, { writeMode: persistent ? 'preview' : 'immediate' });
  await session.connect();
  reads.length = 0;
  return {
    session,
    definition,
    writes,
    reads,
    value: (value: number, color = 0, transaction = 0) => ({ value, color, transaction }),
    blockApply: (p?: Promise<void>) => {
      applyGate = p;
    },
    blockRead: (p?: Promise<void>) => {
      readGate = p;
    },
    fail: () => {
      failure = true;
    },
  };
}
async function tick() {
  for (let i = 0; i < 25; i++) await Promise.resolve();
}
afterEach(() => {
  vi.useRealTimers();
});
describe('coalesced configuration scheduling', () => {
  it('freezes in-flight data and shares the latest queued batch with applied as base', async () => {
    vi.useFakeTimers();
    const f = await tuningFixture();
    const gate = deferred();
    f.blockApply(gate.promise);
    const value = f.value(2);
    const first = f.session.updateConfiguration(value);
    await tick();
    const second = f.session.updateConfiguration(f.value(3, 10));
    const third = f.session.updateConfiguration(f.value(4, 20));
    const fourth = f.session.updateConfiguration(f.value(5, 30));
    const fifth = f.session.updateConfiguration(f.value(6, 40));
    expect(second).toBe(fourth);
    expect(second).toBe(fifth);
    expect(second).toBe(third);
    value.value = 99;
    expect(f.writes[0]!.target).toEqual(f.value(2));
    gate.resolve();
    await tick();
    await vi.advanceTimersByTimeAsync(99);
    expect(f.writes).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(f.writes.map((w) => w.target)).toEqual([f.value(2), f.value(6, 40)]);
    expect(f.writes[1]!.base).toEqual(f.value(2));
    expect(f.reads).toHaveLength(0);
    expect(f.session.getSnapshot().deviceConfiguration).toEqual(f.value(1));
    expect(f.session.getSnapshot().commandAcknowledged).toBe(false);
    await vi.advanceTimersByTimeAsync(299);
    expect(f.reads).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(1);
    await Promise.all([first, second, third, fourth, fifth]);
    expect(f.reads).toHaveLength(1);
    expect(f.session.getSnapshot().commandAcknowledged).toBe(true);
    await f.session.disconnect();
  });
  it('does not add cooldown after a slow apply or lose disjoint fields', async () => {
    vi.useFakeTimers();
    const f = await tuningFixture();
    const gate = deferred();
    f.blockApply(gate.promise);
    const a = f.session.updateConfiguration(f.value(2));
    await tick();
    const b = f.session.updateConfiguration(f.value(2, 77));
    const c = f.session.updateConfiguration(f.value(9, 77));
    await vi.advanceTimersByTimeAsync(250);
    gate.resolve();
    await tick();
    expect(f.writes.map((w) => w.target)).toEqual([f.value(2), f.value(9, 77)]);
    expect(f.writes[1]!.at - f.writes[0]!.at).toBe(250);
    await vi.advanceTimersByTimeAsync(300);
    await Promise.all([a, b, c]);
    await f.session.disconnect();
  });
  it('cancels quiet-window readback when new input arrives', async () => {
    vi.useFakeTimers();
    const f = await tuningFixture();
    const a = f.session.updateConfiguration(f.value(2));
    await tick();
    await vi.advanceTimersByTimeAsync(200);
    const b = f.session.updateConfiguration(f.value(3));
    await tick();
    await vi.advanceTimersByTimeAsync(299);
    expect(f.reads).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(1);
    await Promise.all([a, b]);
    expect(f.reads).toHaveLength(1);
    await f.session.disconnect();
  });
  it('keeps transactions FIFO and seals pending updates before each barrier', async () => {
    vi.useFakeTimers();
    const f = await tuningFixture();
    const gate = deferred();
    f.blockApply(gate.promise);
    const a = f.session.updateConfiguration(f.value(2));
    await tick();
    const b = f.session.updateConfiguration(f.value(3));
    const c = f.session.updateConfiguration(f.value(3, 0, 1));
    const d = f.session.updateConfiguration(f.value(4, 0, 1));
    const e = f.session.updateConfiguration(f.value(4, 0, 2));
    gate.resolve();
    await vi.runAllTimersAsync();
    await Promise.all([a, b, c, d, e]);
    expect(f.writes.map((w) => w.target)).toEqual([
      f.value(2),
      f.value(3),
      f.value(3, 0, 1),
      f.value(4, 0, 1),
      f.value(4, 0, 2),
    ]);
    expect(f.reads).toHaveLength(1);
    await f.session.disconnect();
  });
  it('protects newer UI state during an already-running readback', async () => {
    vi.useFakeTimers();
    const f = await tuningFixture();
    const gate = deferred();
    f.blockRead(gate.promise);
    const a = f.session.updateConfiguration(f.value(2));
    await tick();
    await vi.advanceTimersByTimeAsync(300);
    const b = f.session.updateConfiguration(f.value(3));
    await tick();
    expect(f.writes).toHaveLength(1);
    gate.resolve();
    await tick();
    expect(f.session.getSnapshot().configuration).toEqual(f.value(3));
    expect(f.session.getSnapshot().commandAcknowledged).toBe(false);
    await vi.advanceTimersByTimeAsync(300);
    await Promise.all([a, b]);
    expect(f.writes[1]!.base).toEqual(f.value(2));
    expect(f.reads).toHaveLength(2);
    await f.session.disconnect();
  });
  it.each(['reset', 'refresh'] as const)('silently discards queued input for %s', async (kind) => {
    vi.useFakeTimers();
    const f = await tuningFixture();
    const gate = deferred();
    f.blockApply(gate.promise);
    const a = f.session.updateConfiguration(f.value(2));
    await tick();
    const b = f.session.updateConfiguration(f.value(3));
    const boundary =
      kind === 'reset' ? f.session.resetConfiguration() : f.session.refreshConfiguration(true);
    await expect(b).resolves.toBeUndefined();
    gate.resolve();
    await vi.runAllTimersAsync();
    await Promise.all([a, boundary]);
    expect(f.writes.map((w) => w.target.value)).toEqual([2]);
    expect(f.session.getSnapshot()).toMatchObject({ errorMessage: '', saving: false });
    await f.session.disconnect();
  });
  it('flushes pending writes before maintenance without waiting for throttle', async () => {
    vi.useFakeTimers();
    const f = await tuningFixture();
    const a = f.session.updateConfiguration(f.value(2));
    await tick();
    const b = f.session.updateConfiguration(f.value(3));
    let seen: number[] = [];
    const maintenance = f.session.runExclusive('ota', async () => {
      seen = f.writes.map((w) => w.target.value);
    });
    await tick();
    expect(seen).toEqual([2, 3]);
    await Promise.all([a, b, maintenance]);
    expect(f.reads).toHaveLength(0);
    expect(f.session.getSnapshot().mode).toBe('recovering');
    await f.session.disconnect();
  });
  it('cancels pending work on disconnect and never replays it on reconnect', async () => {
    vi.useFakeTimers();
    const f = await tuningFixture();
    const a = f.session.updateConfiguration(f.value(2)).catch((e: unknown) => e);
    await tick();
    const b = f.session.updateConfiguration(f.value(3)).catch((e: unknown) => e);
    await f.session.disconnect();
    await vi.runAllTimersAsync();
    expect(await b).toBeInstanceOf(Error);
    await a;
    await f.session.connect();
    await vi.runAllTimersAsync();
    expect(f.writes.map((w) => w.target.value)).toEqual([2]);
    expect(f.session.getSnapshot().errorMessage).toBe('');
    await f.session.disconnect();
  });
  it('rejects queued callers on write failure and does not replay their values', async () => {
    vi.useFakeTimers();
    const f = await tuningFixture();
    const gate = deferred();
    f.blockApply(gate.promise);
    const a = f.session.updateConfiguration(f.value(2)).catch((e: unknown) => e);
    await tick();
    const b = f.session.updateConfiguration(f.value(3)).catch((e: unknown) => e);
    f.fail();
    gate.resolve();
    await vi.runAllTimersAsync();
    expect(await a).toBeInstanceOf(Error);
    expect(await b).toBeInstanceOf(Error);
    expect(f.writes.map((w) => w.target.value)).toEqual([2]);
    expect(f.session.getSnapshot()).toMatchObject({
      conflicted: true,
      saving: false,
      errorMessage: 'Write failed',
    });
    await expect(f.session.updateConfiguration(f.value(4))).rejects.toThrow(/reload/i);
    await f.session.disconnect();
  });
});

describe('coalescing boundary coverage', () => {
  it('flushes queued preview edits before a separate save', async () => {
    vi.useFakeTimers();
    const f = await tuningFixture(true);
    const first = f.session.updateConfiguration(f.value(2));
    await tick();
    const next = f.session.updateConfiguration(f.value(3));
    await f.session.saveConfiguration();
    await Promise.all([first, next]);
    expect(f.writes.map((w) => w.target.value)).toEqual([2, 3]);
    expect(f.session.getSnapshot()).toMatchObject({
      deviceConfiguration: f.value(3),
      saving: false,
      dirty: false,
    });
    expect(vi.getTimerCount()).toBe(0);
    await f.session.disconnect();
  });
  it('stops queued writes when the final device read fails', async () => {
    vi.useFakeTimers();
    const f = await tuningFixture();
    let rejectRead!: (e: Error) => void;
    f.blockRead(
      new Promise<void>((_, reject) => {
        rejectRead = reject;
      }),
    );
    const first = f.session.updateConfiguration(f.value(2)).catch((e: unknown) => e);
    await tick();
    await vi.advanceTimersByTimeAsync(300);
    const next = f.session.updateConfiguration(f.value(3)).catch((e: unknown) => e);
    await tick();
    rejectRead(new Error('Read failed'));
    await vi.runAllTimersAsync();
    await first;
    expect(await next).toBeInstanceOf(Error);
    expect(f.writes).toHaveLength(1);
    expect(f.session.getSnapshot()).toMatchObject({
      errorMessage: 'Read failed',
      conflicted: true,
      saving: false,
    });
    await f.session.disconnect();
  });
  it('classifies GX parameter edits without coalescing transactions or CPI table changes', async () => {
    const { createSimulatedGxMice } = await import('@gx-gaming/gx-mouse/simulator');
    const { definitions, client } = await createSimulatedGxMice();
    const definition = definitions[0]!;
    try {
      await definition.connect();
      const original = await definition.configuration.read();
      const parameters = structuredClone(original);
      const s = parameters.profiles[0]!.settings;
      s.lighting.brightness = 40;
      s.reportRate = 500;
      s.activeCpiStage = 2;
      s.sensor.debounceMs = 8;
      expect(definition.canCoalesceUpdate?.(original, parameters)).toBe(true);
      for (const change of [
        (v: typeof original) => {
          v.activeProfileId = 'profile-2';
        },
        (v: typeof original) => {
          v.profiles[0]!.name = 'Renamed';
        },
        (v: typeof original) => {
          v.profiles.pop();
        },
        (v: typeof original) => {
          v.profiles.push({ ...structuredClone(v.profiles[0]!), id: 'profile-2' });
        },
        (v: typeof original) => {
          v.profiles[0]!.settings.buttons[3]!.action = 'forward';
        },
        (v: typeof original) => {
          v.macros[0]!.name = 'Renamed';
        },
        (v: typeof original) => {
          v.profiles[0]!.settings.cpiStages[0]!.x = 850;
        },
        (v: typeof original) => {
          v.profiles[0]!.settings.linkCpiAxes = false;
        },
      ]) {
        const value = structuredClone(original);
        change(value);
        expect(definition.canCoalesceUpdate?.(original, value)).toBe(false);
      }
    } finally {
      await client.close();
    }
  });
});

describe('flush failures', () => {
  it.each(['save', 'maintenance'] as const)(
    'does not execute %s after a queued flush fails',
    async (boundary) => {
      vi.useFakeTimers();
      const f = await tuningFixture(boundary === 'save');
      const gate = deferred();
      f.blockApply(gate.promise);
      const first = f.session.updateConfiguration(f.value(2)).catch((e: unknown) => e);
      await tick();
      const queued = f.session.updateConfiguration(f.value(3)).catch((e: unknown) => e);
      let entered = false;
      const action = (
        boundary === 'save'
          ? f.session.saveConfiguration()
          : f.session.runExclusive('ota', async () => {
              entered = true;
            })
      ).catch((e: unknown) => e);
      f.fail();
      gate.resolve();
      await vi.runAllTimersAsync();
      expect(await first).toBeInstanceOf(Error);
      expect(await queued).toBeInstanceOf(Error);
      expect(await action).toBeInstanceOf(Error);
      expect(entered).toBe(false);
      expect(f.writes.map((w) => w.target.value)).toEqual([2]);
      expect(f.session.getSnapshot().errorMessage).toBe('Write failed');
      await f.session.disconnect();
    },
  );
});

describe('reviewed scheduler races', () => {
  it('keeps the complete explicit refresh, including status I/O, ahead of newer writes', async () => {
    vi.useFakeTimers();
    const f = await tuningFixture();
    const gate = deferred();
    f.definition.readStatus = async () => {
      await gate.promise;
      return {};
    };
    const refresh = f.session.refreshConfiguration(true);
    await tick();
    const update = f.session.updateConfiguration(f.value(2));
    await tick();
    expect(f.session.getSnapshot().configuration.value).toBe(2);
    expect(f.writes).toHaveLength(0);
    gate.resolve();
    await refresh;
    await vi.runAllTimersAsync();
    await update;
    expect(f.reads).toHaveLength(2);
    expect(f.session.getSnapshot()).toMatchObject({
      deviceConfiguration: f.value(2),
      commandAcknowledged: true,
      saving: false,
    });
    await f.session.disconnect();
  });
  it('does not let a reentrant edit erase a flush failure and permit saving', async () => {
    vi.useFakeTimers();
    const f = await tuningFixture(true);
    const gate = deferred();
    f.blockApply(gate.promise);
    const commit = vi.spyOn(f.definition.configuration, 'commit');
    const first = f.session.updateConfiguration(f.value(2)).catch((e: unknown) => e);
    await tick();
    const queued = f.session.updateConfiguration(f.value(3)).catch((e: unknown) => e);
    const save = f.session.saveConfiguration().catch((e: unknown) => e);
    let reentered: Promise<unknown> | undefined;
    const off = f.session.subscribe((snapshot) => {
      if (snapshot.errorMessage === 'Write failed' && !reentered)
        reentered = f.session.updateConfiguration(f.value(4)).catch((e: unknown) => e);
    });
    f.fail();
    gate.resolve();
    await vi.runAllTimersAsync();
    await Promise.all([first, queued, reentered]);
    expect(await save).toBeInstanceOf(Error);
    expect(commit).not.toHaveBeenCalled();
    off();
    await f.session.disconnect();
  });
});
