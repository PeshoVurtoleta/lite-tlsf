/**
 * @zakkster/lite-tlsf -- DRAFT ONLY. NOT A PACKAGE, NOT REVIEWED, NOT MEASURED.
 *
 * A first sketch of TLSF ("Two-Level Segregated Fit", Masmano, Ripoll, Crespo, Real, ECRTS 2004)
 * over ONE ArrayBuffer: variable-size alloc/free in O(1), no JS objects per block. It exists to
 * anchor ROADMAP.md. Every claim here is NOMINAL until the roadmap's research burst, gates and
 * measurements exist. See ROADMAP.md before using or extending it.
 *
 * Checked so far: draft-check.mjs (random alloc/free vs an independent overlap oracle + the
 * structural walk below). Nothing else.
 *
 * ---------------------------------------------------------------------------------------------
 * Memory layout. All internal addresses are WORD indexes into an Int32Array over the buffer
 * (1 word = 4 bytes). The public API speaks BYTE offsets of the payload.
 *
 *   block b (8-byte aligned, size a multiple of 8, >= 16 bytes):
 *     H[b]     size in bytes | FREE (bit 0)        size % 8 == 0, so bits 0..2 are free for flags
 *     H[b + 1] previous PHYSICAL block (word index), -1 for the first block   -> O(1) backward merge
 *     H[b + 2] next FREE block in its list   (only while free; overlaps the payload)
 *     H[b + 3] prev FREE block in its list   (only while free)
 *     payload starts at byte 4 * (b + 2), i.e. 8 bytes after the block start (8-aligned)
 *
 * Size classes. FL (first level) = floor(log2(size)) picks a power-of-two range; SL (second
 * level) splits that range into 2^SL_BITS equal sub-ranges. Sizes below SMALL = 2^(SL_BITS + 3)
 * map linearly (fl 0, sl = size / 8).
 *
 *   flBitmap      bit f set  <=> some list in row f is non-empty
 *   slBitmap[f]   bit s set  <=> list (f, s) is non-empty
 *   heads[f * SL_COUNT + s]   first free block of list (f, s), or -1
 *
 * alloc(n): round the request UP to the next list boundary (so every block in the found list
 * fits), then find a non-empty list with two bitmap scans: x & -x isolates the lowest set bit,
 * 31 - Math.clz32 turns it into an index. No loop over blocks. Split off the tail if it can hold
 * a minimum block.
 * free(p): merge with the next and previous PHYSICAL neighbours if they are free (boundary tags),
 * then push the result on its list.
 * ---------------------------------------------------------------------------------------------
 *
 * MIT (c) Zahary Shinikchiev <shinikchiev@yahoo.com>
 */

const NIL = -1;
const FREE = 1;
const SL_BITS = 4;                       // 16 sub-lists per row (open question R-3 in ROADMAP)
const SL_COUNT = 1 << SL_BITS;
const ALIGN_SHIFT = 3;                   // 8-byte alignment (Float64Array views need it)
const FL_SHIFT = SL_BITS + ALIGN_SHIFT;  // 7
const SMALL = 1 << FL_SHIFT;             // 128 bytes
const HEADER = 8;                        // size|flags + prevPhys
const MIN_BLOCK = 16;                    // header + two free-list links
const MAX_BYTES = 1 << 30;               // draft cap; keeps every size a positive int32

const fls = (x) => 31 - Math.clz32(x);   // index of the highest set bit (x > 0)
const ffs = (x) => 31 - Math.clz32(x & -x); // index of the lowest set bit (x != 0)

export class TlsfDraft {
    /** @param {number} bytes heap size; integer multiple of 8 in [16, 2^30]. */
    constructor(bytes) {
        if (!Number.isInteger(bytes) || bytes < MIN_BLOCK || bytes > MAX_BYTES || (bytes & 7) !== 0) {
            throw new RangeError("[lite-tlsf] bytes must be a multiple of 8 in [16, 2^30], got " + String(bytes));
        }
        this.buffer = new ArrayBuffer(bytes);
        this.H = new Int32Array(this.buffer);
        this.bytes = bytes;
        this.flCount = fls(bytes) - FL_SHIFT + 2;       // rows 0 .. mapping(bytes).fl
        if (this.flCount < 1) this.flCount = 1;
        this.heads = new Int32Array(this.flCount * SL_COUNT).fill(NIL);
        this.slBitmap = new Int32Array(this.flCount);
        this.flBitmap = 0;
        this._fl = 0;                                    // mapping output (two ints, no object)
        this._sl = 0;
        // One free block spans the whole heap.
        this.H[0] = bytes | FREE;
        this.H[1] = NIL;
        this._insert(0, bytes);
    }

