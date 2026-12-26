// Random work against a shadow model: one unit = one byte of a buffer, a map says which block owns each unit, and every
// block carries a pattern of its own that must still be there when it is freed. The model itself never looks at the
// tables. The structure check and the copies before a refused call do, and of a stale handle: `_tag` for a count, and
// `_spare`, which a refused call must not change.
// TLSF_SEED=<1 .. 2147483646> replays a seed; every message names it. Without it the seed is a fixed one.
// MIT (c) Zahary Shinikchiev <shinikchiev@yahoo.com>
import { must, mustThrow, nodeOf, outcome, rng, same, show, snap, walk } from "./walk.mjs";

const FIXED = 20261225, NO_SPACE = -1, NO_BLOCKS = -2, MAX_HANDLE = 2 ** 30 - 1;

function seedFrom(text) {
    if (text === undefined) return FIXED;
    if (!/^[1-9][0-9]{0,9}$/.test(text) || Number(text) > 2147483646) {
        throw new Error("TLSF_SEED must be a whole number from 1 to 2147483646, got '" + text + "'");
    }
    return Number(text);
}
export const SEED = seedFrom(process.env.TLSF_SEED);
/** The line that every run prints first. */
export const SEED_LINE = "TLSF_SEED=" + SEED + (process.env.TLSF_SEED === undefined ? " (the fixed one)" : "");
/** Seed of case i. */
export const seedOf = (i) => (SEED + Math.imul(i, 104729)) | 0;

/** Runs fn; what it finds gets the seed and the place in front, `where()` is asked only then. */
export function seeded(id, where, fn) {
    try { return fn(); } catch (err) {
        if (err?.name === "Found") {
            err.message = id + ": TLSF_SEED=" + SEED + ", " + where() + ": " + err.message.replace(id + ": ", "");
        }
        throw err;
    }
}

/** A call that must not throw. A RangeError is a finding, any other error is a crash and goes on as it is. */
export function ask(id, what, fn) {
    const { value, err } = outcome(fn);
    if (err !== null && !(err instanceof RangeError)) throw err;
    must(err === null, id, what + " threw " + err?.message);
    return value;
}

// 251 is a prime and no size here is a multiple of it, so a block moved by a few units does not keep its pattern.
const stampOf = (serial, i) => (Math.imul(serial, 0x9e3779b1) >>> 24) ^ (i % 251);
const ALIGNS = [1, 2, 3, 5, 7, 12, 16, 20, 256];
const KEPT = 4096; // stale handles remembered

/**
 * One instance under random calls. o: { seed, rounds, start, max, limit, small, walkEvery, grow, reset, aligns, bits }.
 * grow and reset are chances per round, start .. max the lengths; small = sizes 1 .. 12, else up to 40,000 with most
 * below 200. bits = the HANDLE_BITS of a variant with short lives. Returns how often each thing happened.
 */
export function fuzz(Cls, id, o) {
    const c = { rounds: 0, allocs: 0, aligned: 0, gaps: 0, frees: 0, resets: 0, noSpace: 0, noBlocks: 0, grows: 0,
        refusedGrows: 0, stale: 0, staleNodeLive: 0, worn: 0, maxLive: 0, walks: 0 };
    return seeded(id, () => "case seed " + o.seed + ", start " + o.start + ", limit " + o.limit + ", round " + c.rounds,
        () => run(Cls, id, o, c));
}

