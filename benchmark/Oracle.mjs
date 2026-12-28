/**
 * Oracle.mjs -- qualification oracle of the rival-allocator benchmark (bench1/SPEC.md, sections C and O).
 *
 * Speaks only the adapter contract. Imports no adapter and no module, does no I/O, reads no clock.
 * A safety load, NOT a fill measurement.
 *
 * Ownership: the raw block [offset(h), offset(h) + size(h)) when size(h) exists, else the caller's n units.
 * Adapter flag nativeAlign: true -> the module itself aligns; the RAW offset(h) must be a multiple of a and
 * no rounding by the adapter is accepted.
 * Adapter flag freeReports: false -> the module never says that a free failed: FREE is "n/a", never "pass".
 */
export const REFUSED = Symbol("lite-tlsf.bench.REFUSED");

/** Thrown by an adapter when the module itself says that a call failed. */
export class AdapterError extends Error {
    constructor(message) { super(message); this.name = "AdapterError"; }
}

/** A finding of the oracle. code: RANGE OVERLAP ALIGN PAYLOAD SIZE MOVE GROW FREE. */
export class Found extends Error {
    constructor(code, message) { super(message); this.name = "Found"; this.code = code; }
}

const MAX_SIZE = 1073741824 - 16;
const CODES = ["RANGE", "OVERLAP", "ALIGN", "PAYLOAD", "SIZE", "MOVE", "GROW", "FREE"];

/** The size door of the harness, outside any clock. */
export function checkSize(n) {
    if (!Number.isInteger(n) || n < 1 || n > MAX_SIZE) throw new RangeError("bad size: " + String(n));
    return n;
}

function fail(code, message) {
    throw new Found(code, message);
}

// --- generator: sfc32, state filled by splitmix32 -----------------------------------------------
export function makeRng(seed) {
    let s = seed >>> 0;
    const mix = () => {
        s = (s + 0x9e3779b9) >>> 0;
        let z = s;
        z = Math.imul(z ^ (z >>> 16), 0x85ebca6b);
        z = Math.imul(z ^ (z >>> 13), 0xc2b2ae35);
        return (z ^ (z >>> 16)) >>> 0;
    };
    let a = mix(), b = mix(), c = mix(), d = mix();
    const u32 = () => {
        const t = (((a + b) | 0) + d) | 0;
        d = (d + 1) | 0;
        a = b ^ (b >>> 9);
        b = (c + (c << 3)) | 0;
        c = (c << 21) | (c >>> 11);
        c = (c + t) | 0;
        return t >>> 0;
    };
    for (let i = 0; i < 12; i++) u32();
    return { u32, below: (n) => Math.floor((u32() / 4294967296) * n) };
}

/** Repeat, seed separation, mean, 16 buckets and no short cycle. Throws on failure. */
export function selfCheckRng() {
    const N = 100000;
    const x = makeRng(12345), y = makeRng(12345), z = makeRng(12346);
    const seen = new Set();
    const bucket = new Int32Array(16);
    let sum = 0, same = 0;
    for (let i = 0; i < N; i++) {
        const v = x.u32();
        if (v !== y.u32()) throw new Error("rng: same seed, different integers");
        if (v === z.u32()) same++;
        seen.add(v);
        bucket[v >>> 28]++;
        sum += v / 4294967296;
    }
    if (same > 4) throw new Error("rng: neighbouring seeds give the same stream");
    if (Math.abs(sum / N - 0.5) > 0.005) throw new Error("rng: mean off");
    for (let i = 0; i < 16; i++) if (Math.abs(bucket[i] - N / 16) > 400) throw new Error("rng: bucket off");
    if (seen.size < N - 20) throw new Error("rng: repeats");
    return true;
}

// --- model ---------------------------------------------------------------------------------------
function patByte(id, i) {
    return (Math.imul(id, 0x9e3779b1) ^ Math.imul(i + 1, 0x85ebca6b)) >>> 24;
}

function roundUp(x, a) { return Math.ceil(x / a) * a; }

class Model {
    constructor(cfg, adapter, cov) {
        this.cfg = cfg;
        this.cov = cov;
        this.groupB = adapter.group === "B";
        this.native = adapter.nativeAlign === true;
        this.moves = adapter.moves;
        this.length = cfg.length;
        this.ub = cfg.unitBytes;
        const opt = this.groupB ? { ...cfg.create, align: cfg.align } : { ...cfg.create };
        this.inst = adapter.create(cfg.length, cfg.unitBytes, cfg.maxLive, opt);
        this.owner = new Int32Array(cfg.length);
        this.used = new Uint8Array(cfg.length); // units that had an owner before
        this.live = []; // oldest first
        this.byHandle = new Map();
        this.nextId = 1;
        this.ordered = { yes: 0, no: 0 };
    }

