/**
 * decoder.mjs -- the ONLY file of the page that knows how the allocator is built inside. It reads the private fields
 * of ../Tlsf.js; every other file works on the snapshot. (The test bends some of these fields, to see the guard.)
 *
 * snapshot(pool) copies, it changes nothing. It is cold. It throws unless the instance has exactly the fields named
 * here, and also after a reset() that was cut short: such an instance has no state that could be shown.
 * visits() and walks() read the live instance instead, allocate nothing, and may run before every request.
 * MIT (c) Zahary Shinikchiev
 */
import { RangeAllocator, NO_SPACE, NO_BLOCKS, MAX_LENGTH, VERSION } from "../Tlsf.js";
import { COLUMNS, LINES } from "./snapshot.mjs";

export { RangeAllocator, NO_SPACE, NO_BLOCKS, MAX_LENGTH, VERSION };

const PER_NODE = ["_off", "_prev", "_next", "_fprev", "_fnext", "_tag"];
const PER_LIST = { _heads: LINES * COLUMNS, _sl: LINES };
const INTS = ["_length", "_freeUnits", "_liveBlocks", "_freeBlocks", "_maxBlocks", "_worn", "_spare", "_fl", "_ib",
    "_mask"];
const FIELDS = [...PER_NODE, ...Object.keys(PER_LIST), ...INTS];
// No field holds how many owners one row can have. It follows from the width of a handle, 30 bits (HANDLE_BITS in
// Tlsf.js, not exported): the low _ib bits are the row, the rest is the number of the owner, from 1 up.
const MAX_HANDLE = 2 ** 30 - 1;

function fail(what) { throw new Error("[demo] unknown allocator layout: " + what); }

/** The instance, after a check that this is the layout we know. */
function open(pool) {
    if (!(pool instanceof RangeAllocator)) fail("not a RangeAllocator");
    const have = Object.keys(pool);
    for (const k of FIELDS) if (!have.includes(k)) fail("the allocator has no field " + k);
    for (const k of have) if (!FIELDS.includes(k)) fail("the allocator has a new field " + k);
    for (const k of INTS) if (!Number.isInteger(pool[k])) fail(k + " is not a whole number");
    const nodes = pool._off.length;
    for (const k of PER_NODE) if (!(pool[k] instanceof Int32Array) || pool[k].length !== nodes) fail(k);
    for (const k in PER_LIST) if (!(pool[k] instanceof Int32Array) || pool[k].length !== PER_LIST[k]) fail(k);
    if (pool._mask === 0) throw new Error("[demo] a reset() was cut short: nothing to show until one completes");
    if (pool._mask !== 2 ** pool._ib - 1) fail("_mask does not belong to _ib");
    if (pool._off[0] !== pool._length) fail("row 0 does not close the range");
    return pool;
}

/** A snapshot in the shape of snapshot.mjs. noSpace, noBlocks: the caller's counts of -1 and -2. */
export function snapshot(pool, noSpace = 0, noBlocks = 0) {
    const p = open(pool), nodes = p._off.length;
    let count = 0;
    for (let n = p._next[0]; n !== 0; n = p._next[n]) if (++count >= nodes) fail("the chain of blocks has no end");
    const list = () => new Int32Array(count);
    const row = list(), off = list(), size = list(), live = list(), handle = list(), uses = list();
    const before = list(), after = list(), nextFree = list();
    for (let n = p._next[0], i = 0; n !== 0; n = p._next[n], i++) {
        const tag = p._tag[n]; // live: the handle. Free: ~(the next handle), and ~0 if the row is worn out
        row[i] = n;
        off[i] = p._off[n];
        size[i] = p._off[p._next[n]] - p._off[n];
        before[i] = p._prev[n];
        after[i] = p._next[n];
        if (tag > 0) {
            live[i] = 1;
            handle[i] = tag;
            uses[i] = tag >>> p._ib;
        } else { // a worn-out row needs no case of its own: ~tag is 0, so handle and uses are 0
            nextFree[i] = p._fnext[n];
            handle[i] = -~tag;
            uses[i] = ~tag >>> p._ib;
        }
    }
    let typedBytes = 0;
    for (const k of PER_NODE) typedBytes += p[k].byteLength;
    for (const k in PER_LIST) typedBytes += p[k].byteLength;
    return {
        length: pool.length, usedUnits: pool.usedUnits, freeUnits: pool.freeUnits,
        liveBlocks: pool.liveBlocks, freeBlocks: pool.freeBlocks, maxBlocks: pool.maxBlocks,
        rows: nodes - 1, rowsWorn: p._worn, usesPerRow: MAX_HANDLE >>> p._ib, typedBytes, noSpace, noBlocks,
        spareRow: p._spare, spareHandle: p._spare === 0 ? 0 : ~p._tag[p._spare],
        row, off, size, live, handle, uses, before, after, nextFree,
        lineBits: p._fl, columnBits: p._sl.slice(), heads: p._heads.slice(),
    };
}

