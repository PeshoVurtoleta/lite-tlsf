// The structure check walk(t), O(nodes), and the helpers that all tests share. Imports nothing and shares no code with
// the engine: it reads the fields of an instance and never calls a method, so a broken method cannot hide its damage.
// Every complaint has its row W01 .. W30 in test/oracle.test.mjs. All loops are bounded by the table size in their
// headers: a damaged instance ends in a complaint, never in an endless loop.
// MIT (c) Zahary Shinikchiev <shinikchiev@yahoo.com>

/** The tag of a worn-out node. */
export const DEAD = -1;
/** The largest length, size, alignment and handle. */
export const MAX = 1073741823;
/** The eight tables and the ten numbers of an instance. */
export const TABLES = ["_off", "_prev", "_next", "_fprev", "_fnext", "_tag", "_heads", "_sl"];
export const NUMBERS = ["_length", "_freeUnits", "_liveBlocks", "_freeBlocks", "_maxBlocks", "_worn", "_spare", "_fl",
    "_ib",
    "_mask"];
export const FIELDS = [...TABLES, ...NUMBERS];

/** What a test throws when it has found something. Any other error out of a test is a crash, not a finding. */
export class Found extends Error {}
Found.prototype.name = "Found"; // by name, because a replaced structure check brings its own class

/** Throws Found("<id>: <msg>") unless cond is true. Only true passes: undefined or 1 is a mistake in the test. */
export function must(cond, id, msg) {
    if (cond !== true) throw new Found(id + ": " + msg);
}

/** The class of a size, written again from the rule: one class per unit below 32, then 32 per power of two. */
export function classRef(size) {
    if (size < 32) return size;
    let f = 5;
    while (size >= 2 ** (f + 1)) f++;
    return (f - 4) * 32 + Math.floor(size / 2 ** (f - 5)) - 32;
}

/**
 * Checks the whole structure of instance t. Throws Found("walk: ...") at the first fault, "<id>: walk: ..." with an id.
 * Returns { blocks, live, free, spares, dead, largest, units }: counted from the tables, the last two of free ranges.
 */
