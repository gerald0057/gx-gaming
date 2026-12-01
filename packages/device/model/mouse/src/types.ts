export type MouseButtonId = 'left' | 'right' | 'middle' | 'back' | 'forward';

export type MouseBindingAction =
  | 'primary-click'
  | 'secondary-click'
  | 'middle-click'
  | 'back'
  | 'forward'
  | 'keyboard'
  | 'media-play-pause'
  | 'media-volume-up'
  | 'media-volume-down'
  | 'cpi-cycle'
  | 'cpi-up'
  | 'cpi-down'
  | 'cpi-clutch'
  | 'profile-cycle'
  | 'lighting-toggle'
  | 'macro'
  | 'disabled';

export interface MouseButtonBinding {
  buttonId: MouseButtonId;
  action: MouseBindingAction;
  value?: string | undefined;
}

export interface CpiStage {
  id: number;
  enabled: boolean;
  x: number;
  y: number;
}

export interface MouseSensorSettings {
  liftOffDistance: number;
  motionSync: boolean;
  angleSnapping: boolean;
  rippleControl: boolean;
  debounceMs: number;
}

export type LightingEffect = 'off' | 'static' | 'breathing' | 'spectrum' | 'reactive';

export interface MouseLightingSettings {
  enabled: boolean;
  effect: LightingEffect;
  color: string;
  brightness: number;
  speed: number;
  idleTimeoutMinutes: number;
  profileLinked: boolean;
}

export interface MouseProfileSettings {
  cpiStages: CpiStage[];
  activeCpiStage: number;
  linkCpiAxes: boolean;
  reportRate: number;
  sensor: MouseSensorSettings;
  buttons: MouseButtonBinding[];
  lighting: MouseLightingSettings;
}

export interface MouseProfile {
  id: string;
  name: string;
  settings: MouseProfileSettings;
}

export type MacroRepeatMode = 'once' | 'count' | 'while-pressed' | 'toggle';
export type MacroActionType = 'key-down' | 'key-up' | 'mouse-down' | 'mouse-up' | 'wheel' | 'delay';

export interface MouseMacroAction {
  id: string;
  type: MacroActionType;
  value: string | number;
}

export interface MouseMacro {
  id: string;
  name: string;
  repeatMode: MacroRepeatMode;
  repeatCount: number;
  actions: MouseMacroAction[];
}

export interface MouseCapabilities {
  cpi: {
    min: number;
    max: number;
    step: number;
    maxStages: number;
    independentAxes: boolean;
  };
  reportRates: readonly number[];
  profileCount: number;
  buttonIds: readonly MouseButtonId[];
  rgbZoneCount: number;
  lightingEffects: readonly LightingEffect[];
  sensor: {
    liftOffDistances: readonly number[];
    motionSync: boolean;
    angleSnapping: boolean;
    rippleControl: boolean;
    debounce: { min: number; max: number; step: number };
  };
  macros: {
    maxCount: number;
    maxActionsPerMacro: number;
    totalStorageBytes: number;
    repeatModes: readonly MacroRepeatMode[];
  };
  onboardStorageBytes: number;
}

export interface MouseConfiguration {
  activeProfileId: string;
  profiles: MouseProfile[];
  macros: MouseMacro[];
}