/**
 * The blocks in the order of the range, as { length, off, size, live }: what the strip draws. Unlike snapshot() it
 * takes an instance of any build of Tlsf.js that keeps its blocks in _off, _next and _tag, as half-fit.mjs makes one.
 * Cold, changes nothing, and throws if these fields do not describe one unbroken range.
 */
export function chain(pool) {
    if (pool === null || typeof pool !== "object") fail("not an allocator");
    const place = pool._off, next = pool._next, tag = pool._tag, length = pool._length;
    for (const a of [place, next, tag]) if (!(a instanceof Int32Array)) fail("no table _off, _next or _tag");
    const nodes = place.length;
    if (nodes === 0 || next.length !== nodes || tag.length !== nodes) fail("_off, _next and _tag differ in length");
    if (!Number.isInteger(length) || length < 0) fail("_length is not a whole number");
    if (pool._mask === 0) throw new Error("[demo] a reset() was cut short: nothing to show until one completes");
    if (place[0] !== length) fail("row 0 does not close the range");
    let count = 0; // a link that leads out of the table finds no 0 either, and ends here
    for (let n = next[0]; n !== 0; n = next[n]) if (++count >= nodes) fail("the chain of blocks does not come back");
    const off = new Int32Array(count), size = new Int32Array(count), live = new Int32Array(count);
    let end = 0; // where the block before ended: the next one starts there
    for (let n = next[0], i = 0; n !== 0; n = next[n], i++) {
        if (place[n] !== end || place[next[n]] <= end) fail("the blocks do not lie one behind the other");
        if (tag[n] === 0) fail("a block is neither used nor free");
        off[i] = end;
        end = place[next[n]];
        size[i] = end - off[i];
        live[i] = tag[n] > 0 ? 1 : 0;
    }
    if (end !== length) fail("the blocks do not fill the range");
    return { length, off, size, live };
}

/** The list that a free block of this size belongs to. */
export function listOf(size) {
    let line = 0, width = 1;
    while (size >= COLUMNS * 2 * width) { width *= 2; line++; }
    if (size >= COLUMNS) { line++; size = Math.floor(size / width) - COLUMNS; }
    return line * COLUMNS + size;
}

/** listOf() for the functions below, which run before every request of a scene: whole numbers only, and no loop. */
function ownList(size) {
    if (size < COLUMNS) return size;
    const line = 27 - Math.clz32(size);
    return (line - 1) * COLUMNS + (size >>> (line - 1));
}
function sizeNow(p, n) { return p._off[p._next[n]] - p._off[n]; }
/** Is a list above this one not empty? The search then takes the head of the lowest of them. */
function anyAbove(p, list) {
    return (p._sl[list >>> 5] & (-2 << list)) !== 0 || (p._fl & (-2 << (list >>> 5))) !== 0;
}
/**
 * How many blocks behind the head of the own list alloc(size) looks at when nothing else is left. The allocator does
 * not start this walk if size is more than all free units. No test is needed for that here: two blocks of one list
 * have more units together than any size of the list, so there is then no block behind the head.
 */
function behindHead(p, list, size) {
    if (p._heads[list] === 0) return 0;
    let count = 0;
    for (let n = p._fnext[p._heads[list]]; n !== 0; n = p._fnext[n]) {
        if (++count >= p._off.length) fail("a list has no end");
        if (sizeNow(p, n) >= size) break;
    }
    return count;
}
/** The guard of visits() and walks(). It makes nothing, so it tests less than open(). */
function checkCall(pool, size, align) {
    if (!(pool instanceof RangeAllocator)) fail("not a RangeAllocator");
    if (pool._mask === 0) throw new Error("[demo] a reset() was cut short: nothing to tell until one completes");
    if (!((size | 0) === size && size >= 1 && size <= MAX_LENGTH)) throw new RangeError("[demo] bad size");
    if (!((align | 0) === align && align >= 0 && align <= MAX_LENGTH)) throw new RangeError("[demo] bad align");
}

/**
 * How often the coming call looks at the size of a free block: alloc(size), or allocAligned(size, align) if align is
 * not 0. These are looks, not blocks: the last try of an aligned search can look at the same block a second time.
 * The same number as path(snapshot(pool), size, align).visited, but read from the live instance, and it allocates
 * nothing. The library itself counts nothing.
 */
export function visits(pool, size, align = 0) {
    checkCall(pool, size, align);
    if (pool._liveBlocks >= pool._maxBlocks) return 0;
    let looks = 0;
    if (align === 0 || size <= pool._length - (align - 1)) {
        const want = align === 0 ? size : size + (align - 1), own = ownList(want), head = pool._heads[own];
        if (head !== 0) {
            looks = 1;
            if (sizeNow(pool, head) >= want) return looks;
        }
        if (anyAbove(pool, own)) return looks + 1;
        if (align === 0) return looks + behindHead(pool, own, size);
    }
    return pool._fl === 0 ? looks : looks + 1; // the last try of an aligned search: the head of the highest list
}