export function walk(t, id) {
    const found = (m) => { throw new Found((id === undefined ? "" : id + ": ") + "walk: " + m); };
    const N = t._off.length, role = new Uint8Array(N); // 1 live, 2 free, 3 spare, 4 free and seen in its list
    const inTable = (n) => Number.isInteger(n) && n > 0 && n < N;
    const names = (h, n) => h > 0 && h <= MAX && (h & t._mask) === n && (h >>> t._ib) >= 1;

    const columns = [t._prev, t._next, t._fprev, t._fnext, t._tag];
    if (columns.some((a) => a.length !== N) || t._heads.length !== 32 * t._sl.length) found("table lengths differ");
    if (t._ib !== 32 - Math.clz32(N - 1) || t._mask !== 2 ** t._ib - 1) found("_ib or _mask is wrong: " + t._ib);
    if (t._tag[0] !== 0) found("sentinel tag is " + t._tag[0] + ", want 0");
    if (t._off[0] !== t._length) found("sentinel offset " + t._off[0] + " is not the length " + t._length);

    let spares = 0;
    for (let n = t._spare; n !== 0 && spares <= N; n = t._fnext[n]) {
        if (!inTable(n) || role[n] !== 0) found("spare list broken at " + n);
        if (t._tag[n] >= 0) found("spare node " + n + " has a live handle");
        if (t._tag[n] === DEAD) found("spare node " + n + " is worn out");
        role[n] = 3; spares++;
    }

    const size = new Float64Array(N);
    let at = 0, blocks = 0, prev = 0, live = 0, free = 0, units = 0, largest = 0;
    // Without any block this reads _off[0], the length: a chain that lost all its blocks shows here too.
    if (t._off[t._next[0]] !== 0) found("first block starts at " + t._off[t._next[0]] + ", want 0");
    for (let b = t._next[0]; b !== 0 && blocks <= N; b = t._next[b]) {
        blocks++;
        if (!inTable(b) || role[b] !== 0) found("block chain broken at " + b);
        if (t._prev[b] !== prev) found("block back link wrong at " + b + ": " + t._prev[b] + ", want " + prev);
        size[b] = t._off[t._next[b]] - at;
        if (!(size[b] >= 1)) found("block " + b + " has size " + size[b]);
        if (t._tag[b] >= 0) {
            if (!names(t._tag[b], b)) found("handle of live block " + b + " names another node: " + t._tag[b]);
            role[b] = 1; live++;
        } else {
            if (role[prev] === 2) found("two free blocks side by side at " + b);
            role[b] = 2; free++; units += size[b];
            if (size[b] > largest) largest = size[b];
        }
        at += size[b]; prev = b;
    }
    if (t._prev[0] !== prev) found("sentinel names " + t._prev[0] + " as the last block, want " + prev);
    if (live !== t._liveBlocks) found(live + " live blocks, the counter says " + t._liveBlocks);
    if (free !== t._freeBlocks) found(free + " free blocks, the counter says " + t._freeBlocks);
    if (units !== t._freeUnits) found(units + " free units, the counter says " + t._freeUnits);

    const rows = t._sl.length;
    if ((t._fl >>> rows) !== 0) found("_fl has a bit above row " + (rows - 1) + ": " + t._fl);
    let listed = 0;
    for (let i = 0; i < t._heads.length; i++) {
        const fl = i >>> 5;
        if (((t._sl[fl] >>> (i & 31)) & 1) !== (t._heads[i] !== 0 ? 1 : 0)) found("_sl is wrong at class " + i);
        if (((t._fl >>> fl) & 1) !== (t._sl[fl] !== 0 ? 1 : 0)) found("_fl is wrong at row " + fl);
        let p = 0;
        for (let b = t._heads[i], k = 0; b !== 0 && k <= N; b = t._fnext[b], k++) {
            if (!inTable(b) || role[b] !== 2) found("free list " + i + " holds " + b + ", not an unlisted free block");
            if (t._fprev[b] !== p) found("free list back link wrong at " + b + ": " + t._fprev[b] + ", want " + p);
            if (classRef(size[b]) !== i) found("a block of " + size[b] + " units is in the list of class " + i);
            role[b] = 4; listed++; p = b;
        }
    }
    if (listed !== free) found(listed + " of " + free + " free blocks are in a list");

    // A worn-out node may be nowhere (W25), and its tag names no next handle (W26): ~(-1) is node 0.
    let dead = 0;
    for (let i = 1; i < N; i++) {
        const tag = t._tag[i];
        if (tag === DEAD) { dead++; continue; }
        if (role[i] === 0) found("node " + i + " is lost: in no list and no block");
        if (tag < 0 && !names(~tag, i)) found("next handle of node " + i + " names another node: " + ~tag);
    }
    const limit = N / 2 - 1 - Math.ceil(dead / 2);
    if (dead !== t._worn) found(dead + " worn-out nodes, the counter says " + t._worn);
    if (t._maxBlocks !== limit) found("_maxBlocks is " + t._maxBlocks + ", want " + limit + " with " + dead +
        " worn-out nodes");
    if (live > limit) found(live + " live blocks are more than the limit " + limit);
    return { blocks, live, free, spares, dead, largest, units };
}

/** Everything instance t stores, tables by content. Every own field, so one that comes or goes shows as well. */
export function snap(t) {
    const out = new Map();
    for (const k of Reflect.ownKeys(t)) {
        const v = t[k];
        out.set(k, ArrayBuffer.isView(v) ? v.slice() : v);
    }
    for (const k of FIELDS) if (!out.has(k)) throw new Error("snap: the instance has no field " + k);
    return out;
}

/** Fails row id if instance t differs from the snapshot `before` in any field. Object.is, so -0 in place of 0 shows. */
export function same(t, before, id, what) {
    const changed = (k, a, b) => must(false, id, what + " changed " + k + " from " + show(a) + " to " + show(b));
    const keys = Reflect.ownKeys(t);
    for (const k of keys) if (!before.has(k)) changed(String(k), undefined, t[k]);
    for (const [k, a] of before) {
        const b = t[k];
        if (!ArrayBuffer.isView(a)) { if (!Object.is(a, b) || !keys.includes(k)) changed(String(k), a, b); continue; }
        if (!ArrayBuffer.isView(b) || a.constructor !== b.constructor) changed(k, a, b);
        if (a.length !== b.length) changed(k + ".length", a.length, b.length);
        for (let i = 0; i < a.length; i++) if (!Object.is(a[i], b[i])) changed(k + "[" + i + "]", a[i], b[i]);
    }
}

/** A value as text for a message. Runs no code of the value. */
export function show(v) {
    if (Object.is(v, -0)) return "-0";
    if (typeof v === "string") return "'" + v + "'";
    if (typeof v === "bigint") return v + "n";
    if (typeof v === "symbol") return "a symbol";
    return v !== null && (typeof v === "object" || typeof v === "function") ? "an " + typeof v : String(v);
}

