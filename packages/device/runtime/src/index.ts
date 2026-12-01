import type {
  DeviceDefinition,
  DeviceSessionSnapshot,
  DeviceMode,
} from '@gx-gaming/device-contracts';

function notify<T>(listener: (snapshot: T) => void, snapshot: T): void {
  try {
    listener(snapshot);
  } catch {
    // Observers do not own state transitions or I/O cleanup.
  }
}

export interface DeviceSession<T, C> {
  readonly uid: string;
  getSnapshot(): DeviceSessionSnapshot<T, C>;
  subscribe(listener: (snapshot: DeviceSessionSnapshot<T, C>) => void): () => void;
  connect(): Promise<void>;
  disconnect(): Promise<void>;
  updateConfiguration(value: T): Promise<void>;
  saveConfiguration(): Promise<void>;
  /** Complete mode recovery with connect() after the exclusive operation. */
  runExclusive<R>(mode: 'ota' | 'rf-test', operation: () => Promise<R>): Promise<R>;
}

export function createDeviceSession<T, C>(definition: DeviceDefinition<T, C>): DeviceSession<T, C> {
  const state: DeviceSessionSnapshot<T, C> = {
    device: structuredClone(definition.device),
    capabilities: structuredClone(definition.capabilities),
    configuration: definition.createDefaultConfiguration(),
    deviceConfiguration: null,
    connectionState: 'disconnected',
    mode: 'normal',
    dirty: false,
    saving: false,
    errorMessage: '',
    revision: 0,
  };
  const listeners = new Set<(snapshot: DeviceSessionSnapshot<T, C>) => void>();
  let generation = 0;
  let tail: Promise<void> = Promise.resolve();
  let lifecycle: Promise<void> = Promise.resolve();
  let maintenanceRunning = false;
  const getSnapshot = () => structuredClone(state);
  const publish = () => {
    for (const listener of [...listeners]) notify(listener, getSnapshot());
  };
  const isDirty = () =>
    state.deviceConfiguration === null ||
    !definition.isConfigurationEqual(state.configuration, state.deviceConfiguration);
  const requireReady = () => {
    if (state.connectionState !== 'ready') throw new Error('Device is not connected');
    if (state.mode !== 'normal') throw new Error(`Device mode is ${state.mode}`);
  };
  const enqueue = <R>(operation: () => Promise<R>): Promise<R> => {
    const result = tail.then(operation);
    tail = result.then(
      () => undefined,
      () => undefined,
    );
    return result;
  };
  const enqueueLifecycle = (operation: () => Promise<void>): Promise<void> => {
    const result = lifecycle.then(operation);
    lifecycle = result.catch(() => {});
    return result;
  };
  const setError = (error: unknown, epoch: number) => {
    if (generation === epoch) {
      state.errorMessage = error instanceof Error ? error.message : String(error);
      publish();
    }
  };

  return {
    uid: definition.device.uid,
    getSnapshot,
    subscribe(listener) {
      listeners.add(listener);
      notify(listener, getSnapshot());
      return () => {
        listeners.delete(listener);
      };
    },
    async connect() {
      if (maintenanceRunning) throw new Error('Maintenance operation is still running');
      const epoch = ++generation;
      const keepDraft = state.dirty && state.deviceConfiguration !== null;
      const writes = tail;
      state.connectionState = 'connecting';
      state.errorMessage = '';
      state.saving = false;
      try {
        publish();
        // Waiting writes must not prevent a later disconnect from closing the handle.
        await writes;
        if (generation !== epoch) return;
        await enqueueLifecycle(async () => {
          if (generation !== epoch) return;
          await definition.connect();
          if (generation !== epoch) return;
          const configuration = await definition.configuration.read();
          if (generation !== epoch) return;
          state.deviceConfiguration = structuredClone(configuration);
          if (!keepDraft) state.configuration = structuredClone(configuration);
          state.dirty = isDirty();
          state.connectionState = 'ready';
          state.mode = 'normal';
          publish();
        });
      } catch (error) {
        if (generation === epoch) state.connectionState = 'error';
        setError(error, epoch);
        throw error;
      }
    },
    async disconnect() {
      ++generation;
      state.connectionState = 'disconnected';
      state.saving = false;
      const closing = enqueueLifecycle(() => definition.disconnect());
      publish();
      await closing;
    },
    async updateConfiguration(value) {
      requireReady();
      definition.configuration.validate(value);
      const copy = structuredClone(value);
      const epoch = generation;
      state.configuration = structuredClone(copy);
      state.revision++;
      state.dirty = isDirty();
      state.errorMessage = '';
      const writing = enqueue(async () => {
        if (generation !== epoch) return;
        await definition.configuration.apply(copy);
      });
      publish();
      try {
        await writing;
      } catch (error) {
        setError(error, epoch);
        throw error;
      }
    },
    async saveConfiguration() {
      requireReady();
      if (!state.dirty) return;
      if (state.saving) throw new Error('Save already in progress');
      const epoch = generation;
      const revision = state.revision;
      const copy = structuredClone(state.configuration);
      state.saving = true;
      state.errorMessage = '';
      const committing = enqueue(async () => {
        if (generation !== epoch) return undefined;
        return definition.configuration.commit(copy);
      });
      publish();
      try {
        const committed = await committing;
        if (generation !== epoch || committed === undefined) return;
        state.deviceConfiguration = structuredClone(committed);
        if (state.revision === revision) state.configuration = structuredClone(committed);
        state.dirty = isDirty();
      } catch (error) {
        setError(error, epoch);
        throw error;
      } finally {
        if (generation === epoch) {
          state.saving = false;
          publish();
        }
      }
    },
    async runExclusive<R>(mode: 'ota' | 'rf-test', operation: () => Promise<R>): Promise<R> {
      requireReady();
      const epoch = generation;
      maintenanceRunning = true;
      state.mode = 'preparing';
      publish();
      try {
        await tail;
        if (generation !== epoch) throw new Error('Device connection changed');
        state.mode = mode;
        publish();
        return await operation();
      } catch (error) {
        setError(error, epoch);
        throw error;
      } finally {
        maintenanceRunning = false;
        state.mode = 'recovering';
        publish();
      }
    },
  };
}

