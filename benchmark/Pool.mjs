/**
 * Pool.mjs -- the released module, RangeAllocator of ../Tlsf.js, behind the adapter contract (group R).
 *
 * Use: import { pool, poolAdapter } from "./Pool.mjs". Not a program. HalfFit.mjs puts its control behind the same
 * adapter, so the two differ in the class and in nothing else.
 *
 * The class has two refusals. NO_SPACE is a refusal like everybody's: REFUSED. NO_BLOCKS means that the harness planned
 * for too few blocks; counting it as "no space" would be a wrong number, so it throws (rule V6).
 * The class aligns by itself (nativeAlign): no padding by the adapter, and what it skips in front stays free.
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { NO_BLOCKS, NO_SPACE, RangeAllocator, VERSION } from "../Tlsf.js";
import { AdapterError, REFUSED } from "./Oracle.mjs";

/** The text of the module, and the sha256 of it. */
export const engineSource = readFileSync(new URL("../Tlsf.js", import.meta.url), "utf8");
export const engineSha = createHash("sha256").update(engineSource).digest("hex");

class PoolInstance {
    constructor(Class, length, unitBytes, maxLive) {
        this.length = length;
        this.ub = unitBytes;
        this.m = new Class(length, maxLive);
        this.mem = new Uint8Array(length * unitBytes); // unitBytes 0: no payload
    }
    got(h) {
        if (h > 0) return h;
        if (h === NO_SPACE) return REFUSED;
        if (h === NO_BLOCKS) throw new Error("V6: NO_BLOCKS, the harness planned for too few live blocks; run void");
        throw new Error("the module answered " + String(h));
    }
    alloc(n) { return this.got(this.m.alloc(n)); }
    allocAligned(n, a) { return this.got(this.m.allocAligned(n, a)); }
    offset(h) { return this.m.offsetOf(h); }
    size(h) { return this.m.sizeOf(h); }
    free(h) {
        try {
            this.m.free(h);
        } catch (e) {
            if (!(e instanceof RangeError)) throw e;
            throw new AdapterError(e.message);
        }
    }
    bytes(h, n) {
        const at = this.offset(h) * this.ub;
        return this.mem.subarray(at, at + n * this.ub);
    }
    grow(length) {
        this.m.grow(length);
        this.length = length;
        if (this.ub === 0) return;
        const mem = new Uint8Array(length * this.ub);
        mem.set(this.mem);
        this.mem = mem;
    }
    charged(n) { return n; }
    get firstOffset() { return 0; }
    /** Read from the instance itself, not from a formula. */
    cost() {
        let typedBytes = 0;
        for (const v of Object.values(this.m)) if (ArrayBuffer.isView(v)) typedBytes += v.byteLength;
        return { typedBytes, jsObjects: false, rangeFixed: 0, rangePerBlock: 0, cpuCopyBytes: 0 };
    }
}

/** Class: RangeAllocator, or a build of the same text with edits. */
export function poolAdapter(Class, { name, label, version }) {
    return {
        name, group: "R", label, version, ours: true, moves: null, nativeAlign: true, mergesClaim: true,
        notApplicable: {
            compact: "version " + VERSION + " has no call that moves live blocks",
            resize: "version " + VERSION + " has no call that changes the size of a block",
        },
        create(length, unitBytes, maxLive) { return new PoolInstance(Class, length, unitBytes, maxLive); },
    };
}

export const pool = poolAdapter(RangeAllocator, {
    name: "pool", label: "@zakkster/lite-tlsf RangeAllocator",
    version: VERSION + ", Tlsf.js sha256 " + engineSha.slice(0, 8),
});
