import type {
  CpiStage,
  MouseCapabilities,
  MouseButtonBinding,
  MouseButtonId,
  MouseConfiguration,
  MouseLightingSettings,
  MouseMacro,
  MouseProfile,
  MouseProfileSettings,
} from './types.js';

const defaultBindings: Readonly<Record<MouseButtonId, MouseButtonBinding['action']>> = {
  left: 'primary-click',
  right: 'secondary-click',
  middle: 'middle-click',
  back: 'back',
  forward: 'forward',
};

export const createDefaultCpiStages = (values = [400, 800, 1600, 3200, 6400]): CpiStage[] =>
  values.map((value, index) => ({ id: index + 1, enabled: true, x: value, y: value }));

export const createDefaultLighting = (): MouseLightingSettings => ({
  enabled: true,
  effect: 'static',
  color: '#f5f5f5',
  brightness: 70,
  speed: 50,
  idleTimeoutMinutes: 10,
  profileLinked: true,
});

export const createDefaultProfileSettings = (
  capabilities: MouseCapabilities,
  requestedRate = 1000,
): MouseProfileSettings => {
  const { cpi, sensor } = capabilities;
  const values = [400, 800, 1600, 3200, 6400]
    .filter((value) => value >= cpi.min && value <= cpi.max && (value - cpi.min) % cpi.step === 0)
    .slice(0, cpi.maxStages);
  if (values.length === 0) values.push(cpi.min);
  const stages = createDefaultCpiStages(values);
  const reportRate = capabilities.reportRates.includes(requestedRate)
    ? requestedRate
    : (capabilities.reportRates[0] ?? 125);
  return {
    cpiStages: stages,
    activeCpiStage: stages[Math.min(2, stages.length - 1)]!.id,
    linkCpiAxes: true,
    reportRate,
    sensor: {
      liftOffDistance: sensor.liftOffDistances[0] ?? 0,
      motionSync: sensor.motionSync,
      angleSnapping: false,
      rippleControl: false,
      debounceMs: Math.min(
        sensor.debounce.max,
        Math.max(
          sensor.debounce.min,
          sensor.debounce.min +
            Math.round((4 - sensor.debounce.min) / sensor.debounce.step) * sensor.debounce.step,
        ),
      ),
    },
    buttons: capabilities.buttonIds.map((buttonId) => ({
      buttonId,
      action: defaultBindings[buttonId],
    })),
    lighting: {
      ...createDefaultLighting(),
      enabled: capabilities.rgbZoneCount > 0,
      effect: capabilities.lightingEffects.includes('static')
        ? 'static'
        : (capabilities.lightingEffects[0] ?? 'off'),
    },
  };
};

export const createDefaultConfiguration = (
  capabilities: MouseCapabilities,
  reportRate = 1000,
): MouseConfiguration => {
  const count = Math.min(3, Math.max(1, capabilities.profileCount));
  const profiles: MouseProfile[] = Array.from({ length: count }, (_, index) => ({
    id: `profile-${index + 1}`,
    name: `Profile ${index + 1}`,
    settings: createDefaultProfileSettings(capabilities, reportRate),
  }));
  return {
    activeProfileId: profiles[0]!.id,
    profiles,
    macros: [],
    ...(capabilities.power
      ? {
          power: {
            idleSeconds: 0xffffffff,
            sleepSeconds: 0xffffffff,
            wakeSources: 0,
            ledOffSeconds: 0xffffffff,
          },
        }
      : {}),
  };
};

export const cloneProfileSettings = (settings: MouseProfileSettings): MouseProfileSettings => ({
  cpiStages: settings.cpiStages.map((stage) => ({ ...stage })),
  activeCpiStage: settings.activeCpiStage,
  linkCpiAxes: settings.linkCpiAxes,
  reportRate: settings.reportRate,
  sensor: { ...settings.sensor },
  buttons: settings.buttons.map((binding) => ({ ...binding })),
  lighting: { ...settings.lighting },
});

const cloneMacro = (macro: MouseMacro): MouseMacro => ({
  ...macro,
  actions: macro.actions.map((action) => ({ ...action })),
});

export const cloneMouseConfiguration = (configuration: MouseConfiguration): MouseConfiguration => ({
  ...(configuration.power ? { power: { ...configuration.power } } : {}),
  activeProfileId: configuration.activeProfileId,
  profiles: configuration.profiles.map((profile) => ({
    ...profile,
    settings: cloneProfileSettings(profile.settings),
  })),
  macros: configuration.macros.map(cloneMacro),
});

// Mouse configurations contain plain records and arrays; key order has no meaning.
function equalValue(left: unknown, right: unknown): boolean {
  if (Object.is(left, right)) return true;
  if (Array.isArray(left) || Array.isArray(right))
    return (
      Array.isArray(left) &&
      Array.isArray(right) &&
      left.length === right.length &&
      left.every((value, index) => equalValue(value, right[index]))
    );
  if (!left || !right || typeof left !== 'object' || typeof right !== 'object') return false;
  const a = left as Record<string, unknown>;
  const b = right as Record<string, unknown>;
  const keys = Object.keys(a);
  return (
    keys.length === Object.keys(b).length &&
    keys.every((key) => Object.hasOwn(b, key) && equalValue(a[key], b[key]))
  );
}

export const equalMouseConfigurations = (
  left: MouseConfiguration,
  right: MouseConfiguration,
): boolean => equalValue(left, right);

export const getActiveProfile = (configuration: MouseConfiguration): MouseProfile =>
  configuration.profiles.find(({ id }) => id === configuration.activeProfileId) ??
  configuration.profiles[0]!;

export const replaceActiveProfileSettings = (
  configuration: MouseConfiguration,
  settings: MouseProfileSettings,
): MouseConfiguration => ({
  ...cloneMouseConfiguration(configuration),
  profiles: configuration.profiles.map((profile) =>
    profile.id === configuration.activeProfileId
      ? { ...profile, settings: cloneProfileSettings(settings) }
      : { ...profile, settings: cloneProfileSettings(profile.settings) },
  ),
});

export { equalValue as equalConfigurationValues };
