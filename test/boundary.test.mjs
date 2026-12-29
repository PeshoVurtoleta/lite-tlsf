// MIT (c) Zahary Shinikchiev <shinikchiev@yahoo.com>
// Boundary suite for RangeAllocator, written from the engine's specification and Tlsf.d.ts only.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const SUBJECT = process.env.TLSF_SUBJECT || fileURLToPath(new URL('../Tlsf.js', import.meta.url));
const mod = await import(pathToFileURL(SUBJECT).href);
const { RangeAllocator } = mod;
const MAX = 1073741823;
const TOP_BLOCKS = 524287;
const { version: VERSION } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const SEED = Number(process.env.TLSF_SEED || 0x5eed2026) >>> 0;
const METHODS = ['alloc', 'allocAligned', 'free', 'offsetOf', 'sizeOf', 'isLive', 'grow', 'reset'];
const NUMBERS = ['length', 'usedUnits', 'freeUnits', 'liveBlocks', 'freeBlocks', 'maxBlocks'];

// SPEC HW-1: the low bits of a handle name the table entry, the rest count its lives.
const indexBits = (maxBlocks) => 32 - Math.clz32(2 * maxBlocks + 1);

function rng(seed) {
  let a = seed >>> 0;
  return (n) => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return (((t ^ (t >>> 14)) >>> 0) / 4294967296 * n) | 0;
  };
}

// How often the model was asked, so that a run that never reached a case cannot pass.
const seen = { checks: 0, noSpace: 0, noBlocks: 0, worn: 0 };

// The naive model: live blocks sorted by start; free ranges are the gaps between them.
class Pool {
  constructor(length, maxBlocks, Cls = RangeAllocator, bits = 30) {
    this.a = new Cls(length, maxBlocks);
    this.length = length | 0;
    this.L = maxBlocks;
    this.ib = indexBits(maxBlocks);
    this.lives = 2 ** (bits - this.ib) - 1;
    this.live = [];
    this.used = 0;
    this.worn = 0;
    this.ended = [];
    this.seen = new Set();
    this.check();
  }

  get max() { return this.L - Math.ceil(this.worn / 2); }

  gaps() {
    const out = [];
    let at = 0;
    for (const b of this.live) {
      if (b.start > at) out.push(b.start - at);
      at = b.start + b.size;
    }
    if (this.length > at) out.push(this.length - at);
    return out;
  }

  check() {
    seen.checks++;
    const a = this.a;
    assert.deepEqual(
      [a.length, a.usedUnits, a.freeUnits, a.liveBlocks, a.freeBlocks, a.maxBlocks],
      [this.length, this.used, this.length - this.used, this.live.length, this.gaps().length, this.max],
      'length, usedUnits, freeUnits, liveBlocks, freeBlocks, maxBlocks');
    for (const b of this.live) {
      assert.equal(a.isLive(b.h), true, 'a live handle is live');
      assert.equal(a.offsetOf(b.h), b.start, 'a block never moves');
      assert.equal(a.sizeOf(b.h), b.size, 'sizeOf is the size asked for');
    }
    for (const h of this.ended) assert.equal(a.isLive(h), false, `ended handle ${h} stays refused`);
    assert.equal(a.isLive(0), false, 'isLive(0)');
    assert.equal(a.isLive(-1), false, 'isLive(-1)');
  }

  alloc(size) { return this.take(this.a.alloc(size), size, 0); }

  allocAligned(size, align) { return this.take(this.a.allocAligned(size, align), size, align); }

  take(h, size, align) {
    if (h === -1) {
      seen.noSpace++;
      const wide = size + (align - 1);
      const fits = align ? (g) => g * 32 >= wide * 33 : (g) => g >= size;
      assert.ok(!this.gaps().some(fits), `-1 for size ${size} align ${align} with gaps ${this.gaps()}`);
    } else if (h === -2) {
      seen.noBlocks++;
      assert.ok(this.live.length >= this.max, `-2 with ${this.live.length} live, limit ${this.max}`);
    } else {
      assert.ok(Number.isInteger(h) && h > 0 && h <= MAX, `handle ${h}`);
      assert.ok(!this.seen.has(h), `handle ${h} came twice`);
      this.seen.add(h);
      const gen = h >>> this.ib;
      assert.ok(gen >= 1 && gen <= this.lives, `generation ${gen} of ${this.lives}`);
      assert.ok(this.live.length < this.max, 'a block above the limit');
      const start = this.a.offsetOf(h);
      assert.ok(Number.isInteger(start) && start >= 0 && start + size <= this.length, `offset ${start} size ${size}`);
      if (align) assert.equal(start % align, 0, `offset ${start} is no multiple of ${align}`);
      let i = 0;
      while (i < this.live.length && this.live[i].start < start) i++;
      const prev = this.live[i - 1];
      const next = this.live[i];
      assert.ok(!prev || prev.start + prev.size <= start, 'overlap with the block before');
      assert.ok(!next || start + size <= next.start, 'overlap with the block after');
      this.live.splice(i, 0, { h, start, size });
      this.used += size;
    }
    this.check();
    return h;
  }

