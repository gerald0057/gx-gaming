import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { createReportChannel, type HidBackend, type HidReport } from '@gx-gaming/hid';
import {
  Command,
  Flag,
  createGxClient,
  decodeFrame,
  encodeFrame,
  decodeRequest,
  encodeRequest,
  decodeResponse,
  encodeResponse,
  decodeNotification,
  encodeNotification,
  GxDeviceError,
} from '../src/index.js';

const unhex = (text: string) =>
  Uint8Array.from(
    text
      .split(' ')
      .filter(Boolean)
      .map((v) => parseInt(v, 16)),
  );
const vectors = JSON.parse(
  readFileSync(
    new URL('../../../../../docs/protocol/hid-protocol-v1-vectors.json', import.meta.url),
    'utf8',
  ),
) as {
  vectors: {
    name: string;
    valid: boolean;
    report_data_hex: string;
    fields?: { command: number; seq: number; flags: number; payload_hex: string };
    invalid_reason?: string;
  }[];
};

describe('confirmed A5 report format', () => {
  it.each(vectors.vectors.filter((v) => v.valid))('reads and reproduces independent $name', (v) => {
    const raw = unhex(v.report_data_hex);
    const frame = decodeFrame(raw);
    expect(frame.command).toBe(v.fields!.command);
    expect(frame.seq).toBe(v.fields!.seq);
    expect(frame.flags).toBe(v.fields!.flags);
    expect(frame.payload).toEqual(unhex(v.fields!.payload_hex));
    expect(encodeFrame(frame)).toEqual(raw);
    if (frame.flags & Flag.REQ) {
      const request = decodeRequest(frame);
      expect(
        encodeRequest(
          frame.command,
          frame.seq,
          request.target,
          request.args,
          Boolean(frame.flags & Flag.PREVIEW),
        ),
      ).toEqual(raw);
    } else if (frame.flags & Flag.RESP) {
      if (frame.payload[0])
        expect(() => decodeResponse(frame.command, frame.payload)).toThrow(GxDeviceError);
      else {
        const value = decodeResponse(frame.command, frame.payload);
        expect(
          encodeResponse(frame.command, frame.seq, value, 0, Boolean(frame.flags & Flag.PREVIEW)),
        ).toEqual(raw);
      }
    } else expect(decodeNotification(frame).target).toBe(1);
  });

  it.each(vectors.vectors.filter((v) => !v.valid))('rejects invalid $name', (v) => {
    expect(() => {
      const frame = decodeFrame(unhex(v.report_data_hex));
      if (frame.flags & Flag.REQ) decodeRequest(frame);
      else if (frame.flags & Flag.RESP) decodeResponse(frame.command, frame.payload);
      else decodeNotification(frame);
    }).toThrow();
  });

  it('routes via payload and encodes preview without version, length or status in the header', () => {
    const raw = encodeRequest(Command.SET_RATE, 255, 1, { profile: 2, hz: 8000 }, true);
    expect([...raw.slice(0, 9)]).toEqual([0xa5, 0x31, 255, 9, 1, 2, 0, 0x40, 0x1f]);
    expect([...raw.slice(9)]).toEqual(Array(55).fill(0));
    expect(() => encodeRequest(Command.SET_RATE, 0, 1, { profile: 2, hz: 65536 })).toThrow();
  });

  it('rejects PREVIEW on queries and upload staging before producing a report', () => {
    expect(() => encodeRequest(Command.GET_STATE, 0, 1, undefined, true)).toThrow();
    expect(() => encodeRequest(Command.MACRO_ABORT, 0, 1, { id: 0 }, true)).toThrow();
  });

  it('preserves a leading UTF-8 BOM character and rejects isolated UTF-16 surrogates', () => {
    const raw = encodeRequest(Command.RENAME_PROFILE, 0, 0, { profile: 1, name: '\uFEFF中文' });
    expect(decodeRequest(decodeFrame(raw)).args).toEqual({ profile: 1, name: '\uFEFF中文' });
    expect(() =>
      encodeRequest(Command.RENAME_PROFILE, 0, 0, { profile: 1, name: '\uD800' }),
    ).toThrow();
  });

  it('preserves Chinese UTF-8 names and rejects oversized names before sending', () => {
    const raw = encodeRequest(Command.RENAME_PROFILE, 0, 0, { profile: 1, name: '游戏配置' });
    expect(decodeRequest(decodeFrame(raw)).args).toEqual({ profile: 1, name: '游戏配置' });
    expect(() =>
      encodeRequest(Command.RENAME_PROFILE, 0, 0, { profile: 1, name: '测'.repeat(11) }),
    ).toThrow();
  });
});

function wire(onSend?: (data: Uint8Array) => void) {
  const listeners = new Set<(report: HidReport) => void>();
  const disconnects = new Set<() => void>();
  const sent: Uint8Array[] = [];
  const backend: HidBackend = {
    async send(report) {
      sent.push(report.data.slice());
      onSend?.(report.data);
    },
    async readFeature() {
      throw new Error('Unused');
    },
    subscribe(fn) {
      listeners.add(fn);
      return () => {
        listeners.delete(fn);
      };
    },
    onDisconnect(fn) {
      disconnects.add(fn);
      return () => {
        disconnects.delete(fn);
      };
    },
    async close() {},
  };
  return {
    channel: createReportChannel(backend),
    sent,
    receive(data: Uint8Array) {
      for (const listener of listeners) listener({ id: 0, type: 'input', data });
    },
    disconnect() {
      for (const fn of [...disconnects]) fn();
    },
  };
}

