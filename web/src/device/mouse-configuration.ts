import type {
  CpiStage,
  MouseButtonBinding,
  MouseButtonId,
  MouseConfiguration,
  MouseLightingSettings,
  MouseMacro,
  MouseProfile,
  MouseProfileSettings,
} from './models';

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
  buttonIds: readonly MouseButtonId[],
  reportRate = 1000,
): MouseProfileSettings => ({
  cpiStages: createDefaultCpiStages(),
  activeCpiStage: 3,
  linkCpiAxes: true,
  reportRate,
  sensor: {
    liftOffDistance: 1,
    motionSync: true,
    angleSnapping: false,
    rippleControl: false,
    debounceMs: 4,
  },
  buttons: buttonIds.map((buttonId) => ({ buttonId, action: defaultBindings[buttonId] })),
  lighting: createDefaultLighting(),
});

export const createDefaultConfiguration = (
  buttonIds: readonly MouseButtonId[],
  profileCount: number,
  reportRate = 1000,
): MouseConfiguration => {
  const initialProfileCount = Math.min(3, Math.max(1, profileCount));
  const profiles: MouseProfile[] = Array.from({ length: initialProfileCount }, (_, index) => ({
    id: `profile-${index + 1}`,
    name: `Profile ${index + 1}`,
    settings: createDefaultProfileSettings(buttonIds, reportRate),
  }));

  return {
    activeProfileId: profiles[0]?.id ?? 'profile-1',
    profiles,
    macros: [],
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
  activeProfileId: configuration.activeProfileId,
  profiles: configuration.profiles.map((profile) => ({
    ...profile,
    settings: cloneProfileSettings(profile.settings),
  })),
  macros: configuration.macros.map(cloneMacro),
});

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
