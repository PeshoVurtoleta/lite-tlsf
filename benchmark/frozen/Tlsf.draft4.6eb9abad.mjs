/**
 * @zakkster/lite-tlsf -- DRAFT 4 (draft 3 + audit fixes: atomic word-0 reset/_walk; pre-P0).
 *
 * Classic TLSF (Masmano et al. ECRTS 2004 / Conte layout) over one fixed-size ArrayBuffer or
 * SharedArrayBuffer: loop-free alloc/allocAligned/free/usableSize/statsInto, loop-free realloc
 * metadata (its move paths copy the payload: O(bytes), F-14), zero JS objects per block, zero
 * steady-state heap allocation (gated in draft4-check.mjs section 12), and out-of-band
 * live-offset validation (R-6).
 *
 * ---------------------------------------------------------------------------------------------
 * Ownership (F-10). The constructor FORMATS the buffer, and the free lists live in JS arrays
 * outside it, so two allocators on one buffer would hand out the same memory. Word 0 therefore
 * holds OWNER_TAG while an allocator owns the buffer: the constructor claims it with one
 * Atomics.compareExchange and throws if it is already claimed (also from another worker). Every
 * read and write of word 0 uses Atomics: a plain access racing an atomic one is a data race
 * (ECMA-262 29.9), and 29.11 advises against mixing the two on one location. The claim is atomic
 * by construction; draft4-race.mjs is its contended witness (STATISTICAL tier, once per release,
 * not part of draft4-check.mjs). release() gives the buffer
 * back and makes this instance unusable. R-7 is still open: one allocator per buffer, driven by
 * ONE thread; other threads may read and write only payloads they were handed.
 * The tag is ONE shared constant, so it cannot tell owners apart: release() clears word 0 whoever
 * claimed it. Recovery: to re-format a buffer whose owner is gone without release() (or that was
 * transferred / copied while owned), zero its first 4 bytes. After that, the old instance must
 * never be used again, not even its release(): it would clear the NEW owner's tag. A per-instance
 * stamp would close this; it needs layout room word 0 alone does not give (open for P0).
 *
 * ---------------------------------------------------------------------------------------------
 * Memory layout (all internal addresses `b` are ODD word indexes into Int32Array `H`, 4 B/word;
 * public API speaks 8-byte-aligned BYTE offsets of payloads).
 *
 *   Word 0                  ownership tag (OWNER_TAG while owned, F-10)
 *   Words 1 .. E - 1        arena (arenaBytes = bytes - 8, multiple of 8, >= 16)
 *   Word E = (bytes>>2) - 1 epilogue sentinel: size 0 | USED (FREE=0) | PREV_FREE
 *
 *   Every real block `b` (b is odd, size is multiple of 8, >= 16):
 *     H[b]                  size | PREV_FREE (bit 1) | FREE (bit 0)
 *     USED block:
 *       H[b + 1 .. b + w - 1]   payload: (size - 4) usable bytes, starting at byte 4 * (b + 1)
 *                               (b is odd => b + 1 is even => payload is ALWAYS 8-byte aligned)
 *     FREE block (w = size >>> 2 >= 4):
 *       H[b + 1]            nextFree word index, or -1
 *       H[b + 2]            prevFree word index, or -1
 *       H[b + w - 1]        footer = b (sits at nextBlock - 1 for O(1) backward merge)
 *
 * Size classes (SL_BITS = 5 -> 32 sub-lists per row, filling all 32 bits of Int32 slBitmap[fl]):
 *   size < 256 (SMALL):     fl = 0, sl = size >>> 3  (exact 8 B buckets: 16..248)
 *   size >= 256:            f = fls(size), fl = f - 7, sl = (size >>> (f - 5)) ^ 32
 *   Packed class index:     idx = (fl << 5) | sl  (single Smi in [2, 735]; flCount <= 23).
 *
 * F-1 mitigation & single-map search: _findListFor(size) maps `size` ONCE to `idx = mapClass(size)`
 * and probes `heads[idx]` in O(1); if non-NIL and `size` fits, it takes that head directly (zero
 * bitmap scan on exact hits; avoids false exhaustion on non-boundary fresh/tight heaps). Otherwise
 * it scans strictly above `idx` starting at `idx + 1`, where every block is guaranteed >= size
 * (eliminating a separate _mapSearch round-up). Remaining O(1) limit: a fitting block sitting
 * behind a smaller block in the same >=512 B class is not scanned (documented; F-1/F-8).
 *
 * R-6 guard: `liveBitmap` (Int32Array, 1 bit per 8 B, outside `this.buffer`) tracks every live
 * payload offset `p >>> 3`. free / realloc / usableSize reject any offset that is not a live
 * allocation, whatever the buffer holds. It does NOT protect the in-band headers (F-11): a write
 * past usableSize(p) lands on the next block's header word and can corrupt the heap undetected.
 * `_walk()` (debug, O(blocks)) may catch such damage afterwards; it is not guaranteed to.
 * Memory cost: 1 bit per 8 B = 1/64 of the heap (1.5625%), allocated up front by the constructor
 * whatever the block count: 16 MiB for a 1 GiB heap (F-21, open for P0).
 *
 * Hot-path bytecode note: ESM module `const` reads emit `LdaImmutableCurrentContextSlot` +
 * `ThrowReferenceErrorIfHole` in V8 Ignition and inhibit `*Smi` immediate opcodes. Hot methods
 * therefore use inline integer literals (matching the documented constants below) so every core
 * callee fits within TurboFan's 920 B cumulative inlining budget with zero dropped callees
 * (draft 2: peak 798 / 920 B in a steady alloc/free loop, node v26.8.2, 2026-12-15).
 * The caps are exported (MAX_PAYLOAD, MAX_ALIGN); draft4-check.mjs section 11 ties every
 * hand-copied cap literal to them by behaviour at cap and cap + 1 (F-14).
 * ---------------------------------------------------------------------------------------------
 *
 * MIT (c) Zahary Shinikchiev <shinikchiev@yahoo.com>
 */