  end(h) {
    if ((h >>> this.ib) === this.lives) {
      this.worn++;
      seen.worn++;
    }
    this.ended.push(h);
    if (this.ended.length > 6) this.ended.shift();
  }

  free(h) {
    const i = this.live.findIndex((b) => b.h === h);
    assert.ok(i >= 0, 'test error: free of a block the model does not hold');
    assert.ok(this.a.free(h) === undefined, 'free returns nothing');
    this.used -= this.live[i].size;
    this.live.splice(i, 1);
    this.end(h);
    this.check();
  }

  grow(length) {
    assert.ok(this.a.grow(length) === undefined, 'grow returns nothing');
    this.length = length | 0;
    this.check();
  }

  reset() {
    assert.ok(this.a.reset() === undefined, 'reset returns nothing');
    for (const b of this.live) this.end(b.h);
    this.live = [];
    this.used = 0;
    this.check();
  }

  refused(fn) {
    assert.throws(fn, RangeError);
    this.check();
  }
}

// A wear variant is the real source with one line changed (SPEC LY-5).
const tmp = mkdtempSync(join(tmpdir(), 'tlsf-boundary-'));
after(() => rmSync(tmp, { recursive: true, force: true }));
const variants = new Map();
async function variant(bits) {
  if (!variants.has(bits)) {
    const src = readFileSync(SUBJECT, 'utf8');
    const line = 'const HANDLE_BITS = 30;';
    assert.equal(src.split(line).length, 2, 'the HANDLE_BITS line stands once');
    const file = join(tmp, `bits${bits}.mjs`);
    writeFileSync(file, src.replace(line, `const HANDLE_BITS = ${bits};`));
    variants.set(bits, (await import(pathToFileURL(file).href)).RangeAllocator);
  }
  return variants.get(bits);
}

test('boundary B01 exports, and lengths 0, 1 and MAX_LENGTH; one step beyond is refused', () => {
  assert.deepEqual([mod.NO_SPACE, mod.NO_BLOCKS, mod.MAX_LENGTH, mod.VERSION], [-1, -2, MAX, VERSION]);
  assert.deepEqual(Object.keys(mod).sort(), ['MAX_LENGTH', 'NO_BLOCKS', 'NO_SPACE', 'RangeAllocator', 'VERSION']);
  const zero = new Pool(0, 1);
  assert.equal(zero.alloc(1), -1);
  assert.equal(zero.allocAligned(1, 1), -1);
  const neg = new Pool(-0, 1);
  assert.ok(Object.is(neg.a.length, 0), '-0 is stored as 0');
  const one = new Pool(1, 4);
  const h = one.alloc(1);
  assert.equal(one.alloc(1), -1);
  one.free(h);
  const big = new Pool(MAX, 4);
  const all = big.alloc(MAX);
  assert.equal(big.a.offsetOf(all), 0);
  assert.equal(big.alloc(1), -1);
  big.free(all);
  big.alloc(1);
  assert.equal(big.alloc(MAX), -1);
  assert.ok(big.alloc(MAX - 1) > 0);
  for (const bad of [-1, MAX + 1, 2 ** 31, 2 ** 32]) assert.throws(() => new RangeAllocator(bad, 1), RangeError);
});

test('boundary B02 maxBlocks 1 and 2: the limit is -2 while room is left; 0 and 524288 are refused', () => {
  for (const L of [1, 2]) {
    const p = new Pool(100, L);
    for (let i = 0; i < L; i++) assert.ok(p.alloc(1) > 0);
    assert.equal(p.alloc(1), -2);
    assert.equal(p.allocAligned(1, 3), -2);
    assert.ok([-1, -2].includes(p.alloc(MAX)));
    p.free(p.live[0].h);
    assert.ok(p.alloc(5) > 0);
  }
  for (const bad of [0, -0, -1, TOP_BLOCKS + 1, 2 ** 30, MAX]) {
    assert.throws(() => new RangeAllocator(10, bad), RangeError, `maxBlocks ${bad}`);
  }
});

