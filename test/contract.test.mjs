// The contract of the class: constructor and alloc() (C and A rows), handles (H), totals and fields (S), errors (E).
// Every number below comes from the rules, none from a run of the build.
// MIT (c) Zahary Shinikchiev <shinikchiev@yahoo.com>
import { test } from "node:test";
import { handleBits, variant } from "./lib/make.mjs";
import { MAX_LENGTH, RangeAllocator } from "./lib/subject.mjs";
import { BAD, FIELDS, MAX, drain, must, mustThrow, nodeOf, outcome, rng, same, show, snap, walk } from "./lib/walk.mjs";

const SEEDS = [1, 2, 3, 4];
const TABLES_OF_A_POOL = 8;

/** 1 .. 5000, then each class edge up to the largest size with its two neighbours, then the largest size itself. */
const SIZES = (() => {
    const s = new Set([MAX]);
    for (let n = 1; n <= 5000; n++) s.add(n);
    // From 32 on there are 32 classes per power of two 2^f, each 2^(f - 5) wide.
    for (let f = 5; f <= 29; f++) {
        for (let k = 32; k <= 64; k++) for (const d of [-1, 0, 1]) s.add(k * 2 ** (f - 5) + d);
    }
    return [...s].filter((n) => n >= 1 && n <= MAX).sort((a, b) => a - b);
})();

/** Calls fn with a counting Int32Array in the global scope; returns how many tables it made. */
function tablesMadeBy(fn) {
    const real = globalThis.Int32Array;
    let made = 0;
    try {
        globalThis.Int32Array = new Proxy(real, {
            construct(T, args, target) { made++; return Reflect.construct(T, args, target); },
        });
        fn();
    } finally {
        globalThis.Int32Array = real;
    }
    return made;
}

// --- constructor -------------------------------------------------------------------------------------------------

test("C01 a length that is not a whole number in range is a RangeError, a buffer too", () => {
    let cases = 0;
    for (const { name, value, zero } of BAD) {
        if (zero === true) continue;
        mustThrow(() => new RangeAllocator(value, 8), RangeError, "C01", "length " + name);
        cases++;
    }
    must(cases >= 25, "C01", "only " + cases + " bad lengths were tried");
    const t = new RangeAllocator(8, 8);
    must(t.length === 8, "C01", "a good length of 8 gave " + show(t.length));
});

test("C04 the largest length is 2^30 - 1, can be allocated whole, and 2^30 is refused", () => {
    const made = outcome(() => new RangeAllocator(MAX, 4));
    must(made.err === null, "C04", "length 2^30 - 1 threw " + made.err?.message);
    const t = made.value;
    must(t.length === MAX && t.freeUnits === MAX, "C04", "length " + t.length + " with " + t.freeUnits + " free");
    const h = t.alloc(MAX);
    must(h > 0 && t.sizeOf(h) === MAX && t.freeUnits === 0, "C04",
        "alloc(2^30 - 1) returned " + h + " and left " + t.freeUnits + " units free");
    mustThrow(() => new RangeAllocator(2 ** 30, 4), RangeError, "C04", "length 2^30");
});

test("C05 a refused constructor call has made no table", () => {
    const bad = [[NaN, 64], [0.5, 64], [-1, 64], [2 ** 30, 64], [64, NaN], [64, 0], [64, 524288], [64, 1.5]];
    for (const [length, maxBlocks] of bad) {
        const what = "new(" + length + ", " + maxBlocks + ")";
        const made = tablesMadeBy(() => mustThrow(() => new RangeAllocator(length, maxBlocks), RangeError, "C05",
            what));
        must(made === 0, "C05", what + " was refused after " + made + " tables were made");
    }
    const seen = tablesMadeBy(() => new RangeAllocator(64, 8));
    must(seen > 0, "C05", "no table was seen in a good call, so the count proves nothing");
});

test("C07 length 0 and -0 are accepted and stored as 0", () => {
    for (const length of [0, -0]) {
        const what = "new(" + show(length) + ", 4)";
        const { value: t, err } = outcome(() => new RangeAllocator(length, 4));
        must(err === null, "C07", what + " threw " + err?.message);
        must(Object.is(t.length, 0), "C07", what + " has length " + show(t.length) + ", want 0");
        must(Object.is(t.freeUnits, 0), "C07", what + " has freeUnits " + show(t.freeUnits) + ", want 0");
        must(t.freeBlocks === 0, "C07", what + " has " + t.freeBlocks + " free blocks, want 0");
    }
});

test("C08 the constructor declares two parameters and never reads a third argument", () => {
    let trapped = 0;
    const third = new Proxy({ retire: true, fifo: true }, new Proxy({}, {
        get: (unused, trap) => (...args) => { trapped++; return Reflect[trap](...args); },
    }));
    const t = new RangeAllocator(64, 4, third);
    t.free(t.alloc(8));
    t.reset();
    must(trapped === 0, "C08", "the third argument was looked at " + trapped + " times");
    must(RangeAllocator.length === 2, "C08", "the constructor declares " + RangeAllocator.length + " parameters");
});

test("C09 the constructor makes 8 tables, every other call none", () => {
    let t;
    const first = tablesMadeBy(() => { t = new RangeAllocator(256, 8); });
    must(first === TABLES_OF_A_POOL, "C09", "the constructor made " + first + " tables, want 8");
    let h;
    const calls = [
        ["alloc", () => { h = t.alloc(16); }],
        ["allocAligned", () => { t.allocAligned(16, 64); }],
        ["offsetOf", () => t.offsetOf(h)],
        ["sizeOf", () => t.sizeOf(h)],
        ["isLive", () => t.isLive(h)],
        ["free", () => t.free(h)],
        ["a refused alloc", () => t.alloc(1000)],
        ["grow", () => t.grow(512)],
        ["reset", () => t.reset()],
        ["the getters", () => [t.length, t.usedUnits, t.freeUnits, t.liveBlocks, t.freeBlocks, t.maxBlocks]],
    ];
    for (const [name, call] of calls) {
        const made = tablesMadeBy(call);
        must(made === 0, "C09", name + " made " + made + " tables, want 0");
    }
});

test("C10 a reset() of a subclass does not run during construction", () => {
    let runs = 0;
    class Sub extends RangeAllocator {
        reset() { runs++; super.reset(); }
    }
    const t = new Sub(64, 4);
    must(runs === 0, "C10", "reset() of the subclass ran " + runs + " times during construction");
    t.reset();
    must(runs === 1, "C10", "reset() of the subclass ran " + runs + " times after one call");
});

