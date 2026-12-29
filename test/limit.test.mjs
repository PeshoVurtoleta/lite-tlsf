// The block limit: the range of maxBlocks, the answer -2, the 2 L + 1 nodes, the limit that falls with worn-out nodes.
// Rows C02 C03 N01 .. N06 N08 N09 N10. Short lives are made with the HANDLE_BITS variant of the build under test.
// MIT (c) Zahary Shinikchiev <shinikchiev@yahoo.com>
import { test } from "node:test";
import { RangeAllocator, NO_BLOCKS } from "./lib/subject.mjs";
import { must, mustThrow, walk, snap, same, drain, rng, show } from "./lib/walk.mjs";
import { variant, handleBits, livesOf } from "./lib/make.mjs";

const TOP = 524287; // the largest maxBlocks

// L live blocks of 1 unit, at the offsets 1, 3, .. 2 L - 1, with a free unit before each. Needs maxBlocks >= 2 and
// L >= 2: the first free unit takes a second live block for a moment. Block i is placed by its alignment, 2 i - 1.
function holes(t, L, id) {
    const a = t.alloc(1);
    const b = t.alloc(1);
    must(a > 0 && b > 0, id, "the first two allocs gave " + show(a) + " and " + show(b) + ", want two handles");
    t.free(a);
    const live = [b];
    for (let i = 2; i <= L; i++) {
        const h = t.allocAligned(1, 2 * i - 1);
        must(h > 0, id, "allocAligned(1, " + (2 * i - 1) + ") gave " + show(h) + " with " + (i - 1) + " live blocks");
        const at = t.offsetOf(h);
        must(at === 2 * i - 1, id, "block " + i + " lies at " + at + ", want " + (2 * i - 1));
        live.push(h);
    }
    return live;
}

test("C02 maxBlocks runs from 1 to 524287", () => {
    for (const L of [1, TOP]) {
        let t = null;
        try {
            t = new RangeAllocator(8, L);
        } catch (e) {
            must(false, "C02", "maxBlocks " + L + " threw " + e.message);
        }
        must(t.maxBlocks === L, "C02", "maxBlocks " + L + " reads back as " + show(t.maxBlocks));
    }
    for (const L of [0, TOP + 1, 2 * TOP]) {
        mustThrow(() => new RangeAllocator(8, L), RangeError, "C02", "maxBlocks " + L);
    }
});

test("C03 L live blocks between L + 1 free ranges use all 2 L + 1 nodes", () => {
    let cases = 0;
    for (let L = 1; L <= 64; L++) {
        const length = 8 * L + 8;
        const t = new RangeAllocator(length, L);
        must(t.maxBlocks === L, "C03", "maxBlocks " + L + " reads back as " + show(t.maxBlocks));
        let live;
        if (L === 1) {
            // With one block the pool is empty before every alloc, so the block starts at 0: no free range can be
            // made in front of it, and calls reach 2 nodes of the 3.
            live = [t.alloc(1)];
            must(live[0] > 0, "C03", "alloc(1) of an empty pool gave " + show(live[0]));
        } else {
            live = holes(t, L, "C03");
            const w = walk(t, "C03");
            must(w.live === L && w.free === L + 1, "C03", "L " + L + ": " + w.live + " live, " + w.free + " free");
            must(t._spare === 0, "C03", "L " + L + ": " + w.spares + " nodes are still spare, want _spare 0");
            must(w.blocks === 2 * L + 1, "C03", "L " + L + ": " + w.blocks + " blocks, want " + (2 * L + 1));
        }
        walk(t, "C03");
        t.grow(length + 5);
        walk(t, "C03");
        must(t.freeUnits === length + 5 - L, "C03", "L " + L + ": freeUnits " + t.freeUnits + " after grow");
        for (const h of live) {
            t.free(h);
            walk(t, "C03");
        }
        must(t.liveBlocks === 0 && t.freeBlocks === 1 && t.freeUnits === length + 5, "C03",
            "L " + L + ": after all frees " + t.liveBlocks + " live, " + t.freeBlocks + " free ranges, " +
            t.freeUnits + " free units");
        cases++;
    }
    must(cases === 64, "C03", cases + " cases, want 64");
});

