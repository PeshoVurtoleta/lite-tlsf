// The lanes of the allocation gates. test/torture.mjs, test/alloc.test.mjs, test/lib/alloc-lanes.mjs and
// scripts/d8-gc.mjs all run these, one lane per process.
// Public interface only and no Node API, because d8 loads this file too. The lanes of the last handle also write _tag:
// a real entry wears out once in 2^(30 - index bits) - 1 steps, far too rarely for a collection to show.
// lane.make(M) -> { step, steps, check }. step() returns undefined and allocates nothing itself: it counts in an
// Int32Array, never in a closure variable (a closure number boxes on every write once it leaves the Smi range).
// check(min) -> "" or the reason why the lane did not take its exit on EVERY step.
// MIT (c) Zahary Shinikchiev <shinikchiev@yahoo.com>

/** Every exit that returns. A lane says which it takes, a control in gc-controls.mjs which it breaks. */
export const EXITS = [
    "alloc:exact", "alloc:split", "alloc:walk", "alloc:walk-split", "alloc:walk-deep", "alloc:no-space",
    "alloc:no-class", "alloc:walk-miss", "alloc:walk-one", "alloc:walk-middle", "alloc:worn-range", "alloc:no-blocks",
    "aligned:exact", "aligned:worn-range", "aligned:no-gap", "aligned:gap-rest", "aligned:gap-no-rest", "aligned:top",
    "aligned:too-wide", "aligned:no-space", "aligned:full", "aligned:no-blocks",
    "free:none", "free:prev", "free:next", "free:both", "free:both-linked", "free:last-handle", "free:next-worn",
    "grow:last-free", "grow:last-head", "grow:last-behind", "grow:last-live", "grow:same",
    "reset:live", "reset:last-handle", "reset:length-0",
    "read:offsetOf", "read:sizeOf", "read:isLive", "read:isLive-negative", "read:isLive-no-number",
    "read:length", "read:usedUnits", "read:freeUnits", "read:liveBlocks", "read:freeBlocks", "read:maxBlocks",
];
const MAX_LENGTH = 1073741823; // 2^30 - 1

function live(h) { // set-up only
    if (!(h > 0)) throw new Error("lane set-up: alloc returned " + h);
    return h;
}
/** Handles of one node: 2^(30 - index bits) - 1. */
function nodeLife(maxBlocks) {
    return 2 ** (30 - (32 - Math.clz32(2 * maxBlocks + 1))) - 1;
}
// c[0] = steps, c[1] = steps that took the exit. allocs = successful allocations per step: spare nodes are handed out
// last in, first out, so ONE node may take them all. more() = "" or a reason, for lanes that need extra proof.
function lane(c, maxBlocks, allocs, step, more) {
    return {
        step,
        steps: () => c[0],
        check(min) {
            if (!(c[0] >= min)) return "only " + c[0] + " steps, wanted " + min;
            if (c[1] !== c[0]) return "the exit was taken on " + c[1] + " of " + c[0] + " steps";
            if (!(c[0] * allocs < nodeLife(maxBlocks))) return c[0] + " steps can wear a node out";
            return more === undefined ? "" : more();
        },
    };
}

