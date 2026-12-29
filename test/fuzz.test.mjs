// Random work against a shadow model, and the closed search: every state of every length up to 7 units.
// TLSF_SEED=<n> npm run fuzz replays a seed.
// MIT (c) Zahary Shinikchiev <shinikchiev@yahoo.com>
import { test } from "node:test";
import { RangeAllocator } from "./lib/subject.mjs";
import { SEED_LINE, ask, fuzz, happened, seedOf, seeded, tally } from "./lib/fuzz.mjs";
import { compare, first, judge, predict, search, wellFormed } from "./lib/model.mjs";
import { classRef, must, nodeOf, rng, walk } from "./lib/walk.mjs";

console.log(SEED_LINE);

test("F01 alloc, free and reset keep every block apart, with the structure check after every call", () => {
    let refused = 0, full = 0, resets = 0, behind = 0;
    for (let i = 0; i < 300; i++) {
        let step = 0;
        const rnd = rng(seedOf(i)), small = i % 2 === 0;
        // Sizes 1 .. 12, 1 .. 400, or 256 .. 263, all of one list: there a fit can stand behind its head, see `behind`.
        const [length, least, sizes] = small ? [1 + rnd(90), 1, 12] : i % 4 === 1 ? [4000, 1, 400] : [4000, 256, 8];
        const limit = i % 3 === 0 ? 1 + rnd(12) : length; // as many blocks as units: then only space can run out
        seeded("F01", () => "case " + i + ", length " + length + ", limit " + limit + ", step " + step, () => {
            const t = new RangeAllocator(length, limit), owner = new Int32Array(length), live = [];
            let serial = 0;
            const own = (e, from, to) => {
                for (let u = e.at; u < e.at + e.size; u++) {
                    if (owner[u] !== from) must(false, "F01", "overlap: unit " + u + " belongs to " + owner[u] +
                        ", want " + from);
                    owner[u] = to;
                }
            };
            const still = (e) => must(ask("F01", "offsetOf", () => t.offsetOf(e.h)) === e.at && t.sizeOf(e.h) ===
                e.size, "F01", "block " + e.at + "+" + e.size + " changed to " + t.offsetOf(e.h) + "+" +
                t.sizeOf(e.h));
            const drop = (k) => {
                const e = live[k];
                still(e); own(e, e.id, 0);
                ask("F01", "free", () => t.free(e.h));
                live[k] = live[live.length - 1]; live.pop();
            };
            for (; step < 300; step++) {
                const r = rnd();
                if (r < 0.01) {
                    t.reset(); resets++;
                    for (const e of live) own(e, e.id, 0);
                    live.length = 0;
                } else if (r < 0.58 || live.length === 0) {
                    const size = least + rnd(sizes), { largest } = walk(t, "F01");
                    const c = classRef(size), head = t._heads[c], deep = head !== 0 && classRef(largest) === c &&
                        t._off[t._next[head]] - t._off[head] < size && largest >= size;
                    const h = ask("F01", "alloc", () => t.alloc(size));
                    if (h < 0) {
                        const why = h === -1 ? largest < size : h === -2 && live.length >= limit;
                        must(why, "F01", "alloc(" + size + ") refused with " + h + ", " + largest +
                            " units in one range, " + live.length + " blocks");
                        if (h === -1) refused++; else full++;
                    } else {
                        must(live.length < limit, "F01", "more than " + limit + " blocks");
                        const e = { h, at: ask("F01", "offsetOf", () => t.offsetOf(h)), size, id: ++serial };
                        must(t.sizeOf(h) === size && e.at >= 0 && e.at + size <= length, "F01", "block " + e.at + "+" +
                            t.sizeOf(h) + " for " + size + " in " + length + " units");
                        own(e, 0, e.id); live.push(e);
                        if (deep) behind++;
                    }
                } else drop(rnd(live.length));
                walk(t, "F01");
                if (small) for (const e of live) still(e);
            }
            while (live.length > 0) { drop(live.length - 1); walk(t, "F01"); }
            must(walk(t, "F01").blocks === 1 && t.freeUnits === length, "F01", "all freed, but not one block is left");
        });
    }
    must(refused > 0 && full > 0 && resets > 0 && behind >= 20, "F01", "vacuous: " + [refused, full, resets, behind]);
});

