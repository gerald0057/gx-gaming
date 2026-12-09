import { createReportChannel, type HidReport } from '@gx-gaming/hid';
import {
  Command,
  createGxClient,
  GxDeviceError,
  decodeFrame,
  decodeRequest,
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
  validateMouseConfiguration,
  type MouseCapabilities,
  type MouseConfiguration,
  type MouseProfile,
} from '@gx-gaming/mouse-model';
import {
  bindingToWire,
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
  battery: { percent: number; charge: number };
  upload?: { metadata: GxMacroInfo; bytes: Uint8Array; offset: number };
}
function fail(code: number): never {
  throw new GxDeviceError(code);
}
function seed(index: 1 | 2): SimMouse {
  const compact = index === 2;
  const capabilities: MouseCapabilities = {
    previewSupported: false,
    profileManagement: true,
    cpi: {
      editable: false,
      presets: [800, 1200, 1800, 2500, 3200, 6400, 13000, 26000],
      min: 50,
      max: 26000,
      step: 50,
      maxStages: 8,
      independentAxes: false,
    },
    reportRates: compact ? [125, 500, 1000, 2000] : [125, 250, 500, 1000, 2000, 4000, 8000],
    profileCount: 4,
    buttonIds,
    rgbZoneCount: 1,
    lightingEffects: compact
      ? ['off', 'static', 'breathing']
      : ['off', 'static', 'breathing', 'spectrum', 'reactive'],
    lightingSpeed: { min: 1, max: 1000 },
    sensor: {
      liftOffDistances: compact ? [1, 2] : [1, 2, 3],
      motionSync: true,
      angleSnapping: !compact,
      rippleControl: !compact,
      debounce: { min: compact ? 2 : 0, max: compact ? 12 : 20, step: 1 },
    },
    macros: {
      maxCount: 4,
      maxActionsPerMacro: 32,
      totalStorageBytes: 1536,
      repeatModes: compact
        ? ['once', 'count', 'while-pressed']
        : ['once', 'count', 'while-pressed', 'toggle'],
    },
    battery: true,
    onboardStorageBytes: 0,
  };
  const ram = createDefaultConfiguration(capabilities);
  ram.profiles = [ram.profiles[0]!];
  ram.profiles[0]!.name = 'Default';
  ram.profiles[0]!.settings.lighting = {
    enabled: true,
    effect: 'static',
    color: '#64e6c5',
    brightness: 75,
    speed: 500,
    idleTimeoutMinutes: 1,
    profileLinked: true,
  };
  ram.profiles[0]!.settings.activeCpiStage = 1;
  ram.activeProfileId = 'profile-1';
  if (compact) ram.profiles[0]!.settings.reportRate = 2000;
  ram.macros = [
    {
      id: 'macro-0',
      name: 'Test',
      repeatMode: 'once',
      repeatCount: 1,
      actions: [{ id: 'action-0', type: 'delay', value: 25 }],
    },
  ];
  const caps = new Map<number, GxCapabilities>([
    [0, { feature: 0, subMask: 3 }],
    [1, { feature: 1, subMask: 3, rates: [...capabilities.reportRates] }],
    [2, { feature: 2, subMask: 3, values: [...capabilities.cpi.presets!] }],
    [3, { feature: 3, subMask: 63, maxProfiles: capabilities.profileCount, maxNameBytes: 32 }],
    [4, { feature: 4, subMask: 3, controlCount: 5, actionMask: 0x7ff }],
    [
      5,
      {
        feature: 5,
        subMask: 7,
        maxCount: 4,
        maxActions: 32,
        totalBytes: 1536,
        repeatMask: compact ? 7 : 15,
        maxDelayMs: 65535,
        opcodeMask: 0x7e,
      },
    ],
    [
      6,
      {
        feature: 6,
        subMask: 127,
        zones: 1,
        effectMask: compact ? 7 : 31,
        speedMin: 1,
        speedMax: 1000,
      },
    ],
    [
      7,
      {
        feature: 7,
        subMask: compact ? 39 : 63,
        lodValues: capabilities.sensor.liftOffDistances.map((n) => n * 1000),
        debounceMin: capabilities.sensor.debounce.min,
        debounceMax: capabilities.sensor.debounce.max,
        debounceStep: 1,
      },
    ],
  ]);

  return {
    info: {
      uid: new TextEncoder().encode(compact ? 'GX83-M2-009C71E2' : 'GX83-M1-00A4F21C'),
      firmwareVersion: 0x01000000,
      hardwareVersion: compact ? 3 : 2,
      kind: 1,
      featureMask: 0xff,
    },
    capabilities,
    caps,
    ram,
    battery: { percent: 255, charge: 0 },
  };
}

