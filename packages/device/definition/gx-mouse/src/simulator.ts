import { createReportChannel, type HidReport } from '@gx-gaming/hid';
import {
  Command,
  createGxClient,
  Flag,
  GxDeviceError,
  decodeFrame,
  decodeRequest,
  encodeNotification,
  encodeResponse,
  type DecodedGxRequest,
  type GxCapabilities,
  type GxCommand,
  type GxDeviceInfo,
  type GxMacroInfo,
  type GxResponse,
} from '@gx-gaming/gx-protocol';
import {
  cloneMouseConfiguration,
  createDefaultConfiguration,
  createDefaultProfileSettings,
  equalMouseConfigurations,
  validateMouseConfiguration,
  type MouseCapabilities,
  type MouseConfiguration,
  type MouseProfile,
} from '@gx-gaming/mouse-model';
import {
  bindingFromWire,
  bindingToWire,
  lightingFromWire,
  lightingToWire,
  macroFromWire,
  macroToWire,
  numericId,
  repeatModes,
  sdkMousePreset,
} from './mapping.js';
import { discoverGxMouseDefinitions } from './index.js';

const buttonIds = ['left', 'right', 'middle', 'back', 'forward'] as const;
interface SimMouse {
  info: GxDeviceInfo;
  capabilities: MouseCapabilities;
  caps: Map<number, GxCapabilities>;
  ram: MouseConfiguration;
  flash: MouseConfiguration;
  upload?: { metadata: GxMacroInfo; bytes: Uint8Array; offset: number };
}
function fail(code: number): never {
  throw new GxDeviceError(code);
}
function seed(index: 1 | 2): SimMouse {
  const compact = index === 2;
  const capabilities: MouseCapabilities = {
    previewSupported: true,
    profileManagement: true,
    cpi: {
      min: 100,
      max: compact ? 26000 : 32000,
      step: compact ? 100 : 50,
      maxStages: compact ? 4 : 5,
      independentAxes: !compact,
    },
    reportRates: compact ? [125, 500, 1000, 2000] : [125, 250, 500, 1000, 2000, 4000, 8000],
    profileCount: compact ? 3 : 5,
    buttonIds,
    rgbZoneCount: 1,
    lightingEffects: compact
      ? ['off', 'static', 'breathing']
      : ['off', 'static', 'breathing', 'spectrum', 'reactive'],
    lightingSpeed: { min: 0, max: 100 },
    sensor: {
      liftOffDistances: compact ? [1, 2] : [1, 2, 3],
      motionSync: true,
      angleSnapping: !compact,
      rippleControl: !compact,
      debounce: { min: compact ? 2 : 0, max: compact ? 12 : 20, step: 1 },
    },
    macros: {
      maxCount: compact ? 8 : 16,
      maxActionsPerMacro: compact ? 32 : 64,
      totalStorageBytes: compact ? 4096 : 8192,
      repeatModes: compact
        ? ['once', 'count', 'while-pressed']
        : ['once', 'count', 'while-pressed', 'toggle'],
    },
    power: { wakeSources: 7, timeoutMaxSeconds: 86400 },
    onboardStorageBytes: 0,
  };
  const ram = createDefaultConfiguration(capabilities);
  ram.power = { idleSeconds: 60, sleepSeconds: 300, wakeSources: 3, ledOffSeconds: 60 };
  if (compact) {
    ram.activeProfileId = 'profile-2';
    ram.profiles.forEach((p) => {
      p.settings.reportRate = 2000;
      p.settings.activeCpiStage = 2;
    });
  } else
    ram.macros = [
      {
        id: 'macro-0',
        name: 'Quick Command',
        repeatMode: 'once',
        repeatCount: 1,
        actions: [
          { id: 'action-0', type: 'key-down', value: 'KeyR' },
          { id: 'action-1', type: 'delay', value: 40 },
          { id: 'action-2', type: 'key-up', value: 'KeyR' },
        ],
      },
    ];
  const caps = new Map<number, GxCapabilities>([
    [
      1,
      {
        feature: 1,
        cpiMin: capabilities.cpi.min,
        cpiMax: capabilities.cpi.max,
        cpiStep: capabilities.cpi.step,
        maxStages: capabilities.cpi.maxStages,
        independentXY: capabilities.cpi.independentAxes,
        controlCount: 5,
        actionMask: 0x3fff,
        rates: [...capabilities.reportRates],
      },
    ],
    [3, { feature: 3, maxProfiles: capabilities.profileCount, maxNameBytes: 32 }],
    [
      4,
      {
        feature: 4,
        maxCount: capabilities.macros.maxCount,
        maxActions: capabilities.macros.maxActionsPerMacro,
        totalBytes: capabilities.macros.totalStorageBytes,
        repeatMask: compact ? 7 : 15,
        maxDelayMs: 65535,
        opcodeMask: 0x7e,
      },
    ],
    [5, { feature: 5, zones: 1, effectMask: compact ? 7 : 31, speedMin: 0, speedMax: 100 }],
    [
      6,
      {
        feature: 6,
        featureFlags: compact ? 19 : 31,
        lodValues: capabilities.sensor.liftOffDistances.map((n) => n * 1000),
        debounceMin: capabilities.sensor.debounce.min,
        debounceMax: capabilities.sensor.debounce.max,
        debounceStep: 1,
      },
    ],
    [7, { feature: 7, wakeSources: 7, timeoutMaxSeconds: 86400 }],
  ]);
  return {
    info: {
      uid: new TextEncoder().encode(compact ? 'GX83-M2-009C71E2' : 'GX83-M1-00A4F21C'),
      firmwareVersion: 0x01000000,
      hardwareVersion: compact ? 3 : 2,
      kind: 1,
      previewSupported: true,
      featureMask: 0x7d,
    },
    capabilities,
    caps,
    ram,
    flash: cloneMouseConfiguration(ram),
  };
}
const mutations = new Set<number>([
  0x22, 0x23, 0x24, 0x25, 0x26, 0x31, 0x33, 0x35, 0x37, 0x43, 0x45, 0x51, 0x53, 0x55,
]);