// --- alloc -------------------------------------------------------------------------------------------------------

test("A01 every unit of every length 1 .. 130 can be allocated and freed", () => {
    let freed = 0;
    for (let length = 1; length <= 130; length++) {
        const t = new RangeAllocator(length, length);
        const { handles } = drain(t, 1);
        const places = new Set(handles.map((h) => t.offsetOf(h)));
        must(handles.length === length && places.size === length && Math.min(...places) === 0 &&
            Math.max(...places) === length - 1, "A01",
        length + " units took " + handles.length + " blocks on " + places.size + " places");
        for (const h of handles) {
            const { err } = outcome(() => t.free(h));
            if (err !== null && !(err instanceof RangeError)) throw err; // a crash is not a finding
            must(err === null, "A01", length + " units: free of a live block threw " + err?.message);
            freed++;
        }
        must(t.liveBlocks === 0 && t.freeUnits === length && walk(t).blocks === 1, "A01",
            length + " units are not one free block after all were freed");
    }
    must(freed === 130 * 131 / 2, "A01", "freed " + freed + " blocks, want " + 130 * 131 / 2);
});

test("A02 a block has exactly the size asked for", () => {
    for (const n of SIZES) {
        const length = n === MAX ? MAX : n + 1; // one unit over: the smallest rest there is
        const rest = length - n;
        for (const call of ["alloc(" + n + ")", "allocAligned(" + n + ", 1)"]) {
            const t = new RangeAllocator(length, 4), h = call.startsWith("alloc(") ? t.alloc(n) : t.allocAligned(n, 1);
            must(h > 0, "A02", call + " from " + length + " units returned " + h);
            must(t.sizeOf(h) === n && t.freeUnits === rest && t.freeBlocks === rest, "A02", call + " from " + length +
                " took " + t.sizeOf(h) + " units and left " + t.freeUnits + " in " + t.freeBlocks + " free blocks");
        }
    }
});

test("A03 an empty pool gives its whole length to one request, again after a free", () => {
    for (const n of SIZES) {
        const t = new RangeAllocator(n, 3);
        const calls = [["alloc", () => t.alloc(n)], ["allocAligned(.., 1)", () => t.allocAligned(n, 1)],
            ["allocAligned(.., 64)", () => t.allocAligned(n, 64)],
            ["allocAligned(.., 2^30 - 1)", () => t.allocAligned(n, MAX)], ["alloc", () => t.alloc(n)]];
        for (const [name, call] of calls) {
            const h = call();
            must(h > 0, "A03", name + " of all " + n + " units of an empty pool returned " + h);
            must(t.offsetOf(h) === 0 && t.sizeOf(h) === n && t.freeUnits === 0 && t.freeBlocks === 0, "A03",
                name + " of all " + n + " units: offset " + t.offsetOf(h) + ", size " + t.sizeOf(h));
            t.free(h);
        }
        walk(t, "A03"); // one free block of n units: it has to be in the list of its class
    }
});

test("A04 -1 from alloc means no free block is 1/32 or more larger than the request", () => {
    // One free block of each given size: it is at least 33/32 of the request, so the request must succeed.
    let cases = 0;
    for (const n of [1, 31, 32, 63, 64, 500, 512, 1000, 1024, 5000, 32768, 1000000, 2 ** 25, 2 ** 29]) {
        const least = Math.ceil(n * 33 / 32);
        for (const s of [least, least + 1, 2 * n, 3 * n, 5 * n, 40 * n, 1100 * n, MAX]) {
            if (s < least || s > MAX) continue;
            const h = new RangeAllocator(s, 4).alloc(n);
            must(h > 0, "A04", "alloc(" + n + ") returned " + h + " beside one free block of " + s + " units");
            cases++;
        }
    }
    must(cases >= 80, "A04", "only " + cases + " single-block cases ran");

    let refusals = 0;
    for (const seed of SEEDS) {
        const r = rng(seed), t = new RangeAllocator(60000, 4000), live = [];
        for (let i = 0; i < 6000; i++) {
            if (r() < 0.55) {
                const n = 1 + r(r() < 0.5 ? 60 : 9000), h = t.alloc(n);
                if (h > 0) { live.push(h); continue; }
                must(h === -1, "A04", "seed " + seed + ": alloc(" + n + ") answered " + h);
                refusals++;
                const big = walk(t).largest;
                must(big < n * 33 / 32, "A04",
                    "seed " + seed + ": -1 for size " + n + " with a free block of " + big + " units");
            } else if (live.length > 0) {
                const k = r(live.length);
                t.free(live[k]);
                live[k] = live[live.length - 1];
                live.pop();
            }
        }
    }
    must(refusals > 500, "A04", "only " + refusals + " refusals in the random part");
});

test("A10 -1 from alloc means no free block fits", () => {
    // Two free blocks of one class (128 .. 131), the head of the list the one that is too small.
    const s = new RangeAllocator(300, 12), pair = [];
    for (const n of [131, 128]) { pair.push(s.alloc(n)); s.alloc(1); }
    s.alloc(walk(s).largest);
    for (const h of pair) s.free(h);
    const got = s.alloc(130);
    must(got > 0, "A10", "alloc(130) returned " + got + " beside free blocks of 128 and 131 units");

    // Twelve free blocks in two classes (1024 .. 1055 and 1056 .. 1087), in random list order.
    const seed = 1010, r = rng(seed);
    let refusals = 0, served = 0;
    for (let round = 0; round < 200; round++) {
        const t = new RangeAllocator(16000, 40), h = [];
        for (let i = 0; i < 12; i++) { h.push(t.alloc(1024 + r(64))); t.alloc(1); }
        t.alloc(walk(t).largest);
        while (h.length > 0) t.free(h.splice(r(h.length), 1)[0]);
        for (let i = 0; i < 16; i++) {
            const n = 1024 + r(64), big = walk(t).largest, x = t.alloc(n);
            must(x > 0 || (x === -1 && big < n), "A10", "seed " + seed + " round " + round + ": alloc(" + n +
                ") answered " + x + " with a free block of " + big + " units");
            if (x > 0) {
                served++;
                must(t.sizeOf(x) === n, "A10", "a block of " + t.sizeOf(x) + " units for " + n);
            } else {
                refusals++;
            }
        }
    }
    must(refusals > 500 && served > 500, "A10", "seed " + seed + ": " + served + " served, " + refusals + " refused");
});