/** Firmware simulator at the HID boundary: no direct configuration calls from the host. */
export function createGxSimulator(
  options: { access?: Partial<NonNullable<MouseCapabilities['access']>> } = {},
) {
  const mice = new Map<number, SimMouse>([
    [1, seed(1)],
    [2, seed(2)],
  ]);
  const accessKeys = [
    'battery',
    'rate',
    'cpi',
    'profiles',
    'buttons',
    'macros',
    'lighting',
    'sensor',
  ] as const;
  for (const mouse of mice.values()) {
    for (const [featureId, key] of accessKeys.entries()) {
      const cap = mouse.caps.get(featureId)!;
      cap.subMask = options.access?.[key] ?? cap.subMask;
      if (!cap.subMask) mouse.caps.delete(featureId);
    }
    mouse.info = {
      ...mouse.info,
      featureMask: [...mouse.caps.keys()].reduce((mask, id) => mask | (1 << id), 0),
    };
  }
  const dongleInfo: GxDeviceInfo = {
    uid: new TextEncoder().encode('GX83-DG-00000001'),
    firmwareVersion: 0x01000000,
    hardwareVersion: 1,
    kind: 3,
    featureMask: 0,
  };
  let active = false;
  let unplug = () => {};
  const state = (mouse: SimMouse) => ({
    activeProfile: numericId(mouse.ram.activeProfileId, 'profile'),
  });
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
      return { major: 3, minor: 0 };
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
    if (command === Command.GET_STATE && target === 0) return { activeProfile: 0 };
    const mouse = mice.get(target) ?? fail(8);
    if (command === Command.GET_CAPS) return mouse.caps.get(request.args.feature) ?? fail(4);
    if (command === Command.GET_STATE) return state(mouse);
    const permissions: Partial<Record<number, [number, number]>> = {
      0x20: [3, 0],
      0x21: [3, 0],
      0x22: [3, 1],
      0x23: [3, 2],
      0x24: [3, 3],
      0x25: [3, 4],
      0x26: [3, 5],
      0x30: [1, 0],
      0x31: [1, 1],
      0x32: [2, 0],
      0x33: [2, 1],
      0x36: [4, 0],
      0x37: [4, 1],
      0x40: [5, 0],
      0x41: [5, 1],
      0x42: [5, 1],
      0x43: [5, 1],
      0x44: [5, 0],
      0x45: [5, 2],
      0x46: [5, 1],
      0x50: [6, 0],
      0x52: [7, 0],
    };
    const permission = permissions[command];
    if (permission && !((mouse.caps.get(permission[0])?.subMask ?? 0) & (1 << permission[1])))
      fail(4);
    if (command === Command.GET_BATTERY) {
      const mask = mouse.caps.get(0)?.subMask ?? fail(4);
      return {
        percent: mask & 1 ? mouse.battery.percent : 255,
        charge: mask & 2 ? mouse.battery.charge : 0,
      };
    }
    const config = cloneMouseConfiguration(mouse.ram);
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
          const defaults = seed(target === 2 ? 2 : 1).ram;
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
        return { active: s.cpiStages.findIndex((stage) => stage.id === s.activeCpiStage) };
      }
      case Command.SET_CPI_STATE: {
        const a = request.args,
          s = getProfile(config, a.profile).settings;
        if (a.active >= s.cpiStages.length) fail(3);
        s.activeCpiStage = a.active + 1;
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
        getProfile(config, a.profile);
        if (!id || !(0x7ff & (1 << a.action.kind))) fail(4);
        if (a.action.kind === 8 && !mouse.capabilities.cpi.presets!.includes(a.action.arg0))
          fail(3);
        return;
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
        macroFromWire(upload.bytes);
        delete mouse.upload;
        return;
      }
      case Command.MACRO_READ: {
        const a = request.args,
          bytes = macroToWire(macroMetadata(config, a.id).macro);
        if (a.offset > bytes.length) fail(3);
        return { id: a.id, offset: a.offset, data: bytes.slice(a.offset, a.offset + a.dataLength) };
      }
      case Command.MACRO_DELETE:
        if (request.args.id >= mouse.capabilities.macros.maxCount) fail(3);
        return;
      case Command.MACRO_ABORT:
        if (mouse.upload?.metadata.id === request.args.id) delete mouse.upload;
        return;
      case Command.GET_LIGHTING:
        if (request.args.zone) fail(8);
        getProfile(config, request.args.profile);
        {
          const mask = mouse.caps.get(6)!.subMask;
          return {
            enabled: Boolean(mask & 2),
            effect: mask & 4 ? 1 : 0,
            red: mask & 8 ? 100 : 0,
            green: mask & 8 ? 230 : 0,
            blue: mask & 8 ? 197 : 0,
            brightness: mask & 16 ? 75 : 0,
            speed: mask & 32 ? 500 : 0,
            idleSeconds: mask & 64 ? 60 : 0,
          };
        }
      case Command.SET_LIGHTING:
        if (request.args.writeMask & ~(mouse.caps.get(6)?.subMask ?? 0)) fail(4);
        {
          const { writeMask, lighting } = request.args;
          const cap = mouse.caps.get(6)! as Extract<GxCapabilities, { feature: 6 }>;
          if (writeMask & 4 && !(cap.effectMask & (1 << lighting.effect))) fail(4);
          if (writeMask & 32 && (lighting.speed < cap.speedMin || lighting.speed > cap.speedMax))
            fail(3);
        }
        if (request.args.zone) fail(8);
        getProfile(config, request.args.profile);
        return;
      case Command.GET_SENSOR:
        getProfile(config, request.args.profile);
        {
          const mask = mouse.caps.get(7)!.subMask;
          return {
            lodUm: mask & 2 ? 1000 : 0,
            flags: mask & 4 ? 1 : 0,
            debounceMs: mask & 32 ? 4 : 0,
          };
        }
      case Command.SET_SENSOR:
        if (request.args.writeMask & ~(mouse.caps.get(7)?.subMask ?? 0)) fail(4);
        {
          const { writeMask, sensor } = request.args;
          const cap = mouse.caps.get(7)! as Extract<GxCapabilities, { feature: 7 }>;
          if (writeMask & 2 && !cap.lodValues.includes(sensor.lodUm)) fail(3);
          if (
            writeMask & 32 &&
            (sensor.debounceMs < cap.debounceMin ||
              sensor.debounceMs > cap.debounceMax ||
              (sensor.debounceMs - cap.debounceMin) % cap.debounceStep)
          )
            fail(3);
        }
        getProfile(config, request.args.profile);
        return;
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
            value = await handle(request);
            emit(
              encodeResponse(
                frame.command as GxCommand,
                frame.seq,
                value as GxResponse<GxCommand>,
                0,
              ),
            );
            return;
          } catch (error) {
            code = error instanceof GxDeviceError ? error.code : 3;
          }
          emit(encodeResponse(frame.command as GxCommand, frame.seq, undefined, code));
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
    setBattery(target: number, value: { percent: number; charge: number }) {
      if (
        !Number.isInteger(value.percent) ||
        (value.percent !== 255 && (value.percent < 0 || value.percent > 100)) ||
        !Number.isInteger(value.charge) ||
        value.charge < 0 ||
        value.charge > 3
      )
        throw new Error('Invalid battery telemetry');
      const mouse = mice.get(target) ?? fail(8);
      mouse.battery = { ...value };
    },
    powerCycle() {
      unplug();
      mice.set(1, seed(1));
      mice.set(2, seed(2));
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