test("F02 a queue of 20,000 blocks, the oldest freed first", () => {
    let i = 0, frees = 0;
    seeded("F02", () => "step " + i, () => {
        const t = new RangeAllocator(40000, 3000), rnd = rng(seedOf(0)), queue = [];
        let used = 0;
        const drop = (e) => {
            must(ask("F02", "offsetOf", () => t.offsetOf(e.h)) === e.at && t.sizeOf(e.h) === e.size, "F02",
                "a block changed in the queue");
            ask("F02", "free", () => t.free(e.h)); used -= e.size; frees++;
        };
        for (; i < 20000; i++) {
            const size = 1 + rnd(70);
            let h = ask("F02", "alloc", () => t.alloc(size));
            while (h < 0) {
                must(queue.length > 0 && h === -1 && walk(t, "F02").largest < size, "F02", "alloc(" + size +
                    ") refused with " + h + ", " + queue.length + " blocks in the queue");
                drop(queue.shift());
                h = ask("F02", "alloc", () => t.alloc(size));
            }
            queue.push({ h, at: ask("F02", "offsetOf", () => t.offsetOf(h)), size }); used += size;
            must(t.sizeOf(h) === size, "F02", "a block of " + t.sizeOf(h) + " units for " + size);
            must(t.freeUnits === 40000 - used, "F02", "free units " + t.freeUnits + ", want " + (40000 - used));
            if (i % 16 === 0) walk(t, "F02");
        }
        must(frees > 5000, "F02", "vacuous: " + frees + " frees");
        for (const e of queue) drop(e);
        must(walk(t, "F02").blocks === 1 && t.freeUnits === 40000, "F02", "all freed, but not one block is left");
    });
});

/** 400 short instances with the structure check after every call, then four long ones. */
function both(id, short, long) {
    const sum = {};
    for (let i = 0; i < 400; i++) {
        const rnd = rng(seedOf(i)), start = 1 + rnd(64);
        tally(sum, fuzz(RangeAllocator, id, { seed: seedOf(i), rounds: 200, start, max: start, limit: 1 + rnd(20),
            small: true, walkEvery: 1, reset: 0.01, aligns: [1, 2, 3, 5, 7, 12], ...short(start) }));
    }
    const all = ["allocs", "aligned", "gaps", "frees", "noSpace", "noBlocks", "stale", "staleNodeLive"];
    happened(id, sum, [...all, "resets"]);
    const large = {};
    for (let i = 0; i < 4; i++) tally(large, fuzz(RangeAllocator, id, { seed: seedOf(1000 + i), rounds: 6000,
        start: 2 ** 20, max: 2 ** 20, limit: 2047, walkEvery: 64, ...long }));
    happened(id, large, ["allocs", "aligned", "gaps", "frees", "stale", "staleNodeLive"]);
    return [sum, large];
}

test("F03 alloc, allocAligned, free and stale handles against an owner map and the contents", () => {
    both("F03", () => ({}), {});
});

test("F04 the same with grow", () => {
    const sums = both("F04", (start) => ({ start: start - 1, max: start + 48, grow: 0.05 }), { start: 2 ** 17,
        grow: 0.004 });
    for (const sum of sums) happened("F04", sum, ["grows", "refusedGrows"]);
});

/** The list of the free ranges of one size, read from both ends: offsets from the newest to the oldest. */
function readList(t, head) {
    const on = [], back = [];
    let last = 0;
    for (let n = head; n !== 0 && on.length <= t._off.length; n = t._fnext[n]) { on.push(t._off[n]); last = n; }
    for (let n = last; n !== 0 && back.length <= t._off.length; n = t._fprev[n]) back.unshift(t._off[n]);
    return { on: on.join(), back: back.join() };
}
test("F06 four free ranges in one list, the third one taken out: the links are right in both directions", () => {
    // Ranges of 64 units, one of them 65, between blocks of 1, and nothing behind them. 64 and 65 are in one list, so
    // alloc(65) has to take that one, wherever it stands.
    for (const way of ["alloc", "allocAligned", "free"]) for (let place = 0; place < 4; place++) {
        if (way === "allocAligned" && place > 0) continue; // it looks at the head of a list only
        const t = new RangeAllocator(261, 16), wide = 3 - place, ranges = [], walls = []; // the newest is at place 0
        for (let i = 0; i < 4; i++) { ranges.push(t.alloc(i === wide ? 65 : 64)); walls.push(t.alloc(1)); }
        const at = ranges.map((h) => t.offsetOf(h)), node = nodeOf(t, ranges[3]);
        for (const h of ranges) t.free(h);
        const what = "place " + place + " taken by " + way, seen = (step, want) => {
            const { on, back } = readList(t, t._heads[64]);
            must(on === want.join(), "F06", what + ", " + step + ": the list is " + on + ", want " + want.join());
            must(back === on, "F06", what + ", " + step + ": read backwards the list is " + back + ", want " + on);
            walk(t, "F06");
        };
        must(node === t._heads[64], "F06", what + ": the newest range is not at the head");
        const list = [...at].reverse();
        seen("four in the list", list);
        if (way !== "free") {
            const h = way === "alloc" ? t.alloc(65) : t.allocAligned(65, 1);
            must(h > 0 && t.offsetOf(h) === at[wide], "F06", what + ": the call returned " + h +
                ", not the range of 65");
        }
        else t.free(walls[wide]); // joins the range with the wall and what is behind it
        // Two ranges joined over a wall make one of another size: then the neighbour leaves the list as well.
        const gone = way === "free" && wide < 3 ? [at[wide], at[wide + 1]] : [at[wide]];
        seen("after it", list.filter((x) => !gone.includes(x)));
    }
});