// Layout & class constants (mirrored as inline Smi literals in hot methods; see note above).
const NIL = -1;
const FREE = 1;
const PREV_FREE = 2;
const SIZE_MASK = -8;                    // ~7

const SL_BITS = 5;                       // 32 sub-lists per row (fills Int32 slBitmap)
const SL_COUNT = 32;                     // 1 << SL_BITS
const SL_MASK = 31;                      // SL_COUNT - 1
const ALIGN_SHIFT = 3;                   // 8-byte payload alignment
const FL_SHIFT = 8;                      // SL_BITS + ALIGN_SHIFT
const SMALL = 256;                       // 1 << FL_SHIFT

const HEADER = 4;                        // per-block overhead (used blocks)
const PROLOGUE_EPILOGUE = 8;             // word 0 (ownership tag) + word E (epilogue sentinel)
const MIN_BLOCK = 16;                    // header + nextFree + prevFree + footer
const MIN_HEAP = 24;                     // MIN_BLOCK + PROLOGUE_EPILOGUE
const MAX_BYTES = 1073741824;            // 1 << 30 (1 GiB cap; sizes & offsets stay positive int32)

/** Largest `n` accepted by alloc / allocAligned / realloc (MAX_BYTES - PROLOGUE_EPILOGUE - HEADER). */
export const MAX_PAYLOAD = 1073741812;
/** Largest `align` accepted by allocAligned (1 << 29). */
export const MAX_ALIGN = 536870912;
/** Word 0 while an allocator owns the buffer ("TLSF" in ASCII, little-endian bytes "FSLT"). F-10. */
export const OWNER_TAG = 0x544c5346;

const getABLen = Object.getOwnPropertyDescriptor(ArrayBuffer.prototype, "byteLength").get;
const getABRes = Object.getOwnPropertyDescriptor(ArrayBuffer.prototype, "resizable")?.get || null;
const getSABLen = typeof SharedArrayBuffer === "function"
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, "byteLength").get
    : null;
const getSABGrow = typeof SharedArrayBuffer === "function"
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, "growable")?.get || null
    : null;
// %TypedArray%.prototype getters: brand checks that work across realms (F-13) and ignore a subclass's
// own `length` override. The tag getter returns undefined (never throws) for a non-typed-array.
const TypedArrayProto = Object.getPrototypeOf(Int32Array.prototype);
const getTATag = Object.getOwnPropertyDescriptor(TypedArrayProto, Symbol.toStringTag).get;
const getTALen = Object.getOwnPropertyDescriptor(TypedArrayProto, "length").get;
const EMPTY_I32 = new Int32Array(0);
const EMPTY_U8 = new Uint8Array(0);

/** Exact packed class index `(fl << 5) | sl` in [2, 735] for block `size` (multiple of 8, >= 16). */
function mapClass(size) {
    if (size < 256) return size >>> 3;
    const f = 31 - Math.clz32(size);
    return ((f - 7) << 5) | ((size >>> (f - 5)) ^ 32);
}