test("N01 no -2 while fewer than maxBlocks blocks live", () => {
    // The fullest state below the limit: L - 1 live blocks between L free ranges, two nodes spare.
    for (const L of [3, 4, 9]) {
        for (const call of ["alloc", "allocAligned"]) {
            const t = new RangeAllocator(8 * L + 8, L);
            holes(t, L - 1, "N01");
            walk(t, "N01");
            // Gap and rest: the tail starts at 2 L - 2, the block goes to 2 L - 1.
            const h = call === "alloc" ? t.alloc(2) : t.allocAligned(1, 2 * L - 1);
            must(h !== NO_BLOCKS, "N01", call + " gave -2 with " + (L - 1) + " live blocks, maxBlocks " + L);
            must(h > 0, "N01", call + " gave " + show(h) + " with room for it");
            walk(t, "N01");
        }
    }
    // Random calls of every kind. A fixed seed; the model holds the live handles only.
    const seed = 0x1a2b3c;
    const ops = rng(seed), arg = rng(seed ^ 0x55aa55);
    let belowLimit = 0, placed = 0, grows = 0, resets = 0;
    for (const L of [1, 2, 3, 5, 16]) {
        const t = new RangeAllocator(64, L);
        let live = [];
        for (let k = 0; k < 4000; k++) {
            const op = ops(100);
            if (op < 55) {
                const before = live.length;
                const h = op < 30 ? t.alloc(1 + arg(6)) : t.allocAligned(1 + arg(4), 1 + arg(9));
                if (before < L) {
                    belowLimit++;
                    must(h !== NO_BLOCKS, "N01", "-2 with " + before + " live blocks, maxBlocks " + L + ", seed " +
                        seed + ", L " + L + ", call " + k);
                }
                if (h > 0) { live.push(h); placed++; }
            } else if (op < 97) {
                if (live.length > 0) t.free(live.splice(arg(live.length), 1)[0]);
            } else if (op < 99) {
                t.grow(t.length + arg(8));
                grows++;
            } else {
                t.reset();
                live = [];
                resets++;
            }
        }
        walk(t, "N01");
    }
    must(belowLimit >= 5000 && placed >= 2000 && grows >= 100 && resets >= 50, "N01", "too few cases, seed " + seed +
        ": " + belowLimit + " below the limit, " + placed + " placed, " + grows + " grows, " + resets + " resets");
});

test("N02 -2 at maxBlocks live blocks changes nothing, also beside an exact fit", () => {
    for (const L of [2, 5, 40]) {
        const t = new RangeAllocator(8 * L + 8, L);
        holes(t, L, "N02");
        must(t.liveBlocks === L, "N02", t.liveBlocks + " live blocks, want " + L);
        const calls = [["alloc(1), exact fit", () => t.alloc(1)], ["alloc(3)", () => t.alloc(3)],
            ["allocAligned(1, 1), exact fit", () => t.allocAligned(1, 1)],
            ["allocAligned(1, 2), exact fit", () => t.allocAligned(1, 2)],
            ["allocAligned(2, 4)", () => t.allocAligned(2, 4)]];
        for (const [what, fn] of calls) {
            const before = snap(t);
            const got = fn();
            must(got === NO_BLOCKS, "N02", what + " at the limit " + L + " gave " + show(got) + ", want -2");
            same(t, before, "N02", what + " at the limit " + L);
        }
    }
});

test("N03 exactly maxBlocks blocks live, and one free makes room for one", () => {
    for (const L of [1, 2, 3, 100]) {
        const t = new RangeAllocator(1000, L);
        const { handles, end } = drain(t, 1);
        must(handles.length === L, "N03", "maxBlocks " + L + ": " + handles.length + " blocks were handed out");
        must(end === NO_BLOCKS, "N03", "maxBlocks " + L + ": the next alloc gave " + show(end) + ", want -2");
        t.free(handles[L >> 1]);
        const h = t.alloc(1);
        must(h > 0, "N03", "maxBlocks " + L + ": after one free alloc gave " + show(h));
        const next = t.alloc(1);
        must(next === NO_BLOCKS, "N03", "maxBlocks " + L + ": the second alloc after one free gave " + show(next));
    }
});

