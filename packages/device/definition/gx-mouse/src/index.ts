import { createConfigurationService } from '@gx-gaming/configuration';
import type { DeviceDefinition, DeviceSummary, DeviceStatus } from '@gx-gaming/device-contracts';
import {
  Command,
  Reader,
  MacroActionCodec,
  GxDeviceError,
  encodeRequest,
  type GxCapabilities,
  type GxClient,
  type GxCommand,
  type GxDeviceInfo,
  type GxRequest,
  type GxTarget,
} from '@gx-gaming/gx-protocol';
import {
  createDefaultConfiguration,
  equalConfigurationValues,
  createDefaultProfileSettings,
  validateMouseConfiguration,
  type MouseBindingAction,
  type MouseButtonId,
  type MouseCapabilities,
  type MouseConfiguration,
  type MouseMacro,
  type MouseProfile,
} from '@gx-gaming/mouse-model';
import {
  bindingFromWire,
  bindingToWire,
  feature,
  lightingFromWire,
  lightingToWire,
  macroFromWire,
  macroToWire,
  numericId,
  repeatModes,
  type MouseControls,
} from './mapping.js';
export * from './mapping.js';

export interface GxUsbIdentity {
  vendorId: number;
  productId: number;
  productName: string;
}
const uidText = (uid: Uint8Array) => [...uid].map((v) => v.toString(16).padStart(2, '0')).join('');
const same = equalConfigurationValues;
const batteryStatus = (data: { percent: number; charge: number }): DeviceStatus => ({
  battery: {
    percent: data.percent === 255 ? null : data.percent,
    charge: (['unknown', 'discharging', 'charging', 'full'] as const)[data.charge]!,
  },
});
const effects = ['off', 'static', 'breathing', 'spectrum', 'reactive'] as const;
const actionKinds: Readonly<Partial<Record<MouseBindingAction, number>>> = {
  disabled: 0,
  'primary-click': 1,
  'secondary-click': 1,
  'middle-click': 1,
  back: 1,
  forward: 1,
  keyboard: 2,
  'media-play-pause': 2,
  'media-volume-up': 2,
  'media-volume-down': 2,
  'cpi-cycle': 4,
  'cpi-up': 4,
  'cpi-down': 4,
  'profile-cycle': 5,
  macro: 6,
  'cpi-clutch': 8,
  'lighting-toggle': 10,
};
async function capability<F extends GxCapabilities['feature']>(
  target: GxTarget,
  id: F,
): Promise<Extract<GxCapabilities, { feature: F }>> {
  const result = await target.request(Command.GET_CAPS, { feature: id });
  if (result.feature !== id) throw new Error('Capability response does not match request');
  return result as Extract<GxCapabilities, { feature: F }>;
}
async function capabilities(target: GxTarget, info: GxDeviceInfo, controls: MouseControls) {
  const battery = feature(info.featureMask, 0) ? await capability(target, 0) : undefined;
  const rate = feature(info.featureMask, 1) ? await capability(target, 1) : undefined;
  const cpi = feature(info.featureMask, 2) ? await capability(target, 2) : undefined;
  const profiles = feature(info.featureMask, 3) ? await capability(target, 3) : undefined;
  const mouse = feature(info.featureMask, 4) ? await capability(target, 4) : undefined;
  const macros = feature(info.featureMask, 5) ? await capability(target, 5) : undefined;
  const lighting = feature(info.featureMask, 6) ? await capability(target, 6) : undefined;
  const sensor = feature(info.featureMask, 7) ? await capability(target, 7) : undefined;
  const presets = cpi?.values ?? [];
  if (cpi && (!presets.length || presets.some((n) => !n))) throw new Error('Invalid CPI presets');
  if (rate && (!rate.rates.length || rate.rates.some((n) => !n))) throw new Error('Invalid rates');
  const controlIds = Object.values(controls);
  if (
    mouse &&
    (new Set(controlIds).size !== controlIds.length ||
      controlIds.some((n) => !Number.isInteger(n) || n < 0 || n >= mouse.controlCount))
  )
    throw new Error('Configured control IDs do not match device capabilities');

  // The UI enumerates macro slots; larger products should provide their own paged model.
  if ((macros?.maxCount ?? 0) > 256)
    throw new Error('This mouse UI supports up to 256 macro slots');
  if (profiles && !profiles.maxProfiles) throw new Error('Invalid profile capacity');
  const value: MouseCapabilities = {
    access: {
      battery: battery?.subMask ?? 0,
      rate: rate?.subMask ?? 0,
      cpi: cpi?.subMask ?? 0,
      profiles: profiles?.subMask ?? 0,
      buttons: mouse?.subMask ?? 0,
      macros: macros?.subMask ?? 0,
      lighting: lighting?.subMask ?? 0,
      sensor: sensor?.subMask ?? 0,
    },
    previewSupported: false,
    profileNameMaxBytes: profiles?.maxNameBytes ?? 32,
    macroMaxDelayMs: macros?.maxDelayMs ?? 0,
    macroActionTypes: macros
      ? (['key-down', 'key-up', 'mouse-down', 'mouse-up', 'wheel', 'delay'] as const).filter(
          (_, i) => feature(macros.opcodeMask, i + 1),
        )
      : [],
    profileManagement: Boolean(profiles),
    supportedActions: (Object.entries(actionKinds) as [MouseBindingAction, number][])
      .filter(([, kind]) => feature(mouse?.actionMask ?? 0, kind))
      .map(([name]) => name),
    cpi: {
      editable: false,
      presets,
      min: presets.length ? Math.min(...presets) : 0,
      max: Math.max(...presets, 0),
      step: 1,
      maxStages: presets.length,
      independentAxes: false,
    },
    reportRates: rate?.rates ?? [],
    profileCount: profiles?.maxProfiles ?? 1,
    buttonIds: mouse ? (Object.keys(controls) as MouseButtonId[]) : [],
    rgbZoneCount: lighting?.zones ?? 0,
    lightingEffects: lighting
      ? effects.filter((_, index) => feature(lighting.effectMask, index))
      : [],
    lightingSpeed: { min: lighting?.speedMin ?? 0, max: lighting?.speedMax ?? 100 },
    sensor: {
      liftOffDistances: sensor?.lodValues.map((n) => n / 1000) ?? [],
      motionSync: Boolean(sensor && feature(sensor.subMask, 2)),
      angleSnapping: Boolean(sensor && feature(sensor.subMask, 3)),
      rippleControl: Boolean(sensor && feature(sensor.subMask, 4)),
      debounce: {
        min: sensor?.debounceMin ?? 0,
        max: sensor?.debounceMax ?? 0,
        step: sensor?.debounceStep || 1,
      },
    },
    macros: {
      maxCount: macros?.maxCount ?? 0,
      maxActionsPerMacro: Math.min(macros?.maxActions ?? 0, Math.floor(65535 / 12)),
      totalStorageBytes: macros?.totalBytes ?? 0,
      repeatModes: macros ? repeatModes.filter((_, i) => feature(macros.repeatMask, i)) : [],
    },
    onboardStorageBytes: 0,
    battery: Boolean(battery && battery.subMask & 3),
    commandTestFeatures: [
      ...(mouse?.actionMask ? ['buttons' as const] : []),
      ...(macros ? ['macros' as const] : []),
      ...(lighting ? ['lighting' as const] : []),
      ...(sensor ? ['sensor' as const] : []),
    ],
  };
  return { value, mouse, profiles, macros, lighting, sensor };
}

