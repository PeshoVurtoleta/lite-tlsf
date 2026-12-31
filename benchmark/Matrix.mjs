/**
 * Matrix.mjs -- the count runner: fill (B-3), length of a growing range (B-9), copies and buffers (B-10), cost of the
 * bookkeeping (B-4). Counts only: no clock, no load, no date, no path in the result, so two runs write the same bytes.
 *
 *   node Matrix.mjs [--out=results/counts.json] [--only=<regex on job id>] [--check-only]
 *   node Matrix.mjs --job=<id>     a child: prints its rows as one line of JSON
 *
 * One child process per job (section, table, contestant, trace), at most 6 at a time. A check that fails inside a job
 * throws; the parent then exits 1 and writes nothing. The same if a job has no rows or a heap control reads wrong.
 * --check-only runs the jobs with all their checks and writes nothing. The heap part of B-4 is Heap.mjs, run from here
 * as jobs "heap/..."; its raw numbers go to heap-raw.json beside the result (<name>-heap-raw.json when the result has
 * another name than counts.json). Report.mjs makes the tables.
 */
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync, realpathSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { humanwhocodes, memoryAllocator, playcanvas, playcanvasStep, thingCompact, thingNoCompact }
    from "./Adapters.mjs";
import { draft4 } from "./Draft4.mjs";
import { bestFit, bump, firstFit, whole } from "./Foils.mjs";
import { halfFit } from "./HalfFit.mjs";
import { REFUSED, checkSize } from "./Oracle.mjs";
import { pool } from "./Pool.mjs";
import { TRACES, loadTrace } from "./Traces.mjs";

const SELF = fileURLToPath(import.meta.url);
const HERE = dirname(SELF);
const TIMEOUT_MS = 600000; // generous: the host is shared
const PARALLEL = 6;
export const HEAP_PROCESSES = 5;
/** No compiled code: V8 makes and drops it when it likes, and heapUsed moves with it. The objects stay the same. */
const HEAP_FLAGS = ["--expose-gc", "--no-opt", "--no-maglev", "--no-sparkplug", "--no-flush-bytecode",
    "--single-threaded"];
const CHECKED_SEEDS = 4; // these seeds are also checked after every growth and every pack

// --- who stands in which table -------------------------------------------------------------------
class InUnitsOf8 {
    constructor(adapter, length, maxLive) { this.m = adapter.create(length / 8, 0, maxLive); }
    alloc(n) { return this.m.alloc((n + 7) >>> 3); }
    offset(h) { return this.m.offset(h) * 8; }
    size(h) { return this.m.size(h) * 8; }
    free(h) { this.m.free(h); }
    charged(n) { return ((n + 7) >>> 3) * 8; }
    cost() { return this.m.cost(); }
}
/**
 * One of ours among the byte allocators: a unit of 8 B is its alignment. It keeps nothing in the bytes.
 * roundsTo: bytes that a size is a multiple of before the module sees it.
 */
const inUnitsOf8 = (adapter) => ({
    ...adapter, group: "B", label: adapter.label + ", unit 8 B", roundsTo: 8,
    create(length, unitBytes, maxLive) { return new InUnitsOf8(adapter, length, maxLive); },
});
export const firstFitBytes = inUnitsOf8(firstFit);
export const bestFitBytes = inUnitsOf8(bestFit);
export const poolBytes = inUnitsOf8(pool);
export const halfFitBytes = inUnitsOf8(halfFit);

const RANGES = [playcanvas, whole, bump, firstFit, bestFit];
const BYTES = [thingCompact, thingNoCompact, memoryAllocator, humanwhocodes, firstFitBytes, bestFitBytes, poolBytes,
    halfFitBytes];