export function createDeviceManager<T, C>(initial: readonly DeviceSession<T, C>[] = []) {
  const sessions = new Map<string, DeviceSession<T, C>>();
  const subscriptions = new Map<string, () => void>();
  const listeners = new Set<(snapshots: DeviceSessionSnapshot<T, C>[]) => void>();
  const getSnapshots = () => [...sessions.values()].map((session) => session.getSnapshot());
  const publish = () => {
    for (const listener of [...listeners]) notify(listener, getSnapshots());
  };
  const add = (session: DeviceSession<T, C>) => {
    if (!session.uid || sessions.has(session.uid)) throw new Error('Duplicate or empty device UID');
    sessions.set(session.uid, session);
    subscriptions.set(session.uid, session.subscribe(publish));
  };
  for (const session of initial) add(session);
  return {
    getSnapshots,
    getSession: (uid: string) => sessions.get(uid),
    add,
    subscribe(listener: (snapshots: DeviceSessionSnapshot<T, C>[]) => void) {
      listeners.add(listener);
      notify(listener, getSnapshots());
      return () => {
        listeners.delete(listener);
      };
    },
    async initialize() {
      await Promise.allSettled([...sessions.values()].map((session) => session.connect()));
    },
    async remove(uid: string) {
      const session = sessions.get(uid);
      if (!session) return;
      await session.disconnect();
      subscriptions.get(uid)?.();
      subscriptions.delete(uid);
      sessions.delete(uid);
      publish();
    },
    async dispose() {
      const result = await Promise.allSettled(
        [...sessions.values()].map((session) => session.disconnect()),
      );
      for (const unsubscribe of subscriptions.values()) unsubscribe();
      subscriptions.clear();
      sessions.clear();
      publish();
      listeners.clear();
      return result;
    },
  };
}

export type DeviceManager<T, C> = ReturnType<typeof createDeviceManager<T, C>>;
export type { DeviceMode };