    view(b) {
        const v = this.inst.bytes(b.h, b.n, b.a);
        if (!(v instanceof Uint8Array)) throw new Error("bytes() did not return a Uint8Array");
        if (v.length !== b.n * this.ub) fail("RANGE", "bytes() of block " + b.id + " has length " + v.length);
        return v;
    }

    /** Read where the module says the block is. */
    read(b) {
        const inst = this.inst;
        b.raw = inst.offset(b.h);
        b.off = !this.native && b.a > 1 ? inst.offset(b.h, b.a) : b.raw;
        b.size = inst.size ? inst.size(b.h) : null;
    }

    /** RANGE, ALIGN, SIZE, then OVERLAP from the owner array; then the units are taken. */
    place(b, countReuse) {
        const L = this.length;
        if (!Number.isInteger(b.raw) || !Number.isInteger(b.off) || b.raw < 0 || b.off < 0) {
            fail("RANGE", "offset of block " + b.id + " is no unit number: " + b.raw + " / " + b.off);
        }
        const end = b.size === null ? b.off + b.n : Math.max(b.raw + b.size, b.off + b.n);
        if (end > L) fail("RANGE", "block " + b.id + " ends at " + end + ", length " + L);
        if (b.a > 1) {
            if (b.off % b.a !== 0) fail("ALIGN", "offset " + b.off + " is no multiple of " + b.a);
            if (!this.native && (b.off < b.raw || b.off - b.raw >= b.a)) {
                fail("ALIGN", "usable start " + b.off + " is not the raw offset " + b.raw + " rounded up");
            }
        }
        if (this.groupB) {
            const at = this.view(b).byteOffset; // every group B adapter owns its buffer from 0
            if (at !== b.off * this.ub) fail("RANGE", "byteOffset " + at + " is not offset " + b.off + " x " + this.ub);
            if (at % this.cfg.align !== 0) fail("ALIGN", "byteOffset " + at + " against " + this.cfg.align);
        }
        if (b.size !== null) {
            const need = b.off - b.raw + b.n;
            if (!Number.isInteger(b.size) || b.size < need) fail("SIZE", "size " + b.size + ", needed " + need);
        }
        const from = b.size === null ? b.off : b.raw;
        const to = b.size === null ? b.off + b.n : b.raw + b.size;
        let hit = 0, before = false;
        for (let u = from; u < to; u++) {
            if (this.owner[u] !== 0 && hit === 0) hit = this.owner[u];
            if (this.used[u] !== 0) before = true;
            this.owner[u] = b.id;
            this.used[u] = 1;
        }
        if (hit !== 0) fail("OVERLAP", "block " + b.id + " at " + from + " lies on block " + hit);
        if (countReuse && before) this.cov.reuse++;
        if (countReuse && b.off >= this.cfg.length) this.cov.beyond++; // cfg.length is the FIRST length
        b.from = from;
        b.to = to;
    }

    /** True when some run of free units holds n units starting at a multiple of a. */
    hasRun(n, a) {
        const own = this.owner;
        let u = 0;
        while (u < this.length) {
            if (own[u] !== 0) { u++; continue; }
            let e = u;
            while (e < this.length && own[e] === 0) e++;
            if (roundUp(u, a) + n <= e) return true;
            u = e;
        }
        return false;
    }

    /** Returns false on REFUSED. */
    alloc(n, a) {
        checkSize(n);
        const h = a > 1 ? this.inst.allocAligned(n, a) : this.inst.alloc(n);
        if (h === REFUSED) {
            this.cov.refusals++;
            if (!this.groupB && this.hasRun(n, a)) this.cov.falseRefusals++;
            return false;
        }
        if (h === undefined || h === null) throw new Error("alloc returned no handle: " + String(h));
        if (this.byHandle.has(h)) fail("OVERLAP", "the handle of a live block was given out again");
        const b = { h, n, a, id: this.nextId++, raw: 0, off: 0, size: null, from: 0, to: 0 };
        this.read(b);
        this.place(b, true);
        const v = this.view(b);
        for (let i = 0; i < v.length; i++) v[i] = patByte(b.id, i);
        this.live.push(b);
        this.byHandle.set(h, b);
        this.cov.allocs++;
        if (a > 1) this.cov.aligned++;
        if (this.live.length > this.cov.maxLive) this.cov.maxLive = this.live.length;
        return true;
    }