const ENGINE = [pool, halfFit]; // last in every table
/** unitBytes and stride go to the loader. */
export const FILL_TABLES = {
    R4: { group: "R", unitBytes: 4, stride: 0, contestants: [...RANGES, draft4, ...ENGINE] },
    R4a3: { group: "R", unitBytes: 4, stride: 3, contestants: [...RANGES, ...ENGINE] },
    R4a6: { group: "R", unitBytes: 4, stride: 6, contestants: [...RANGES, ...ENGINE] },
    R4a12: { group: "R", unitBytes: 4, stride: 12, contestants: [...RANGES, ...ENGINE] },
    R32: { group: "R", unitBytes: 32, stride: 0, contestants: [...RANGES, draft4, ...ENGINE], only: ["mesh-32M"] },
    B1: { group: "B", unitBytes: 1, stride: 0, contestants: BYTES },
};
export const COST_TABLES = ["R4", "B1"];
const GROW_UNIT = 4;
/** [start length, how it grows, pack first]. Exact growth: by what is missing. Steps: at least a quarter more. */
const MODES = {
    tight: { exact: true, pack: false }, step: { exact: false, pack: false }, "step+pack": { exact: false, pack: true },
};
export const GROWERS = [
    { adapter: playcanvas, modes: ["tight", "step", "step+pack"] },
    { adapter: playcanvasStep, modes: ["step+pack"] },
    { adapter: whole, modes: ["tight", "step", "step+pack"] },
    { adapter: bump, modes: ["tight", "step", "step+pack"] },
    { adapter: firstFit, modes: ["tight", "step"] },
    { adapter: bestFit, modes: ["tight", "step"] },
    { adapter: pool, modes: ["tight", "step"] },
    { adapter: halfFit, modes: ["tight", "step"] },
];

/**
 * How the runner sees a contestant. Draft 4 is asked in units but has places that are no whole unit, so its places,
 * sizes and range are taken in bytes (scale = bytes per unit) and divided again at the end.
 */
export function viewOf(adapter, table) {
    const inBytes = adapter === draft4;
    const align = table.group === "B" || inBytes ? 8 : 1;
    return {
        adapter, align,
        scale: inBytes ? table.unitBytes : 1,
        tail: inBytes ? 4 : 0, // its closing word, in no block and never free
        sizes: !("size" in adapter.notApplicable),
        // group R without a payload: 0 bytes per unit. Group B works on its real buffer
        create: (length, maxLive) => adapter.create(length, inBytes ? table.unitBytes : table.group === "B" ? 1 : 0,
            maxLive, table.group === "B" ? { align: 8 } : {}),
        at: inBytes ? (inst, h) => inst.byteOffset(h) : (inst, h) => inst.offset(h),
    };
}

// --- the runner's own books ----------------------------------------------------------------------
const where = { trace: "", seed: 0, op: 0 };
function fault(message) { throw new Error(message); }

/** What the runner believes: per id the handle, the place (header included), the block's size and the size asked. */
class Books {
    constructor(seed) {
        const n = seed.ids;
        this.h = new Array(n).fill(undefined);
        this.start = new Int32Array(n);
        this.own = new Int32Array(n);
        this.asked = new Int32Array(n);
        this.list = new Int32Array(n); // ids of the live blocks, in no order
        this.pos = new Int32Array(n);
        this.blocks = 0;
        this.live = 0; // units asked for and live
        this.ownSum = 0; // units in the module's own blocks
    }
    add(id, h, start, own, n) {
        this.h[id] = h;
        this.start[id] = start;
        this.own[id] = own;
        this.asked[id] = n;
        this.pos[id] = this.blocks;
        this.list[this.blocks++] = id;
        this.live += n;
        this.ownSum += own;
    }
    drop(id) {
        const last = this.list[--this.blocks];
        this.list[this.pos[id]] = last;
        this.pos[last] = this.pos[id];
        this.h[id] = undefined;
        this.live -= this.asked[id];
        this.ownSum -= this.own[id];
    }
    /** The live ids, lowest place first. */
    order() {
        const keys = new Float64Array(this.blocks), ids = new Int32Array(this.blocks);
        for (let i = 0; i < this.blocks; i++) keys[i] = this.start[this.list[i]] * 1048576 + i;
        keys.sort();
        for (let i = 0; i < this.blocks; i++) ids[i] = this.list[keys[i] % 1048576];
        return ids;
    }
    highest() {
        let end = 0;
        for (let i = 0; i < this.blocks; i++) {
            const id = this.list[i];
            if (this.start[id] + this.own[id] > end) end = this.start[id] + this.own[id];
        }
        return end;
    }
}

