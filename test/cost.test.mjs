// How many table entries one call reads and writes. Counted, never timed.
// MIT (c) Zahary Shinikchiev <shinikchiev@yahoo.com>
import { test } from "node:test";
import { RangeAllocator } from "./lib/subject.mjs";
import { classRef, must, rng, show, walk } from "./lib/walk.mjs";

const CAP = 80;
const SIDES = [128, 1024, 16384]; // free ranges of one class = live blocks, so 256, 2,048 and 32,768 blocks

/** Puts a counting view in front of every table of t. note(name, index) runs on every read and write of an entry. */
function watch(t, note) {
    const real = [];
    for (const k of Object.keys(t)) {
        if (!ArrayBuffer.isView(t[k])) continue;
        const table = t[k];
        real.push([k, table]);
        const entry = (key) => { if (typeof key === "string" && /^-?\d+$/.test(key)) note(k, Number(key)); };
        t[k] = new Proxy(table, {
            get(o, key) { entry(key); return Reflect.get(o, key, o); }, // o as receiver: `length` wants the real table
            set(o, key, v) { entry(key); o[key] = v; return true; },
        });
    }
    return { real: Object.fromEntries(real), stop() { for (const [k, table] of real) t[k] = table; } };
}

/** n free ranges of 128 units, each behind a live block of 1, and a free rest of n + 512 units at the end. */
function manyOfOneClass(id, n) {
    const t = new RangeAllocator(n * 130 + 512, 2 * n + 64), freed = [];
    for (let i = 0; i < n; i++) {
        freed.push(t.alloc(128));
        must(t.alloc(1) > 0 && freed[i] > 0, id, "set-up: no room for range " + i);
    }
    for (const h of freed) t.free(h);
    must(t.liveBlocks === n && t.freeBlocks === n + 1, id, "set-up: " + t.liveBlocks + " live and " + t.freeBlocks +
        " free, want " + n + " and " + (n + 1));
    return t;
}

/** Does the first search of alloc(size) hit: the head of the own class fits, or a class above holds a range? */
function firstHits(real, size) {
    const own = classRef(size), head = real._heads[own];
    if (head !== 0 && real._off[real._next[head]] - real._off[head] >= size) return true;
    for (let i = own + 1; i < real._heads.length; i++) if (real._heads[i] !== 0) return true;
    return false;
}

// Random calls in the setting above. Every call of the methods in `judged` stays within CAP, but an alloc only if its
// first search hits. Each judged method must have been counted often enough to say something.
function withinCap(id, judged, t) {
    for (const n of SIDES) {
        const seed = 0x51ed27 ^ n, r = rng(seed), a = manyOfOneClass(id, n), live = [];
        let touches = 0;
        const w = watch(a, () => { touches++; });
        const worst = {}, times = {};
        const op = (name, fn, counts = true) => {
            touches = 0;
            const out = fn();
            if (!judged.includes(name) || !counts) return out;
            must(touches > 0, id, name + " touched no table entry: the count sees nothing");
            must(touches <= CAP, id, name + " touched " + touches + " table entries with " + (a.liveBlocks +
                a.freeBlocks) + " blocks, want <= " + CAP + " (seed " + seed + ", " + n + " ranges of one class)");
            times[name] = (times[name] ?? 0) + 1;
            worst[name] = Math.max(worst[name] ?? 0, touches);
            return out;
        };
        const keep = (h) => { if (h > 0) live.push(h); };
        for (let i = 0; i < 3000; i++) {
            const kind = i % 6, h = live.length > 0 ? live[r(live.length)] : 0;
            // 129 .. 131 share the class of the 128s and fit in none of them, the case for which a search could loop.
            const size = r(3) === 0 ? 129 + r(3) : 120 + r(40);
            if (kind < 2) keep(op("alloc", () => a.alloc(size), firstHits(w.real, size)));
            else if (kind === 2) {
                const align = 1 + r(100);
                keep(op("allocAligned", () => a.allocAligned(size - align + 1, align)));
                op("allocAligned", () => must(a.allocAligned(a.length, 3) === -1, id, "set-up: no refusal"));
            } else if (h !== 0) {
                op("offsetOf", () => a.offsetOf(h));
                op("sizeOf", () => a.sizeOf(h));
                live.splice(live.indexOf(h), 1);
                op("free", () => a.free(h));
            }
            if (i % 20 === 19) op("grow", () => a.grow(a.length + 1 + r(40)));
            if (i % 200 === 199) { // now the last range is live, so that the next grow adds a range behind it
                const rest = a.length - w.real._off[w.real._prev[0]];
                keep(op("alloc", () => a.alloc(rest), false));
                const ranges = a.freeBlocks;
                op("grow", () => a.grow(a.length + 1 + r(40)));
                must(a.freeBlocks === ranges + 1, id, "set-up: this grow added no range behind a live last one");
            }
        }
        w.stop();
        walk(a, id);
        for (const name of judged) must(times[name] >= 100, id, name + " was judged " + times[name] + " times only");
        t.diagnostic(2 * n + " blocks, most entries per call: " + judged.map((name) => name + " " + worst[name] + " (" +
            times[name] + " calls)").join(", "));
    }
}