// --- cold error helpers (kept out of hot bodies so V8 bytecode/inlining budgets stay tight) ---
function throwBadSize(op, n) {
    throw new RangeError(
        "[lite-tlsf] " + op + " size must be an integer in [1, " + MAX_PAYLOAD + "], got " + String(n)
    );
}
function throwBadAlign(align) {
    throw new RangeError(
        "[lite-tlsf] align must be a power of 2 in [1, " + MAX_ALIGN + "], got " + String(align)
    );
}
function throwBadOffset(op, p) {
    throw new RangeError("[lite-tlsf] " + op + ": invalid payload offset: " + String(p));
}
function throwNotLive(op, p) {
    throw new Error("[lite-tlsf] " + op + ": offset is not a live allocation: " + String(p));
}
function throwDetached() {
    throw new TypeError("[lite-tlsf] backing ArrayBuffer is detached, or release() was called");
}
function throwOwned() {
    throw new Error(
        "[lite-tlsf] buffer is already owned by a lite-tlsf allocator (word 0 == OWNER_TAG); " +
        "call release() on that allocator first, or, if it is gone (or the buffer was transferred or " +
        "copied while owned), zero bytes 0..3 to re-format (F-10)"
    );
}
function throwBadStatsType() {
    throw new TypeError("[lite-tlsf] statsInto requires an Int32Array or Float64Array");
}
function throwShortStats() {
    throw new RangeError("[lite-tlsf] statsInto requires a typed array of length >= " + STAT_LEN);
}

/** Brand-check an external ArrayBuffer / SharedArrayBuffer (cross-realm safe; rejects resizable / growable). */
function inspectBuffer(val) {
    if (val !== null && typeof val === "object") {
        try {
            const bytes = getABLen.call(val);
            if (getABRes !== null && getABRes.call(val)) {
                throw new TypeError("[lite-tlsf] resizable ArrayBuffer is not supported (fixed-size required)");
            }
            return bytes;
        } catch (e) {
            if (e instanceof TypeError && e.message.startsWith("[lite-tlsf]")) throw e;
        }
        if (getSABLen !== null) {
            try {
                const bytes = getSABLen.call(val);
                if (getSABGrow !== null && getSABGrow.call(val)) {
                    throw new TypeError(
                        "[lite-tlsf] growable SharedArrayBuffer is not supported (fixed-size required)"
                    );
                }
                return bytes;
            } catch (e) {
                if (e instanceof TypeError && e.message.startsWith("[lite-tlsf]")) throw e;
            }
        }
    }
    throw new TypeError("[lite-tlsf] expected byte length or fixed-size ArrayBuffer/SharedArrayBuffer");
}

/**
 * Indices for `statsInto(out)`. ALLOC_COUNT and FREE_COUNT count BLOCKS committed and released, not
 * public calls (F-16): a realloc that moves to a fresh block adds 1 to each; a realloc that stays in
 * place or slides into its free previous neighbor adds 0. ALLOC_COUNT - FREE_COUNT === LIVE_BLOCKS
 * (read into a Float64Array: an Int32Array wraps a counter past 2^31 - 1). REALLOC_INPLACE counts
 * neither kind of move.
 */
export const STAT_ARENA_BYTES     = 0;
export const STAT_USED_BYTES      = 1;
export const STAT_FREE_BYTES      = 2;
export const STAT_LIVE_BLOCKS     = 3;
export const STAT_FREE_BLOCKS     = 4;
export const STAT_LARGEST_HEAD    = 5; // block size (incl. 4 B header) at head of highest non-empty class
export const STAT_ALLOC_COUNT     = 6;
export const STAT_FREE_COUNT      = 7;
export const STAT_FAIL_COUNT      = 8;
export const STAT_EXACT_HITS      = 9; // O(1) exact-class head hits (no bitmap scan needed)
export const STAT_REALLOC_INPLACE = 10; // zero-copy in-place reallocs (offset unchanged)
export const STAT_LEN             = 11;

export class TlsfDraft4 {
    /**
     * @param {number | ArrayBuffer | SharedArrayBuffer} bytesOrBuffer
     *   Either a heap byte size (multiple of 8 in [24, 2^30]) or an existing fixed-size backing buffer.
     *   A passed buffer is CLAIMED and FORMATTED: its contents are discarded. Throws if another
     *   allocator owns it (word 0 == OWNER_TAG, F-10); nothing is written in that case.
     */
    constructor(bytesOrBuffer) {
        let buffer;
        let bytes;
        if (typeof bytesOrBuffer === "number") {
            bytes = bytesOrBuffer;
            if (!Number.isInteger(bytes) || bytes < MIN_HEAP || bytes > MAX_BYTES || (bytes & 7) !== 0) {
                throw new RangeError(
                    "[lite-tlsf] bytes must be a multiple of 8 in [24, 2^30], got " + String(bytes)
                );
            }
            buffer = new ArrayBuffer(bytes);
        } else {
            bytes = inspectBuffer(bytesOrBuffer);
            if (bytes < MIN_HEAP || bytes > MAX_BYTES || (bytes & 7) !== 0) {
                throw new RangeError(
                    "[lite-tlsf] buffer.byteLength must be a multiple of 8 in [24, 2^30], got " + String(bytes)
                );
            }
            buffer = bytesOrBuffer;
        }

        this.buffer = buffer;
        this.H = new Int32Array(buffer);
        this.u8 = new Uint8Array(buffer);
        this.bytes = bytes;
        this.arenaBytes = bytes - PROLOGUE_EPILOGUE;
        this.maxPayload = this.arenaBytes - HEADER;
        this._maxOffset = bytes - MIN_BLOCK;         // <= 2^30 - 16: always a 31-bit signed Smi
        this._epilogue = (bytes >>> 2) - 1;

        this.flCount = this.arenaBytes < SMALL ? 1 : 31 - Math.clz32(this.arenaBytes) - FL_SHIFT + 2;
        this.heads = new Int32Array(this.flCount * SL_COUNT);
        this.slBitmap = new Int32Array(this.flCount);
        this.liveBitmap = new Int32Array(((bytes >>> 3) + 31) >>> 5);

        this.flBitmap = 0;

        this._liveBlocks = 0;
        this._freeBlocks = 0;
        this._freeBytes = 0;
        this._allocCount = 0;
        this._freeCount = 0;
        this._failCount = 0;
        this._exactHits = 0;
        this._reallocInPlace = 0;
        this._released = false;

        // F-10: claim the buffer LAST (every fallible step above has run), so a throw never leaves it
        // claimed. compareExchange makes the claim atomic against a constructor in another worker
        // (by construction; draft4-check.mjs only witnesses SERIALIZED claims).
        const H = this.H;
        const old = Atomics.load(H, 0);
        if (old === OWNER_TAG || Atomics.compareExchange(H, 0, old, OWNER_TAG) !== old) throwOwned();

        this.reset();
    }

