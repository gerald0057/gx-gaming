import { createConfigurationService, ConfigurationConflictError } from '@gx-gaming/configuration';
import type { DeviceDefinition, DeviceSummary } from '@gx-gaming/device-contracts';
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
  const mouse = await capability(target, 1);
  if (
    !mouse.cpiStep ||
    mouse.cpiMin > mouse.cpiMax ||
    !mouse.maxStages ||
    !mouse.rates.length ||
    mouse.rates.some((n) => !n)
  )
    throw new Error('Invalid mouse capabilities');
  const controlIds = Object.values(controls);
  if (
    controlIds.length !== 5 ||
    new Set(controlIds).size !== 5 ||
    controlIds.some((n) => !Number.isInteger(n) || n < 0 || n >= mouse.controlCount)
  )
    throw new Error('Configured control IDs do not match device capabilities');
  const profiles = feature(info.featureMask, 2) ? await capability(target, 3) : undefined;
  const macros = feature(info.featureMask, 3) ? await capability(target, 4) : undefined;
  const lighting = feature(info.featureMask, 4) ? await capability(target, 5) : undefined;
  const sensor = feature(info.featureMask, 5) ? await capability(target, 6) : undefined;
  const power = feature(info.featureMask, 6) ? await capability(target, 7) : undefined;
  // The UI enumerates macro slots; larger products should provide their own paged model.
  if ((macros?.maxCount ?? 0) > 256)
    throw new Error('This mouse UI supports up to 256 macro slots');
  if (profiles && !profiles.maxProfiles) throw new Error('Invalid profile capacity');
  const value: MouseCapabilities = {
    previewSupported: info.previewSupported,
    profileNameMaxBytes: profiles?.maxNameBytes ?? 32,
    macroMaxDelayMs: macros?.maxDelayMs ?? 0,
    macroActionTypes: macros
      ? (['key-down', 'key-up', 'mouse-down', 'mouse-up', 'wheel', 'delay'] as const).filter(
          (_, i) => feature(macros.opcodeMask, i + 1),
        )
      : [],
    profileManagement: Boolean(profiles),
    supportedActions: (Object.entries(actionKinds) as [MouseBindingAction, number][])
      .filter(([, kind]) => feature(mouse.actionMask, kind))
      .map(([name]) => name),
    cpi: {
      min: mouse.cpiMin,
      max: mouse.cpiMax,
      step: mouse.cpiStep,
      maxStages: mouse.maxStages,
      independentAxes: mouse.independentXY,
    },
    reportRates: mouse.rates,
    profileCount: profiles?.maxProfiles ?? 1,
    buttonIds: Object.keys(controls) as MouseButtonId[],
    rgbZoneCount: lighting?.zones ?? 0,
    lightingEffects: lighting
      ? effects.filter((_, index) => feature(lighting.effectMask, index))
      : [],
    lightingSpeed: { min: lighting?.speedMin ?? 0, max: lighting?.speedMax ?? 100 },
    sensor: {
      liftOffDistances: sensor?.lodValues.map((n) => n / 1000) ?? [],
      motionSync: Boolean(sensor && feature(sensor.featureFlags, 1)),
      angleSnapping: Boolean(sensor && feature(sensor.featureFlags, 2)),
      rippleControl: Boolean(sensor && feature(sensor.featureFlags, 3)),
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
    ...(power
      ? { power: { wakeSources: power.wakeSources, timeoutMaxSeconds: power.timeoutMaxSeconds } }
      : {}),
  };
  return { value, mouse, profiles, macros, lighting, sensor, power };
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
  if (version.major !== 1 || version.minor !== 0)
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
    source: 0 | 1,
    requestTarget: GxTarget = target,
  ): Promise<MouseProfile> => {
    const metadata = caps.profiles
      ? await requestTarget.request(Command.GET_PROFILE, { source, profile: id })
      : { profile: id, name: 'Default' };
    if (metadata.profile !== id) throw new Error('Profile response mismatch');
    const settings = createDefaultProfileSettings(caps.value);
    settings.reportRate = (
      await requestTarget.request(Command.GET_RATE, { source, profile: id })
    ).hz;
    const cpi = await requestTarget.request(Command.GET_CPI_STATE, { source, profile: id });
    if (!cpi.count || cpi.count > caps.value.cpi.maxStages || cpi.active >= cpi.count)
      throw new Error('Invalid CPI state');
    settings.cpiStages = [];
    for (let index = 0; index < cpi.count; index++) {
      const stage = await requestTarget.request(Command.GET_CPI_STAGE, {
        source,
        profile: id,
        index,
      });
      if (stage.index !== index) throw new Error('CPI index mismatch');
      settings.cpiStages.push({ id: index + 1, enabled: stage.enabled, x: stage.x, y: stage.y });
    }
    settings.activeCpiStage = cpi.active + 1;
    settings.linkCpiAxes = cpi.linkXY;
    settings.buttons = [];
    for (const buttonId of caps.value.buttonIds)
      settings.buttons.push(
        bindingFromWire(
          buttonId,
          await requestTarget.request(Command.GET_BUTTON, {
            source,
            profile: id,
            control: controls[buttonId],
          }),
        ),
      );
    if (caps.sensor) {
      const sensor = await requestTarget.request(Command.GET_SENSOR, { source, profile: id });
      settings.sensor = {
        liftOffDistance: sensor.lodUm / 1000,
        motionSync: feature(sensor.flags, 0),
        angleSnapping: feature(sensor.flags, 1),
        rippleControl: feature(sensor.flags, 2),
        debounceMs: sensor.debounceMs,
      };
    }
    if (caps.lighting && caps.lighting.zones)
      settings.lighting = lightingFromWire(
        await requestTarget.request(Command.GET_LIGHTING, { source, profile: id, zone: 0 }),
      );
    return { id: `profile-${id}`, name: metadata.name, settings };
  };
  const read = async (
    storage: 'ram' | 'flash' = 'ram',
    requestTarget: GxTarget = target,
  ): Promise<MouseConfiguration> => {
    const source = storage === 'flash' ? 1 : 0;
    const state = await requestTarget.request(Command.GET_STATE, undefined);
    const active = source ? state.storedActiveProfile : state.activeProfile;
    const ids: number[] = [];
    if (caps.profiles) {
      for (let startIndex = 0; startIndex <= caps.profiles.maxProfiles;) {
        const page = await requestTarget.request(Command.LIST_PROFILES, { source, startIndex });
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
    for (const id of ids) profiles.push(await readProfile(id, source, requestTarget));
    const macros: MouseMacro[] = [];
    for (let id = 0; id < (caps.macros?.maxCount ?? 0); id++) {
      let metadata;
      try {
        metadata = await requestTarget.request(Command.GET_MACRO_INFO, { source, id });
      } catch (error) {
        if (error instanceof GxDeviceError && error.code === 8) continue;
        throw error;
      }
      if (metadata.id !== id || metadata.actionCount > caps.value.macros.maxActionsPerMacro)
        throw new Error('Invalid macro metadata');
      const data = new Uint8Array(metadata.actionCount * 12);
      for (let offset = 0; offset < data.length;) {
        const chunk = await requestTarget.request(Command.MACRO_READ, {
          source,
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
      ...(caps.power ? { power: await requestTarget.request(Command.GET_POWER, { source }) } : {}),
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
        if (!feature(caps.mouse.actionMask, action.kind))
          throw new Error('Device does not support this binding');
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
      if (caps.lighting)
        encodeRequest(Command.SET_LIGHTING, 0, targetId, {
          profile,
          zone: 0,
          lighting: lightingToWire(p.settings.lighting),
        });
    }
  };
  const apply = async (
    value: MouseConfiguration,
    options: { preview?: boolean; base?: MouseConfiguration } = {},
  ) => {
    validate(value);
    const preview = options.preview ?? false;
    if (preview && !info.previewSupported) throw new Error('Device does not support preview');
    const scoped = operationTarget();
    const send: GxTarget['request'] = scoped.request;
    const before = await read('ram', scoped);
    if (options.base && !same(semantic(before), semantic(options.base)))
      throw new ConfigurationConflictError();
    const operations: (() => Promise<unknown>)[] = [];
    const add = <C extends GxCommand>(command: C, args: GxRequest<C>, usePreview = preview) => {
      encodeRequest(command, 0, targetId, args, usePreview);
      operations.push(() => send(command, args, { preview: usePreview }));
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
          await send(Command.MACRO_END, { id }, { preview });
          activeUpload = undefined;
        } finally {
          await abortUpload();
        }
      });
    }
    for (const p of value.profiles) {
      const id = numericId(p.id, 'profile'),
        old = before.profiles.find((item) => item.id === p.id),
        s = p.settings;
      if (!old) add(Command.CREATE_PROFILE, { profile: id, name: p.name });
      else if (p.name !== old.name) add(Command.RENAME_PROFILE, { profile: id, name: p.name });
      if (!old || old.settings.reportRate !== s.reportRate)
        add(Command.SET_RATE, { profile: id, hz: s.reportRate });
      if (
        !old ||
        !same(
          [s.cpiStages, s.activeCpiStage, s.linkCpiAxes],
          [old.settings.cpiStages, old.settings.activeCpiStage, old.settings.linkCpiAxes],
        )
      ) {
        const active = s.cpiStages.findIndex((stage) => stage.id === s.activeCpiStage);
        for (let index = 0; index < s.cpiStages.length; index++)
          encodeRequest(
            Command.SET_CPI_STAGE,
            0,
            targetId,
            { profile: id, stage: { ...s.cpiStages[index]!, index } },
            preview,
          );
        operations.push(async () => {
          let current = await send(Command.GET_CPI_STATE, { source: 0, profile: id });
          const stages = old
            ? old.settings.cpiStages.map((stage, index) => ({
                index,
                enabled: stage.enabled,
                x: stage.x,
                y: stage.y,
              }))
            : [];
          if (!old)
            for (let index = 0; index < current.count; index++)
              stages.push(await send(Command.GET_CPI_STAGE, { source: 0, profile: id, index }));
          const setState = async (count: number, selected: number, linkXY: boolean) => {
            if (current.count === count && current.active === selected && current.linkXY === linkXY)
              return;
            await send(
              Command.SET_CPI_STATE,
              { profile: id, count, active: selected, linkXY },
              { preview },
            );
            current = { count, active: selected, linkXY };
            if (linkXY)
              stages.forEach((stage) => {
                stage.y = stage.x;
              });
          };
          if (current.count < s.cpiStages.length || (current.linkXY && !s.linkCpiAxes))
            await setState(
              Math.max(current.count, s.cpiStages.length),
              current.active,
              s.linkCpiAxes,
            );
          const setStage = async (index: number) => {
            const value = s.cpiStages[index]!;
            const stage = { index, enabled: value.enabled, x: value.x, y: value.y };
            if (!same(stage, stages[index])) {
              await send(Command.SET_CPI_STAGE, { profile: id, stage }, { preview });
              stages[index] = stage;
            }
          };
          await setStage(active);
          await setState(s.cpiStages.length, active, s.linkCpiAxes);
          for (let index = 0; index < s.cpiStages.length; index++)
            if (index !== active) await setStage(index);
        });
      }
      const changedBindings = s.buttons.filter(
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
      if (caps.sensor && (!old || !same(s.sensor, old.settings.sensor)))
        add(Command.SET_SENSOR, {
          profile: id,
          sensor: {
            lodUm: Math.round(s.sensor.liftOffDistance * 1000),
            flags:
              Number(s.sensor.motionSync) |
              (Number(s.sensor.angleSnapping) << 1) |
              (Number(s.sensor.rippleControl) << 2),
            debounceMs: s.sensor.debounceMs,
          },
        });
      if (caps.lighting?.zones && (!old || !same(s.lighting, old.settings.lighting)))
        add(Command.SET_LIGHTING, { profile: id, zone: 0, lighting: lightingToWire(s.lighting) });
    }
    if (value.activeProfileId !== before.activeProfileId)
      add(Command.SELECT_PROFILE, { profile: numericId(value.activeProfileId, 'profile') });
    for (const p of removed)
      if (!earlyDeletes.includes(p))
        add(Command.DELETE_PROFILE, { profile: numericId(p.id, 'profile') });
    for (const macro of before.macros)
      if (!value.macros.some((m) => m.id === macro.id))
        add(Command.MACRO_DELETE, { id: numericId(macro.id, 'macro') });
    if (caps.power && value.power && !same(value.power, before.power))
      add(Command.SET_POWER, value.power);
    for (const operation of operations) await operation();
    if (!preview && !operations.length && (await send(Command.GET_STATE, undefined)).dirty)
      await send(Command.SYNC_FLASH, undefined);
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
    power: value.power,
  });
  const configuration = createConfigurationService(
    {
      read,
      apply,
      async reset(options) {
        const scoped = operationTarget();
        await scoped.request(Command.RESET_DEFAULTS, { profile: 0 }, options);
        return read('ram', scoped);
      },
      async commit(value) {
        await apply(value, { preview: info.previewSupported });
        const scoped = operationTarget();
        await scoped.request(Command.SYNC_FLASH, undefined);
        return read('flash', scoped);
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
    isConfigurationEqual: (a, b) => same(semantic(a), semantic(b)),
    previewSupported: info.previewSupported,
    createDefaultConfiguration: () => createDefaultConfiguration(caps.value),
    async connect() {
      connected = true;
      generation++;
      try {
        const state = await operationTarget().request(Command.GET_STATE, undefined);
        if (state.state !== 0) throw new Error('Device is not in normal configuration mode');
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
    onConfigurationChanged: (listener: () => void) =>
      client.subscribe((event) => {
        if (event.command === Command.CONFIG_CHANGED && event.target === targetId) listener();
      }),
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
  if (version.major !== 1 || version.minor !== 0)
    throw new Error(`Unsupported GX protocol ${version.major}.${version.minor}`);
  const info = await local.request(Command.GET_INFO, undefined);
  const targets: { id: number; info: GxDeviceInfo }[] = [];
  if (info.kind === 1 && feature(info.featureMask, 0)) targets.push({ id: 0, info });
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
