import type { ReportChannel } from '@gx-gaming/hid';
import { integer } from './binary.js';
import { Flag, decodeFrame, type GxFrame } from './frame.js';
import {
  GxDeviceError,
  decodeResponse,
  encodeRequest,
  type GxCommand,
  type GxRequest,
  type GxResponse,
} from './commands.js';

export interface GxRequestOptions {
  guard?: () => void;
}
export interface GxTarget {
  readonly id: number;
  request<C extends GxCommand>(
    command: C,
    args: GxRequest<C>,
    options?: GxRequestOptions,
  ): Promise<GxResponse<C>>;
}
export interface GxClient {
  target(id: number): GxTarget;
  onDisconnect(listener: (error: Error) => void): () => void;
  close(): Promise<void>;
}
const clients = new WeakMap<ReportChannel, GxClient>();

/** Own one instance per physical channel. All routed targets share its complete request queue. */
export function createGxClient(
  channel: ReportChannel,
  options: { timeoutMs?: number } = {},
): GxClient {
  const existing = clients.get(channel);
  if (existing) return existing;
  const timeoutMs = options.timeoutMs ?? 3000;
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) throw new Error('Invalid protocol timeout');
  let stopped: Error | undefined;
  let tail: Promise<unknown> = Promise.resolve();
  let sequence = 0;
  let pending:
    | {
        command: number;
        seq: number;
        sent: boolean;
        response?: GxFrame;
        resolve: (frame: GxFrame) => void;
        reject: (error: Error) => void;
        timer: ReturnType<typeof setTimeout>;
      }
    | undefined;
  let offInput = () => {},
    offDisconnect = () => {};
  const disconnects = new Set<(error: Error) => void>();
  const stop = (error: Error) => {
    if (stopped) return;
    stopped = error;
    offInput();
    offDisconnect();
    if (pending) {
      clearTimeout(pending.timer);
      pending.reject(error);
      pending = undefined;
    }
    for (const fn of [...disconnects]) {
      try {
        fn(error);
      } catch {
        /* Observers cannot prevent cleanup. */
      }
    }
    disconnects.clear();
    void channel.close().catch(() => {});
  };
  const complete = () => {
    if (!pending?.sent || !pending.response) return;
    const current = pending;
    pending = undefined;
    clearTimeout(current.timer);
    current.resolve(current.response!);
  };
  offInput = channel.subscribe((report) => {
    if (report.type !== 'input' || report.id !== 0 || report.data[0] !== 0xa5 || stopped) return;
    try {
      const frame = decodeFrame(report.data);
      if (
        frame.flags & Flag.RESP &&
        pending &&
        frame.command === pending.command &&
        frame.seq === pending.seq
      ) {
        pending.response = frame;
        complete();
      }
    } catch (error) {
      stop(error instanceof Error ? error : new Error(String(error)));
    }
  });
  offDisconnect = channel.onDisconnect((reason) => stop(new Error(`HID ${reason}`)));
  const exchange = (data: Uint8Array) =>
    new Promise<GxFrame>((resolve, reject) => {
      pending = {
        command: data[1]!,
        seq: data[2]!,
        sent: false,
        resolve,
        reject,
        timer: setTimeout(
          () =>
            stop(
              new Error(
                'Protocol timeout; device outcome is unknown. Reconnect before continuing.',
              ),
            ),
          timeoutMs,
        ),
      };
      void channel.send({ id: 0, type: 'output', data }).then(
        () => {
          const current = pending;
          if (current && current.seq === data[2]) {
            current.sent = true;
            complete();
          }
        },
        (error) => stop(error instanceof Error ? error : new Error(String(error))),
      );
    });
  const client: GxClient = {
    target(id) {
      integer(id, 0, 254);
      return {
        id,
        async request<C extends GxCommand>(
          command: C,
          args: GxRequest<C>,
          requestOptions: GxRequestOptions = {},
        ): Promise<GxResponse<C>> {
          if (stopped) throw stopped;
          requestOptions.guard?.();
          const copy = structuredClone(args);
          encodeRequest(command, 0, id, copy); // Validate before joining the I/O queue.
          const result = tail.then(async () => {
            if (stopped) throw stopped;
            requestOptions.guard?.();
            const seq = sequence;
            sequence = (sequence + 1) & 255;
            const response = await exchange(encodeRequest(command, seq, id, copy));
            requestOptions.guard?.();
            try {
              return decodeResponse(command, response.payload);
            } catch (error) {
              if (!(error instanceof GxDeviceError))
                stop(error instanceof Error ? error : new Error(String(error)));
              throw error;
            }
          });
          tail = result.catch(() => {});
          return result;
        },
      };
    },
    onDisconnect(listener) {
      if (stopped) {
        listener(stopped);
        return () => {};
      }
      disconnects.add(listener);
      return () => {
        disconnects.delete(listener);
      };
    },
    async close() {
      stop(new Error('Protocol connection closed'));
      await channel.close();
    },
  };
  clients.set(channel, client);
  return client;
}