    /**
     * Give the buffer back (word 0 := 0) and make this instance unusable: every later method throws
     * TypeError, as on a detached buffer, once its argument checks pass (a bad argument still throws
     * RangeError first). Live offsets become meaningless; the payload bytes are untouched. The JS-side
     * metadata (heads, bitmaps) is dropped. Idempotent. Cold path: the hot methods pay nothing for it
     * (they already test H.length before touching any metadata).
     * `this.buffer` is KEPT on purpose (F-17): for a heap built from a byte size it is the only way to
     * hand the memory to a new allocator. So a released instance still retains the whole buffer; drop
     * the instance too to let it be collected.
     */
    release() {
        if (this._released) return;
        this._released = true;
        const H = this.H;
        // Clears word 0 only if it holds OWNER_TAG, i.e. never clobbers non-tag data; it CANNOT tell
        // this instance's claim from another owner's (see the Ownership note). Detached: length 0.
        if (H.length !== 0) Atomics.compareExchange(H, 0, OWNER_TAG, 0);
        this.H = EMPTY_I32;
        this.u8 = EMPTY_U8;
        this.heads = EMPTY_I32;
        this.slBitmap = EMPTY_I32;
        this.liveBitmap = EMPTY_I32;
    }

    /** Reset allocator metadata back to a single free block spanning the arena (zero allocations). */
    reset() {
        const H = this.H;
        if (H.length === 0) throwDetached();
        const E = this._epilogue;
        const arena = this.arenaBytes;

        this.heads.fill(NIL);
        this.slBitmap.fill(0);
        this.liveBitmap.fill(0);
        this.flBitmap = 0;

        this._liveBlocks = 0;
        this._freeBlocks = 0;
        this._freeBytes = 0;
        this._allocCount = 0;
        this._freeCount = 0;
        this._failCount = 0;
        this._exactHits = 0;
        this._reallocInPlace = 0;

        // Ownership tag (F-10); atomic store avoids a data race with concurrent SAB claims.
        Atomics.store(H, 0, OWNER_TAG);
        H[1] = arena | FREE;         // single free block spanning [1, E)
        H[E - 1] = 1;                // footer of block 1
        H[E] = PREV_FREE;            // epilogue sentinel: size 0, USED, prev is free
        this._insert(1, arena);
    }

    // --- free lists (O(1), loop-free) ------------------------------------------------------
    _insert(b, size) {
        const i = mapClass(size);
        const fl = i >>> 5;
        const H = this.H;
        const heads = this.heads;
        const next = heads[i];
        H[b + 1] = next;
        H[b + 2] = -1;
        if (next >= 0) H[next + 2] = b;
        heads[i] = b;
        this.slBitmap[fl] |= 1 << i;
        this.flBitmap |= 1 << fl;
        this._freeBlocks++;
        this._freeBytes += size;
    }

    _remove(b, size) {
        const i = mapClass(size);
        const H = this.H;
        const next = H[b + 1];
        const prev = H[b + 2];
        if (prev >= 0) {
            H[prev + 1] = next;
            if (next >= 0) H[next + 2] = prev;
        } else {
            this.heads[i] = next;
            if (next >= 0) {
                H[next + 2] = -1;
            } else {
                const fl = i >>> 5;
                if ((this.slBitmap[fl] &= ~(1 << i)) === 0) this.flBitmap &= ~(1 << fl);
            }
        }
        this._freeBlocks--;
        this._freeBytes -= size;
    }