/** Every live block: where it was, big enough, aligned, inside [low, end), on nobody else's place. */
function inspect(view, inst, books, aligns, header, low, end) {
    let at = low;
    for (const id of books.order()) {
        const h = books.h[id], n = books.asked[id], start = view.at(inst, h) - header;
        if (start !== books.start[id]) fault("MOVED: id " + id + " is at " + start + ", known at " + books.start[id]);
        if (view.sizes) {
            const size = inst.size(h);
            if (size < n) fault("SIZE: id " + id + " has " + size + ", asked " + n);
            if (size !== books.own[id]) fault("SIZE: id " + id + " went from " + books.own[id] + " to " + size);
        }
        const a = aligns === null ? 1 : aligns[id];
        if (a > 1) {
            const p = inst.offset(h, a);
            if (p % a !== 0) fault("ALIGN: id " + id + " at " + p + ", asked for a multiple of " + a);
            if (p < start || p + n > start + books.own[id]) fault("RANGE: id " + id + " leaves its own block");
        } else if ((start + header) % view.align !== 0) {
            fault("ALIGN: id " + id + " at " + (start + header) + ", not a multiple of " + view.align);
        }
        if (start < at) fault((at === low ? "RANGE" : "OVERLAP") + ": id " + id + " at " + start + " before " + at);
        at = start + books.own[id];
    }
    if (at > end) fault("RANGE: a block ends at " + at + ", the range at " + end);
}

// --- B-3: fixed length, up to the first refusal --------------------------------------------------
/**
 * Gaps between the pieces (sorted, no overlap), and whether one of them holds `need` units with a header in front of a
 * place that is a multiple of `align`.
 */
function gapsBetween(count, startOf, endOf, low, end, need, header, align) {
    const out = { gaps: 0, largest: 0, holds: false };
    let at = low;
    for (let i = 0; i <= count; i++) {
        const next = i === count ? end : startOf(i), size = next - at;
        if (size > 0) {
            out.gaps++;
            if (size > out.largest) out.largest = size;
            const over = (at + header) % align;
            if ((over === 0 ? at : at + align - over) + need <= next) out.holds = true;
        }
        if (i < count) at = endOf(i);
    }
    return out;
}

/** One seed on one instance, until the first request that is not served, or the end. */
export function runFixed(view, inst, seed, length) {
    const { ops, aligns } = seed, { scale } = view;
    const books = new Books(seed), cost = inst.cost(), header = cost.rangePerBlock;
    const low = cost.rangeFixed, end = length * scale - view.tail;
    let id = 0, request = 0;
    where.op = 0;
    for (let i = 0; i < ops.length; i++) {
        const o = ops[i];
        where.op++;
        if (o < 0) {
            inst.free(books.h[-o - 1]);
            books.drop(-o - 1);
            continue;
        }
        let k = id, n = o;
        if (o === 0) { // a resize: alloc, then free of the old block
            k = ops[i + 1];
            n = ops[i + 2];
            i += 2;
        } else {
            id++;
        }
        request++;
        checkSize(n);
        const a = aligns === null ? 1 : aligns[k];
        const h = a === 1 ? inst.alloc(n) : inst.allocAligned(n, a);
        if (h === REFUSED) {
            inspect(view, inst, books, aligns, header, low, end);
            return { books, refused: { ...judge(view, inst, books, aligns, header, low, end, n, a, length), request } };
        }
        if (o === 0) {
            inst.free(books.h[k]);
            books.drop(k);
        }
        books.add(k, h, view.at(inst, h) - header, view.sizes ? inst.size(h) : inst.charged(n), n);
    }
    inspect(view, inst, books, aligns, header, low, end);
    return { books, refused: null };
}

function judge(view, inst, books, aligns, header, low, end, n, a, length) {
    const ids = books.order(), { scale } = view;
    const from = new Float64Array(ids.length), to = new Float64Array(ids.length);
    for (let i = 0; i < ids.length; i++) { // the units that a live request needs; padding and spare room are gaps
        const id = ids[i], al = aligns === null ? 1 : aligns[id];
        from[i] = al === 1 ? books.start[id] : inst.offset(books.h[id], al);
        to[i] = from[i] + inst.charged(books.asked[id]);
    }
    const align = a === 1 ? view.align : a, need = inst.charged(n);
    const seen = gapsBetween(ids.length, (i) => from[i], (i) => to[i], low, end, need, header, align);
    const own = (size, al) => gapsBetween(ids.length, (i) => books.start[ids[i]],
        (i) => books.start[ids[i]] + books.own[ids[i]], low, end, size, header, al).holds;
    return {
        op: where.op, liveUnits: books.live, liveBlocks: books.blocks, freeUnits: length - books.live,
        largestGap: seen.largest / scale, gaps: seen.gaps, spaceWasThere: seen.holds,
        searchMissed: view.sizes ? own(need, align) : null,
        paddedMissed: view.sizes ? own(need + a - 1, view.align) : null,
        refusedUnits: n, refusedAligned: a !== 1,
    };
}

