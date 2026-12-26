// grow(newLength): what it adds, what it refuses, and the calls that have to succeed after it.
// MIT (c) Zahary Shinikchiev <shinikchiev@yahoo.com>
import { test } from "node:test";
import { BAD, MAX, must, mustThrow, outcome, same, show, snap, walk } from "./lib/walk.mjs";
import { RangeAllocator } from "./lib/subject.mjs";

/** alloc that has to succeed: the set-up of a row. */
function got(t, size, id) {
    const h = t.alloc(size);
    must(h > 0, id, "set-up: alloc(" + size + ") returned " + show(h));
    return h;
}

/** grow that has to succeed. */
function grown(t, length, id) {
    const o = outcome(() => t.grow(length));
    must(o.err === null, id, "grow(" + length + ") threw " + o.err?.name + ": " + o.err?.message);
    must(t.length === length, id, "after grow(" + length + ") the length is " + t.length);
}

test("G01 grow adds one free block behind a live one, or widens the last free one; live blocks stay", () => {
    const t = new RangeAllocator(100, 8), a = got(t, 60, "G01"), b = got(t, 40, "G01");
    const gives = t.grow(130);
    must(gives === undefined, "G01", "grow returned " + show(gives) + ", want nothing");
    must(t.length === 130, "G01", "length " + t.length + " after grow(130)");
    must(t.freeUnits === 30 && t.freeBlocks === 1, "G01", "grow behind a live block: " + t.freeUnits +
        " free units in " + t.freeBlocks + " blocks");
    walk(t, "G01");
    grown(t, 150, "G01");
    must(t.freeUnits === 50 && t.freeBlocks === 1, "G01", "grow behind a free block: " + t.freeUnits +
        " free units in " + t.freeBlocks + " blocks");
    walk(t, "G01");
    must(t.offsetOf(a) === 0 && t.sizeOf(a) === 60 && t.offsetOf(b) === 60 && t.sizeOf(b) === 40, "G01",
        "grow changed a live block");
    const c = t.alloc(50);
    must(c > 0 && t.offsetOf(c) === 100, "G01", "the new units are not one usable block, alloc(50) gave " + show(c));
});

// G02: the same length is no call at all, also at length 0.
test("G02 grow to the same length does nothing, to a smaller one it throws a RangeError", () => {
    const full = new RangeAllocator(100, 8), tail = new RangeAllocator(100, 8), empty = new RangeAllocator(0, 4);
    got(full, 100, "G02");
    got(tail, 60, "G02");
    for (const [t, length] of [[full, 100], [tail, 100], [empty, 0]]) {
        const before = snap(t), o = outcome(() => t.grow(length));
        must(o.err === null, "G02", "grow to the same length " + length + " threw " + o.err?.message);
        same(t, before, "G02", "grow to the same length " + length);
    }
    for (const t of [full, tail]) {
        const before = snap(t);
        mustThrow(() => t.grow(99), RangeError, "G02", "grow to a smaller length");
        same(t, before, "G02", "grow to a smaller length");
    }
});

// G04: the largest length is 2^30 - 1, reached by doubling and in one step.
test("G04 a range grows from 1 to 2^30 - 1 units", () => {
    const t = new RangeAllocator(1, 4);
    got(t, 1, "G04");
    for (let n = 2; n < MAX; n *= 2) { grown(t, n, "G04"); walk(t, "G04"); }
    grown(t, MAX, "G04");
    walk(t, "G04");
    must(t.alloc(MAX - 1) > 0 && t.alloc(1) === -1 && walk(t, "G04").units === 0, "G04",
        "a pool grown from 1 to 2^30 - 1 units does not hold them all");
    const u = new RangeAllocator(1, 4);
    grown(u, MAX, "G04");
    must(u.alloc(MAX) > 0, "G04", "after one step to 2^30 - 1 units alloc of all of them is refused");
});

// G05: growing by the size of the refused request is enough, wherever the smaller free ranges are.
test("G05 after grow by n units alloc(n) succeeds, whatever smaller free blocks are in front", () => {
    let cases = 0;
    for (const n of [5, 40, 1030, 1055, 5000, 65537]) {
        for (const near of [0, 1, 3]) {
            for (const lastFree of [false, true]) {
                const small = Math.max(1, n - near - 1), t = new RangeAllocator(small + 1 + (lastFree ? 1 : 0), 12);
                const h = got(t, small, "G05");
                got(t, 1, "G05");
                t.free(h);
                const no = t.alloc(n);
                must(no === -1, "G05", "set-up: alloc(" + n + ") returned " + show(no));
                grown(t, t.length + n, "G05");
                const r = t.alloc(n);
                must(r > 0, "G05", "after growing by " + n + " units alloc(" + n + ") returned " + show(r) +
                    ", with a free block of " + small + " in front");
                walk(t, "G05");
                cases++;
            }
        }
    }
    must(cases === 36, "G05", "vacuous: " + cases + " cases");
});