    /** Pop and return the head block of non-empty free list `li` (avoids mapClass + prev branch). */
    _popHead(li) {
        const heads = this.heads;
        const b = heads[li];
        const H = this.H;
        const next = H[b + 1];
        heads[li] = next;
        if (next >= 0) {
            H[next + 2] = -1;
        } else {
            const fl = li >>> 5;
            if ((this.slBitmap[fl] &= ~(1 << li)) === 0) this.flBitmap &= ~(1 << fl);
        }
        this._freeBlocks--;
        this._freeBytes -= H[b] & -8;
        return b;
    }

    /** First non-empty list index at or above (fl, sl), or -1. Two bitmap scans, no loops. */
    _findList(fl, sl) {
        if (fl >= this.flCount) return -1;
        const slbm = this.slBitmap;
        let slMap = slbm[fl] & (-1 << sl);
        if (slMap === 0) {
            // flCount <= 23, so fl + 1 <= 23 < 32 (shift never wraps mod 32).
            const flMap = this.flBitmap & (-1 << (fl + 1));
            if (flMap === 0) return -1;
            fl = 31 - Math.clz32(flMap & -flMap);
            slMap = slbm[fl];
        }
        return (fl << 5) + (31 - Math.clz32(slMap & -slMap));
    }

    /** Find list index holding a fitting free head for `size`, or -1. O(1), single mapClass. */
    _findListFor(size) {
        if (size > this.arenaBytes) return -1;
        const idx = mapClass(size);
        const head = this.heads[idx];
        if (head >= 0 && (this.H[head] & -8) >= size) {
            this._exactHits++;
            return idx;
        }
        const next = idx + 1;
        return this._findList(next >>> 5, next);
    }

    /** Cold O(1) fallback for allocAligned: check whether the highest class's head aligns in place. */
    _findAlignedFallback(size, alignMask) {
        if (this.flBitmap === 0) return -1;
        const fl = 31 - Math.clz32(this.flBitmap);
        const sl = 31 - Math.clz32(this.slBitmap[fl]);
        const li = (fl << 5) + sl;
        const cand = this.heads[li];
        const csize = this.H[cand] & -8;
        const p0 = (cand + 1) << 2;
        const gap = (p0 & alignMask) === 0 ? 0 : (((p0 + 16 + alignMask) & ~alignMask) - p0);
        return csize < size + gap ? -1 : li;
    }

    /** Commit block `b` (already popped from free list) as used, splitting excess tail. */
    _finishAlloc(b, bsize, size, prevFlag) {
        const H = this.H;
        const rest = bsize - size;
        const after = b + (bsize >>> 2);
        if (rest >= 16) {
            H[b] = size | prevFlag;
            const r = b + (size >>> 2);
            H[r] = rest | 1;
            H[after - 1] = r;
            H[after] |= 2;
            this._insert(r, rest);
        } else {
            H[b] = bsize | prevFlag;
            H[after] &= -3;
        }
        const p = (b + 1) << 2;
        this.liveBitmap[p >>> 8] |= 1 << (p >>> 3);
        this._liveBlocks++;
        this._allocCount++;
        return p;
    }

    /** Cold move path for realloc: neighbor slide into free prev (+ next), else fresh alloc+copy+free. */
    _reallocMove(p, b, curSize, prevFlag, reqSize) {
        const H = this.H;
        if (prevFlag !== 0) {
            const pv = H[b - 1];
            const ps = H[pv] & -8;
            const n = b + (curSize >>> 2);
            const nhdr = H[n];
            const ns = (nhdr & 1) !== 0 ? (nhdr & -8) : 0;
            const combined = ps + curSize + ns;
            if (combined >= reqSize) {
                this._remove(pv, ps);
                if (ns !== 0) this._remove(n, ns);
                const oldSlot = p >>> 3;
                this.liveBitmap[oldSlot >>> 5] &= ~(1 << oldSlot);
                const np = (pv + 1) << 2;
                this.u8.copyWithin(np, p, p + curSize - 4);
                const rest = combined - reqSize;
                if (rest >= 16) {
                    H[pv] = reqSize;
                    const r = pv + (reqSize >>> 2);
                    H[r] = rest | 1;
                    const after = r + (rest >>> 2);
                    H[after - 1] = r;
                    H[after] |= 2;
                    this._insert(r, rest);
                } else {
                    H[pv] = combined;
                    H[pv + (combined >>> 2)] &= -3;
                }
                const newSlot = np >>> 3;
                this.liveBitmap[newSlot >>> 5] |= 1 << newSlot;
                return np;
            }
        }

        const li = this._findListFor(reqSize);
        if (li < 0) {
            this._failCount++;
            return -1;
        }
        const nb = this._popHead(li);
        const np = this._finishAlloc(nb, H[nb] & -8, reqSize, 0);
        this.u8.copyWithin(np, p, p + curSize - 4);
        this.free(p);
        return np;
    }

