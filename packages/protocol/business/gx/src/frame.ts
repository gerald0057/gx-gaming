import { integer } from './binary.js';
export const Flag = { REQ: 1, RESP: 2 } as const;
export interface GxFrame {
  command: number;
  seq: number;
  flags: number;
  payload: Uint8Array;
}
function validate(command: number, seq: number, flags: number) {
  integer(command, 0, 255);
  integer(seq, 0, 255);
  integer(flags, 0, 255);
  if (flags !== Flag.REQ && flags !== Flag.RESP) throw new Error('Invalid protocol flags');
}
export function encodeFrame(frame: GxFrame): Uint8Array {
  validate(frame.command, frame.seq, frame.flags);
  if (frame.payload.length > 60) throw new Error('Protocol payload exceeds 60 bytes');
  const data = new Uint8Array(64);
  data.set([0xa5, frame.command, frame.seq, frame.flags]);
  data.set(frame.payload, 4);
  return data;
}
export function decodeFrame(data: Uint8Array): GxFrame {
  if (data.length !== 64 || data[0] !== 0xa5) throw new Error('Invalid A5 HID frame');
  const command = data[1]!,
    seq = data[2]!,
    flags = data[3]!;
  validate(command, seq, flags);
  return { command, seq, flags, payload: data.slice(4) };
}