// G09: an aligned request needs n + align - 1 more units; the new range is found first in its class.
test("G09 after grow by n + align - 1 units allocAligned(n, align) succeeds", () => {
    let cases = 0;
    for (const n of [5, 40, 1030, 5000]) {
        for (const a of [2, 7, 64, 1000]) {
            for (const near of [0, 1, 3]) {
                const need = n + a - 1, small = Math.max(1, need - near - 1), t = new RangeAllocator(small + 2, 12);
                got(t, 1, "G09");
                const h = got(t, small, "G09");
                got(t, 1, "G09");
                t.free(h);
                grown(t, t.length + need, "G09");
                const r = t.allocAligned(n, a), what = "allocAligned(" + n + ", " + a + ")";
                must(r > 0, "G09", "after growing by " + need + " units " + what + " returned " + show(r) +
                    ", with a free block of " + small + " in front");
                must(t.offsetOf(r) % a === 0 && t.sizeOf(r) === n, "G09", what + " gave " + t.sizeOf(r) +
                    " units at " + t.offsetOf(r));
                walk(t, "G09");
                cases++;
            }
        }
    }
    must(cases === 48, "G09", "vacuous: " + cases + " cases");
});

test("G06 reset() keeps the grown length", () => {
    const t = new RangeAllocator(100, 8);
    got(t, 10, "G06");
    grown(t, 120, "G06");
    t.reset();
    const blocks = walk(t, "G06").blocks;
    must(t.length === 120 && t.freeUnits === 120 && blocks === 1, "G06", "after grow(120) and reset() the pool has " +
        t.length + " units, " + t.freeUnits + " free in " + blocks + " blocks");
    must(t.alloc(120) > 0, "G06", "alloc(120) after grow(120) and reset() is refused");
});

// G07: a pool of length 4096 refuses 0 too (it is below); at length 0 the values that equal 8 are tried as well.
test("G07 grow: every bad length is a RangeError, runs no valueOf() and changes nothing", () => {
    const t = new RangeAllocator(4096, 16), empty = new RangeAllocator(0, 4);
    got(t, 10, "G07");
    // Above the length, so that only the type and whole-number test can refuse them.
    const above = [{ name: "5000.5", value: 5000.5 }, { name: "'5000'", value: "5000" },
        { name: "5000n", value: 5000n }, { name: "[5000]", value: [5000] }];
    let cases = 0;
    for (const [u, list] of [[t, [...BAD, ...above]], [empty, BAD.filter((b) => b.zero !== true)]]) {
        const before = snap(u);
        for (const { name, value } of list) {
            const what = "grow(" + name + ") at length " + u.length;
            mustThrow(() => u.grow(value), RangeError, "G07", what);
            same(u, before, "G07", what);
            cases++;
        }
    }
    must(cases === 2 * BAD.length + above.length - 2, "G07", "vacuous: " + cases + " cases");
});

test("G08 a pool of length 0 refuses with -1 and works after grow", () => {
    const t = new RangeAllocator(0, 4);
    const a = t.alloc(1), b = t.allocAligned(1, 1);
    must(a === -1 && b === -1, "G08", "at length 0 alloc returned " + show(a) + ", allocAligned " + show(b));
    must(walk(t, "G08").blocks === 0 && t.freeBlocks === 0, "G08", "a pool of length 0 has a block");
    grown(t, 100, "G08");
    walk(t, "G08");
    const h = t.alloc(100);
    must(h > 0 && t.offsetOf(h) === 0 && t.sizeOf(h) === 100, "G08", "after grow(100) alloc(100) gave " + show(h));
    t.free(h);
    must(walk(t, "G08").largest === 100, "G08", "after free the range is not whole");
});

// E04: a foreign object is one that the constructor did not make. Every write on it is recorded.
test("E04 allocAligned and grow on a foreign object throw and write nothing on it", () => {
    let cases = 0;
    for (const [name, args] of [["allocAligned", [1, 1]], ["grow", [5]], ["grow", [0]]]) {
        for (const [kind, make] of [["{}", () => ({})], ["an array", () => []],
            ["Object.create(prototype)", () => Object.create(RangeAllocator.prototype)]]) {
            const target = make(), writes = [], before = Reflect.ownKeys(target).length;
            const note = (p) => writes.push(String(p));
            const fake = new Proxy(target, {
                set(o, p, v) { note(p); return Reflect.set(o, p, v); },
                defineProperty(o, p, d) { note(p); return Reflect.defineProperty(o, p, d); },
                deleteProperty(o, p) { note(p); return Reflect.deleteProperty(o, p); },
            });
            const o = outcome(() => RangeAllocator.prototype[name].apply(fake, args));
            const what = name + "(" + args.join(", ") + ") on " + kind;
            must(writes.length === 0 && Reflect.ownKeys(target).length === before, "E04",
                what + " wrote " + writes.join(", "));
            must(o.err !== null, "E04", what + " returned " + show(o.value) + "; want an error");
            cases++;
        }
    }
    must(cases === 9, "E04", "vacuous: " + cases + " cases");
});
