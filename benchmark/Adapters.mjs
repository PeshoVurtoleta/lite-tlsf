/**
 * Adapters.mjs -- the rival modules behind one contract (.handoff/research/tlsf/bench1/SPEC.md, section C).
 *
 * Thin on purpose: an adapter adds no check, no list and no garbage of its own to alloc / free unless a comment at
 * that place says so and why. Sizes are checked by the harness (checkSize in Oracle.mjs), never in here.
 * Group B carves up one block of bytes, unit = 1 byte, alignment chosen at create(). Group R hands out ranges.
 * notApplicable: one reason for every optional method that an adapter does not have. Nothing is emulated.
 * freeReports: false = the module never says that a free failed, so the oracle cannot give FREE a pass.
 */
import { readFileSync } from "node:fs";
import { MemPool } from "@thi.ng/malloc";
import MemoryAllocator from "memory-allocator";
import { Memory } from "@humanwhocodes/memory";
import { BlockAllocator } from "playcanvas/build/playcanvas/src/core/block-allocator.js";
import { AdapterError, REFUSED } from "./Oracle.mjs";

const versionOf = (name) =>
    JSON.parse(readFileSync(new URL("./node_modules/" + name + "/package.json", import.meta.url), "utf8")).version;

/** n rounded up to a multiple of a, a = a power of two, n + a < 2^31. */
const up = (n, a) => (n + a - 1) & -a;

function groupB(length, unitBytes, opt) {
    const align = opt.align === undefined ? 8 : opt.align;
    if (unitBytes !== 1) throw new RangeError("group B: the unit is 1 byte, got " + unitBytes);
    if (align !== 8 && align !== 16) throw new RangeError("group B: align 8 or 16, got " + align);
    if (length % align !== 0) throw new RangeError("group B: length must be a multiple of " + align);
    return align;
}

const ALIGN_AT_CREATE = "group B: one alignment for the whole pool, chosen at create()";
const NO_GROW = "the module works on one ArrayBuffer of fixed length and has no call to extend it";
const NO_COMPACT = "the module has no call that moves live blocks";

// --- @thi.ng/malloc ------------------------------------------------------------------------------
class ThingInstance {
    constructor(length, align, compact) {
        this.align = align;
        this.length = length;
        this.buf = new ArrayBuffer(length);
        this.m = new MemPool({ buf: this.buf, align, compact });
    }
    alloc(n) {
        const p = this.m.malloc(n);
        return p === 0 ? REFUSED : p;
    }
    offset(h) { return h; }
    free(h) { if (this.m.free(h) !== true) throw new AdapterError("free() did not return true"); }
    bytes(h, n) { return new Uint8Array(this.buf, h, n); }
    /** 8 B header, the sum rounded up; a reused block can hold 8 B more at align 8 (rests under 16 B stay), 0 at 16. */
    charged(n) { return up(n + 8, this.align); }
    /** 28 B of state and the first header in front of it: 40 at align 8, 48 at align 16. */
    get firstOffset() { return up(28 + 8, this.align); }
    cost() {
        return {
            typedBytes: 0, jsObjects: false, rangeFixed: this.firstOffset - 8, rangePerBlock: 8,
            cpuCopyBytes: this.length,
        };
    }
}

function thing(name, compact) {
    return {
        name, group: "B", label: "@thi.ng/malloc, compact " + (compact ? "on" : "off"),
        version: versionOf("@thi.ng/malloc"), moves: null, mergesClaim: compact,
        notApplicable: {
            allocAligned: ALIGN_AT_CREATE,
            size: "the block size is a protected method (pool.d.ts); no public call tells it",
            grow: NO_GROW,
            compact: NO_COMPACT + "; the option of this name merges free blocks",
            resize: "realloc has two open defects: https://codeberg.org/thi.ng/umbrella/issues/407 and "
                + "https://codeberg.org/thi.ng/umbrella/issues/408",
        },
        create(length, unitBytes, maxLive, opt = {}) {
            return new ThingInstance(length, groupB(length, unitBytes, opt), compact);
        },
    };
}
export const thingCompact = thing("thingCompact", true);
export const thingNoCompact = thing("thingNoCompact", false);

