/**
 * @zakkster/lite-tlsf -- a range allocator: TLSF (two-level segregated fit) with all metadata outside the range.
 *
 * It hands out ranges of [0, length). The unit is the caller's: a byte, a vertex, a splat. The class never sees the
 * memory behind the range, so that can be a GPU buffer or a WebAssembly region. A block has exactly the size asked for.
 *
 * Layout. A block, live or free, is one node: an index into six tables. An instance for L blocks has 2 L + 2 nodes.
 *   _off            offset of the block; its size is the offset of the next block minus its own
 *   _prev _next     the blocks in order of offset
 *   _fprev _fnext   links of the free list the block is in; no meaning in a live block
 *   _tag            live: the handle; not live: ~(the next handle); worn out: DEAD
 *   Node 0 is the sentinel: _off[0] is the length, _next[0] the first block, _prev[0] the last, _tag[0] is 0 (neither
 *   free nor a handle). 0 also ends every list. Nodes that carry no block and are not worn out are linked from _spare
 *   through _fnext, last in, first out.
 * Free lists. Below 32 units every size has a list of its own; above, each power of two is cut into 32 lists of equal
 *   width. _heads holds the first node of every list, _sl one bit per list that is not empty, _fl one bit per row of
 *   _sl that is not 0. A free range goes to the head of its list.
 * Handles. generation << _ib | node, from generation 1 up to the highest that HANDLE_BITS holds. After its last handle
 *   a node is worn out. It may still carry a free range, but never again a live block. _worn counts these nodes, and
 *   _maxBlocks = L - ceil(_worn / 2). While fewer than _maxBlocks blocks are live, there are spare nodes enough for
 *   the next one, so nothing but that limit is tested.
 *
 * The rule for every method that changes something. A stack overflow or a timeout can stop a call wherever a function
 * is called or a loop jumps back. So everything that needs a call or a loop is computed first. From the first store on
 * nothing is called, no getter is read and nothing loops: a call that throws has changed nothing. That is why the list
 * code is written out in line. The first store is a field, so a frozen instance throws before a table has changed.
 * reset() cannot work like that. It sets _mask to 0 first and to its value last; until a complete reset() every handle
 * is refused and every other method that changes or reads a block throws.
 *
 * MIT (c) Zahary Shinikchiev <shinikchiev@yahoo.com>
 */

/** alloc, allocAligned: no free range was found for the request. */
export const NO_SPACE = -1;
/** alloc, allocAligned: maxBlocks blocks are live. */
export const NO_BLOCKS = -2;
/** The largest length, size and alignment: 2^30 - 1. */
export const MAX_LENGTH = 1073741823;
export const VERSION = "1.0.1";

const MAX_BLOCKS = 524287;
// Handles stay below 2^HANDLE_BITS, so a small integer of 31 bits holds them.
const HANDLE_BITS = 30;
const MAX_HANDLE = (1 << HANDLE_BITS) - 1;
// The tag of a worn-out node. It is ~0, and 0 is never a handle.
const DEAD = -1;
// Rows of 32 lists, enough for every size up to MAX_LENGTH.
const ROWS = 26;

/** The free list for ranges of this size (1 or more). */
function classOf(size) {
    if (size < 32) return size;
    const f = 31 - Math.clz32(size);
    return ((f - 4) << 5) | ((size >>> (f - 5)) ^ 32);
}

/** Is v a number, whole, and within lo .. hi? For hi below 2^31. */
function isWhole(v, lo, hi) {
    return typeof v === "number" && (v | 0) === v && v >= lo && v <= hi;
}

// --- errors: cold, and no text runs code of the caller ---------------------------------------------------------------

function throwTorn(op) {
    throw new Error("[lite-tlsf] " + op + ": an earlier reset() was cut short; call reset() again first");
}

function shown(v) { return typeof v === "number" ? "" + v : "a value of type " + typeof v; }

function throwArg(p, op, what, v) {
    if (p._mask === 0) throwTorn(op);
    const lo = what === "newLength" ? "the current length" : what === "length" ? "0" : "1";
    const hi = what === "maxBlocks" ? MAX_BLOCKS : MAX_LENGTH;
    throw new RangeError("[lite-tlsf] " + op + ": " + what + " must be a whole number from " + lo + " to " + hi
        + ", got " + shown(v));
}