/** Firmware simulator at the HID boundary: no direct configuration calls from the host. */
export function createGxSimulator(options: { persist?: () => Promise<void> } = {}) {
  const mice = new Map<number, SimMouse>([
    [1, seed(1)],
    [2, seed(2)],
  ]);
  const dongleInfo: GxDeviceInfo = {
    uid: new TextEncoder().encode('GX83-DG-00000001'),
    firmwareVersion: 0x01000000,
    hardwareVersion: 1,
    kind: 3,
    previewSupported: false,
    featureMask: 0,
  };
  let active = false;
  let unplug = () => {};
  const state = (mouse: SimMouse) => ({
    state: 0,
    dirty: !equalMouseConfigurations(mouse.ram, mouse.flash),
    activeProfile: numericId(mouse.ram.activeProfileId, 'profile'),
    storedActiveProfile: numericId(mouse.flash.activeProfileId, 'profile'),
  });
  const save = async (mouse: SimMouse) => {
    try {
      await options.persist?.();
    } catch {
      fail(6);
    }
    mouse.flash = cloneMouseConfiguration(mouse.ram);
  };
  const getProfile = (config: MouseConfiguration, id: number): MouseProfile =>
    config.profiles.find((p) => numericId(p.id, 'profile') === id) ?? fail(8);
  const macroMetadata = (config: MouseConfiguration, id: number) => {
    const macro = config.macros.find((m) => numericId(m.id, 'macro') === id) ?? fail(8);
    return {
      macro,
      info: {
        id,
        name: macro.name,
        repeat: repeatModes.indexOf(macro.repeatMode),
        repeatCount: macro.repeatMode === 'count' ? macro.repeatCount : 0,
        actionCount: macro.actions.length,
      },
    };
  };
  const handle = async (request: DecodedGxRequest): Promise<unknown> => {
    const { command, target } = request;
    if (command === Command.GET_PROTOCOL_VERSION) {
      if (target !== 0 && !mice.has(target)) fail(8);
      return { major: 1, minor: 0 };
    }
    if (command === Command.GET_INFO)
      return target === 0 ? dongleInfo : (mice.get(target) ?? fail(8)).info;
    if (command === Command.LIST_TARGETS) {
      if (target !== 0) return [];
      return [
        { target: 0, kind: 3, online: true, uid: dongleInfo.uid },
        ...[...mice].map(([id, mouse]) => ({
          target: id,
          kind: 1,
          online: true,
          uid: mouse.info.uid,
        })),
      ].slice(request.args.startIndex, request.args.startIndex + 3);
    }
    if (command === Command.GET_STATE && target === 0)
      return { state: 0, dirty: false, activeProfile: 0, storedActiveProfile: 0 };
    const mouse = mice.get(target) ?? fail(8);
    if (command === Command.GET_CAPS) return mouse.caps.get(request.args.feature) ?? fail(4);
    if (command === Command.GET_STATE) return state(mouse);
    if (command === Command.SYNC_FLASH) {
      await save(mouse);
      return;
    }
    const args = request.args;
    const source = args && 'source' in args ? args.source : 0;
    const config = mutations.has(command)
      ? cloneMouseConfiguration(mouse.ram)
      : source
        ? mouse.flash
        : mouse.ram;
    let result: unknown;
    switch (request.command) {
      case Command.LIST_PROFILES:
        return config.profiles
          .map((p) => numericId(p.id, 'profile'))
          .slice(request.args.startIndex, request.args.startIndex + 29);
      case Command.GET_PROFILE: {
        const p = getProfile(config, request.args.profile);
        return { profile: request.args.profile, name: p.name };
      }
      case Command.CREATE_PROFILE:
        if (config.profiles.length >= mouse.capabilities.profileCount) fail(9);
        if (config.profiles.some((p) => numericId(p.id, 'profile') === request.args.profile))
          fail(3);
        config.profiles.push({
          id: `profile-${request.args.profile}`,
          name: request.args.name,
          settings: createDefaultProfileSettings(mouse.capabilities),
        });
        break;
      case Command.RENAME_PROFILE:
        getProfile(config, request.args.profile).name = request.args.name;
        break;
      case Command.DELETE_PROFILE: {
        const id = `profile-${request.args.profile}`;
        if (id === config.activeProfileId || config.profiles.length === 1) fail(3);
        if (
          config.profiles.some((p) =>
            p.settings.buttons.some(
              (b) => b.deviceAction?.kind === 7 && b.deviceAction.arg0 === request.args.profile,
            ),
          )
        )
          fail(3);
        getProfile(config, request.args.profile);
        config.profiles = config.profiles.filter((p) => p.id !== id);
        break;
      }
      case Command.SELECT_PROFILE:
        getProfile(config, request.args.profile);
        config.activeProfileId = `profile-${request.args.profile}`;
        break;
      case Command.RESET_DEFAULTS:
        if (!request.args.profile) {
          const defaults = createDefaultConfiguration(mouse.capabilities);
          Object.assign(config, defaults);
        } else
          getProfile(config, request.args.profile).settings = createDefaultProfileSettings(
            mouse.capabilities,
          );
        break;
      case Command.GET_RATE:
        return { hz: getProfile(config, request.args.profile).settings.reportRate };
      case Command.SET_RATE:
        getProfile(config, request.args.profile).settings.reportRate = request.args.hz;
        break;
      case Command.GET_CPI_STATE: {
        const s = getProfile(config, request.args.profile).settings;
        return {
          count: s.cpiStages.length,
          active: s.cpiStages.findIndex((stage) => stage.id === s.activeCpiStage),
          linkXY: s.linkCpiAxes,
        };
      }
      case Command.SET_CPI_STATE: {
        const a = request.args,
          s = getProfile(config, a.profile).settings;
        if (!a.count || a.count > mouse.capabilities.cpi.maxStages || a.active >= a.count) fail(3);
        while (s.cpiStages.length < a.count)
          s.cpiStages.push({
            id: s.cpiStages.length + 1,
            enabled: true,
            x: mouse.capabilities.cpi.min,
            y: mouse.capabilities.cpi.min,
          });
        s.cpiStages = s.cpiStages.slice(0, a.count);
        s.activeCpiStage = a.active + 1;
        s.linkCpiAxes = a.linkXY;
        if (a.linkXY)
          s.cpiStages.forEach((stage) => {
            stage.y = stage.x;
          });
        break;
      }
      case Command.GET_CPI_STAGE: {
        const a = request.args,
          s = getProfile(config, a.profile).settings.cpiStages[a.index] ?? fail(8);
        return { index: a.index, enabled: s.enabled, x: s.x, y: s.y };
      }
      case Command.SET_CPI_STAGE: {
        const a = request.args,
          s = getProfile(config, a.profile).settings;
        if (!s.cpiStages[a.stage.index] || (s.linkCpiAxes && a.stage.x !== a.stage.y)) fail(3);
        s.cpiStages[a.stage.index] = {
          id: a.stage.index + 1,
          enabled: a.stage.enabled,
          x: a.stage.x,
          y: a.stage.y,
        };
        break;
      }
      case Command.GET_BUTTON: {
        const a = request.args,
          b = getProfile(config, a.profile).settings.buttons[a.control] ?? fail(8);
        return bindingToWire(b);
      }
      case Command.SET_BUTTON: {
        const a = request.args,
          id = buttonIds[a.control] ?? fail(8);
        getProfile(config, a.profile).settings.buttons[a.control] = bindingFromWire(id, a.action);
        break;
      }
      case Command.GET_MACRO_INFO:
        return macroMetadata(config, request.args.id).info;
      case Command.MACRO_BEGIN: {
        const a = request.args;
        if (mouse.upload) fail(1);
        if (
          a.id >= mouse.capabilities.macros.maxCount ||
          a.actionCount > mouse.capabilities.macros.maxActionsPerMacro ||
          !mouse.capabilities.macros.repeatModes.includes(repeatModes[a.repeat]!)
        )
          fail(3);
        if ((a.repeat === 1 && !a.repeatCount) || (a.repeat !== 1 && a.repeatCount)) fail(3);
        mouse.upload = { metadata: { ...a }, bytes: new Uint8Array(a.actionCount * 12), offset: 0 };
        return;
      }
      case Command.MACRO_DATA: {
        const a = request.args,
          upload = mouse.upload;
        if (
          !upload ||
          upload.metadata.id !== a.id ||
          a.offset !== upload.offset ||
          a.offset + a.data.length > upload.bytes.length
        )
          fail(7);
        upload.bytes.set(a.data, a.offset);
        upload.offset += a.data.length;
        return { nextOffset: upload.offset };
      }
      case Command.MACRO_END: {
        const upload = mouse.upload;
        if (
          !upload ||
          upload.metadata.id !== request.args.id ||
          upload.offset !== upload.bytes.length
        )
          fail(7);
        const a = upload.metadata;
        const macro = {
          id: `macro-${a.id}`,
          name: a.name,
          repeatMode: repeatModes[a.repeat]!,
          repeatCount: a.repeat === 1 ? a.repeatCount : 1,
          actions: macroFromWire(upload.bytes),
        };
        config.macros = [...config.macros.filter((m) => m.id !== macro.id), macro].sort(
          (a, b) => numericId(a.id, 'macro') - numericId(b.id, 'macro'),
        );
        delete mouse.upload;
        break;
      }
      case Command.MACRO_READ: {
        const a = request.args,
          bytes = macroToWire(macroMetadata(config, a.id).macro);
        if (a.offset > bytes.length) fail(3);
        return { id: a.id, offset: a.offset, data: bytes.slice(a.offset, a.offset + a.dataLength) };
      }
      case Command.MACRO_DELETE:
        macroMetadata(config, request.args.id);
        config.macros = config.macros.filter((m) => numericId(m.id, 'macro') !== request.args.id);
        break;
      case Command.MACRO_ABORT:
        if (mouse.upload?.metadata.id === request.args.id) delete mouse.upload;
        return;
      case Command.GET_LIGHTING:
        if (request.args.zone) fail(8);
        return lightingToWire(getProfile(config, request.args.profile).settings.lighting);
      case Command.SET_LIGHTING:
        if (request.args.zone) fail(8);
        getProfile(config, request.args.profile).settings.lighting = lightingFromWire(
          request.args.lighting,
        );
        break;
      case Command.GET_SENSOR: {
        const s = getProfile(config, request.args.profile).settings.sensor;
        return {
          lodUm: Math.round(s.liftOffDistance * 1000),
          flags:
            Number(s.motionSync) | (Number(s.angleSnapping) << 1) | (Number(s.rippleControl) << 2),
          debounceMs: s.debounceMs,
        };
      }
      case Command.SET_SENSOR: {
        const a = request.args;
        getProfile(config, a.profile).settings.sensor = {
          liftOffDistance: a.sensor.lodUm / 1000,
          motionSync: Boolean(a.sensor.flags & 1),
          angleSnapping: Boolean(a.sensor.flags & 2),
          rippleControl: Boolean(a.sensor.flags & 4),
          debounceMs: a.sensor.debounceMs,
        };
        break;
      }
      case Command.GET_POWER:
        return config.power ?? fail(4);
      case Command.SET_POWER:
        config.power = { ...request.args };
        break;
      default:
        fail(4);
    }
    try {
      validateMouseConfiguration(config, mouse.capabilities);
    } catch {
      fail(3);
    }
    if (
      config.macros.reduce((sum, m) => sum + macroToWire(m).length, 0) >
      mouse.capabilities.macros.totalStorageBytes
    )
      fail(9);
    mouse.ram = config;
    return result;
  };
  return {
    openChannel() {
      if (active) throw new Error('Simulated HID connection already open');
      active = true;
      const inputs = new Set<(report: HidReport) => void>(),
        disconnects = new Set<() => void>();
      const emit = (data: Uint8Array) => {
        for (const listener of [...inputs]) listener({ id: 0, type: 'input', data: data.slice() });
      };
      unplug = () => {
        for (const listener of [...disconnects]) listener();
      };
      return createReportChannel({
        async send(report) {
          const frame = decodeFrame(report.data);
          let value: unknown,
            code = 0;
          try {
            const request = decodeRequest(frame);
            const mouse = mice.get(request.target);
            if (frame.flags & Flag.PREVIEW && !mouse?.info.previewSupported) fail(4);
            value = await handle(request);
            if (mutations.has(frame.command) && !(frame.flags & Flag.PREVIEW))
              await save(mouse ?? fail(8));
            emit(
              encodeResponse(
                frame.command as GxCommand,
                frame.seq,
                value as GxResponse<GxCommand>,
                0,
                Boolean(frame.flags & 8),
              ),
            );
            if ((mutations.has(frame.command) || frame.command === Command.SYNC_FLASH) && mouse)
              emit(
                encodeNotification({
                  command: Command.CONFIG_CHANGED,
                  target: request.target,
                  data: state(mouse),
                }),
              );
            return;
          } catch (error) {
            code = error instanceof GxDeviceError ? error.code : 3;
          }
          emit(
            encodeResponse(
              frame.command as GxCommand,
              frame.seq,
              undefined,
              code,
              Boolean(frame.flags & 8),
            ),
          );
        },
        async readFeature() {
          throw new Error('Feature reports are not used by the GX configuration protocol');
        },
        subscribe(fn) {
          inputs.add(fn);
          return () => {
            inputs.delete(fn);
          };
        },
        onDisconnect(fn) {
          disconnects.add(fn);
          return () => {
            disconnects.delete(fn);
          };
        },
        async close() {
          active = false;
          inputs.clear();
          disconnects.clear();
        },
      });
    },
    powerCycle() {
      unplug();
      for (const mouse of mice.values()) {
        mouse.ram = cloneMouseConfiguration(mouse.flash);
        delete mouse.upload;
      }
    },
  };
}

export async function createSimulatedGxMice() {
  const simulator = createGxSimulator();
  const client = createGxClient(simulator.openChannel());
  try {
    const definitions = await discoverGxMouseDefinitions(
      client,
      { vendorId: 0xa700, productId: 0x1000, productName: 'GX Simulator' },
      sdkMousePreset.controls,
    );
    definitions.forEach((definition, i) => {
      definition.device.name = i ? 'GX Vector' : 'GX Falcon';
      definition.device.model = i ? 'GX-M2W' : 'GX-M1';
    });
    return { client, definitions };
  } catch (error) {
    await client.close();
    throw error;
  }
}