/** A pool whose only free blocks are those of `sizes`, freed in that order: the last one heads its list. */
function holes(sizes) {
    const length = sizes.reduce((sum, n) => sum + n + 1, 0);
    const t = new RangeAllocator(length, 2 * sizes.length + 2), h = [];
    for (const n of sizes) { h.push(t.alloc(n)); t.alloc(1); }
    for (const x of h) t.free(x);
    return { t, nodes: h.map((x) => nodeOf(t, x)) };
}

test("A22 a fit that is 1, 2, 9 and 1,000 ranges deep in its class is found", () => {
    // 1024 .. 1055 are one class: the block of 1055 fits a request of 1050, those of 1024 do not.
    for (const depth of [1, 2, 9, 1000]) {
        const { t, nodes } = holes([1055, ...new Array(depth - 1).fill(1024)]);
        let at = t._heads[classOfHead(t)], k = 1;
        for (; at !== 0 && at !== nodes[0] && k <= depth; at = t._fnext[at]) k++;
        must(at === nodes[0] && k === depth, "A22", "set-up: the fit is not " + depth + " deep but " + k);
        const h = t.alloc(1050);
        must(h > 0, "A22", "alloc(1050) returned " + h + " with the only fit " + depth + " deep in its class");
        must(t.offsetOf(h) === 0, "A22", "depth " + depth + ": place " + t.offsetOf(h) + ", want 0, the only fit");
    }
});

/** The one list that is not empty. */
function classOfHead(t) {
    const used = [];
    for (let i = 0; i < t._heads.length; i++) if (t._heads[i] !== 0) used.push(i);
    must(used.length === 1, "A22", "set-up: " + used.length + " lists are in use, want 1");
    return used[0];
}

test("A17 free a block and ask for the same size next: never -1", () => {
    // 1040 and 1030 are one class and there is no other free block.
    const d = new RangeAllocator(1040 + 1030 + 2, 16);
    const big = d.alloc(1040);
    d.alloc(1);
    const less = d.alloc(1030);
    d.alloc(1);
    d.free(less);
    d.free(big);
    const x = d.alloc(1040);
    must(x > 0 || x === -2, "A17", "alloc(1040) right after a block of 1040 was freed returned " + x);

    let trials = 0;
    for (const seed of SEEDS) {
        const r = rng(seed), t = new RangeAllocator(20000, 4000), live = [];
        for (let i = 0; i < 1500; i++) {
            for (let h; (h = t.alloc(1 + r(400))) > 0;) live.push(h);
            const k = r(live.length), n = t.sizeOf(live[k]);
            t.free(live[k]);
            live[k] = t.alloc(n);
            trials++;
            must(live[k] > 0 || live[k] === -2, "A17", "seed " + seed + " step " + i + ": alloc(" + n +
                ") right after a block of " + n + " was freed returned " + live[k]);
            if (live[k] === -2) { live[k] = live[live.length - 1]; live.pop(); continue; }
            const j = r(live.length);
            t.free(live[j]);
            live[j] = live[live.length - 1];
            live.pop();
        }
    }
    must(trials === 6000, "A17", trials + " trials, want 6000");
});

const NODE_TABLES = ["_off", "_prev", "_next", "_fprev", "_fnext", "_tag"];

/**
 * Runs call() with every node table and the list heads wrapped. Returns { value, nodes, lists }: the indices read in
 * the node tables, and the indices of the list heads that were read and held a node.
 */
function reads(t, call) {
    const real = new Map(), nodes = new Set(), lists = new Set();
    const wrap = (name, seen) => {
        real.set(name, t[name]);
        t[name] = new Proxy(t[name], {
            get(target, key) {
                const v = Reflect.get(target, key);
                if (typeof key === "string" && /^\d+$/.test(key)) seen(Number(key), v);
                return v;
            },
        });
    };
    for (const name of NODE_TABLES) wrap(name, (i) => nodes.add(i));
    wrap("_heads", (i, v) => { if (v !== 0) lists.add(i); });
    try {
        return { value: call(), nodes, lists };
    } finally {
        for (const [name, table] of real) t[name] = table;
    }
}

test("A15 a refusal looks only at blocks of its own class, at none if that class is empty", () => {
    // Request 1050 has the class of 1024 .. 1055. 992 .. 1023 is the class below it, 500 one further down.
    // The free units are more than 1050, so the refusal cannot come from the count of them.
    for (const [own, others] of [[[1024, 1030, 1040], [1000, 1010, 500]], [[], [1000, 1010, 500]]]) {
        const what = own.length + " blocks in the own class";
        const { t, nodes } = holes([...own, ...others]);
        const mine = nodes.slice(0, own.length), foreign = nodes.slice(own.length);
        must(t.freeUnits >= 1050 && t.liveBlocks < t.maxBlocks, "A15", "set-up of " + what + " is wrong");
        const r = reads(t, () => t.alloc(1050));
        must(r.value === -1, "A15", what + ": alloc(1050) returned " + r.value + ", want -1");
        const looked = foreign.filter((n) => r.nodes.has(n));
        must(looked.length === 0, "A15", what + ": the refusal read blocks of other classes, nodes " + looked);
        // Exactly the lists of the own class may be read with a node in it.
        const allowed = own.length === 0 ? 0 : 1;
        must(r.lists.size <= allowed, "A15", what + ": the refusal read the heads of lists " + [...r.lists]);
        must(mine.every((n) => r.nodes.has(n)), "A15",
            what + ": not every block of the own class was seen to be read, so the count proves nothing");
    }
});

test("A06 alloc: every bad size is a RangeError, runs no valueOf() and changes nothing", () => {
    const some = new RangeAllocator(4096, 16);
    some.alloc(10);
    const full = new RangeAllocator(4096, 2); // at its limit: the argument is still looked at first
    full.alloc(10);
    full.alloc(10);
    for (const [pool, t] of [["a pool", some], ["a full pool", full]]) {
        const before = snap(t);
        for (const { name, value } of BAD) {
            const what = "alloc(" + name + ") on " + pool;
            mustThrow(() => t.alloc(value), RangeError, "A06", what);
            same(t, before, "A06", what);
        }
    }
});