test('boundary B03 maxBlocks 524287: every block can be live, then -2 with room left', () => {
  // Too many for the full model: one block of one unit each, so a byte per offset proves no overlap.
  const len = TOP_BLOCKS + 9;
  const a = new RangeAllocator(len, TOP_BLOCKS);
  const at = new Uint8Array(len);
  const hs = new Int32Array(TOP_BLOCKS);
  assert.equal(a.maxBlocks, TOP_BLOCKS);
  for (let i = 0; i < TOP_BLOCKS; i++) {
    const h = a.alloc(1);
    const off = h > 0 ? a.offsetOf(h) : -1;
    if (off < 0 || off >= len || at[off] || a.liveBlocks !== i + 1 || a.freeUnits !== len - i - 1) {
      assert.fail(`alloc ${i}: handle ${h} offset ${off} live ${a.liveBlocks} free ${a.freeUnits}`);
    }
    at[off] = 1;
    hs[i] = h;
  }
  assert.equal(a.alloc(1), -2);
  assert.equal(a.allocAligned(1, 1), -2);
  assert.deepEqual([a.liveBlocks, a.freeUnits, a.freeBlocks], [TOP_BLOCKS, 9, 1]);
  for (let i = 0; i < TOP_BLOCKS; i += 2) a.free(hs[i]);
  assert.equal(a.liveBlocks, TOP_BLOCKS >> 1);
  for (let i = 1; i < TOP_BLOCKS; i += 2) {
    assert.equal(a.sizeOf(hs[i]), 1);
    a.free(hs[i]);
  }
  assert.deepEqual([a.liveBlocks, a.freeUnits, a.freeBlocks, a.maxBlocks], [0, len, 1, TOP_BLOCKS]);
  assert.ok(a.alloc(len) > 0);
});

test('boundary B04 size and align at 1 and MAX_LENGTH; one step beyond is refused', () => {
  const p = new Pool(MAX, 8);
  p.free(p.allocAligned(MAX, 1));
  p.free(p.allocAligned(MAX, MAX));
  p.free(p.allocAligned(1, MAX));
  const h = p.alloc(1);
  assert.ok(h > 0);
  for (const bad of [0, -0, -1, MAX + 1]) {
    p.refused(() => p.a.alloc(bad));
    p.refused(() => p.a.allocAligned(bad, 1));
    p.refused(() => p.a.allocAligned(1, bad));
  }
  p.free(h);
});

test('boundary B05 a number that is no whole number in range is a RangeError that changes nothing', () => {
  const p = new Pool(1000, 4);
  const h = p.alloc(10);
  const bad = [NaN, 0.5, 1.5, 999.000001, -1, -2, 2 ** 30, 2 ** 31 - 1, 2 ** 31, 2 ** 32 - 1, 2 ** 32, 2 ** 32 + 1,
    2 ** 32 + 1000, 2 ** 53 - 1, 2 ** 53, -(2 ** 31), 1 - 2 ** 32, Infinity, -Infinity, Number.MIN_VALUE];
  for (const v of bad) {
    p.refused(() => p.a.alloc(v));
    p.refused(() => p.a.allocAligned(v, 1));
    p.refused(() => p.a.allocAligned(1, v));
    p.refused(() => p.a.grow(v));
    p.refused(() => p.a.free(v));
    p.refused(() => p.a.offsetOf(v));
    p.refused(() => p.a.sizeOf(v));
    assert.equal(p.a.isLive(v), false, `isLive(${v})`);
    assert.throws(() => new RangeAllocator(v, 1), RangeError, `length ${v}`);
    assert.throws(() => new RangeAllocator(1, v), RangeError, `maxBlocks ${v}`);
  }
  p.refused(() => p.a.grow(-0));
  p.refused(() => p.a.free(-0));
  p.free(h);
});

test('boundary B06 a value of another type is a RangeError, none of its code runs, and the text names the type', () => {
  const p = new Pool(1000, 4);
  p.alloc(10);
  let ran = 0;
  const spy = () => { ran++; p.a.alloc(1); return 1; };
  const bad = ['1', '1000', 'zzq7', '', 1n, null, undefined, true, false, {}, [], [1], new Number(1), Symbol('zzq7'),
    { valueOf: spy, toString: spy, [Symbol.toPrimitive]: spy }, spy];
  const calls = {
    alloc: (v) => p.a.alloc(v), allocAligned: (v) => p.a.allocAligned(1, v), grow: (v) => p.a.grow(v),
    free: (v) => p.a.free(v), offsetOf: (v) => p.a.offsetOf(v), sizeOf: (v) => p.a.sizeOf(v),
  };
  for (const v of bad) {
    for (const [name, call] of Object.entries(calls)) {
      assert.throws(() => call(v), (e) => e instanceof RangeError && e.message.includes(name) &&
        !e.message.includes('zzq7') && e.message.includes(typeof v), `${name} of a ${typeof v}`);
      p.check();
    }
    p.refused(() => p.a.allocAligned(v, 1));
    assert.equal(p.a.isLive(v), false);
    assert.throws(() => new RangeAllocator(v, 1), RangeError);
    assert.throws(() => new RangeAllocator(1, v), RangeError);
  }
  assert.equal(ran, 0, 'no caller code ran');
  assert.throws(() => p.a.alloc(1234.5), (e) => e.message.includes('1234.5'), 'a number is named by value');
});

