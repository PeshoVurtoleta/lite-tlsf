/**
 * first-fit.mjs -- the benchmark's own first-fit foil behind the allocator's method names, with its snapshot and path.
 * The foil itself is benchmark/Foils.mjs, so that page and benchmark cannot disagree.
 * MIT (c) Zahary Shinikchiev
 */
import { firstFit } from "../benchmark/Foils.mjs";

export class FirstFit {
    constructor(length, maxBlocks) {
        this.foil = firstFit.create(length, 1, maxBlocks);
        this.maxBlocks = maxBlocks;
        this.liveBlocks = 0;
    }
    get length() { return this.foil.length; }
    /** Free blocks looked at by all searches so far: the foil's own counter. */
    get visited() { return this.foil.steps; }
    alloc(size) {
        if (this.liveBlocks >= this.maxBlocks) return -2;
        const h = this.foil.alloc(size);
        if (typeof h !== "number") return -1;
        this.liveBlocks++;
        return h;
    }
    /** First fit has no aligned search: it asks for align - 1 units more. */
    allocAligned(size, align) { return this.alloc(size + align - 1); }
    free(handle) { this.foil.free(handle); this.liveBlocks--; }
    offsetOf(handle) { return this.foil.at(handle); }
    sizeOf(handle) { return this.foil.size(handle); }
    grow(newLength) { this.foil.grow(newLength); }
}

/** length, row, off, size, live as in snapshot.mjs; order = the free blocks as the search meets them (index numbers).
 * */
export function firstFitSnapshot(ff) {
    const f = ff.foil;
    for (const k of ["off", "len", "left", "right", "next", "tag"]) {
        if (!(f[k] instanceof Int32Array)) throw new Error("[demo] unknown layout of the first-fit foil: " + k);
    }
    const nodes = f.off.length;
    let count = 0, free = 0;
    const endless = () => { throw new Error("[demo] first fit: a chain has no end"); };
    for (let n = f.right[0]; n !== 0; n = f.right[n]) if (++count >= nodes) endless();
    for (let n = f.next[0]; n !== 0; n = f.next[n]) if (++free >= nodes) endless();
    const list = () => new Int32Array(count);
    const row = list(), off = list(), size = list(), live = list(), order = new Int32Array(free);
    const at = new Map();
    for (let n = f.right[0], i = 0; n !== 0; n = f.right[n], i++) {
        at.set(n, i);
        row[i] = n;
        off[i] = f.off[n];
        size[i] = f.len[n];
        live[i] = f.tag[n] > 0 ? 1 : 0;
    }
    for (let n = f.next[0], i = 0; n !== 0; n = f.next[n], i++) order[i] = at.get(n);
    return { length: f.length, row, off, size, live, order };
}

/** The search of alloc(size), told before the call: the blocks it looks at, and the one it takes (-1: none). */
export function firstFitPath(s, size) {
    const seen = [];
    for (const index of s.order) {
        seen.push(index);
        if (s.size[index] >= size) return { seen, visited: seen.length, index };
    }
    return { seen, visited: seen.length, index: -1 };
}
