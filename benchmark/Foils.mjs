/**
 * Foils.mjs -- our own foils, control and floors behind the adapter contract (bench1/SPEC.md, section C). All group R.
 *
 * whole, bump: models of two projects, written from a description of their behaviour, not their code. firstFit:
 * must-fail control for bounded work. noop, bumpFloor: floors. Alignment is padding, as for every rival of group R:
 * allocAligned asks for n + a - 1 units and offset(h, a) rounds up inside them.
 */
import { AdapterError, REFUSED } from "./Oracle.mjs";

const NO_RESIZE = "not modelled";
const NO_NODES = "the foil ran out of nodes: more live blocks than maxLive";

/** The bytes and the padding. A subclass has alloc(n), at(h), free(h) and this.length. */
class RangeBase {
    constructor(length, unitBytes) {
        this.length = length;
        this.ub = unitBytes;
        this.mem = new Uint8Array(length * unitBytes);
    }
    allocAligned(n, a) { return this.alloc(n + a - 1); }
    offset(h, a = 1) {
        const o = this.at(h);
        const over = o % a;
        return over === 0 ? o : o + a - over;
    }
    bytes(h, n, a = 1) {
        const at = this.offset(h, a) * this.ub;
        return this.mem.subarray(at, at + n * this.ub);
    }
    grow(length) {
        const mem = new Uint8Array(length * this.ub);
        mem.set(this.mem);
        this.mem = mem;
        this.length = length;
    }
    charged(n) { return n; }
    get firstOffset() { return 0; }
    cost() {
        return { typedBytes: this.typedBytes(), jsObjects: false, rangeFixed: 0, rangePerBlock: 0, cpuCopyBytes: 0 };
    }
    typedBytes() { return 0; }
}

// --- whole and bump ------------------------------------------------------------------------------
const SPARE = 0, LIVE = 1, FREED = 2;

/**
 * A slot is a range: spare, live, or freed and kept. New ranges come off the tail, which only compact() lowers.
 * reuse (whole): a freed range serves a later request whole, best fit, never split, never merged; the block keeps all
 * of it for good, also when it is packed. Without reuse (bump): a freed range is lost until compact().
 * Handle = slot number. No generations: free() reports a slot that is not live, a reused one goes unseen.
 */
class TailInstance extends RangeBase {
    constructor(length, unitBytes, maxLive, reuse) {
        super(length, unitBytes);
        this.reuse = reuse;
        this.tail = 0;
        this.slots = 0; // slots ever used
        this.spares = 0; // entries of spare
        this.kept = 0; // entries of ranges
        this.liveCount = 0;
        this.off = new Int32Array(maxLive);
        this.len = new Int32Array(maxLive);
        this.state = new Uint8Array(maxLive);
        this.spare = new Int32Array(maxLive);
        this.ranges = new Int32Array(reuse ? maxLive : 0); // freed ranges: whole only
    }
    alloc(n) {
        if (this.reuse) {
            let best = -1, bestLen = 0;
            for (let i = 0; i < this.kept; i++) {
                const len = this.len[this.ranges[i]];
                if (len >= n && (best < 0 || len < bestLen)) { best = i; bestLen = len; }
            }
            if (best >= 0) {
                const s = this.ranges[best];
                this.ranges[best] = this.ranges[--this.kept];
                this.state[s] = LIVE;
                this.liveCount++;
                return s;
            }
        }
        if (n > this.length - this.tail) return REFUSED;
        let s;
        if (this.spares !== 0) {
            s = this.spare[--this.spares];
        } else {
            if (this.slots === this.off.length) this.widen();
            s = this.slots++;
        }
        this.off[s] = this.tail;
        this.len[s] = n;
        this.state[s] = LIVE;
        this.tail += n;
        this.liveCount++;
        return s;
    }
    /** Cold. Kept ranges are not bounded by maxLive, only by the length. */
    widen() {
        const wide = (a) => { const b = new a.constructor(2 * a.length); b.set(a); return b; };
        this.off = wide(this.off);
        this.len = wide(this.len);
        this.state = wide(this.state);
        this.spare = wide(this.spare);
        this.ranges = wide(this.ranges);
    }
    check(op, h) { if (this.state[h] !== LIVE) throw new AdapterError(op + ": slot " + String(h) + " is not live"); }
    free(h) {
        this.check("free", h);
        this.liveCount--;
        if (this.reuse) {
            this.state[h] = FREED;
            this.ranges[this.kept++] = h;
        } else {
            this.state[h] = SPARE;
            this.spare[this.spares++] = h;
        }
    }
    at(h) { return this.off[h]; }
    size(h) { return this.len[h]; }
    /** One full pass, lowest block first, every move downwards: "ordered". Cold: makes an array and sorts it. */
    compact(report) {
        const order = new Int32Array(this.liveCount);
        let k = 0;
        for (let s = 0; s < this.slots; s++) if (this.state[s] === LIVE) order[k++] = s;
        order.sort((x, y) => this.off[x] - this.off[y]);
        for (let i = 0; i < this.kept; i++) { // the kept ranges end here
            this.state[this.ranges[i]] = SPARE;
            this.spare[this.spares++] = this.ranges[i];
        }
        this.kept = 0;
        let to = 0;
        for (let i = 0; i < k; i++) {
            const s = order[i], from = this.off[s], len = this.len[s];
            if (from !== to) {
                this.off[s] = to;
                report(s, from, to, len);
            }
            to += len;
        }
        this.tail = to;
    }
    typedBytes() {
        return this.off.byteLength + this.len.byteLength + this.state.byteLength + this.spare.byteLength
            + this.ranges.byteLength;
    }
}

