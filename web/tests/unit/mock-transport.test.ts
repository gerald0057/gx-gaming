import { describe, expect, it } from 'vitest';
import { MockTransport } from '../../src/transport/mock-transport';

describe('MockTransport', () => {
  it('returns a capability-driven mouse snapshot', async () => {
    const transport = new MockTransport();
    const snapshot = await transport.connect();

    expect(snapshot.device.kind).toBe('mouse');
    expect(snapshot.capabilities.reportRates).toContain(1000);
    expect(snapshot.configuration.cpi).toBe(1600);
  });

  it('commits a configuration after connecting', async () => {
    const transport = new MockTransport();
    const snapshot = await transport.connect();
    const nextConfiguration = {
      ...snapshot.configuration,
      cpi: 3200,
      reportRate: 500,
    };

    await transport.applyMouseConfiguration(nextConfiguration);
    const committed = await transport.commitMouseConfiguration(nextConfiguration);

    expect(committed).toEqual(nextConfiguration);
  });

  it('rejects configuration writes before connecting', async () => {
    const transport = new MockTransport();

    await expect(
      transport.applyMouseConfiguration({
        cpi: 800,
        reportRate: 1000,
        activeProfile: 1,
      }),
    ).rejects.toThrow('not connected');
  });
});