// --- alloc ---------------------------------------------------------------------------------------
function allocExact(M) {
    const t = new M.RangeAllocator(64, 4), c = new Int32Array(2);
    live(t.alloc(16));
    const hole = live(t.alloc(16));
    live(t.alloc(32));
    t.free(hole);
    return lane(c, 4, 1, () => {
        c[0]++;
        const h = t.alloc(16);
        const full = t.freeBlocks === 0; // a split would leave a rest
        t.free(h);
        if (h > 0 && full && t.freeBlocks === 1 && t.freeUnits === 16) c[1]++; // live on both sides: no merge
    });
}
function allocSplit(M) {
    const t = new M.RangeAllocator(1024, 4), c = new Int32Array(2);
    return lane(c, 4, 1, () => {
        c[0]++;
        const h = t.alloc(16);
        const split = t.freeBlocks === 1 && t.freeUnits === 1008;
        t.free(h);
        if (h > 0 && split && t.freeBlocks === 1 && t.freeUnits === 1024) c[1]++; // merged with the next block
    });
}
// 1024 and 1040 share one class (width 32). The 1024 block is freed last, so it is the head and too small for 1040.
function allocWalk(M) {
    const t = new M.RangeAllocator(2066, 8), c = new Int32Array(2);
    const a = live(t.alloc(1024));
    live(t.alloc(1));
    const b = live(t.alloc(1040));
    live(t.alloc(1));
    t.free(b);
    t.free(a);
    return lane(c, 8, 2, () => {
        c[0]++;
        const h = t.alloc(1040);
        const second = t.freeBlocks === 1 && t.freeUnits === 1024;
        const g = t.alloc(1024);
        const none = t.freeBlocks === 0;
        t.free(h);
        t.free(g);
        if (h > 0 && g > 0 && second && none && t.freeBlocks === 2) c[1]++;
    });
}
// The same, but the range that the walk finds is larger than asked: 1030 out of 1040, the rest goes back.
function allocWalkSplit(M) {
    const t = new M.RangeAllocator(2066, 8), c = new Int32Array(2);
    const a = live(t.alloc(1024));
    live(t.alloc(1));
    const b = live(t.alloc(1040));
    live(t.alloc(1));
    t.free(b);
    t.free(a);
    return lane(c, 8, 2, () => {
        c[0]++;
        const h = t.alloc(1030);
        const split = t.freeBlocks === 2 && t.freeUnits === 1034;
        const g = t.alloc(1024);
        const rest = t.freeBlocks === 1 && t.freeUnits === 10;
        t.free(h);
        t.free(g); // last, so that the range that is too small is the head again
        if (h > 0 && g > 0 && split && rest && t.freeBlocks === 2) c[1]++;
    });
}
// Two ranges that are too small and then the fit, so the walk goes on after its first step.
function allocWalkDeep(M) {
    const t = new M.RangeAllocator(3091, 8), c = new Int32Array(2);
    const x = live(t.alloc(1024));
    live(t.alloc(1));
    const y = live(t.alloc(1024));
    live(t.alloc(1));
    const z = live(t.alloc(1040));
    live(t.alloc(1));
    t.free(z);
    t.free(y);
    t.free(x);
    return lane(c, 8, 3, () => {
        c[0]++;
        const h = t.alloc(1040);
        const third = t.freeBlocks === 2 && t.freeUnits === 2048;
        const g = t.alloc(1024), k = t.alloc(1024);
        const none = t.freeBlocks === 0;
        t.free(h); // first, so that it is behind the other two again
        t.free(k);
        t.free(g);
        if (h > 0 && g > 0 && k > 0 && third && none && t.freeBlocks === 3) c[1]++;
    });
}
function allocNoSpace(M) {
    const t = new M.RangeAllocator(64, 4), c = new Int32Array(2);
    live(t.alloc(48));
    return lane(c, 4, 0, () => {
        c[0]++;
        if (t.alloc(32) === -1 && t.freeUnits === 16) c[1]++;
    });
}
// Enough units in all, but the own class and every class above are empty: -1 without a step of the walk.
function allocNoClass(M) {
    const t = new M.RangeAllocator(66, 8), c = new Int32Array(2);
    const a = live(t.alloc(16));
    live(t.alloc(1));
    const b = live(t.alloc(16));
    live(t.alloc(1));
    live(t.alloc(32));
    t.free(a);
    t.free(b);
    return lane(c, 8, 0, () => {
        c[0]++;
        if (t.alloc(32) === -1 && t.freeUnits === 32 && t.freeBlocks === 2) c[1]++;
    });
}
// Enough units in all, and a non-empty own class, but no block that fits: -1 only after the walk.
function allocWalkMiss(M) {
    const t = new M.RangeAllocator(2050, 8), c = new Int32Array(2);
    const a = live(t.alloc(1024));
    live(t.alloc(1));
    const b = live(t.alloc(1024));
    live(t.alloc(1));
    t.free(a);
    t.free(b);
    return lane(c, 8, 0, () => {
        c[0]++;
        if (t.alloc(1040) === -1 && t.freeUnits === 2048 && t.freeBlocks === 2) c[1]++;
    });
}
// The own class has one range only and it is too small: -1 without a step of the walk's loop.
function allocWalkOne(M) {
    const t = new M.RangeAllocator(1042, 8), c = new Int32Array(2);
    const a = live(t.alloc(1024));
    live(t.alloc(1));
    const b = live(t.alloc(16));
    live(t.alloc(1));
    t.free(a);
    t.free(b);
    return lane(c, 8, 0, () => {
        c[0]++;
        if (t.alloc(1040) === -1 && t.freeUnits === 1040 && t.freeBlocks === 2) c[1]++;
    });
}
// Three ranges of one class: x (1024, the head), z (1040), y (1024). The walk takes z out of the middle of the list.
// y is freed once, first of all, so it stays the last one. A step keeps the order, so check() reads it at the end.
function allocWalkMiddle(M) {
    const t = new M.RangeAllocator(3091, 8), c = new Int32Array(2);
    const x = live(t.alloc(1024));
    live(t.alloc(1));
    const y = live(t.alloc(1024));
    live(t.alloc(1));
    const z = live(t.alloc(1040));
    live(t.alloc(1));
    t.free(y);
    t.free(z);
    t.free(x);
    return lane(c, 8, 2, () => {
        c[0]++;
        const h = t.alloc(1040);
        const middle = t.freeBlocks === 2 && t.freeUnits === 2048;
        const g = t.alloc(1024);
        const order = h > 0 && g > 0 && t.offsetOf(h) === 2050 && t.offsetOf(g) === 0;
        t.free(h);
        t.free(g); // last, so that it is the head again
        if (middle && order && t.freeBlocks === 3) c[1]++;
    }, () => { // x is the head and z the next one, so y stands behind z
        const p = t.alloc(1024), q = t.alloc(1024), ok = t.offsetOf(p) === 0 && t.offsetOf(q) === 2050;
        t.free(q);
        t.free(p); // last, so that it is the head again
        return ok ? "" : "the list is not x, z, y";
    });
}
function allocNoBlocks(M) {
    const t = new M.RangeAllocator(64, 1), c = new Int32Array(2);
    live(t.alloc(16));
    return lane(c, 1, 0, () => {
        c[0]++;
        if (t.alloc(16) === -2 && t.freeUnits === 48) c[1]++;
    });
}