    // --- public API ------------------------------------------------------------------------
    /**
     * Allocate `n` payload bytes (8-byte aligned). Returns byte offset or -1 on exhaustion.
     * Throws RangeError on invalid `n`; TypeError if backing buffer was detached or release() was called.
     */
    alloc(n) {
        if (typeof n !== "number" || (n | 0) !== n || n < 1 || n > 1073741812) {
            throwBadSize("alloc", n);
        }
        const H = this.H;
        if (H.length === 0) throwDetached();
        let size = (n + 11) & -8;
        if (size < 16) size = 16;
        const li = this._findListFor(size);
        if (li < 0) {
            this._failCount++;
            return -1;
        }
        const b = this._popHead(li);
        return this._finishAlloc(b, H[b] & -8, size, 0);
    }

    /**
     * Allocate `n` payload bytes aligned to `align` (power of 2 in [1, 2^29]).
     * Validates `n` first (errors name allocAligned), then `align`; alignments <= 8 then delegate to
     * `alloc(n)`. Returns byte offset or -1 on exhaustion.
     * Note (O(1) limit): if worst-case search misses, only the highest non-empty class's head
     * is probed for in-place alignment; a smaller already-aligned block in another class is not scanned.
     */
    allocAligned(n, align) {
        if (typeof n !== "number" || (n | 0) !== n || n < 1 || n > 1073741812) {
            throwBadSize("allocAligned", n);
        }
        if (
            typeof align !== "number" || (align | 0) !== align || align < 1 || align > 536870912 ||
            (align & (align - 1)) !== 0
        ) {
            throwBadAlign(align);
        }
        if (align <= 8) return this.alloc(n);
        const H = this.H;
        if (H.length === 0) throwDetached();
        let size = (n + 11) & -8;
        if (size < 16) size = 16;

        const alignMask = align - 1;
        const searchSize = size + align + 8;
        let li = searchSize <= this.arenaBytes ? this._findListFor(searchSize) : -1;
        if (li < 0) {
            li = this._findAlignedFallback(size, alignMask);
            if (li < 0) {
                this._failCount++;
                return -1;
            }
        }

        let b = this._popHead(li);
        let bsize = H[b] & -8;
        const p0 = (b + 1) << 2;
        let prevFlag = 0;
        if ((p0 & alignMask) !== 0) {
            const gap = ((p0 + 16 + alignMask) & ~alignMask) - p0;
            const a = b + (gap >>> 2);
            H[b] = gap | 1;
            H[a - 1] = b;
            this._insert(b, gap);
            b = a;
            bsize -= gap;
            prevFlag = 2;
        }
        return this._finishAlloc(b, bsize, size, prevFlag);
    }

    /**
     * Free a live payload offset returned by `alloc`, `allocAligned`, or `realloc`.
     * Throws on out-of-range, unaligned, bogus, interior, or already-freed offsets (R-6).
     */
    free(p) {
        if (typeof p !== "number" || (p & -8) !== p || p < 8 || p > this._maxOffset) {
            throwBadOffset("free", p);
        }
        const H = this.H;
        if (H.length === 0) throwDetached();
        const slot = p >>> 3;
        const bw = p >>> 8;
        const bmask = 1 << slot;
        const live = this.liveBitmap;
        if ((live[bw] & bmask) === 0) throwNotLive("free", p);
        live[bw] &= ~bmask;
        this._liveBlocks--;
        this._freeCount++;

        let b = (p >>> 2) - 1;
        const hdr = H[b];
        let size = hdr & -8;

        // Merge with next physical block if free (epilogue has FREE=0, no bounds branch).
        const n = b + (size >>> 2);
        const nhdr = H[n];
        if ((nhdr & 1) !== 0) {
            const ns = nhdr & -8;
            this._remove(n, ns);
            size += ns;
        }

        // Merge with previous physical block if PREV_FREE is set (footer sits at H[b - 1]).
        if ((hdr & 2) !== 0) {
            const pv = H[b - 1];
            const ps = H[pv] & -8;
            this._remove(pv, ps);
            size += ps;
            b = pv;
        }

        H[b] = size | 1;
        const after = b + (size >>> 2);
        H[after - 1] = b;
        H[after] |= 2;
        this._insert(b, size);
    }

