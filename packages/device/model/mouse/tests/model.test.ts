import { describe, expect, it } from 'vitest';
import { createDefaultConfiguration, validateMouseConfiguration } from '../src/index.js';

export const capabilities = {
  cpi: { min: 100, max: 26000, step: 100, maxStages: 4, independentAxes: false },
  reportRates: [125, 500, 1000, 2000],
  profileCount: 3,
  buttonIds: ['left', 'right', 'middle', 'back', 'forward'] as const,
  rgbZoneCount: 1,
  lightingEffects: ['off', 'static', 'breathing'] as const,
  sensor: {
    liftOffDistances: [1, 2],
    motionSync: true,
    angleSnapping: false,
    rippleControl: false,
    debounce: { min: 2, max: 12, step: 1 },
  },
  macros: {
    maxCount: 8,
    maxActionsPerMacro: 32,
    totalStorageBytes: 4096,
    repeatModes: ['once', 'count', 'while-pressed'] as const,
  },
  onboardStorageBytes: 16384,
};

describe('mouse configuration model', () => {
  it('creates valid defaults for every profile of a four-stage model', () => {
    const config = createDefaultConfiguration(capabilities, 2000);
    expect(config.profiles.map((p) => p.settings.cpiStages.length)).toEqual([4, 4, 4]);
    expect(() => validateMouseConfiguration(config, capabilities)).not.toThrow();
    config.profiles[0]!.settings.cpiStages[0]!.x = 1200;
    expect(config.profiles[1]!.settings.cpiStages[0]!.x).toBe(400);
  });

  it('rejects imported configuration outside capability limits', () => {
    const config = createDefaultConfiguration(capabilities);
    config.profiles[0]!.settings.reportRate = 8000;
    expect(() => validateMouseConfiguration(config, capabilities)).toThrow(/report rate/i);
    config.profiles[0]!.settings.reportRate = 1000;
    config.profiles[0]!.settings.cpiStages[0]!.x = 425;
    expect(() => validateMouseConfiguration(config, capabilities)).toThrow(/CPI/i);
  });

  it('rejects malformed imported profiles and missing active profile IDs', () => {
    expect(() =>
      validateMouseConfiguration(
        { profiles: [{}], macros: [], activeProfileId: 'x' },
        capabilities,
      ),
    ).toThrow();
    const config = createDefaultConfiguration(capabilities);
    config.activeProfileId = 'missing';
    expect(() => validateMouseConfiguration(config, capabilities)).toThrow(/active profile/i);
  });

  it('rejects unlinked axes for a model with linked-only sensitivity', () => {
    const config = createDefaultConfiguration(capabilities);
    config.profiles[0]!.settings.linkCpiAxes = false;
    expect(() => validateMouseConfiguration(config, capabilities)).toThrow(/axis link/i);
  });

  it('requires a numeric lift-off distance even if it is not configurable', () => {
    const fixed = { ...capabilities, sensor: { ...capabilities.sensor, liftOffDistances: [] } };
    const config = createDefaultConfiguration(fixed);
    const malformed = structuredClone(config) as unknown as {
      profiles: { settings: { sensor: Record<string, unknown> } }[];
    };
    delete malformed.profiles[0]!.settings.sensor.liftOffDistance;
    expect(() => validateMouseConfiguration(malformed, fixed)).toThrow(/lift-off distance/i);
  });
});