function fixedJob(tableName, adapter, traceName) {
    const table = FILL_TABLES[tableName], view = viewOf(adapter, table);
    const trace = loadTrace(traceName, { unitBytes: table.unitBytes, stride: table.stride });
    const fill = [], costs = [];
    for (const seed of trace.seeds) {
        where.seed = seed.seed;
        const inst = view.create(trace.length, trace.plannedLive);
        const { books, refused } = runFixed(view, inst, seed, trace.length);
        fill.push(refused === null ? { seed: seed.seed, refused: false }
            : { seed: seed.seed, refused: true, ...refused });
        if (!COST_TABLES.includes(tableName) || refused === null) continue;
        const safe = inst.cost();
        let sum = 0;
        for (let i = 0; i < books.blocks; i++) { // what a block takes and nobody asked for: rounding and spare room
            const id = books.list[i], n = books.asked[id];
            const has = view.sizes ? books.own[id] : inst.charged(n);
            sum += (has - n * view.scale) * (view.scale === 1 ? table.unitBytes : 1);
        }
        const headerBytes = books.blocks * safe.rangePerBlock;
        costs.push({
            seed: seed.seed, liveBlocks: books.blocks, peakBlocks: seed.peakBlocks,
            typedBytesSafe: safe.typedBytes,
            typedBytesAtPeak: view.create(trace.length, seed.peakBlocks).cost().typedBytes,
            rangeFixed: safe.rangeFixed, headerBytes, roundingBytes: sum - headerBytes,
            cpuCopyBytes: safe.cpuCopyBytes,
        });
    }
    const common = { table: tableName, contestant: adapter.name, trace: traceName, label: trace.label, use: trace.use };
    const rows = [{
        section: "B-3", ...common, unitBytes: table.unitBytes, stride: table.stride,
        roundsTo: adapter.roundsTo ?? table.unitBytes, length: trace.length, plannedLive: trace.plannedLive,
        seeds: fill,
    }];
    if (COST_TABLES.includes(tableName)) {
        rows.push({
            section: "B-4", ...common, plannedLive: trace.plannedLive,
            atLeast: !view.sizes, // a block can be larger than charged() says
            seeds: costs,
        });
    }
    return rows;
}

/** larson: nobody who reuses space should have to refuse. A count, not a condition. */
function larsonJob(tableName, adapter) {
    const table = FILL_TABLES[tableName], view = viewOf(adapter, table);
    const trace = loadTrace("larson", { unitBytes: table.unitBytes });
    const seeds = trace.seeds.map((seed) => {
        where.seed = seed.seed;
        const { refused } = runFixed(view, view.create(trace.length, trace.plannedLive), seed, trace.length);
        return { seed: seed.seed, refused: refused !== null, request: refused === null ? null : refused.request };
    });
    return [{ section: "larson", table: tableName, contestant: adapter.name, trace: "larson", label: trace.label,
        use: trace.use, reuses: adapter !== bump, length: trace.length, seeds }];
}

