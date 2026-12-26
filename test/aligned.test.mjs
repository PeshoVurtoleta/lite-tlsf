// allocAligned: the refusal bound, the place, the gap, refused arguments and the largest numbers.
// MIT (c) Zahary Shinikchiev <shinikchiev@yahoo.com>
import { test } from "node:test";
import { BAD, MAX, TABLES, must, mustThrow, outcome, rng, same, show, snap, walk } from "./lib/walk.mjs";
import { RangeAllocator } from "./lib/subject.mjs";

/** alloc that has to succeed: the set-up of a row. */
function got(t, size, id) {
    const h = t.alloc(size);
    must(h > 0, id, "set-up: alloc(" + size + ") returned " + show(h));
    return h;
}

// A05: a free range of at least (size + align - 1) * 33 / 32 units is never refused.
test("A05 -1 from allocAligned: no free block is 1/32 or more larger than size + align - 1", () => {
    // Fixed cases: the only free range is exactly the smallest whole number that reaches the bound.
    for (const size of [1, 31, 33, 100, 1000, 4097, 60000]) {
        for (const align of [1, 2, 7, 64, 300, 1000]) {
            const range = Math.ceil((size + align - 1) * 33 / 32), t = new RangeAllocator(range + 2, 4);
            got(t, 1, "A05");
            const h = got(t, range, "A05");
            got(t, 1, "A05");
            t.free(h);
            const r = t.allocAligned(size, align);
            must(r > 0, "A05", "-1 for size " + size + ", align " + align + " with a free block of " + range +
                " units, got " + show(r));
        }
    }
    // Random work. Three streams, so that the sizes do not depend on the choice of the call.
    let refusals = 0;
    for (const seed of [501, 502, 503, 504]) {
        const op = rng(seed), sizes = rng(seed + 1000), aligns = rng(seed + 2000);
        const t = new RangeAllocator(65536, 2000), live = [];
        for (let i = 0; i < 6000; i++) {
            if (op() < 0.55) {
                const size = 1 + sizes(sizes(2) === 0 ? 60 : 9000), align = 1 + aligns(300);
                const h = t.allocAligned(size, align);
                if (h > 0) { live.push(h); continue; }
                must(h === -1, "A05", "seed " + seed + ": allocAligned returned " + show(h));
                refusals++;
                const big = walk(t, "A05").largest;
                must(big * 32 < (size + align - 1) * 33, "A05", "seed " + seed + ": -1 for size " + size +
                    ", align " + align + " with a free block of " + big + " units");
            } else if (live.length > 0) {
                const k = op(live.length);
                t.free(live[k]);
                live[k] = live[live.length - 1];
                live.pop();
            }
        }
    }
    must(refusals > 500, "A05", "vacuous: only " + refusals + " refusals");
});

// A07: any whole alignment; the block starts in the only free range and the units in front of it stay free.
test("A07 the place is a multiple of the alignment, the size exact, the gap in front stays free", () => {
    for (let a = 1; a <= 50; a++) {
        for (const lead of [1, 7, 24]) {
            const t = new RangeAllocator(400, 8);
            got(t, lead, "A07");
            const h = t.allocAligned(33, a), what = "allocAligned(33, " + a + ") behind " + lead + " units";
            must(h > 0, "A07", what + " returned " + show(h));
            const p = t.offsetOf(h), size = t.sizeOf(h);
            must(p % a === 0 && p >= lead && size === 33, "A07", what + ": " + size + " units at " + p);
            const units = walk(t, "A07").units;
            must(units === 400 - lead - 33, "A07", what + ": " + units + " units free");
            const tail = 400 - p - 33;
            if (tail > 0) got(t, tail, "A07");
            const gap = p - lead;
            if (gap > 0) {
                const g = t.alloc(gap);
                must(g > 0 && t.offsetOf(g) === lead, "A07", what + ": the gap of " + gap + " units is not free");
            }
        }
    }
});

// A08: a lone aligned range is taken without a gap. With more ranges only the head of the highest class is tried.
test("A08 the only free block is taken as it is if aligned; with more blocks there is no such promise", () => {
    const t = new RangeAllocator(100, 8);
    got(t, 24, "A08");
    const h = t.allocAligned(76, 8);
    must(h > 0 && t.offsetOf(h) === 24 && walk(t, "A08").free === 0, "A08",
        "the only free block is aligned and fits, allocAligned(76, 8) returned " + show(h));
    for (const last of [2, 0]) {
        const u = new RangeAllocator(3, 4), hs = [got(u, 1, "A08"), got(u, 1, "A08"), got(u, 1, "A08")];
        u.free(hs[last === 2 ? 0 : 2]);
        u.free(hs[last]);
        const r = u.allocAligned(1, 3), what = "[free 1, live 1, free 1], offset " + last + " freed last: ";
        if (last === 2) must(r === -1, "A08", what + "allocAligned(1, 3) returned " + show(r) + ", want -1");
        else must(r > 0 && u.offsetOf(r) === 0, "A08", what + "allocAligned(1, 3) returned " + show(r) +
            ", want a handle at offset 0");
        walk(u, "A08");
    }
});