test('boundary B07 no arguments at all', () => {
  const p = new Pool(100, 4);
  p.alloc(3);
  for (const name of ['alloc', 'allocAligned', 'free', 'offsetOf', 'sizeOf', 'grow']) p.refused(() => p.a[name]());
  p.refused(() => p.a.allocAligned(1));
  assert.equal(p.a.isLive(), false);
  assert.throws(() => new RangeAllocator(), RangeError);
  assert.throws(() => new RangeAllocator(10), RangeError);
});

// Below 32 each size is a class; above, each power of two is cut in 32 equal parts.
function edgeSizes() {
  const set = new Set();
  for (let s = 1; s <= 201; s++) set.add(s);
  for (let k = 5; k <= 29; k++) {
    for (let j = 0; j < 32; j++) {
      const e = 2 ** k + j * 2 ** (k - 5);
      set.add(e - 1).add(e).add(e + 1);
    }
  }
  return set;
}

test('boundary B08 a lone free range of s - 1, s and s + 1 units against a request of s', () => {
  for (const s of edgeSizes()) {
    for (const g of [s - 1, s, s + 1]) {
      const p = new Pool(g + 1, 3);
      const a = g > 0 ? p.alloc(g) : 0;
      assert.ok(p.alloc(1) > 0);
      if (a) p.free(a);
      const h = p.alloc(s);
      assert.equal(h > 0, g >= s, `gap ${g} request ${s}`);
    }
  }
});

// Blocks of the given sizes, each with a guard unit behind it, fill the pool exactly.
function walls(sizes) {
  const p = new Pool(sizes.reduce((n, s) => n + s + 1, 0), 2 * sizes.length + 2);
  const hs = sizes.map((s) => {
    const h = p.alloc(s);
    p.alloc(1);
    return h;
  });
  assert.equal(p.a.freeUnits, 0);
  return { p, hs };
}

test('boundary B09 the own class is walked past too-small ranges, and the class above is used', () => {
  const orders = [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]];
  for (const k of [7, 8, 11, 16, 23, 27]) {
    const step = 2 ** (k - 5);
    for (const j of [0, 1, 15, 30, 31]) {
      const lo = 2 ** k + j * step;
      for (const order of orders) {
        const { p, hs } = walls([lo + step - 1, lo, lo + 1]);
        for (const i of order) p.free(hs[i]);
        assert.equal(p.alloc(lo + step), -1);
        const h = p.alloc(lo + 2);
        assert.ok(h > 0, `the one range of ${lo + step - 1} must be found, order ${order}`);
        p.free(h);
        assert.ok(p.alloc(lo + step - 1) > 0);
      }
      for (const order of [[0, 1], [1, 0]]) {
        const { p, hs } = walls([lo, lo + step]);
        for (const i of order) p.free(hs[i]);
        assert.ok(p.alloc(lo + 2) > 0, 'the class above');
        assert.ok(p.alloc(lo) > 0);
      }
    }
  }
});

test('boundary B10 full pools: every unit used, maxBlocks reached, and both', () => {
  const units = new Pool(64, 100);
  while (units.a.freeUnits > 0) units.alloc(8);
  assert.equal(units.alloc(1), -1);
  assert.equal(units.allocAligned(1, 1), -1);
  units.free(units.live[3].h);
  assert.ok(units.alloc(8) > 0);
  const blocks = new Pool(1000, 5);
  for (let i = 0; i < 5; i++) blocks.alloc(3);
  assert.equal(blocks.alloc(3), -2);
  assert.equal(blocks.allocAligned(3, 7), -2);
  blocks.free(blocks.live[2].h);
  assert.ok(blocks.alloc(3) > 0, 'an exact fit at the limit');
  assert.equal(blocks.alloc(1), -2);
  const both = new Pool(40, 5);
  for (let i = 0; i < 5; i++) both.alloc(8);
  assert.ok([-1, -2].includes(both.alloc(1)));
  assert.ok([-1, -2].includes(both.allocAligned(1, 1)));
  both.free(both.live[0].h);
  assert.ok(both.alloc(8) > 0);
});

test('boundary B11 empty pools: length 0, and a pool given back in full is one range again', () => {
  const zero = new Pool(0, 3);
  assert.equal(zero.alloc(1), -1);
  assert.equal(zero.alloc(MAX), -1);
  assert.equal(zero.allocAligned(1, MAX), -1);
  zero.grow(0);
  zero.reset();
  zero.reset();
  assert.equal(zero.alloc(1), -1);
  const p = new Pool(500, 16);
  for (let round = 0; round < 4; round++) {
    const hs = [];
    for (let i = 0; i < 16; i++) hs.push(p.alloc(1 + i * 3));
    for (let i = 0; i < 16; i += 2) p.free(hs[i]);
    for (let i = 15; i > 0; i -= 2) p.free(hs[i]);
    assert.equal(p.a.freeBlocks, 1);
    p.free(p.alloc(500));
  }
});

function permutations(n) {
  if (n === 0) return [[]];
  return permutations(n - 1).flatMap((p) => Array.from({ length: n }, (_, i) => p.toSpliced(i, 0, n - 1)));
}