test("F06 a rest that stays in the class of the whole range keeps its neighbour linked", () => {
    // Three free ranges of 65 in one list. A block of 1 takes the head, and its rest of 64 goes back into the same
    // list: the neighbour has to be linked back to the rest, and not to nothing.
    for (const way of ["alloc(1)", "allocAligned(1, 1)"]) {
        const t = new RangeAllocator(3 * 66, 8), hs = [];
        for (let i = 0; i < 3; i++) { hs.push(t.alloc(65)); t.alloc(1); }
        for (const h of hs) t.free(h);
        const h = way === "alloc(1)" ? t.alloc(1) : t.allocAligned(1, 1);
        must(h > 0 && t.freeBlocks === 3 && t.freeUnits === 194, "F06",
            way + " gave " + h + ", " + t.freeBlocks + " ranges, " + t.freeUnits + " units");
        walk(t, "F06");
    }
});

test("F07 in step with the model at 4,000 units: the head of the lowest list above wins, across rows of lists", (t) => {
    // A search that leaves its own list has to take the lowest list above it. That shows only while there is a higher
    // one: in a higher row (row), or in the row where it ends (list).
    const c = { calls: 0, row: 0, list: 0, refused: 0 };
    for (let i = 0; i < 80; i++) {
        let step = 0, call = ["new", 4000];
        seeded("F07", () => "case " + i + ", step " + step + ", " + call.join(" "), () => {
            const rnd = rng(seedOf(i)), limit = 40, pool = new RangeAllocator(4000, limit);
            let s = first(4000, limit);
            for (; step < 300; step++) {
                const live = s.blocks.map((b, k) => k).filter((k) => s.blocks[k].handle !== 0), r = rnd();
                if (live.length === 0 || (r < 0.55 && live.length < limit)) {
                    call = r < 0.4 ? ["alloc", 1 + rnd(400)] : ["allocAligned", 1 + rnd(400), 1 + rnd(40)];
                } else call = ["free", live[rnd(live.length)]];
                const [name, a, b] = call, want = predict(s, call);
                const got = ask("F07", name, () => (name === "free" ? pool.free(s.blocks[a].handle) : pool[name](a,
                    b)));
                c.calls++;
                if (want.code < 0) {
                    must(got === want.code, "F07", "returned " + got + ", want " + want.code);
                    c.refused++;
                } else {
                    if (want.made !== null) {
                        must(got > 0, "F07", "returned " + got + ", want a handle");
                        want.made.handle = got;
                        const own = classRef(a + (b ?? 1) - 1), lists = s.free.map((f) => classRef(f.size));
                        const above = [...new Set(lists)].filter((x) => x > own).sort((x, y) => x - y);
                        const inOwn = s.free.find((f) => classRef(f.size) === own); // the head
                        if (above.length > 1 && !(inOwn?.size >= a + (b ?? 1) - 1)) {
                            const row = above[0] >>> 5;
                            if (row > own >>> 5 && above.at(-1) >>> 5 > row) c.row++;
                            if (above[1] >>> 5 === row) c.list++;
                        }
                    }
                    s = want.next;
                }
                const diff = compare(pool, s);
                must(diff === "", "F07", diff);
            }
        });
    }
    t.diagnostic(JSON.stringify(c));
    must(c.calls >= 18000 && c.row >= 100 && c.list >= 100 && c.refused > 0, "F07", "vacuous: " + JSON.stringify(c));
});

test("X01 every state of every length up to 7 units, compared with a model and counted apart", (t) => {
    // The count itself, on lists written by hand. 1 unit: [1] and [free 1]. 2 units: [free 2] [2] [1|1] [1|free 1]
    // [free 1|1]. 3 units: 14, among them [free 1|1|free 1] twice, once for each order of the list.
    must([0, 1, 2, 3].map((n) => wellFormed(n, 9)).join() === "1,2,5,14", "X01", "the separate count is wrong");
    must(wellFormed(3, 1) === 8 && wellFormed(3, 2) === 13, "X01", "the separate count is wrong below the length");
    let states = 0, calls = 0;
    for (let limit = 1; limit <= 7; limit++) {
        const result = search(RangeAllocator, 7, limit, "X01"), rows = judge(result, "X01");
        for (const r of rows) states += r.states;
        calls += result.calls;
        t.diagnostic("limit " + limit + ", states (count) for lengths 0 .. 7: " + rows.map((r) => r.states +
            (r.exact ? " (=)" : " (" + r.count + ")")).join(", "));
    }
    t.diagnostic(states + " states, " + calls + " calls");
    // The names of the nodes are left out of a state. With them kept, the search finds the same layouts.
    for (const [units, limit] of [[3, 3], [4, 2]]) {
        const plain = search(RangeAllocator, units, limit, "X01"), named = search(RangeAllocator, units, limit, "X01",
            { named: true });
        const missing = [...named.layouts].filter((k) => !plain.layouts.has(k)).length;
        must(missing === 0 && named.layouts.size === plain.layouts.size, "X01", "with node names " +
            named.layouts.size + " layouts, without " + plain.layouts.size);
        t.diagnostic("with node names, " + units + " units, limit " + limit + ": " + named.states.reduce((a, b) =>
            a + b) + " states, the same " + plain.layouts.size + " layouts");
    }
});