let ran = 0;
const traps = { valueOf() { ran++; return 8; } };
/** How often a valueOf of the objects in BAD has run since the start. */
export const valueOfCalls = () => ran;

/**
 * Values that no numeric argument takes: [{ name, value, zero? }]. `zero: true` marks 0 and -0, the two that are good
 * as a length. The objects turn into 8, a good number, if anyone asks them; valueOfCalls() counts that.
 */
export const BAD = [
    { name: "NaN", value: NaN }, { name: "0.5", value: 0.5 }, { name: "1.5", value: 1.5 },
    { name: "2^30 - 1.5", value: 2 ** 30 - 1.5 }, { name: "0", value: 0, zero: true },
    { name: "-0", value: -0, zero: true },
    { name: "-1", value: -1 }, { name: "-2^31", value: -(2 ** 31) }, { name: "Infinity", value: Infinity },
    { name: "-Infinity", value: -Infinity }, { name: "2^30", value: 2 ** 30 }, { name: "2^31", value: 2 ** 31 },
    { name: "2^32", value: 2 ** 32 }, { name: "2^32 + 16", value: 2 ** 32 + 16 }, { name: "2^53", value: 2 ** 53 },
    { name: "'8'", value: "8" }, { name: "''", value: "" }, { name: "8n", value: 8n }, { name: "null", value: null },
    { name: "undefined", value: undefined }, { name: "true", value: true }, { name: "a symbol", value: Symbol("8") },
    { name: "[]", value: [] }, { name: "[8]", value: [8] }, { name: "{}", value: {} },
    { name: "an object with valueOf", value: { __proto__: traps } },
    { name: "an array with valueOf", value: Object.assign([8], traps) },
    { name: "a function with valueOf", value: Object.assign(() => 8, traps) },
    { name: "a Number object", value: new Number(8) }, { name: "an ArrayBuffer", value: new ArrayBuffer(8) },
    { name: "a Uint8Array", value: new Uint8Array(8) },
];

/** Runs fn and returns { value, err }; err is null if it did not throw. */
export function outcome(fn) {
    try { return { value: fn(), err: null }; } catch (err) { return { value: undefined, err }; }
}

// RangeErrors that the JavaScript engine makes by itself. They are no proof that an argument was checked.
const ENGINE_MADE = /^(Invalid (typed )?array|Array buffer allocation|Maximum |offset is out of|Invalid count value)/;

/**
 * fn must throw an error whose class is exactly Err (null: any error), made by the module and not by the JavaScript
 * engine if it is a RangeError, and without running a valueOf of BAD. Returns the error.
 */
export function mustThrow(fn, Err, id, what) {
    const before = ran, { value, err } = outcome(fn), want = Err === null ? "an error" : "a " + Err.name;
    must(err !== null, id, what + " returned " + show(value) + "; want " + want);
    must(Err === null || err?.constructor === Err, id, what + " threw " + err?.name + ": " + err?.message +
        "; want " + want);
    must(!(err instanceof RangeError && ENGINE_MADE.test(err.message)), id, what + " was not checked: " + err?.message);
    must(ran === before, id, what + " ran valueOf() of its argument");
    return err;
}

/** alloc(size) until it refuses. Returns { handles, end }, end = the refusal. Throws if it does not end. */
export function drain(t, size) {
    const handles = [];
    for (let k = t._off.length; k >= 0; k--) {
        const h = t.alloc(size);
        if (!(h > 0)) return { handles, end: h };
        handles.push(h);
    }
    throw new Found("drain: more live blocks than nodes: " + handles.length);
}

/** Seeded generator r: r() is a number in [0, 1), r(n) a whole number 0 .. n - 1. Same seed, same row of numbers. */
export function rng(seed) {
    let s = seed | 0;
    return (n) => {
        s = (s + 0x6d2b79f5) | 0;
        let z = Math.imul(s ^ (s >>> 15), 1 | s);
        z = (z + Math.imul(z ^ (z >>> 7), 61 | z)) ^ z;
        const u = ((z ^ (z >>> 14)) >>> 0) / 4294967296;
        return n === undefined ? u : Math.floor(u * n);
    };
}

/** The node that a handle names. Says nothing about whether the handle is live. */
export const nodeOf = (t, handle) => handle & t._mask;
