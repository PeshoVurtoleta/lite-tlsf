// A model of the allocator, and the closed search that compares a build with it in every state of short lengths.
// The model is a list of blocks in address order and the free ones by age. It knows no nodes, no links and no bitmaps,
// and shares only the size classes with the structure check. It is written from the rules, not from the engine.
// MIT (c) Zahary Shinikchiev <shinikchiev@yahoo.com>
import { MAX, classRef, must, mustThrow, nodeOf, outcome, walk } from "./walk.mjs";

const NO_SPACE = -1, NO_BLOCKS = -2, NEW = -1;

// --- the model ------------------------------------------------------------------------------------
// A state is { length, limit, blocks: [{ size, handle }], free: [block, ...] }: blocks in address order, handle 0 for a
// free range, `free` with the newest first. States are never changed, a call makes a new one.

/** The state of a new instance. */
export function first(length, limit) {
    const blocks = length === 0 ? [] : [{ size: length, handle: 0 }];
    return { length, limit, blocks, free: [...blocks] };
}

/** `count` blocks from block i on give way to `parts`. New free ranges are the newest, the last one before the gap. */
function replace(s, i, count, parts, length = s.length) {
    const gone = s.blocks.slice(i, i + count);
    return { length, limit: s.limit, blocks: [...s.blocks.slice(0, i), ...parts, ...s.blocks.slice(i + count)],
        free: [...parts.filter((b) => b.handle === 0).reverse(), ...s.free.filter((b) => !gone.includes(b))] };
}
const offsetAt = (s, i) => { let at = 0; for (let k = 0; k < i; k++) at += s.blocks[k].size; return at; };
const liveOf = (s) => s.blocks.length - s.free.length;
const refuse = (code) => ({ code, next: null, made: null });

/** Newest range of the own class if it is large enough, else the newest of the lowest class above, else undefined. */
function pick(s, need) {
    const own = classRef(need), head = s.free.find((b) => classRef(b.size) === own);
    if (head !== undefined && head.size >= need) return head;
    const above = s.free.map((b) => classRef(b.size)).filter((c) => c > own);
    return above.length === 0 ? undefined : s.free.find((b) => classRef(b.size) === Math.min(...above));
}
function carve(s, range, gap, size) {
    const made = { size, handle: NEW }, rest = range.size - gap - size;
    const parts = [made];
    if (gap > 0) parts.unshift({ size: gap, handle: 0 });
    if (rest > 0) parts.push({ size: rest, handle: 0 });
    return { code: 0, next: replace(s, s.blocks.indexOf(range), 1, parts), made };
}

// Calls are [name, a, b]; free takes the place of a live block in address order, not its handle.
const RULES = {
    alloc(s, size) {
        const range = pick(s, size) ?? s.free.find((b) => classRef(b.size) === classRef(size) && b.size >= size);
        return range === undefined ? refuse(NO_SPACE) : carve(s, range, 0, size);
    },
    allocAligned(s, size, align) {
        const need = size + align - 1, top = Math.max(...s.free.map((b) => classRef(b.size)));
        const range = (need > s.length ? undefined : pick(s, need)) ?? s.free.find((b) => classRef(b.size) === top);
        if (range === undefined) return refuse(NO_SPACE);
        const at = offsetAt(s, s.blocks.indexOf(range)), gap = Math.ceil(at / align) * align - at;
        return gap + size > range.size ? refuse(NO_SPACE) : carve(s, range, gap, size);
    },
    free(s, i) {
        const isFree = (k) => s.blocks[k]?.handle === 0;
        const from = isFree(i - 1) ? i - 1 : i, to = isFree(i + 1) ? i + 1 : i;
        let size = 0;
        for (let k = from; k <= to; k++) size += s.blocks[k].size;
        return { code: 0, next: replace(s, from, to - from + 1, [{ size, handle: 0 }]), made: null };
    },
    grow(s, length) {
        const more = length - s.length, end = s.blocks.length, last = s.blocks[end - 1];
        if (more === 0) return { code: 0, next: s, made: null };
        const next = last?.handle === 0
            ? replace(s, end - 1, 1, [{ size: last.size + more, handle: 0 }], length)
            : replace(s, end, 0, [{ size: more, handle: 0 }], length);
        return { code: 0, next, made: null };
    },
    reset(s) { return { code: 0, next: first(s.length, s.limit), made: null }; },
};

