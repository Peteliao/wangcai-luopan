/**
 * 极简确定性 CBOR 编解码（RFC 8949 子集），用于压缩分享载荷。
 * 仅支持 JSON 可表达类型：null / boolean / number(整数与浮点) / string / array / plain object。
 */
export type CborValue = null | boolean | number | string | CborValue[] | { [key: string]: CborValue };

class Writer {
  private bytes: number[] = [];
  byte(b: number): void { this.bytes.push(b & 0xff); }
  uint(major: number, n: number): void {
    const m = major << 5;
    if (n < 24) this.byte(m | n);
    else if (n < 0x100) { this.byte(m | 24); this.byte(n); }
    else if (n < 0x10000) { this.byte(m | 25); this.byte(n >> 8); this.byte(n); }
    else if (n < 0x100000000) {
      this.byte(m | 26);
      this.byte((n >>> 24) & 0xff); this.byte((n >>> 16) & 0xff); this.byte((n >>> 8) & 0xff); this.byte(n & 0xff);
    } else {
      this.byte(m | 27);
      const hi = Math.floor(n / 0x100000000);
      const lo = n >>> 0;
      this.uintRaw(hi); this.uintRaw(lo);
    }
  }
  private uintRaw(n: number): void {
    this.byte((n >>> 24) & 0xff); this.byte((n >>> 16) & 0xff); this.byte((n >>> 8) & 0xff); this.byte(n & 0xff);
  }
  float64(n: number): void {
    this.byte(0xfb);
    const buf = new DataView(new ArrayBuffer(8));
    buf.setFloat64(0, n);
    for (let i = 0; i < 8; i++) this.byte(buf.getUint8(i));
  }
  text(s: string): void {
    const enc = new TextEncoder().encode(s);
    this.uint(3, enc.length);
    for (const b of enc) this.byte(b);
  }
  out(): Uint8Array { return new Uint8Array(this.bytes); }
}

function encodeValue(w: Writer, v: unknown): void {
  if (v === null || v === undefined) { w.byte(0xf6); return; }
  if (typeof v === 'boolean') { w.byte(v ? 0xf5 : 0xf4); return; }
  if (typeof v === 'number') {
    if (Number.isInteger(v) && v >= 0 && Number.isSafeInteger(v)) w.uint(0, v);
    else if (Number.isInteger(v) && v < 0 && Number.isSafeInteger(v)) w.uint(1, -1 - v);
    else w.float64(v);
    return;
  }
  if (typeof v === 'string') { w.text(v); return; }
  if (Array.isArray(v)) {
    w.uint(4, v.length);
    for (const item of v) encodeValue(w, item);
    return;
  }
  if (typeof v === 'object') {
    const entries = Object.entries(v as Record<string, unknown>).filter(([, val]) => val !== undefined);
    w.uint(5, entries.length);
    for (const [k, val] of entries) { w.text(k); encodeValue(w, val); }
    return;
  }
  throw new Error('CBOR_UNSUPPORTED_TYPE');
}

export interface CborDecodeLimits {
  /** 最大嵌套深度（数组/对象） */
  maxDepth: number;
  /** 单个数组/对象的最大元素数 */
  maxContainerLen: number;
  /** 输入字节上限与单个文本/字节串的字节上限 */
  maxByteLen: number;
}

export const DEFAULT_CBOR_DECODE_LIMITS: CborDecodeLimits = {
  maxDepth: 32,
  maxContainerLen: 10_000,
  maxByteLen: 1024 * 1024,
};

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