function throwHandle(p, op, v) {
    if (p._mask === 0) throwTorn(op);
    throw new RangeError("[lite-tlsf] " + op + ": not a live handle: " + shown(v));
}

// --- constructor and reset -------------------------------------------------------------------------------------------

/**
 * Ends every live handle and makes the whole length one free range. It may be cut at any call or loop step: it reads
 * nothing that a cut one leaves half done (_mask, _maxBlocks, _worn, the lists), and a tag it has ended is below 0 and
 * is not ended again. So the next complete run gives the same as an uncut one.
 */
function rebuild(p) {
    const off = p._off, prev = p._prev, next = p._next, fprev = p._fprev, fnext = p._fnext;
    const tag = p._tag, heads = p._heads, sl = p._sl;
    const nodes = off.length;
    const length = p._length;
    const mask = (1 << p._ib) - 1;
    const any = length === 0 ? 0 : 1; // the number of free ranges, and the node of the only one
    const li = any === 0 ? 0 : classOf(length);

    // From here on nothing is called, but every loop step can still be cut. Until the last line the instance is torn:
    // _mask is 0.
    p._mask = 0;
    p._liveBlocks = 0;
    p._maxBlocks = 0;
    p._freeUnits = 0;
    p._freeBlocks = 0;
    for (let i = 0; i < ROWS * 32; i++) heads[i] = 0;
    for (let i = 0; i < ROWS; i++) sl[i] = 0;
    let worn = 0, spare = 0;
    for (let i = nodes - 1; i > 0; i--) {
        let t = tag[i];
        if (t > 0) tag[i] = t = t >= MAX_HANDLE - mask ? DEAD : ~(t + mask + 1);
        if (t === DEAD) worn++;
        else if (i > any) {
            fnext[i] = spare;
            spare = i;
        }
    }

    // From here on nothing loops either, so nothing can cut it.
    off[0] = length;
    prev[0] = next[0] = any;
    if (any !== 0) { // node 1 carries the range, worn out or not
        off[1] = prev[1] = next[1] = fprev[1] = fnext[1] = 0;
        heads[li] = 1;
        sl[li >>> 5] = 1 << li;
    }
    p._fl = any << (li >>> 5);
    p._spare = spare;
    p._worn = worn;
    p._maxBlocks = (nodes >> 1) - 1 - ((worn + 1) >> 1);
    p._freeUnits = length;
    p._freeBlocks = any;
    p._mask = mask;
}

/**
 * Hands out ranges of [0, length) as opaque handles above 0. A handle ends with free() or reset() and is never given
 * out again by the same instance. All tables are made in the constructor; no other call makes one.
 *
 * A refused argument, a handle that is not live included, is a RangeError; a call that throws has changed nothing.
 * A reset() that is cut short, by a stack overflow or a timeout, is the exception. It may have changed nothing; if
 * not, every method but reset() and isLive() then throws an Error, and the six numbers mean nothing, until a reset()
 * completes.
 */
export class RangeAllocator {
    /**
     * @param {number} length     units to manage, a whole number from 0 to MAX_LENGTH; grow() can raise it
     * @param {number} maxBlocks  live blocks at the same time, a whole number from 1 to 524287; it can never be raised
     */
    constructor(length, maxBlocks) {
        if (!isWhole(length, 0, MAX_LENGTH)) throwArg(this, "RangeAllocator constructor", "length", length);
        if (!isWhole(maxBlocks, 1, MAX_BLOCKS)) throwArg(this, "RangeAllocator constructor", "maxBlocks", maxBlocks);
        const nodes = 2 * maxBlocks + 2;
        const ib = 32 - Math.clz32(nodes - 1);
        this._off = new Int32Array(nodes);
        this._prev = new Int32Array(nodes);
        this._next = new Int32Array(nodes);
        this._fprev = new Int32Array(nodes);
        this._fnext = new Int32Array(nodes);
        this._tag = new Int32Array(nodes);
        this._heads = new Int32Array(ROWS * 32);
        this._sl = new Int32Array(ROWS);
        this._length = length | 0; // -0 becomes 0
        this._freeUnits = 0;
        this._liveBlocks = 0;
        this._freeBlocks = 0;
        this._maxBlocks = 0;
        this._worn = 0;
        this._spare = 0;
        this._fl = 0;
        this._ib = ib;
        this._mask = 0;
        const tag = this._tag, first = 1 << ib;
        for (let i = 1; i < nodes; i++) tag[i] = ~(first | i);
        rebuild(this);
    }