/** What the call has to do: { code, next, made }. code -1 or -2 = refused; made = the new block, its handle unknown. */
export const predict = (s, [name, a, b]) => RULES[name](s, a, b);

/** Compares every table and number of instance t with state s. Returns "" or the first difference. No wear here. */
export function compare(t, s) {
    const N = t._off.length, used = new Uint8Array(N), nodes = [];
    let at = 0, prev = 0, n = t._next[0], units = 0;
    for (const { size, handle } of s.blocks) {
        const who = "block " + nodes.length;
        if (!(n > 0 && n < N) || used[n] !== 0) return who + " is missing, the chain goes to node " + n;
        used[n] = 1; nodes.push(n);
        if (t._off[n] !== at) return who + " starts at " + t._off[n] + ", want " + at;
        if (t._prev[n] !== prev) return who + " has the back link " + t._prev[n] + ", want " + prev;
        if (handle !== 0 ? t._tag[n] !== handle : t._tag[n] >= 0) {
            return who + " has the tag " + t._tag[n] + ", want " + (handle || "a free one");
        }
        if (handle === 0) units += size;
        at += size; prev = n; n = t._next[n];
    }
    if (n !== 0 || t._prev[0] !== prev) return "the chain does not end behind block " + (nodes.length - 1);
    if (t._length !== s.length || t._off[0] !== s.length || at !== s.length) return "length " + t._length + "/" +
        t._off[0] + ", want " + s.length;

    const lists = new Map(), rows = new Int32Array(t._sl.length);
    for (const b of s.free) {
        const c = classRef(b.size);
        if (!lists.has(c)) lists.set(c, []);
        lists.get(c).push(nodes[s.blocks.indexOf(b)]);
    }
    let heads = 0, fl = 0;
    for (let c = 0; c < t._heads.length; c++) if (t._heads[c] !== 0) heads++;
    if (heads !== lists.size) return heads + " lists in use, want " + lists.size;
    for (const [c, list] of lists) {
        if (t._heads[c] !== list[0]) return "list " + c + " starts with node " + t._heads[c] + ", want " + list[0];
        for (let k = 0; k < list.length; k++) {
            const back = list[k - 1] ?? 0, on = list[k + 1] ?? 0;
            if (t._fnext[list[k]] !== on) return "place " + k + " of list " + c + " goes on to " + t._fnext[list[k]] +
                ", want " + on;
            if (t._fprev[list[k]] !== back) return "place " + k + " of list " + c + " goes back to " +
                t._fprev[list[k]] + ", want " + back;
        }
        rows[c >>> 5] |= 1 << (c & 31); fl |= 1 << (c >>> 5);
    }
    for (let r = 0; r < rows.length; r++) if (t._sl[r] !== rows[r]) return "_sl[" + r + "] is " + t._sl[r];
    if (t._fl !== fl) return "_fl is " + t._fl + ", want " + fl;

    let spares = 0;
    for (let k = t._spare; k !== 0; k = t._fnext[k], spares++) {
        if (!(k > 0 && k < N) || used[k] !== 0) return "the spare list is broken at node " + k;
        used[k] = 1;
    }
    if (spares !== N - 1 - nodes.length) return spares + " spare nodes, want " + (N - 1 - nodes.length);
    if (t._worn !== 0 || t._maxBlocks !== s.limit) return "worn " + t._worn + ", limit " + t._maxBlocks;
    if (t._liveBlocks !== liveOf(s) || t._freeBlocks !== s.free.length || t._freeUnits !== units) return "counters " +
        [t._liveBlocks, t._freeBlocks, t._freeUnits] + ", want " + [liveOf(s), s.free.length, units];
    return "";
}

// --- the separate count ---------------------------------------------------------------------------

/**
 * How many well-formed states a length has with at most `limit` live blocks. By counting alone: no engine, no structure
 * check and no model is asked, and nothing is listed. Take b live blocks and f free ranges with u units in all.
 *  - No two free ranges touch, so each has one of the b + 1 places between live blocks to itself: C(b + 1, f) ways.
 *  - The live blocks share the other length - u units: C(length - u - 1, b - 1) ways.
 *  - Below 32 units every size has its own list. Sizes z1 .. zf in address order can be written in f! / (m1! m2! ..)
 *    ways for one choice of sizes, where mi of them are equal, and a list of mi ranges has mi! orders. The product is
 *    f! for each way to write u as a sum of f sizes without order: f! * parts(u, f).
 */