    // --- size-class mapping ----------------------------------------------------------------
    /** Exact class of a block of `size` bytes -> this._fl / this._sl. */
    _mapInsert(size) {
        if (size < SMALL) {
            this._fl = 0;
            this._sl = size >>> ALIGN_SHIFT;
        } else {
            const f = fls(size);
            this._sl = (size >>> (f - SL_BITS)) ^ SL_COUNT;
            this._fl = f - FL_SHIFT + 1;
        }
    }

    /** Class to SEARCH for a request of `size`: rounded up so any block found there fits. */
    _mapSearch(size) {
        if (size >= SMALL) size += (1 << (fls(size) - SL_BITS)) - 1;
        this._mapInsert(size);
    }

    // --- free lists ------------------------------------------------------------------------
    _insert(b, size) {
        this._mapInsert(size);
        const fl = this._fl, sl = this._sl, i = fl * SL_COUNT + sl, H = this.H;
        const next = this.heads[i];
        H[b + 2] = next;
        H[b + 3] = NIL;
        if (next !== NIL) H[next + 3] = b;
        this.heads[i] = b;
        this.slBitmap[fl] |= 1 << sl;
        this.flBitmap |= 1 << fl;
    }

    _remove(b, size) {
        this._mapInsert(size);
        const fl = this._fl, sl = this._sl, i = fl * SL_COUNT + sl, H = this.H;
        const next = H[b + 2], prev = H[b + 3];
        if (prev !== NIL) H[prev + 2] = next; else this.heads[i] = next;
        if (next !== NIL) H[next + 3] = prev;
        if (this.heads[i] === NIL) {
            this.slBitmap[fl] &= ~(1 << sl);
            if (this.slBitmap[fl] === 0) this.flBitmap &= ~(1 << fl);
        }
    }

    /** First non-empty list at or above (fl, sl), or NIL. Two bitmap scans, no block walk. */
    _findList(fl, sl) {
        if (fl >= this.flCount) return NIL;
        let slMap = this.slBitmap[fl] & (~0 << sl);
        if (slMap === 0) {
            // `<<` takes its count mod 32, so fl + 1 === 32 would shift by 0: guard it.
            const flMap = fl + 1 < 32 ? this.flBitmap & (~0 << (fl + 1)) : 0;
            if (flMap === 0) return NIL;
            fl = ffs(flMap);
            slMap = this.slBitmap[fl];
        }
        return fl * SL_COUNT + ffs(slMap);
    }

    // --- public API ------------------------------------------------------------------------
    /**
     * Allocate `n` payload bytes. Returns the payload BYTE offset (8-aligned) or -1 when no block
     * fits (fail closed: never grows, never throws on exhaustion). Throws on a bad `n`.
     */
    alloc(n) {
        if (!Number.isInteger(n) || n < 1 || n > MAX_BYTES - HEADER) {
            throw new RangeError("[lite-tlsf] alloc size must be an integer in [1, 2^30 - 8], got " + String(n));
        }
        let size = (n + HEADER + 7) & ~7;
        if (size < MIN_BLOCK) size = MIN_BLOCK;
        this._mapSearch(size);
        const li = this._findList(this._fl, this._sl);
        if (li === NIL) return NIL;
        const H = this.H, b = this.heads[li];
        const bsize = H[b] & ~7;
        this._remove(b, bsize);
        const rest = bsize - size;
        if (rest >= MIN_BLOCK) {
            const r = b + (size >> 2);                  // split: the tail stays free
            H[r] = rest | FREE;
            H[r + 1] = b;
            const after = r + (rest >> 2);
            if ((after << 2) < this.bytes) H[after + 1] = r;
            this._insert(r, rest);
            H[b] = size;                                 // used, exact size
        } else {
            H[b] = bsize;                                // used, whole block (<= 15 B slack)
        }
        return (b + 2) << 2;
    }