    /** Units managed: what the constructor got, or the last grow(). */
    get length() { return this._length; }
    /** Units in live blocks. */
    get usedUnits() { return this._length - this._freeUnits; }
    /** Units in free ranges, all of them together. */
    get freeUnits() { return this._freeUnits; }
    /** Number of live blocks. */
    get liveBlocks() { return this._liveBlocks; }
    /** Number of free ranges. Two of them never touch. */
    get freeBlocks() { return this._freeBlocks; }
    /** Blocks that can be live at the same time. It falls as handles are used up, see free(), and never rises. */
    get maxBlocks() { return this._maxBlocks; }

    /**
     * Takes a block of exactly `size` units.
     * @param {number} size  a whole number from 1 to MAX_LENGTH
     * @returns {number} a handle above 0, or NO_SPACE: no free range holds `size` units, or NO_BLOCKS: maxBlocks blocks
     *   are live. Which of the two comes when both apply is not specified. A refusal changes nothing. If the first look
     *   misses, the call may read every free range in the size class of the request.
     */
    alloc(size) {
        if (!isWhole(size, 1, MAX_LENGTH)) throwArg(this, "alloc", "size", size);
        if (this._liveBlocks >= this._maxBlocks) return this._refuse("alloc");
        size |= 0;
        let f = this._find(size);
        if (f === 0) {
            if (size <= this._freeUnits) f = this._late(size);
            if (f === 0) return NO_SPACE;
        }
        return this._carve(f, size);
    }

    /**
     * Takes a block of exactly `size` units whose offset is a multiple of `align`. Units skipped in front stay free.
     * @param {number} size   a whole number from 1 to MAX_LENGTH
     * @param {number} align  a whole number from 1 to MAX_LENGTH, not only a power of two
     * @returns {number} a handle above 0, or NO_SPACE or NO_BLOCKS as for alloc(). NO_SPACE says less here: no free
     *   range is larger than `size + align - 1` by 1/32 or more. A smaller one that would do can exist, also for an
     *   `align` of 1. After grow(length + size + align - 1), where MAX_LENGTH allows it, the same request finds room.
     */
    allocAligned(size, align) {
        if (!isWhole(size, 1, MAX_LENGTH)) throwArg(this, "allocAligned", "size", size);
        if (!isWhole(align, 1, MAX_LENGTH)) throwArg(this, "allocAligned", "align", align);
        if (this._liveBlocks >= this._maxBlocks) return this._refuse("allocAligned");
        size |= 0;
        align |= 0;
        // size + align can pass 2^30, so nothing is added before this test.
        let f = size > this._length - (align - 1) ? 0 : this._find(size + (align - 1));
        if (f === 0) {
            f = this._top();
            if (f === 0) return NO_SPACE;
        }
        const over = this._off[f] % align;
        const gap = over === 0 ? 0 : align - over;
        if (this._size(f) - size < gap) return NO_SPACE;
        return this._carveAligned(f, gap, size);
    }

    /**
     * Ends a block. Its units become free and merge with free neighbours; the handle is refused from now on.
     * Every entry of the instance has a fixed number of handles. When the last one of an entry ends here or in reset(),
     * maxBlocks falls by 1 for every second such entry, beginning with the first.
     * @param {number} handle  a live handle of this instance
     */
    free(handle) { this._release(this._node("free", handle)); }

    /**
     * @param {number} handle  a live handle of this instance
     * @returns {number} the first unit of the block
     */
    offsetOf(handle) { return this._off[this._node("offsetOf", handle)]; }

    /**
     * @param {number} handle  a live handle of this instance
     * @returns {number} the size of the block, exactly as asked for
     */
    sizeOf(handle) { return this._size(this._node("sizeOf", handle)); }