// --- allocAligned --------------------------------------------------------------------------------
function alignedNoGap(M) {
    const t = new M.RangeAllocator(1024, 4), c = new Int32Array(2);
    return lane(c, 4, 1, () => {
        c[0]++;
        const h = t.allocAligned(16, 16);
        const ok = t.freeBlocks === 1 && t.freeUnits === 1008;
        t.free(h);
        if (h > 0 && ok && t.freeUnits === 1024) c[1]++;
    });
}
function alignedExact(M) { // no gap and no rest
    const t = new M.RangeAllocator(16, 4), c = new Int32Array(2);
    return lane(c, 4, 1, () => {
        c[0]++;
        const h = t.allocAligned(16, 1);
        const full = t.freeBlocks === 0 && t.freeUnits === 0;
        t.free(h);
        if (h > 0 && full && t.freeBlocks === 1 && t.freeUnits === 16) c[1]++;
    });
}
function alignedGapRest(M) {
    const t = new M.RangeAllocator(1024, 4), c = new Int32Array(2);
    live(t.alloc(1)); // the free block starts at 1, so the gap is 15
    return lane(c, 4, 1, () => {
        c[0]++;
        const h = t.allocAligned(16, 16);
        const ok = t.freeBlocks === 2 && t.freeUnits === 1007;
        t.free(h);
        if (h > 0 && ok && t.freeBlocks === 1 && t.freeUnits === 1023) c[1]++;
    });
}
function alignedGapNoRest(M) {
    const t = new M.RangeAllocator(32, 4), c = new Int32Array(2);
    live(t.alloc(1)); // free: 1 .. 31 = gap 15 + 16
    return lane(c, 4, 1, () => {
        c[0]++;
        const h = t.allocAligned(16, 16);
        const ok = t.freeBlocks === 1 && t.freeUnits === 15;
        t.free(h);
        if (h > 0 && ok && t.freeBlocks === 1 && t.freeUnits === 31) c[1]++;
    });
}
// The free block at 0 is aligned already, but smaller than size + align - 1 = 1111: only the fallback finds it.
function alignedTop(M) {
    const t = new M.RangeAllocator(2048, 4), c = new Int32Array(2);
    const a = live(t.alloc(1024));
    live(t.alloc(1024));
    t.free(a);
    return lane(c, 4, 1, () => {
        c[0]++;
        const h = t.allocAligned(600, 512);
        const ok = t.freeBlocks === 1 && t.freeUnits === 424;
        t.free(h);
        if (h > 0 && ok && t.freeUnits === 1024) c[1]++;
    });
}
// The same with size + align - 1 above the whole length: no search for it at all.
function alignedTooWide(M) {
    const t = new M.RangeAllocator(1024, 4), c = new Int32Array(2);
    return lane(c, 4, 1, () => {
        c[0]++;
        const h = t.allocAligned(600, 512);
        const ok = t.freeBlocks === 1 && t.freeUnits === 424;
        t.free(h);
        if (h > 0 && ok && t.freeUnits === 1024) c[1]++;
    });
}
// The same exit with size + align - 1 = 2^30 + 14: more than a 31-bit small integer holds. The alignment comes out of a
// table: V8 folds a sum of two constants, and a box in it would not show.
function aligned2p30(M) {
    const t = new M.RangeAllocator(1024, 4), c = new Int32Array(2), wide = new Int32Array([1073741823]);
    return lane(c, 4, 1, () => {
        c[0]++;
        const h = t.allocAligned(16, wide[0]);
        const ok = t.freeBlocks === 1 && t.freeUnits === 1008;
        t.free(h);
        if (h > 0 && ok && t.freeUnits === 1024) c[1]++;
    });
}
function alignedNoSpace(M) {
    const t = new M.RangeAllocator(64, 4), c = new Int32Array(2);
    live(t.alloc(1)); // the gap to 64 eats the whole free block
    return lane(c, 4, 0, () => {
        c[0]++;
        if (t.allocAligned(60, 64) === -1 && t.freeUnits === 63) c[1]++;
    });
}
function alignedFull(M) {
    const t = new M.RangeAllocator(16, 4), c = new Int32Array(2);
    live(t.alloc(16));
    return lane(c, 4, 0, () => {
        c[0]++;
        if (t.allocAligned(4, 4) === -1 && t.freeBlocks === 0) c[1]++;
    });
}
function alignedNoBlocks(M) {
    const t = new M.RangeAllocator(64, 1), c = new Int32Array(2);
    live(t.alloc(16));
    return lane(c, 1, 0, () => {
        c[0]++;
        if (t.allocAligned(16, 16) === -2 && t.freeUnits === 48) c[1]++;
    });
}

