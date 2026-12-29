/**
 * _alloc-child.mjs -- T5: bytes per call of everything that a page does per step, measured in a process of its own.
 *   node --expose-gc --min-semi-space-size=64 --max-semi-space-size=64 _alloc-child.mjs <folder url of the demo files>
 *       [lane ..]                                                                       (no lane named: all of LANES)
 * It measures in rounds: the growth of the heap over a window without a call, then at once over one of CALLS calls.
 * What every call allocates is in every round. What comes only now and then, such as the growth of a list that is
 * kept, can be missing from most rounds and is then not seen. Anything else can move a window up or down: the engine
 * compiles in the background, which can add more than 200,000 bytes to a window, and the reading makes objects of its
 * own, fewer of them later in the process, so an empty window from the start is soon out of date. That is why each
 * round has its own, and why the caller takes the median of the differences. Only the spaces that hold objects are
 * read: compiled code is thrown away at any time, without a collection. A round with a collection does not count.
 * Every lane has its own control, the same loop with one small object per call, measured and judged alike.
 * Prints one JSON line: { calls, lanes: { name: { clean, control, met } } }, clean and control = [[empty, window], ..]
 * in bytes, met = what the lane met. It judges nothing.
 *
 * A new lane is one more entry of LANES: () => ({ one(i), met() }). one = the call to measure, i = 0, 1, 2 ..
 * MIT (c) Zahary Shinikchiev
 */
import { readFileSync } from "node:fs";
import { getHeapSpaceStatistics } from "node:v8";
import { PerformanceObserver } from "node:perf_hooks";

const base = process.argv[2], CALLS = 200000, ROUNDS = 9;
const get = (f) => import(new URL(f, base).href), text = (f) => readFileSync(new URL(f, base), "utf8");
const D = await get("decoder.mjs"), K = await get("kernels.mjs");
const SPACES = new Set(["new_space", "old_space", "new_large_object_space", "large_object_space"]);
let collections = 0;
const observer = new PerformanceObserver((list) => { collections += list.getEntries().length; });
observer.observe({ entryTypes: ["gc"] });

// --- the lanes -----------------------------------------------------------------------------------
/** Four instances for visits() and walks(): two after 2,000 requests, two where alloc(130) reads on behind the head. */
function pools() {
    const after = (length, limit, slots, bits, least) => {
        const w = K.createWorld(new D.RangeAllocator(length, limit), K.createStream(1, slots, bits, least), false);
        for (let i = 0; i < 2000; i++) K.step(w);
        return w.pool;
    };
    /** `holes` free ranges of 128 before the one of 131, all in one list, and no other list used. */
    const walker = (holes) => {
        const pool = new D.RangeAllocator(132 + holes * 129, 2 * holes + 4), last = pool.alloc(131), back = [];
        pool.alloc(1);
        for (let i = 0; i < holes; i++) { back.push(pool.alloc(128)); pool.alloc(1); }
        pool.free(last);
        for (const h of back) pool.free(h);
        return pool;
    };
    return [after(1000, 45, 100, 7, 0), after(3000, 60, 45, 2, 128), walker(5), walker(1)];
}
const sizes = Int32Array.from({ length: 1024 }, (_, i) => (i % 5 === 0 ? 129 + i % 4 : i % 97 === 0 ? 2 ** 30 - 1 - i
    : 1 + i * 7 % 300));
const aligns = Int32Array.from({ length: 1024 }, (_, i) => (i % 89 === 0 ? 2 ** 30 - 1 : 1 + i % 40));
/** call(pool, i) returns a count. met: how often it was above 1. */
function asking(call) {
    const all = pools(), sum = new Int32Array(1), more = new Int32Array(1);
    return { one(i) { const n = call(all[i & 3], i >> 2 & 1023); sum[0] += n; if (n > 1) more[0]++; },
        met: () => ({ more: more[0] }) };
}
function stepWorld() {
    const w = K.createWorld(new D.RangeAllocator(1000, 45), K.createStream(5, 100, 7), true);
    return { one() { K.step(w); }, met: () => ({ noSpace: w.counts[1], noBlocks: w.counts[2] }) };
}
async function pairOf(slots) {
    const P = await get("pair.mjs"), pair = P.createPair(1, slots);
    return { one() { P.stepPair(pair); }, met: () => ({ refused: pair.tlsfCounts[P.REFUSED],
        refusedFirst: pair.firstCounts[P.REFUSED], oneSide: pair.bothCounts[P.ONE_SIDE] }) };
}
/** Plays a trace again and again. A finished run is rewound, which counts as a call. */
async function fillOf(half, trace) {
    const F = await get("fill.mjs"), run = F.createFill(half
        ? await (await get("half-fit.mjs")).loadHalfFit(text("../Tlsf.js")) : D.RangeAllocator, trace);
    const ends = new Int32Array(1);
    return { one() { if (!F.stepFill(run)) { F.rewindFill(run); ends[0]++; } }, met: () => ({ rewinds: ends[0] }) };
}
/**
 * tick() of a scene of the lab page, one or two steps per call. A run that is at its end begins to count again and
 * keeps its blocks, by again(state), which allocates nothing: opening the scene anew would.
 */