    /** @returns {boolean} is it a live handle of this instance? Takes anything. One of another can look like it. */
    isLive(handle) {
        // > 0 is needed: -1 & mask can be the last node, and -1 is the tag of a worn-out one.
        return typeof handle === "number" && handle > 0 && this._tag[handle & this._mask] === handle;
    }

    /**
     * Raises the length. The new units widen the last free range, or become one behind a live last block. No block
     * moves, and the call works at maxBlocks live blocks too. The same length again does nothing.
     * @param {number} newLength  a whole number from the current length to MAX_LENGTH
     */
    grow(newLength) {
        const length = this._length;
        if (this._mask === 0 || !isWhole(newLength, length, MAX_LENGTH)) throwArg(this, "grow", "newLength", newLength);
        if (newLength === length) return;
        const off = this._off, prev = this._prev, next = this._next, fprev = this._fprev, fnext = this._fnext;
        const heads = this._heads, sl = this._sl;
        const end = newLength | 0;
        const last = prev[0]; // 0 at length 0, and the sentinel does not read as free
        const wide = this._tag[last] < 0;
        const start = wide ? off[last] : length;
        const n = wide ? last : this._spare;
        const spare = wide ? this._spare : fnext[n];
        const li = wide && fprev[n] === 0 ? classOf(length - start) : 0;
        const ti = classOf(end - start);
        const units = this._freeUnits + (end - length);
        const blocks = this._freeBlocks + (wide ? 0 : 1);
        let fl = this._fl;

        // From here on nothing is called and nothing loops.
        this._length = end;
        this._freeUnits = units;
        this._freeBlocks = blocks;
        this._spare = spare;
        if (wide) { // n leaves its list
            const a = fnext[n], b = fprev[n];
            if (a !== 0) fprev[a] = b;
            if (b !== 0) fnext[b] = a;
            else if ((heads[li] = a) === 0 && (sl[li >>> 5] &= ~(1 << li)) === 0) fl &= ~(1 << (li >>> 5));
        } else { // n goes behind the last block
            off[n] = length;
            prev[n] = last;
            next[n] = 0;
            next[last] = n;
            prev[0] = n;
        }
        off[0] = end;
        const h = fnext[n] = heads[ti];
        fprev[n] = 0;
        if (h !== 0) fprev[h] = n;
        heads[ti] = n;
        sl[ti >>> 5] |= 1 << ti;
        this._fl = fl | (1 << (ti >>> 5));
    }

    /** Ends every block: one free range of the whole length. Keeps the length; maxBlocks can fall, see free(). */
    reset() { rebuild(this); }

    // --- inner methods -----------------------------------------------------------------------------------------------

    /** Cold: the answer at the limit, which a cut reset() has set to 0 blocks. */
    _refuse(op) {
        if (this._mask === 0) throwTorn(op);
        return NO_BLOCKS;
    }

    /** The node of a live handle; throws for anything else. */
    _node(op, handle) {
        if (typeof handle === "number" && handle > 0) { // > 0: see isLive()
            const n = handle & this._mask;
            if (this._tag[n] === handle) return n;
        }
        return throwHandle(this, op, handle);
    }

    /** The size of the block of node n. */
    _size(n) { return this._off[this._next[n]] - this._off[n]; }

    /** A free range of at least `size` units: the head of its own class, else of the next one above, or 0. */
    _find(size) {
        const i = classOf(size);
        const head = this._heads[i];
        if (head !== 0 && this._size(head) >= size) return head;
        let row = i >>> 5;
        let bits = this._sl[row] & (-2 << i); // the lists above i; none if i is the last of its row
        if (bits === 0) {
            const rows = this._fl & (-2 << row);
            if (rows === 0) return 0;
            row = 31 - Math.clz32(rows & -rows);
            bits = this._sl[row];
        }
        return this._heads[(row << 5) + 31 - Math.clz32(bits & -bits)];
    }

    /** The head of the highest class that has a range, or 0. */
    _top() {
        const fl = this._fl;
        if (fl === 0) return 0;
        const row = 31 - Math.clz32(fl);
        return this._heads[(row << 5) + 31 - Math.clz32(this._sl[row])];
    }