    /**
     * Resize a live allocation to `newSize` bytes. Metadata work is loop-free; the two move paths
     * copy the old payload (O(bytes), F-14).
     * - Shrinks or grows forward in place with zero copy when possible (offset unchanged).
     * - Else slides left into a free previous (+ optional free next) neighbor with zero extra peak memory.
     * - Else allocates a fresh 8-byte-aligned block, copies existing payload bytes, and frees `p`.
     * - Fail-closed: returns -1 and leaves `p` intact if no region fits; throws before mutating on bad args.
     */
    realloc(p, newSize) {
        if (typeof p !== "number" || (p & -8) !== p || p < 8 || p > this._maxOffset) {
            throwBadOffset("realloc", p);
        }
        if (typeof newSize !== "number" || (newSize | 0) !== newSize || newSize < 1 || newSize > 1073741812) {
            throwBadSize("realloc", newSize);
        }
        const H = this.H;
        if (H.length === 0) throwDetached();
        if ((this.liveBitmap[p >>> 8] & (1 << (p >>> 3))) === 0) throwNotLive("realloc", p);

        let reqSize = (newSize + 11) & -8;
        if (reqSize < 16) reqSize = 16;
        if (reqSize > this.arenaBytes) {
            this._failCount++;
            return -1;
        }

        const b = (p >>> 2) - 1;
        const hdr = H[b];
        const curSize = hdr & -8;
        const prevFlag = hdr & 2;
        let split = 0;

        if (reqSize <= curSize) {
            // 1. Shrink or keep in place (coalesce split tail with free next block if needed).
            split = curSize - reqSize;
            if (split < 16) {
                this._reallocInPlace++;
                return p;
            }
            const n = b + (curSize >>> 2);
            const nhdr = H[n];
            if ((nhdr & 1) !== 0) {
                const ns = nhdr & -8;
                this._remove(n, ns);
                split += ns;
            }
        } else {
            // 2. Grow in place into a free next physical block; else cold neighbor-slide / move.
            const n = b + (curSize >>> 2);
            const nhdr = H[n];
            if ((nhdr & 1) === 0) return this._reallocMove(p, b, curSize, prevFlag, reqSize);
            const ns = nhdr & -8;
            const combined = curSize + ns;
            if (combined < reqSize) return this._reallocMove(p, b, curSize, prevFlag, reqSize);
            this._remove(n, ns);
            split = combined - reqSize;
            if (split < 16) {
                H[b] = combined | prevFlag;
                H[b + (combined >>> 2)] &= -3;
                this._reallocInPlace++;
                return p;
            }
        }

        // Shared tail-split path for both shrink and grow-in-place.
        H[b] = reqSize | prevFlag;
        const r = b + (reqSize >>> 2);
        H[r] = split | 1;
        const after = r + (split >>> 2);
        H[after - 1] = r;
        H[after] |= 2;
        this._insert(r, split);
        this._reallocInPlace++;
        return p;
    }

    /** Usable payload bytes of a live allocation (>= requested n). Validates live status (R-6). */
    usableSize(p) {
        if (typeof p !== "number" || (p & -8) !== p || p < 8 || p > this._maxOffset) {
            throwBadOffset("usableSize", p);
        }
        const H = this.H;
        if (H.length === 0) throwDetached();
        if ((this.liveBitmap[p >>> 8] & (1 << (p >>> 3))) === 0) throwNotLive("usableSize", p);
        return (H[(p >>> 2) - 1] & -8) - 4;
    }

    /**
     * Write allocator stats into caller-provided `out` (Int32Array or Float64Array, length >= STAT_LEN).
     * Zero allocations, O(1). Use Float64Array for exact counters beyond 2^31 - 1.
     * Brand-checked across realms (F-13); a detached `out` reads as length 0 and throws RangeError.
     */
    statsInto(out) {
        const tag = getTATag.call(out);
        if (tag !== "Int32Array" && tag !== "Float64Array") throwBadStatsType();
        if (!(getTALen.call(out) >= 11)) throwShortStats();
        const H = this.H;
        if (H.length === 0) throwDetached();
        let largestHead = 0;
        const flb = this.flBitmap;
        if (flb !== 0) {
            const fl = 31 - Math.clz32(flb);
            const sl = 31 - Math.clz32(this.slBitmap[fl]);
            largestHead = H[this.heads[(fl << 5) + sl]] & -8;
        }
        out[0]  = this.arenaBytes;
        out[1]  = this.arenaBytes - this._freeBytes;
        out[2]  = this._freeBytes;
        out[3]  = this._liveBlocks;
        out[4]  = this._freeBlocks;
        out[5]  = largestHead;
        out[6]  = this._allocCount;
        out[7]  = this._freeCount;
        out[8]  = this._failCount;
        out[9]  = this._exactHits;
        out[10] = this._reallocInPlace;
        return out;
    }