// --- B-9 and B-10: the range grows ---------------------------------------------------------------
function runGrowing(adapter, view, trace, seed, mode, deep) {
    const { ops } = seed, { exact, pack } = MODES[mode];
    let length = exact ? 1 : Math.max(1, Math.floor(trace.length / 4));
    const inst = view.create(length, trace.plannedLive);
    const books = new Books(seed), back = pack ? new Map() : null, rank = pack ? new Int32Array(seed.ids) : null;
    const c = { growths: 0, liveAtGrowth: 0, lengthAtGrowth: 0, passes: 0, moves: 0, unitsMoved: 0,
        resizeCopies: 0, resizeUnits: 0, allocs: 0, unitsAsked: 0 };
    let highest = 0; // highest end since the last pack
    let peakLive = 0, peakBlocks = 0, id = 0;
    let order = null; // ids by place while a full pass runs, null once a report breaks that order

    const look = () => inspect(view, inst, books, null, 0, 0, length);
    const nobodyAt = (k, to, size) => {
        if (order !== null && to <= books.start[k]) {
            const below = rank[k] - 1;
            // everybody above k starts behind its old end, so only the neighbour below can be in the way
            if (below < 0 || books.start[order[below]] + books.own[order[below]] <= to) return true;
        }
        order = null;
        for (let i = 0; i < books.blocks; i++) {
            const q = books.list[i];
            if (q !== k && books.start[q] < to + size && to < books.start[q] + books.own[q]) return false;
        }
        return true;
    };
    const moved = (h, from, to, size) => {
        const k = back.get(h);
        if (k === undefined) fault("MOVE: a report for a handle that is not live");
        if (from !== books.start[k]) fault("MOVE: id " + k + " from " + from + ", known at " + books.start[k]);
        if (size !== books.own[k]) fault("MOVE: id " + k + " with size " + size + ", known " + books.own[k]);
        if (to < 0 || to + size > length) fault("MOVE: id " + k + " to " + to + ", out of the range");
        if (!nobodyAt(k, to, size)) fault("MOVE: id " + k + " to " + to + ", onto another block");
        books.start[k] = to;
        c.moves++;
        c.unitsMoved += size;
    };
    const onePass = () => {
        const before = c.moves;
        c.passes++;
        order = null;
        if (adapter !== playcanvasStep) {
            order = books.order();
            for (let i = 0; i < order.length; i++) rank[order[i]] = i;
        }
        inst.compact(moved);
        highest = books.highest();
        if (deep) look();
        return c.moves - before;
    };
    const serve = (n) => {
        checkSize(n);
        let h = inst.alloc(n);
        if (h !== REFUSED) return h;
        if (pack && length - books.ownSum >= n) {
            if (adapter === playcanvasStep) {
                let some;
                do {
                    some = onePass();
                    h = inst.alloc(n);
                } while (h === REFUSED && some !== 0);
            } else {
                onePass();
                h = inst.alloc(n);
                if (h === REFUSED) fault("PACK: " + n + " units do not fit after a full pass");
            }
            if (h !== REFUSED) return h;
        }
        const freeTail = length - (adapter.mergesClaim ? books.highest() : highest);
        const wanted = n - freeTail, missing = Math.max(1, wanted);
        c.growths++;
        c.liveAtGrowth += books.live;
        c.lengthAtGrowth += length;
        length += exact ? missing : Math.max(missing, Math.ceil(length / 4));
        inst.grow(length);
        if (deep) look();
        h = inst.alloc(n);
        if (h === REFUSED) fault("GROW: " + n + " units do not fit after growing to " + length);
        if (exact && wanted >= 1 && inst.offset(h) + inst.size(h) !== length) {
            fault("GROW: grew too much: the new block ends at " + (inst.offset(h) + inst.size(h)) + " of " + length);
        }
        return h;
    };
    const enter = (k, h, n) => {
        const start = inst.offset(h), own = inst.size(h);
        books.add(k, h, start, own, n);
        if (back !== null) back.set(h, k);
        if (start + own > highest) highest = start + own;
    };
    const leave = (k) => {
        if (back !== null) back.delete(books.h[k]);
        inst.free(books.h[k]);
        books.drop(k);
    };

    where.op = 0;
    for (let i = 0; i < ops.length; i++) {
        const o = ops[i];
        where.op++;
        if (o > 0) {
            enter(id++, serve(o), o);
            c.allocs++;
            c.unitsAsked += o;
            if (books.blocks > peakBlocks) peakBlocks = books.blocks;
        } else if (o < 0) {
            leave(-o - 1);
        } else {
            const k = ops[i + 1], n = ops[i + 2];
            i += 2;
            const h = serve(n);
            if (books.blocks + 1 > peakBlocks) peakBlocks = books.blocks + 1;
            c.resizeCopies++;
            c.resizeUnits += Math.min(n, books.asked[k]);
            c.unitsAsked += n;
            leave(k);
            enter(k, h, n);
        }
        if (books.live > peakLive) peakLive = books.live;
    }
    look();
    if (peakLive !== seed.peakLive) fault("peak live " + peakLive + ", the trace says " + seed.peakLive);
    if (peakBlocks !== seed.peakBlocks) fault("peak blocks " + peakBlocks + ", the trace says " + seed.peakBlocks);
    return { seed: seed.seed, finalLength: length, peakLive, ...c, buffers: c.growths + 1 };
}