test("A09 alloc without room returns -1 and changes nothing", () => {
    const empty = new RangeAllocator(5, 4);
    const holed = holes([131, 128]).t; // 259 units free in two blocks
    const whole = new RangeAllocator(1000, 4);
    whole.alloc(1000);
    // 128 .. 131 are one class: here the refused request has blocks at the head of its own list, all too small.
    const near = holes([128, 128]).t, one = holes([128]).t;
    const cases = [[empty, 6], [empty, MAX], [holed, 132], [holed, 200], [holed, 259], [holed, 260], [whole, 1],
        [near, 130], [one, 130]];
    for (const [t, n] of cases) {
        const what = "alloc(" + n + ") with " + t.freeUnits + " units free";
        const before = snap(t);
        const got = t.alloc(n);
        must(got === -1, "A09", what + " returned " + got + ", want -1");
        same(t, before, "A09", what);
    }
});

test("A12 two pools and the same calls give the same places", () => {
    const run = (t) => {
        const r = rng(77), live = [], out = [];
        for (let i = 0; i < 4000; i++) {
            if (r() < 0.55) {
                const h = t.alloc(1 + r(200));
                out.push(h > 0 ? t.offsetOf(h) : h);
                if (h > 0) live.push(h);
            } else if (live.length > 0) {
                t.free(live.splice(r(live.length), 1)[0]);
            }
        }
        return out;
    };
    const a = run(new RangeAllocator(20000, 900)), b = run(new RangeAllocator(20000, 900));
    must(a.length > 1000 && a.length === b.length, "A12", a.length + " and " + b.length + " allocations");
    const at = a.findIndex((place, i) => place !== b[i]);
    must(at === -1, "A12", "seed 77: the same calls gave another place at allocation " + at);
});

// --- every numeric argument ---------------------------------------------------------------------------------------

test("A20 NaN, 0, 2^30, 2^31, 2^32 and 2^32 + 16 are refused in every numeric argument", () => {
    // The values that 32-bit arithmetic would turn into another number: 2^32 into 0, 2^32 + 16 into 16.
    const values = [NaN, 0, 2 ** 30, 2 ** 31, 2 ** 32, 2 ** 32 + 16];
    for (const v of values) {
        if (v !== 0) mustThrow(() => new RangeAllocator(v, 8), RangeError, "A20", "new(" + v + ", 8)");
        mustThrow(() => new RangeAllocator(64, v), RangeError, "A20", "new(64, " + v + ")");
    }
    must(outcome(() => new RangeAllocator(0, 8)).err === null, "A20", "new(0, 8) was refused, 0 is a length");

    const t = new RangeAllocator(64, 8);
    t.alloc(4);
    const small = new RangeAllocator(8, 8); // shorter than 16, so a wrapped newLength would be taken
    small.alloc(4);
    for (const v of values) {
        const calls = [
            [t, "alloc(" + v + ")", () => t.alloc(v)],
            [t, "allocAligned(" + v + ", 4)", () => t.allocAligned(v, 4)],
            [t, "allocAligned(4, " + v + ")", () => t.allocAligned(4, v)],
            [t, "free(" + v + ")", () => t.free(v)],
            [t, "offsetOf(" + v + ")", () => t.offsetOf(v)],
            [t, "sizeOf(" + v + ")", () => t.sizeOf(v)],
            [small, "grow(" + v + ") at length 8", () => small.grow(v)], // 0 is below the length here
        ];
        for (const [pool, what, call] of calls) {
            const before = snap(pool);
            mustThrow(call, RangeError, "A20", what);
            same(pool, before, "A20", what);
        }
        const before = snap(t);
        const live = t.isLive(v);
        must(live === false, "A20", "isLive(" + v + ") is " + show(live) + ", want false");
        same(t, before, "A20", "isLive(" + v + ")");
    }
    const zero = new RangeAllocator(0, 8), before = snap(zero);
    const { err } = outcome(() => zero.grow(0));
    must(err === null, "A20", "grow(0) at length 0 threw " + err?.message);
    same(zero, before, "A20", "grow(0) at length 0");
});

// --- handles, totals, fields, errors ---

/** The three methods that take a handle and throw for one that is not live. */
const hseUses = [["free", (t, h) => t.free(h)], ["offsetOf", (t, h) => t.offsetOf(h)],
    ["sizeOf", (t, h) => t.sizeOf(h)]];
const hseGetters = ["length", "usedUnits", "freeUnits", "liveBlocks", "freeBlocks", "maxBlocks"];

/** Every handle method refuses h with a RangeError and changes nothing. */
function hseRefused(t, h, id, what) {
    const before = snap(t);
    for (const [name, use] of hseUses) {
        mustThrow(() => use(t, h), RangeError, id, name + " with " + what);
        same(t, before, id, name + " with " + what);
    }
}

/** A class whose handles have `bits` bits, for instances up to maxBlocks. */
async function hseShort(bits, maxBlocks) {
    return (await variant([handleBits(bits, maxBlocks)], "short-" + bits)).RangeAllocator;
}

/** Pairs of alloc(size) and free until alloc refuses: { handles, end }. Stops after `cap` pairs. */
function hsePairs(t, size, cap, id) {
    const handles = [];
    for (let k = 0; k < cap; k++) {
        const h = t.alloc(size);
        if (!(h > 0)) return { handles, end: h };
        handles.push(h);
        t.free(h);
    }
    must(false, id, "the pool never wears out: " + cap + " pairs of alloc(" + size + ") and free");
}

test("H01 a handle is a whole number 1 .. 2^30 - 1, unique among live blocks", () => {
    const good = (h, what) => must(Number.isInteger(h) && h > 0 && h <= MAX, "H01",
        "handle " + h + " " + what + ", want a whole number 1 .. 2^30 - 1");
    for (const L of [1, 2, 3, 31, 32, 1000]) {
        const t = new RangeAllocator(5000, L);
        for (let round = 0; round < 3; round++) {
            const { handles } = drain(t, 1 + round);
            must(handles.length === L, "H01", handles.length + " blocks with maxBlocks " + L);
            for (const h of handles) good(h, "with maxBlocks " + L);
            must(new Set(handles).size === handles.length, "H01", "two live blocks share a handle, maxBlocks " + L);
            for (const h of handles) t.free(h);
        }
    }
    const mixed = new RangeAllocator(5000, 32);
    for (let i = 0; i < 32; i++) good(mixed.allocAligned(1 + i, 1 + i % 3), "of allocAligned, block " + i);
    // The largest table: 1023 lives per node, so the highest generation is reached on one node.
    const big = new RangeAllocator(100, 524287);
    for (let i = 0; i < 1100; i++) {
        const h = big.alloc(1);
        good(h, "at maxBlocks 524287, pair " + i);
        big.free(h);
    }
});