test('boundary B12 first, last and middle blocks freed in every order merge with every free neighbour', () => {
  const sizes = [3, 40, 1, 700, 5];
  for (const tail of [0, 9]) {
    for (const order of permutations(sizes.length)) {
      const p = new Pool(749 + tail, 12);
      const hs = sizes.map((s) => p.alloc(s));
      for (const i of order) {
        p.free(hs[i]);
        const top = Math.max(0, ...p.gaps());
        const h = p.alloc(top);
        assert.ok(h > 0, `the range of ${top} is usable after freeing in order ${order}`);
        p.free(h);
        assert.equal(p.alloc(top + 1), -1);
      }
      assert.equal(p.a.freeBlocks, 1);
      assert.ok(p.alloc(749 + tail) > 0);
    }
  }
});

test('boundary B13 freed, twice-freed, pre-reset, foreign and made-up handles are refused', () => {
  const p = new Pool(100, 3);
  const refuse = (v) => {
    assert.equal(p.a.isLive(v), false, `isLive(${String(v)})`);
    p.refused(() => p.a.free(v));
    p.refused(() => p.a.offsetOf(v));
    p.refused(() => p.a.sizeOf(v));
  };
  const h = p.alloc(10);
  for (const v of [0, -1, -2, -h, ~h, h + 0.5, h + 2 ** 32, h - 2 ** 32, h + 2 ** 31, String(h), [h], BigInt(h),
    h + 2 ** p.ib, h + 1, MAX, NaN, { valueOf: () => h }]) refuse(v);
  p.free(h);
  refuse(h);
  refuse(h);
  const k = p.alloc(10);
  assert.notEqual(k, h);
  refuse(h);
  p.reset();
  refuse(k);
  const fresh = new Pool(100, 3);
  fresh.alloc(1);
  const foreign = p.alloc(1);
  assert.equal(fresh.a.isLive(foreign), false);
  fresh.refused(() => fresh.a.free(foreign));
  // True for the live handles and for no other number, over every small number.
  p.alloc(2);
  p.free(foreign);
  const live = new Set(p.live.map((b) => b.h));
  for (let v = -3000; v <= 3000; v++) assert.equal(p.a.isLive(v), live.has(v), `isLive(${v})`);
  p.check();
});

test('boundary B14 grow: from 0, behind a live or a free last range, by 1, to MAX_LENGTH, never down', () => {
  const p = new Pool(0, 200);
  for (let n = 1; n <= 70; n++) {
    p.grow(n);
    assert.ok(p.alloc(1) > 0, 'grow by 1 behind a live last block');
  }
  p.free(p.live[p.live.length - 1].h);
  p.grow(71);
  assert.equal(p.a.freeBlocks, 1, 'grow widens a free last range');
  assert.ok(p.alloc(2) > 0);
  for (const n of [1, 31, 32, 33, 63, 64, 65, 1000, 65537, 2 ** 28]) {
    const before = p.length;
    p.grow(before + n);
    const h = p.alloc(n);
    assert.ok(h > 0, `alloc(${n}) after grow by ${n}`);
    p.free(h);
    p.grow(before + n + n);
    assert.ok(p.alloc(2 * n) > 0, 'the grown range and the free range before it are one');
    p.reset();
    p.grow(before + 2 * n);
    assert.ok(p.alloc(before + 2 * n) > 0);
  }
  p.grow(p.length);
  p.refused(() => p.a.grow(p.length - 1));
  p.grow(MAX);
  p.grow(MAX);
  p.refused(() => p.a.grow(MAX + 1));
  p.refused(() => p.a.grow(MAX - 1));
  const limit = new Pool(3, 3);
  for (let i = 0; i < 3; i++) limit.alloc(1);
  limit.grow(10);
  assert.equal(limit.alloc(7), -2);
  limit.free(limit.live[2].h);
  assert.ok(limit.alloc(8) > 0);
  // SPEC SM-8: from length 0 the same handles come as from a new instance of that length.
  const a = new Pool(0, 4);
  a.grow(100);
  const b = new Pool(100, 4);
  for (const s of [5, 9, 1]) assert.equal(a.alloc(s), b.alloc(s));
});