function run(Cls, id, o, c) {
    const rnd = rng(o.seed), aligns = o.aligns ?? ALIGNS, max = o.max ?? o.start;
    const t = new Cls(o.start, o.limit);
    const bytes = new Uint8Array(max), owner = new Int32Array(max), live = [], dead = [];
    const step = 2 ** (32 - Math.clz32(2 * o.limit + 1)), top = 2 ** (o.bits ?? 30) - 1;
    let length = o.start, serial = 0, owned = 0, fill = 0.7;
    const check = () => { c.walks++; return walk(t, id); };
    /** The limit falls by one with the 1st, 3rd, 5th .. node whose last handle has ended. */
    const limit = () => o.limit - Math.ceil(c.worn / 2);

    const own = (e, from, to, what) => {
        for (let u = e.at, end = e.at + e.size; u < end; u++) {
            if (owner[u] !== from) must(false, id, what + ": unit " + u + " of block " + e.serial + " (" + e.at + "+" +
                e.size + ") belongs to " + owner[u]);
            owner[u] = to;
        }
    };
    const inPlace = (e, what) => must(ask(id, what + ": offsetOf", () => t.offsetOf(e.h)) === e.at &&
        ask(id, what + ": sizeOf", () => t.sizeOf(e.h)) === e.size && t.isLive(e.h) === true, id, what + ": block " +
        e.at + "+" + e.size + " is now at " + t.offsetOf(e.h) + "+" + t.sizeOf(e.h));
    const ended = (e) => {
        if (e.h >= top - (step - 1)) c.worn++;
        if (dead.length < KEPT) dead.push(e.h); else dead[rnd(KEPT)] = e.h;
        owned -= e.size;
    };
    const drop = (k) => {
        const e = live[k];
        inPlace(e, "free");
        for (let i = 0; i < e.size; i++) if (bytes[e.at + i] !== stampOf(e.serial, i)) must(false, id,
            "contents of block " + e.at + "+" + e.size + " damaged at +" + i);
        own(e, e.serial, 0, "free");
        ask(id, "free", () => t.free(e.h));
        live[k] = live[live.length - 1]; live.pop();
        ended(e); c.frees++;
    };
    const request = () => {
        const size = 1 + (o.small ? rnd(12) : rnd() < 0.9 ? rnd(200) : rnd(40000));
        const align = rnd() < 0.35 ? aligns[rnd(aligns.length)] : 1, plain = align === 1 && rnd() < 0.7;
        const what = plain ? "alloc(" + size + ")" : "allocAligned(" + size + ", " + align + ")";
        const isFull = live.length >= limit(), was = t.freeBlocks;
        const h = ask(id, what, () => (plain ? t.alloc(size) : t.allocAligned(size, align)));
        if (h === NO_BLOCKS) { must(isFull, id, what + ": -2 with " + live.length + " blocks"); c.noBlocks++; return; }
        if (h === NO_SPACE) {
            const { largest } = check(), need = size + align - 1;
            // alloc: nothing fits. allocAligned: nothing is 1/32 larger than the need; below 64, nothing reaches it.
            const missed = plain || need < 64 ? largest >= need : largest >= need * 33 / 32;
            must(!missed, id, what + ": -1 with a free range of " + largest);
            c.noSpace++; return;
        }
        must(!isFull && Number.isInteger(h) && h > 0 && h <= MAX_HANDLE, id, what + " returned " + show(h) + " with " +
            live.length + " of " + limit() + " blocks");
        const e = { h, at: ask(id, "offsetOf", () => t.offsetOf(h)), size, serial: ++serial };
        const got = ask(id, "sizeOf", () => t.sizeOf(h));
        must(got === size, id, what + " gave " + got + " units");
        must(Number.isInteger(e.at) && e.at >= 0 && e.at + size <= length, id, what + " gave " + e.at + "+" + size +
            " of " + length);
        must(e.at % align === 0, id, what + " gave offset " + e.at);
        own(e, 0, e.serial, what);
        for (let i = 0; i < size; i++) bytes[e.at + i] = stampOf(e.serial, i);
        owned += size; live.push(e); c.allocs++;
        if (!plain) c.aligned++;
        if (t.freeBlocks > was) c.gaps++;
    };
    const grow = () => {
        if (length > 0 && rnd() < 0.3) { // equal does nothing, shorter is refused; neither changes anything
            const before = snap(t), shorter = rnd() < 0.5;
            if (shorter) mustThrow(() => t.grow(length - 1), RangeError, id, "grow to a shorter length");
            else ask(id, "grow to the same length", () => t.grow(length));
            same(t, before, id, shorter ? "a refused grow" : "grow to the same length");
            c.refusedGrows++; return;
        }
        if (length === max) return;
        length = Math.min(max, length + 1 + rnd(o.small ? 9 : Math.ceil((max - o.start) / 24)));
        ask(id, "grow", () => t.grow(length)); c.grows++;
        for (const e of live) inPlace(e, "grow");
        check();
    };
    const stale = () => {
        const h = dead[rnd() < 0.5 ? dead.length - 1 - rnd(Math.min(8, dead.length)) : rnd(dead.length)];
        const name = ["free", "sizeOf", "offsetOf"][rnd(3)], before = o.small ? snap(t) : null;
        const sum = () => [t.liveBlocks, t.freeBlocks, t.freeUnits, t.maxBlocks, t._spare].join();
        const was = sum();
        if (t._tag[nodeOf(t, h)] >= 0) c.staleNodeLive++;
        must(t.isLive(h) === false, id, "isLive of a stale handle");
        mustThrow(() => t[name](h), RangeError, id, name + " of a stale handle");
        if (before !== null) same(t, before, id, name + " of a stale handle");
        must(sum() === was, id, name + " of a stale handle changed the instance");
        c.stale++;
    };

    for (c.rounds = 0; c.rounds < o.rounds; c.rounds++) {
        if (c.rounds % 64 === 0) fill = [0.7, 0.5, 0.25, 0.9][rnd(4)]; // full, steady, emptied, over full
        const r = rnd();
        if (r < (o.grow ?? 0)) grow();
        else if (r > 1 - (o.reset ?? 0)) {
            ask(id, "reset", () => t.reset()); c.resets++;
            for (const e of live) { own(e, e.serial, 0, "reset"); ended(e); }
            live.length = 0;
        } else if (live.length === 0 || rnd() < fill) request();
        else drop(rnd(live.length));
        if (dead.length > 0) stale();
        if (live.length > c.maxLive) c.maxLive = live.length;
        must(t.length === length && t.liveBlocks === live.length && owned + t.freeUnits === length, id, "counters: " +
            [t.length, t.liveBlocks, t.freeUnits] + ", want " + [length, live.length, length - owned]);
        must(t.maxBlocks === limit(), id, "maxBlocks is " + t.maxBlocks + ", want " + limit());
        if (c.rounds % o.walkEvery === 0) check();
    }
    while (live.length > 0) drop(live.length - 1);
    const end = check();
    must(end.blocks === (length > 0 ? 1 : 0) && t.freeUnits === length, id, "all freed, but " + end.blocks +
        " blocks are left and " + t.freeUnits + " units are free");
    return c;
}

/** Adds the counts of one run to a sum. */
export function tally(sum, c) {
    for (const k of Object.keys(c)) sum[k] = k === "maxLive" ? Math.max(sum[k] ?? 0, c[k]) : (sum[k] ?? 0) + c[k];
    return sum;
}
/** Nothing was left out: each of these counts is above 0. */
export function happened(id, sum, names) {
    for (const k of names) must(sum[k] > 0, id, "TLSF_SEED=" + SEED + ": it never came to '" + k + "': " +
        JSON.stringify(sum));
}