// --- memory-allocator ----------------------------------------------------------------------------
/**
 * The module never refuses: when nothing fits it makes another ArrayBuffer. REFUSED = it wants another buffer.
 * addBuffer(), which allocate() calls before it has changed anything, throws once the first buffer exists. The module's
 * own code is untouched, no second buffer is ever made, and alloc adds no garbage of the adapter.
 *
 * Not used: letting the module make the buffer, freeing the ref in it at once and calling that REFUSED. The second
 * buffer then stays in the module's tree as one more free range of the full length, and a later request can land there
 * although the first buffer has room. The last request of the oracle's spaceBack run did, so the answer was "no"
 * whatever the module did: also for a copy of the module that merges correctly (review 1).
 */
const FULL = new Error("the module wants another buffer");
class OneBuffer extends MemoryAllocator {
    closed = false;
    addBuffer(size, add) {
        if (this.closed) throw FULL;
        return super.addBuffer(size, add);
    }
}
class MemoryAllocatorInstance {
    constructor(length, align) {
        this.align = align;
        this.length = length;
        this.spills = 0; // times the module wanted another buffer
        this.m = new OneBuffer(length);
        this.m.addBuffer(); // the module would make it at the first allocate
        this.m.closed = true;
    }
    alloc(n) {
        try {
            return this.m.allocate(up(n, this.align));
        } catch (e) {
            if (e !== FULL) throw e;
            this.spills++;
            return REFUSED;
        }
    }
    /** offset, size and bytes make a DataView each: the module has no other answer. Outside the clock only. */
    offset(h) { return h.toDataView().byteOffset; }
    size(h) { return h.toDataView().byteLength; }
    free(h) { h.free(); } // answers nothing; an error inside comes later, as an unhandled rejection
    bytes(h, n) {
        const v = h.toDataView();
        return new Uint8Array(v.buffer, v.byteOffset, n);
    }
    /** Rounded up by the adapter: the module itself has no alignment. */
    charged(n) { return up(n, this.align); }
    get firstOffset() { return 0; }
    cost() {
        return {
            typedBytes: 0, jsObjects: "heapUsed", rangeFixed: 0, rangePerBlock: 0, cpuCopyBytes: this.length,
        };
    }
}
export const memoryAllocator = {
    name: "memoryAllocator", group: "B", label: "memory-allocator, kept to one buffer",
    version: versionOf("memory-allocator"), moves: null, mergesClaim: false, freeReports: false,
    notApplicable: {
        allocAligned: ALIGN_AT_CREATE + "; the adapter rounds every size up to it",
        grow: "the module adds further buffers instead of extending one",
        compact: NO_COMPACT,
        resize: "the module has no realloc",
    },
    create(length, unitBytes, maxLive, opt = {}) {
        return new MemoryAllocatorInstance(length, groupB(length, unitBytes, opt));
    },
};

// --- @humanwhocodes/memory -----------------------------------------------------------------------
/**
 * Every block is a 4 B header and an even number of bytes, so its payload starts at 4 mod align if every block takes a
 * multiple of align. The adapter asks for up(n, align) + align - 4 and starts the caller align - 4 further on.
 * offset() is that start, hence no size(): the raw block begins before it.
 */
class HumanInstance {
    constructor(length, align) {
        this.align = align;
        this.pad = align - 4;
        this.length = length;
        this.buf = new ArrayBuffer(length); // must be new and all zeros: the constructor does not format it
        this.m = new Memory(this.buf);
        this.threw = 0; // refusals that came as a RangeError out of allocate (lead HW-3)
    }
    alloc(n) {
        let p = 0;
        try {
            p = this.m.allocate(up(n, this.align) + this.pad);
        } catch (e) {
            if (!(e instanceof RangeError)) throw e;
            this.threw++;
        }
        return p === 0 ? REFUSED : p;
    }
    offset(h) { return h + this.pad; }
    free(h) {
        try {
            this.m.free(h);
        } catch (e) {
            throw new AdapterError(e.message);
        }
    }
    bytes(h, n) { return new Uint8Array(this.buf, h + this.pad, n); }
    /** 4 B header + padding + the size rounded up. A reused block is taken whole and can be any amount larger. */
    charged(n) { return up(n, this.align) + this.align; }
    get firstOffset() { return this.align; }
    cost() {
        return {
            typedBytes: 0, jsObjects: false, rangeFixed: 0, rangePerBlock: this.align, cpuCopyBytes: this.length,
        };
    }
}
export const humanwhocodes = {
    name: "humanwhocodes", group: "B", label: "@humanwhocodes/memory, padded by the adapter",
    version: versionOf("@humanwhocodes/memory"), moves: null, mergesClaim: false,
    notApplicable: {
        allocAligned: ALIGN_AT_CREATE + "; the adapter pads every block (4 B at align 8, 12 B at align 16)",
        size: "the module has no size query; only the length of the view from read() would tell it",
        grow: NO_GROW,
        compact: NO_COMPACT,
        resize: "the module has no realloc",
    },
    create(length, unitBytes, maxLive, opt = {}) {
        return new HumanInstance(length, groupB(length, unitBytes, opt));
    },
};