test("H02 a freed handle is refused by free, offsetOf, sizeOf", () => {
    // A freed handle whose node carries the free range, and one whose node went back to the spare list.
    const t = new RangeAllocator(100, 8);
    const a = t.alloc(10);
    const b = t.alloc(10);
    const c = t.alloc(10);
    t.alloc(5);
    const gives = t.free(a);
    must(gives === undefined, "H02", "free returned " + show(gives) + ", want nothing");
    hseRefused(t, a, "H02", "a freed handle");
    t.free(c);
    hseRefused(t, c, "H02", "a freed handle between live blocks");
    t.free(b);
    hseRefused(t, b, "H02", "a freed handle that was joined on both sides");
    for (const h of [a, b, c]) hseRefused(t, h, "H02", "a freed handle, later");
});

test("H08 a freed handle is refused after its place is in use again", () => {
    for (const size of [10, 4]) {
        const t = new RangeAllocator(100, 8);
        const h = t.alloc(10);
        t.alloc(5);
        t.free(h);
        const again = t.alloc(size);
        must(t.offsetOf(again) === 0, "H08", "set-up: the place was not used again");
        hseRefused(t, h, "H08", "a freed handle whose place is in use again, size " + size);
    }
    // Many turns of the same place: no old handle comes back.
    const u = new RangeAllocator(10, 4);
    const old = [];
    for (let i = 0; i < 50; i++) {
        const h = u.alloc(10);
        must(h > 0, "H08", "alloc refused with " + h);
        for (const x of old) hseRefused(u, x, "H08", "old handle " + x + " after " + i + " turns");
        u.free(h);
        old.push(h);
    }
});

test("H03 reset() leaves one free block and refuses every handle", () => {
    const t = new RangeAllocator(100, 8);
    const hs = [t.alloc(10), t.alloc(20), t.alloc(30)];
    t.free(hs[1]);
    const gives = t.reset();
    must(gives === undefined, "H03", "reset returned " + show(gives) + ", want nothing");
    for (const h of hs) hseRefused(t, h, "H03", "a handle from before reset()");
    must(t.liveBlocks === 0 && t.freeBlocks === 1 && t.freeUnits === 100, "H03", "after reset(): " +
        t.liveBlocks + " live, " + t.freeBlocks + " free blocks, " + t.freeUnits + " free units, want 0, 1, 100");
    const r = walk(t, "H03");
    must(r.blocks === 1 && r.largest === 100, "H03", "reset() left " + r.blocks + " blocks, want one of 100 units");
    const big = new RangeAllocator(MAX, 8); // the last 32 lists hold ranges of 2^29 units and more
    big.alloc(2 ** 28);
    big.reset();
    walk(big, "H03");
});

test("H07 a handle from before reset() is refused after its place is in use again", () => {
    const t = new RangeAllocator(100, 8);
    const hs = [t.alloc(10), t.alloc(20), t.alloc(30)];
    for (let round = 0; round < 3; round++) {
        t.reset();
        const again = [t.alloc(10), t.alloc(20), t.alloc(30)];
        must(again.every((h) => h > 0), "H07", "alloc after reset() refused");
        for (const h of hs) hseRefused(t, h, "H07", "a handle from before reset(), its place in use again");
        for (const h of again) must(t.sizeOf(h) > 0, "H07", "a new handle was refused");
        hs.push(...again);
    }
});

test("H04 a value that is not a live handle is refused, and no valueOf() runs", () => {
    const t = new RangeAllocator(1000, 16);
    const h = t.alloc(10);
    let ran = 0;
    const own = { valueOf() { ran++; return h; } }; // toString() of a bad value is row E01
    const forged = [["0", 0], ["-0", -0], ["-1", -1], ["-2", -2], ["h + 0.5", h + 0.5], ["h + 2^32", h + 2 ** 32],
        ["h - 2^32", h - 2 ** 32], ["~h", ~h], ["-h", -h], ["h + 1", h + 1], ["the next generation", h + (1 << t._ib)],
        ["a string of h", String(h)], ["[h]", [h]], ["h as BigInt", BigInt(h)], ["an object with valueOf", own],
        ["a Number object of h", new Number(h)]];
    for (const [what, v] of [...forged, ...BAD.map((b) => [b.name, b.value])]) {
        hseRefused(t, v, "H04", what);
        must(ran === 0, "H04", what + ": a method ran valueOf() of its argument");
    }
    let pass = 0;
    for (let v = 0; v < 1 << 16; v++) if (outcome(() => t.sizeOf(v)).err === null) pass++;
    must(pass === 1, "H04", pass + " of the first 65536 numbers are accepted as a handle, want 1");
});

test("H09 isLive() is true for live handles, false for everything else, and never throws", () => {
    const t = new RangeAllocator(100, 8);
    const ask = (v, want, what) => {
        const { value, err } = outcome(() => t.isLive(v));
        must(err === null, "H09", "isLive(" + what + ") threw " + err?.message);
        must(value === want, "H09", "isLive(" + what + ") is " + show(value) + ", want " + want);
    };
    const a = t.alloc(10);
    const b = t.alloc(10);
    ask(a, true, "a live handle");
    ask(b, true, "a second live handle");
    t.free(a);
    ask(a, false, "a freed handle");
    ask(b, true, "a live handle beside a freed one");
    const again = t.alloc(10);
    ask(a, false, "a freed handle whose place is in use again");
    ask(again, true, "the new handle");
    for (const [what, v] of [["0", 0], ["-1", -1], ["-2", -2], ["h + 0.5", b + 0.5], ["h + 2^32", b + 2 ** 32],
        ["a string of h", String(b)], ["h as BigInt", BigInt(b)], ["a Number object of h", new Number(b)],
        ...BAD.map((x) => [x.name, x.value])]) ask(v, false, what);
    t.reset();
    for (const h of [a, b, again]) ask(h, false, "a handle from before reset()");
});