// --- free ----------------------------------------------------------------------------------------
// The number of free blocks after each free() tells the four cases apart: +1, 0, 0, -1.
function freePrev(M) {
    const t = new M.RangeAllocator(32, 4), c = new Int32Array(2);
    return lane(c, 4, 2, () => {
        c[0]++;
        const a = t.alloc(16), b = t.alloc(16);
        const full = t.freeBlocks === 0;
        t.free(a);
        const one = t.freeBlocks === 1 && t.freeUnits === 16;
        t.free(b); // a is free before it, the end of the range behind it
        if (a > 0 && b > 0 && full && one && t.freeBlocks === 1 && t.freeUnits === 32) c[1]++;
    });
}
function freeBoth(M) {
    const t = new M.RangeAllocator(48, 4), c = new Int32Array(2);
    return lane(c, 4, 3, () => {
        c[0]++;
        const a = t.alloc(16), b = t.alloc(16), d = t.alloc(16);
        t.free(a);
        t.free(d);
        const two = t.freeBlocks === 2 && t.freeUnits === 32;
        t.free(b);
        if (a > 0 && b > 0 && d > 0 && two && t.freeBlocks === 1 && t.freeUnits === 48) c[1]++;
    });
}

// The same merge with both neighbours in one list, the next one right behind the previous one: when the previous one
// leaves, the next one becomes the head. p proves the order: alloc(16) takes the head, and that is the block at 0.
function freeBothLinked(M) {
    const t = new M.RangeAllocator(48, 4), c = new Int32Array(2);
    return lane(c, 4, 4, () => {
        c[0]++;
        const a = t.alloc(16), b = t.alloc(16), d = t.alloc(16);
        t.free(d);
        t.free(a);
        const two = t.freeBlocks === 2 && t.freeUnits === 32;
        const p = t.alloc(16);
        const head = p > 0 && t.offsetOf(p) === 0;
        t.free(p);
        t.free(b);
        if (a > 0 && b > 0 && d > 0 && two && head && t.freeBlocks === 1 && t.freeUnits === 48) c[1]++;
    });
}

// --- the last handle of an entry ----------------------------------------------------------------------
// aged() gives the entry of a live block its last handle. Each step first writes the tags of a new instance back, and
// reset() derives all the rest from them. So every step wears an entry out, and maxBlocks shows it.
function lastHandle(t, n) { return ((1 << (30 - t._ib)) - 1) << t._ib | n; }
// 48 units, 4 blocks. Each lane says which of its blocks get the last handle of their entry.
function wornLane(M, step) {
    const t = new M.RangeAllocator(48, 4), c = new Int32Array(2), fresh = new Int32Array(t._tag);
    return lane(c, 4, 0, () => {
        c[0]++;
        for (let i = 1; i < fresh.length; i++) t._tag[i] = fresh[i];
        t.reset(); // all entries are new: maxBlocks is 4 again
        if (step(t) && t.liveBlocks === 0) c[1]++;
    });
}
/** The same live block, with the last handle of its entry. */
function aged(t, h) { const n = h & t._mask; return (t._tag[n] = lastHandle(t, n)); }
function freeLastHandle(M) { // a and d have no free neighbour, b has one on each side; freeLastHandleSide has the rest
    return wornLane(M, (t) => {
        const a = aged(t, t.alloc(16)), b = aged(t, t.alloc(16)), d = aged(t, t.alloc(16));
        const full = t.freeBlocks === 0 && t.maxBlocks === 4;
        t.free(a); // alone: the worn-out entry carries the range
        const one = t.maxBlocks === 3 && t.freeBlocks === 1;
        t.free(d);
        const two = t.maxBlocks === 3 && t.freeBlocks === 2;
        t.free(b); // both sides, and the entry behind is worn out: it does not become a spare one
        return full && one && two && t.maxBlocks === 2 && t.freeBlocks === 1 && t.freeUnits === 48;
    });
}
function freeLastHandleSide(M) {
    return wornLane(M, (t) => {
        const a = aged(t, t.alloc(16)), b = aged(t, t.alloc(16)), d = aged(t, t.alloc(16));
        t.free(b);
        const alone = t.maxBlocks === 3 && t.freeBlocks === 1 && t.freeUnits === 16;
        t.free(a); // merges into the free range behind it
        const next = t.maxBlocks === 3 && t.freeBlocks === 1 && t.freeUnits === 32;
        t.free(d); // merges into the free range before it
        return alone && next && t.maxBlocks === 2 && t.freeBlocks === 1 && t.freeUnits === 48;
    });
}
// An exact fit whose entry is worn out: the block needs an entry of its own.
function allocWornRange(M) {
    return wornLane(M, (t) => {
        const h = aged(t, t.alloc(48));
        t.free(h);
        const worn = t.maxBlocks === 3 && t.freeBlocks === 1;
        const g = t.alloc(48);
        const taken = g > 0 && t.freeBlocks === 0 && (g & t._mask) !== (h & t._mask);
        t.free(g);
        return worn && taken && t.freeUnits === 48;
    });
}

