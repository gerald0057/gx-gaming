import type {
  DeviceDefinition,
  DeviceSessionSnapshot,
  DeviceMode,
  ConfigurationWriteMode,
} from '@gx-gaming/device-contracts';
import { ConfigurationConflictError } from '@gx-gaming/configuration';

function notify<T>(listener: (snapshot: T) => void, snapshot: T): void {
  try {
    listener(snapshot);
  } catch {
    /* Observers do not own state transitions or I/O cleanup. */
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
  resetConfiguration(scope?: string): Promise<void>;
  refreshConfiguration(discardDraft?: boolean): Promise<void>;
  restoreDraft(value: T): void;
  setWriteMode(mode: ConfigurationWriteMode): void;
  runExclusive<R>(mode: 'ota' | 'rf-test', operation: () => Promise<R>): Promise<R>;
}
export function createDeviceSession<T, C>(
  definition: DeviceDefinition<T, C>,
  options: { writeMode?: ConfigurationWriteMode } = {},
): DeviceSession<T, C> {
  const persistent = definition.configurationPersistence !== 'none';
  const state: DeviceSessionSnapshot<T, C> = {
    configurationPersistence: persistent ? 'flash' : 'none',
    status: {},
    commandAcknowledged: false,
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
    writeMode: options.writeMode ?? 'immediate',
    previewSupported: definition.previewSupported ?? true,
    conflicted: false,
  };
  if (state.writeMode === 'preview' && !state.previewSupported)
    throw new Error('Preview is not supported by this device');
  const listeners = new Set<(snapshot: DeviceSessionSnapshot<T, C>) => void>();
  let generation = 0,
    statusRevision = 0,
    pendingSaves = 0,
    activeOperations = 0;
  let tail: Promise<void> = Promise.resolve(),
    lifecycle: Promise<void> = Promise.resolve();
  let maintenanceRunning = false,
    refreshRequested = false,
    refreshing = false;
  let applied: T | null = null;
  let offDisconnect = () => {},
    offConfiguration = () => {},
    offStatus = () => {};
  const getSnapshot = () => structuredClone(state);
  const publish = () => {
    for (const listener of [...listeners]) notify(listener, getSnapshot());
  };
  const isDirty = () =>
    persistent &&
    (state.deviceConfiguration === null ||
      !definition.isConfigurationEqual(state.configuration, state.deviceConfiguration));
  const requireReady = () => {
    if (state.connectionState !== 'ready') throw new Error('Device is not connected');
    if (state.mode !== 'normal') throw new Error(`Device mode is ${state.mode}`);
  };
  const checkEpoch = (epoch: number) => {
    if (generation !== epoch) throw new Error('Configuration operation canceled by disconnect');
  };
  const enqueue = <R>(operation: () => Promise<R>): Promise<R> => {
    const result = tail.then(operation);
    tail = result.then(
      () => undefined,
      () => undefined,
    );
    return result;
  };
  const enqueueLifecycle = (operation: () => Promise<void>) => {
    const result = lifecycle.then(operation);
    lifecycle = result.catch(() => {});
    return result;
  };
  const setError = (error: unknown, epoch: number) => {
    if (generation !== epoch) return;
    state.errorMessage = error instanceof Error ? error.message : String(error);
    if (error instanceof ConfigurationConflictError) state.conflicted = true;
    publish();
  };
  const refresh = async (discardDraft = false) => {
    requireReady();
    beginBoundary(discardDraft);
    const epoch = generation,
      revision = state.revision;
    try {
      await enqueue(async () => {
        checkEpoch(epoch);
        const ram = await definition.configuration.read();
        checkEpoch(epoch);
        const flash = persistent ? await definition.configuration.read('flash') : ram;
        checkEpoch(epoch);
        const external = applied !== null && !definition.isConfigurationEqual(applied, ram);
        const keepDraft =
          !discardDraft && (state.dirty || state.conflicted || (!persistent && state.revision > 0));
        state.deviceConfiguration = structuredClone(flash);
        applied = structuredClone(ram);
        if (state.revision === revision && !keepDraft) {
          state.configuration = structuredClone(ram);
          state.conflicted = false;
          state.errorMessage = '';
        } else if (persistent && external && keepDraft) {
          state.conflicted = true;
          state.errorMessage = new ConfigurationConflictError().message;
        }
        state.dirty = isDirty();
        const statusAtRead = statusRevision;
        const status = definition.readStatus ? await definition.readStatus() : {};
        checkEpoch(epoch);
        if (statusRevision === statusAtRead) state.status = status;
        if (discardDraft && state.revision === revision) state.commandAcknowledged = false;
        publish();
      });
    } finally {
      endBoundary();
    }
  };
  const scheduleRefresh = () => {
    if (
      !refreshRequested ||
      refreshing ||
      activeOperations ||
      state.connectionState !== 'ready' ||
      state.mode !== 'normal'
    )
      return;
    refreshRequested = false;
    refreshing = true;
    const epoch = generation;
    void refresh()
      .catch((error) => setError(error, epoch))
      .finally(() => {
        refreshing = false;
        scheduleRefresh();
      });
  };
  const finish = (epoch: number, persisted: boolean, publishResult = true) => {
    if (generation !== epoch) return;
    activeOperations--;
    if (persisted) pendingSaves--;
    state.saving = pendingSaves > 0;
    if (publishResult) {
      publish();
      scheduleRefresh();
    }
  };
  const updateLegacy = async (value: T) => {
    requireReady();
    if (!persistent && state.conflicted)
      throw new Error('Reload device before sending another command');
    definition.configuration.validate(value);
    if (!persistent && definition.isConfigurationEqual(value, state.configuration)) return;
    const copy = structuredClone(value),
      base = structuredClone(state.configuration),
      epoch = generation,
      preview = state.writeMode === 'preview';
    if (preview && !state.previewSupported)
      throw new Error('Preview is not supported by this device');
    state.commandAcknowledged = false;
    state.configuration = structuredClone(copy);
    const revision = ++state.revision;
    state.dirty = isDirty();
    if (state.conflicted) {
      publish();
      return;
    }
    state.errorMessage = '';
    activeOperations++;
    if (!preview) {
      pendingSaves++;
      state.saving = true;
    }
    const writing = enqueue(async () => {
      checkEpoch(epoch);
      if (state.conflicted)
        throw persistent
          ? new ConfigurationConflictError()
          : new Error('Reload device before sending another command');
      try {
        await definition.configuration.apply(copy, { preview, base });
        checkEpoch(epoch);
        applied = structuredClone(copy);
        if (preview) return undefined;
        if (!persistent) return await definition.configuration.read();
        const stored = await definition.configuration.read('flash');
        checkEpoch(epoch);
        if (!definition.isConfigurationEqual(copy, stored))
          throw new Error('Flash readback does not match the requested configuration');
        return stored;
      } catch (error) {
        if (!persistent && generation === epoch) state.conflicted = true;
        if (generation === epoch && persistent) {
          try {
            const stored = await definition.configuration.read('flash');
            if (generation === epoch) {
              state.deviceConfiguration = structuredClone(stored);
              state.dirty = isDirty();
            }
          } catch {
            /* Retain the last confirmed Flash state after a failed link. */
          }
        }
        throw error;
      }
    });
    publish();
    try {
      const stored = await writing;
      checkEpoch(epoch);
      if (stored !== undefined) {
        if (!persistent && state.revision === revision) state.commandAcknowledged = true;
        state.deviceConfiguration = structuredClone(stored);
        if (state.revision === revision && persistent) {
          state.configuration = structuredClone(stored);
          state.errorMessage = '';
        }
        state.dirty = isDirty();
      }
    } catch (error) {
      setError(error, epoch);
      throw error;
    } finally {
      finish(epoch, !preview);
    }
  };

  type Batch = {
    value: T;
    revision: number;
    epoch: number;
    preview: boolean;
    flush: boolean;
    done: boolean;
    promise: Promise<void>;
    resolve: () => void;
    reject: (error: unknown) => void;
    wake?: () => void;
  };
  const batches = new Set<Batch>();
  let queued: Batch | undefined;
  let verification: Batch | undefined;
  let readTimer: ReturnType<typeof setTimeout> | undefined;
  let lastApplyStart = -Infinity;
  let barriers = 0;
  let batchFailure = 0;
  let lastBatchError: unknown;
  const settle = (batch: Batch, error?: unknown, publishResult = true) => {
    if (batch.done) return;
    batch.done = true;
    batches.delete(batch);
    if (error === undefined) batch.resolve();
    else batch.reject(error);
    finish(batch.epoch, !batch.preview, publishResult);
  };
  const cancelVerification = () => {
    clearTimeout(readTimer);
    readTimer = undefined;
    const batch = verification;
    verification = undefined;
    if (batch) settle(batch, undefined, false);
  };
  const flushQueued = () => {
    const batch = queued;
    queued = undefined; // Seal the FIFO position; later edits get a new slot.
    if (batch) {
      batch.flush = true;
      batch.wake?.();
    }
  };
  const discardQueued = () => {
    const batch = queued;
    queued = undefined;
    if (batch) {
      batch.wake?.();
      settle(batch, undefined, false);
    }
  };
  const cancelBatches = (error: unknown, origin?: Batch) => {
    clearTimeout(readTimer);
    readTimer = undefined;
    queued = verification = undefined;
    for (const batch of batches) {
      batch.wake?.();
      const reason =
        origin && batch !== origin && !persistent
          ? new Error('Reload device before sending another command')
          : error;
      settle(batch, reason, false);
    }
    lastApplyStart = -Infinity;
  };
  const beginBoundary = (discard = false) => {
    if (!definition.canCoalesceUpdate) return;
    barriers++;
    if (discard) discardQueued();
    else flushQueued();
    cancelVerification();
  };
  const endBoundary = () => {
    if (definition.canCoalesceUpdate) barriers--;
  };
  const failBatches = (error: unknown, epoch: number, origin: Batch) => {
    if (generation !== epoch) return;
    batchFailure++;
    lastBatchError = error;
    if (!persistent) state.conflicted = true;
    cancelBatches(error, origin);
    setError(error, epoch);
  };
  const verify = (batch: Batch) => {
    verification = batch;
    readTimer = setTimeout(() => {
      readTimer = undefined;
      void enqueue(async () => {
        if (verification !== batch || batch.done) return;
        checkEpoch(batch.epoch);
        const ram = await definition.configuration.read();
        checkEpoch(batch.epoch);
        const stored = persistent ? await definition.configuration.read('flash') : ram;
        checkEpoch(batch.epoch);
        state.deviceConfiguration = structuredClone(stored);
        if (persistent && !batch.preview && !definition.isConfigurationEqual(batch.value, stored))
          throw new Error('Flash readback does not match the requested configuration');
        if (state.revision === batch.revision) {
          if (!persistent) state.commandAcknowledged = true;
          state.errorMessage = '';
        }
        state.dirty = isDirty();
        publish();
      })
        .catch((error) => failBatches(error, batch.epoch, batch))
        .finally(() => {
          if (verification === batch) verification = undefined;
          settle(batch);
        });
    }, 300);
  };
  const executeBatch = async (batch: Batch) => {
    try {
      if (batch.done) return;
      checkEpoch(batch.epoch);
      const delay = lastApplyStart + 100 - Date.now();
      if (!batch.flush && delay > 0) {
        await new Promise<void>((resolve) => {
          const timer = setTimeout(() => batch.wake?.(), delay);
          batch.wake = () => {
            clearTimeout(timer);
            delete batch.wake;
            resolve();
          };
        });
      }
      if (batch.done) return;
      checkEpoch(batch.epoch);
      if (state.conflicted) throw new ConfigurationConflictError();
      if (queued === batch) queued = undefined;
      // Detach both payload and baseline before calling application code.
      const target = structuredClone(batch.value);
      const base = structuredClone(applied!);
      lastApplyStart = Date.now();
      await definition.configuration.apply(target, { preview: batch.preview, base });
      checkEpoch(batch.epoch);
      applied = structuredClone(target);
      if (batches.size === 1 && !barriers) verify(batch);
      else settle(batch);
    } catch (error) {
      failBatches(error, batch.epoch, batch);
      settle(batch, error);
    }
  };
  const updateCoalesced = (value: T): Promise<void> => {
    requireReady();
    if (!persistent && state.conflicted)
      throw new Error('Reload device before sending another command');
    definition.configuration.validate(value);
    if (!persistent && definition.isConfigurationEqual(value, state.configuration))
      return Promise.resolve();
    const preview = state.writeMode === 'preview';
    if (preview && !state.previewSupported)
      throw new Error('Preview is not supported by this device');
    const copy = structuredClone(value);
    const coalescable = definition.canCoalesceUpdate!(state.configuration, copy);
    cancelVerification();
    if (!coalescable || (queued && queued.preview !== preview)) flushQueued();
    state.configuration = copy;
    state.commandAcknowledged = false;
    const revision = ++state.revision;
    state.dirty = isDirty();
    if (state.conflicted) {
      publish();
      return Promise.resolve();
    }
    state.errorMessage = '';
    if (coalescable && queued) {
      queued.value = copy;
      queued.revision = revision;
      const promise = queued.promise;
      publish();
      return promise;
    }
    let resolve!: () => void;
    let reject!: (error: unknown) => void;
    const promise = new Promise<void>((done, failed) => {
      resolve = done;
      reject = failed;
    });
    // Own one rejection handler per batch, not one waiter per input event.
    void promise.catch(() => {});
    const batch: Batch = {
      value: copy,
      revision,
      epoch: generation,
      preview,
      flush: !coalescable,
      done: false,
      promise,
      resolve,
      reject,
    };
    batches.add(batch);
    activeOperations++;
    if (!preview) pendingSaves++;
    state.saving = pendingSaves > 0;
    if (coalescable) queued = batch;
    void enqueue(() => executeBatch(batch));
    publish();
    return promise;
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
      const epoch = ++generation,
        keepDraft = persistent && state.dirty && state.deviceConfiguration !== null,
        writes = tail;
      cancelBatches(new Error('Configuration operation canceled by disconnect'));
      state.connectionState = 'connecting';
      state.commandAcknowledged = false;
      state.errorMessage = '';
      state.saving = false;
      pendingSaves = 0;
      activeOperations = 0;
      offDisconnect();
      offConfiguration();
      offStatus();
      offDisconnect =
        definition.onDisconnect?.((error) => {
          ++generation;
          cancelBatches(error);
          pendingSaves = activeOperations = 0;
          state.connectionState = 'disconnected';
          state.saving = false;
          state.status = {};
          state.commandAcknowledged = false;
          state.errorMessage = error.message;
          publish();
        }) ?? (() => {});
      offConfiguration =
        definition.onConfigurationChanged?.(() => {
          refreshRequested = true;
          scheduleRefresh();
        }) ?? (() => {});
      offStatus =
        definition.onStatusChanged?.((status) => {
          if (generation !== epoch) return;
          statusRevision++;
          state.status = structuredClone(status);
          publish();
        }) ?? (() => {});
      try {
        publish();
        await writes;
        if (generation !== epoch) return;
        await enqueueLifecycle(async () => {
          if (generation !== epoch) return;
          await definition.connect();
          if (generation !== epoch) return;
          const ram = await definition.configuration.read();
          if (generation !== epoch) return;
          const stored = persistent ? await definition.configuration.read('flash') : ram;
          if (generation !== epoch) return;
          const statusAtRead = statusRevision;
          const status = definition.readStatus ? await definition.readStatus() : {};
          if (generation !== epoch) return;
          if (statusRevision === statusAtRead) state.status = status;
          applied = structuredClone(ram);
          state.deviceConfiguration = structuredClone(stored);
          if (!keepDraft) {
            state.configuration = structuredClone(ram);
            state.conflicted = false;
          }
          state.dirty = isDirty();
          state.connectionState = 'ready';
          state.mode = 'normal';
          publish();
          scheduleRefresh();
        });
      } catch (error) {
        if (generation === epoch) state.connectionState = 'error';
        setError(error, epoch);
        throw error;
      }
    },
    async disconnect() {
      ++generation;
      cancelBatches(new Error('Configuration operation canceled by disconnect'));
      offDisconnect();
      offConfiguration();
      offStatus();
      offDisconnect = offConfiguration = offStatus = () => {};
      pendingSaves = activeOperations = 0;
      refreshRequested = false;
      state.connectionState = 'disconnected';
      state.status = {};
      state.commandAcknowledged = false;
      state.saving = false;
      const closing = enqueueLifecycle(() => definition.disconnect());
      publish();
      await closing;
    },
    setWriteMode(mode) {
      requireReady();
      if (mode !== 'immediate' && mode !== 'preview') throw new Error('Invalid write mode');
      if (mode === 'preview' && !state.previewSupported)
        throw new Error('Preview is not supported by this device');
      state.writeMode = mode;
      publish();
    },
    restoreDraft(value) {
      state.commandAcknowledged = false;
      // Restoring a previously validated session draft performs no I/O; validate again before applying it.
      state.configuration = structuredClone(value);
      state.revision++;
      state.dirty = isDirty();
      state.conflicted =
        state.dirty || applied === null || !definition.isConfigurationEqual(value, applied);
      if (state.conflicted)
        state.errorMessage =
          'Recovered local draft. Save explicitly to apply it, or reload the device.';
      publish();
    },
    refreshConfiguration: refresh,
    updateConfiguration(value) {
      if (!definition.canCoalesceUpdate) return updateLegacy(value);
      try {
        return updateCoalesced(value);
      } catch (error) {
        return Promise.reject(error);
      }
    },
    async resetConfiguration(scope) {
      requireReady();
      state.commandAcknowledged = false;
      if (!definition.configuration.reset) throw new Error('Device reset is not supported');
      beginBoundary(true);
      const epoch = generation,
        revision = ++state.revision,
        preview = state.writeMode === 'preview';
      pendingSaves++;
      activeOperations++;
      state.saving = true;
      state.errorMessage = '';
      const resetting = enqueue(async () => {
        checkEpoch(epoch);
        try {
          const value = await definition.configuration.reset!({
            preview,
            ...(scope === undefined ? {} : { scope }),
          });
          checkEpoch(epoch);
          const stored = persistent ? await definition.configuration.read('flash') : value;
          checkEpoch(epoch);
          if (!preview && !definition.isConfigurationEqual(value, stored))
            throw new Error('Flash readback does not match the reset configuration');
          return { value, stored };
        } catch (error) {
          if (generation === epoch && (error as { code?: unknown } | null)?.code === 6) {
            const ram = await definition.configuration.read();
            checkEpoch(epoch);
            const flash = persistent ? await definition.configuration.read('flash') : ram;
            checkEpoch(epoch);
            applied = structuredClone(ram);
            state.deviceConfiguration = structuredClone(flash);
            if (state.revision === revision) {
              state.configuration = structuredClone(ram);
              state.conflicted = false;
            }
            state.dirty = isDirty();
          }
          throw error;
        }
      });
      publish();
      try {
        const result = await resetting;
        checkEpoch(epoch);
        applied = structuredClone(result.value);
        state.deviceConfiguration = structuredClone(result.stored);
        if (state.revision === revision) {
          state.configuration = structuredClone(result.value);
          state.commandAcknowledged = !persistent;
          state.conflicted = false;
        }
        state.dirty = isDirty();
      } catch (error) {
        setError(error, epoch);
        throw error;
      } finally {
        endBoundary();
        finish(epoch, true);
      }
    },
    async saveConfiguration() {
      requireReady();
      if (!persistent) throw new Error('Persistent storage is unsupported');
      if (!state.dirty && !state.conflicted) return;
      if (state.saving && (!definition.canCoalesceUpdate || barriers > 0))
        throw new Error('Save already in progress');
      const failureAtStart = batchFailure;
      beginBoundary();
      const epoch = generation,
        revision = state.revision,
        copy = structuredClone(state.configuration);
      pendingSaves++;
      activeOperations++;
      state.saving = true;
      state.errorMessage = '';
      const committing = enqueue(async () => {
        checkEpoch(epoch);
        if (definition.canCoalesceUpdate && batchFailure !== failureAtStart) throw lastBatchError;
        return definition.configuration.commit(copy);
      });
      publish();
      try {
        const committed = await committing;
        checkEpoch(epoch);
        if (!definition.isConfigurationEqual(copy, committed))
          throw new Error('Flash readback does not match the requested configuration');
        applied = structuredClone(committed);
        state.deviceConfiguration = structuredClone(committed);
        if (state.revision === revision) {
          state.configuration = structuredClone(committed);
          state.conflicted = false;
        }
        state.dirty = isDirty();
      } catch (error) {
        setError(error, epoch);
        throw error;
      } finally {
        endBoundary();
        finish(epoch, true);
      }
    },
    async runExclusive<R>(mode: 'ota' | 'rf-test', operation: () => Promise<R>): Promise<R> {
      requireReady();
      const epoch = generation,
        failureAtStart = batchFailure;
      beginBoundary();
      maintenanceRunning = true;
      state.mode = 'preparing';
      publish();
      try {
        await tail;
        checkEpoch(epoch);
        if (definition.canCoalesceUpdate && batchFailure !== failureAtStart) throw lastBatchError;
        state.mode = mode;
        publish();
        return await operation();
      } catch (error) {
        setError(error, epoch);
        throw error;
      } finally {
        endBoundary();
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
