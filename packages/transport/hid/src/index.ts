export interface HidReport {
  type: 'input' | 'output' | 'feature';
  id: number;
  data: Uint8Array;
}

/** Platform boundary. The browser implementation privately owns its native handle. */
export interface HidBackend {
  send(report: HidReport): Promise<void>;
  /** Preserve the platform's complete feature report buffer, including any report-ID prefix. */
  readFeature(id: number): Promise<Uint8Array>;
  subscribe(listener: (report: HidReport) => void): () => void;
  onDisconnect(listener: () => void): () => void;
  close(): Promise<void>;
}

export interface ReportChannel {
  send(report: HidReport): Promise<void>;
  readFeature(id: number): Promise<Uint8Array>;
  subscribe(listener: (report: HidReport) => void): () => void;
  onDisconnect(listener: (reason: string) => void): () => void;
  acquireExclusive(): Promise<{ channel: ReportChannel; release(): Promise<void> }>;
  close(): Promise<void>;
}

export function createReportChannel(
  backend: HidBackend,
  options: { timeoutMs?: number } = {},
): ReportChannel {
  const timeoutMs = options.timeoutMs ?? 5000;
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) throw new Error('Invalid HID timeout');
  let closed = false;
  let tail: Promise<void> = Promise.resolve();
  let closing: Promise<void> | undefined;
  let lease: { token: symbol; phase: 'pending' | 'active' | 'releasing' } | undefined;
  const inputs = new Map<(report: HidReport) => void, symbol | undefined>();
  const disconnects = new Set<(reason: string) => void>();
  const active = new Set<(error: Error) => void>();
  let offInput = () => {};
  let offDisconnect = () => {};
  const invalidate = (reason: string) => {
    if (closed) return;
    closed = true;
    offInput();
    offDisconnect();
    const error = new Error(`HID ${reason}`);
    for (const reject of [...active]) reject(error);
    inputs.clear();
    closing = Promise.resolve().then(() => backend.close());
    void closing.catch(() => {});
    for (const listener of disconnects) {
      try {
        listener(reason);
      } catch {
        /* Observers do not own I/O cleanup. */
      }
    }
    disconnects.clear();
  };
  const assertAccess = (token?: symbol) => {
    if (closed) throw new Error('HID channel is closed');
    if (token && (lease?.token !== token || lease.phase !== 'active'))
      throw new Error('HID lease has expired');
    if (!token && lease) throw new Error('HID connection is exclusive');
  };
  const validateId = (id: number) => {
    if (!Number.isInteger(id) || id < 0 || id > 255) throw new Error('Invalid HID report ID');
  };
  const bounded = <T>(operation: () => Promise<T>): Promise<T> =>
    new Promise((resolve, reject) => {
      let settled = false;
      const finish = (action: () => void) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        active.delete(fail);
        action();
      };
      const fail = (error: Error) => finish(() => reject(error));
      active.add(fail);
      const timer = setTimeout(() => {
        fail(new Error('HID timeout; operation outcome may be unknown'));
        invalidate('timeout');
      }, timeoutMs);
      Promise.resolve()
        .then(() => {
          if (settled) return undefined;
          return operation();
        })
        .then(
          (value) => finish(() => resolve(value as T)),
          (error) => fail(error instanceof Error ? error : new Error(String(error))),
        );
    });
  const enqueue = <T>(operation: () => Promise<T>): Promise<T> => {
    const result = tail.then(() => {
      if (closed) throw new Error('HID channel is closed');
      return bounded(operation);
    });
    tail = result.then(
      () => undefined,
      () => undefined,
    );
    return result;
  };
  offInput = backend.subscribe((report) => {
    if (closed) return;
    for (const [listener, token] of inputs) {
      const allowed = token ? lease?.token === token : !lease || lease.phase === 'pending';
      if (allowed) {
        try {
          listener({ ...report, data: report.data.slice() });
        } catch {
          /* A consumer cannot interrupt other observers. */
        }
      }
    }
  });
  offDisconnect = backend.onDisconnect(() => invalidate('disconnected'));
  const view = (token?: symbol): ReportChannel => ({
    async send(report) {
      assertAccess(token);
      validateId(report.id);
      if (report.type !== 'output' && report.type !== 'feature')
        throw new Error('Cannot send an input report');
      const copy = { ...report, data: report.data.slice() };
      await enqueue(() => backend.send(copy));
    },
    async readFeature(id) {
      assertAccess(token);
      validateId(id);
      return (await enqueue(() => backend.readFeature(id))).slice();
    },
    subscribe(listener) {
      assertAccess(token);
      inputs.set(listener, token);
      return () => {
        inputs.delete(listener);
      };
    },
    onDisconnect(listener) {
      if (closed) {
        listener('closed');
        return () => {};
      }
      disconnects.add(listener);
      return () => {
        disconnects.delete(listener);
      };
    },
    async acquireExclusive() {
      assertAccess(token);
      if (token) throw new Error('Nested HID leases are not supported');
      const owner = Symbol('HID lease');
      lease = { token: owner, phase: 'pending' };
      await tail;
      if (closed) throw new Error('HID channel is closed');
      lease.phase = 'active';
      let released = false;
      return {
        channel: view(owner),
        async release() {
          if (released) return;
          released = true;
          if (lease?.token !== owner) return;
          lease.phase = 'releasing';
          await tail;
          for (const [listener, listenerOwner] of inputs)
            if (listenerOwner === owner) inputs.delete(listener);
          if (lease?.token === owner) lease = undefined;
        },
      };
    },
    async close() {
      if (token && lease?.token !== token) throw new Error('HID lease has expired');
      invalidate('closed');
      await closing;
    },
  });
  return view();
}
