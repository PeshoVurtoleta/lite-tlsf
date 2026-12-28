/**
 * Draft4.mjs -- draft 4 of the engine as a reference behind the adapter contract (bench2a/SPEC.md, section D).
 *
 * Use: import { draft4 } from "./Draft4.mjs". Not a program. COUNTS ONLY: this is a frozen draft, not the module that
 * will be published. Its rows check the runner against earlier logs; it is never timed.
 *
 * It works on bytes with its headers inside the range, so three things differ from the other adapters of group R:
 * - its places are bytes, not whole units: byteOffset(h) is exact, offset(h) is rounded DOWN to a unit;
 * - charged(n) takes n in units, as everywhere, but answers in BYTES;
 * - create() needs the real unit (1, 4, 8 or 32 B), because the heap itself is the range.
 */
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { AdapterError, REFUSED } from "./Oracle.mjs";

const FILE = new URL("./frozen/Tlsf.draft4.6eb9abad.mjs", import.meta.url);
const SHA = createHash("sha256").update(readFileSync(FILE)).digest("hex");
if (!SHA.startsWith("6eb9abad")) throw new Error("Draft4.mjs: the frozen file has sha256 " + SHA);
const { TlsfDraft4 } = await import(FILE.href); // only after the check, so no static import

const HEADER = 4;
const FIRST = new TlsfDraft4(24).alloc(1); // byte offset of the first payload on a fresh heap

class Draft4Instance {
    constructor(length, unitBytes) {
        if (unitBytes !== 1 && unitBytes !== 4 && unitBytes !== 8 && unitBytes !== 32) {
            throw new RangeError("draft4: unitBytes 1, 4, 8 or 32, got " + unitBytes);
        }
        this.ub = unitBytes;
        this.length = length;
        this.m = new TlsfDraft4(length * unitBytes); // throws unless a multiple of 8
    }
    alloc(n) {
        const p = this.m.alloc(n * this.ub);
        return p === -1 ? REFUSED : p;
    }
    byteOffset(h) { return h; }
    offset(h) { return Math.floor(h / this.ub); }
    free(h) {
        try {
            this.m.free(h);
        } catch (e) {
            if (!e.message.startsWith("[lite-tlsf]")) throw e;
            throw new AdapterError(e.message);
        }
    }
    bytes(h, n) { return new Uint8Array(this.m.buffer, h, n * this.ub); }
    /** BYTES, for n units: 4 B header, rounded up to 8, at least 16. It can hold 8 B more (rests under 16 stay). */
    charged(n) { return Math.max(16, (n * this.ub + HEADER + 7) & -8); }
    get firstOffset() { return Math.floor(FIRST / this.ub); }
    /** rangeFixed is what lies in front of the first header. The draft also keeps 4 B at the end of the range. */
    cost() {
        const m = this.m;
        return {
            typedBytes: m.heads.byteLength + m.slBitmap.byteLength + m.liveBitmap.byteLength, jsObjects: false,
            rangeFixed: FIRST - HEADER, rangePerBlock: HEADER, cpuCopyBytes: this.length * this.ub,
        };
    }
}

export const draft4 = {
    name: "draft4", group: "R", label: "draft 4 (reference, metadata inside, counts only)",
    version: "draft 4, sha256 " + SHA.slice(0, 8), moves: null, mergesClaim: true,
    notApplicable: {
        allocAligned: "its align takes powers of two only",
        size: "its block sizes are bytes with the header inside, not whole units",
        grow: "the heap has a fixed length",
        compact: "the module has no call that moves live blocks",
        resize: "not used here: the caller does alloc, copy, free, the same for every contestant",
    },
    create(length, unitBytes) { return new Draft4Instance(length, unitBytes); },
};
