import { effectScope } from 'vue';
import { describe, expect, it } from 'vitest';
import { createDeviceManager, createDeviceSession } from '@gx-gaming/device-runtime';
import { createReferenceMouseDefinitions } from '@gx-gaming/reference-mouse';
import { useDeviceRegistry } from '../../src/bindings/vue/use-device-registry';

describe('Vue device binding', () => {
  it('mirrors the supplied manager and detaches without closing externally owned sessions', async () => {
    const session = createDeviceSession(createReferenceMouseDefinitions()[0]!);
    const manager = createDeviceManager([session]);
    const scope = effectScope();
    const registry = scope.run(() => useDeviceRegistry(manager))!;
    await registry.initialize();
    expect(registry.sessions.value).toHaveLength(1);
    const draft = session.getSnapshot().configuration;
    draft.profiles[0]!.settings.reportRate = 500;
    await session.updateConfiguration(draft);
    expect(registry.sessions.value[0]!.configuration.profiles[0]!.settings.reportRate).toBe(500);
    scope.stop();
    draft.profiles[0]!.settings.reportRate = 250;
    await session.updateConfiguration(draft);
    expect(session.getSnapshot().connectionState).toBe('ready');
    expect(registry.sessions.value[0]!.configuration.profiles[0]!.settings.reportRate).toBe(500);
    await session.disconnect();
  });
});