    payload(b) {
        const v = this.view(b);
        for (let i = 0; i < v.length; i++) {
            if (v[i] !== patByte(b.id, i)) {
                fail("PAYLOAD", "block " + b.id + " byte " + i + " of " + v.length + " changed");
                return;
            }
        }
    }

    /** Offset, size and payload of one block against what is known. code: who moved it. */
    verify(b, code) {
        const raw = this.inst.offset(b.h);
        if (raw !== b.raw) fail(code, "block " + b.id + " is at " + raw + ", last known " + b.raw);
        if (b.size !== null) {
            const s = this.inst.size(b.h);
            if (s !== b.size) fail(code === "GROW" ? code : "SIZE", "block " + b.id + " size " + b.size + " -> " + s);
        }
        this.payload(b);
    }

    verifyAll(code = "MOVE") {
        for (const b of this.live) this.verify(b, code);
    }

    free(i) {
        const b = this.live[i];
        this.verify(b, "MOVE");
        try {
            this.inst.free(b.h);
        } catch (e) {
            if (!(e instanceof AdapterError)) throw e;
            fail("FREE", "free of live block " + b.id + " failed: " + e.message);
        }
        this.owner.fill(0, b.from, b.to);
        this.live.splice(i, 1);
        this.byHandle.delete(b.h);
        this.cov.frees++;
    }

    grow(newLength) {
        this.inst.grow(newLength);
        const owner = new Int32Array(newLength), used = new Uint8Array(newLength);
        owner.set(this.owner);
        used.set(this.used);
        this.owner = owner;
        this.used = used;
        this.length = newLength;
        this.cov.grows++;
        this.verifyAll("GROW");
    }

    /** The whole range on the real bytes, found from the view of one live block. */
    range() {
        const b = this.live[0];
        const v = this.view(b);
        const base = v.byteOffset - b.off * this.ub;
        if (base < 0) fail("RANGE", "bytes() of block " + b.id + " lies before the range");
        const len = Math.min(this.length * this.ub, v.buffer.byteLength - base);
        return new Uint8Array(v.buffer, base, len);
    }

    compact() {
        if (this.live.length === 0) return;
        const ub = this.ub;
        const frozen = this.moves === "snapshot" ? this.range().slice() : null;
        const copies = [];
        let bad = null; // never throw through the module's own code
        this.inst.compact((h, from, to, size) => {
            if (bad !== null) return;
            const b = this.byHandle.get(h);
            if (b === undefined) { bad = "a move of no live handle"; return; }
            if (from !== b.raw) { bad = "block " + b.id + " from " + from + ", model says " + b.raw; return; }
            if (b.size !== null ? size !== b.size : !(size >= b.off - b.raw + b.n)) {
                bad = "block " + b.id + " moved with size " + size + ", model says " + (b.size ?? ">= " + b.n);
                return;
            }
            if (!Number.isInteger(to) || to < 0) { bad = "block " + b.id + " moved to " + to; return; }
            const off = !this.native && b.a > 1 ? roundUp(to, b.a) : to;
            copies.push({ b, src: b.off, dst: off });
            b.raw = to;
            b.off = off;
        });
        this.cov.compacts++;
        this.cov.moves += copies.length;
        if (bad !== null) fail("MOVE", bad);
        for (const b of this.live) {
            const raw = this.inst.offset(b.h);
            if (raw !== b.raw) {
                fail("MOVE", "block " + b.id + " is at " + raw + " after compact, last reported " + b.raw);
                break;
            }
        }
        if (copies.length !== 0) this.copy(copies, frozen, ub);
        this.owner.fill(0);
        for (const b of this.live) {
            this.read(b);
            this.place(b, false);
        }
        for (const b of this.live) this.payload(b);
    }

    copy(copies, frozen, ub) {
        const mem = this.range();
        for (const c of copies) {
            if ((Math.max(c.src, c.dst) + c.b.n) * ub > mem.length) fail("RANGE", "a move leaves the range");
        }
        if (frozen === null) {
            for (const c of copies) mem.copyWithin(c.dst * ub, c.src * ub, (c.src + c.b.n) * ub);
            return;
        }
        // information only: would the reported order have worked inside one buffer?
        const one = frozen.slice();
        for (const c of copies) one.copyWithin(c.dst * ub, c.src * ub, (c.src + c.b.n) * ub);
        let kept = true;
        for (const c of copies) {
            for (let i = 0; i < c.b.n * ub && kept; i++) {
                if (one[c.dst * ub + i] !== frozen[c.src * ub + i]) kept = false;
            }
        }
        if (kept) this.ordered.yes++; else this.ordered.no++;
        for (const c of copies) mem.set(frozen.subarray(c.src * ub, (c.src + c.b.n) * ub), c.dst * ub);
    }
}