// A11: MAX = 2^30 - 1. Behind 5 live units there are MAX - 5 free ones; offset 7 leaves a gap of 2.
test("A11 behind 5 units in a pool of 2^30 - 1, near-limit sizes are refused, not wrapped", () => {
    const t = new RangeAllocator(MAX, 8), x = got(t, 5, "A11");
    for (const [n, a] of [[MAX, MAX], [MAX, 1], [MAX - 5, MAX], [MAX - 4, 1], [1, MAX], [MAX - 8, 9]]) {
        const before = snap(t), r = t.allocAligned(n, a);
        must(r === -1, "A11", "allocAligned(" + n + ", " + a + ") returned " + show(r) + "; it was not refused");
        same(t, before, "A11", "a refused request near the limit");
    }
    for (const [n, a] of [[MAX + 1, 1], [1, MAX + 1], [2 ** 32 + 8, 1], [8, 2 ** 32 + 1]]) {
        const before = snap(t), what = "allocAligned(" + n + ", " + a + ")";
        mustThrow(() => t.allocAligned(n, a), RangeError, "A11", what);
        same(t, before, "A11", what);
    }
    const h = t.allocAligned(MAX - 7, 7);
    must(h > 0 && t.offsetOf(h) === 7 && t.sizeOf(h) === MAX - 7 && t.freeUnits === 2, "A11",
        "allocAligned(2^30 - 8, 7) behind 5 units returned " + show(h) + ", free units " + t.freeUnits);
    must(t.offsetOf(x) === 0, "A11", "the first block moved");
    walk(t, "A11");
});

// A13: every value of BAD, 0 and -0 included, in both places.
test("A13 allocAligned: every bad size or alignment is a RangeError and changes nothing", () => {
    const t = new RangeAllocator(4096, 16);
    got(t, 10, "A13");
    const before = snap(t);
    let cases = 0;
    for (const { name, value } of BAD) {
        for (const [what, fn] of [["allocAligned(" + name + ", 1)", () => t.allocAligned(value, 1)],
            ["allocAligned(8, " + name + ")", () => t.allocAligned(8, value)]]) {
            mustThrow(fn, RangeError, "A13", what);
            same(t, before, "A13", what);
            cases++;
        }
    }
    must(cases === 2 * BAD.length && cases > 0, "A13", "vacuous: " + cases + " cases");
});

// A14: no room at all, too large, and room that only the alignment gap takes away.
test("A14 allocAligned without room returns -1 and changes nothing", () => {
    const t = new RangeAllocator(40, 16);
    got(t, 10, "A14"); got(t, 10, "A14"); got(t, 15, "A14"); // 5 units free at 35
    const full = new RangeAllocator(10, 4);
    got(full, 10, "A14");
    for (const [u, n, a] of [[t, 4, 30], [t, 6, 1], [t, 100, 1], [t, 1, 41], [full, 1, 1]]) {
        const before = snap(u), r = u.allocAligned(n, a), what = "allocAligned(" + n + ", " + a + ")";
        must(r === -1, "A14", what + " returned " + show(r) + ", want -1");
        same(u, before, "A14", what);
    }
});

// A21: size + align - 1 = 2^31 - 3. Every table is watched for an index outside of it.
test("A21 size = align = 2^30 - 1 gives offset 0 or -1 and no table index outside its table", () => {
    const t = new RangeAllocator(MAX, 4), outside = [];
    let reads = 0;
    const watch = () => {
        const real = TABLES.map((k) => [k, t[k]]);
        for (const [k, table] of real) {
            const check = (p) => {
                if (typeof p !== "string" || p in Int32Array.prototype) return;
                reads++;
                if (!(/^(0|[1-9]\d*)$/.test(p) && Number(p) < table.length)) outside.push(k + "[" + p + "]");
            };
            t[k] = new Proxy(table, {
                get(o, p) { check(p); const v = Reflect.get(o, p); return typeof v === "function" ? v.bind(o) : v; },
                set(o, p, v) { check(p); return Reflect.set(o, p, v); },
            });
        }
        return () => { for (const [k, table] of real) t[k] = table; };
    };
    const ask = (what) => {
        const restore = watch(), o = outcome(() => t.allocAligned(MAX, MAX));
        restore();
        must(outside.length === 0, "A21", what + ": read outside " + outside.slice(0, 4).join(", "));
        must(o.err === null, "A21", what + " threw " + o.err?.message);
        return o.value;
    };
    const h = ask("an empty pool");
    must(h > 0 && t.offsetOf(h) === 0 && t.sizeOf(h) === MAX, "A21", "an empty pool returned " + show(h));
    t.free(h);
    got(t, 1, "A21");
    const r = ask("one unit live at offset 0");
    must(r === -1, "A21", "one unit live at offset 0: returned " + show(r) + ", want -1");
    must(reads > 0, "A21", "vacuous: no table access was seen");
    walk(t, "A21");
});