async function tickOf(scene, fields, again, met) {
    const L = await get("lab.mjs"), S = L.sceneOf(scene), ends = new Int32Array(1);
    if (S.load !== undefined) await S.load(async (f) => text(f));
    const s = L.open(L.print({ ...L.first(S), ...fields })).state;
    return { one(i) { if (L.tick(s, 1 + (i & 1)) === 0) { again(s); ends[0]++; } },
        met: () => ({ ends: ends[0], ...met(s) }) };
}
async function tickSame(slots) {
    const P = await get("pair.mjs");
    return tickOf("same", { slots }, (s) => { s.pair.bothCounts[P.STEPS] = 0; }, ({ pair }) => ({
        refused: pair.tlsfCounts[P.REFUSED], refusedFirst: pair.firstCounts[P.REFUSED] }));
}
async function tickFull() {
    const F = await get("fill.mjs");
    return tickOf("full", { trace: "grow" }, (s) => { F.rewindFill(s.ours); F.rewindFill(s.theirs); s.at[0] = 0; },
        () => ({}));
}
const frozen = (name) => JSON.parse(text("fills.json")).traces.find((t) => t.name === name);
const LANES = {
    step: () => stepWorld(),
    visits: () => asking((pool, k) => D.visits(pool, sizes[k])),
    visitsAligned: () => asking((pool, k) => D.visits(pool, sizes[k], aligns[k])),
    walks: () => asking((pool, k) => D.walks(pool, sizes[k])),
    pair16: () => pairOf(16),
    pair256: () => pairOf(256),
    fill: () => fillOf(false, frozen("grow")), // the only trace with resizes
    fillHalf: () => fillOf(true, frozen("nodeperf")),
    // by hand: 17 units do not fit beside the 4, so every sixth call or so is a rewind
    rewind: () => fillOf(false, { length: 20, plannedLive: 4, ops: [5, 3, -1, 0, 1, 4, 17] }),
    tickHeap: () => tickOf("heap", {}, (s) => { s.world.counts[0] = s.at[0] = 0; }, ({ world }) => ({
        noSpace: world.counts[1], noBlocks: world.counts[2] })),
    tickSame256: () => tickSame(256),
    tickSame4096: () => tickSame(4096),
    tickFull: () => tickFull(),
};

// --- the measurement -----------------------------------------------------------------------------
const sink = new Array(8).fill(null);
function clean(one, n) { for (let i = 0; i < n; i++) one(i); }
/** Control: the same loop with one small object per call. */
function dirty(one, n) { for (let i = 0; i < n; i++) { one(i); sink[i & 7] = { i }; } }

/** Bytes of objects, young and old. Code and compiler data have spaces of their own and shrink without a collection. */
function objects() {
    let sum = 0;
    for (const s of getHeapSpaceStatistics()) if (SPACES.has(s.space_name)) sum += s.space_used_size;
    return sum;
}
const pause = () => new Promise((r) => setTimeout(r, 5));
/** Bytes that the heap grew by, or NaN if a collection ran. */
async function growth(loop, one, n) {
    globalThis.gc();
    await pause();
    collections = 0;
    const a = objects();
    loop(one, n);
    const b = objects();
    await pause();
    collections += observer.takeRecords().length;
    return collections === 0 ? b - a : NaN;
}
async function rounds(loop, one) {
    const found = [];
    for (let k = 0; k < 3; k++) loop(one, CALLS);
    for (let k = 0; k < ROUNDS; k++) {
        const empty = await growth(loop, one, 0), bytes = await growth(loop, one, CALLS);
        if (!Number.isNaN(empty + bytes)) found.push([empty, bytes]);
    }
    return found;
}
const lanes = {};
for (const name of process.argv.length > 3 ? process.argv.slice(3) : Object.keys(LANES)) {
    if (!Object.hasOwn(LANES, name)) throw new Error("no lane " + name + "; there are " + Object.keys(LANES));
    const lane = await LANES[name]();
    lanes[name] = { clean: await rounds(clean, lane.one), control: await rounds(dirty, lane.one), met: lane.met() };
}
console.log(JSON.stringify({ calls: CALLS, lanes }));
process.exit(0);