// --- load ----------------------------------------------------------------------------------------
function makeSizes(rng, length) {
    const repeated = [];
    for (let i = 0; i < 6; i++) repeated.push(1 + rng.below(Math.max(1, length >>> 6)));
    return () => {
        const k = rng.below(100);
        if (k < 35) return 1 + rng.below(16);
        if (k < 60) return 1 + rng.below(Math.max(1, length >>> 6));
        if (k < 70) return (length >>> 5) + 1 + rng.below(Math.max(1, length >>> 3));
        return repeated[rng.below(repeated.length)];
    };
}

/** 0 newest first, 1 oldest first, 2 random. */
function pick(order, m, rng) {
    if (order === 0) return m.live.length - 1;
    if (order === 1) return 0;
    return rng.below(m.live.length);
}

function safetyRun(m, seed, at) {
    const cfg = m.cfg;
    const ops = makeRng(Math.imul(seed, 4) + 1);
    const sizeRng = makeRng(Math.imul(seed, 4) + 2);
    const order = makeRng(Math.imul(seed, 4) + 3);
    const size = makeSizes(sizeRng, cfg.length);
    const aligned = !m.groupB && typeof m.inst.allocAligned === "function" && cfg.aligns.some((a) => a > 1);
    let mode = 0, refusedHere = 0, left = 0, how = 2, grows = 0; // mode 0 fill, 1 churn, 2 drain
    for (let step = 0; step < cfg.steps; step++) {
        at.step = step;
        const freeShare = mode === 0 ? 8 : mode === 1 ? 50 : 92;
        const wantFree = ops.below(100) < freeShare;
        if (m.live.length !== 0 && (wantFree || m.live.length >= cfg.maxLive)) {
            m.free(pick(mode === 2 ? how : ops.below(3), m, order));
        } else {
            const a = aligned && ops.below(100) < 30 ? cfg.aligns[ops.below(cfg.aligns.length)] : 1;
            if (!m.alloc(size(), a)) refusedHere++;
        }
        if (mode === 0 && (refusedHere >= 4 || m.live.length >= cfg.maxLive)) {
            mode = 1;
            left = 50 + ops.below(200);
        } else if (mode === 1 && --left <= 0) {
            mode = 2;
            how = ops.below(3);
            left = ops.below(8);
        } else if (mode === 2 && m.live.length <= left) {
            mode = 0;
            refusedHere = 0;
        }
        if (m.inst.compact && m.moves !== null && ops.below(64) === 0) m.compact();
        if (m.inst.grow && grows < 3 && step > (cfg.steps >>> 2) && ops.below(200) === 0) {
            grows++;
            m.grow(m.length + 1 + ops.below(Math.max(1, cfg.length >>> 3)));
        }
        if (step % cfg.verifyEvery === 0) m.verifyAll();
    }
    at.step = cfg.steps;
    m.verifyAll();
    while (m.live.length !== 0) m.free(order.below(m.live.length));
}

/** Fill, free half, fill, free all in random order, ask for the largest size again. */
function spaceRun(m, seed, largest, at) {
    const cfg = m.cfg;
    const rng = makeRng(Math.imul(seed, 4) + 4);
    const size = makeSizes(rng, cfg.length);
    let step = 0;
    for (let round = 0; round < 2; round++) {
        for (let refused = 0; refused < 8 && m.live.length < cfg.maxLive; step++) {
            at.step = step;
            if (!m.alloc(size(), 1)) refused++;
        }
        const keep = round === 0 ? m.live.length >>> 1 : 0;
        for (; m.live.length > keep; step++) {
            at.step = step;
            m.free(rng.below(m.live.length));
        }
    }
    at.step = step;
    const h = m.inst.alloc(largest);
    const back = h !== REFUSED;
    if (back) m.inst.free(h);
    return back;
}

/**
 * Largest size a FRESH instance accepts: from length downwards, in steps of 1 for the first 4096 sizes
 * (headers, rounding), then in steps of max(1, length >>> 12). Every try has its own fresh instance.
 */