async function createDefinition(
  client: GxClient,
  targetId: number,
  info: GxDeviceInfo,
  identity: GxUsbIdentity,
  suppliedControls: MouseControls,
): Promise<DeviceDefinition<MouseConfiguration, MouseCapabilities>> {
  const target = client.target(targetId),
    controls = { ...suppliedControls };
  const version = await target.request(Command.GET_PROTOCOL_VERSION, undefined);
  if (version.major !== 3 || version.minor !== 0)
    throw new Error(`Unsupported GX protocol ${version.major}.${version.minor}`);
  const caps = await capabilities(target, info, controls);
  let generation = 0,
    connected = false,
    activeUpload: number | undefined;
  const operationTarget = (): GxTarget => {
    const epoch = generation;
    const guard = () => {
      if (!connected || generation !== epoch)
        throw new Error('Device operation canceled by disconnect');
    };
    guard();
    return {
      id: target.id,
      request(command, args, options) {
        return target.request(command, args, { ...options, guard });
      },
    };
  };
  const abortUpload = async () => {
    const id = activeUpload;
    activeUpload = undefined;
    if (id !== undefined) {
      try {
        await target.request(Command.MACRO_ABORT, { id });
      } catch {
        /* A failed physical link is already closed; never retry writes. */
      }
    }
  };
  const readProfile = async (
    id: number,
    requestTarget: GxTarget = target,
  ): Promise<MouseProfile> => {
    const metadata =
      caps.value.access!.profiles & 1
        ? await requestTarget.request(Command.GET_PROFILE, { profile: id })
        : { profile: id, name: 'Default' };
    if (metadata.profile !== id) throw new Error('Profile response mismatch');
    const settings = createDefaultProfileSettings(caps.value);
    if (caps.value.access!.rate & 1)
      settings.reportRate = (await requestTarget.request(Command.GET_RATE, { profile: id })).hz;
    if (caps.value.access!.cpi & 1) {
      const cpi = await requestTarget.request(Command.GET_CPI_STATE, { profile: id });
      if (cpi.active >= caps.value.cpi.maxStages) throw new Error('Invalid CPI state');
      settings.activeCpiStage = cpi.active + 1;
    }
    if (caps.value.access!.buttons & 1) settings.buttons = [];
    for (const buttonId of caps.value.access!.buttons & 1 ? caps.value.buttonIds : [])
      settings.buttons.push(
        bindingFromWire(
          buttonId,
          await requestTarget.request(Command.GET_BUTTON, {
            profile: id,
            control: controls[buttonId],
          }),
        ),
      );
    if (caps.sensor && caps.sensor.subMask & 1) {
      const sensor = await requestTarget.request(Command.GET_SENSOR, { profile: id });
      settings.sensor = {
        liftOffDistance: sensor.lodUm / 1000,
        motionSync: feature(sensor.flags, 0),
        angleSnapping: feature(sensor.flags, 1),
        rippleControl: feature(sensor.flags, 2),
        debounceMs: sensor.debounceMs,
      };
    }
    if (caps.lighting && caps.lighting.zones && caps.lighting.subMask & 1)
      settings.lighting = lightingFromWire(
        await requestTarget.request(Command.GET_LIGHTING, { profile: id, zone: 0 }),
      );
    return { id: `profile-${id}`, name: metadata.name, settings };
  };
  const read = async (
    storage: 'ram' | 'flash' = 'ram',
    requestTarget: GxTarget = target,
  ): Promise<MouseConfiguration> => {
    if (storage === 'flash') throw new Error('Persistent Flash storage is unsupported');
    const state = await requestTarget.request(Command.GET_STATE, undefined);
    const active = state.activeProfile;
    const ids: number[] = [];
    if (caps.profiles && caps.profiles.subMask & 1) {
      for (let startIndex = 0; startIndex <= caps.profiles.maxProfiles;) {
        const page = await requestTarget.request(Command.LIST_PROFILES, { startIndex });
        if (!page.length) break;
        for (const id of page) {
          if (ids.includes(id) || ids.length >= caps.profiles.maxProfiles)
            throw new Error('Invalid profile enumeration');
          ids.push(id);
        }
        startIndex += page.length;
      }
    } else ids.push(active);
    if (!active || !ids.includes(active)) throw new Error('Device active profile was not found');
    const profiles: MouseProfile[] = [];
    for (const id of ids) profiles.push(await readProfile(id, requestTarget));
    const macros: MouseMacro[] = [];
    for (
      let id = 0;
      id < (caps.value.access!.macros & 1 ? (caps.macros?.maxCount ?? 0) : 0);
      id++
    ) {
      let metadata;
      try {
        metadata = await requestTarget.request(Command.GET_MACRO_INFO, { id });
      } catch (error) {
        if (error instanceof GxDeviceError && error.code === 8) continue;
        throw error;
      }
      if (metadata.id !== id || metadata.actionCount > caps.value.macros.maxActionsPerMacro)
        throw new Error('Invalid macro metadata');
      const data = new Uint8Array(metadata.actionCount * 12);
      for (let offset = 0; offset < data.length;) {
        const chunk = await requestTarget.request(Command.MACRO_READ, {
          id,
          offset,
          dataLength: Math.min(54, data.length - offset),
        });
        if (
          chunk.id !== id ||
          chunk.offset !== offset ||
          !chunk.data.length ||
          chunk.data.length > data.length - offset
        )
          throw new Error('Invalid macro chunk');
        data.set(chunk.data, offset);
        offset += chunk.data.length;
      }
      macros.push({
        id: `macro-${id}`,
        name: metadata.name,
        repeatMode: repeatModes[metadata.repeat]!,
        repeatCount: metadata.repeat === 1 ? metadata.repeatCount : 1,
        actions: macroFromWire(data),
      });
    }
    const configuration: MouseConfiguration = {
      activeProfileId: `profile-${active}`,
      profiles,
      macros,
    };
    validateMouseConfiguration(configuration, caps.value);
    return configuration;
  };
  const validate: (value: unknown) => asserts value is MouseConfiguration = (value) => {
    validateMouseConfiguration(value, caps.value);
    let totalBytes = 0;
    for (const macro of value.macros) {
      const id = numericId(macro.id, 'macro');
      if (id >= caps.value.macros.maxCount) throw new Error('Macro slot exceeds device capacity');
      const data = macroToWire(macro);
      totalBytes += data.length;
      const reader = new Reader(data);
      for (let i = 0; i < macro.actions.length; i++) {
        const action = MacroActionCodec.read(reader);
        if (!caps.macros || !feature(caps.macros.opcodeMask, action.opcode))
          throw new Error('Unsupported macro opcode');
      }
      if (
        macro.actions.some(
          (action) =>
            (action.delayBeforeMs ??
              (action.type === 'delay'
                ? Number(action.value)
                : (action.deviceAction?.delayMs ?? 0))) > (caps.macros?.maxDelayMs ?? 0),
        )
      )
        throw new Error('Macro delay exceeds capability');
      encodeRequest(Command.MACRO_BEGIN, 0, targetId, {
        id,
        repeat: repeatModes.indexOf(macro.repeatMode),
        repeatCount: macro.repeatMode === 'count' ? macro.repeatCount : 0,
        actionCount: macro.actions.length,
        name: macro.name,
      });
    }
    if (totalBytes > caps.value.macros.totalStorageBytes)
      throw new Error('Macro storage capacity exceeded');
    for (const p of value.profiles) {
      const profile = numericId(p.id, 'profile');
      if (caps.lighting && !p.settings.lighting.profileLinked)
        throw new Error('Lighting is profile-scoped on this device');
      encodeRequest(Command.RENAME_PROFILE, 0, targetId, { profile, name: p.name });
      for (const stage of p.settings.cpiStages)
        if (p.settings.linkCpiAxes && stage.x !== stage.y)
          throw new Error('Linked CPI axes must match');
      for (const binding of p.settings.buttons) {
        const action = bindingToWire(binding);
        if (!feature(caps.mouse?.actionMask ?? 0, action.kind))
          throw new Error('Device does not support this binding');
        if (action.kind === 8 && !caps.value.cpi.presets?.includes(action.arg0))
          throw new Error('CPI hold must use a fixed preset');
        if (
          action.kind === 7 &&
          !value.profiles.some((item) => numericId(item.id, 'profile') === action.arg0)
        )
          throw new Error('Binding refers to a deleted profile');
        encodeRequest(Command.SET_BUTTON, 0, targetId, {
          profile,
          control: controls[binding.buttonId],
          action,
        });
      }
    }
  };
  const apply = async (
    value: MouseConfiguration,
    options: { preview?: boolean; base?: MouseConfiguration } = {},
  ) => {
    validate(value);
    const preview = options.preview ?? false;
    if (preview) throw new Error('Device does not support preview');
    const scoped = operationTarget();
    const send: GxTarget['request'] = scoped.request;
    const before = options.base ?? (await read('ram', scoped));
    const operations: (() => Promise<unknown>)[] = [];
    const add = <C extends GxCommand>(command: C, args: GxRequest<C>) => {
      const permission: Record<number, [number, number]> = {
        0x22: [caps.value.access!.profiles, 1],
        0x23: [caps.value.access!.profiles, 2],
        0x24: [caps.value.access!.profiles, 3],
        0x25: [caps.value.access!.profiles, 4],
        0x31: [caps.value.access!.rate, 1],
        0x33: [caps.value.access!.cpi, 1],
        0x37: [caps.value.access!.buttons, 1],
        0x45: [caps.value.access!.macros, 2],
      };
      const required = permission[command];
      if (required && !feature(required[0], required[1])) throw new Error('Unsupported operation');
      encodeRequest(command, 0, targetId, args);
      operations.push(() => send(command, args));
    };
    const removed = before.profiles.filter((p) => !value.profiles.some((n) => n.id === p.id));
    const created = value.profiles.filter((p) => !before.profiles.some((old) => old.id === p.id));
    if (
      !caps.profiles &&
      (removed.length ||
        created.length ||
        value.profiles.some((p) => before.profiles.find((old) => old.id === p.id)?.name !== p.name))
    )
      throw new Error('Profile management unsupported');
    const earlyDeletes = removed
      .filter((p) => p.id !== before.activeProfileId)
      .slice(0, Math.max(0, before.profiles.length + created.length - caps.value.profileCount));
    if (before.profiles.length + created.length - earlyDeletes.length > caps.value.profileCount)
      throw new Error(
        'Cannot replace the only active profile at full capacity; reuse its profile ID',
      );
    for (const p of earlyDeletes)
      add(Command.DELETE_PROFILE, { profile: numericId(p.id, 'profile') });
    for (const macro of value.macros) {
      const old = before.macros.find((item) => item.id === macro.id),
        data = macroToWire(macro);
      if (
        old &&
        same(
          {
            name: old.name,
            repeatMode: old.repeatMode,
            repeatCount: old.repeatCount,
            data: [...macroToWire(old)],
          },
          {
            name: macro.name,
            repeatMode: macro.repeatMode,
            repeatCount: macro.repeatCount,
            data: [...data],
          },
        )
      )
        continue;
      if (!(caps.value.access!.macros & 2)) throw new Error('Macro upload unsupported');
      const id = numericId(macro.id, 'macro');
      const metadata = {
        id,
        repeat: repeatModes.indexOf(macro.repeatMode),
        repeatCount: macro.repeatMode === 'count' ? macro.repeatCount : 0,
        actionCount: macro.actions.length,
        name: macro.name,
      };
      encodeRequest(Command.MACRO_BEGIN, 0, targetId, metadata);
      operations.push(async () => {
        activeUpload = id;
        try {
          await send(Command.MACRO_BEGIN, metadata);
          for (let offset = 0; offset < data.length; offset += 54) {
            const chunk = data.slice(offset, offset + 54);
            const ack = await send(Command.MACRO_DATA, { id, offset, data: chunk });
            if (ack.nextOffset !== offset + chunk.length)
              throw new Error('Macro upload offset mismatch');
          }
          await send(Command.MACRO_END, { id });
          activeUpload = undefined;
        } finally {
          await abortUpload();
        }
      });
    }
    for (const p of value.profiles) {
      const id = numericId(p.id, 'profile'),
        old = before.profiles.find((item) => item.id === p.id),
        s = p.settings,
        previousSettings = old?.settings ?? createDefaultProfileSettings(caps.value);
      if (old && !caps.sensor && !same(s.sensor, old.settings.sensor))
        throw new Error('Sensor unsupported');
      if (old && !caps.lighting && !same(s.lighting, old.settings.lighting))
        throw new Error('Lighting unsupported');
      if (!old) add(Command.CREATE_PROFILE, { profile: id, name: p.name });
      else if (p.name !== old.name) add(Command.RENAME_PROFILE, { profile: id, name: p.name });
      if ((old || caps.value.access!.rate & 2) && previousSettings.reportRate !== s.reportRate)
        add(Command.SET_RATE, { profile: id, hz: s.reportRate });
      if (
        (old || caps.value.access!.cpi & 2) &&
        previousSettings.activeCpiStage !== s.activeCpiStage
      )
        add(Command.SET_CPI_STATE, {
          profile: id,
          active: s.cpiStages.findIndex((stage) => stage.id === s.activeCpiStage),
        });
      const changedBindings = (old ? s.buttons : []).filter(
        (binding) =>
          !same(
            bindingToWire(binding),
            old
              ? bindingToWire(old.settings.buttons.find((b) => b.buttonId === binding.buttonId)!)
              : undefined,
          ),
      );
      changedBindings.sort(
        (a, b) => Number(b.action === 'primary-click') - Number(a.action === 'primary-click'),
      );
      for (const binding of changedBindings)
        add(Command.SET_BUTTON, {
          profile: id,
          control: controls[binding.buttonId],
          action: bindingToWire(binding),
        });
      if (caps.sensor && old && !same(s.sensor, old.settings.sensor)) {
        const previous = old?.settings.sensor;
        const fields = [
          'liftOffDistance',
          'motionSync',
          'angleSnapping',
          'rippleControl',
          'debounceMs',
        ] as const;
        const mask = fields.reduce(
          (bits, key, i) =>
            bits | (!previous || s.sensor[key] !== previous[key] ? 1 << (i + 1) : 0),
          0,
        );
        if (mask & ~caps.sensor.subMask) throw new Error('Unsupported sensor field');
        add(Command.SET_SENSOR, {
          profile: id,
          writeMask: mask,
          sensor: {
            lodUm: mask & 2 ? Math.round(s.sensor.liftOffDistance * 1000) : 0,
            flags:
              (mask & 4 ? Number(s.sensor.motionSync) : 0) |
              (mask & 8 ? Number(s.sensor.angleSnapping) << 1 : 0) |
              (mask & 16 ? Number(s.sensor.rippleControl) << 2 : 0),
            debounceMs: mask & 32 ? s.sensor.debounceMs : 0,
          },
        });
      }
      if (caps.lighting?.zones && old && !same(s.lighting, old.settings.lighting)) {
        const current = lightingToWire(s.lighting),
          previous = old ? lightingToWire(old.settings.lighting) : undefined;
        let mask = 0;
        const lighting = {
          enabled: false,
          effect: 0,
          red: 0,
          green: 0,
          blue: 0,
          brightness: 0,
          speed: 0,
          idleSeconds: 0,
        };
        const groups = [
          ['enabled'],
          ['effect'],
          ['red', 'green', 'blue'],
          ['brightness'],
          ['speed'],
          ['idleSeconds'],
        ] as const;
        groups.forEach((keys, i) => {
          if (!previous || keys.some((key) => current[key] !== previous[key])) {
            mask |= 1 << (i + 1);
            for (const key of keys) Object.assign(lighting, { [key]: current[key] });
          }
        });
        if (mask & ~caps.lighting.subMask) throw new Error('Unsupported lighting field');
        if (mask) add(Command.SET_LIGHTING, { profile: id, zone: 0, writeMask: mask, lighting });
      }
    }
    if (value.activeProfileId !== before.activeProfileId)
      add(Command.SELECT_PROFILE, { profile: numericId(value.activeProfileId, 'profile') });
    for (const p of removed)
      if (!earlyDeletes.includes(p))
        add(Command.DELETE_PROFILE, { profile: numericId(p.id, 'profile') });
    for (const macro of before.macros)
      if (!value.macros.some((m) => m.id === macro.id))
        add(Command.MACRO_DELETE, { id: numericId(macro.id, 'macro') });
    for (const operation of operations) await operation();
  };
  const semantic = (value: MouseConfiguration) => ({
    active: value.activeProfileId,
    profiles: value.profiles
      .map((p) => ({
        id: p.id,
        name: p.name,
        rate: p.settings.reportRate,
        stages: p.settings.cpiStages.map((stage) => ({
          enabled: stage.enabled,
          x: stage.x,
          y: stage.y,
        })),
        activeStage: p.settings.cpiStages.findIndex(
          (stage) => stage.id === p.settings.activeCpiStage,
        ),
        link: p.settings.linkCpiAxes,
        sensor: p.settings.sensor,
        buttons: p.settings.buttons
          .map((binding) => ({ id: binding.buttonId, action: bindingToWire(binding) }))
          .sort((a, b) => a.id.localeCompare(b.id)),
        lighting: caps.lighting ? lightingToWire(p.settings.lighting) : undefined,
      }))
      .sort((a, b) => a.id.localeCompare(b.id)),
    macros: value.macros
      .map((macro) => ({
        id: macro.id,
        name: macro.name,
        repeat: macro.repeatMode,
        count: macro.repeatMode === 'count' ? macro.repeatCount : 0,
        data: [...macroToWire(macro)],
      }))
      .sort((a, b) => a.id.localeCompare(b.id)),
  });
  const configuration = createConfigurationService(
    {
      read,
      apply,
      async reset(options) {
        if (options?.preview) throw new Error('Device does not support preview');
        const scoped = operationTarget();
        if (!(caps.value.access!.profiles & 32)) throw new Error('Reset unsupported');
        await scoped.request(Command.RESET_DEFAULTS, {
          profile: options?.scope === undefined ? 0 : numericId(options.scope, 'profile'),
        });
        return read('ram', scoped);
      },
      async commit() {
        throw new Error('Persistent storage is unsupported');
      },
    },
    validate,
  );
  const uid = uidText(info.uid);
  const device: DeviceSummary = {
    id: `gx-${uid}`,
    uid,
    serialNumber: 'Not reported',
    kind: 'mouse',
    name: `${identity.productName} ${targetId || ''}`.trim(),
    model: 'GX Mouse',
    sku: '',
    firmwareVersion: `${info.firmwareVersion >>> 24}.${(info.firmwareVersion >>> 16) & 255}.${info.firmwareVersion & 65535}`,
    hardwareVersion: String(info.hardwareVersion),
    bootloaderVersion: 'Not reported',
    protocolVersion: `${version.major}.${version.minor}`,
    schemaVersion: 1,
    usbVid: identity.vendorId,
    usbPid: identity.productId,
    connectionMode: targetId ? 'wireless-2.4g' : 'wired',
    available: true,
  };
  return {
    device,
    capabilities: caps.value,
    configuration,
    configurationPersistence: 'none',
    canCoalesceUpdate(previous, next) {
      // Compare everything except the explicitly replaceable parameters. CPI
      // tables/XY, buttons, profile metadata/order and macros remain barriers.
      const transactions = (value: MouseConfiguration) => ({
        ...value,
        profiles: value.profiles.map((profile) => ({
          ...profile,
          settings: {
            ...profile.settings,
            lighting: null,
            sensor: null,
            reportRate: 0,
            activeCpiStage: 0,
          },
        })),
      });
      return same(transactions(previous), transactions(next));
    },
    readStatus: async () =>
      caps.value.battery
        ? batteryStatus(await operationTarget().request(Command.GET_BATTERY, undefined))
        : {},
    isConfigurationEqual: (a, b) => same(semantic(a), semantic(b)),
    previewSupported: false,
    createDefaultConfiguration: () => createDefaultConfiguration(caps.value),
    async connect() {
      connected = true;
      generation++;
      try {
        await operationTarget().request(Command.GET_STATE, undefined);
      } catch (error) {
        connected = false;
        generation++;
        throw error;
      }
    },
    async disconnect() {
      connected = false;
      generation++;
      await abortUpload();
    },
    onDisconnect: (listener: (error: Error) => void) => client.onDisconnect(listener),
  };
}