// --- reset ----------------------------------------------------------------------------------------------
function resetLive(M) {
    const t = new M.RangeAllocator(64, 4), c = new Int32Array(2);
    return lane(c, 4, 1, () => {
        c[0]++;
        const h = t.alloc(16);
        const used = t.liveBlocks === 1 && t.freeUnits === 48;
        t.reset();
        if (h > 0 && used && t.isLive(h) === false && t.freeUnits === 64 && t.liveBlocks === 0) c[1]++;
    });
}
function resetLastHandle(M) {
    return wornLane(M, (t) => {
        const h = aged(t, t.alloc(48));
        const used = t.isLive(h) && t.maxBlocks === 4;
        t.reset();
        return used && t.maxBlocks === 3 && t.freeUnits === 48;
    });
}
// A reset() without units changes nothing that can be seen, so one beside it shows that reset() works at all.
function resetLength0(M) {
    const t = new M.RangeAllocator(0, 4), u = new M.RangeAllocator(16, 4), c = new Int32Array(2);
    return lane(c, 4, 1, () => {
        c[0]++;
        const h = u.alloc(16);
        u.reset();
        t.reset();
        if (h > 0 && u.freeUnits === 16 && t.freeBlocks === 0 && t.alloc(1) === -1) c[1]++;
    });
}

// --- grow: it cannot be undone, so the length creeps up by one unit per step --------------------------
// From 600,000,000 on, the old and the new length together are more than a 31-bit small integer holds.
function growLastFree(M) {
    const t = new M.RangeAllocator(600000000, 4), c = new Int32Array(2);
    return lane(c, 4, 0, () => {
        c[0]++;
        const want = t.length + 1;
        t.grow(want);
        if (t.length === want && t.freeUnits === want && t.freeBlocks === 1) c[1]++;
    }, () => (t.length < MAX_LENGTH ? "" : "the range is used up"));
}
// [310,000,000][live 1][302,000,000 and growing]: both free ranges are of one class, which ends at 310,378,496. The
// first one is taken and freed after each grow, so it is the head and the last range is behind it.
function growLastBehind(M) {
    const t = new M.RangeAllocator(612000001, 4), c = new Int32Array(2);
    const front = live(t.alloc(310000000));
    live(t.alloc(1));
    t.free(front);
    return lane(c, 4, 1, () => {
        c[0]++;
        const want = t.length + 1;
        t.grow(want);
        const wider = t.length === want && t.freeBlocks === 2;
        const h = t.alloc(310000000); // too much for the last range: the walk finds the first one
        const taken = t.freeBlocks === 1 && t.freeUnits === want - 310000001;
        t.free(h);
        if (h > 0 && wider && taken && t.freeBlocks === 2) c[1]++;
    }, () => (t.length <= 620000001 ? "" : "the last range has left the class of the first one"));
}
// The same two ranges, but the last one is the head and stays it, because grow puts it back in front. The other one is
// behind it all the time.
function growLastHead(M) {
    const t = new M.RangeAllocator(612000001, 4), c = new Int32Array(2);
    const front = live(t.alloc(310000000));
    live(t.alloc(1));
    t.free(front);
    t.grow(612000002); // the last range leaves its place behind the first one and becomes the head
    return lane(c, 4, 0, () => {
        c[0]++;
        const want = t.length + 1;
        t.grow(want);
        if (t.length === want && t.freeBlocks === 2 && t.freeUnits === want - 1) c[1]++;
    }, () => {
        if (t.length > 620000001) return "the last range has left the class of the first one";
        const h = t.alloc(302000000), at = t.offsetOf(h); // both are large enough, so this takes the head
        t.free(h);
        return at === 310000001 ? "" : "the head is the range at " + at;
    });
}
// [free, growing][live 1]: grow adds a new free unit behind the live block, alloc(1) takes it, the old one is freed.
function growLastLive(M) {
    const t = new M.RangeAllocator(65, 4), c = new Int32Array(2), last = new Int32Array(1);
    const a = live(t.alloc(64));
    last[0] = live(t.alloc(1));
    t.free(a);
    return lane(c, 4, 1, () => {
        c[0]++;
        const want = t.length + 1;
        t.grow(want);
        const added = t.length === want && t.freeBlocks === 2;
        const h = t.alloc(1);
        t.free(last[0]);
        last[0] = h;
        if (h > 0 && added && t.freeBlocks === 1 && t.freeUnits === want - 1) c[1]++;
    }, () => (t.length < MAX_LENGTH ? "" : "the range is used up"));
}
function growSame(M) {
    const t = new M.RangeAllocator(1024, 4), c = new Int32Array(2);
    return lane(c, 4, 0, () => {
        c[0]++;
        t.grow(1024);
        if (t.length === 1024 && t.freeUnits === 1024) c[1]++;
    });
}