function growingJob(name, traceName) {
    const { adapter, modes } = GROWERS.find((g) => g.adapter.name === name);
    const trace = loadTrace(traceName, { unitBytes: GROW_UNIT });
    const view = viewOf(adapter, FILL_TABLES.R4);
    return modes.map((mode) => ({
        section: "B-9", mode, contestant: name, trace: traceName, label: trace.label, use: trace.use,
        unitBytes: GROW_UNIT, startLength: MODES[mode].exact ? 1 : Math.max(1, Math.floor(trace.length / 4)),
        plannedLive: trace.plannedLive,
        seeds: trace.seeds.map((seed, i) => {
            where.seed = seed.seed;
            return runGrowing(adapter, view, trace, seed, mode, i < CHECKED_SEEDS);
        }),
    }));
}

/** No allocator at all: a buffer for every object, a new one for every resize. From the trace alone. */
function oneBufferEach(traceName) {
    const trace = loadTrace(traceName, { unitBytes: GROW_UNIT });
    const seeds = trace.seeds.map(({ seed, ids, ops, peakLive, peakBlocks }) => {
        const size = new Int32Array(ids);
        const c = { buffers: 0, resizeCopies: 0, resizeUnits: 0, unitsAsked: 0 };
        let id = 0;
        for (let i = 0; i < ops.length; i++) {
            if (ops[i] < 0) continue;
            let k = id, n = ops[i];
            if (n === 0) {
                k = ops[i + 1];
                n = ops[i + 2];
                i += 2;
                c.resizeCopies++;
                c.resizeUnits += Math.min(n, size[k]);
            } else {
                id++;
            }
            size[k] = n;
            c.buffers++;
            c.unitsAsked += n;
        }
        return { seed, peakLive, peakBuffers: peakBlocks, ...c };
    });
    return [{ section: "B-9", mode: "oneBufferEach", contestant: "oneBufferEach", trace: traceName, label: trace.label,
        use: trace.use, unitBytes: GROW_UNIT, seeds }];
}

// --- controls of the runner itself ---------------------------------------------------------------
export const CONTROL_TRACE = "nodeperf";
export const CONTROLS = ["refusesTooEarly", "keepsExtra"];
/** PlayCanvas behind a wrapper that is wrong on purpose. The job throws if the runner does not notice. */
function controlJob(name) {
    const table = FILL_TABLES.R4, trace = loadTrace(CONTROL_TRACE, { unitBytes: table.unitBytes });
    const plain = viewOf(playcanvas, table);
    const wrong = {
        refusesTooEarly: (inst) => {
            const alloc = inst.alloc.bind(inst);
            let calls = 0;
            inst.alloc = (n) => (++calls === 500 ? REFUSED : alloc(n));
        },
        keepsExtra: (inst) => {
            const alloc = inst.alloc.bind(inst);
            inst.alloc = (n) => alloc(n + 16);
        },
    }[name];
    let caught = 0;
    const seeds = trace.seeds.map((seed) => {
        where.seed = seed.seed;
        const good = runFixed(plain, plain.create(trace.length, trace.plannedLive), seed, trace.length).refused;
        const inst = plain.create(trace.length, trace.plannedLive);
        wrong(inst);
        const bad = runFixed(plain, inst, seed, trace.length).refused;
        const early = bad.spaceWasThere && bad.searchMissed;
        if (name === "refusesTooEarly" ? early : bad.liveUnits < good.liveUnits) caught++;
        return { seed: seed.seed, liveUnits: bad.liveUnits, liveUnitsWithout: good.liveUnits,
            spaceWasThere: bad.spaceWasThere, searchMissed: bad.searchMissed };
    });
    if (caught !== seeds.length) fault("control " + name + ": noticed on " + caught + " of " + seeds.length + " seeds");
    return [{ section: "control", contestant: name, trace: CONTROL_TRACE, caught, seeds }];
}

