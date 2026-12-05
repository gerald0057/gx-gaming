import type { MouseBindingAction, MouseCapabilities, MouseConfiguration } from './types.js';

function requireValue(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

function record(value: unknown, name: string): Record<string, unknown> {
  requireValue(
    value !== null && typeof value === 'object' && !Array.isArray(value),
    `Invalid ${name}`,
  );
  return value as Record<string, unknown>;
}

function array(value: unknown, name: string): unknown[] {
  requireValue(Array.isArray(value), `Invalid ${name}`);
  return value;
}

function integer(value: unknown, min: number, max: number, name: string, step = 1): void {
  requireValue(
    typeof value === 'number' &&
      Number.isSafeInteger(value) &&
      value >= min &&
      value <= max &&
      (value - min) % step === 0,
    `Invalid ${name}`,
  );
}

const bindingActions: readonly MouseBindingAction[] = [
  'primary-click',
  'secondary-click',
  'middle-click',
  'back',
  'forward',
  'keyboard',
  'media-play-pause',
  'media-volume-up',
  'media-volume-down',
  'cpi-cycle',
  'cpi-up',
  'cpi-down',
  'cpi-clutch',
  'profile-cycle',
  'lighting-toggle',
  'macro',
  'disabled',
  'device-action',
];

/** Model validation is shared by imports, defaults, editing and protocol results. */
export function validateMouseConfiguration(
  value: unknown,
  capabilities: MouseCapabilities,
): asserts value is MouseConfiguration {
  const config = record(value, 'configuration');
  const profiles = array(config.profiles, 'profiles');
  requireValue(
    profiles.length > 0 && profiles.length <= capabilities.profileCount,
    'Invalid profile count',
  );
  const profileIds = profiles.map((p) => record(p, 'profile').id);
  requireValue(
    profileIds.every((id) => typeof id === 'string' && id.length > 0) &&
      new Set(profileIds).size === profileIds.length,
    'Invalid profile IDs',
  );
  requireValue(profileIds.includes(config.activeProfileId), 'Invalid active profile');

  const macros = array(config.macros, 'macros');
  requireValue(macros.length <= capabilities.macros.maxCount, 'Macro count exceeds capability');
  const macroIds = new Set<string>();
  for (const item of macros) {
    const macro = record(item, 'macro');
    requireValue(
      typeof macro.id === 'string' && macro.id.length > 0 && !macroIds.has(macro.id),
      'Invalid macro ID',
    );
    macroIds.add(macro.id);
    requireValue(typeof macro.name === 'string', 'Invalid macro name');
    requireValue(
      capabilities.macros.repeatModes.some((mode) => mode === macro.repeatMode),
      'Unsupported macro repeat mode',
    );
    integer(macro.repeatCount, 1, Number.MAX_SAFE_INTEGER, 'macro repeat count');
    const actions = array(macro.actions, 'macro actions');
    requireValue(
      actions.length <= capabilities.macros.maxActionsPerMacro,
      'Macro action count exceeds capability',
    );
    const actionIds = new Set<string>();
    for (const item of actions) {
      const action = record(item, 'macro action');
      requireValue(typeof action.id === 'string' && !actionIds.has(action.id), 'Invalid action ID');
      actionIds.add(action.id);
      requireValue(
        [
          'key-down',
          'key-up',
          'mouse-down',
          'mouse-up',
          'wheel',
          'delay',
          'device-action',
        ].includes(String(action.type)),
        'Invalid macro action',
      );
      if (action.delayBeforeMs !== undefined)
        integer(action.delayBeforeMs, 0, 65535, 'macro pre-delay');
      if (action.type === 'device-action') {
        const raw = record(action.deviceAction, 'raw macro action');
        integer(raw.delayMs, 0, 65535, 'macro delay');
        integer(raw.opcode, 1, 6, 'macro opcode');
        integer(raw.arg0, 0, 0xffffffff, 'macro arg0');
        integer(raw.arg1, 0, 0xffffffff, 'macro arg1');
      } else if (action.type === 'delay')
        integer(action.value, 0, Number.MAX_SAFE_INTEGER, 'macro delay');
      else if (action.type === 'wheel')
        integer(action.value, -Number.MAX_SAFE_INTEGER, Number.MAX_SAFE_INTEGER, 'wheel action');
      else
        requireValue(
          typeof action.value === 'string' && action.value.length > 0,
          'Invalid action value',
        );
    }
  }

  for (const item of profiles) {
    const profile = record(item, 'profile');
    requireValue(
      typeof profile.name === 'string' && profile.name.trim().length > 0,
      'Invalid profile name',
    );
    requireValue(
      new TextEncoder().encode(profile.name as string).length <=
        (capabilities.profileNameMaxBytes ?? 32),
      'Profile name exceeds the device byte limit',
    );
    const settings = record(profile.settings, 'profile settings');
    const stages = array(settings.cpiStages, 'CPI stages');
    requireValue(
      (stages.length > 0 || capabilities.access?.cpi === 0) &&
        stages.length <= capabilities.cpi.maxStages,
      'Invalid CPI stage count',
    );
    if (capabilities.cpi.editable === false) {
      requireValue(
        stages.length === capabilities.cpi.presets?.length,
        'Fixed CPI preset count cannot change',
      );
      stages.forEach((item, index) => {
        const preset = record(item, 'CPI preset');
        requireValue(
          preset.id === index + 1 &&
            preset.enabled === true &&
            preset.x === capabilities.cpi.presets![index] &&
            preset.y === preset.x,
          'Fixed CPI presets cannot be edited',
        );
      });
    }
    const stageIds = new Set<number>();
    let activeEnabled = false;
    for (const item of stages) {
      const stage = record(item, 'CPI stage');
      integer(stage.id, 1, Number.MAX_SAFE_INTEGER, 'CPI stage ID');
      requireValue(!stageIds.has(stage.id as number), 'Duplicate CPI stage ID');
      stageIds.add(stage.id as number);
      requireValue(typeof stage.enabled === 'boolean', 'Invalid CPI stage state');
      integer(stage.x, capabilities.cpi.min, capabilities.cpi.max, 'CPI X', capabilities.cpi.step);
      integer(stage.y, capabilities.cpi.min, capabilities.cpi.max, 'CPI Y', capabilities.cpi.step);
      requireValue(
        capabilities.cpi.independentAxes || stage.x === stage.y,
        'Independent CPI axes unsupported',
      );
      if (stage.id === settings.activeCpiStage && stage.enabled) activeEnabled = true;
    }
    requireValue(
      activeEnabled || (capabilities.access?.cpi === 0 && settings.activeCpiStage === 0),
      'Invalid active CPI stage',
    );
    requireValue(
      typeof settings.linkCpiAxes === 'boolean' &&
        (capabilities.cpi.independentAxes || settings.linkCpiAxes),
      'Invalid CPI axis link',
    );
    requireValue(
      (capabilities.access?.rate === 0 && settings.reportRate === 0) ||
        capabilities.reportRates.some((rate) => rate === settings.reportRate),
      'Unsupported report rate',
    );
    const sensor = record(settings.sensor, 'sensor settings');
    requireValue(
      typeof sensor.liftOffDistance === 'number' &&
        Number.isFinite(sensor.liftOffDistance) &&
        sensor.liftOffDistance >= 0 &&
        Math.abs(sensor.liftOffDistance * 1000 - Math.round(sensor.liftOffDistance * 1000)) < 1e-6,
      'Invalid lift-off distance',
    );
    requireValue(
      (capabilities.access !== undefined && !(capabilities.access.sensor & 2)) ||
        capabilities.sensor.liftOffDistances.length === 0 ||
        capabilities.sensor.liftOffDistances.some((value) => value === sensor.liftOffDistance),
      'Invalid lift-off distance',
    );
    for (const name of ['motionSync', 'angleSnapping', 'rippleControl'] as const) {
      requireValue(
        typeof sensor[name] === 'boolean' && (capabilities.sensor[name] || !sensor[name]),
        `Unsupported ${name}`,
      );
    }
    const debounce = capabilities.sensor.debounce;
    if (capabilities.access === undefined || capabilities.access.sensor & 32)
      integer(sensor.debounceMs, debounce.min, debounce.max, 'debounce', debounce.step);
    const buttons = array(settings.buttons, 'button bindings');
    requireValue(buttons.length === capabilities.buttonIds.length, 'Invalid button count');
    const buttonIds = new Set<unknown>();
    let hasPrimary = false;
    for (const item of buttons) {
      const binding = record(item, 'button binding');
      requireValue(
        capabilities.buttonIds.some((id) => id === binding.buttonId) &&
          !buttonIds.has(binding.buttonId),
        'Invalid button ID',
      );
      buttonIds.add(binding.buttonId);
      requireValue(
        bindingActions.some((action) => action === binding.action),
        'Invalid button action',
      );
      requireValue(
        binding.value === undefined || typeof binding.value === 'string',
        'Invalid binding value',
      );
      if (binding.action === 'device-action') {
        const raw = record(binding.deviceAction, 'raw button action');
        integer(raw.kind, 0, 13, 'action kind');
        for (const key of ['arg0', 'arg1', 'arg2']) integer(raw[key], 0, 0xffffffff, key);
      }
      if (binding.action === 'macro' && binding.value)
        requireValue(macroIds.has(binding.value as string), 'Unknown macro binding');
      if (
        binding.action === 'primary-click' ||
        (binding.action === 'device-action' &&
          (binding.deviceAction as { kind: number; arg0: number }).kind === 1 &&
          (binding.deviceAction as { arg0: number }).arg0 & 1)
      )
        hasPrimary = true;
    }
    requireValue(
      hasPrimary || capabilities.access?.buttons === 0,
      'At least one primary click binding is required',
    );
    const lighting = record(settings.lighting, 'lighting');
    requireValue(
      typeof lighting.enabled === 'boolean' && typeof lighting.profileLinked === 'boolean',
      'Invalid lighting state',
    );
    requireValue(
      (capabilities.access !== undefined &&
        !(capabilities.access.lighting & 4) &&
        lighting.effect === 'off') ||
        (capabilities.rgbZoneCount === 0 && !lighting.enabled && lighting.effect === 'off') ||
        capabilities.lightingEffects.some((effect) => effect === lighting.effect),
      'Unsupported lighting effect',
    );
    requireValue(
      typeof lighting.color === 'string' && /^#[0-9a-f]{6}$/i.test(lighting.color),
      'Invalid lighting color',
    );
    integer(lighting.brightness, 0, 100, 'brightness');
    if (capabilities.access === undefined || capabilities.access.lighting & 32)
      integer(
        lighting.speed,
        capabilities.lightingSpeed?.min ?? 0,
        capabilities.lightingSpeed?.max ?? 100,
        'lighting speed',
      );
    requireValue(
      typeof lighting.idleTimeoutMinutes === 'number' &&
        Number.isFinite(lighting.idleTimeoutMinutes) &&
        lighting.idleTimeoutMinutes >= 0 &&
        Math.abs(lighting.idleTimeoutMinutes * 60 - Math.round(lighting.idleTimeoutMinutes * 60)) <
          1e-6,
      'Invalid lighting idle timeout',
    );
  }
}
