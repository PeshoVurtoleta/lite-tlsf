/**
 * Template.mjs -- the loads of the timing, and one driver per contestant made from one text (METHODOLOGY.md).
 *
 * Use: import { contestant, steadyLoad, openSteady, replayLoad } from "./Template.mjs". Not a program.
 * The loops, the arrays and the checks are the same text for everybody. Only the expressions in CONTESTANTS differ, and
 * they call the RAW module, not the adapter. contestant(name) compiles the driver of that name and no other, so in a
 * process with one contestant every call in it has seen one kind of object.
 * Two contestants are builds of ../Tlsf.js made at run time: twin (the same bytes, another module) and slowed (a chain
 * of 16 multiplications in alloc that the rest of the call has to wait for). Both are checked for their effect.
 * memory-allocator: free() starts an async function. It has no await in it, so its work is done when free() returns;
 * the promises it leaves are drained by Bench.mjs between two passes, outside the clock.
 * MIT (c) Zahary Shinikchiev <shinikchiev@yahoo.com>
 */
import { MemBlock } from "playcanvas/build/playcanvas/src/core/block-allocator.js";
import { humanwhocodes, memoryAllocator, playcanvas, thingCompact, thingNoCompact } from "./Adapters.mjs";
import { firstFit, noop } from "./Foils.mjs";
import { REFUSED, makeRng } from "./Oracle.mjs";
import { engineSource } from "./Pool.mjs";
import { loadTrace } from "./Traces.mjs";
import { RangeAllocator } from "../Tlsf.js";

export const SEED = 20261230;
/** Entries of the prepared lists, a power of two. */
export const LIST = 1 << 18;
const REPLAY_SEEDS = 12;

// --- builds of the engine ------------------------------------------------------------------------
export const dataUrl = (text) => "data:text/javascript;base64," + Buffer.from(text).toString("base64");

/** Text with every edit [old, new] applied. Each old text must occur exactly once, or it throws. */
export function edited(source, edits, name) {
    for (const [from, to] of edits) {
        const hits = source.split(from).length - 1;
        if (hits !== 1) throw new Error(name + ": " + hits + " matches and not 1 for " + JSON.stringify(from));
        source = source.replace(from, () => to);
    }
    return source;
}

const SLOWED = [
    ["        this._worn = 0;\n        this._spare = 0;\n",
        "        this._worn = 0;\n        this._zeros = new Int32Array(64);\n        this._spare = 0;\n"],
    ['return this._refuse("alloc");\n        size |= 0;\n',
        'return this._refuse("alloc");\n        size |= 0;\n        let z = size;\n'
        + "        for (let q = 16; q > 0; q--) z = Math.imul(z ^ q, 0x9e3779b1) ^ (z >>> 15);\n"
        + "        size += this._zeros[z & 63]; // always 0: the rest of the call has to wait for z\n"],
];

/** The check runs on a build of its own, so that the timed one has seen no call but those of its driver. */
async function build(edits, name) {
    const text = edited(engineSource, edits, name);
    const Checked = (await import(dataUrl(text + "// checked\n"))).RangeAllocator;
    const a = new RangeAllocator(4096, 64), b = new Checked(4096, 64), rng = makeRng(SEED), live = [];
    let same = ("_zeros" in b) === (edits.length > 0);
    for (let i = 0; i < 2000 && same; i++) {
        if (live.length === 64 || (live.length > 0 && rng.below(2) === 0)) {
            const h = live.splice(rng.below(live.length), 1)[0];
            a.free(h);
            b.free(h);
        } else {
            const n = 1 + rng.below(100), h = a.alloc(n);
            same = b.alloc(n) === h && (h < 0 || a.offsetOf(h) === b.offsetOf(h));
            if (h > 0) live.push(h);
        }
    }
    const Class = (await import(dataUrl(text))).RangeAllocator;
    if (!same || Class === RangeAllocator) throw new Error(name + ": the edits do not have their effect");
    return Class;
}

// --- who, and what differs -----------------------------------------------------------------------
/** A block was asked for and not given. */
export class Refused extends Error {}
const refuse = (i) => { throw new Refused("refused at step " + i); };
const lost = (i) => { throw new Error("free() did not return true at step " + i); };

/** Did the module say no? Two of them say it with an error of their own. */
export const isRefusal = (name, e) => e instanceof Refused
    || (name === "memoryAllocator" && e.message === "the module wants another buffer")
    || (name === "humanwhocodes" && e instanceof RangeError);