export function wellFormed(length, limit) {
    must(length < 32, "count", "from 32 units on a list holds more than one size");
    if (length === 0) return 1;
    let sum = 0;
    for (let b = 0; b <= Math.min(length, limit); b++) for (let f = 0; f <= b + 1; f++) {
        for (let u = f; u <= length; u++) {
            sum += choose(b + 1, f) * factorial(f) * parts(u, f) * sums(length - u, b);
        }
    }
    return sum;
}
const factorial = (n) => (n < 2 ? 1 : n * factorial(n - 1));
const choose = (n, k) => (k < 0 || k > n ? 0 : k === 0 ? 1 : (choose(n - 1, k - 1) * n) / k);
/** Ways to write n as a sum of k whole numbers above 0, order counts. */
const sums = (n, k) => (k === 0 ? (n === 0 ? 1 : 0) : choose(n - 1, k - 1));
/** The same without order: either one of them is 1, or 1 can be taken from each. */
const parts = (n, k) => (k === 0 ? (n === 0 ? 1 : 0) : n < k ? 0 : parts(n - 1, k - 1) + parts(n - k, k));

// --- the closed search ----------------------------------------------------------------------------

/** One number per state: for each unit 0 = goes on, 1 = a live block starts, 2 + k = the range at place k of a list. */
function keyOf(s, units) {
    const radix = 2 + Math.floor((units + 1) / 2);
    let key = 0;
    for (const b of s.blocks) {
        let digit = 1;
        if (b.handle === 0) digit = 2 + s.free.slice(0, s.free.indexOf(b)).filter((o) => o.size === b.size).length;
        key = key * radix + digit;
        for (let k = 1; k < b.size; k++) key *= radix;
    }
    return key * (units + 1) + s.length;
}
const chain = (from, links) => { const out = []; for (let n = from; n !== 0; n = links[n]) out.push(n); return out; };
const text = ([name, a, b]) => name + "(" + [a, b].filter((v) => v !== undefined).join(", ") + ")" +
    (name === "free" ? " by place" : "");

/** Copies of all own fields, to put back and to compare. */
class Saved {
    constructor(t) {
        const keys = Reflect.ownKeys(t);
        this.t = t; this.count = keys.length;
        this.tables = keys.filter((k) => ArrayBuffer.isView(t[k])).map((k) => [k, t[k], t[k].slice()]);
        this.numbers = keys.filter((k) => !ArrayBuffer.isView(t[k])).map((k) => [k, t[k]]);
        this.tag = this.tables.find(([k]) => k === "_tag")[2];
    }
    restore() {
        for (const [, table, copy] of this.tables) table.set(copy);
        for (const [k, v] of this.numbers) this.t[k] = v;
    }
    /** "" or the name of the first field that differs. */
    changed() {
        const { t } = this;
        for (const [k, v] of this.numbers) if (!Object.is(t[k], v)) return k;
        for (const [k, table, copy] of this.tables) {
            if (t[k] !== table) return k;
            for (let i = 0; i < copy.length; i++) if (table[i] !== copy[i]) return k + "[" + i + "]";
        }
        return Reflect.ownKeys(t).length === this.count ? "" : "the list of fields";
    }
}

/**
 * Visits every state that valid calls reach from new instances of length 0 .. units with this limit, and makes every
 * call in each of them. A state is only ever built by the calls that led to it, on a new instance. Throws Found at the
 * first difference from the model, with the shortest way there. Otherwise returns
 * { units, limit, states: [per length], calls, noSpace, noBlocks, gaps, grown, ran, layouts }; ran = valid calls per
 * method, with those that free the only live block (lastLive) and the block at the end (atEnd).
 *
 * Left out of a state: which node carries what and the order of the spare nodes (only names; named: true keeps them),
 * and how often a node was used (far from worn out here). Up to 7 units the refused calls are tried in full and the
 * structure check runs after every call; above that it runs once per state, and one dead handle per node is tried.
 */
