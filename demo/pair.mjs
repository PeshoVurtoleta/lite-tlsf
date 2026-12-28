/**
 * pair.mjs -- scene 02: one stream of requests, played on lite-tlsf and on the first-fit foil at the same time, and the
 * counts of both. Without aligned requests, because first fit has no search for them. Counts only, no times.
 *
 * createPair(seed, slots) returns
 *   stream      the one stream that both sides play (kernels.mjs)
 *   tlsf        the world of lite-tlsf: { pool: RangeAllocator, handles, answer, .. } of createWorld
 *   first       the world of first fit: { pool: FirstFit, handles, answer, .. }
 *   tlsfCounts  Float64Array of COUNTS numbers, read with REQUESTS, LAST, MOST, SUM, REFUSED, OVER_TWO, WALKED
 *   firstCounts the same for first fit; its WALKED stays 0, since all it does is walk
 *   bothCounts  Float64Array of 3 numbers, read with STEPS, ONE_SIDE, HELD_APART
 * Strips: chain(pair.tlsf.pool) of decoder.mjs and firstFitSnapshot(pair.first.pool) of first-fit.mjs.
 * MIT (c) Zahary Shinikchiev
 */
import { RangeAllocator, visits, walks } from "./decoder.mjs";
import { FirstFit } from "./first-fit.mjs";
import { FREE, KIND, SIZE, SLOT, applyOp, createStream, createWorld, nextOp } from "./kernels.mjs";

/** What the page offers. The range has PER_SLOT units per slot, sizes are 1 .. 2^SIZE_BITS: fixed before any run. */
export const SLOTS = Object.freeze([16, 256, 4096, 16384]);
export const PER_SLOT = 10, SIZE_BITS = 7;

/**
 * Fields of tlsfCounts and firstCounts. REQUESTS: calls of alloc. LAST, MOST, SUM: free blocks looked at in the last of
 * them, the most in one, and in all together (mean = SUM / REQUESTS). REFUSED: answers -1 or -2. OVER_TWO: requests
 * that looked at more than two. WALKED: requests in which lite-tlsf read on behind the head of its own list.
 */
export const REQUESTS = 0, LAST = 1, MOST = 2, SUM = 3, REFUSED = 4, OVER_TWO = 5, WALKED = 6, COUNTS = 7;
/**
 * Fields of bothCounts. STEPS: requests and frees. ONE_SIDE: requests that one side granted and the other refused.
 * HELD_APART: blocks that only one side holds now.
 */
export const STEPS = 0, ONE_SIDE = 1, HELD_APART = 2;

export function createPair(seed, slots) {
    const length = PER_SLOT * slots;
    const pool = new RangeAllocator(length, slots); // first, because it refuses a bad number of slots
    const stream = createStream(seed, slots, SIZE_BITS, 0, true);
    return {
        stream,
        tlsf: createWorld(pool, stream, false),
        first: createWorld(new FirstFit(length, slots), stream, false),
        tlsfCounts: new Float64Array(COUNTS),
        firstCounts: new Float64Array(COUNTS),
        bothCounts: new Float64Array(3),
    };
}

/** One request took `looks` looks and was granted or not. */
function count(sums, looks, granted) {
    sums[REQUESTS]++;
    sums[LAST] = looks;
    if (looks > sums[MOST]) sums[MOST] = looks;
    sums[SUM] += looks;
    if (looks > 2) sums[OVER_TWO]++;
    if (!granted) sums[REFUSED]++;
}

/** The next request or free, on both sides. Allocates nothing. */
export function stepPair(pair) {
    const { stream, tlsf, first, bothCounts } = pair, op = stream.op;
    nextOp(stream);
    bothCounts[STEPS]++;
    if (op[KIND] === FREE) { // a block that was refused is not there to be freed: applyOp then does nothing
        const slot = op[SLOT];
        if ((tlsf.handles[slot] !== 0) !== (first.handles[slot] !== 0)) bothCounts[HELD_APART]--;
        applyOp(tlsf);
        applyOp(first);
        return;
    }
    // lite-tlsf does not count its looks: they are worked out before the call. First fit counts its own.
    const looks = visits(tlsf.pool, op[SIZE]);
    if (walks(tlsf.pool, op[SIZE]) > 0) pair.tlsfCounts[WALKED]++;
    applyOp(tlsf);
    const before = first.pool.visited;
    applyOp(first);
    const ours = tlsf.answer[0] > 0, theirs = first.answer[0] > 0;
    count(pair.tlsfCounts, looks, ours);
    count(pair.firstCounts, first.pool.visited - before, theirs);
    if (ours !== theirs) {
        bothCounts[ONE_SIDE]++;
        bothCounts[HELD_APART]++;
    }
}