    /** After _find() has missed: the first fit behind the head of the own class, or 0. The only walk of a method. */
    _late(size) {
        const fnext = this._fnext;
        let n = this._heads[classOf(size)];
        if (n !== 0) n = fnext[n];
        while (n !== 0 && this._size(n) < size) n = fnext[n];
        return n;
    }

    /** Cuts [size][rest] out of the free range f and returns the handle of the front part. alloc() skips no units. */
    _carve(f, size) {
        const off = this._off, prev = this._prev, next = this._next, fprev = this._fprev, fnext = this._fnext;
        const tag = this._tag, heads = this._heads, sl = this._sl;
        const start = off[f], left = prev[f], right = next[f];
        const whole = off[right] - start;
        const rest = whole - size;
        let x = f, spare = this._spare; // x carries the live block, f keeps the rest
        if (rest !== 0 || tag[f] === DEAD) { // a worn-out node cannot carry a live block
            x = spare;
            spare = fnext[x];
        }
        const handle = ~tag[x];
        const fi = fprev[f] === 0 ? classOf(whole) : 0;
        const ri = rest !== 0 ? classOf(rest) : 0;
        const live = this._liveBlocks + 1;
        const blocks = rest !== 0 ? this._freeBlocks : this._freeBlocks - 1;
        const units = this._freeUnits - size;
        const a = fnext[f], b = fprev[f];
        let fl = this._fl;

        // From here on nothing is called and nothing loops.
        this._liveBlocks = live;
        this._freeBlocks = blocks;
        this._freeUnits = units;
        this._spare = spare;
        if (a !== 0) fprev[a] = b; // f leaves its list
        if (b !== 0) fnext[b] = a;
        else if ((heads[fi] = a) === 0 && (sl[fi >>> 5] &= ~(1 << fi)) === 0) fl &= ~(1 << (fi >>> 5));
        off[x] = start;
        prev[x] = left;
        next[left] = x;
        if (rest !== 0) {
            off[f] = start + size;
            prev[f] = x;
            next[x] = f;
            const h = fnext[f] = heads[ri];
            fprev[f] = 0;
            if (h !== 0) fprev[h] = f;
            heads[ri] = f;
            sl[ri >>> 5] |= 1 << ri;
            fl |= 1 << (ri >>> 5);
        } else {
            next[x] = right;
            prev[right] = x;
        }
        this._fl = fl;
        return (tag[x] = handle);
    }

    /** Cuts [gap][size][rest] out of the free range f and returns the handle of the middle part. */
    _carveAligned(f, gap, size) {
        const off = this._off, prev = this._prev, next = this._next, fprev = this._fprev, fnext = this._fnext;
        const tag = this._tag, heads = this._heads, sl = this._sl;
        const start = off[f];
        const whole = off[next[f]] - start;
        const rest = whole - gap - size;
        let left = prev[f], right = next[f];
        // x carries the live block, g the gap; f keeps the rest, or the gap if there is no rest.
        let x = f, g = f, spare = this._spare;
        if (gap !== 0 || rest !== 0 || tag[f] === DEAD) { // a worn-out node cannot carry a live block
            x = spare;
            spare = fnext[x];
            if (gap !== 0 && rest !== 0) {
                g = spare;
                spare = fnext[g];
            }
        }
        const handle = ~tag[x];
        const fi = fprev[f] === 0 ? classOf(whole) : 0;
        const gi = gap !== 0 ? classOf(gap) : 0;
        const ri = rest !== 0 ? classOf(rest) : 0;
        const live = this._liveBlocks + 1;
        const blocks = this._freeBlocks - 1 + (gap !== 0 ? 1 : 0) + (rest !== 0 ? 1 : 0);
        const units = this._freeUnits - size;
        let fl = this._fl;

        // From here on nothing is called and nothing loops.
        this._liveBlocks = live;
        this._freeBlocks = blocks;
        this._freeUnits = units;
        this._spare = spare;
        const a = fnext[f], b = fprev[f]; // f leaves its list
        if (a !== 0) fprev[a] = b;
        if (b !== 0) fnext[b] = a;
        else if ((heads[fi] = a) === 0 && (sl[fi >>> 5] &= ~(1 << fi)) === 0) fl &= ~(1 << (fi >>> 5));
        if (gap !== 0) {
            off[g] = start;
            prev[g] = left;
            next[left] = g;
            left = g;
            const h = fnext[g] = heads[gi];
            fprev[g] = 0;
            if (h !== 0) fprev[h] = g;
            heads[gi] = g;
            sl[gi >>> 5] |= 1 << gi;
            fl |= 1 << (gi >>> 5);
        }
        if (rest !== 0) {
            off[f] = start + gap + size;
            right = f;
            const h = fnext[f] = heads[ri];
            fprev[f] = 0;
            if (h !== 0) fprev[h] = f;
            heads[ri] = f;
            sl[ri >>> 5] |= 1 << ri;
            fl |= 1 << (ri >>> 5);
        }
        off[x] = start + gap;
        prev[x] = left;
        next[x] = right;
        next[left] = x;
        prev[right] = x;
        this._fl = fl;
        return (tag[x] = handle);
    }