// --- reads, with offsets and sizes up to 2^29 ------------------------------------------------------
const SIZES = [536870912, 3, 268435456, 7];
function four(M) {
    const t = new M.RangeAllocator(MAX_LENGTH, 8);
    const h = new Int32Array(4), off = new Int32Array(4), size = new Int32Array(4);
    let at = 0;
    for (let k = 0; k < 4; k++) {
        h[k] = live(t.alloc(SIZES[k]));
        off[k] = at;
        size[k] = SIZES[k];
        at += SIZES[k];
    }
    return { t, h, off, size };
}
function readOffset(M) {
    const { t, h, off } = four(M), c = new Int32Array(2);
    return lane(c, 8, 0, () => {
        const k = c[0]++ & 3;
        if (t.offsetOf(h[k]) === off[k]) c[1]++;
    });
}
function readSize(M) {
    const { t, h, size } = four(M), c = new Int32Array(2);
    return lane(c, 8, 0, () => {
        const k = c[0]++ & 3;
        if (t.sizeOf(h[k]) === size[k]) c[1]++;
    });
}
function readIsLive(M) {
    const { t, h } = four(M), c = new Int32Array(2), dead = new Int32Array(1);
    dead[0] = live(t.alloc(5));
    t.free(dead[0]);
    return lane(c, 8, 0, () => {
        const k = c[0]++ & 3;
        if (t.isLive(h[k]) === true && t.isLive(dead[0]) === false) c[1]++;
    });
}
// Two answers that need no look at the tables.
function readIsLiveOther(M) {
    const { t, h } = four(M), c = new Int32Array(2), odd = ["1", null, undefined, {}];
    return lane(c, 8, 0, () => {
        const k = c[0]++ & 3;
        if (t.isLive(h[k]) === true && t.isLive(-1) === false && t.isLive(odd[k]) === false) c[1]++;
    });
}
// The six numbers. Each moves within a step (maxBlocks falls only with wear), so no compiler can read it once for the
// whole loop.
function readLength(M) {
    const t = new M.RangeAllocator(1024, 4), c = new Int32Array(2);
    return lane(c, 4, 0, () => {
        c[0]++;
        const want = t.length + 1;
        t.grow(want);
        if (t.length === want) c[1]++;
    }, () => (t.length < MAX_LENGTH ? "" : "the range is used up"));
}
function readUsedUnits(M) {
    const t = new M.RangeAllocator(MAX_LENGTH, 8), c = new Int32Array(2);
    return lane(c, 8, 1, () => {
        c[0]++;
        const h = t.alloc(7), n = t.usedUnits;
        t.free(h);
        if (n === 7 && t.usedUnits === 0) c[1]++;
    });
}
function readFreeUnits(M) {
    const t = new M.RangeAllocator(MAX_LENGTH, 8), c = new Int32Array(2);
    return lane(c, 8, 1, () => {
        c[0]++;
        const h = t.alloc(7), n = t.freeUnits;
        t.free(h);
        if (n === MAX_LENGTH - 7 && t.freeUnits === MAX_LENGTH) c[1]++;
    });
}
function readLiveBlocks(M) {
    const t = new M.RangeAllocator(MAX_LENGTH, 8), c = new Int32Array(2);
    return lane(c, 8, 1, () => {
        c[0]++;
        const h = t.alloc(7), n = t.liveBlocks;
        t.free(h);
        if (n === 1 && t.liveBlocks === 0) c[1]++;
    });
}
function readFreeBlocks(M) {
    const t = new M.RangeAllocator(7, 8), c = new Int32Array(2);
    return lane(c, 8, 1, () => {
        c[0]++;
        const h = t.alloc(7), n = t.freeBlocks;
        t.free(h);
        if (n === 0 && t.freeBlocks === 1) c[1]++;
    });
}
function readMaxBlocks(M) {
    const t = new M.RangeAllocator(MAX_LENGTH, 8), c = new Int32Array(2);
    return lane(c, 8, 1, () => {
        c[0]++;
        const h = t.alloc(7), n = t.maxBlocks;
        t.free(h);
        if (h > 0 && n === 8 && t.maxBlocks === 8) c[1]++;
    });
}