/**
 * How many of these looks alloc(size) spends on the walk through its own list, behind the head: 0 unless the head is
 * too small and no list above has a block. visits() alone cannot show it: 2 looks can be a walk or a higher list.
 */
export function walks(pool, size) {
    checkCall(pool, size, 0);
    const own = ownList(size), head = pool._heads[own];
    if (pool._liveBlocks >= pool._maxBlocks || anyAbove(pool, own)) return 0;
    return head !== 0 && sizeNow(pool, head) >= size ? 0 : behindHead(pool, own, size);
}

/** Smallest and largest size of a list, as [lo, hi]. */
export function sizesOf(list) {
    const line = Math.floor(list / COLUMNS), column = list % COLUMNS;
    if (line === 0) return [column, column];
    const width = 2 ** (line - 1);
    return [(COLUMNS + column) * width, (COLUMNS + column + 1) * width - 1];
}

function lowest(bits) { return 31 - Math.clz32(bits & -bits); }

/**
 * What a call WILL do, told from the snapshot before it: alloc(size), or allocAligned(size, align) if align is given.
 * Returns { steps, visited, words, answer, index, off }: visited = free blocks looked at, words = words of bits read,
 * answer = the handle, -1 or -2, index = the block that is cut (-1: none), off = the place of the new block.
 *
 * steps, in the order of the search:
 *   { kind: "list", list }            the search turns to this list
 *   { kind: "block", index, fits }    it looks at this free block
 *   { kind: "columns", line, from }   it reads the bits of a line, and those from column `from` on count. from = 32:
 *                                     the own list is the last of its line, so the word is read and no bit counts
 *   { kind: "lines", from }           it reads the bits of the lines, and those from line `from` on count
 * The last try of an aligned search reads one or two words more (the lines, then the highest line that is not empty).
 * They count in `words` and have no step.
 */
export function path(s, size, align = 0) {
    const steps = [];
    let visited = 0, words = 0;
    const end = (answer, index, off) => ({ steps, visited, words, answer, index, off });
    if (s.liveBlocks >= s.maxBlocks) return end(NO_BLOCKS, -1, -1);

    const at = new Map();
    for (let i = 0; i < s.row.length; i++) at.set(s.row[i], i);
    const look = (row, need) => {
        const index = at.get(row);
        if (index === undefined) fail("a list names row " + row + ", which is no block");
        const fits = s.size[index] >= need;
        steps.push({ kind: "block", index, fits });
        visited++;
        return fits ? index : -1;
    };
    const gapAt = (index) => {
        const over = align === 0 ? 0 : s.off[index] % align;
        return over === 0 ? 0 : align - over;
    };
    const take = (index) => {
        const gap = gapAt(index);
        const whole = gap === 0 && s.size[index] === size && s.handle[index] !== 0;
        return end(whole ? -s.handle[index] : s.spareHandle, index, s.off[index] + gap);
    };

    // alloc always searches; allocAligned only if so many units can be there at all
    const want = align === 0 ? size : size + align - 1;
    if (align === 0 || want <= s.length) {
        const own = listOf(want);
        steps.push({ kind: "list", list: own });
        const head = s.heads[own];
        const first = head === 0 ? -1 : look(head, want);
        if (first >= 0) return take(first);
        let line = own >>> 5;
        steps.push({ kind: "columns", line, from: (own & 31) + 1 });
        words++;
        let bits = s.columnBits[line] & (-2 << own);
        if (bits === 0) {
            steps.push({ kind: "lines", from: line + 1 });
            words++;
            const lines = s.lineBits & (-2 << line);
            if (lines !== 0) {
                line = lowest(lines);
                steps.push({ kind: "columns", line, from: 0 });
                words++;
                bits = s.columnBits[line];
            }
        }
        if (bits !== 0) { // the allocator takes this block without a test, because every size of the list fits
            const list = line * COLUMNS + lowest(bits);
            steps.push({ kind: "list", list });
            return take(look(s.heads[list], want));
        }
        if (align === 0 && size <= s.freeUnits) { // nothing larger is free: the rest of the own list decides
            for (let r = head === 0 ? 0 : s.nextFree[at.get(head)]; r !== 0; r = s.nextFree[at.get(r)]) {
                const index = look(r, want);
                if (index >= 0) return take(index);
            }
        }
    }
    if (align !== 0) { // the aligned search has one more try: the first block of the highest list
        words += s.lineBits === 0 ? 1 : 2;
        if (s.lineBits !== 0) {
            const line = 31 - Math.clz32(s.lineBits);
            const list = line * COLUMNS + 31 - Math.clz32(s.columnBits[line]);
            steps.push({ kind: "list", list });
            const index = look(s.heads[list], size + gapAt(at.get(s.heads[list])));
            if (index >= 0) return take(index);
        }
    }
    return end(NO_SPACE, -1, -1);
}