function tailFoil(name, label, reuse) {
    return {
        name, group: "R", label, version: "own", moves: "ordered", mergesClaim: false,
        notApplicable: { resize: NO_RESIZE },
        create(length, unitBytes, maxLive) { return new TailInstance(length, unitBytes, maxLive, reuse); },
    };
}
export const whole = tailFoil("whole",
    "model of 3DTilesRendererJS' ExpandingBatchedMesh, written from reading", true);
export const bump = tailFoil("bump", "model of three.js BatchedMesh, written from reading", false);

// --- firstFit ------------------------------------------------------------------------------------
/**
 * MUST-FAIL control for bounded work. One node per physical block (live or free), neighbours linked, exact split,
 * merge with both neighbours in O(1), handles with a generation, all in typed arrays: as the pool. The search is the
 * one difference: ONE free list, walked from its head until a block fits. A freed block goes to the head; the rest of
 * a split block and a merged block keep the list place of the free block they came from.
 * Node 0 closes both lists. steps = blocks visited by all searches so far.
 */
class FirstFitInstance extends RangeBase {
    constructor(length, unitBytes, maxLive) {
        super(length, unitBytes);
        const nodes = 2 * maxLive + 2; // maxLive live + maxLive + 1 free + node 0
        this.bits = 32 - Math.clz32(nodes - 1);
        this.mask = (1 << this.bits) - 1;
        this.steps = 0;
        this.off = new Int32Array(nodes);
        this.len = new Int32Array(nodes);
        this.left = new Int32Array(nodes); // neighbour below; left[0] = the last block
        this.right = new Int32Array(nodes); // neighbour above; right[0] = the first block
        this.prev = new Int32Array(nodes); // free list
        this.next = new Int32Array(nodes); // free list (next[0] = its head), or the list of spare nodes
        this.tag = new Int32Array(nodes); // live: the handle; else minus the next handle; node 0: 1, never a handle
        this.tag[0] = 1;
        for (let i = 1; i < nodes; i++) {
            this.tag[i] = -((1 << this.bits) | i);
            this.next[i] = i + 1 < nodes ? i + 1 : 0;
        }
        this.spare = 1;
        const first = this.take();
        this.len[first] = length;
        this.left[0] = this.right[0] = first;
        this.push(first);
    }
    take() {
        const x = this.spare;
        if (x === 0) throw new Error(NO_NODES);
        this.spare = this.next[x];
        return x;
    }
    give(x) { this.next[x] = this.spare; this.spare = x; }
    push(x) {
        const head = this.next[0];
        this.next[x] = head;
        this.prev[x] = 0;
        this.prev[head] = x;
        this.next[0] = x;
    }
    unlink(x) {
        const p = this.prev[x], q = this.next[x];
        this.next[p] = q;
        this.prev[q] = p;
    }
    alloc(n) {
        let f = this.next[0], steps = 0;
        while (f !== 0) {
            steps++;
            if (this.len[f] >= n) break;
            f = this.next[f];
        }
        this.steps += steps;
        if (f === 0) return REFUSED;
        let x = f;
        if (this.len[f] === n) {
            this.unlink(f);
        } else { // the new block takes the low end, f stays in the list with the rest
            x = this.take();
            const l = this.left[f];
            this.off[x] = this.off[f];
            this.len[x] = n;
            this.off[f] += n;
            this.len[f] -= n;
            this.left[x] = l;
            this.right[x] = f;
            this.right[l] = x;
            this.left[f] = x;
        }
        return (this.tag[x] = -this.tag[x]);
    }
    node(op, h) {
        const x = h & this.mask;
        if (!(h > 1) || this.tag[x] !== h) throw new AdapterError(op + ": not a live handle: " + String(h));
        return x;
    }
    free(h) {
        const x = this.node("free", h);
        const later = h + this.mask + 1;
        this.tag[x] = -(later <= 0x3FFFFFFF ? later : (this.mask + 1) | x);
        const l = this.left[x], r = this.right[x];
        const low = this.tag[l] < 0, high = this.tag[r] < 0;
        if (low) {
            this.len[l] += this.len[x];
            this.drop(x);
            if (high) {
                this.unlink(r);
                this.len[l] += this.len[r];
                this.drop(r);
            }
        } else if (high) {
            this.off[r] = this.off[x];
            this.len[r] += this.len[x];
            this.drop(x);
        } else {
            this.push(x);
        }
    }
    /** Take node x out of the chain of neighbours; its units already belong to one of them. */
    drop(x) {
        const l = this.left[x], r = this.right[x];
        this.right[l] = r;
        this.left[r] = l;
        this.give(x);
    }
    at(h) { return this.off[this.node("offset", h)]; }
    size(h) { return this.len[this.node("size", h)]; }
    grow(length) {
        const more = length - this.length, last = this.left[0];
        if (more > 0) {
            if (this.tag[last] < 0) {
                this.len[last] += more;
            } else {
                const x = this.take();
                this.off[x] = this.length;
                this.len[x] = more;
                this.left[x] = last;
                this.right[x] = 0;
                this.right[last] = x;
                this.left[0] = x;
                this.push(x);
            }
        }
        super.grow(length);
    }
    typedBytes() { return 7 * this.off.byteLength; }
}
export const firstFit = {
    name: "firstFit", group: "R", label: "first fit over one free list (must-fail control for bounded work)",
    version: "own", moves: null, mergesClaim: true,
    notApplicable: { compact: "the control differs from the pool in the search only; moves are not part of it",
        resize: NO_RESIZE },
    create(length, unitBytes, maxLive) { return new FirstFitInstance(length, unitBytes, maxLive); },
};