    // --- test/debug only (O(blocks); never on a hot path) ----------------------------------
    /**
     * Walk the entire physical chain, epilogue, liveBitmap, free lists, bitmaps, and running stats.
     * Throws on the first broken invariant.
     */
    _walk() {
        const H = this.H;
        if (H.length === 0) throwDetached();
        const E = this._epilogue;
        const tag = Atomics.load(H, 0);
        if (tag !== OWNER_TAG) throw new Error("walk: ownership tag corrupted: " + tag);

        let b = 1;
        let prev = NIL;
        let blocks = 0;
        let live = 0;
        let free = 0;
        let freeBytes = 0;
        let largestFree = 0;
        let prevFree = false;
        const freeSet = new Set();

        while (b < E) {
            if ((b & 1) !== 1) throw new Error("walk: header word not odd at " + b);
            const hdr = H[b];
            const size = hdr & SIZE_MASK;
            const isFree = (hdr & FREE) !== 0;
            const flagPrevFree = (hdr & PREV_FREE) !== 0;

            if (size < MIN_BLOCK || (size & 7) !== 0) {
                throw new Error("walk: bad size " + size + " at " + b);
            }
            if (flagPrevFree !== prevFree) {
                throw new Error("walk: PREV_FREE mismatch at " + b);
            }
            if (prevFree && H[b - 1] !== prev) {
                throw new Error("walk: footer " + H[b - 1] + " != " + prev + " before " + b);
            }
            if (isFree && prevFree) {
                throw new Error("walk: two adjacent free blocks at " + b);
            }

            const p = (b + 1) << 2;
            const slot = p >>> 3;
            const isMarkedLive = (this.liveBitmap[slot >>> 5] & (1 << slot)) !== 0;
            if (isFree && isMarkedLive) {
                throw new Error("walk: free block marked live at payload " + p);
            }
            if (!isFree && !isMarkedLive) {
                throw new Error("walk: used block missing liveBitmap bit at payload " + p);
            }

            if (isFree) {
                free++;
                freeBytes += size;
                if (size > largestFree) largestFree = size;
                freeSet.add(b);
            } else {
                live++;
            }

            prevFree = isFree;
            prev = b;
            b += size >>> 2;
            blocks++;
        }

        if (b !== E) throw new Error("walk: physical chain ended at " + b + ", expected epilogue " + E);
        const ehdr = H[E];
        if ((ehdr & SIZE_MASK) !== 0 || (ehdr & FREE) !== 0) {
            throw new Error("walk: epilogue corrupted: " + ehdr);
        }
        if (((ehdr & PREV_FREE) !== 0) !== prevFree) {
            throw new Error("walk: epilogue PREV_FREE mismatch");
        }
        if (prevFree && H[E - 1] !== prev) {
            throw new Error("walk: last block footer " + H[E - 1] + " != " + prev);
        }

        // Verify total set bits in liveBitmap === live (catches stray interior bits).
        let liveBits = 0;
        const bm = this.liveBitmap;
        for (let i = 0; i < bm.length; i++) {
            let w = bm[i];
            if (w === 0) continue;
            w = w - ((w >>> 1) & 0x55555555);
            w = (w & 0x33333333) + ((w >>> 2) & 0x33333333);
            liveBits += (((w + (w >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24;
        }
        if (liveBits !== live) {
            throw new Error("walk: liveBitmap has " + liveBits + " bits set, expected " + live);
        }

        // Verify free lists and two-level bitmaps.
        let listed = 0;
        for (let f = 0; f < this.flCount; f++) {
            for (let s = 0; s < SL_COUNT; s++) {
                const i = (f << SL_BITS) + s;
                const bit = (this.slBitmap[f] >>> s) & 1;
                if ((this.heads[i] !== NIL) !== (bit === 1)) {
                    throw new Error("walk: slBitmap mismatch at " + f + "," + s);
                }
                let lp = NIL;
                for (let x = this.heads[i]; x !== NIL; x = H[x + 1]) {
                    if (!freeSet.has(x)) throw new Error("walk: listed block " + x + " is not free");
                    if (H[x + 2] !== lp) throw new Error("walk: free-list prev link broken at " + x);
                    const cls = mapClass(H[x] & SIZE_MASK);
                    if ((cls >>> SL_BITS) !== f || (cls & SL_MASK) !== s) {
                        throw new Error("walk: block " + x + " in wrong list (" + f + "," + s + ")");
                    }
                    lp = x;
                    listed++;
                }
            }
            if (((this.flBitmap >>> f) & 1) !== (this.slBitmap[f] !== 0 ? 1 : 0)) {
                throw new Error("walk: flBitmap mismatch at row " + f);
            }
        }
        if (listed !== free) {
            throw new Error("walk: " + free + " free blocks in chain, " + listed + " in lists");
        }

        // Cross-check running counters and conservation law against physical truth.
        if (this._freeBlocks !== free || this._freeBytes !== freeBytes || this._liveBlocks !== live) {
            throw new Error(
                "walk: stat drift (tracked free=" + this._freeBlocks + "/" + this._freeBytes +
                " live=" + this._liveBlocks + ", actual " + free + "/" + freeBytes + " live=" + live + ")"
            );
        }
        if (this._allocCount - this._freeCount !== live) {
            throw new Error(
                "walk: conservation drift (alloc=" + this._allocCount +
                " - free=" + this._freeCount + " != live=" + live + ")"
            );
        }

        return { blocks, live, free, freeBytes, largestFree };
    }
}

export default TlsfDraft4;