// --- values that only a build with 31-bit small integers boxes ----------------------------------------
// The only free block has size 63: class row 1, sub-list 31, so the search handles the bit 1 << 31 on every step.
function sublist31(M) {
    const t = new M.RangeAllocator(63, 4), c = new Int32Array(2);
    return lane(c, 4, 1, () => {
        c[0]++;
        const h = t.alloc(12);
        const ok = t.freeBlocks === 1 && t.freeUnits === 51;
        t.free(h);
        if (h > 0 && ok && t.freeUnits === 63) c[1]++;
    });
}
// The same list, found in the row of the wanted size and not through the row above.
function sublist31Row(M) {
    const t = new M.RangeAllocator(63, 4), c = new Int32Array(2);
    return lane(c, 4, 1, () => {
        c[0]++;
        const h = t.alloc(33);
        const ok = t.freeBlocks === 1 && t.freeUnits === 30;
        t.free(h);
        if (h > 0 && ok && t.freeUnits === 63) c[1]++;
    });
}
function bigLength(M) {
    const t = new M.RangeAllocator(MAX_LENGTH, 4), c = new Int32Array(2);
    return lane(c, 4, 2, () => {
        c[0]++;
        const a = t.alloc(536870912);
        const half = t.freeUnits === 536870911;
        const b = t.alloc(536870911);
        const full = t.freeUnits === 0 && t.freeBlocks === 0;
        t.free(a);
        t.free(b);
        if (a > 0 && b > 0 && half && full && t.freeBlocks === 1 && t.freeUnits === MAX_LENGTH) c[1]++;
    });
}

// --- a mixed load: every method sees every outcome, so no call site is trained on one answer only --------
const OPS = 8192;
function mix(M) {
    const t = new M.RangeAllocator(256, 6), c = new Int32Array(2);
    const h = new Int32Array(8), alive = new Int32Array(1);
    const seen = new Int32Array(5); // alloc hits, aligned hits, -1, -2, frees
    const slot = new Uint8Array(OPS), size = new Uint8Array(OPS), align = new Uint8Array(OPS); // align 0 = plain alloc
    let x = 12345;
    const rnd = (n) => { x = (Math.imul(x, 1103515245) + 12345) & 0x3fffffff; return (x >>> 12) % n; };
    for (let i = 0; i < OPS; i++) {
        slot[i] = rnd(8);
        size[i] = 1 + rnd(90);
        align[i] = rnd(2) === 0 ? 0 : 1 + rnd(40);
    }
    return lane(c, 6, 4, () => {
        const at = c[0]++ << 2;
        for (let j = 0; j < 4; j++) {
            const i = (at + j) & (OPS - 1), k = slot[i];
            if (h[k] !== 0) {
                t.free(h[k]);
                h[k] = 0;
                alive[0]--;
                seen[4]++;
                continue;
            }
            const r = align[i] === 0 ? t.alloc(size[i]) : t.allocAligned(size[i], align[i]);
            if (r > 0) {
                h[k] = r;
                alive[0]++;
                seen[align[i] === 0 ? 0 : 1]++;
            } else if (r === -1) seen[2]++;
            else if (r === -2) seen[3]++;
        }
        if (t.liveBlocks === alive[0]) c[1]++;
    }, () => (Math.min(...seen) > 0 ? "" : "an outcome never happened: " + seen.join(",")));
}

/** The same through allocAligned, which has a carve method of its own. */
function alignedWornRange(M) {
    return wornLane(M, (t) => {
        const h = aged(t, t.alloc(48));
        t.free(h);
        const worn = t.maxBlocks === 3 && t.freeBlocks === 1;
        const g = t.allocAligned(48, 1);
        const taken = g > 0 && t.freeBlocks === 0 && (g & t._mask) !== (h & t._mask);
        t.free(g);
        return worn && taken && t.freeUnits === 48;
    });
}