    /** Ends the live block of node x and merges its units with the free neighbours. */
    _release(x) {
        const off = this._off, prev = this._prev, next = this._next, fprev = this._fprev, fnext = this._fnext;
        const tag = this._tag, heads = this._heads, sl = this._sl;
        let ended = tag[x], worn = this._worn, limit = this._maxBlocks;
        if (ended >= MAX_HANDLE - this._mask) { // the last handle of x
            ended = DEAD;
            worn++;
            limit -= worn & 1;
        } else ended = ~(ended + this._mask + 1);
        const pv = prev[x], nx = next[x];
        const pfree = tag[pv] < 0, nfree = tag[nx] < 0; // false for the sentinel
        const m = pfree ? pv : nfree ? nx : x; // carries the merged range
        const start = pfree ? off[pv] : off[x];
        const left = pfree ? prev[pv] : pv;
        const right = nfree ? next[nx] : nx;
        const pi = pfree && fprev[pv] === 0 ? classOf(off[x] - start) : 0;
        // nx can become the head of its list when pv leaves it.
        const ni = nfree && (fprev[nx] === 0 || fprev[nx] === pv) ? classOf(off[right] - off[nx]) : 0;
        const ti = classOf(off[right] - start);
        const live = this._liveBlocks - 1;
        const blocks = this._freeBlocks + 1 - (pfree ? 1 : 0) - (nfree ? 1 : 0);
        const units = this._freeUnits + (off[nx] - off[x]);
        let spare = this._spare, fl = this._fl;

        // From here on nothing is called and nothing loops.
        this._liveBlocks = live;
        this._freeBlocks = blocks;
        this._freeUnits = units;
        this._worn = worn;
        this._maxBlocks = limit;
        tag[x] = ended;
        if (pfree) { // pv leaves its list
            const a = fnext[pv], b = fprev[pv];
            if (a !== 0) fprev[a] = b;
            if (b !== 0) fnext[b] = a;
            else if ((heads[pi] = a) === 0 && (sl[pi >>> 5] &= ~(1 << pi)) === 0) fl &= ~(1 << (pi >>> 5));
        }
        if (nfree) { // nx leaves its list, and the chain too if pv takes the range
            const a = fnext[nx], b = fprev[nx];
            if (a !== 0) fprev[a] = b;
            if (b !== 0) fnext[b] = a;
            else if ((heads[ni] = a) === 0 && (sl[ni >>> 5] &= ~(1 << ni)) === 0) fl &= ~(1 << (ni >>> 5));
            if (pfree && tag[nx] !== DEAD) {
                fnext[nx] = spare;
                spare = nx;
            }
        }
        if (m !== x && ended !== DEAD) {
            fnext[x] = spare;
            spare = x;
        }
        off[m] = start;
        prev[m] = left;
        next[m] = right;
        next[left] = m;
        prev[right] = m;
        const h = fnext[m] = heads[ti];
        fprev[m] = 0;
        if (h !== 0) fprev[h] = m;
        heads[ti] = m;
        sl[ti >>> 5] |= 1 << ti;
        this._fl = fl | (1 << (ti >>> 5));
        this._spare = spare;
    }
}