test('boundary B15 after -1, grow by size + align - 1 always makes room', () => {
  const rand = rng(SEED ^ 15);
  let refused = 0;
  for (let round = 0; round < 1500; round++) {
    const p = new Pool(1 + rand(2000), 40);
    for (let i = 0; i < 14; i++) p.alloc(1 + rand(200));
    for (let i = p.live.length - 1; i >= 0; i--) if (rand(2)) p.free(p.live[i].h);
    const align = round % 2 ? 1 + rand(300) : [1, 3, 32, 64, 100, 257][rand(6)];
    const size = 1 + rand(round % 3 ? 300 : 3000);
    if (p.allocAligned(size, align) !== -1) continue;
    refused++;
    p.grow(p.length + size + align - 1);
    assert.ok(p.a.allocAligned(size, align) > 0, `size ${size} align ${align} after grow`);
    const q = new Pool(p.length, 4);
    q.alloc(q.length);
    q.grow(q.length + size);
    assert.ok(q.alloc(size) > 0);
  }
  assert.ok(refused > 300, `only ${refused} refusals reached`);
  // A smaller free range of the same class is already listed: the grown range must still be found (SM-5: head).
  for (const lo of [64, 128, 1024, 2 ** 20]) {
    for (const align of [1, 3, 7, 12]) {
      const { p, hs } = walls([align, lo]);
      p.free(hs[1]);
      const size = lo + 2 - align;
      assert.equal(p.allocAligned(size, align), -1);
      p.grow(p.length + lo + 1);
      assert.ok(p.allocAligned(size, align) > 0, `after grow, same class as ${lo}, align ${align}`);
    }
  }
});

test('boundary B16 allocAligned with aligns that are no power of two, and above the size and the length', () => {
  const rand = rng(SEED ^ 16);
  for (const align of [3, 5, 6, 7, 12, 100, 1000, 65537]) {
    const p = new Pool(align * 9 + 50, 24);
    for (let i = 0; i < 200; i++) {
      if (p.live.length && rand(3) === 0) p.free(p.live[rand(p.live.length)].h);
      else if (rand(3) === 0) p.alloc(1 + rand(40));
      else p.allocAligned(1 + rand(rand(2) ? 4 : align * 2), align);
    }
  }
  const p = new Pool(50, 4);
  p.free(p.allocAligned(50, 51));
  p.alloc(1);
  assert.equal(p.allocAligned(1, 51), -1, 'no multiple of 51 is free');
  assert.equal(p.allocAligned(1, MAX), -1);
  // SPEC SM-3: a range larger than size + align - 1 by 1/32 is found, also behind one that is too small.
  const { p: big, hs } = walls([100000, 300000]);
  for (const h of hs) big.free(h);
  assert.ok(big.allocAligned(200000, 4) > 0, 'the range of 300000');
});

// SPEC SM-3 and SM-5: with one free range, allocAligned succeeds exactly when an aligned block fits in it.
function oneRange(length, used, size, align) {
  const p = new Pool(length, 3);
  if (used) assert.equal(p.a.offsetOf(p.alloc(used)), 0);
  const want = Math.ceil(used / align) * align;
  const h = p.allocAligned(size, align);
  assert.equal(h > 0, want + size <= length, `length ${length} used ${used} size ${size} align ${align}: ${h}`);
  if (h > 0) p.free(h);
  if (length > used) assert.ok(p.alloc(length - used) > 0, 'gap and rest were given back');
}

test('boundary B17 one free range: every small length, size and align, gap 0 and no rest included', () => {
  for (const length of [1, 2, 7, 31, 32, 33]) {
    for (let used = 0; used < length; used++) {
      for (let align = 1; align <= length + 2; align++) {
        for (let size = 1; size <= length - used; size++) oneRange(length, used, size, align);
      }
    }
  }
  for (const align of [3, 12, 63, 64, 65, 100, 1000, 65537]) {
    for (const size of [1, 2, 33, 64, 100, 1000]) {
      for (const used of [1, align - 1, align, align + 1]) {
        const end = Math.ceil(used / align) * align + size;
        for (const length of [end - 1, end, end + 1]) if (length > used) oneRange(length, used, size, align);
      }
    }
  }
});

test('boundary B18 size + align - 1 around 2^30, 2^31 and the length', () => {
  const H = 2 ** 29;
  const pairs = [[H, H], [H + 1, H], [H, H + 1], [H + 2, H + 2], [MAX, 2], [2, MAX], [MAX, MAX], [MAX - 1, MAX],
    [MAX, MAX - 1], [H, MAX], [MAX - H, H], [MAX - H - 1, H + 1], [MAX - H, H + 1], [1, MAX], [1, H + 1]];
  for (const [size, align] of pairs) {
    for (const used of [0, 1, H - 1]) {
      oneRange(MAX, used, size, align);
      if (used + size < MAX) oneRange(used + size, used, size, align);
    }
  }
  const L = 2 ** 20;
  for (const align of [3, 4096, 100000]) {
    for (const w of [L - 1, L, L + 1]) {
      for (const used of [0, 1, align]) oneRange(L, used, w - align + 1, align);
    }
  }
  const p = new Pool(10, 4);
  p.allocAligned(1, MAX);
  assert.equal(p.allocAligned(1, MAX), -1);
  p.grow(MAX);
  assert.equal(p.allocAligned(1, MAX), -1, 'offset MAX leaves no unit');
  assert.ok(p.allocAligned(1, MAX - 1) > 0);
});