export function search(Cls, units, limit, id, { named = false } = {}) {
    must(Number.isInteger(units) && units >= 1 && units <= 13, id, "units " + units + " is not 1 .. 13");
    const full = units <= 7, step = 2 ** (32 - Math.clz32(2 * limit + 1));
    const found = new Map(), list = []; // a state: { from: index or -1, call }
    const out = { units, limit, states: new Array(units + 1).fill(0), calls: 0, noSpace: 0, noBlocks: 0, gaps: 0,
        grown: 0, layouts: new Set(),
        ran: { alloc: 0, allocAligned: 0, free: 0, grow: 0, reset: 0, lastLive: 0, atEnd: 0 } };
    let here = -1, now = "", turn = 0;
    const add = (t, s, from, call) => {
        const plain = keyOf(s, units);
        const key = named ? [plain, chain(t._next[0], t._next), chain(t._spare, t._fnext)].join("|") : plain;
        if (found.has(key)) return;
        found.set(key, list.length); list.push({ from, call }); out.states[s.length]++; out.layouts.add(plain);
    };
    const wayTo = (i) => { const way = []; for (; i >= 0; i = list[i].from) way.unshift(list[i].call); return way; };

    /** A valid call. A RangeError out of it is a finding; any other error is a crash and goes on as it is. */
    const ask = (t, s, [name, a, b]) => {
        const { value, err } = outcome(() => (name === "free" ? t.free(s.blocks[a].handle) : t[name](a, b)));
        if (err !== null && !(err instanceof RangeError)) throw err;
        must(err === null, id, "threw " + err?.message);
        return value;
    };
    const build = (i) => {
        const [root, ...way] = wayTo(i);
        const t = new Cls(root[1], limit);
        let s = first(root[1], limit);
        for (const call of way) {
            const want = predict(s, call), r = ask(t, s, call);
            if (want.made !== null) want.made.handle = r;
            s = want.next;
        }
        return { t, s };
    };
    const good = (diff) => must(diff === "", id, diff);

    const stack = Error.stackTraceLimit;
    Error.stackTraceLimit = 0; // millions of refused calls
    try {
        for (let length = 0; length <= units; length++) {
            now = "new RangeAllocator(" + length + ", " + limit + ")";
            const t = new Cls(length, limit), s = first(length, limit);
            good(compare(t, s)); walk(t, id);
            add(t, s, -1, ["new", length]);
        }
        for (here = 0; here < list.length; here++) {
            now = "the same calls again";
            const { t, s } = build(here);
            good(compare(t, s)); walk(t, id);
            const saved = new Saved(t), live = s.blocks.map((b, i) => i).filter((i) => s.blocks[i].handle !== 0);

            const calls = [["reset"]];
            for (const size of [...Array.from({ length: s.length + 1 }, (_, i) => i + 1), units + 2, MAX]) {
                calls.push(["alloc", size]);
                for (let align = 1; align <= units + 1; align++) calls.push(["allocAligned", size, align]);
                calls.push(["allocAligned", size, MAX]);
            }
            for (const i of live) calls.push(["free", i]);
            for (let length = s.length; length <= units; length++) calls.push(["grow", length]);

            for (const call of calls) {
                now = text(call); out.calls++;
                const [name, size, align = 1] = call, isAlloc = name.startsWith("alloc");
                const want = predict(s, call), r = ask(t, s, call);
                out.ran[name]++;
                if (name === "free" && live.length === 1) out.ran.lastLive++;
                if (name === "free" && size === s.blocks.length - 1) out.ran.atEnd++;
                if (isAlloc) {
                    const largest = Math.max(0, ...s.free.map((b) => b.size));
                    const isFull = live.length >= limit;
                    // With no block left and no range either, both answers are allowed.
                    if (isFull ? r === NO_BLOCKS || (r === NO_SPACE && want.code === NO_SPACE) : r === NO_SPACE &&
                        want.code === NO_SPACE) {
                        if (r === NO_SPACE) must(largest < size + align - 1, id, "-1 with a free range of " + largest);
                        out[r === NO_SPACE ? "noSpace" : "noBlocks"]++;
                        good(saved.changed() && "a refusal changed " + saved.changed());
                        continue;
                    }
                    must(!isFull && want.code === 0 && typeof r === "number" && r > 0, id, "returned " + String(r) +
                        ", want " + (isFull ? NO_BLOCKS : want.code || "a handle"));
                    want.made.handle = r;
                    // What a caller relies on, without the model's choice of a range.
                    const at = t.offsetOf(r);
                    must(at % align === 0 && t.sizeOf(r) === size, id, "gave " + at + "+" + t.sizeOf(r));
                    must(s.free.some((b) => { const o = offsetAt(s, s.blocks.indexOf(b)); return o <= at &&
                        at + size <= o + b.size; }), id, "gave units in use: " + at + "+" + size);
                    if (want.next.free.length > s.free.length) out.gaps++;
                } else must(r === undefined, id, "returned " + String(r));
                if (want.next === s) { good(saved.changed() && "changed " + saved.changed()); continue; }
                if (name === "grow") out.grown++;
                good(compare(t, want.next));
                if (full) walk(t, id);
                for (let n = 1; n < saved.tag.length; n++) { // only the handles of this call begin or end
                    const was = saved.tag[n];
                    const ends = was > 0 && (name === "reset" || (name === "free" && was === s.blocks[size].handle));
                    const tag = ends ? ~(was + step) : isAlloc && nodeOf(t, r) === n ? ~was : was;
                    must(t._tag[n] === tag, id, "tag of node " + n + " is " + t._tag[n] + ", want " + tag);
                }
                add(t, want.next, here, call);
                saved.restore();
            }

            now = "reads";
            const free = s.free.reduce((sum, b) => sum + b.size, 0);
            for (const [name, want] of [["length", s.length], ["usedUnits", s.length - free], ["freeUnits", free],
                ["liveBlocks", live.length], ["freeBlocks", s.free.length], ["maxBlocks", limit]]) {
                must(t[name] === want, id, name + " is " + t[name] + ", want " + want);
            }
            for (const i of live) {
                const { handle, size } = s.blocks[i];
                must(t.offsetOf(handle) === offsetAt(s, i) && t.sizeOf(handle) === size && t.isLive(handle) === true,
                    id, "block " + i + " reads " + t.offsetOf(handle) + "+" + t.sizeOf(handle));
            }

            now = "a refused call";
            const no = (fn, what) => { out.calls++; mustThrow(fn, RangeError, id, what); };
            for (let n = 1; n < saved.tag.length; n++) { // the generations beside the present or the next handle
                const tag = saved.tag[n], own = tag < 0 ? ~tag : tag;
                const dead = [own + step, own - step, own].filter((h) => h >= step && h !== tag);
                const tries = [];
                for (const h of dead) for (const m of ["free", "offsetOf", "sizeOf"]) tries.push([m, h]);
                for (const [m, h] of full ? tries : [tries[turn++ % tries.length]]) {
                    no(() => t[m](h), m + " of the dead handle " + h);
                    must(t.isLive(h) === false, id, "isLive of the dead handle " + h);
                }
            }
            if (s.length > 0) no(() => t.grow(s.length - 1), "grow(" + (s.length - 1) + ")");
            if (full) for (const v of [0, -1, 1.5, NaN, "1", null, undefined, 2 ** 30, 2 ** 32 + 1]) {
                no(() => t.alloc(v), "alloc(" + v + ")");
                no(() => t.allocAligned(v, 1), "allocAligned(" + v + ", 1)");
                no(() => t.allocAligned(1, v), "allocAligned(1, " + v + ")");
                no(() => t.free(v), "free(" + v + ")");
                if (v !== 0) no(() => t.grow(v), "grow(" + v + ")");
            }
            good(saved.changed() && "changed " + saved.changed());
        }
        now = "";
    } catch (err) {
        if (err?.name !== "Found") throw err;
        const way = here < 0 ? "" : "after new RangeAllocator(" + wayTo(here)[0][1] + ", " + limit + ")" +
            wayTo(here).slice(1).map((c) => ", " + text(c)).join("") + ": ";
        err.message = id + ": " + way + now + ": " + err.message.replace(id + ": ", "");
        throw err;
    } finally { Error.stackTraceLimit = stack; }
    return out;
}

/** The states of one search against the separate count: equal if every layout has room for its blocks, else a bound. */
export function judge(result, id) {
    const { units, limit, ran, noSpace, noBlocks, grown, gaps } = result, never = [];
    for (const [k, n] of Object.entries({ ...ran, noSpace, noBlocks, grown })) if (!(n > 0)) never.push(k);
    if (units >= 4 && limit >= 2 && !(gaps > 0)) never.push("gaps"); // [live 1 | free 3], a block at offset 2
    must(never.length === 0, id, "units " + units + ", limit " + limit + ": it never came to " + never.join(", "));
    return result.states.map((states, length) => {
        const count = wellFormed(length, result.limit), exact = result.limit >= length;
        must(states > 0 && (exact ? states === count : states <= count), id, "length " + length + ", limit " +
            result.limit + ": " + states + " states, the separate count says " + (exact ? "" : "at most ") + count);
        return { length, limit: result.limit, states, count, exact };
    });
}