    /** Free a payload offset returned by alloc. Throws on a bad offset or a double free. */
    free(p) {
        if (!Number.isInteger(p) || p < HEADER || p >= this.bytes || (p & 7) !== 0) {
            throw new RangeError("[lite-tlsf] free: not a payload offset: " + String(p));
        }
        const H = this.H;
        let b = (p >> 2) - 2;
        if ((H[b] & FREE) !== 0) throw new Error("[lite-tlsf] free: double free at " + p);
        // NOTE: an offset that was never returned by alloc is NOT detected here (open R-6).
        let size = H[b] & ~7;
        // Merge with the next physical block.
        const n = b + (size >> 2);
        if ((n << 2) < this.bytes && (H[n] & FREE) !== 0) {
            const ns = H[n] & ~7;
            this._remove(n, ns);
            size += ns;
        }
        // Merge with the previous physical block.
        const pv = H[b + 1];
        if (pv !== NIL && (H[pv] & FREE) !== 0) {
            const ps = H[pv] & ~7;
            this._remove(pv, ps);
            size += ps;
            b = pv;
        }
        H[b] = size | FREE;
        const after = b + (size >> 2);
        if ((after << 2) < this.bytes) H[after + 1] = b;
        this._insert(b, size);
    }

    /** Usable payload bytes of a live allocation (>= the requested n). */
    usableSize(p) { return (this.H[(p >> 2) - 2] & ~7) - HEADER; }

    // --- test/debug only (O(blocks); never on a hot path) ---------------------------------
    /**
     * Walk the physical chain and every free list; throw on the first broken invariant.
     * Returns { blocks, free, freeBytes, largestFree }.
     */
    _walk() {
        const H = this.H, end = this.bytes >> 2;
        let b = 0, prev = NIL, blocks = 0, free = 0, freeBytes = 0, largestFree = 0, prevFree = false;
        const freeSet = new Set();
        while (b < end) {
            const size = H[b] & ~7, isFree = (H[b] & FREE) !== 0;
            if (size < MIN_BLOCK || (size & 7) !== 0) throw new Error("walk: bad size " + size + " at " + b);
            if (H[b + 1] !== prev) throw new Error("walk: prevPhys " + H[b + 1] + " != " + prev + " at " + b);
            if (isFree && prevFree) throw new Error("walk: two adjacent free blocks at " + b);
            if (isFree) { free++; freeBytes += size; if (size > largestFree) largestFree = size; freeSet.add(b); }
            prevFree = isFree; prev = b; b += size >> 2; blocks++;
        }
        if (b !== end) throw new Error("walk: chain overruns the heap");
        let listed = 0;
        for (let f = 0; f < this.flCount; f++) {
            for (let s = 0; s < SL_COUNT; s++) {
                const i = f * SL_COUNT + s;
                const bit = (this.slBitmap[f] >>> s) & 1;
                if ((this.heads[i] !== NIL) !== (bit === 1)) throw new Error("walk: slBitmap mismatch " + f + "," + s);
                let lp = NIL;
                for (let x = this.heads[i]; x !== NIL; x = H[x + 2]) {
                    if (!freeSet.has(x)) throw new Error("walk: listed block " + x + " is not free");
                    if (H[x + 3] !== lp) throw new Error("walk: free-list prev link broken at " + x);
                    this._mapInsert(H[x] & ~7);
                    if (this._fl !== f || this._sl !== s) throw new Error("walk: block " + x + " in wrong list");
                    lp = x; listed++;
                }
            }
            if (((this.flBitmap >>> f) & 1) !== (this.slBitmap[f] !== 0 ? 1 : 0)) throw new Error("walk: flBitmap mismatch " + f);
        }
        if (listed !== free) throw new Error("walk: " + free + " free blocks but " + listed + " listed");
        return { blocks, free, freeBytes, largestFree };
    }
}

export default TlsfDraft;