const up8 = (b) => (b + 7) & -8;
const OURS = { alloc: "m.alloc(n)", refused: "h < 0", free: "m.free(f);", held: (m) => m.liveBlocks };
const UNITS = { group: "R", unit: 4, size: (b) => (b + 3) >>> 2 };
const EIGHTS = { group: "B", unit: 8, size: (b) => (b + 7) >>> 3 };
const engine = (length, live) => new RangeAllocator(length, live);
const CANVAS = {
    ...UNITS, alloc: "m.allocate(n)", refused: "h === null", free: "m.free(f);",
    open: (length) => playcanvas.create(length, 0).m,
    held(m) {
        let k = 0;
        for (let b = m._headAll; b !== null; b = b._next) if (!b._free) k++;
        return k;
    },
};
const THING = {
    group: "B", unit: 1, size: (b) => b,
    alloc: "m.malloc(n)", refused: "h === 0", free: "if (m.free(f) !== true) lost(i);",
    held: (m) => m.stats().used.count,
};

/**
 * alloc: from n, the prepared size. refused: about h, the answer. free: ends f. These three go into the driver.
 * unit: bytes. size: bytes -> n, worked out before the clock, the same rounding as in the counted tables.
 * open(length, live): a new module instance, length in units. held: live blocks by the module's own books, or null.
 * fill(m, requests): what a replay does to a new instance before the clock.
 */
export const CONTESTANTS = {
    pool: { ...OURS, ...UNITS, open: engine },
    twin: { ...OURS, ...UNITS, edits: [] },
    slowed: { ...OURS, ...UNITS, edits: SLOWED },
    playcanvas: CANVAS,
    playcanvasWarm: { // only in replays: a spare node for every request, in the list from which the class takes them
        ...CANVAS,
        fill(m, requests) { for (let i = 0; i < requests; i++) m._pool.push(new MemBlock()); },
        nodes(m) { // in use or spare; none is ever dropped
            let k = m._pool.length;
            for (let b = m._headAll; b !== null; b = b._next) k++;
            return k;
        },
    },
    firstFit: {
        ...UNITS, alloc: "m.alloc(n)", refused: "h === REFUSED", free: "m.free(f);",
        open: (length, live) => firstFit.create(length, 0, live),
        held: (m) => m.tag.reduce((k, t) => k + (t > 0 ? 1 : 0), -1), // node 0 has a tag above 0 and is no block
    },
    noop: { ...OURS, ...UNITS, open: (length) => noop.create(length, 0), held: null },
    poolBytes: { ...OURS, ...EIGHTS, open: engine },
    twinBytes: { ...OURS, ...EIGHTS, edits: [] },
    slowedBytes: { ...OURS, ...EIGHTS, edits: SLOWED },
    thingCompact: { ...THING, open: (length) => thingCompact.create(length, 1).m },
    thingNoCompact: { ...THING, open: (length) => thingNoCompact.create(length, 1).m },
    memoryAllocator: {
        group: "B", unit: 1, size: up8, alloc: "m.allocate(n)", refused: "h === null", free: "f.free();",
        open: (length) => memoryAllocator.create(length, 1).m, held: null,
    },
    humanwhocodes: {
        group: "B", unit: 1, size: (b) => up8(b) + 4, alloc: "m.allocate(n)", refused: "h === 0", free: "m.free(f);",
        open: (length) => humanwhocodes.create(length, 1).m,
        held(m) {
            const v = new DataView(m.buffer);
            let k = 0;
            for (let at = 0; at + 4 <= v.byteLength; at += v.getInt32(at) & ~1) {
                if (v.getInt32(at) === 0) break;
                k += v.getInt32(at) & 1;
            }
            return k;
        },
    },
    newUint8Array: {
        group: "B", unit: 1, size: (b) => b, alloc: "new Uint8Array(n)", refused: "h === null", free: "",
        open: () => null, held: null,
    },
};