class Reader {
  pos = 0;
  constructor(
    private readonly bytes: Uint8Array,
    private readonly limits: CborDecodeLimits,
  ) {}
  byte(): number {
    if (this.pos >= this.bytes.length) throw new Error('CBOR_TRUNCATED');
    return this.bytes[this.pos++];
  }
  readArg(ai: number): number {
    if (ai < 24) return ai;
    if (ai === 24) return this.byte();
    if (ai === 25) return (this.byte() << 8) | this.byte();
    if (ai === 26) return ((this.byte() << 24) | (this.byte() << 16) | (this.byte() << 8) | this.byte()) >>> 0;
    if (ai === 27) {
      const hi = ((this.byte() << 24) | (this.byte() << 16) | (this.byte() << 8) | this.byte()) >>> 0;
      const lo = ((this.byte() << 24) | (this.byte() << 16) | (this.byte() << 8) | this.byte()) >>> 0;
      return hi * 0x100000000 + lo;
    }
    throw new Error('CBOR_UNSUPPORTED_AI');
  }
  readLen(ai: number, maxLen: number, code: string): number {
    const len = this.readArg(ai);
    if (len > maxLen) throw new Error(code);
    if (len > this.bytes.length - this.pos) throw new Error('CBOR_TRUNCATED');
    return len;
  }
  value(depth = 0): CborValue {
    if (depth > this.limits.maxDepth) throw new Error('CBOR_DEPTH_EXCEEDED');
    const b = this.byte();
    const major = b >> 5;
    const ai = b & 31;
    if (major === 0) return this.readArg(ai);
    if (major === 1) return -1 - this.readArg(ai);
    if (major === 3) {
      const len = this.readLen(ai, this.limits.maxByteLen, 'CBOR_BYTE_LEN_EXCEEDED');
      const slice = this.bytes.subarray(this.pos, this.pos + len);
      this.pos += len;
      return new TextDecoder().decode(slice);
    }
    if (major === 4) {
      const len = this.readLen(ai, this.limits.maxContainerLen, 'CBOR_CONTAINER_LEN_EXCEEDED');
      const arr: CborValue[] = [];
      for (let i = 0; i < len; i++) arr.push(this.value(depth + 1));
      return arr;
    }
    if (major === 5) {
      const len = this.readLen(ai, this.limits.maxContainerLen, 'CBOR_CONTAINER_LEN_EXCEEDED');
      const obj: { [key: string]: CborValue } = {};
      for (let i = 0; i < len; i++) {
        const k = this.value(depth + 1);
        if (typeof k !== 'string') throw new Error('CBOR_NON_STRING_KEY');
        if (FORBIDDEN_KEYS.has(k)) throw new Error(`CBOR_FORBIDDEN_KEY:${k}`);
        obj[k] = this.value(depth + 1);
      }
      return obj;
    }
    if (major === 7) {
      if (ai === 20) return false;
      if (ai === 21) return true;
      if (ai === 22 || ai === 23) return null;
      if (ai === 26) {
        const buf = new DataView(new ArrayBuffer(4));
        for (let i = 0; i < 4; i++) buf.setUint8(i, this.byte());
        return buf.getFloat32(0);
      }
      if (ai === 27) {
        const buf = new DataView(new ArrayBuffer(8));
        for (let i = 0; i < 8; i++) buf.setUint8(i, this.byte());
        return buf.getFloat64(0);
      }
    }
    throw new Error('CBOR_UNSUPPORTED_TYPE');
  }
}

export function cborEncode(value: unknown): Uint8Array {
  const w = new Writer();
  encodeValue(w, value);
  return w.out();
}

export function cborDecode(bytes: Uint8Array, limits: Partial<CborDecodeLimits> = {}): CborValue {
  const effective: CborDecodeLimits = { ...DEFAULT_CBOR_DECODE_LIMITS, ...limits };
  if (bytes.length > effective.maxByteLen) throw new Error('CBOR_BYTE_LEN_EXCEEDED');
  const r = new Reader(bytes, effective);
  const value = r.value(0);
  if (r.pos !== bytes.length) throw new Error('CBOR_TRAILING_BYTES');
  return value;
}

export function bytesToBinaryString(bytes: Uint8Array): string {
  let out = '';
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK) {
    out += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  }
  return out;
}

export function binaryStringToBytes(str: string): Uint8Array {
  const out = new Uint8Array(str.length);
  for (let i = 0; i < str.length; i++) out[i] = str.charCodeAt(i) & 0xff;
  return out;
}