test("N04 grow works at maxBlocks live blocks, with the last block live and with it free", () => {
    for (const L of [2, 3, 8, 33]) {
        for (const tail of [0, 3]) {
            const length = 2 * L + tail;
            const what = "L " + L + ", last block " + (tail === 0 ? "live" : "free");
            const t = new RangeAllocator(length, L);
            const live = holes(t, L, "N04");
            walk(t, "N04");
            must(t.freeBlocks === L + (tail === 0 ? 0 : 1), "N04", what + ": " + t.freeBlocks + " free ranges");
            t.grow(length + 5);
            walk(t, "N04");
            must(t.length === length + 5 && t.freeUnits === L + tail + 5, "N04", what + ": after grow length " +
                t.length + ", freeUnits " + t.freeUnits);
            must(t.freeBlocks === L + 1, "N04", what + ": after grow " + t.freeBlocks + " free ranges");
            const full = t.alloc(1);
            must(full === NO_BLOCKS, "N04", what + ": alloc after grow gave " + show(full) + ", want -2");
            t.free(live[0]);
            const h = t.alloc(tail + 5);
            must(h > 0, "N04", what + ": alloc(" + (tail + 5) + ") after one free gave " + show(h));
            walk(t, "N04");
        }
    }
});

for (const way of ["alloc", "allocAligned"]) test("N05 the free numbers stay true at the limit, " + way, () => {
    const t = new RangeAllocator(100, 3), take = (n) => (way === "alloc" ? t.alloc(n) : t.allocAligned(n, 1));
    const a = take(10), b = take(20), c = take(30);
    must(a > 0 && b > 0 && c > 0, "N05", "three allocs gave " + show(a) + ", " + show(b) + ", " + show(c));
    const numbers = (free, ranges, at) => {
        const when = way + ", " + at;
        must(t.freeUnits === free, "N05", when + ": freeUnits " + t.freeUnits + ", want " + free);
        must(t.usedUnits === 100 - free, "N05", when + ": usedUnits " + t.usedUnits + ", want " + (100 - free));
        must(t.freeBlocks === ranges, "N05", when + ": freeBlocks " + t.freeBlocks + ", want " + ranges);
    };
    numbers(40, 1, "at the limit");
    const no = take(40);
    must(no === NO_BLOCKS, "N05", way + " of 40 units at the limit gave " + show(no) + ", want -2");
    numbers(40, 1, "after the refusal");
    t.free(b); // free ranges of 20 and of 40
    numbers(60, 2, "after one free");
    const big = take(40);
    must(big > 0, "N05", way + " of 40 units, all of the largest free range, gave " + show(big));
    numbers(20, 1, "at the limit again");
    t.free(a); // 0 .. 30 is one range now
    numbers(30, 1, "after the second free");
    const joined = take(30);
    must(joined > 0, "N05", way + " of 30 units, all of the largest free range, gave " + show(joined));
    numbers(0, 0, "full");
});

test("N06 maxBlocks falls with the free that wears a node out", async () => {
    const V = await variant([handleBits(6, 2)], "N06 short lives");
    const lives = livesOf(6, 2);
    must(lives === 7, "N06", lives + " lives per node, want 7");
    const t = new V.RangeAllocator(8, 2);
    // L - ceil(worn / 2) with one more node worn out after every 7 frees.
    const want = [2, 1, 1, 0];
    must(t.maxBlocks === want[0], "N06", "maxBlocks " + t.maxBlocks + " at the start, want 2");
    for (let k = 1; k <= 3 * lives; k++) {
        const h = t.alloc(1);
        must(h > 0, "N06", "alloc " + k + " of 21 gave " + show(h));
        t.free(h);
        const w = want[Math.floor(k / lives)];
        must(t.maxBlocks === w, "N06", "maxBlocks " + t.maxBlocks + " after " + k + " frees, want " + w);
    }
    const last = t.alloc(1);
    must(last === NO_BLOCKS, "N06", "alloc in the worn-out pool gave " + show(last) + ", want -2");
});