// --- the driver ----------------------------------------------------------------------------------
/** live has one place more than there are blocks: `newest` keeps its block there, as a program would. */
const LOOPS = `export default (REFUSED, refuse, lost) => ({
    setUpAlloc(m, n) {
        const h = $alloc;
        if ($refused) refuse(0);
        return h;
    },
    setUpFree(m, f, i) {
        $free
    },
    newest(m, sizes, picks, live, from, steps) {
        const mask = sizes.length - 1, last = live.length - 1;
        let at = from;
        for (let i = 0; i < steps; i++) {
            const n = sizes[at];
            at = (at + 1) & mask;
            const h = $alloc;
            if ($refused) refuse(i);
            live[last] = h;
            const f = live[last];
            $free
        }
        return at;
    },
    shuffled(m, sizes, picks, live, from, steps) {
        const mask = sizes.length - 1;
        let at = from;
        for (let i = 0; i < steps; i++) {
            const n = sizes[at], k = picks[at], f = live[k];
            at = (at + 1) & mask;
            $free
            const h = $alloc;
            if ($refused) refuse(i);
            live[k] = h;
        }
        return at;
    },
    replay(m, ops, live, end) {
        let id = 0;
        for (let i = 0; i < end; i++) {
            const n = ops[i];
            if (n > 0) {
                const h = $alloc;
                if ($refused) refuse(i);
                live[id++] = h;
            } else {
                const f = live[-n - 1];
                $free
            }
        }
        return id;
    },
});
`;
export const driverText = (name) => LOOPS.replace(/\$(alloc|refused|free)\b/g, (_, what) => CONTESTANTS[name][what])
    + "// " + name + "\n";

/** The row of CONTESTANTS with its build made and its driver compiled. */
export async function contestant(name) {
    if (!Object.hasOwn(CONTESTANTS, name)) {
        throw new Error("no contestant " + name + "; there are " + Object.keys(CONTESTANTS));
    }
    const c = { name, ...CONTESTANTS[name] };
    if (c.edits !== undefined) {
        const Class = await build(c.edits, name);
        c.open = (length, live) => new Class(length, live);
    }
    return Object.assign(c, (await import(dataUrl(driverText(name)))).default(REFUSED, refuse, lost));
}

// --- the loads -----------------------------------------------------------------------------------
/** n live blocks: sizes for the set-up and for the steps, 16 to 1,024 bytes, and which block a step ends. */
export function steadyLoad(n) {
    const rng = makeRng(SEED + n);
    const bytes = () => 4 * Math.min(256, Math.max(4, Math.round(4 * 64 ** (rng.u32() / 4294967296))));
    const setUp = Int32Array.from({ length: 2 * n }, bytes);
    return {
        n, setUp, length: 4 * setUp.reduce((sum, b) => sum + up8(b), 0),
        sizes: Int32Array.from({ length: LIST }, bytes), picks: Int32Array.from({ length: LIST }, () => rng.below(n)),
    };
}

/** An instance with n live blocks, a free range between any two, free space behind. late() may throw. */
export function openSteady(c, load, late = () => {}) {
    const m = c.open(load.length / c.unit, 2 * load.n), live = [], holes = [];
    for (let i = 0; i < 2 * load.n; i++) {
        (i & 1 ? live : holes).push(c.setUpAlloc(m, c.size(load.setUp[i])));
        if ((i & 255) === 0) late();
    }
    for (let i = 0; i < load.n; i++) {
        c.setUpFree(m, holes[i], i);
        if ((i & 255) === 0) late();
    }
    live.push(0);
    return { m, live };
}

/** The first seeds of a trace, sizes in bytes. */
export function replayLoad(name) {
    const { length, plannedLive, seeds } = loadTrace(name, { unitBytes: 1 });
    if (seeds.some((s) => s.ops.includes(0))) throw new Error(name + " has resizes, the driver has none");
    return { length, plannedLive, seeds: seeds.slice(0, REPLAY_SEEDS) };
}
export const opsFor = (c, ops) => ops.map((v) => (v > 0 ? c.size(v) : v));
/** requests: how many blocks the replay asks for. Only fill() wants to know. */
export function openReplay(c, load, requests = 0) {
    const m = c.open(load.length / c.unit, load.plannedLive);
    c.fill?.(m, requests);
    return m;
}

/** Index of the first op that is refused, or the number of ops. Nothing is timed here. */
export function firstRefusal(c, load, seed) {
    const m = openReplay(c, load), ops = opsFor(c, seed.ops), live = [];
    for (let i = 0; i < ops.length; i++) {
        if (ops[i] < 0) {
            c.setUpFree(m, live[-ops[i] - 1], i);
            continue;
        }
        try {
            live.push(c.setUpAlloc(m, ops[i]));
        } catch (e) {
            if (!isRefusal(c.name, e)) throw e;
            return i;
        }
    }
    return ops.length;
}