test("H05 lives run out: (2 L - 1) x 7 handles, all different, then -2 for ever", async () => {
    // L = 2, 6 handle bits: ib = 3, so 7 lives per node. Three worn-out nodes bring maxBlocks to 0: 3 x 7 = 21.
    const Short = await hseShort(6, 2);
    // 8 is the whole length: an exact fit on the node that carries the range, in both methods that carve
    for (const [size, name, take] of [[1, "alloc(1)", (t) => t.alloc(1)], [8, "alloc(8)", (t) => t.alloc(8)],
        [8, "allocAligned(8, 1)", (t) => t.allocAligned(8, 1)]]) {
        const t = new Short(8, 2);
        const old = [];
        for (let k = 0; k < 200; k++) {
            const h = take(t);
            if (h === -2) break;
            must(h > 0, "H05", name + " returned " + h + " after " + old.length + " handles");
            must(!old.includes(h), "H05", "handle " + h + " was given out twice");
            const { err } = outcome(() => t.free(h));
            must(err === null, "H05", "handle " + h + " was given out and then refused: " + err?.message);
            old.push(h);
            for (const x of old) must(!t.isLive(x), "H05", "old handle " + x + " is accepted again");
            walk(t, "H05");
        }
        must(old.length === 21, "H05", name + " gave " + old.length + " handles, want 21");
        for (const x of old) hseRefused(t, x, "H05", "an ended handle of a worn-out pool");
        const before = snap(t);
        for (let k = 0; k < 20; k++) {
            for (const got of [t.alloc(1), t.alloc(8), t.allocAligned(1, 2)]) {
                must(got === -2, "H05", "a worn-out pool returned " + got + ", want -2");
            }
        }
        same(t, before, "H05", "a refusal of a worn-out pool");
    }
    // reset() ends a handle as free() does: one life of that node, none of any other.
    const t = new Short(8, 2);
    const seen = new Set();
    for (let k = 0; k < 200; k++) {
        const h = t.alloc(1);
        if (h === -2) break;
        must(h > 0 && !seen.has(h), "H05", "alloc(1) before reset " + (k + 1) + " returned " + show(h));
        seen.add(h);
        t.reset();
        walk(t, "H05");
    }
    must(seen.size === 21, "H05", "pairs of alloc(1) and reset() gave " + seen.size + " handles, want 21");
});

test("H05 a worn-out node behind the head of its list carries no block after an exact fit", async () => {
    const t = new (await hseShort(5, 4))(131, 4); // one life per node: every free wears one out
    const a = t.alloc(65);
    t.alloc(1);
    const b = t.alloc(64);
    t.alloc(1);
    t.free(a);
    t.free(b); // one list: the range of 64, behind it the one of 65 on its worn-out node
    must(t.maxBlocks === 3 && t.freeBlocks === 2, "H05", "set-up: maxBlocks " + t.maxBlocks + ", " + t.freeBlocks +
        " free ranges");
    const h = t.alloc(65);
    must(h > 0 && t.offsetOf(h) === 0 && t.sizeOf(h) === 65, "H05", "alloc(65) returned " + h);
    walk(t, "H05");
});

test("H11 a freed handle is never live again, 40,000 pairs", () => {
    // 2 x 32767 + 2 nodes: ib = 16, 16383 lives. Two nodes wear out within 40000 pairs.
    const t = new RangeAllocator(1000, 32767);
    const first = t.alloc(10);
    t.free(first);
    for (let i = 1; i <= 40000; i++) {
        const h = t.alloc(10);
        must(h > 0, "H11", "alloc refused with " + h + " after " + i + " pairs");
        must(h !== first, "H11", "the first freed handle is live again after " + i + " pairs of alloc and free");
        t.free(h);
    }
    hseRefused(t, first, "H11", "the first freed handle");
    must(t.maxBlocks === 32766, "H11", "maxBlocks is " + t.maxBlocks + " after 40000 pairs, want 32766");
});

test("H13 a worn-out pool still answers -2 after reset()", async () => {
    const Short = await hseShort(6, 2);
    const t = new Short(8, 2);
    const { end } = hsePairs(t, 1, 200, "H13");
    must(end === -2, "H13", "set-up: the pool stopped with " + end);
    for (let round = 0; round < 2; round++) {
        t.reset();
        for (const [call, fn] of [["alloc(1)", () => t.alloc(1)], ["alloc(8)", () => t.alloc(8)],
            ["allocAligned(1, 2)", () => t.allocAligned(1, 2)]]) {
            const got = fn();
            must(got === -2, "H13", "after reset() a worn-out pool returned " + got + " for " + call + ", want -2");
        }
        must(t.maxBlocks === 0 && t.freeUnits === 8, "H13", "after reset(): maxBlocks " + t.maxBlocks +
            ", freeUnits " + t.freeUnits + ", want 0 and 8");
    }
});

test("H14 a handle that is not live gives a RangeError in every method that takes one", () => {
    const t = new RangeAllocator(100, 16);
    const freed = t.alloc(10);
    t.free(freed);
    const old = t.alloc(10);
    t.reset();
    const again = t.alloc(10);
    const gone = t.alloc(20);
    t.free(gone);
    for (const [what, h] of [["a freed handle", gone], ["a handle whose place is in use again", freed],
        ["a handle from before reset()", old], ["0", 0], ["-1", -1], ["-2", -2], ["NaN", NaN], ["1.5", 1.5],
        ["2^32 more", again + 2 ** 32], ["undefined", undefined], ["null", null], ["a string", String(again)],
        ["a BigInt", BigInt(again)], ["an object", {}]]) hseRefused(t, h, "H14", what);
    must(t.sizeOf(again) === 10, "H14", "a live handle is refused as well");
});

test("H15 with the last node worn out and maxBlocks + 1 a power of two, -1 is no handle", async () => {
    // 6 handle bits at L = 3: ib = 3, seven lives. -1 & mask is 7, the last node. Random calls wear it out.
    const Short = await hseShort(6, 3);
    let t = null;
    let seed = 0;
    search: while (seed < 3000) {
        const r = rng(++seed);
        const u = new Short(16, 3);
        const live = [];
        for (let i = 0; i < 300; i++) {
            const c = r(20);
            if (c < 5) live.push(u.alloc(1 + r(3)));
            else if (c < 10) live.push(u.allocAligned(1 + r(3), 1 + r(7)));
            else if (c === 19) u.grow(u.length + r(4));
            else if (live.length > 0) u.free(live.splice(r(live.length), 1)[0]);
            if (live.at(-1) <= 0) live.pop();
            if (u._tag[u._tag.length - 1] === -1) { t = u; break search; }
        }
    }
    must(t !== null, "H15", "set-up: no run of " + seed + " seeds wore out the last node to the tag -1");
    must((-1 & t._mask) === t._tag.length - 1, "H15", "set-up: -1 does not name the last node");
    const { value, err } = outcome(() => t.isLive(-1));
    must(err === null && value === false, "H15", "isLive(-1) is " + show(value) + " (seed " + seed + ")");
    hseRefused(t, -1, "H15", "-1 (seed " + seed + ")");
});