test("O02 a call whose first search hits touches at most 80 table entries, one that must walk reads its class", (t) => {
    withinCap("O02", ["alloc", "free", "offsetOf", "sizeOf"], t);

    // The other side: 16,384 free ranges of one class, only the last one in the list is large enough. No bound holds.
    const n = 16384, a = new RangeAllocator((n - 1) * 1025 + 1041, 2 * n), freed = [];
    for (let i = 0; i < n; i++) {
        freed.push(a.alloc(i === 0 ? 1040 : 1024));
        must(freed[i] > 0 && a.alloc(1) > 0, "O02", "set-up: no room for range " + i);
    }
    for (const h of freed) a.free(h); // the last one freed is the first in the list
    must(a.freeBlocks === n && !firstHits(a, 1040), "O02", "set-up: the first search would hit");
    const seen = new Set();
    let touches = 0;
    const w = watch(a, (name, i) => { touches++; if (name !== "_heads" && name !== "_sl") seen.add(i); });
    const h = a.alloc(1040);
    w.stop();
    must(h > 0, "O02", "a walk past " + (n - 1) + " ranges that are too small gave " + show(h) + ", want the last one");
    must(a.offsetOf(h) === 0, "O02", "the walk gave the range at " + a.offsetOf(h) + ", want 0");
    must(seen.size >= n, "O02", "the walk read " + seen.size + " ranges, want all " + n);
    t.diagnostic("the walk past " + n + " ranges: " + touches + " table entries");
});

/** grow with the last range in the class of n others: as a new range, as the head of the list, and behind the head. */
function growInFullClass(id, n) {
    const a = manyOfOneClass(id, n), last = () => a._prev[0];
    must(a.alloc(n + 512) > 0, id, "set-up: the free rest at the end was not taken");
    const grow = (by, what) => {
        let touches = 0;
        const w = watch(a, () => { touches++; });
        a.grow(a.length + by);
        w.stop();
        must(touches > 0 && touches <= CAP, id, "grow touched " + touches + " table entries as it " + what +
            " the class of " + n + " other ranges, want 1 .. " + CAP);
    };
    grow(128, "added a range to");
    must(a._heads[classRef(128)] === last(), id, "set-up: the last range is not the head of the class");
    grow(1, "widened the head of");
    const h = a.alloc(129), g = a.alloc(128); // the last range whole, then one of the others
    a.free(h);
    a.free(g);
    must(a._tag[last()] < 0 && a._fprev[last()] !== 0, id, "set-up: the last range is not behind the head");
    grow(1, "widened a range inside");
    walk(a, id);
}

test("O03 allocAligned and grow touch at most 80 table entries", (t) => {
    withinCap("O03", ["allocAligned", "grow"], t);
    for (const n of SIDES) growInFullClass("O03", n);
});
