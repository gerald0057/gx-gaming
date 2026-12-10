import { afterEach, describe, expect, it } from 'vitest';
import { effectScope } from 'vue';
import { createDeviceManager, createDeviceSession } from '@gx-gaming/device-runtime';
import { createReferenceMouseDefinitions } from '@gx-gaming/reference-mouse';
import { useDeviceRegistry } from '../../src/bindings/vue/use-device-registry';

function gate() {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => (resolve = done));
  return { promise, resolve };
}
const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
});
async function fixture() {
  const definition = createReferenceMouseDefinitions()[0]!;
  const session = createDeviceSession(definition);
  const manager = createDeviceManager([session]);
  const scope = effectScope();
  const registry = scope.run(() => useDeviceRegistry(manager))!;
  cleanups.push(async () => {
    scope.stop();
    await manager.dispose();
  });
  await session.connect();
  return { definition, session, manager, registry, scope, uid: session.uid };
}
async function pauseRead(x: Awaited<ReturnType<typeof fixture>>) {
  const started = gate();
  const finish = gate();
  const read = x.definition.configuration.read.bind(x.definition.configuration);
  x.definition.configuration.read = async (source) => {
    const value = await read(source);
    started.resolve();
    await finish.promise;
    return value;
  };
  const operation = x.registry.refreshConfiguration(x.uid);
  await started.promise;
  return { operation, finish };
}
async function rediscover(x: Awaited<ReturnType<typeof fixture>>) {
  await x.manager.remove(x.uid);
  const next = createDeviceSession(createReferenceMouseDefinitions()[0]!);
  x.manager.add(next);
  await next.connect();
  expect(next.uid).toBe(x.uid);
  return next;
}

describe('device registry error ownership', () => {
  it('keeps an idle rediscovery of the same UID ready without an error', async () => {
    const x = await fixture();
    await rediscover(x);
    await rediscover(x);
    expect(x.registry.sessions.value[0]).toMatchObject({
      connectionState: 'ready',
      errorMessage: '',
    });
  });

  it('does not attach a removed session cancellation to a replacement with the same UID', async () => {
    const x = await fixture();
    const { operation, finish } = await pauseRead(x);
    try {
      const next = await rediscover(x);
      finish.resolve();
      await operation;
      expect(next.getSnapshot().errorMessage).toBe('');
      expect(x.registry.sessions.value[0]!.errorMessage).toBe('');
      await rediscover(x);
      expect(x.registry.sessions.value[0]!.errorMessage).toBe('');
    } finally {
      finish.resolve();
      await operation;
    }
  });

  it('drops a completed binding error when the owning session is replaced', async () => {
    const x = await fixture();
    x.definition.configuration.read = async () => {
      throw new Error('Current device read failed');
    };
    await x.registry.refreshConfiguration(x.uid);
    expect(x.registry.sessions.value[0]!.errorMessage).toBe('Current device read failed');
    await rediscover(x);
    expect(x.registry.sessions.value[0]!.errorMessage).toBe('');
  });

  it('ignores old operations across disconnect and reconnect of the same session instance', async () => {
    const x = await fixture();
    const { operation, finish } = await pauseRead(x);
    try {
      await x.session.disconnect();
      const connecting = x.session.connect();
      finish.resolve();
      await Promise.all([operation, connecting]);
      expect(x.session.getSnapshot().connectionState).toBe('ready');
      expect(x.session.getSnapshot().errorMessage).toBe('');
      expect(x.registry.sessions.value[0]!.errorMessage).toBe('');
    } finally {
      finish.resolve();
      await operation;
    }
  });

  it('preserves a current session read error and clears it after a successful refresh', async () => {
    const x = await fixture();
    const read = x.definition.configuration.read.bind(x.definition.configuration);
    x.definition.configuration.read = async () => {
      throw new Error('Current device read failed');
    };
    await x.registry.refreshConfiguration(x.uid);
    expect(x.registry.sessions.value[0]!.errorMessage).toBe('Current device read failed');
    x.definition.configuration.read = read;
    await x.registry.refreshConfiguration(x.uid);
    expect(x.registry.sessions.value[0]!.errorMessage).toBe('');
  });

  it('preserves a connection failure reported by the current session', async () => {
    const x = await fixture();
    await x.session.disconnect();
    x.definition.connect = async () => {
      throw new Error('Current device connection failed');
    };
    await expect(x.session.connect()).rejects.toThrow('Current device connection failed');
    expect(x.registry.sessions.value[0]).toMatchObject({
      connectionState: 'error',
      errorMessage: 'Current device connection failed',
    });
  });

  it('does not publish a late operation result after the Vue scope is disposed', async () => {
    const x = await fixture();
    const { operation, finish } = await pauseRead(x);
    const before = x.registry.sessions.value;
    x.scope.stop();
    await x.session.disconnect();
    finish.resolve();
    await operation;
    expect(x.registry.sessions.value).toBe(before);
  });
});