// --- bestFit -------------------------------------------------------------------------------------
/**
 * A true best fit: free ranges sorted by address, alloc takes the smallest one that is large enough, of equally small
 * ones the lowest. The block gets the low end, the rest stays free; free joins with the free neighbour on either side.
 * The IDEA is that of gfx-rs/range-alloc. This is not its code and does not speak for it: written from a description
 * of the behaviour. A foil, no recommended allocator: alloc looks at the free ranges one by one until one fits exactly
 * or all were seen, and free shifts the list.
 * Two free ranges never touch (free and grow join them), so a live block lies between any two: never more than
 * live + 1. That holds after grow too, and alloc never adds a range, because the block takes the low end of one. So
 * maxLive + 1 entries are enough.
 * Handles with a generation, as in firstFit. steps = free ranges looked at by all calls of alloc so far.
 */
class BestFitInstance extends RangeBase {
    constructor(length, unitBytes, maxLive) {
        super(length, unitBytes);
        const slots = maxLive + 1; // slot 0 is no block, it ends the list of spare slots
        this.bits = 32 - Math.clz32(slots - 1);
        this.mask = (1 << this.bits) - 1;
        this.steps = 0;
        this.freeOff = new Int32Array(maxLive + 1); // the free ranges, lowest first
        this.freeLen = new Int32Array(maxLive + 1);
        this.off = new Int32Array(slots);
        this.len = new Int32Array(slots);
        this.next = new Int32Array(slots); // list of spare slots
        this.tag = new Int32Array(slots); // live: the handle; spare: minus the next handle; slot 0: 0
        for (let i = 1; i < slots; i++) {
            this.tag[i] = -((1 << this.bits) | i);
            this.next[i] = i + 1 < slots ? i + 1 : 0;
        }
        this.spare = slots > 1 ? 1 : 0;
        this.freeLen[0] = length;
        this.ranges = 1; // entries of freeOff and freeLen
    }
    alloc(n) {
        let best = -1, bestLen = 0, seen = 0;
        while (seen < this.ranges && bestLen !== n) { // nothing beats an exact fit
            const len = this.freeLen[seen];
            if (len >= n && (best < 0 || len < bestLen)) { best = seen; bestLen = len; }
            seen++;
        }
        this.steps += seen;
        if (best < 0) return REFUSED;
        const s = this.spare;
        if (s === 0) throw new Error(NO_NODES);
        this.spare = this.next[s];
        this.off[s] = this.freeOff[best];
        this.len[s] = n;
        if (bestLen === n) {
            this.remove(best);
        } else {
            this.freeOff[best] += n;
            this.freeLen[best] -= n;
        }
        return (this.tag[s] = -this.tag[s]);
    }
    remove(i) {
        this.freeOff.copyWithin(i, i + 1, this.ranges);
        this.freeLen.copyWithin(i, i + 1, this.ranges);
        this.ranges--;
    }
    insert(i, off, len) {
        this.freeOff.copyWithin(i + 1, i, this.ranges);
        this.freeLen.copyWithin(i + 1, i, this.ranges);
        this.freeOff[i] = off;
        this.freeLen[i] = len;
        this.ranges++;
    }
    slot(op, h) {
        const s = typeof h === "number" && h > 0 ? h & this.mask : 0;
        if (s === 0 || this.tag[s] !== h) throw new AdapterError(op + ": not a live handle: " + String(h));
        return s;
    }
    free(h) {
        const s = this.slot("free", h);
        const renewed = h + this.mask + 1;
        this.tag[s] = -(renewed > 0x3FFFFFFF ? (this.mask + 1) | s : renewed);
        this.next[s] = this.spare;
        this.spare = s;
        const off = this.off[s], len = this.len[s];
        let i = 0, end = this.ranges; // i becomes the first free range above the block
        while (i < end) {
            const mid = (i + end) >>> 1;
            if (this.freeOff[mid] < off) i = mid + 1; else end = mid;
        }
        const below = i > 0 && this.freeOff[i - 1] + this.freeLen[i - 1] === off;
        const above = i < this.ranges && this.freeOff[i] === off + len;
        if (below) {
            this.freeLen[i - 1] += len;
            if (above) {
                this.freeLen[i - 1] += this.freeLen[i];
                this.remove(i);
            }
        } else if (above) {
            this.freeOff[i] = off;
            this.freeLen[i] += len;
        } else {
            this.insert(i, off, len);
        }
    }
    at(h) { return this.off[this.slot("offset", h)]; }
    size(h) { return this.len[this.slot("size", h)]; }
    grow(length) {
        const more = length - this.length, last = this.ranges - 1;
        if (more > 0) {
            const touches = last >= 0 && this.freeOff[last] + this.freeLen[last] === this.length;
            if (touches) this.freeLen[last] += more; else this.insert(this.ranges, this.length, more);
        }
        super.grow(length);
    }
    typedBytes() { return 2 * this.freeOff.byteLength + 4 * this.off.byteLength; }
}
export const bestFit = {
    name: "bestFit", group: "R", label: "best fit over all free ranges, sorted by address, split and join (foil)",
    version: "own", moves: null, mergesClaim: true,
    notApplicable: { compact: "the foil shows a search; moves are not part of it", resize: NO_RESIZE },
    create(length, unitBytes, maxLive) { return new BestFitInstance(length, unitBytes, maxLive); },
};