export async function discoverGxMouseDefinitions(
  client: GxClient,
  identity: GxUsbIdentity,
  controls: MouseControls,
): Promise<DeviceDefinition<MouseConfiguration, MouseCapabilities>[]> {
  const local = client.target(0);
  const version = await local.request(Command.GET_PROTOCOL_VERSION, undefined);
  if (version.major !== 3 || version.minor !== 0)
    throw new Error(`Unsupported GX protocol ${version.major}.${version.minor}`);
  const info = await local.request(Command.GET_INFO, undefined);
  const targets: { id: number; info: GxDeviceInfo }[] = [];
  if (info.kind === 1) targets.push({ id: 0, info });
  if (info.kind === 3) {
    const seen = new Set<number>();
    for (let startIndex = 0; startIndex < 255;) {
      const page = await local.request(Command.LIST_TARGETS, { startIndex });
      if (!page.length) break;
      for (const item of page) {
        if (seen.has(item.target)) throw new Error('Repeated target ID');
        seen.add(item.target);
        if (!item.online || item.kind !== 1) continue;
        const remote = await client.target(item.target).request(Command.GET_INFO, undefined);
        if (uidText(remote.uid) !== uidText(item.uid) || remote.kind !== 1)
          throw new Error('Device target changed during discovery');
        targets.push({ id: item.target, info: remote });
      }
      startIndex += page.length;
    }
  }
  const definitions: DeviceDefinition<MouseConfiguration, MouseCapabilities>[] = [],
    uids = new Set<string>();
  for (const target of targets) {
    const uid = uidText(target.info.uid);
    if (/^(0{32}|f{32})$/.test(uid) || uids.has(uid))
      throw new Error('Invalid or duplicated device UID');
    uids.add(uid);
    definitions.push(await createDefinition(client, target.id, target.info, identity, controls));
  }
  return definitions;
}
