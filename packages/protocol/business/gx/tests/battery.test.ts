import { describe, expect, it } from 'vitest';
import {
  Command,
  decodeResponse,
  encodeResponse,
  decodeFrame,
  encodeRequest,
} from '../src/index.js';

describe('protocol 3.0 battery status', () => {
  it('queries battery using target only and keeps status in payload', () => {
    expect(Command.GET_BATTERY).toBe(0x06);
    expect([...encodeRequest(Command.GET_BATTERY, 255, 2, undefined).slice(0, 7)]).toEqual([
      0xa5, 6, 255, 1, 2, 0, 0,
    ]);
    const report = encodeResponse(Command.GET_BATTERY, 255, { percent: 255, charge: 0 });
    expect(decodeResponse(Command.GET_BATTERY, decodeFrame(report).payload)).toEqual({
      percent: 255,
      charge: 0,
    });
  });
  it.each([0, 80, 100, 255])('accepts battery percentage %i', (percent) => {
    const value = { percent, charge: 1 };
    expect(
      decodeResponse(
        Command.GET_BATTERY,
        decodeFrame(encodeResponse(Command.GET_BATTERY, 0, value)).payload,
      ),
    ).toEqual(value);
  });
  it.each([101, 254])('rejects invalid battery percentage %i at the wire boundary', (percent) => {
    expect(() => encodeResponse(Command.GET_BATTERY, 0, { percent, charge: 0 })).toThrow();
    const frame = encodeResponse(Command.GET_BATTERY, 0, { percent: 0, charge: 0 });
    frame[5] = percent;
    expect(() => decodeResponse(Command.GET_BATTERY, decodeFrame(frame).payload)).toThrow();
  });
});