// --- PlayCanvas BlockAllocator (group R) ---------------------------------------------------------
/**
 * The order of defrag()'s report, by reading: safe for copying inside one buffer in both modes -> "ordered".
 * - defrag(0), the full pass and the module's own default: walks the block list in address order and gives every block
 *   the running sum of the sizes before it. Each block is named once, lowest first, and only ever moves down, so no
 *   copy writes on bytes that a later copy still needs.
 * - defrag(k), k > 0: first up to k / 2 times the last block jumps into a lower hole, then up to k / 2 blocks slide
 *   down into the hole in front of them. The result is a Set, so a block that moves twice is named once, in the
 *   place of its first move, with its last offset. That is still safe: places left by jumps lie above every later
 *   landing, and the slide steps over the block behind one that has just slid, so nothing lands where another moved
 *   block was.
 * The module promises neither in its text: it holds for the pinned version, and the oracle checks it on every run.
 */
class PlaycanvasInstance {
    constructor(length, unitBytes, maxMoves) {
        this.ub = unitBytes;
        this.maxMoves = maxMoves;
        this.m = new BlockAllocator(length);
        this.mem = new Uint8Array(length * unitBytes);
        this.before = new Map(); // block -> offset before defrag(), reused
        this.moved = new Set();
    }
    alloc(n) {
        const b = this.m.allocate(n);
        return b === null ? REFUSED : b;
    }
    allocAligned(n, a) { return this.alloc(n + a - 1); }
    offset(h, a = 1) {
        const over = h.offset % a;
        return over === 0 ? h.offset : h.offset + a - over;
    }
    free(h) { this.m.free(h); } // answers nothing; the release build checks nothing
    size(h) { return h.size; }
    bytes(h, n, a = 1) {
        const at = this.offset(h, a) * this.ub;
        return this.mem.subarray(at, at + n * this.ub);
    }
    grow(length) {
        this.m.grow(length);
        const mem = new Uint8Array(length * this.ub);
        mem.set(this.mem);
        this.mem = mem;
    }
    /**
     * defrag() names the moved blocks but not their old place. The old places are read off the module's own block list
     * just before the call (private fields, read only): a list kept by the adapter would tax every alloc and free.
     */
    compact(report) {
        const before = this.before;
        before.clear();
        for (let b = this.m._headAll; b !== null; b = b._next) if (!b._free) before.set(b, b.offset);
        this.m.defrag(this.maxMoves, this.moved);
        for (const b of this.moved) report(b, before.get(b), b.offset, b.size);
    }
    charged(n) { return n; }
    get firstOffset() { return 0; }
    cost() {
        return { typedBytes: 0, jsObjects: "heapUsed", rangeFixed: 0, rangePerBlock: 0, cpuCopyBytes: 0 };
    }
}

function playcanvasWith(name, label, maxMoves) {
    return {
        name, group: "R", label, version: versionOf("playcanvas"), moves: "ordered", mergesClaim: true,
        freeReports: false,
        notApplicable: { resize: "the module has no call that changes the size of a block" },
        create(length, unitBytes) { return new PlaycanvasInstance(length, unitBytes, maxMoves); },
    };
}
export const playcanvas = playcanvasWith("playcanvas", "PlayCanvas BlockAllocator, defrag(0)", 0);
export const playcanvasStep = playcanvasWith("playcanvasStep", "PlayCanvas BlockAllocator, defrag(16)", 16);

export const ADAPTERS = [thingCompact, thingNoCompact, memoryAllocator, humanwhocodes, playcanvas, playcanvasStep];