// --- jobs ----------------------------------------------------------------------------------------
const FILL_TRACES = TRACES.filter((t) => t.use !== "speed");
const inTable = (name, t) => {
    const table = FILL_TABLES[name];
    return t.groups.includes(table.group) && (table.only === undefined || table.only.includes(t.name));
};
const GROW_TRACES = TRACES.filter((t) => t.groups.includes("R") && t.name !== "larson");
/** Name -> bytes per live block that the measure has to read. */
const HEAP_KNOWN = { objectPerBlock: 56, nothing: 0 };
export const HEAP_CONTROLS = Object.keys(HEAP_KNOWN);

function listJobs() {
    const jobs = [];
    const add = (id, run) => jobs.push({ id, run });
    for (const [name, table] of Object.entries(FILL_TABLES)) {
        for (const t of FILL_TRACES.filter((x) => inTable(name, x))) {
            for (const a of table.contestants) {
                add(["B-3", name, a.name, t.name].join("/"), () => fixedJob(name, a, t.name));
            }
        }
    }
    for (const t of GROW_TRACES) {
        for (const g of GROWERS) {
            add(["B-9", g.adapter.name, t.name].join("/"), () => growingJob(g.adapter.name, t.name));
        }
        add("B-9/oneBufferEach/" + t.name, () => oneBufferEach(t.name));
    }
    for (const name of COST_TABLES) {
        for (const a of FILL_TABLES[name].contestants) {
            add(["larson", name, a.name].join("/"), () => larsonJob(name, a));
        }
    }
    for (const name of CONTROLS) add("control/" + name, () => controlJob(name));
    for (const name of COST_TABLES) {
        for (const c of [...FILL_TABLES[name].contestants.map((a) => a.name), ...HEAP_CONTROLS]) {
            for (let p = 1; p <= HEAP_PROCESSES; p++) add(["heap", name, c, p].join("/"), null);
        }
    }
    return jobs;
}

/** Rows that no job makes: who cannot take part by its own design. */
function fixedRows() {
    return [draft4, ...BYTES.filter((x) => x.roundsTo === undefined)].map((a) => (
        { section: "B-9", contestant: a.name, status: "n/a", reason: a.notApplicable.grow }));
}

/** Five processes per contestant -> one row per trace: whole bytes per live block, median, least and most. */
function heapRows(ids, results) {
    const by = new Map();
    ids.forEach((id, i) => {
        const [section, table, contestant] = id.split("/");
        if (section !== "heap") return;
        const key = table + "/" + contestant;
        if (!by.has(key)) by.set(key, []);
        by.get(key).push(results[i]);
    });
    const rows = [], raw = {}, wrong = [];
    for (const [key, runs] of by) {
        const [table, contestant] = key.split("/");
        raw[key] = runs;
        runs[0].forEach((first, i) => {
            const each = runs.map((r) => r[i]);
            if (each.some((e) => e.liveBlocks !== first.liveBlocks)) fault("heap " + key + ": live blocks differ");
            const sorted = each.map((e) => e.bytes / e.liveBlocks).sort((a, b) => a - b);
            const whole = (x) => Math.round(x) + 0; // + 0: no minus zero
            const known = HEAP_KNOWN[contestant], slack = Math.max(2, 4096 / first.liveBlocks);
            if (known !== undefined && !sorted.every((x) => Math.abs(x - known) <= slack)) {
                wrong.push("heap/" + key + ", " + first.trace + ": reads " + sorted.map(whole) + " B per live block, "
                    + "known are " + known + ", allowed is a difference of " + slack.toFixed(1));
            }
            rows.push({ section: "B-4 heap", table, contestant, trace: first.trace, liveBlocks: first.liveBlocks,
                processes: runs.length, median: whole(sorted[sorted.length >> 1]), least: whole(sorted[0]),
                most: whole(sorted[sorted.length - 1]) });
        });
    }
    return { rows, raw, wrong };
}

// --- parent --------------------------------------------------------------------------------------
function child(id) {
    const file = id.startsWith("heap/") ? [...HEAP_FLAGS, join(HERE, "Heap.mjs")] : [SELF];
    const args = [...file, "--job=" + id];
    return new Promise((done) => {
        execFile(process.execPath, args, { timeout: TIMEOUT_MS, maxBuffer: 1 << 27 }, (error, stdout, stderr) => {
            if (error) {
                return done({ error: error.killed ? "TIMEOUT" : (stderr || error.message).trim().slice(0, 900) });
            }
            try {
                const rows = JSON.parse(stdout);
                done(Array.isArray(rows) && rows.length !== 0 ? rows : { error: "no rows" });
            } catch {
                done({ error: "no JSON: " + stdout.slice(0, 200) });
            }
        });
    });
}