// --- floors --------------------------------------------------------------------------------------
/** A bump pointer whose free does nothing: the cost nobody can beat. Handle = offset. No space ever comes back. */
class BumpFloorInstance extends RangeBase {
    constructor(length, unitBytes) {
        super(length, unitBytes);
        this.tail = 0;
    }
    alloc(n) {
        const o = this.tail;
        if (n > this.length - o) return REFUSED;
        this.tail = o + n;
        return o;
    }
    free() {}
    at(h) { return h; }
}
export const bumpFloor = {
    name: "bumpFloor", group: "R", label: "bump pointer without free (floor)", version: "own",
    moves: null, mergesClaim: false, freeReports: false, neverReuses: true,
    notApplicable: { size: "keeps no record of a block", compact: "keeps no record of a block", resize: NO_RESIZE },
    create(length, unitBytes) { return new BumpFloorInstance(length, unitBytes); },
};

/**
 * The floor of the harness: hands out numbers, checks nothing, places nothing. NOT an allocator and NOT qualified by
 * the oracle: all its blocks lie at 0, so the first two overlap. Only for the timing of the harness itself.
 */
class NoopInstance extends RangeBase {
    constructor(length, unitBytes) {
        super(length, unitBytes);
        this.last = 0;
    }
    alloc() { return (this.last = (this.last + 1) & 0x3FFFFFFF); }
    free() {}
    at() { return 0; }
}
export const noop = {
    name: "noop", group: "R", label: "does nothing (floor of the harness)", version: "own",
    moves: null, mergesClaim: false, notQualified: "places nothing: every block lies at 0",
    notApplicable: { size: "keeps no record of a block", compact: "keeps no record of a block", resize: NO_RESIZE },
    create(length, unitBytes) { return new NoopInstance(length, unitBytes); },
};

export const FOILS = [whole, bump, firstFit, bumpFloor];