function largestFresh(cfg, adapter) {
    const coarse = Math.max(1, cfg.length >>> 12);
    let n = Math.min(cfg.length, MAX_SIZE), tried = 0;
    while (n >= 1) {
        const opt = adapter.group === "B" ? { ...cfg.create, align: cfg.align } : { ...cfg.create };
        const inst = adapter.create(cfg.length, cfg.unitBytes, cfg.maxLive, opt);
        if (inst.alloc(n) !== REFUSED) return n;
        n -= ++tried < 4096 ? 1 : coarse;
    }
    return 0;
}

// --- qualify -------------------------------------------------------------------------------------
export function qualify(adapter, options = {}) {
    selfCheckRng();
    const groupB = adapter.group === "B";
    const o = {
        seeds: 10, steps: 4000, length: 4096, unitBytes: 1, maxLive: 256,
        aligns: groupB ? [8] : [1, 3, 5, 6, 7, 12], create: {}, verifyEvery: 32, ...options,
    };
    const seeds = Array.isArray(o.seeds) ? o.seeds.slice() : Array.from({ length: o.seeds }, (_, i) => i + 1);
    const cov = {
        allocs: 0, frees: 0, refusals: 0, reuse: 0, aligned: 0, grows: 0, beyond: 0, compacts: 0, moves: 0,
        maxLive: 0, falseRefusals: 0,
    };
    const spaceBack = { yes: 0, no: 0 };
    const ordered = { yes: 0, no: 0 };
    const findings = [];
    const crashes = [];
    const has = { size: false, grow: false, compact: false, allocAligned: false };

    const note = (e, seed, step, align, phase) => {
        const rec = { seed, step, align, phase, message: String((e && e.message) || e) };
        if (e instanceof Found) findings.push({ code: e.code, ...rec });
        else crashes.push(rec);
    };

    for (const align of groupB ? o.aligns : [1]) {
        const cfg = { ...o, align };
        let largest = 0;
        try {
            const probe = new Model(cfg, adapter, cov).inst;
            for (const k of Object.keys(has)) has[k] = typeof probe[k] === "function";
            largest = largestFresh(cfg, adapter);
            if (largest === 0) throw new Error("a fresh instance accepts no size at all");
        } catch (e) {
            note(e, null, 0, align, "setup");
            continue;
        }
        for (const seed of seeds) {
            for (const phase of ["safety", "spaceBack"]) {
                const at = { step: 0 };
                let m = null;
                try {
                    m = new Model(cfg, adapter, cov);
                    if (phase === "safety") safetyRun(m, seed, at);
                    else if (spaceRun(m, seed, largest, at)) spaceBack.yes++;
                    else spaceBack.no++;
                } catch (e) {
                    note(e, seed, at.step, align, phase);
                }
                if (m !== null) { ordered.yes += m.ordered.yes; ordered.no += m.ordered.no; }
            }
        }
    }

    const moving = has.compact && adapter.moves !== null;
    const alignAsked = !groupB && has.allocAligned && o.aligns.some((a) => a > 1);
    const required = ["allocs", "frees", "refusals", "reuse", "maxLive"];
    if (alignAsked) required.push("aligned");
    if (has.grow) required.push("grows", "beyond");
    if (moving) required.push("compacts", "moves");
    const missing = required.filter((k) => cov[k] === 0);
    if (spaceBack.yes + spaceBack.no === 0) missing.push("spaceBack");

    const applies = {
        RANGE: true, OVERLAP: true, ALIGN: groupB || alignAsked, PAYLOAD: true, SIZE: has.size, MOVE: moving,
        GROW: has.grow, FREE: adapter.freeReports !== false,
    };
    const unproven = missing.length !== 0 || crashes.length !== 0 || findings.length !== 0;
    const checks = {};
    for (const code of CODES) {
        if (findings.some((f) => f.code === code)) checks[code] = "FAIL";
        else if (!applies[code]) checks[code] = "n/a";
        else checks[code] = unproven ? "NOT COVERED" : "pass";
    }
    let verdict = "pass";
    if (findings.length !== 0) verdict = "FAIL";
    else if (crashes.length !== 0) verdict = "CRASH";
    else if (missing.length !== 0) verdict = "NOT COVERED";

    const { falseRefusals, ...coverage } = cov;
    return {
        name: adapter.name, seeds, verdict, checks,
        first: findings[0] ?? null,
        findings,
        spaceBack,
        falseRefusals: groupB ? null : falseRefusals,
        orderedWouldWork: adapter.moves === "snapshot" ? ordered : null,
        coverage, missing,
        crash: crashes.length === 0 ? null : { ...crashes[0], count: crashes.length },
    };
}