const sha = (file) => createHash("sha256").update(readFileSync(join(HERE, file))).digest("hex");
export const HEAD_FILES = ["Matrix.mjs", "Heap.mjs", "Traces.mjs", "Adapters.mjs", "Foils.mjs", "Draft4.mjs",
    "Pool.mjs", "HalfFit.mjs", "Oracle.mjs", "../Tlsf.js", "package-lock.json", "traces/MANIFEST.json"];
export const PACKAGES = ["@humanwhocodes/memory", "@thi.ng/malloc", "memory-allocator", "playcanvas"];
const version = (name) => JSON.parse(readFileSync(join(HERE, "node_modules", name, "package.json"), "utf8")).version;

/** JSON with 2 spaces, but every seed on one line. */
function text(value) {
    const lines = [];
    const out = JSON.stringify(value, (key, v) => (key === "seeds"
        ? v.map((s) => "@" + (lines.push(JSON.stringify(s)) - 1)) : v), 2);
    return out.replace(/"@(\d+)"/g, (_, i) => lines[i]) + "\n";
}

async function main(options) {
    const pattern = new RegExp(options.only ?? "");
    const ids = listJobs().map((j) => j.id).filter((id) => pattern.test(id));
    if (ids.length === 0) throw new Error("--only matches no job");
    const results = new Array(ids.length);
    let next = 0;
    const worker = async () => {
        while (next < ids.length) { const i = next++; results[i] = await child(ids[i]); }
    };
    await Promise.all(Array.from({ length: Math.min(PARALLEL, ids.length) }, worker));
    let failed = 0;
    ids.forEach((id, i) => {
        if (results[i].error === undefined) return;
        failed++;
        console.log("FAILED " + id + ": " + results[i].error);
    });
    console.log(ids.length + " jobs, " + failed + " failed");
    if (failed !== 0) { process.exitCode = 1; return; }
    const heap = heapRows(ids, results);
    for (const line of heap.wrong) console.log("FAILED " + line);
    if (heap.wrong.length !== 0) { process.exitCode = 1; return; }
    const rows = [...results.filter((_, i) => !ids[i].startsWith("heap/")).flat(), ...heap.rows, ...fixedRows()];
    const file = {
        head: {
            node: process.version, platform: process.platform + " " + process.arch,
            versions: Object.fromEntries(PACKAGES.map((name) => [name, version(name)])),
            sha256: Object.fromEntries(HEAD_FILES.map((name) => [name, sha(name)])),
            heapFlags: HEAP_FLAGS.join(" "),
            only: options.only || null,
        },
        rows,
    };
    if (options["check-only"] !== undefined) return;
    const target = resolve(options.out ?? join(HERE, "results", "counts.json"));
    writeFileSync(target, text(file));
    if (heap.rows.length !== 0) {
        const raw = target.endsWith("/counts.json") ? join(dirname(target), "heap-raw.json")
            : target.replace(/\.json$/, "") + "-heap-raw.json";
        writeFileSync(raw, JSON.stringify(heap.raw) + "\n");
    }
    console.log("rows " + rows.length + ", sha256 " + createHash("sha256").update(text(file)).digest("hex"));
}

function readOptions(allowed) {
    const options = {};
    for (const arg of process.argv.slice(2)) {
        const m = /^--([a-z-]+)(?:=(.*))?$/s.exec(arg);
        if (m === null || !allowed.includes(m[1])) throw new Error("unknown option " + arg + "; there are " + allowed);
        options[m[1]] = m[2] ?? "";
    }
    return options;
}

if (process.argv[1] !== undefined && realpathSync(process.argv[1]) === SELF) {
    const options = readOptions(["out", "only", "check-only", "job"]);
    if (options.job === undefined) {
        await main(options);
    } else {
        const job = listJobs().find((j) => j.id === options.job);
        if (job === undefined || job.run === null) throw new Error("unknown job " + options.job);
        where.trace = options.job;
        try {
            process.stdout.write(JSON.stringify(job.run()));
        } catch (e) {
            e.message += " [" + where.trace + ", seed " + where.seed + ", op " + where.op + "]";
            throw e;
        }
    }
}
