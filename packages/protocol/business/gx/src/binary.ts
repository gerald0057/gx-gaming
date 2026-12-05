export function integer(value: number, min: number, max: number): number {
  if (!Number.isSafeInteger(value) || value < min || value > max)
    throw new Error('Protocol integer out of range');
  return value;
}

export class Reader {
  private offset = 0;
  constructor(private readonly data: Uint8Array) {}
  bytes(count: number): Uint8Array {
    integer(count, 0, this.data.length - this.offset);
    const value = this.data.slice(this.offset, this.offset + count);
    this.offset += count;
    return value;
  }
  uint(size: 1 | 2 | 4): number {
    const b = this.bytes(size);
    const view = new DataView(b.buffer, b.byteOffset, b.byteLength);
    return size === 1
      ? view.getUint8(0)
      : size === 2
        ? view.getUint16(0, true)
        : view.getUint32(0, true);
  }
  zero(count: number) {
    if (this.bytes(count).some(Boolean)) throw new Error('Nonzero reserved protocol bytes');
  }
  finish() {
    this.zero(this.data.length - this.offset);
  }
}

export class Writer {
  private offset = 0;
  private readonly data: Uint8Array;
  constructor(size = 60) {
    this.data = new Uint8Array(size);
  }
  bytes(value: Uint8Array) {
    if (this.offset + value.length > this.data.length) throw new Error('Protocol payload overflow');
    this.data.set(value, this.offset);
    this.offset += value.length;
  }
  uint(value: number, size: 1 | 2 | 4) {
    integer(value, 0, size === 4 ? 0xffffffff : 2 ** (size * 8) - 1);
    const b = new Uint8Array(size);
    const view = new DataView(b.buffer);
    if (size === 1) view.setUint8(0, value);
    else if (size === 2) view.setUint16(0, value, true);
    else view.setUint32(0, value, true);
    this.bytes(b);
  }
  zero(count: number) {
    this.bytes(new Uint8Array(count));
  }
  value() {
    return this.data.slice(0, this.offset);
  }
}

export interface Codec<T> {
  read(reader: Reader): T;
  write(writer: Writer, value: T): void;
}
export type ValueOf<C> = C extends Codec<infer T> ? T : never;
export const uint = (
  size: 1 | 2 | 4,
  min = 0,
  max = size === 4 ? 0xffffffff : 2 ** (size * 8) - 1,
): Codec<number> => ({
  read: (r) => integer(r.uint(size), min, max),
  write: (w, v) => w.uint(integer(v, min, max), size),
});
export const u8 = uint(1),
  u16 = uint(2),
  u32 = uint(4);
export const bool: Codec<boolean> = {
  read: (r) => Boolean(integer(r.uint(1), 0, 1)),
  write(w, v) {
    if (typeof v !== 'boolean') throw new Error('Invalid protocol boolean');
    w.uint(Number(v), 1);
  },
};
export const empty: Codec<void> = { read: () => undefined, write: () => {} };
export function struct<const S extends Record<string, Codec<unknown>>>(
  shape: S,
): Codec<{ [K in keyof S]: ValueOf<S[K]> }> {
  return {
    read(r) {
      const value: Record<string, unknown> = {};
      for (const [key, codec] of Object.entries(shape)) value[key] = codec.read(r);
      return value as { [K in keyof S]: ValueOf<S[K]> };
    },
    write(w, value) {
      for (const [key, codec] of Object.entries(shape)) codec.write(w, value[key]);
    },
  };
}
export const fixedBytes = (size: number): Codec<Uint8Array> => ({
  read: (r) => r.bytes(size),
  write(w, value) {
    if (!(value instanceof Uint8Array) || value.length !== size)
      throw new Error('Invalid byte count');
    w.bytes(value);
  },
});
export const bytes = (max: number): Codec<Uint8Array> => ({
  read: (r) => r.bytes(integer(r.uint(1), 0, max)),
  write(w, value) {
    integer(value.length, 0, max);
    w.uint(value.length, 1);
    w.bytes(value);
  },
});
export const name: Codec<string> = {
  read: (r) => new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes(32).read(r)),
  write(w, value) {
    if (typeof value !== 'string') throw new Error('Invalid protocol name');
    const encoded = new TextEncoder().encode(value);
    if (new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(encoded) !== value)
      throw new Error('Malformed UTF-16 protocol name');
    bytes(32).write(w, encoded);
  },
};
export function list<T>(codec: Codec<T>, max: number): Codec<T[]> {
  return {
    read(r) {
      const count = integer(r.uint(1), 0, max);
      return Array.from({ length: count }, () => codec.read(r));
    },
    write(w, value) {
      integer(value.length, 0, max);
      w.uint(value.length, 1);
      for (const item of value) codec.write(w, item);
    },
  };
}
export const reserved = <T>(codec: Codec<T>, count: number): Codec<T> => ({
  read(r) {
    const value = codec.read(r);
    r.zero(count);
    return value;
  },
  write(w, value) {
    codec.write(w, value);
    w.zero(count);
  },
});
