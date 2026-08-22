import { describe, expect, it } from 'vitest';
import { createDeviceRegistry } from '../../src/device/device-registry';
import {
  getActiveProfile,
  replaceActiveProfileSettings,
} from '../../src/device/mouse-configuration';
import { createMockTransports } from '../../src/transport/mock-transport';

describe('DeviceRegistry', () => {
  it('keeps configuration and dirty state isolated for multiple mice', async () => {
    const registry = createDeviceRegistry(createMockTransports());
    await registry.initialize();

    expect(registry.sessions.value).toHaveLength(2);
    expect(registry.connectedCount.value).toBe(2);

    const falcon = registry.sessions.value[0]!;
    const vector = registry.sessions.value[1]!;

    const falconProfile = getActiveProfile(falcon.configuration);
    const updatedFalcon = replaceActiveProfileSettings(falcon.configuration, {
      ...falconProfile.settings,
      cpiStages: falconProfile.settings.cpiStages.map((stage) =>
        stage.id === falconProfile.settings.activeCpiStage ? { ...stage, x: 3200, y: 3200 } : stage,
      ),
    });
    await registry.updateMouseConfiguration(falcon.device.id, updatedFalcon);

    expect(getActiveProfile(falcon.configuration).settings.cpiStages[2]!.x).toBe(3200);
    expect(falcon.dirty).toBe(true);
    expect(getActiveProfile(vector.configuration).settings.cpiStages[1]!.x).toBe(800);
    expect(vector.dirty).toBe(false);

    await registry.saveMouseConfiguration(falcon.device.id);

    expect(falcon.dirty).toBe(false);
    expect(getActiveProfile(vector.configuration).settings.cpiStages[1]!.x).toBe(800);
  });
});