test('boundary B19 reset after every kind of state, twice, at length 0; then a complete reuse', () => {
  const states = {
    fresh: () => {},
    full: (p) => { for (let i = 0; i < 5; i++) p.alloc(40); },
    limit: (p) => { for (let i = 0; i < 8; i++) p.alloc(1); },
    fragments: (p) => {
      for (let i = 0; i < 8; i++) p.alloc(2 + i);
      for (const i of [6, 4, 2, 0]) p.free(p.live[i].h);
    },
    aligned: (p) => { for (const a of [3, 7, 12, 100]) p.allocAligned(2, a); },
    grown: (p) => { p.alloc(p.length); p.grow(p.length + 33); p.alloc(1); },
    zero: null,
  };
  for (const [name, make] of Object.entries(states)) {
    const p = new Pool(make ? 200 : 0, 8);
    if (make) make(p);
    const old = p.live.map((b) => b.h);
    const length = p.length;
    p.reset();
    for (const h of old) p.refused(() => p.a.free(h));
    p.reset();
    assert.equal(p.a.length, length, `${name}: reset keeps the length`);
    if (!make) {
      assert.equal(p.alloc(1), -1);
      p.grow(9);
    }
    p.free(p.alloc(p.length));
    for (let i = 0; i < 8; i++) assert.ok(p.alloc(1) > 0, `${name}: block ${i} after reset`);
    assert.equal(p.alloc(1), -2);
    for (let i = 7; i >= 0; i--) p.free(p.live[i].h);
    for (const h of old) assert.equal(p.a.isLive(h), false);
    assert.ok(p.alloc(p.length) > 0);
  }
});

// maxBlocks is 0: -2 while room is left, nothing is live, grow still works.
function exhausted(p) {
  assert.equal(p.a.maxBlocks, 0);
  for (let i = 0; i < 3; i++) {
    assert.equal(p.alloc(1), -2);
    assert.equal(p.allocAligned(1, 1), -2);
    assert.ok([-1, -2].includes(p.alloc(MAX)));
    for (const v of [-1, 0, ...p.ended]) p.refused(() => p.a.free(v));
    p.reset();
    p.grow(p.length + 5);
    p.reset();
    assert.equal(p.alloc(1), -2);
  }
  p.grow(MAX);
  assert.equal(p.alloc(MAX), -2);
  assert.deepEqual([p.a.freeUnits, p.a.freeBlocks], [MAX, 1]);
}

test('boundary B20 entries wear out one by one down to maxBlocks 0; no handle comes twice', async () => {
  const rand = rng(SEED ^ 20);
  for (const L of [1, 2, 3, 5, 7, 16]) {
    for (const extra of [1, 2, 3]) {
      const bits = indexBits(L) + extra;
      const Cls = await variant(bits);
      for (let round = 0; round < 6; round++) {
        const p = new Pool(1 + rand(40), L, Cls, bits);
        let steps = 0;
        while (p.max > 0) {
          assert.ok(++steps < 20000, 'the run reaches the end');
          const op = rand(20);
          if (op === 0) p.reset();
          else if (op === 1 && p.length < 200) p.grow(p.length + 1 + rand(4));
          else if (op < 5) p.allocAligned(1 + rand(3), 1 + rand(5));
          else if (op < 12 && p.live.length) p.free(p.live[rand(p.live.length)].h);
          else p.alloc(1 + rand(rand(4) ? 3 : p.length + 1));
        }
        exhausted(p);
      }
    }
  }
});

test('boundary B21 reset wears the entries of its live blocks, and the wear stays', async () => {
  for (const L of [1, 3, 7, 10]) {
    const bits = indexBits(L) + 1;
    const p = new Pool(64, L, await variant(bits), bits);
    while (p.max > 0) {
      while (p.live.length < p.max) assert.ok(p.alloc(1 + (p.live.length & 1)) > 0);
      assert.equal(p.alloc(1), -2);
      p.reset();
      p.reset();
    }
    assert.ok(p.worn >= 2 * L - 1);
    exhausted(p);
  }
});

test('boundary B22 unedited source, largest maxBlocks: one entry serves 1023 lives and is worn out', () => {
  for (const way of ['alloc', 'allocAligned']) {
    const p = new Pool(1, TOP_BLOCKS);
    const take = () => (way === 'alloc' ? p.alloc(1) : p.allocAligned(1, 1));
    assert.equal(p.lives, 1023);
    const entry = (h) => h & (2 ** 20 - 1);
    const used = new Set();
    // With one unit the free range stays on one entry until that entry is worn; then an exact fit takes a new one.
    for (let n = 1; n <= 3; n++) {
      let first = 0;
      for (let life = 1; life <= 1023; life++) {
        const h = take();
        if (life === 1) first = h;
        assert.equal(entry(h), entry(first), 'an exact fit keeps the entry of the free range');
        assert.equal(h >>> 20, life);
        p.free(h);
        assert.equal(p.a.maxBlocks, TOP_BLOCKS - Math.ceil((life === 1023 ? n : n - 1) / 2));
      }
      assert.ok(!used.has(entry(first)), 'a worn entry is never handed out again');
      used.add(entry(first));
    }
    p.reset();
    assert.equal(p.a.maxBlocks, TOP_BLOCKS - 2);
    p.free(take());
  }
});

