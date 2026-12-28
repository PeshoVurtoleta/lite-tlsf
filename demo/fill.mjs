/**
 * fill.mjs -- plays one frozen trace on one build of the allocator, up to the first request that finds no space.
 * The replay is that of runFixed in benchmark/Matrix.mjs: a resize is an alloc, then the free of the old block.
 *
 * trace: { length, plannedLive, ops }. ops as in benchmark/Traces.mjs: n > 0 = alloc n (ids count up from 0); n < 0 =
 * free id -n - 1; 0, id, n = resize id to n. An alloc and a resize are requests, a free is none.
 *
 * The run that createFill returns:
 *   count      requests served so far
 *   curve      curve[k] for k < count: live units after request k + 1. At a refusal curve[count] is written too: the
 *              live units at that moment, where the end mark belongs
 *   live       live units now
 *   refused    0, or the size that found no space
 *   done       a refusal, or the trace is at its end
 *   at         numbers of ops used up, the refused request included
 *   pool, ops, handles, sizes, ids, Class   the instance, the trace, a handle and a size per id, the next id, the build
 * stepFill and rewindFill allocate nothing. createFill and why are cold.
 * MIT (c) Zahary Shinikchiev
 */
import { NO_SPACE, RangeAllocator, chain, listOf, sizesOf } from "./decoder.mjs";
import { halfSizesOf, isHalfFit } from "./half-fit.mjs";

/** Requests and ids of a trace. Throws if it frees or resizes something that is not live, or if an op is cut off. */
function measure(ops) {
    const live = []; // per id
    let requests = 0;
    const bad = (i) => { throw new Error("[demo] fill: the trace is not well formed at number " + i); };
    for (let i = 0; i < ops.length; i++) {
        const o = ops[i];
        if (o < 0) {
            if (live[-o - 1] !== true) bad(i);
            live[-o - 1] = false;
            continue;
        }
        if (o === 0) {
            if (i + 2 >= ops.length || live[ops[i + 1]] !== true || ops[i + 2] < 1) bad(i);
            i += 2;
        } else {
            live.push(true);
        }
        requests++;
    }
    return { requests, ids: live.length };
}

export function createFill(Class, trace) {
    const ops = Int32Array.from(trace.ops), { requests, ids } = measure(ops);
    for (let i = 0; i < ops.length; i++) {
        if (ops[i] !== trace.ops[i]) throw new Error("[demo] fill: no whole number of 32 bits at number " + i);
    }
    return {
        pool: new Class(trace.length, trace.plannedLive), Class, ops,
        handles: new Int32Array(ids), sizes: new Int32Array(ids), curve: new Float64Array(requests),
        at: 0, ids: 0, count: 0, live: 0, refused: 0, done: ops.length === 0,
    };
}

function throwAnswer(run, h) {
    throw new Error("[demo] fill: alloc answered " + String(h) + " at request " + (run.count + 1));
}

/** Plays one op. Returns false, and does nothing, once the run is done. */
export function stepFill(run) {
    if (run.done) return false;
    const ops = run.ops, handles = run.handles, sizes = run.sizes, pool = run.pool;
    const i = run.at, o = ops[i];
    let next = i + 1;
    if (o < 0) {
        const id = -o - 1;
        pool.free(handles[id]);
        run.live -= sizes[id];
        handles[id] = 0;
        sizes[id] = 0;
    } else {
        const resize = o === 0;
        const id = resize ? ops[i + 1] : run.ids, size = resize ? ops[i + 2] : o;
        if (resize) next = i + 3;
        const h = pool.alloc(size);
        if (h === NO_SPACE) {
            run.curve[run.count] = run.live;
            run.refused = size;
            run.at = next;
            run.done = true;
            return true;
        }
        if (!(h > 0)) throwAnswer(run, h); // -2 as well: the trace says how many blocks it needs
        if (resize) pool.free(handles[id]);
        else run.ids = id + 1;
        run.live += size - sizes[id]; // 0 for a new id
        handles[id] = h;
        sizes[id] = size;
        run.curve[run.count] = run.live;
        run.count++;
    }
    run.at = next;
    if (next === ops.length) run.done = true;
    return true;
}

/** Back to the start, on the same instance and in the same tables. Only the handle numbers differ in the next run. */
export function rewindFill(run) {
    run.pool.reset();
    run.handles.fill(0);
    run.sizes.fill(0);
    run.curve.fill(0);
    run.at = run.ids = run.count = run.live = run.refused = 0;
    run.done = run.ops.length === 0;
}

/**
 * Why the request was refused, read from the instance and not from the books of the run; null without a refusal.
 * size: units asked for. freeUnits, freeRanges, largest: all the free units, in how many ranges, the largest of them.
 * list: [lo, hi], the sizes that share a list with the request in this build. alloc goes through that list, and every
 * list above it is empty.
 */
export function why(run) {
    if (run.refused === 0) return null;
    const half = isHalfFit(run.Class);
    if (!half && run.Class !== RangeAllocator) throw new Error("[demo] fill: no words for the lists of this build");
    const c = chain(run.pool);
    let freeUnits = 0, freeRanges = 0, largest = 0;
    for (let i = 0; i < c.size.length; i++) {
        if (c.live[i] === 1) continue;
        freeRanges++;
        freeUnits += c.size[i];
        if (c.size[i] > largest) largest = c.size[i];
    }
    const size = run.refused;
    return { size, freeUnits, freeRanges, largest, list: half ? halfSizesOf(size) : sizesOf(listOf(size)) };
}