test("H16 two fresh instances give the same first handle and have the same number of lives", async () => {
    for (const L of [1, 7, 1000]) {
        const a = new RangeAllocator(100, L).alloc(1);
        new RangeAllocator(100, L).alloc(1);
        const b = new RangeAllocator(100, L).alloc(1);
        must(a === b, "H16", "first handles " + a + " and " + b + " of two fresh instances, maxBlocks " + L);
    }
    const Short = await hseShort(6, 2);
    const one = hsePairs(new Short(8, 2), 1, 200, "H16").handles;
    const two = hsePairs(new Short(8, 2), 1, 200, "H16").handles;
    must(one.length > 0, "H16", "no handle at all");
    must(one.length === two.length, "H16", "the two instances gave " + one.length + " and " + two.length + " handles");
    must(one.every((h, i) => h === two[i]), "H16", "the two instances gave different handles");
});

test("H17 every _tag lies in -2^30 .. 2^30 - 1, in a worn-out pool too", async () => {
    const inside = (t, what) => {
        for (let i = 0; i < t._tag.length; i++) {
            const v = t._tag[i];
            must(v >= -(2 ** 30) && v <= MAX, "H17", "_tag[" + i + "] is " + v + " " + what);
        }
    };
    const Short = await hseShort(6, 2);
    const t = new Short(8, 2);
    inside(t, "in a fresh instance");
    const { end } = hsePairs(t, 1, 200, "H17");
    must(end === -2, "H17", "set-up: the pool stopped with " + end);
    inside(t, "in a worn-out pool");
    t.reset();
    inside(t, "after reset() of a worn-out pool");
    // The real source at its largest table: one node goes through all of its 1023 lives.
    const big = new RangeAllocator(100, 524287);
    for (let i = 0; i < 1022; i++) big.free(big.alloc(1));
    const last = big.alloc(1);
    inside(big, "with the last generation of a node live");
    big.free(last);
    inside(big, "with a worn-out node at maxBlocks 524287");
});

test("S01 live count and free units match the caller's own sums after every call", () => {
    const seed = 5;
    const r = rng(seed);
    const t = new RangeAllocator(1000, 40);
    const live = [];
    let sum = 0;
    let length = 1000;
    const seen = { alloc: 0, aligned: 0, free: 0, grow: 0, reset: 0, refused: 0, large: 0 };
    for (let i = 0; i < 4000; i++) {
        const c = r(100);
        let call;
        if (c < 45) {
            const size = 1 + r(c < 5 ? 300 : 90);
            const h = c < 30 ? t.alloc(size) : t.allocAligned(size, 1 + r(9));
            call = (c < 30 ? "alloc(" : "allocAligned(") + size + ")";
            if (h > 0) {
                live.push([h, size]);
                sum += size;
                seen[c < 30 ? "alloc" : "aligned"]++;
                if (size > 90) seen.large++;
            } else seen.refused++;
        } else if (c < 97) {
            if (live.length === 0) continue;
            const [h, size] = live.splice(r(live.length), 1)[0];
            t.free(h);
            sum -= size;
            call = "free of " + size;
            seen.free++;
        } else if (c < 99) {
            length += r(20);
            t.grow(length);
            call = "grow(" + length + ")";
            seen.grow++;
        } else {
            t.reset();
            live.length = 0;
            sum = 0;
            call = "reset()";
            seen.reset++;
        }
        must(t.liveBlocks === live.length && t.freeUnits === length - sum && t.usedUnits === sum, "S01",
            "seed " + seed + " step " + i + " after " + call + ": " + t.liveBlocks + " live, " + t.freeUnits +
            " free, " + t.usedUnits + " used; want " + live.length + ", " + (length - sum) + ", " + sum);
    }
    must(seen.alloc > 200 && seen.aligned > 100 && seen.free > 300 && seen.grow > 20 && seen.reset > 10 &&
        seen.refused > 0 && seen.large > 0, "S01", "seed " + seed + " covered too little: " + JSON.stringify(seen));
});

test("S03 18 own fields that start with _, six getters without a setter", () => {
    const t = new RangeAllocator(100, 8);
    t.alloc(30);
    t.alloc(7);
    const keys = Reflect.ownKeys(t).map(String);
    for (const k of keys) must(k.startsWith("_"), "S03", "own field '" + k + "' does not start with _");
    must(keys.length === 18, "S03", keys.length + " own fields, want 18: " + keys.join(" "));
    for (const k of FIELDS) must(keys.includes(k), "S03", "no own field " + k);
    for (const name of hseGetters) {
        const d = Object.getOwnPropertyDescriptor(RangeAllocator.prototype, name);
        must(d !== undefined && typeof d.get === "function", "S03", "no getter " + name + " on the prototype");
        must(d.set === undefined, "S03", "getter " + name + " has a setter");
    }
    must(t.usedUnits + t.freeUnits === t.length && t.usedUnits === 37, "S03", "usedUnits " + t.usedUnits +
        " + freeUnits " + t.freeUnits + " is not length " + t.length + " with 37 units live");
    const before = snap(t);
    const sloppy = new Function("t", "name", "t[name] = 5; return t[name];"); // a Function body is not strict
    for (const name of hseGetters) {
        const was = t[name];
        mustThrow(() => { t[name] = 5; }, TypeError, "S03", "a strict write of " + name);
        const { value, err } = outcome(() => sloppy(t, name));
        must(err === null && value === was, "S03", "a sloppy write of " + name + " was not silent: " + show(value));
        same(t, before, "S03", "a write of " + name);
    }
});

test("E01 an argument error never runs caller code", () => {
    const t = new RangeAllocator(100, 8);
    const x = t.alloc(10);
    let ran = 0;
    const count = () => { ran++; return "8"; };
    const values = [["an object with toString", { toString: count, valueOf: count, [Symbol.toPrimitive]: count }],
        ["a proxy", new Proxy({}, { get: () => { ran++; return count; }, getPrototypeOf: () => { ran++;
            return Object.prototype; } })],
        ["an object without prototype", Object.create(null)], ["a symbol", Symbol("s")]];
    const before = snap(t);
    for (const [what, v] of values) {
        for (const [call, fn] of [["constructor length", () => new RangeAllocator(v, 8)],
            ["constructor maxBlocks", () => new RangeAllocator(8, v)], ["alloc", () => t.alloc(v)],
            ["allocAligned size", () => t.allocAligned(v, 8)], ["allocAligned align", () => t.allocAligned(8, v)],
            ["grow", () => t.grow(v)], ["free", () => t.free(v)], ["offsetOf", () => t.offsetOf(v)],
            ["sizeOf", () => t.sizeOf(v)]]) {
            const { err } = outcome(fn);
            must(ran === 0, "E01", call + " with " + what + " ran caller code");
            must(err?.constructor === RangeError, "E01", call + " with " + what + ": " +
                (err === null ? "did not throw" : err.name + ": " + err.message) + "; want a RangeError");
        }
        same(t, before, "E01", "a refused " + what);
    }
    must(t.sizeOf(x) === 10, "E01", "the live block is gone");
});