test('boundary B23 a random run over 200 small instances, all methods against the model', async (t) => {
  t.diagnostic(`seed ${SEED} (TLSF_SEED)`);
  const rand = rng(SEED);
  const before = { ...seen };
  for (let n = 0; n < 200; n++) {
    const L = 1 + rand(12);
    const bits = n % 4 === 0 ? indexBits(L) + 4 : 30;
    const p = new Pool(rand(3) ? rand(300) : rand(70000), L, bits === 30 ? RangeAllocator : await variant(bits), bits);
    for (let step = 0; step < 250; step++) {
      const op = rand(100);
      const size = 1 + rand(rand(3) ? 40 : p.length + 2);
      if (op < 35) p.alloc(size);
      else if (op < 50) p.allocAligned(size, 1 + rand(rand(3) ? 9 : 300));
      else if (op < 85 && p.live.length) p.free(p.live[rand(p.live.length)].h);
      else if (op < 88) p.grow(p.length + rand(rand(4) ? 20 : 5000));
      else if (op < 90) p.reset();
      else if (op < 93 && p.ended.length) p.refused(() => p.a.free(p.ended[rand(p.ended.length)]));
      else if (op < 95) p.refused(() => p.a.alloc(0));
      else if (op < 97 && p.length) p.refused(() => p.a.grow(p.length - 1));
      else p.alloc(Math.max(1, ...p.gaps()));
    }
  }
  const n = Object.fromEntries(Object.keys(seen).map((k) => [k, seen[k] - before[k]]));
  t.diagnostic(`model checks ${n.checks}, -1 ${n.noSpace}, -2 ${n.noBlocks}, entries worn ${n.worn}`);
  assert.ok(n.checks > 40000 && n.noSpace > 500 && n.noBlocks > 500 && n.worn > 50, JSON.stringify(n));
});

test('boundary B24 on a foreign this every method throws and writes nothing', () => {
  const proto = RangeAllocator.prototype;
  for (const make of [() => ({}), () => Object.create(proto), () => ({ _length: 0, _mask: 3 })]) {
    for (const name of METHODS) {
      const self = make();
      const before = JSON.stringify(self);
      if (name === 'isLive') {
        let answer = false;
        try { answer = proto.isLive.call(self, 1); } catch { /* a throw is allowed too */ }
        assert.equal(answer, false);
      } else {
        assert.throws(() => proto[name].call(self, 1, 1), Error, name);
      }
      assert.equal(JSON.stringify(self), before, `${name} wrote on a foreign this`);
    }
  }
});

test('boundary B25 the six numbers cannot be written, and the engine neither reads them nor calls reset itself', () => {
  const p = new Pool(100, 4);
  p.alloc(7);
  for (const name of NUMBERS) {
    assert.throws(() => { p.a[name] = 3; }, TypeError, name);
    assert.equal(typeof Object.getOwnPropertyDescriptor(RangeAllocator.prototype, name).get, 'function');
  }
  p.check();
  let calls = 0;
  class Trap extends RangeAllocator {
    reset() { calls++; super.reset(); }
  }
  for (const name of NUMBERS) Object.defineProperty(Trap.prototype, name, { get() { throw new Error(name); } });
  const t = new Trap(100, 4);
  assert.equal(calls, 0, 'construction runs no reset of a subclass');
  const h = t.alloc(5);
  const k = t.allocAligned(5, 7);
  assert.equal(t.sizeOf(h) + t.sizeOf(k), 10);
  assert.equal(t.offsetOf(k) % 7, 0);
  t.grow(200);
  t.free(h);
  assert.equal(calls, 0, 'no method runs the reset of a subclass');
  t.reset();
  assert.equal(t.isLive(k), false);
});

test('boundary B26 after a cut reset every other method throws an Error with its own name for any argument', () => {
  const a = new RangeAllocator(100, 4);
  const h = a.alloc(7);
  a._mask = a._liveBlocks = a._maxBlocks = 0; // SPEC CU-5: what a reset() that is cut early leaves
  for (const name of METHODS.filter((m) => m !== 'reset' && m !== 'isLive')) {
    for (const args of [[h, 1], [200, 1], [NaN, NaN]]) {
      assert.throws(() => a[name](...args), (e) => e.constructor === Error && e.message.includes(`${name}:`)
        && e.message.includes('reset()'), `${name}(${args})`);
    }
  }
  assert.equal(a.isLive(h), false);
  a.reset();
  assert.ok(a.alloc(100) > 0, 'a complete reset() repairs it');
});
