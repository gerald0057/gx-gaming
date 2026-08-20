import { describe, expect, it } from 'vitest';
import { createDeviceRegistry } from '../../src/device/device-registry';
import { createMockTransports } from '../../src/transport/mock-transport';

describe('DeviceRegistry', () => {
  it('keeps configuration and dirty state isolated for multiple mice', async () => {
    const registry = createDeviceRegistry(createMockTransports());
    await registry.initialize();

    expect(registry.sessions.value).toHaveLength(2);
    expect(registry.connectedCount.value).toBe(2);

    const falcon = registry.sessions.value[0]!;
    const vector = registry.sessions.value[1]!;

    await registry.updateMouseConfiguration(falcon.device.id, {
      ...falcon.configuration,
      cpi: 3200,
    });

    expect(falcon.configuration.cpi).toBe(3200);
    expect(falcon.dirty).toBe(true);
    expect(vector.configuration.cpi).toBe(800);
    expect(vector.dirty).toBe(false);

    await registry.saveMouseConfiguration(falcon.device.id);

    expect(falcon.dirty).toBe(false);
    expect(vector.configuration.cpi).toBe(800);
  });
});
