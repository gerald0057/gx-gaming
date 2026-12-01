import { describe, expect, it, vi } from 'vitest';
import { createReportChannel, type HidBackend, type HidReport } from '../src/index.js';

function backend(send: (report: HidReport) => Promise<void> = async () => {}) {
  const inputs = new Set<(report: HidReport) => void>();
  const disconnected = new Set<() => void>();
  const port: HidBackend = {
    send,
    readFeature: async () => new Uint8Array([7, 10]),
    close: async () => {},
    subscribe: (listener) => {
      inputs.add(listener);
      return () => {
        inputs.delete(listener);
      };
    },
    onDisconnect: (listener) => {
      disconnected.add(listener);
      return () => {
        disconnected.delete(listener);
      };
    },
  };
  return {
    port,
    emit: (report: HidReport) => inputs.forEach((fn) => fn(report)),
    disconnect: () => disconnected.forEach((fn) => fn()),
  };
}

describe('HID report channel', () => {
  it('orders writes and owns a copy of the submitted bytes', async () => {
    let unblock!: () => void;
    const blocked = new Promise<void>((resolve) => {
      unblock = resolve;
    });
    const sent: number[] = [];
    const b = backend(async (report) => {
      sent.push(report.data[0]!);
      if (sent.length === 1) await blocked;
    });
    const channel = createReportChannel(b.port);
    const data = new Uint8Array([1]);
    const a = channel.send({ type: 'output', id: 4, data });
    data[0] = 9;
    const second = channel.send({ type: 'output', id: 4, data: new Uint8Array([2]) });
    await vi.waitFor(() => expect(sent).toEqual([1]));
    unblock();
    await a;
    await second;
    expect(sent).toEqual([1, 2]);
    await channel.close();
  });

  it('blocks ordinary traffic and input observers while an exclusive lease is active', async () => {
    const b = backend();
    const channel = createReportChannel(b.port);
    const seen: number[] = [];
    channel.subscribe((r) => seen.push(r.id));
    const lease = await channel.acquireExclusive();
    const owned: number[] = [];
    lease.channel.subscribe((r) => owned.push(r.id));
    await expect(channel.send({ type: 'output', id: 1, data: new Uint8Array() })).rejects.toThrow(
      /exclusive/i,
    );
    b.emit({ type: 'input', id: 8, data: new Uint8Array([3]) });
    expect(seen).toEqual([]);
    expect(owned).toEqual([8]);
    await lease.channel.send({ type: 'output', id: 1, data: new Uint8Array() });
    await lease.release();
    await expect(lease.channel.readFeature(7)).rejects.toThrow(/lease/i);
    await channel.send({ type: 'output', id: 1, data: new Uint8Array() });
    await channel.close();
  });

  it('rejects pending and future work on disconnect', async () => {
    let started = false;
    const b = backend(async () => {
      started = true;
      await new Promise(() => {});
    });
    const channel = createReportChannel(b.port);
    const sent = channel.send({ type: 'output', id: 2, data: new Uint8Array([1]) });
    const rejected = expect(sent).rejects.toThrow(/disconnect/i);
    await vi.waitFor(() => expect(started).toBe(true));
    b.disconnect();
    await rejected;
    await expect(channel.readFeature(2)).rejects.toThrow(/closed/i);
  });

  it('prevents an expired lease from closing a connection owned by a later lease', async () => {
    const b = backend();
    const channel = createReportChannel(b.port);
    const first = await channel.acquireExclusive();
    await first.release();
    const second = await channel.acquireExclusive();
    await expect(first.channel.close()).rejects.toThrow(/lease/i);
    await second.channel.send({ type: 'output', id: 1, data: new Uint8Array() });
    await second.release();
    await channel.close();
  });

  it('closes a timed-out channel without replaying a write', async () => {
    let attempts = 0;
    const b = backend(async () => {
      attempts++;
      await new Promise(() => {});
    });
    const channel = createReportChannel(b.port, { timeoutMs: 10 });
    await expect(channel.send({ type: 'output', id: 2, data: new Uint8Array() })).rejects.toThrow(
      /timeout/i,
    );
    await expect(channel.send({ type: 'output', id: 2, data: new Uint8Array() })).rejects.toThrow(
      /closed/i,
    );
    expect(attempts).toBe(1);
  });
});