/** row = the test row that reads the lane on Node; on d8 all of them belong to one row. */
export const LANES = [
    { row: "Z01", name: "alloc-exact", exits: ["alloc:exact", "free:none"], make: allocExact },
    { row: "Z01", name: "alloc-split", exits: ["alloc:split", "free:next"], make: allocSplit },
    { row: "Z01", name: "alloc-no-space", exits: ["alloc:no-space"], make: allocNoSpace },
    { row: "Z01", name: "alloc-no-class", exits: ["alloc:no-class"], make: allocNoClass },
    { row: "Z01", name: "alloc-walk-miss", exits: ["alloc:walk-miss"], make: allocWalkMiss },
    { row: "Z01", name: "free-prev", exits: ["free:none", "free:prev", "alloc:split", "alloc:exact"], make: freePrev },
    { row: "Z01", name: "free-both", exits: ["free:none", "free:both", "alloc:split", "alloc:exact"], make: freeBoth },
    { row: "Z01", name: "free-both-linked", exits: ["free:none", "free:both-linked"], make: freeBothLinked },
    { row: "Z01", name: "read-offset", exits: ["read:offsetOf"], make: readOffset },
    { row: "Z01", name: "read-size", exits: ["read:sizeOf"], make: readSize },
    { row: "Z01", name: "sublist-31", exits: ["alloc:split", "free:next"], make: sublist31 },
    { row: "Z01", name: "sublist-31-row", exits: ["alloc:split", "free:next"], make: sublist31Row },
    { row: "Z01", name: "big-length", exits: ["alloc:split", "alloc:exact", "free:none", "free:prev"],
        make: bigLength },
    { row: "Z01", name: "mix", exits: ["alloc:split", "alloc:no-space", "alloc:no-blocks", "free:none"], make: mix },
    { row: "Z03", name: "grow-last-free", exits: ["grow:last-free"], make: growLastFree },
    { row: "Z03", name: "grow-last-head", exits: ["grow:last-head"], make: growLastHead },
    { row: "Z03", name: "grow-last-behind", exits: ["grow:last-behind", "alloc:walk", "free:none"],
        make: growLastBehind },
    { row: "Z03", name: "grow-last-live", exits: ["grow:last-live", "alloc:exact", "free:prev"], make: growLastLive },
    { row: "Z03", name: "grow-same", exits: ["grow:same"], make: growSame },
    { row: "Z05", name: "aligned-no-gap", exits: ["aligned:no-gap", "free:next"], make: alignedNoGap },
    { row: "Z05", name: "aligned-exact", exits: ["aligned:exact", "free:none"], make: alignedExact },
    { row: "Z05", name: "aligned-gap-rest", exits: ["aligned:gap-rest", "free:both"], make: alignedGapRest },
    { row: "Z05", name: "aligned-gap-no-rest", exits: ["aligned:gap-no-rest", "free:prev"], make: alignedGapNoRest },
    { row: "Z05", name: "aligned-top", exits: ["aligned:top", "aligned:no-gap", "free:next"], make: alignedTop },
    { row: "Z05", name: "aligned-too-wide", exits: ["aligned:too-wide", "aligned:no-gap", "free:next"],
        make: alignedTooWide },
    { row: "Z05", name: "aligned-2p30", exits: ["aligned:too-wide", "aligned:no-gap", "free:next"], make: aligned2p30 },
    { row: "Z05", name: "aligned-no-space", exits: ["aligned:no-space"], make: alignedNoSpace },
    { row: "Z05", name: "aligned-full", exits: ["aligned:full"], make: alignedFull },
    { row: "Z06", name: "alloc-no-blocks", exits: ["alloc:no-blocks"], make: allocNoBlocks },
    { row: "Z06", name: "aligned-no-blocks", exits: ["aligned:no-blocks"], make: alignedNoBlocks },
    { row: "Z09", name: "alloc-walk", exits: ["alloc:walk", "alloc:exact"], make: allocWalk },
    { row: "Z09", name: "alloc-walk-split", exits: ["alloc:walk-split", "free:next"], make: allocWalkSplit },
    { row: "Z09", name: "alloc-walk-deep", exits: ["alloc:walk-deep", "alloc:walk"], make: allocWalkDeep },
    { row: "Z09", name: "alloc-walk-one", exits: ["alloc:walk-one"], make: allocWalkOne },
    { row: "Z09", name: "alloc-walk-middle", exits: ["alloc:walk-middle"], make: allocWalkMiddle },
    { row: "Z09", name: "read-is-live", exits: ["read:isLive"], make: readIsLive },
    { row: "Z09", name: "read-is-live-other", exits: ["read:isLive-negative", "read:isLive-no-number"],
        make: readIsLiveOther },
    { row: "Z10", name: "alloc-worn-range", exits: ["alloc:worn-range", "free:last-handle"], make: allocWornRange },
    { row: "Z10", name: "aligned-worn-range", exits: ["aligned:worn-range", "free:last-handle"],
        make: alignedWornRange },
    { row: "Z10", name: "free-last-handle", exits: ["free:last-handle", "free:next-worn"], make: freeLastHandle },
    { row: "Z10", name: "free-last-handle-side", exits: ["free:last-handle"], make: freeLastHandleSide },
    { row: "Z10", name: "reset-live", exits: ["reset:live"], make: resetLive },
    { row: "Z10", name: "reset-last-handle", exits: ["reset:last-handle", "reset:live"], make: resetLastHandle },
    { row: "Z10", name: "reset-length-0", exits: ["reset:length-0"], make: resetLength0 },
    { row: "Z09", name: "read-length", exits: ["read:length", "grow:last-free"], make: readLength },
    { row: "Z09", name: "read-used-units", exits: ["read:usedUnits", "alloc:split", "free:next"], make: readUsedUnits },
    { row: "Z09", name: "read-free-units", exits: ["read:freeUnits", "alloc:split", "free:next"], make: readFreeUnits },
    { row: "Z09", name: "read-live-blocks", exits: ["read:liveBlocks", "alloc:split", "free:next"],
        make: readLiveBlocks },
    { row: "Z09", name: "read-free-blocks", exits: ["read:freeBlocks", "alloc:exact", "free:none"],
        make: readFreeBlocks },
    { row: "Z09", name: "read-max-blocks", exits: ["read:maxBlocks", "alloc:split", "free:next"], make: readMaxBlocks },
];

/** The driver of every gate: one plain call per step. */
export function drive(step, n) {
    for (let i = 0; i < n; i++) step(i);
}