test("N08 short lives, random calls until worn out: never -2 below maxBlocks", async () => {
    const seed = 0x77c0de;
    let runs = 0, calls = 0, below = 0, byReset = 0, grows = 0;
    // [maxBlocks, HANDLE_BITS]: one and three lives per node.
    for (const [L, bits] of [[2, 4], [2, 5], [3, 4], [3, 5], [8, 6], [8, 7]]) {
        const V = await variant([handleBits(bits, L)], "N08 " + L + " " + bits);
        for (let round = 0; round < 40; round++) {
            const s = seed + 1000 * L + 100 * bits + round;
            const ops = rng(s), arg = rng(s ^ 0x5a5a5a);
            const t = new V.RangeAllocator(48, L);
            let live = [], dead = 0;
            const where = () => "seed " + s + " (L " + L + ", bits " + bits + "), call " + calls;
            for (let k = 0; k < 3000 && t.maxBlocks > 0; k++) {
                const op = ops(100);
                calls++;
                if (op < 50) {
                    const limit = L - Math.ceil(dead / 2);
                    const h = op < 30 ? t.alloc(1 + arg(5)) : t.allocAligned(1 + arg(3), 1 + arg(7));
                    if (live.length < limit) {
                        below++;
                        must(h !== NO_BLOCKS, "N08", "-2 with " + live.length + " live blocks, limit " + limit + ", " +
                            where());
                    }
                    if (h > 0) live.push(h);
                } else if (op < 96) {
                    if (live.length > 0) t.free(live.splice(arg(live.length), 1)[0]);
                } else if (op < 98) {
                    t.grow(t.length + arg(5));
                    grows++;
                } else {
                    if (live.length > 0) byReset++;
                    t.reset();
                    live = [];
                }
                dead = walk(t, "N08").dead; // checks _maxBlocks against the worn-out tags
                must(t.maxBlocks === L - Math.ceil(dead / 2), "N08", "maxBlocks " + t.maxBlocks + " with " + dead +
                    " worn-out nodes, " + where());
            }
            must(t.maxBlocks === 0, "N08", "not worn out after 3000 calls, maxBlocks " + t.maxBlocks + ", " + where());
            runs++;
        }
    }
    must(runs === 240 && below >= 2000 && byReset >= 100 && grows >= 100, "N08", "too few cases, seed " + seed +
        ": " + runs + " runs, " + calls + " calls, " + below + " below the limit, " + byReset + " resets, " + grows +
        " grows");
});

test("N09 at maxBlocks 524287 a node has 1023 handles", () => {
    const t = new RangeAllocator(8, TOP);
    // 2 L + 2 = 2^20 nodes, 20 bits of 30 for the node, so 2^10 - 1 handles each. L - ceil(worn / 2).
    const want = new Map([[1022, 524287], [1023, 524286], [2046, 524286], [3069, 524285]]);
    let seen = 0;
    for (let k = 1; k <= 3069; k++) {
        const h = t.alloc(1);
        must(h > 0, "N09", "alloc " + k + " gave " + show(h));
        t.free(h);
        if (want.has(k)) {
            must(t.maxBlocks === want.get(k), "N09", "maxBlocks " + t.maxBlocks + " after " + k + " frees, want " +
                want.get(k));
            seen++;
        }
    }
    must(seen === 4, "N09", seen + " of 4 points were looked at");
});

test("N10 the tables hold 24 x (2 L + 2) + 3432 bytes", () => {
    for (const L of [1, 2, 3, 64, 1000, TOP]) {
        const t = new RangeAllocator(8, L);
        const buffers = new Set();
        for (const k of Reflect.ownKeys(t)) {
            const v = t[k];
            if (ArrayBuffer.isView(v)) buffers.add(v.buffer);
            else if (v instanceof ArrayBuffer) buffers.add(v);
        }
        let bytes = 0;
        for (const b of buffers) bytes += b.byteLength;
        const want = 24 * (2 * L + 2) + 3432;
        must(bytes === want, "N10", "maxBlocks " + L + ": the tables hold " + bytes + " bytes, want " + want);
    }
});
