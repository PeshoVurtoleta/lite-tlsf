/**
 * break-it.mjs -- the fourth scene: four mistakes of a caller, each on fresh instances, and what the library does.
 * Every fact is read from the instances after the calls; nothing is assumed. Cold.
 *
 * Each function returns { calls, snap, ...facts }:
 *   calls   what was called, in order: { call, gave, threw }. gave = the answer or the error, as text
 *   snap    a snapshot (decoder.mjs) of the instance to show, after the last call
 *   *Error  the name of the error that a call threw, "" if it threw none
 * Handle numbers and places are what the library does today, not a promise.
 * MIT (c) Zahary Shinikchiev
 */
import { RangeAllocator, snapshot } from "./decoder.mjs";

/** Calls fn, writes down what came back, and returns { value, error }. */
function run(calls, call, fn) {
    try {
        const value = fn();
        calls.push({ call, gave: value === undefined ? "no error" : String(value), threw: false });
        return { value, error: "" };
    } catch (e) {
        const error = e instanceof Error ? e.name : "a value that is no Error";
        calls.push({ call, gave: e instanceof Error ? e.name + ": " + e.message : error, threw: true });
        return { value: undefined, error };
    }
}

/** Is every field of the two snapshots the same? */
function same(a, b) {
    const keys = Object.keys(a);
    return keys.length === Object.keys(b).length && keys.every((k) => (typeof a[k] === "number" ? a[k] === b[k]
        : a[k].length === b[k].length && a[k].every((v, i) => v === b[k][i])));
}

/** The same handle freed twice. unchanged: the second free changed nothing. */
export function doubleFree() {
    const calls = [], pool = new RangeAllocator(100, 4);
    const a = run(calls, "a = pool.alloc(10)", () => pool.alloc(10)).value;
    const b = run(calls, "b = pool.alloc(20)", () => pool.alloc(20)).value;
    const firstError = run(calls, "pool.free(a)", () => pool.free(a)).error;
    const before = snapshot(pool);
    const secondError = run(calls, "pool.free(a)", () => pool.free(a)).error;
    const snap = snapshot(pool);
    const otherLive = run(calls, "pool.isLive(b)", () => pool.isLive(b)).value;
    return { calls, snap, a, b, firstError, secondError, unchanged: same(before, snap), otherLive };
}

/** A handle kept after its free, when its place has a new owner. samePlace: the new block begins where the old did. */
export function stale() {
    const calls = [], pool = new RangeAllocator(100, 4);
    const old = run(calls, "old = pool.alloc(10)", () => pool.alloc(10)).value, oldPlace = pool.offsetOf(old);
    run(calls, "pool.alloc(20)", () => pool.alloc(20));
    run(calls, "pool.free(old)", () => pool.free(old));
    const now = run(calls, "now = pool.alloc(10)", () => pool.alloc(10)).value, place = pool.offsetOf(now);
    const before = snapshot(pool);
    const staleError = run(calls, "pool.free(old)", () => pool.free(old)).error;
    const snap = snapshot(pool);
    const ownerLive = run(calls, "pool.isLive(now)", () => pool.isLive(now)).value;
    return { calls, snap, old, now, samePlace: place === oldPlace, place, staleError, unchanged: same(before, snap),
        ownerLive };
}

/**
 * A handle given to another instance. First pair: the number is live there too, so free ends a block of `lost` units
 * that belongs to somebody else. Second pair (late...): there the number is no longer live, and free refuses it.
 * snap: the second instance of the first pair.
 */
export function foreign() {
    const calls = [], first = new RangeAllocator(100, 4), second = new RangeAllocator(100, 4);
    const mine = run(calls, "mine = first.alloc(10)", () => first.alloc(10)).value;
    const theirs = run(calls, "theirs = second.alloc(30)", () => second.alloc(30)).value;
    const lost = second.sizeOf(theirs);
    const foreignError = run(calls, "second.free(mine)", () => second.free(mine)).error;
    const theirsLive = run(calls, "second.isLive(theirs)", () => second.isLive(theirs)).value;
    const mineLive = run(calls, "first.isLive(mine)", () => first.isLive(mine)).value;
    const snap = snapshot(second);

    const third = new RangeAllocator(100, 4), fourth = new RangeAllocator(100, 4);
    const lateMine = run(calls, "mine = third.alloc(10)", () => third.alloc(10)).value;
    const gone = run(calls, "theirs = fourth.alloc(30)", () => fourth.alloc(30)).value;
    run(calls, "fourth.free(theirs)", () => fourth.free(gone));
    const lateTheirs = run(calls, "theirs = fourth.alloc(30)", () => fourth.alloc(30)).value;
    const lateError = run(calls, "fourth.free(mine)", () => fourth.free(lateMine)).error;
    const lateTheirsLive = run(calls, "fourth.isLive(theirs)", () => fourth.isLive(lateTheirs)).value;
    return { calls, snap, mine, theirs, lost, foreignError, theirsLive, mineLive,
        lateMine, lateTheirs, lateError, lateTheirsLive };
}

/**
 * 20 bytes written into a block of 16; one unit is one byte. changed: bytes of B that differ after the write, counted
 * by comparing. unchanged: the allocator's own state is the same before and after the write. snap: after free(b).
 */
export function overrun() {
    const calls = [], pool = new RangeAllocator(64, 4), bytes = new Uint8Array(64);
    const a = run(calls, "a = pool.alloc(16)", () => pool.alloc(16)).value;
    const b = run(calls, "b = pool.alloc(16)", () => pool.alloc(16)).value;
    const at = pool.offsetOf(a), from = pool.offsetOf(b), size = pool.sizeOf(b);
    bytes.fill(1, at, at + pool.sizeOf(a));
    bytes.fill(2, from, from + size);
    const bytesBefore = Array.from(bytes.subarray(from, from + size)), before = snapshot(pool), written = 20;
    run(calls, "bytes.fill(9, pool.offsetOf(a), pool.offsetOf(a) + 20)", () => { bytes.fill(9, at, at + written); });
    const bytesAfter = Array.from(bytes.subarray(from, from + size)), unchanged = same(before, snapshot(pool));
    let changed = 0;
    for (let i = 0; i < size; i++) if (bytesAfter[i] !== bytesBefore[i]) changed++;
    const bLive = run(calls, "pool.isLive(b)", () => pool.isLive(b)).value;
    const freeError = run(calls, "pool.free(b)", () => pool.free(b)).error;
    return { calls, snap: snapshot(pool), a, b, written, from, bytesBefore, bytesAfter, changed, unchanged, bLive,
        freeError, freeUnits: pool.freeUnits };
}