describe('one physical connection request queue', () => {
  it('keeps two targets ordered until each complete response and ignores unrelated sequence', async () => {
    const link = wire();
    const client = createGxClient(link.channel);
    const a = client.target(0).request(Command.GET_PROTOCOL_VERSION, undefined);
    const b = client.target(1).request(Command.GET_PROTOCOL_VERSION, undefined);
    await vi.waitFor(() => expect(link.sent).toHaveLength(1));
    const req = decodeFrame(link.sent[0]!);
    link.receive(
      encodeResponse(Command.GET_PROTOCOL_VERSION, (req.seq + 1) & 255, { major: 1, minor: 0 }),
    );
    await Promise.resolve();
    expect(link.sent).toHaveLength(1);
    link.receive(encodeResponse(Command.GET_PROTOCOL_VERSION, req.seq, { major: 1, minor: 0 }));
    expect(await a).toEqual({ major: 1, minor: 0 });
    await vi.waitFor(() => expect(link.sent).toHaveLength(2));
    expect(link.sent[1]![4]).toBe(1);
    link.receive(
      encodeResponse(Command.GET_PROTOCOL_VERSION, link.sent[1]![2]!, { major: 1, minor: 1 }),
    );
    expect(await b).toEqual({ major: 1, minor: 1 });
    await client.close();
  });

  it('handles a synchronous reply with notifications and wraps its independent u8 sequence', async () => {
    const link = wire((data) => {
      link.receive(
        encodeNotification({
          command: Command.BATTERY_CHANGED,
          target: 1,
          data: { percent: 85, charge: 1 },
        }),
      );
      link.receive(encodeResponse(Command.GET_PROTOCOL_VERSION, data[2]!, { major: 1, minor: 0 }));
    });
    const client = createGxClient(link.channel, { timeoutMs: 500 });
    const batteries: number[] = [];
    client.subscribe(() => {
      throw new Error('Observer failure');
    });
    client.subscribe((event) => {
      if (event.command === Command.BATTERY_CHANGED) batteries.push(event.data.percent);
    });
    for (let i = 0; i < 258; i++)
      expect(await client.target(i % 2).request(Command.GET_PROTOCOL_VERSION, undefined)).toEqual({
        major: 1,
        minor: 0,
      });
    expect(link.sent[255]![2]).toBe(255);
    expect(link.sent[256]![2]).toBe(0);
    expect(batteries).toHaveLength(258);
    await client.close();
  });

  it('invalidates routed sessions before queued writes when receiver targets change', async () => {
    const link = wire();
    const client = createGxClient(link.channel);
    let stoppedError: Error | undefined;
    client.onDisconnect((error) => {
      stoppedError = error;
    });
    const first = client
      .target(1)
      .request(Command.SET_RATE, { profile: 1, hz: 500 })
      .catch((e: unknown) => e);
    const next = client
      .target(1)
      .request(Command.SET_RATE, { profile: 1, hz: 1000 })
      .catch((e: unknown) => e);
    await vi.waitFor(() => expect(link.sent).toHaveLength(1));
    link.receive(
      encodeNotification({ command: Command.TARGETS_CHANGED, target: 0, data: undefined }),
    );
    expect(stoppedError).toBeInstanceOf(Error);
    expect(await first).toBeInstanceOf(Error);
    expect(await next).toBeInstanceOf(Error);
    expect(link.sent).toHaveLength(1);
    await expect(
      client.target(1).request(Command.SET_RATE, { profile: 1, hz: 2000 }),
    ).rejects.toThrow();
    await client.close();
  });

  it('fails an ambiguous write once and prevents queued or later writes after timeout', async () => {
    const link = wire();
    const client = createGxClient(link.channel, { timeoutMs: 25 });
    const first = client
      .target(1)
      .request(Command.SET_RATE, { profile: 1, hz: 1000 })
      .catch((error: unknown) => error);
    const second = client
      .target(2)
      .request(Command.SYNC_FLASH, undefined)
      .catch((error: unknown) => error);
    expect(await first).toBeInstanceOf(Error);
    expect(await second).toBeInstanceOf(Error);
    expect(link.sent).toHaveLength(1);
    await expect(client.target(1).request(Command.GET_STATE, undefined)).rejects.toThrow();
    await client.close();
  });

  it('returns Flash failure without treating it as transport failure or hiding the code', async () => {
    const link = wire();
    const client = createGxClient(link.channel);
    const failed = client
      .target(1)
      .request(Command.SYNC_FLASH, undefined)
      .catch((error: unknown) => error);
    await vi.waitFor(() => expect(link.sent).toHaveLength(1));
    link.receive(encodeResponse(Command.SYNC_FLASH, link.sent[0]![2]!, undefined, 6));
    expect(await failed).toMatchObject({ code: 6 });
    const next = client.target(1).request(Command.GET_PROTOCOL_VERSION, undefined);
    await vi.waitFor(() => expect(link.sent).toHaveLength(2));
    link.receive(
      encodeResponse(Command.GET_PROTOCOL_VERSION, link.sent[1]![2]!, { major: 1, minor: 0 }),
    );
    expect(await next).toEqual({ major: 1, minor: 0 });
    await client.close();
  });

  it('rejects active and queued requests on unplug without sending the next target', async () => {
    const link = wire();
    const client = createGxClient(link.channel);
    const a = client
      .target(1)
      .request(Command.GET_STATE, undefined)
      .catch((error: unknown) => error);
    const b = client
      .target(2)
      .request(Command.GET_STATE, undefined)
      .catch((error: unknown) => error);
    await vi.waitFor(() => expect(link.sent).toHaveLength(1));
    link.disconnect();
    expect(await a).toBeInstanceOf(Error);
    expect(await b).toBeInstanceOf(Error);
    expect(link.sent).toHaveLength(1);
    await client.close();
  });
});