test("E02 alloc, free, offsetOf, sizeOf, reset on a foreign object throw and write nothing", () => {
    for (const [name, args] of [["alloc", [1]], ["free", [1]], ["offsetOf", [1]], ["sizeOf", [1]], ["reset", []]]) {
        for (const [what, base] of [["a plain object", {}],
            ["an object with the prototype", Object.create(RangeAllocator.prototype)]]) {
            const writes = [];
            const note = (k) => { writes.push(String(k)); return true; };
            const fake = new Proxy(base, { set: (o, k) => note(k), defineProperty: (o, k) => note(k),
                deleteProperty: (o, k) => note(k) });
            const { err } = outcome(() => RangeAllocator.prototype[name].apply(fake, args));
            must(writes.length === 0, "E02", name + " on " + what + " wrote " + writes.join(", "));
            must(err !== null, "E02", name + " on " + what + " did not throw");
        }
    }
});

test("E05 every error names the method and shows the bad value if it is a number", () => {
    const t = new RangeAllocator(5000, 8);
    const check = (fn, method, v, what, limit) => {
        const err = mustThrow(fn, RangeError, "E05", what);
        const name = method === "constructor" ? /\b(constructor|RangeAllocator)\b/ : new RegExp("\\b" + method + "\\b");
        must(name.test(err.message), "E05", what + " does not name the method: " + err.message);
        if (typeof v === "number") {
            must(err.message.includes(String(v)), "E05", what + " does not show the value " + v + ": " + err.message);
        } else {
            must(new RegExp(v === null ? "null|object" : typeof v, "i").test(err.message),
                "E05", what + " does not name the type " + typeof v + ": " +
                err.message);
            if (typeof v === "string") must(!err.message.includes(v), "E05", what + " shows the string: " +
                err.message);
            // No text has to name the limit. One that does has to name the right one, or "below" the next number. Other
            // numbers may stand beside it: this instance's length, 5000, or the limit of the other argument.
            const named = (err.message.match(/\d{1,3}(?:,\d{3})+(?!\d)|\d{5,}/g) ?? [])
                .map((n) => Number(n.replaceAll(",", ""))).filter((n) => n > 5000);
            const open = /\b(below|less than|under)\b|</.test(err.message);
            must(named.length === 0 || named.includes(limit) || (open && named.includes(limit + 1)), "E05",
                what + " names the limit " + named.join(", ") + ", want " + limit);
        }
    };
    const calls = [["constructor", "length", (v) => new RangeAllocator(v, 8)],
        ["constructor", "maxBlocks", (v) => new RangeAllocator(8, v)], ["alloc", "size", (v) => t.alloc(v)],
        ["allocAligned", "size", (v) => t.allocAligned(v, 8)],
        ["allocAligned", "align", (v) => t.allocAligned(8, v)], ["grow", "newLength", (v) => t.grow(v)],
        ["free", "handle", (v) => t.free(v)], ["offsetOf", "handle", (v) => t.offsetOf(v)],
        ["sizeOf", "handle", (v) => t.sizeOf(v)]];
    for (const [method, arg, fn] of calls) {
        for (const v of [-7, 1.5, NaN, -Infinity, MAX_LENGTH + 1, 2 ** 32 + 16, "zq7zq", undefined, null, true, 8n,
            Symbol("s"), {}]) {
            check(() => fn(v), method, v, method + " with bad " + arg + " " + show(v),
                arg === "maxBlocks" ? 524287 : MAX_LENGTH);
        }
    }
    check(() => t.grow(4321), "grow", 4321, "grow below the length");
    for (const [method, fn] of [["free", (v) => t.free(v)], ["offsetOf", (v) => t.offsetOf(v)],
        ["sizeOf", (v) => t.sizeOf(v)]]) check(() => fn(987654321), method, 987654321, method + " of a dead handle");
});

test("E06 on a frozen instance alloc, allocAligned, free, grow and reset throw and no table changes", () => {
    // [10 live][20 live][5 free][7 live][rest free]
    const mixed = () => {
        const t = new RangeAllocator(100, 16);
        const a = t.alloc(10);
        const b = t.alloc(20);
        const c = t.alloc(5);
        const d = t.alloc(7);
        t.free(c);
        return { t, a, b, d };
    };
    const lastLive = () => {
        const t = new RangeAllocator(10, 4);
        t.alloc(10);
        return { t };
    };
    const lone = () => {
        const t = new RangeAllocator(100, 16);
        const a = t.alloc(10);
        const b = t.alloc(10);
        t.alloc(10);
        return { t, a, b };
    };
    const prevFree = () => {
        const s = lone();
        s.t.free(s.a);
        return s;
    };
    const cases = [["alloc with a rest", mixed, (s) => s.t.alloc(3)],
        ["alloc of an exact fit", mixed, (s) => s.t.alloc(5)],
        ["allocAligned with a gap", mixed, (s) => s.t.allocAligned(8, 16)],
        ["free without a free neighbour", lone, (s) => s.t.free(s.b)],
        ["free with a free block in front", prevFree, (s) => s.t.free(s.b)],
        ["free with free blocks on both sides", mixed, (s) => s.t.free(s.d)],
        ["free with a free block behind", mixed, (s) => s.t.free(s.b)],
        ["grow of a free last block", mixed, (s) => s.t.grow(200)],
        ["grow behind a live last block", lastLive, (s) => s.t.grow(30)],
        ["grow from length 0", () => ({ t: new RangeAllocator(0, 4) }), (s) => s.t.grow(30)],
        ["reset", mixed, (s) => s.t.reset()]];
    for (const [what, make, call] of cases) {
        const s = make();
        const before = snap(s.t);
        Object.freeze(s.t);
        const { err } = outcome(() => call(s));
        same(s.t, before, "E06", what + " on a frozen instance");
        must(err !== null, "E06", what + " on a frozen instance did not throw");
    }
});
