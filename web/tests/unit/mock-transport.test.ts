import { describe, expect, it } from 'vitest';
import {
  createDefaultConfiguration,
  getActiveProfile,
  replaceActiveProfileSettings,
} from '../../src/device/mouse-configuration';
import { MockTransport } from '../../src/transport/mock-transport';

describe('MockTransport', () => {
  it('returns a capability-driven mouse snapshot', async () => {
    const transport = new MockTransport();
    const snapshot = await transport.connect();

    expect(snapshot.device.kind).toBe('mouse');
    expect(snapshot.capabilities.reportRates).toContain(1000);
    expect(snapshot.capabilities.reportRates).toContain(8000);
    expect(snapshot.capabilities.buttonIds).toHaveLength(5);
    expect(getActiveProfile(snapshot.configuration).settings.cpiStages[2]!.x).toBe(1600);
  });

  it('commits a configuration after connecting', async () => {
    const transport = new MockTransport();
    const snapshot = await transport.connect();
    const profile = getActiveProfile(snapshot.configuration);
    const nextConfiguration = replaceActiveProfileSettings(snapshot.configuration, {
      ...profile.settings,
      reportRate: 500,
    });

    await transport.applyMouseConfiguration(nextConfiguration);
    const committed = await transport.commitMouseConfiguration(nextConfiguration);

    expect(committed).toEqual(nextConfiguration);
  });

  it('rejects configuration writes before connecting', async () => {
    const transport = new MockTransport();

    await expect(
      transport.applyMouseConfiguration(
        createDefaultConfiguration(['left', 'right', 'middle', 'back', 'forward'], 3),
      ),
    ).rejects.toThrow('not connected');
  });
});
