// draft4-check.mjs -- independent overlap oracle + door tests + F-4 O(1) bytecode gate +
// mutant teeth + F-3/F-8 deterministic probes + ROADMAP section 10 gates (F-10 ownership,
// F-13 cross-realm stats, F-14 cap literals, F-12 zero-GC count) for Tlsf.draft4.js.
// F-9 (largest block vs heap) is a P3 size sweep: not probed here.
// The contended claim race is draft4-race.mjs (STATISTICAL tier, once per release): not run here.
// Usage: node draft4-check.mjs [seed]   (or TLSF_SEED=<n> node draft4-check.mjs)
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import vm from "node:vm";
import { Worker } from "node:worker_threads";
import {
    TlsfDraft4,
    STAT_ARENA_BYTES,
    STAT_USED_BYTES,
    STAT_FREE_BYTES,
    STAT_LIVE_BLOCKS,
    STAT_FREE_BLOCKS,
    STAT_LARGEST_HEAD,
    STAT_ALLOC_COUNT,
    STAT_FREE_COUNT,
    STAT_FAIL_COUNT,
    STAT_EXACT_HITS,
    STAT_REALLOC_INPLACE,
    STAT_LEN,
} from "./Tlsf.draft4.js";

const cliSeed = process.argv[2] !== undefined ? process.argv[2] : process.env.TLSF_SEED;
const SEEDS = cliSeed !== undefined ? [Number(cliSeed) >>> 0] : [12345, 0x9e3779b9, 0xdeadbeef, 20261215];

function makeRng(init) {
    let s = (init >>> 0) || 1;
    return () => {
        s ^= s << 13;
        s ^= s >>> 17;
        s ^= s << 5;
        return (s >>> 0) / 4294967296;
    };
}

let fails = 0;
let checks = 0;
// While a mutant runs through sections 1 .. 5, `sink` collects its problems instead of failing the run.
let sink = null;
const fail = (m) => {
    if (sink !== null) { sink.push(m); return; }
    fails++;
    if (fails <= 20) console.log("FAIL: " + m);
};
const check = (cond, msg) => { if (sink === null) checks++; if (!cond) fail(msg); };
// Only the ALLOCATOR's own errors (and _walk's) are evidence. Every section and suite passes what it
// catches through own(), which rethrows anything else (a typo in a mutant, a bug in a section): on the
// real module that stops the run, and on a mutant it is reported as a crash, never counted as a kill.
const ownError = (e) => /^(walk:|\[lite-tlsf\])/.test(String(e && e.message));
const own = (e) => { if (!ownError(e)) throw e; return e; };
const mustThrow = (fn, msg, ErrType) => {
    if (sink === null) checks++;
    try {
        fn();
        fail(msg + " (did not throw)");
    } catch (e) {
        own(e);
        if (ErrType && !(e instanceof ErrType)) {
            const got = e && e.constructor ? e.constructor.name : typeof e;
            fail(msg + " (expected " + ErrType.name + ", got " + got + ")");
        }
    }
};

const threwType = (fn, Err) => {
    try { fn(); return false; } catch (e) { own(e); return Err === undefined || e instanceof Err; }
};
const errMsg = (fn) => {
    try { fn(); return ""; } catch (e) { return String(own(e).message); }
};

// Source mutants: one exact string replacement in Tlsf.draft4.js, written to a temp dir.
const MOD_PATH = fileURLToPath(new URL("./Tlsf.draft4.js", import.meta.url));
const MOD_SRC = readFileSync(MOD_PATH, "utf8");
const MUT_DIR = mkdtempSync(join(tmpdir(), "tlsf4-mut-"));
// On "exit", so an early throw (worker timeout, a GC child that dies) does not leave the dir behind.
process.on("exit", () => rmSync(MUT_DIR, { recursive: true, force: true }));
let mutantSeq = 0;
function writeMutant(name, from, to) {
    if (MOD_SRC.split(from).length !== 2) {
        fail("mutant " + name + ": anchor must occur exactly once in Tlsf.draft4.js");
        return null;
    }
    const file = join(MUT_DIR, "m" + (++mutantSeq) + "-" + name + ".mjs");
    writeFileSync(file, MOD_SRC.replace(from, to));
    return file;
}
// Import a mutant. A mutant that does not even load proves nothing: that is a FAILURE, not a kill.
async function loadMutant(name, file) {
    const href = pathToFileURL(file).href;
    try {
        return { M: await import(href), href };
    } catch (e) {
        fail("mutant " + name + " did not load: " + (e && e.message));
        return null;
    }
}

// Non-constant position-dependent byte pattern keyed by 32-bit monotonic alloc id
// (catches shifted copyWithin, off-by-4 footer corruption, and eliminates 1/256 stamp collisions).
function stampRange(u8, start, len, id) {
    const a = id & 255;
    const b = ((id >>> 8) & 255) | 1;
    for (let i = 0; i < len; i++) u8[start + i] = (a + Math.imul(i, b)) & 255;
}
function verifyRange(u8, start, len, id, label) {
    const a = id & 255;
    const b = ((id >>> 8) & 255) | 1;
    for (let i = 0; i < len; i++) {
        if (u8[start + i] !== ((a + Math.imul(i, b)) & 255)) {
            fail(label + " corrupted at +" + i + " (abs " + (start + i) + ")");
            return false;
        }
    }
    return true;
}

// Mirror of class mapping for STAT_LARGEST_HEAD oracle verification.
function classOf(size) {
    if (size < 256) return size >>> 3;
    const f = 31 - Math.clz32(size);
    return ((f - 7) << 5) | ((size >>> (f - 5)) ^ 32);
}

// ---------------------------------------------------------------------------------------------
// Sections 1 .. 5 take the class under test as a parameter (it shadows the import), so section 7 can
// run the SAME code on a source mutant.
// ---------------------------------------------------------------------------------------------

// ---------------------------------------------------------------------------------------------
// 1. Constructor, buffer brand-checks (cross-realm, resizable, growable, detached) & F-1/R-10
// ---------------------------------------------------------------------------------------------
function ctorSection(TlsfDraft4) {
    for (const badSize of [0, -8, -0, 8, 16, 20, 25, 30, 100, 24.5, NaN, Infinity, -Infinity, (1 << 30) + 8]) {
        mustThrow(() => new TlsfDraft4(badSize), "ctor bad size " + String(badSize), RangeError);
    }
    const fakeAb = { byteLength: 256, [Symbol.toStringTag]: "ArrayBuffer" };
    for (const badType of [null, undefined, "256", true, {}, [], 256n, new Uint8Array(256), fakeAb]) {
        mustThrow(() => new TlsfDraft4(badType), "ctor bad type " + String(badType), TypeError);
    }

    // External ArrayBuffer: bad lengths, resizable, detached, and cross-realm.
    mustThrow(() => new TlsfDraft4(new ArrayBuffer(16)), "ctor small ArrayBuffer", RangeError);
    mustThrow(() => new TlsfDraft4(new ArrayBuffer(28)), "ctor unaligned ArrayBuffer", RangeError);
    const resAb = new ArrayBuffer(256, { maxByteLength: 1024 });
    mustThrow(() => new TlsfDraft4(resAb), "ctor resizable ArrayBuffer must throw", TypeError);

    const detAb = new ArrayBuffer(256);
    structuredClone(detAb, { transfer: [detAb] });
    mustThrow(() => new TlsfDraft4(detAb), "ctor detached ArrayBuffer must throw", RangeError);

    const ext = new ArrayBuffer(2048);
    const tExt = new TlsfDraft4(ext);
    check(tExt.buffer === ext, "external ArrayBuffer not adopted");
    tExt._walk();

    // Cross-realm ArrayBuffer via vm.
    const xAb = vm.runInNewContext("new ArrayBuffer(1024)");
    const tX = new TlsfDraft4(xAb);
    check(tX.buffer === xAb, "cross-realm ArrayBuffer not adopted");
    const xp = tX.alloc(500);
    check(xp === 8, "cross-realm alloc failed");
    tX.free(xp);
    tX._walk();

    // SharedArrayBuffer: fixed accepted, growable refused, full lifecycle verified.
    if (typeof SharedArrayBuffer === "function") {
        mustThrow(() => new TlsfDraft4(new SharedArrayBuffer(16)), "ctor small SAB", RangeError);
        mustThrow(() => new TlsfDraft4(new SharedArrayBuffer(28)), "ctor unaligned SAB", RangeError);
        const growSab = new SharedArrayBuffer(256, { maxByteLength: 1024 });
        mustThrow(() => new TlsfDraft4(growSab), "ctor growable SAB must throw", TypeError);

        const sab = new SharedArrayBuffer(4096);
        const tSab = new TlsfDraft4(sab);
        check(tSab.buffer === sab, "external SharedArrayBuffer not adopted");
        const s1 = tSab.alloc(200);
        const s2 = tSab.allocAligned(100, 256);
        stampRange(tSab.u8, s1, 200, 17);
        stampRange(tSab.u8, s2, 100, 41);
        const s1b = tSab.realloc(s1, 600);
        check(s1b !== -1, "SAB realloc failed");
        verifyRange(tSab.u8, s1b, 200, 17, "SAB realloc data");
        verifyRange(tSab.u8, s2, 100, 41, "SAB neighbor data");
        tSab.free(s1b);
        tSab.free(s2);
        const ws = tSab._walk();
        check(ws.blocks === 1 && ws.free === 1 && ws.freeBytes === tSab.arenaBytes, "SAB free-all");
        tSab.reset();
        tSab._walk();
    }

    // F-1 + R-10 boundary heaps: non-boundary fresh heaps must allocate full maxPayload (no false -1).
    for (const heapBytes of [24, 32, 128, 136, 256, 264, 504, 512, 520, 1000, 4104, (1 << 20) + 8]) {
        const t = new TlsfDraft4(heapBytes);
        const p = t.alloc(t.maxPayload);
        check(p === 8, "F-1 fresh heap " + heapBytes + ": alloc(" + t.maxPayload + ") got " + p + ", want 8");
        check(t.usableSize(p) === t.maxPayload, "usableSize on " + heapBytes + " heap");
        check(t.alloc(1) === -1, "exhausted heap " + heapBytes + " must return -1");
        t.free(p);
        const w = t._walk();
        check(w.blocks === 1 && w.free === 1 && w.freeBytes === t.arenaBytes, "free-all on " + heapBytes);
        check(t.alloc(t.maxPayload + 1) === -1, "oversize alloc on " + heapBytes + " must return -1");
    }

    // R-10 1 GiB (2^30) cap spot-check (OS lazy zero pages: touches only metadata + boundary words).
    const t1G = new TlsfDraft4(1 << 30);
    const pFull = t1G.alloc(t1G.maxPayload);
    check(pFull === 8, "2^30 heap alloc(maxPayload) got " + pFull);
    check(t1G.usableSize(pFull) === t1G.maxPayload, "2^30 usableSize");
    t1G.free(pFull);
    const p512M = t1G.allocAligned(100, 1 << 29);
    check(p512M === (1 << 29), "2^30 allocAligned(100, 2^29) got " + p512M);
    t1G.free(p512M);
    const w1G = t1G._walk();
    check(w1G.blocks === 1 && w1G.free === 1 && w1G.freeBytes === t1G.arenaBytes, "2^30 free-all");
}

// ---------------------------------------------------------------------------------------------
// 2. Door tests: R-6 liveBitmap, NaN/type validation, side-effect-free throws, detached buffer, sl=31
// ---------------------------------------------------------------------------------------------
function doorSection(TlsfDraft4) {
    const t = new TlsfDraft4(4096);
    const stats = new Float64Array(STAT_LEN);
    const statsI32 = new Int32Array(STAT_LEN);

    let sideEffect = false;
    const poison = { valueOf() { sideEffect = true; return 16; } };
    for (const badN of [0, -1, -0, 1.5, NaN, Infinity, -Infinity, (1 << 30), null, undefined, "16", 16n, poison]) {
        mustThrow(() => t.alloc(badN), "alloc bad n " + String(badN), RangeError);
    }
    check(!sideEffect, "alloc bad arg invoked valueOf() side effect");
    t.statsInto(stats);
    check(stats[STAT_FAIL_COUNT] === 0 && stats[STAT_ALLOC_COUNT] === 0, "throws must not mutate stats");

    const p = t.alloc(128);
    // Forge a plausible used-block header inside payload bytes to prove liveBitmap beats forging.
    const fakeWord = ((p + 16) >>> 2) - 1;
    t.H[fakeWord] = 32;
    mustThrow(() => t.free(p + 16), "R-6: interior forged-header free", Error);
    mustThrow(() => t.usableSize(p + 16), "R-6: interior usableSize", Error);
    mustThrow(() => t.realloc(p + 16, 64), "R-6: interior realloc", Error);

    for (const badP of [
        -8, -0, 0, 4, p + 4, 4088, 4096, 8192, 8.5, NaN, Infinity, -Infinity, null, undefined, "8", 8n, poison,
    ]) {
        mustThrow(() => t.free(badP), "R-6: free bad offset " + String(badP), RangeError);
        mustThrow(() => t.usableSize(badP), "R-6: usableSize bad offset " + String(badP), RangeError);
        mustThrow(() => t.realloc(badP, 32), "R-6: realloc bad offset " + String(badP), RangeError);
    }
    check(!sideEffect, "offset check invoked valueOf() side effect");
    // p = 16 can never be a live block (block 1 starts at p=8 with size >= 16).
    mustThrow(() => t.free(16), "R-6: free(16) never-live slot", Error);

    // realloc bad newSize must throw BEFORE mutating state.
    stampRange(t.u8, p, 128, 73);
    for (const badN of [0, -1, 1.5, NaN, Infinity, null, "64", 64n]) {
        mustThrow(() => t.realloc(p, badN), "realloc bad newSize " + String(badN), RangeError);
    }
    check(t.usableSize(p) >= 128, "realloc throw mutated block");
    verifyRange(t.u8, p, 128, 73, "realloc throw payload");

    t.free(p);
    mustThrow(() => t.free(p), "R-6: double free", Error);
    mustThrow(() => t.usableSize(p), "R-6: usableSize after free", Error);
    mustThrow(() => t.realloc(p, 16), "R-6: realloc after free", Error);

    // reset() invalidates previously live offsets and zeroes all counters.
    const pr = t.alloc(64);
    t.reset();
    mustThrow(() => t.free(pr), "R-6: free after reset", Error);
    t.statsInto(stats);
    t.statsInto(statsI32);
    for (let i = 0; i < STAT_LEN; i++) {
        check(stats[i] === statsI32[i], "statsInto Float64 vs Int32 mismatch at " + i);
    }
    check(
        stats[STAT_ALLOC_COUNT] === 0 && stats[STAT_FREE_COUNT] === 0 && stats[STAT_FAIL_COUNT] === 0,
        "reset zeroed stats"
    );

    // statsInto container type and length validation.
    for (const badOut of [
        null, undefined, [], new Uint8Array(20), new Float32Array(20), new BigInt64Array(20), { length: 20 },
        "01234567890",
    ]) {
        mustThrow(() => t.statsInto(badOut), "statsInto bad container " + String(badOut), TypeError);
    }
    mustThrow(() => t.statsInto(new Int32Array(STAT_LEN - 1)), "statsInto short Int32Array", RangeError);
    mustThrow(() => t.statsInto(new Float64Array(STAT_LEN - 1)), "statsInto short Float64Array", RangeError);
    const detOutAb = new ArrayBuffer(STAT_LEN * 4);
    const detOut = new Int32Array(detOutAb);
    structuredClone(detOutAb, { transfer: [detOutAb] });
    mustThrow(() => t.statsInto(detOut), "statsInto detached Int32Array", RangeError);

    // Detached backing ArrayBuffer fails closed on every method.
    const abDet = new ArrayBuffer(1024);
    const tDet = new TlsfDraft4(abDet);
    const pd = tDet.alloc(64);
    structuredClone(abDet, { transfer: [abDet] });
    mustThrow(() => tDet.alloc(16), "detached alloc", TypeError);
    mustThrow(() => tDet.allocAligned(16, 32), "detached allocAligned", TypeError);
    mustThrow(() => tDet.free(pd), "detached free", TypeError);
    mustThrow(() => tDet.realloc(pd, 32), "detached realloc", TypeError);
    mustThrow(() => tDet.usableSize(pd), "detached usableSize", TypeError);
    mustThrow(() => tDet.statsInto(stats), "detached statsInto", TypeError);
    mustThrow(() => tDet.reset(), "detached reset", TypeError);
    mustThrow(() => tDet._walk(), "detached _walk", TypeError);

    // sl = 31 (bit 31 / sign bit of Int32 slBitmap) in fl=0 (size 248) and fl=1 (size 504).
    const t31 = new TlsfDraft4(2048);
    const g1 = t31.alloc(12);
    const b248 = t31.alloc(244); // block size 248 -> fl=0, sl=31
    const g2 = t31.alloc(12);
    const b504 = t31.alloc(500); // block size 504 -> fl=1, sl=31
    const g3 = t31.alloc(t31.maxPayload - 248 - 504 - 48); // consume tail so 504 is highest class
    t31.free(b248);
    t31.free(b504);
    check(t31.slBitmap[0] < 0 && t31.slBitmap[1] < 0, "sl=31 sign bit must be set in slBitmap[0] and [1]");
    t31.statsInto(stats);
    check(stats[STAT_LARGEST_HEAD] === 504, "STAT_LARGEST_HEAD with sl=31 got " + stats[STAT_LARGEST_HEAD]);
    const r248 = t31.alloc(244);
    check(r248 === b248, "sl=31 fl=0 re-alloc");
    const r504 = t31.allocAligned(100, 256); // exercises largest-head fallback when sl=31!
    check(r504 !== -1 && (r504 & 255) === 0, "sl=31 allocAligned fallback");
    t31.free(r248); t31.free(r504); t31.free(g1); t31.free(g2); t31.free(g3);
    const w31 = t31._walk();
    check(w31.blocks === 1 && w31.free === 1, "sl=31 free-all");
}

// ---------------------------------------------------------------------------------------------
// 3. R-4 allocAligned door tests (exact geometries, fallback, OOM failCount, invalid args)
// ---------------------------------------------------------------------------------------------
function alignedSection(TlsfDraft4) {
    const t = new TlsfDraft4(65536);
    const ptrs = [];
    for (const align of [1, 2, 4, 8, 16, 32, 64, 128, 256, 512, 1024, 4096]) {
        const p = t.allocAligned(77, align);
        check(p !== -1, "allocAligned(77, " + align + ") returned -1");
        const eff = align < 8 ? 8 : align;
        check((p & (eff - 1)) === 0, "allocAligned offset " + p + " not " + eff + "-aligned");
        check(t.usableSize(p) >= 77, "allocAligned usableSize < 77");
        ptrs.push(p);
    }
    for (const badA of [-16, -0, 0, 3, 6, 24, 1.5, NaN, Infinity, 1 << 30, null, "16", 16n]) {
        mustThrow(() => t.allocAligned(16, badA), "allocAligned bad align " + String(badA), RangeError);
    }
    mustThrow(() => t.allocAligned(0, 8), "allocAligned(0, 8) delegates to alloc", RangeError);
    mustThrow(() => t.allocAligned(0, 16), "allocAligned(0, 16)", RangeError);
    for (const p of ptrs) t.free(p);
    const w = t._walk();
    check(w.blocks === 1 && w.free === 1, "allocAligned free-all must coalesce to 1 block");

    // Exact alignment geometries:
    // (a) p0 already aligned (gap === 0): alloc 24 B (block 32 B, ends at byte 36 -> next p0 = 40);
    //     actually block 1 at p=8 (size 24 B -> next p0 = 32, 32-aligned!).
    const tG = new TlsfDraft4(1024);
    const lead24 = tG.alloc(20); // size 24 -> next payload starts at 8 + 24 = 32
    const pZeroGap = tG.allocAligned(28, 32);
    check(pZeroGap === 32, "allocAligned gap=0 expected 32, got " + pZeroGap);
    tG.free(pZeroGap);
    tG.free(lead24);

    // (b) p0 % align === align - 8 (worst-case skip: next aligned is +8 < MIN_BLOCK, must skip to +align+8):
    //     fresh heap p0 = 8, align = 16 -> 8 % 16 === 8 === 16 - 8 -> must skip 16 and land on 32 (gap 24).
    const pSkip = tG.allocAligned(28, 16);
    check(pSkip === 32, "allocAligned worst-case gap=align+8 expected 32, got " + pSkip);
    tG.free(pSkip);

    // (c) p0 % align === align - 16 (exact MIN_BLOCK gap=16):
    //     block 1 size 16 (p=8) -> next p0 = 24; align = 32 -> 24 % 32 = 24 -> skip 32 -> 64.
    //     block 1 size 40 (p=8, n=36) -> next p0 = 48; align = 64 -> 48 % 64 = 48 = 64 - 16 -> gap 16 -> p = 64!
    const lead40 = tG.alloc(36);
    const pMinGap = tG.allocAligned(28, 64);
    check(pMinGap === 64, "allocAligned gap=MIN_BLOCK(16) expected 64, got " + pMinGap);
    tG.free(pMinGap);
    tG.free(lead40);
    tG._walk();

    // (d) Largest-head fallback: 1024 B heap (arena 1016 B), align 256 -> first aligned payload is 256 (gap 248).
    //     Remaining = 1016 - 248 = 768 B -> 764 B payload fits even though searchSize > 1016.
    const tSmall = new TlsfDraft4(1024);
    const stats = new Float64Array(STAT_LEN);
    const pa = tSmall.allocAligned(764, 256);
    check(pa === 256, "allocAligned fallback got " + pa + ", want 256");
    check(tSmall.allocAligned(765, 256) === -1, "allocAligned exhausted heap");
    tSmall.free(pa);
    check(tSmall.allocAligned(765, 256) === -1, "allocAligned unalignable largest block");
    tSmall.statsInto(stats);
    check(stats[STAT_FAIL_COUNT] === 2, "allocAligned OOM failCount expected 2, got " + stats[STAT_FAIL_COUNT]);
    tSmall._walk();
}

// ---------------------------------------------------------------------------------------------
// 4. R-8 realloc complete path matrix (shrink, grow-in-place, backward/both slide, move, OOM)
// ---------------------------------------------------------------------------------------------
function reallocSection(TlsfDraft4) {
    const t = new TlsfDraft4(4096);
    const stats = new Float64Array(STAT_LEN);
    const a = t.alloc(200);
    const b = t.alloc(200);
    stampRange(t.u8, a, 200, 3);

    // 4a. Shrink with rest < MIN_BLOCK (no split, stays in place).
    const aSame = t.realloc(a, 196);
    check(aSame === a, "realloc tiny shrink moved");
    verifyRange(t.u8, aSame, 196, 3, "tiny shrink data");

    // 4b. Grow in place into free next block (with split).
    t.free(b);
    const a2 = t.realloc(aSame, 350);
    check(a2 === a, "realloc grow-in-place moved " + a + " -> " + a2);
    verifyRange(t.u8, a2, 196, 3, "grow-in-place data");

    // 4c. Shrink in place while next physical block is free -> must coalesce tail!
    const a3 = t.realloc(a2, 40);
    check(a3 === a2, "realloc shrink-in-place moved " + a2 + " -> " + a3);
    verifyRange(t.u8, a3, 40, 3, "shrink+coalesce data");
    t._walk();

    // 4d. Shrink in place while next physical block is USED -> splits free tail.
    const pin = t.alloc(64);
    stampRange(t.u8, a3, 40, 19);
    const a3b = t.realloc(a3, 12);
    check(a3b === a3, "realloc shrink before used neighbor moved");
    verifyRange(t.u8, a3b, 12, 19, "shrink before used data");
    t._walk();

    // 4e. Grow in place absorbing entire next free block (rest < MIN_BLOCK) -> clears PREV_FREE on next!
    const a3c = t.realloc(a3b, 40);
    check(a3c === a3b, "realloc absorb exact free gap moved");
    verifyRange(t.u8, a3c, 12, 19, "grow absorb data");
    t._walk();

    // 4f. Pinned grow -> must move to fresh block, preserve data, invalidate old offset.
    stampRange(t.u8, a3c, 40, 29);
    const a4 = t.realloc(a3c, 500);
    check(a4 !== -1 && a4 !== a3c, "realloc pinned grow should move, got " + a4);
    verifyRange(t.u8, a4, 40, 29, "realloc move data");
    mustThrow(() => t.free(a3c), "R-6: old offset after realloc move must not be live", Error);

    // 4g. Fail-closed OOM on realloc: old block stays live and untouched.
    const failRes = t.realloc(a4, t.maxPayload);
    check(failRes === -1, "realloc OOM must return -1");
    check(t.usableSize(a4) >= 500, "realloc OOM altered old block");
    verifyRange(t.u8, a4, 40, 29, "realloc OOM old data");

    t.statsInto(stats);
    check(stats[STAT_REALLOC_INPLACE] === 5, "expected 5 in-place reallocs, got " + stats[STAT_REALLOC_INPLACE]);

    // 4h. Backward + both-neighbor slide-coalesce (overlapping copyWithin with zero extra peak memory).
    //     Layout: [FREE 2000][USED mid 1000][FREE 1088] on 4096 B heap (arena 4088 B).
    //     realloc(mid, 3500) cannot grow forward (2088 < 3504) and cannot alloc fresh (max hole 2000 < 3504),
    //     so neighbor slide merges prev + mid + next -> 4088 B and succeeds!
    t.reset();
    const left = t.alloc(1996);  // block 2000 B
    const mid = t.alloc(996);    // block 1000 B
    stampRange(t.u8, mid, 996, 83);
    t.free(left);
    const slid = t.realloc(mid, 3500);
    check(slid === 8, "realloc both-neighbor slide expected 8, got " + slid);
    verifyRange(t.u8, slid, 996, 83, "realloc both-neighbor slide data");
    mustThrow(() => t.free(mid), "old mid offset invalidated after slide", Error);
    t._walk();

    // 4i. Backward-only slide (next is USED pin, prev is small 16 B -> overlapping copyWithin by 16 B).
    t.reset();
    const smLeft = t.alloc(12);  // 16 B
    const bigMid = t.alloc(500); // 504 B
    const rightPin = t.alloc(3500); // pins right side so only prev+mid = 520 B fits
    stampRange(t.u8, bigMid, 500, 107);
    stampRange(t.u8, rightPin, 3500, 151);
    t.free(smLeft);
    const slidOverlap = t.realloc(bigMid, 516); // reqSize 520 === 16 + 504 (exact absorb, overlapping shift!)
    check(slidOverlap === 8, "realloc overlapping backward slide expected 8, got " + slidOverlap);
    verifyRange(t.u8, slidOverlap, 500, 107, "realloc overlapping backward slide data");
    verifyRange(t.u8, rightPin, 3500, 151, "realloc backward slide neighbor untouched");
    t._walk();

    // 4j. realloc on allocAligned block with PREV_FREE set (front gap still free) preserves PREV_FREE.
    t.reset();
    const al = t.allocAligned(200, 256); // front gap [8..252) is free -> PREV_FREE set on al
    stampRange(t.u8, al, 200, 59);
    const alShrunk = t.realloc(al, 40);
    check(alShrunk === al, "allocAligned shrink kept offset");
    verifyRange(t.u8, alShrunk, 40, 59, "allocAligned shrink data");
    t._walk();
    t.free(alShrunk);
    const wa = t._walk();
    check(wa.blocks === 1 && wa.free === 1, "allocAligned + realloc free-all");

    // 4k. Grow in place over the WHOLE next free block while the previous block is free too: the grown
    //     header must keep PREV_FREE (a dropped flag breaks the next backward merge).
    t.reset();
    const k1 = t.alloc(12), k2 = t.alloc(64), k3 = t.alloc(64);
    t.alloc(64); // pin
    t.free(k1);
    t.free(k3);
    // 136 B of the 144 B available: 8 B is too small to split off, so the block takes all of it.
    check(t.realloc(k2, 132) === k2, "grow-absorb with a free previous block moved");
    check(t.usableSize(k2) === 140, "grow-absorb did not take the whole next block");
    t._walk();

    // 4l. F-16 counter contract: ALLOC_COUNT / FREE_COUNT count blocks, not calls. Every realloc exit is
    //     pinned as "result:alloc,free,fail,inPlace" deltas.
    const deltas = (op) => {
        t.statsInto(stats);
        const a0 = stats[STAT_ALLOC_COUNT], f0 = stats[STAT_FREE_COUNT];
        const x0 = stats[STAT_FAIL_COUNT], i0 = stats[STAT_REALLOC_INPLACE];
        const r = op();
        t.statsInto(stats);
        return r + ":" + (stats[STAT_ALLOC_COUNT] - a0) + "," + (stats[STAT_FREE_COUNT] - f0) + "," +
            (stats[STAT_FAIL_COUNT] - x0) + "," + (stats[STAT_REALLOC_INPLACE] - i0);
    };
    const pinned = (label, got, want) => check(got === want, label + " counters " + got + ", want " + want);
    t.reset();
    const c1 = t.alloc(200), c2 = t.alloc(64), c3 = t.alloc(64);
    pinned("realloc tiny shrink", deltas(() => t.realloc(c2, 60)), c2 + ":0,0,0,1");
    pinned("realloc grow in place", deltas(() => t.realloc(c3, 300)), c3 + ":0,0,0,1");
    pinned("realloc split shrink", deltas(() => t.realloc(c3, 64)), c3 + ":0,0,0,1");
    pinned("realloc no fitting block", deltas(() => t.realloc(c3, t.maxPayload)), "-1:0,0,1,0");
    pinned("realloc over the arena", deltas(() => t.realloc(c3, t.maxPayload + 1)), "-1:0,0,1,0");
    pinned("alloc over the arena", deltas(() => t.alloc(t.maxPayload + 1)), "-1:0,0,1,0");
    // No free neighbor: a fresh block after c3.
    pinned("realloc fresh move", deltas(() => t.realloc(c2, 400)), c3 + 72 + ":1,1,0,0");
    t.free(t.alloc(64)); // takes the 72 B hole c2 left: the head of its exact class
    t.statsInto(stats);
    check(stats[STAT_EXACT_HITS] > 0, "exact-class hits are not counted");
    // c1's 208 B + that 72 B hole = 280 B; 272 B asked: absorbs the whole next block.
    pinned("realloc grow absorb", deltas(() => t.realloc(c1, 264)), c1 + ":0,0,0,1");
    t.reset();
    t.statsInto(stats);
    for (const i of [STAT_ALLOC_COUNT, STAT_FREE_COUNT, STAT_FAIL_COUNT, STAT_EXACT_HITS, STAT_REALLOC_INPLACE]) {
        check(stats[i] === 0, "reset() left counter " + i + " at " + stats[i]);
    }
    t.alloc(200); t.alloc(64); t.alloc(64);
    t.free(c1);
    // Previous neighbor free, next used. A fresh move would land past c3, so landing on c1 is the slide.
    pinned("realloc slide", deltas(() => t.realloc(c2, 240)), c1 + ":0,0,0,0");
    t._walk();
}

// ---------------------------------------------------------------------------------------------
// 5. Multi-seed mixed fuzz vs INDEPENDENT full-usable non-constant byte-pattern overlap oracle
// ---------------------------------------------------------------------------------------------
const ALIGNS = [8, 16, 32, 64, 256];
let totalFuzzOps = 0;
let totalAllocs = 0;
let totalFrees = 0;
let totalFails = 0;
let totalExactHits = 0;
let totalReallocInPlace = 0;

function fuzzSection(TlsfDraft4, seedVal, ROUNDS) {
    let fuzzOps = 0;
    const rnd = makeRng(seedVal);
    const BYTES = 1 << 20;
    const t = new TlsfDraft4(BYTES);
    const u8 = t.u8;
    const live = []; // { p, n, usable, stamp }
    const stats = new Float64Array(STAT_LEN);
    let nextId = (seedVal ^ 0x5bd1e995) >>> 0;

    for (let round = 0; round < ROUNDS; round++) {
        const r = rnd();
        if (live.length === 0 || r < 0.50) {
            const n = rnd() < 0.9 ? 1 + ((rnd() * 200) | 0) : 1 + ((rnd() * 40000) | 0);
            const useAlign = rnd() < 0.2;
            const align = useAlign ? ALIGNS[(rnd() * ALIGNS.length) | 0] : 8;
            const p = useAlign ? t.allocAligned(n, align) : t.alloc(n);
            if (p === -1) continue;
            if ((p & (align - 1)) !== 0) fail("seed " + seedVal + ": unaligned " + p + " for " + align);
            const usable = t.usableSize(p);
            if (p < 8 || p + usable > BYTES - 4) fail("seed " + seedVal + ": out of heap " + p + "+" + usable);
            if (usable < n) fail("seed " + seedVal + ": usableSize " + usable + " < " + n);
            const stamp = (nextId = (nextId + 0x9e3779b9) >>> 0);
            // Stamp ENTIRE usable payload (catches footer/header corruption in slack bytes!).
            stampRange(u8, p, usable, stamp);
            live.push({ p, n, usable, stamp });
        } else if (r < 0.65) {
            const k = (rnd() * live.length) | 0;
            const entry = live[k];
            const newN = rnd() < 0.5
                ? 1 + ((rnd() * Math.max(1, entry.n)) | 0)
                : entry.n + 1 + ((rnd() * 2048) | 0);
            const np = t.realloc(entry.p, newN);
            if (np === -1) {
                // Fail-closed OOM: verify old block and its pattern are completely intact!
                if (t.usableSize(entry.p) !== entry.usable) {
                    fail("seed " + seedVal + ": realloc OOM changed usableSize");
                }
                verifyRange(u8, entry.p, entry.usable, entry.stamp, "seed " + seedVal + " realloc OOM");
                continue;
            }
            if ((np & 7) !== 0) fail("seed " + seedVal + ": realloc unaligned " + np);
            const newUsable = t.usableSize(np);
            if (np < 8 || np + newUsable > BYTES - 4) fail("seed " + seedVal + ": realloc out of heap");
            if (newUsable < newN) fail("seed " + seedVal + ": realloc usableSize < newN");
            const keep = Math.min(entry.usable, newUsable);
            verifyRange(u8, np, keep, entry.stamp, "seed " + seedVal + " realloc copy");
            const stamp = (nextId = (nextId + 0x9e3779b9) >>> 0);
            stampRange(u8, np, newUsable, stamp);
            entry.p = np;
            entry.n = newN;
            entry.usable = newUsable;
            entry.stamp = stamp;
        } else {
            const k = (rnd() * live.length) | 0;
            const { p, usable, stamp } = live[k];
            verifyRange(u8, p, usable, stamp, "seed " + seedVal + " free overlap");
            t.free(p);
            live[k] = live[live.length - 1];
            live.pop();
        }
        fuzzOps++;
        if ((round & 2047) === 0) {
            try {
                const w = t._walk();
                t.statsInto(stats);
                check(stats[STAT_FREE_BYTES] === w.freeBytes, "statsInto freeBytes drift");
                check(stats[STAT_LIVE_BLOCKS] === w.live, "statsInto liveBlocks drift");
                check(stats[STAT_FREE_BLOCKS] === w.free, "statsInto freeBlocks drift");
                check(stats[STAT_USED_BYTES] === t.arenaBytes - w.freeBytes, "statsInto usedBytes drift");
                check(stats[STAT_ALLOC_COUNT] - stats[STAT_FREE_COUNT] === w.live, "conservation drift");
                if (w.largestFree === 0) {
                    check(stats[STAT_LARGEST_HEAD] === 0, "largestHead != 0 when full");
                } else {
                    check(
                        classOf(stats[STAT_LARGEST_HEAD]) === classOf(w.largestFree),
                        "largestHead class mismatch: head=" + stats[STAT_LARGEST_HEAD] + " max=" + w.largestFree
                    );
                }
            } catch (e) {
                fail("seed " + seedVal + ": " + own(e).message);
            }
        }
    }

    // Verify EVERY remaining live block's pattern BEFORE freeing!
    for (const { p, usable, stamp } of live) {
        verifyRange(u8, p, usable, stamp, "seed " + seedVal + " final live");
        t.free(p);
    }
    const finalWalk = t._walk();
    check(
        finalWalk.blocks === 1 && finalWalk.free === 1 && finalWalk.freeBytes === t.arenaBytes,
        "seed " + seedVal + " free-all: " + JSON.stringify(finalWalk)
    );
    t.statsInto(stats);
    return { ops: fuzzOps, stats };
}

// Sections 1 .. 5 on the real module.
ctorSection(TlsfDraft4);
doorSection(TlsfDraft4);
alignedSection(TlsfDraft4);
reallocSection(TlsfDraft4);
for (const seedVal of SEEDS) {
    const { ops, stats } = fuzzSection(TlsfDraft4, seedVal, SEEDS.length === 1 ? 200000 : 60000);
    totalFuzzOps += ops;
    totalAllocs += stats[STAT_ALLOC_COUNT];
    totalFrees += stats[STAT_FREE_COUNT];
    totalFails += stats[STAT_FAIL_COUNT];
    totalExactHits += stats[STAT_EXACT_HITS];
    totalReallocInPlace += stats[STAT_REALLOC_INPLACE];
}

// ---------------------------------------------------------------------------------------------
// 6. F-4 Structural O(1) gate: zero JumpLoop in V8 bytecode of every hot method (+ control with teeth)
// ---------------------------------------------------------------------------------------------
{
    const modPath = fileURLToPath(new URL("./Tlsf.draft4.js", import.meta.url));
    const hotFns = [
        "alloc", "allocAligned", "free", "realloc", "usableSize", "statsInto",
        "_findListFor", "_findList", "_popHead", "_insert", "_remove",
        "_finishAlloc", "_findAlignedFallback", "_reallocMove", "mapClass",
    ];
    const probeCode =
        "import { TlsfDraft4, STAT_LEN } from " + JSON.stringify(modPath) + ";\n" +
        "function loopControl(n) { let s = 0; for (let i = 0; i < n; i++) s += i; return s; }\n" +
        "const t = new TlsfDraft4(4096); const out = new Float64Array(STAT_LEN);\n" +
        "const a = t.alloc(64); const b = t.allocAligned(64, 256); const c = t.realloc(a, 500);\n" +
        "t.usableSize(b); t.statsInto(out); t.free(b); t.free(c);\n" +
        "const ts = new TlsfDraft4(1024); const fb = ts.allocAligned(764, 256); ts.free(fb);\n" +
        "if (loopControl(10) === -1) console.log(0);\n";
    const bc = execFileSync(
        process.execPath,
        ["--no-flush-bytecode", "--print-bytecode", "--input-type=module", "-e", probeCode],
        { encoding: "utf8", maxBuffer: 32 * 1024 * 1024 }
    );
    const seen = new Set();
    const looped = new Set();
    let cur = null;
    for (const line of bc.split("\n")) {
        const m = /^\[generated bytecode for function:\s*([^\s(]+)/.exec(line);
        if (m) {
            cur = m[1];
            seen.add(cur);
        } else if (cur !== null && line.includes("JumpLoop")) {
            looped.add(cur);
        }
    }
    for (const fn of hotFns) {
        check(seen.has(fn), "F-4 bytecode probe did not compile " + fn);
        check(!looped.has(fn), "F-4 structural O(1) VIOLATION: JumpLoop found in " + fn);
    }
    check(seen.has("loopControl") && looped.has("loopControl"), "F-4 teeth control (loopControl) must emit JumpLoop");
}

// ---------------------------------------------------------------------------------------------
// 7. Source mutants for sections 1 .. 5: each is a one-place edit of Tlsf.draft4.js, and the section(s)
// named in `killedBy` must ALL report a problem when the SAME code that passed above runs on it. Where
// `walk` is given, _walk() alone must also throw on that small scenario (teeth for _walk itself).
// ---------------------------------------------------------------------------------------------
{
    const sections = [
        ["1", (T) => { ctorSection(T); }],
        ["2", (T) => { doorSection(T); }],
        ["3", (T) => { alignedSection(T); }],
        ["4", (T) => { reallocSection(T); }],
        ["5", (T) => { fuzzSection(T, SEEDS[0], 20000); }],
    ];
    const coreMutants = [
        {
            name: "no-exact-probe", killedBy: ["1"], // F-1: the draft 1 bug
            from: "        if (head >= 0 && (this.H[head] & -8) >= size) {",
            to: "        if (head === -2) {",
        },
        {
            name: "no-live-bitmap-check", killedBy: ["2"], // R-6
            from: "        if ((live[bw] & bmask) === 0) throwNotLive(\"free\", p);\n", to: "",
        },
        {
            name: "no-aligned-fallback", killedBy: ["3"],
            from: "        return csize < size + gap ? -1 : li;", to: "        return csize < 0 ? li : -1;",
        },
        {
            name: "slide-without-copy", killedBy: ["4", "5"],
            from: "                this.u8.copyWithin(np, p, p + curSize - 4);\n                const rest",
            to: "                const rest",
        },
        {
            name: "fresh-move-without-copy", killedBy: ["4", "5"],
            from: "        this.u8.copyWithin(np, p, p + curSize - 4);\n        this.free(p);",
            to: "        this.free(p);",
        },
        {
            name: "no-next-merge", killedBy: ["1", "5"],
            from: "        if ((nhdr & 1) !== 0) {\n            const ns = nhdr & -8;\n" +
                "            this._remove(n, ns);",
            to: "        if (nhdr === -2) {\n            const ns = nhdr & -8;\n            this._remove(n, ns);",
            walk: (T) => { const t = new T(4096); t.free(t.alloc(64)); t._walk(); },
        },
        {
            name: "no-prev-merge", killedBy: ["3", "5"],
            from: "        if ((hdr & 2) !== 0) {\n            const pv = H[b - 1];",
            to: "        if (hdr === -2) {\n            const pv = H[b - 1];",
            walk: (T) => {
                const t = new T(4096);
                const a = t.alloc(64), b = t.alloc(64);
                t.alloc(64); // keeps the next block used, so only the missing prev merge can show
                t.free(a); t.free(b);
                t._walk();
            },
        },
        {
            name: "stale-flBitmap", killedBy: ["1", "5"],
            from: "            if ((this.slBitmap[fl] &= ~(1 << li)) === 0) this.flBitmap &= ~(1 << fl);",
            to: "            this.slBitmap[fl] &= ~(1 << li);",
            walk: (T) => { const t = new T(4096); t.alloc(t.maxPayload); t._walk(); },
        },
        {
            name: "split-at-8", killedBy: ["5"],
            from: "        const after = b + (bsize >>> 2);\n        if (rest >= 16) {",
            to: "        const after = b + (bsize >>> 2);\n        if (rest >= 8) {",
            // arena 32 B, block 24 B: rest 8
            walk: (T) => { const t = new T(40); t.alloc(20); t._walk(); },
        },
        {
            name: "no-round-up", killedBy: ["1", "5"],
            from: "        let size = (n + 11) & -8;\n        if (size < 16) size = 16;\n        const li",
            to: "        let size = n & -8;\n        if (size < 16) size = 16;\n        const li",
        },
    ];
    const summary = [];
    for (const { name, killedBy, from, to, walk } of coreMutants) {
        const file = writeMutant(name, from, to);
        if (file === null) continue;
        const loaded = await loadMutant(name, file);
        if (loaded === null) continue;
        const T = loaded.M.TlsfDraft4;
        const hit = [];
        for (const [id, run] of sections) {
            const problems = [];
            let crash = null;
            sink = problems;
            try { run(T); } catch (e) { crash = e; } finally { sink = null; }
            if (crash !== null && !ownError(crash)) {
                fail("mutant " + name + " crashed section " + id + ": " + (crash && crash.message));
            } else if (crash !== null || problems.length > 0) {
                hit.push(id);
            }
        }
        for (const id of killedBy) check(hit.includes(id), "mutant " + name + " survived section " + id);
        if (walk !== undefined) {
            walk(TlsfDraft4); // control: the scenario is clean on the real module
            const m = errMsg(() => walk(T));
            check(m.startsWith("walk: "), "mutant " + name + " not caught by _walk() alone, got: " + m);
        }
        summary.push(name + "=" + hit.join("+"));
    }
    console.log(coreMutants.length + " source mutants, killed by section: " + summary.join(", "));
}

// ---------------------------------------------------------------------------------------------
// 8. F-8 fragmentation witness + F-3 structured fragmentation traces (Phase, Mesh churn, Message burst)
// ---------------------------------------------------------------------------------------------
{
    // F-8 witness (plain fragmentation, not Robson's construction): enough free BYTES, no fitting hole.
    // Robson's result is the bound behind F-8: floor((3n - 1) / 2) words for sizes 1 and 2.
    // 72 B heap -> arena 64 B (four 16 B blocks). Free blocks 0 and 2 -> 32 B free, largest hole 16 B.
    // Requesting 20 B (block 24 B <= 32 B freeBytes) legitimately returns -1!
    const tRob = new TlsfDraft4(72);
    const r0 = tRob.alloc(12), r1 = tRob.alloc(12), r2 = tRob.alloc(12), r3 = tRob.alloc(12);
    tRob.free(r0);
    tRob.free(r2);
    const stRob = tRob.statsInto(new Float64Array(STAT_LEN));
    check(stRob[STAT_FREE_BYTES] === 32 && tRob.alloc(20) === -1, "F-8 fragmentation witness");
    tRob.free(r1); tRob.free(r3);
    tRob._walk();

    // Audit an OOM (-1): separate a true O(1) bug (missed head or higher class) from the
    // documented O(1) limit (a fitting block sitting behind a smaller head in the same >=512 B class).
    function auditOom(tp, n) {
        const w = tp._walk();
        const reqBlock = Math.max(16, (n + 11) & -8);
        const cls = classOf(reqBlock);
        const exactHead = tp.heads[cls];
        const exactHeadFits = exactHead >= 0 && (tp.H[exactHead] & -8) >= reqBlock;
        let higherNonEmpty = false;
        for (let i = cls + 1; i < tp.heads.length; i++) {
            if (tp.heads[i] >= 0) { higherNonEmpty = true; break; }
        }
        const headMiss = exactHeadFits || higherNonEmpty;
        const behindHead = !headMiss && w.largestFree >= reqBlock;
        return { headMiss, behindHead, holeRatio: w.free / Math.max(1, w.live) };
    }

    function tracePhase(seed) {
        const rnd = makeRng(seed);
        const HBYTES = 1 << 20;
        const tp = new TlsfDraft4(HBYTES);
        const held = [];
        let liveReq = 0;
        for (let step = 0; step < 50000; step++) {
            const pAlloc = step < 3000 ? 0.80 : step < 12000 ? 0.55 : 0.85;
            if (held.length === 0 || rnd() < pAlloc) {
                const n = rnd() < 0.85 ? 16 + ((rnd() * 512) | 0) : 512 + ((rnd() * 16384) | 0);
                const p = tp.alloc(n);
                if (p === -1) return { util: liveReq / HBYTES, ...auditOom(tp, n) };
                held.push({ p, n });
                liveReq += n;
            } else {
                const k = (rnd() * held.length) | 0;
                tp.free(held[k].p);
                liveReq -= held[k].n;
                held[k] = held[held.length - 1];
                held.pop();
            }
        }
        return { util: liveReq / HBYTES, headMiss: false, behindHead: false, holeRatio: 0 };
    }

    function traceMesh(seed) {
        const rnd = makeRng(seed);
        const HBYTES = 4 << 20;
        const tp = new TlsfDraft4(HBYTES);
        const scene = [], dyn = [];
        let liveReq = 0;
        for (let frame = 0; frame < 800; frame++) {
            while (dyn.length > 0) {
                const e = dyn.pop();
                tp.free(e.p);
                liveReq -= e.n;
            }
            if (frame > 0 && frame % 80 === 0) {
                const drop = (scene.length * 0.25) | 0;
                for (let d = 0; d < drop; d++) {
                    const k = (rnd() * scene.length) | 0;
                    tp.free(scene[k].p);
                    liveReq -= scene[k].n;
                    scene[k] = scene[scene.length - 1];
                    scene.pop();
                }
            }
            const addS = 4 + ((rnd() * 6) | 0);
            for (let a = 0; a < addS; a++) {
                const n = rnd() < 0.7 ? 2048 + ((rnd() * 14336) | 0) : 16384 + ((rnd() * 49152) | 0);
                const p = tp.alloc(n);
                if (p === -1) return { util: liveReq / HBYTES, ...auditOom(tp, n) };
                scene.push({ p, n });
                liveReq += n;
            }
            for (let a = 0; a < 16; a++) {
                const n = 128 + ((rnd() * 3968) | 0);
                const p = tp.alloc(n);
                if (p === -1) return { util: liveReq / HBYTES, ...auditOom(tp, n) };
                dyn.push({ p, n });
                liveReq += n;
            }
        }
        return { util: liveReq / HBYTES, headMiss: false, behindHead: false, holeRatio: 0 };
    }

    function traceMessages(seed) {
        const rnd = makeRng(seed);
        const HBYTES = 1 << 20;
        const tp = new TlsfDraft4(HBYTES);
        const q = [];
        let qHead = 0;
        let liveReq = 0;
        for (let step = 0; step < 50000; step++) {
            const burst = 4 + ((rnd() * 12) | 0);
            for (let b = 0; b < burst; b++) {
                const n = rnd() < 0.8 ? 24 + ((rnd() * 488) | 0) : 512 + ((rnd() * 7680) | 0);
                const p = tp.alloc(n);
                if (p === -1) return { util: liveReq / HBYTES, ...auditOom(tp, n) };
                if (rnd() >= 0.08) q.push({ p, n });
                liveReq += n;
            }
            const drain = Math.min(q.length - qHead, (burst * 0.85) | 0);
            for (let d = 0; d < drain; d++) {
                const e = q[qHead++];
                tp.free(e.p);
                liveReq -= e.n;
            }
            if (qHead > 4096) { q.splice(0, qHead); qHead = 0; }
        }
        return { util: liveReq / HBYTES, headMiss: false, behindHead: false, holeRatio: 0 };
    }

    const TRACE_SEEDS = 10;
    for (const [label, fn, minExpectedUtil] of [
        ["phase-1MiB", tracePhase, 0.95],
        ["mesh-4MiB", traceMesh, 0.97],
        ["msg-1MiB", traceMessages, 0.94],
    ]) {
        let sumU = 0, minU = 1, headMissCnt = 0, behindHeadCnt = 0, sumHR = 0;
        for (let k = 1; k <= TRACE_SEEDS; k++) {
            const r = fn((SEEDS[0] + k * 2654435761) >>> 0);
            sumU += r.util;
            if (r.util < minU) minU = r.util;
            if (r.headMiss) headMissCnt++;
            if (r.behindHead) behindHeadCnt++;
            sumHR += r.holeRatio;
        }
        const meanU = sumU / TRACE_SEEDS;
        check(
            meanU >= minExpectedUtil,
            "F-3 " + label + " mean util " + (meanU * 100).toFixed(2) + "% < " + (minExpectedUtil * 100) + "%"
        );
        check(headMissCnt === 0, "F-1 head/higher miss in " + label + ": " + headMissCnt + "/" + TRACE_SEEDS);
        console.log(
            "F-3 " + label.padEnd(11) +
            " meanUtil=" + (meanU * 100).toFixed(2) + "%" +
            " minUtil=" + (minU * 100).toFixed(2) + "%" +
            " headMiss=" + headMissCnt + "/" + TRACE_SEEDS +
            " behindHead=" + behindHeadCnt + "/" + TRACE_SEEDS +
            " holes/live=" + (sumHR / TRACE_SEEDS).toFixed(3)
        );
    }
}

// ---------------------------------------------------------------------------------------------
// 9 .. 12. ROADMAP section 10 fixes (F-10 .. F-14). Each suite takes a module namespace and returns
// a list of problems, so the SAME suite runs on Tlsf.draft4.js (must return []) and on a source
// mutant (must return a non-empty list): every new gate below has a mutant it must kill.
// ---------------------------------------------------------------------------------------------
// Worker helper: construct an allocator on `sab` in a worker; resolves to "constructed" or the message.
function tryInWorker(modHref, sab, keep) {
    const code =
        "const { parentPort, workerData } = require('node:worker_threads');\n" +
        "globalThis.__tlsfWorker = true;\n" +
        "import(" + JSON.stringify(modHref) + ").then((M) => {\n" +
        "  let r;\n" +
        "  try { const t = new M.TlsfDraft4(workerData.sab); r = 'constructed';\n" +
        "        if (!workerData.keep) t.release(); }\n" +
        "  catch (e) { r = String(e && e.message); }\n" +
        "  parentPort.postMessage(r);\n" +
        "});\n";
    return new Promise((resolve, reject) => {
        const w = new Worker(code, { eval: true, workerData: { sab, keep } });
        const timer = setTimeout(() => { w.terminate(); reject(new Error("worker timed out (20 s)")); }, 20000);
        w.once("message", (m) => {
            clearTimeout(timer);
            w.terminate();
            // Same rule as own(): a worker that failed for any other reason is a crash, not a refusal.
            if (m === "constructed" || ownError({ message: m })) resolve(m);
            else reject(new Error("worker crashed: " + m));
        });
        w.once("error", (e) => { clearTimeout(timer); reject(e); });
        w.once("exit", () => { clearTimeout(timer); resolve("worker exited without a message"); });
    });
}

// 9. F-10 ownership: one allocator per buffer, refused claims write nothing, release() hands it back.
async function ownershipSuite(M, modHref) {
    const P = [];
    const T = M.TlsfDraft4;
    const TAG = M.OWNER_TAG;
    const ab = new ArrayBuffer(4096);
    const o1 = new T(ab);
    const a = o1.alloc(100);
    stampRange(o1.u8, a, 100, 77);
    if (new Int32Array(ab)[0] !== TAG) P.push("word 0 is not OWNER_TAG after construction");
    const snap = new Uint8Array(ab).slice();
    if (!threwType(() => new T(ab), Error)) P.push("second allocator on one ArrayBuffer did not throw");
    if (!errMsg(() => new T(ab)).includes("zero bytes 0..3")) P.push("refusal does not name the recovery");
    const now = new Uint8Array(ab);
    for (let i = 0; i < snap.length; i++) {
        if (now[i] !== snap[i]) { P.push("a refused claim wrote byte " + i); break; }
    }
    if (!threwType(() => new T(ab), Error)) P.push("third allocator on one ArrayBuffer did not throw");
    try { o1._walk(); } catch (e) { P.push("owner corrupted by a refused claim: " + own(e).message); }
    o1.reset();
    if (new Int32Array(ab)[0] !== TAG) P.push("reset() dropped the claim");
    if (!threwType(() => new T(ab), Error)) P.push("claim lost after reset()");

    // A constructor that fails validation never claims (36 B is not a multiple of 8).
    const abBad = new ArrayBuffer(36);
    threwType(() => new T(abBad), RangeError);
    if (new Int32Array(abBad)[0] !== 0) P.push("a constructor that threw RangeError claimed the buffer");

    // Arbitrary user data in word 0 (not the tag) does not block a claim.
    const abJunk = new ArrayBuffer(64);
    new Int32Array(abJunk)[0] = 12345;
    if (threwType(() => new T(abJunk).release())) P.push("word 0 = 12345 blocked a claim");

    // release(): tag cleared, every method throws TypeError, idempotent, then the buffer is reusable.
    o1.alloc(40);
    o1.release();
    if (new Int32Array(ab)[0] !== 0) P.push("release() did not clear word 0");
    const after = [
        ["alloc", () => o1.alloc(8)],
        ["allocAligned", () => o1.allocAligned(8, 64)],
        ["free", () => o1.free(a)],
        ["realloc", () => o1.realloc(a, 200)],
        ["usableSize", () => o1.usableSize(a)],
        ["statsInto", () => o1.statsInto(new Float64Array(STAT_LEN))],
        ["reset", () => o1.reset()],
        ["_walk", () => o1._walk()],
    ];
    for (const [name, fn] of after) {
        if (!threwType(fn, TypeError)) P.push("released instance: " + name + " did not throw TypeError");
    }
    if (threwType(() => o1.release())) P.push("second release() threw");
    // release() clears word 0 only if it holds OWNER_TAG: non-tag data written there survives.
    const abNT = new ArrayBuffer(64);
    const oNT = new T(abNT);
    new Int32Array(abNT)[0] = 777;
    oNT.release();
    if (new Int32Array(abNT)[0] !== 777) P.push("release() clobbered non-tag data in word 0");
    const o2 = new T(ab);
    if (o2.alloc(100) !== 8) P.push("re-claimed buffer did not start fresh");
    try { o2._walk(); } catch (e) { P.push("re-claimed buffer walk: " + own(e).message); }
    o1.release();
    if (new Int32Array(ab)[0] !== TAG) P.push("a released instance's release() cleared the new owner's tag");
    o2.release();

    // Detached buffer: release() must not throw.
    const abDet = new ArrayBuffer(256);
    const oDet = new T(abDet);
    structuredClone(abDet, { transfer: [abDet] });
    if (threwType(() => oDet.release())) P.push("release() on a detached buffer threw");

    // Structural ECMA-262 29.9 check: no plain H[0] read or write in source (every word-0 access is atomic).
    const modSrc = readFileSync(fileURLToPath(modHref), "utf8")
        .replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/[^\n]*/g, "");
    if (/(?:^|[^\w$])H\s*\[\s*0\s*\]/.test(modSrc)) {
        P.push("plain non-atomic H[0] access in source (ECMA-262 data race with Atomics on SAB)");
    }

    // SharedArrayBuffer across workers.
    if (typeof SharedArrayBuffer === "function") {
        const sab = new SharedArrayBuffer(4096);
        const os = new T(sab);
        const r1 = await tryInWorker(modHref, sab, false);
        // Require the refusal TEXT: a worker that exits silently must not count as a refusal.
        if (!String(r1).includes("already owned")) P.push("worker claim on an owned SAB not refused: " + r1);
        os.release();
        const r2 = await tryInWorker(modHref, sab, false);
        if (r2 !== "constructed") P.push("worker could not claim a released SharedArrayBuffer: " + r2);
        // SERIALIZED-claim smoke test, NOT a race witness: worker start-up spaces the 4 claims far
        // apart, so a non-atomic load-then-store claim passes it too (reviewer, 2026-12-15). It checks
        // that a worker-held claim blocks the others; the contended witness is draft4-race.mjs.
        for (let round = 0; round < 6; round++) {
            const fresh = new SharedArrayBuffer(4096);
            const rs = await Promise.all([0, 1, 2, 3].map(() => tryInWorker(modHref, fresh, true)));
            const won = rs.filter((x) => x === "constructed").length;
            const refused = rs.filter((x) => String(x).includes("already owned")).length;
            if (won !== 1 || refused !== 3) {
                P.push("smoke round " + round + ": " + won + " won / " + refused + " refused, want 1 / 3: " + rs);
                break;
            }
        }
    }
    return P;
}

// 10. F-13 statsInto: cross-realm typed arrays accepted; fakes, wrong kinds, liars and detached refused.
async function statsSuite(M) {
    const P = [];
    const t = new M.TlsfDraft4(4096);
    t.alloc(100);
    t.alloc(300);
    const local = t.statsInto(new Float64Array(STAT_LEN));
    for (const kind of ["Int32Array", "Float64Array"]) {
        const x = vm.runInNewContext("new " + kind + "(" + STAT_LEN + ")");
        try {
            t.statsInto(x);
            for (let i = 0; i < STAT_LEN; i++) {
                if (x[i] !== local[i]) { P.push("cross-realm " + kind + " differs at " + i); break; }
            }
        } catch (e) { P.push("cross-realm " + kind + " refused: " + own(e).message); }
    }
    const refused = [
        ["cross-realm Uint32Array", () => vm.runInNewContext("new Uint32Array(11)"), TypeError],
        ["cross-realm plain array", () => vm.runInNewContext("new Array(11).fill(0)"), TypeError],
        ["fake toStringTag object", () => ({ [Symbol.toStringTag]: "Int32Array", length: 11 }), TypeError],
        ["subclass lying about length", () => {
            class Liar extends Float64Array { get length() { return 99; } }
            return new Liar(3);
        }, RangeError],
        ["detached Float64Array", () => {
            const b = new ArrayBuffer(8 * STAT_LEN);
            const f = new Float64Array(b);
            structuredClone(b, { transfer: [b] });
            return f;
        }, RangeError],
    ];
    for (const [label, make, Err] of refused) {
        const out = make();
        if (!threwType(() => t.statsInto(out), Err)) P.push("statsInto(" + label + ") did not throw " + Err.name);
    }
    return P;
}

// 11. F-14 literal sync: every hand-copied cap literal agrees with the exported cap, by behaviour.
async function capsSuite(M) {
    const P = [];
    const MP = M.MAX_PAYLOAD;
    const MA = M.MAX_ALIGN;
    if (MP !== (1 << 30) - 12) P.push("MAX_PAYLOAD is " + MP + ", want 2^30 - 12");
    if (MA !== 1 << 29) P.push("MAX_ALIGN is " + MA + ", want 2^29");
    const t = new M.TlsfDraft4(4096);
    const p = t.alloc(64);
    stampRange(t.u8, p, 64, 99);
    const atCap = [
        ["alloc(MAX_PAYLOAD)", () => t.alloc(MP)],
        ["allocAligned(MAX_PAYLOAD, 16)", () => t.allocAligned(MP, 16)],
        ["allocAligned(MAX_PAYLOAD, 4)", () => t.allocAligned(MP, 4)],
        ["realloc(p, MAX_PAYLOAD)", () => t.realloc(p, MP)],
        ["allocAligned(16, MAX_ALIGN)", () => t.allocAligned(16, MA)],
    ];
    for (const [label, fn] of atCap) {
        let r;
        try { r = fn(); } catch (e) { P.push(label + " threw: " + own(e).message); continue; }
        if (r !== -1) P.push(label + " returned " + r + ", want -1 on a 4 KiB heap");
    }
    const overCap = [
        ["alloc(MAX_PAYLOAD + 1)", () => t.alloc(MP + 1), "alloc"],
        ["allocAligned(MAX_PAYLOAD + 1, 16)", () => t.allocAligned(MP + 1, 16), "allocAligned"],
        ["allocAligned(MAX_PAYLOAD + 1, 4)", () => t.allocAligned(MP + 1, 4), "allocAligned"],
        ["allocAligned(0, 4)", () => t.allocAligned(0, 4), "allocAligned"],
        ["realloc(p, MAX_PAYLOAD + 1)", () => t.realloc(p, MP + 1), "realloc"],
        ["allocAligned(16, 2 * MAX_ALIGN)", () => t.allocAligned(16, 2 * MA), "align"],
    ];
    for (const [label, fn, word] of overCap) {
        if (!threwType(fn, RangeError)) { P.push(label + " did not throw RangeError"); continue; }
        const m = errMsg(fn);
        if (!m.includes(word + " ")) P.push(label + " error does not name '" + word + "': " + m);
    }
    try {
        if (t.usableSize(p) < 64) P.push("p damaged by cap calls");
        verifyRange(t.u8, p, 64, 99, "caps suite payload");
        t._walk();
    } catch (e) { P.push("caps suite left a broken heap: " + own(e).message); }
    return P;
}

// 12. F-12 zero-GC gate (DETERMINISTIC tier: a GC COUNT, not a timing). A child process runs a
// steady mix with a pinned 1 MiB new space and counts --trace-gc lines inside a measured window
// after warm-up. Main heap, per step: one of allocAligned / free+alloc / realloc, then usableSize.
// statsInto runs every 8th step, cycling same- and cross-realm Float64Array/Int32Array (one site).
// The main heap is never tight, so the paths listed here are forced EVERY step on side heaps (F-18),
// with a result check. NOT covered: the `size < 16` clamps and the aligned fallback with gap 0.
// Where two exits both return -1 the result cannot tell them apart; there the exit's own mutant
// below proves that it ran.
//   tf (full):  alloc, allocAligned (align <= 8 and above) and realloc failing, in range and over the
//               arena; statsInto with no free block.
//   ta:         allocAligned's largest-head fallback, succeeding and failing.
//   ts, tn:     realloc sliding into its free previous neighbor; ts split / absorb, tn with next free.
//   tm:         realloc moving to a fresh block, finding none, then growing in place (split, absorb)
//               and shrinking in place (tiny, split, split next to a free block).
// So each gated path runs >= 1.25 x 10^5 times in the window (the fewest: statsInto on one of its two
// array kinds); one small object per call is >= ~2 MiB, more than the 1 MiB new space can hold
// without a scavenge. Each single array gets only 62,500 main-heap statsInto calls (~1 MiB at 16 B per
// call), so that estimate does not cover it: the statsInto-xrealm-* mutants prove the cross-realm ones.
// Each mutant below adds one allocation at one place and must show a GC.
const GC_FLAGS = [
    "--trace-gc",
    "--min-semi-space-size=1",
    "--max-semi-space-size=1",
    "--no-allocation-site-pretenuring",
    "--no-concurrent-recompilation",
];
function gcChildSource(modPath) {
    return (
        "import { writeSync } from \"node:fs\";\n" +
        "import vm from \"node:vm\";\n" +
        "import { TlsfDraft4, STAT_LEN } from " + JSON.stringify(modPath) + ";\n" +
        "for (const f of " + JSON.stringify(GC_FLAGS) + ") {\n" +
        "  if (!process.execArgv.includes(f)) { writeSync(1, 'GC_FLAGS_MISSING ' + f + '\\n'); process.exit(3); }\n" +
        "}\n" +
        "const t = new TlsfDraft4(1 << 20);\n" +
        "const ring = new Int32Array(64), sizes = new Int32Array(1024);\n" +
        "const aligns = new Int32Array([16, 32, 64, 256]);\n" +
        "const outF = new Float64Array(STAT_LEN), outI = new Int32Array(STAT_LEN);\n" +
        "const xOutF = vm.runInNewContext('new Float64Array(' + STAT_LEN + ')');\n" +
        "const xOutI = vm.runInNewContext('new Int32Array(' + STAT_LEN + ')');\n" +
        "const outs = [outF, outI, xOutF, xOutI];\n" +
        "for (let i = 0; i < 1024; i++) sizes[i] = 16 + (Math.imul(i, 2654435761) >>> 0) % 2000;\n" +
        "for (let i = 0; i < 64; i++) ring[i] = t.alloc(sizes[i]);\n" +
        "const tf = new TlsfDraft4(1024); tf.alloc(tf.maxPayload);\n" +
        "const ta = new TlsfDraft4(1024);\n" +
        // ts: [208 B][72 B][pin to the end]. Free the first, then grow the second past 208 B: only the
        // two blocks together (280 B) fit, so it must slide to 8 (256 B splits, 272 B absorbs the rest).
        "const ts = new TlsfDraft4(1024);\n" +
        "{ const x = ts.alloc(200), y = ts.alloc(64); ts.alloc(ts.maxPayload - 280); ts.free(x); ts.free(y); }\n" +
        // tn: [208 B][72 B][72 B][pin to the end]. Free the first and third: 304 B needs all three.
        "const tn = new TlsfDraft4(1024);\n" +
        "{ const x = tn.alloc(200), y = tn.alloc(64), z = tn.alloc(64); tn.alloc(tn.maxPayload - 352);\n" +
        "  tn.free(x); tn.free(y); tn.free(z); }\n" +
        // tm: [72 B hole][pin 72 B][free tail]. Growing the block in the hole must move past the pin.
        "const tm = new TlsfDraft4(1024);\n" +
        "{ const x = tm.alloc(64); tm.alloc(64); tm.free(x); }\n" +
        "function step(i) {\n" +
        "  const k = i & 63, r = i & 7;\n" +
        "  if (r === 0) { const q = t.realloc(ring[k], sizes[(i >>> 3) & 1023]); if (q !== -1) ring[k] = q; }\n" +
        "  else if (r === 1) { t.free(ring[k]); ring[k] = t.allocAligned(sizes[i & 1023], aligns[i & 3]); }\n" +
        "  else { t.free(ring[k]); ring[k] = t.alloc(sizes[i & 1023]); }\n" +
        "  if (ring[k] === -1) throw new Error('gc lane heap exhausted (test bug)');\n" +
        "  if (t.usableSize(ring[k]) < 16) throw new Error('usableSize < 16 (test bug)');\n" +
        "  if (tf.alloc(64) !== -1) throw new Error('side heap not full (test bug)');\n" +
        "  const fb = ta.allocAligned(764, 256);\n" +
        "  if (fb !== 256) throw new Error('aligned fallback not taken (test bug)');\n" +
        "  ta.free(fb);\n" +
        "  if (ta.allocAligned(765, 256) !== -1) throw new Error('aligned failure not taken (test bug)');\n" +
        "  if (tf.allocAligned(64, 8) !== -1) throw new Error('align 8 failure not taken (test bug)');\n" +
        "  if (tf.allocAligned(64, 16) !== -1 || tf.alloc(2000) !== -1 || tf.alloc(tf.maxPayload) !== -1) {\n" +
        "    throw new Error('full-heap failure not taken (test bug)');\n" +
        "  }\n" +
        "  if (tf.realloc(8, 2000) !== -1) throw new Error('realloc over arena not taken (test bug)');\n" +
        "  const sx = ts.alloc(200), sy = ts.alloc(64); ts.free(sx);\n" +
        "  const sz = ts.realloc(sy, (i & 1) === 0 ? 248 : 264);\n" +
        "  if (sy !== 216 || sz !== 8) throw new Error('slide not taken (test bug)');\n" +
        "  ts.free(sz);\n" +
        "  const nx = tn.alloc(200), ny = tn.alloc(64), nz = tn.alloc(64); tn.free(nx); tn.free(nz);\n" +
        "  const nr = tn.realloc(ny, 300);\n" +
        "  if (ny !== 216 || nr !== 8) throw new Error('slide with next not taken (test bug)');\n" +
        "  tn.free(nr);\n" +
        "  const mx = tm.alloc(64), my = tm.realloc(mx, 400);\n" +
        "  if (mx !== 8 || my !== 152) throw new Error('fresh move not taken (test bug)');\n" +
        "  if (tm.realloc(my, 900) !== -1) throw new Error('realloc failure not taken (test bug)');\n" +
        "  if (tm.realloc(my, 500) !== my || tm.realloc(my, 400) !== my || tm.realloc(my, 860) !== my ||\n" +
        "      tm.realloc(my, 859) !== my || tm.realloc(my, 400) !== my) throw new Error('realloc in place " +
            "not taken (test bug)');\n" +
        "  tm.free(my);\n" +
        "  if ((i & 7) === 0) tf.statsInto(outF);\n" +
        "  if ((i & 7) === 0) t.statsInto(outs[(i >>> 3) & 3]);\n" +
        "}\n" +
        "for (let i = 0; i < 300000; i++) step(i);\n" +
        "writeSync(1, 'GC_WINDOW_START\\n');\n" +
        "for (let i = 0; i < 2000000; i++) step(i);\n" +
        "writeSync(1, 'GC_WINDOW_END ' + outF[6] + ' ' + outI[6] + ' ' + xOutF[6] + ' ' + xOutI[6] + '\\n');\n"
    );
}
function gcCount(modPath) {
    const txt = execFileSync(
        process.execPath,
        [...GC_FLAGS, "--input-type=module", "-e", gcChildSource(modPath)],
        { encoding: "utf8", maxBuffer: 64 * 1024 * 1024, timeout: 180000 }
    );
    const s = txt.indexOf("GC_WINDOW_START");
    const e = txt.indexOf("GC_WINDOW_END");
    if (s < 0 || e < 0) return { n: -1, txt };
    const win = txt.slice(s, e).split("\n").filter((l) => / ms: /.test(l));
    return { n: win.length, txt };
}

{
    const realHref = pathToFileURL(MOD_PATH).href;
    const suites = [
        ["9 F-10 ownership", (M, h) => ownershipSuite(M, h)],
        ["10 F-13 statsInto", (M) => statsSuite(M)],
        ["11 F-14 caps", (M) => capsSuite(M)],
    ];
    const real = await import(realHref);
    for (const [label, run] of suites) {
        const probs = await run(real, realHref);
        checks++;
        for (const p of probs) fail(label + ": " + p);
    }

    // Mutant teeth for 9 .. 11: each must make its suite report at least one problem.
    const mutants = [
        ["9 F-10 ownership", "no-claim",
            "if (old === OWNER_TAG || Atomics.compareExchange(H, 0, old, OWNER_TAG) !== old) throwOwned();",
            "Atomics.store(H, 0, OWNER_TAG); void old;"],
        ["9 F-10 ownership", "release-keeps-views", "        this.H = EMPTY_I32;\n", ""],
        // Guards conditional clear (preserves non-tag word 0); atomicity is checked structurally above.
        ["9 F-10 ownership", "release-unconditional-zero",
            "if (H.length !== 0) Atomics.compareExchange(H, 0, OWNER_TAG, 0);",
            "if (H.length !== 0) Atomics.store(H, 0, 0);"],
        // A worker that exits silently instead of refusing (reviewer round 2) must not pass.
        ["9 F-10 ownership", "worker-silent-exit",
            "function throwOwned() {\n",
            "function throwOwned() {\n    if (typeof process === \"object\" && globalThis.__tlsfWorker === true) " +
            "process.exit(0);\n"],
        ["9 F-10 ownership", "reset-zeroes-tag",
            "Atomics.store(H, 0, OWNER_TAG);", "Atomics.store(H, 0, 0);"],
        ["9 F-10 ownership", "reset-plain-store",
            "Atomics.store(H, 0, OWNER_TAG);", "H[0] = OWNER_TAG;"],
        ["9 F-10 ownership", "walk-plain-load",
            "const tag = Atomics.load(H, 0);", "const tag = H[0];"],
        ["10 F-13 statsInto", "instanceof-brand",
            "if (tag !== \"Int32Array\" && tag !== \"Float64Array\") throwBadStatsType();",
            "if (!(out instanceof Int32Array || out instanceof Float64Array)) throwBadStatsType();"],
        ["10 F-13 statsInto", "own-length",
            "if (!(getTALen.call(out) >= 11)) throwShortStats();", "if (!(out.length >= 11)) throwShortStats();"],
        ["11 F-14 caps", "realloc-literal-drift", "newSize > 1073741812", "newSize > 1073741811"],
        // draft 2's order: allocAligned delegated to alloc() before validating n (wrong error label).
        ["11 F-14 caps", "allocAligned-delegates-first",
            "    allocAligned(n, align) {\n",
            "    allocAligned(n, align) {\n        if (align === 4) return this.alloc(n);\n"],
    ];
    for (const [label, name, from, to] of mutants) {
        const file = writeMutant(name, from, to);
        if (file === null) continue;
        const run = suites.find((s) => s[0] === label)[1];
        const loaded = await loadMutant(name, file);
        if (loaded === null) continue;
        let probs;
        try {
            probs = await run(loaded.M, loaded.href);
        } catch (e) {
            if (!ownError(e)) {
                fail("mutant " + name + " crashed suite " + label + ": " + (e && e.message));
                continue;
            }
            probs = ["threw " + e.message];
        }
        check(probs.length > 0, "mutant " + name + " survived suite " + label);
    }

    // 12. GC gate on the real module, then on mutants that allocate one object per call of one path.
    const g = gcCount(MOD_PATH);
    check(g.n === 0, "F-12 zero-GC gate: " + g.n + " GC(s) in the measured window (want 0)");
    const gcMutants = [
        ["alloc-allocates",
            "        let size = (n + 11) & -8;\n        if (size < 16) size = 16;\n" +
            "        const li = this._findListFor(size);",
            "        let size = (n + 11) & -8;\n        if (size < 16) size = 16;\n        this._junk = { n };\n" +
            "        const li = this._findListFor(size);"],
        ["usableSize-allocates",
            "        return (H[(p >>> 2) - 1] & -8) - 4;",
            "        this._junk = { p };\n        return (H[(p >>> 2) - 1] & -8) - 4;"],
        ["statsInto-allocates",
            "        out[0]  = this.arenaBytes;",
            "        this._junk = { out };\n        out[0]  = this.arenaBytes;"],
        ["free-allocates", "        live[bw] &= ~bmask;", "        this._junk = { p };\n        live[bw] &= ~bmask;"],
        ["realloc-allocates", "        let reqSize = (newSize + 11) & -8;",
            "        this._junk = { p };\n        let reqSize = (newSize + 11) & -8;"],
        ["allocAligned-allocates", "        const alignMask = align - 1;",
            "        this._junk = { n };\n        const alignMask = align - 1;"],
        ["fail-path-allocates",
            "            this._failCount++;\n            return -1;\n        }\n        const b = this._popHead(li);",
            "            this._junk = { n };\n            this._failCount++;\n            return -1;\n        }\n" +
            "        const b = this._popHead(li);"],
        ["aligned-fallback-allocates", "        const cand = this.heads[li];",
            "        this._junk = { li };\n        const cand = this.heads[li];"],
        ["slide-allocates", "                const oldSlot = p >>> 3;",
            "                this._junk = { p };\n                const oldSlot = p >>> 3;"],
        ["fresh-move-allocates", "        const li = this._findListFor(reqSize);",
            "        this._junk = { p };\n        const li = this._findListFor(reqSize);"],
        // Allocates only when `out` is an Int32Array: invisible to a gate that passes Float64Array only.
        ["statsInto-int32-allocates", "        out[1]  = this.arenaBytes - this._freeBytes;",
            "        if (tag === \"Int32Array\") this._junk = { out };\n" +
            "        out[1]  = this.arenaBytes - this._freeBytes;"],
        // Allocate only when `out` is from another realm: invisible to a gate fed same-realm arrays only.
        ["statsInto-xrealm-f64-allocates", "        out[1]  = this.arenaBytes - this._freeBytes;",
            "        if (tag === \"Float64Array\" && !(out instanceof Float64Array)) this._junk = { out };\n" +
            "        out[1]  = this.arenaBytes - this._freeBytes;"],
        ["statsInto-xrealm-i32-allocates", "        out[1]  = this.arenaBytes - this._freeBytes;",
            "        if (tag === \"Int32Array\" && !(out instanceof Int32Array)) this._junk = { out };\n" +
            "        out[1]  = this.arenaBytes - this._freeBytes;"],
        ["stats-full-heap-allocates", "        if (flb !== 0) {",
            "        if (flb === 0) this._junk = { out };\n        if (flb !== 0) {"],
        ["aligned-fail-allocates", "            if (li < 0) {\n                this._failCount++;",
            "            if (li < 0) {\n                this._junk = { n };\n                this._failCount++;"],
        ["align-8-allocates", "        if (align <= 8) return this.alloc(n);",
            "        if (align <= 8) { this._junk = { n }; return this.alloc(n); }"],
        ["realloc-over-arena-allocates", "        if (reqSize > this.arenaBytes) {",
            "        if (reqSize > this.arenaBytes) {\n            this._junk = { p };"],
        ["realloc-no-fit-allocates",
            "        const li = this._findListFor(reqSize);\n        if (li < 0) {",
            "        const li = this._findListFor(reqSize);\n        if (li < 0) {\n            this._junk = { p };"],
        ["tiny-shrink-allocates", "            if (split < 16) {\n                this._reallocInPlace++;",
            "            if (split < 16) {\n                this._junk = { p };\n                " +
                "this._reallocInPlace++;"],
        ["shrink-next-free-allocates", "                split += ns;",
            "                this._junk = { p };\n                split += ns;"],
        ["grow-allocates", "            if (split < 16) {\n                H[b] = combined",
            "            this._junk = { p };\n            if (split < 16) {\n                H[b] = combined"],
        ["grow-absorb-allocates", "                H[b] = combined | prevFlag;",
            "                this._junk = { p };\n                H[b] = combined | prevFlag;"],
        ["slide-absorb-allocates", "                    H[pv] = combined;",
            "                    this._junk = { p };\n                    H[pv] = combined;"],
        ["slide-next-allocates", "                if (ns !== 0) this._remove(n, ns);",
            "                if (ns !== 0) { this._junk = { p }; this._remove(n, ns); }"],
        ["fallback-no-free-allocates", "        if (this.flBitmap === 0) return -1;",
            "        if (this.flBitmap === 0) { this._junk = { size }; return -1; }"],
        ["search-over-arena-allocates", "        if (size > this.arenaBytes) return -1;",
            "        if (size > this.arenaBytes) { this._junk = { size }; return -1; }"],
        ["past-last-row-allocates", "        if (fl >= this.flCount) return -1;",
            "        if (fl >= this.flCount) { this._junk = { fl }; return -1; }"],
        // Surviving objects in warm-up get pretenured to old space if --no-allocation-site-pretenuring is absent.
        ["pretenured-allocates", "        if (flb !== 0) {",
            "        if (flb === 0) { if (!this._pr) { this._pr = new Array(32768); this._pi = 0; } " +
            "this._pr[this._pi++ & 32767] = { a: flb, b: 1, c: 2, d: 3 }; }\n        if (flb !== 0) {"],
    ];
    const gmCounts = [];
    for (const [name, from, to] of gcMutants) {
        const file = writeMutant(name, from, to);
        if (file === null) continue;
        const gmc = gcCount(file);
        check(gmc.n > 0, "F-12 GC gate teeth: mutant " + name + " showed " + gmc.n + " GC(s), want > 0");
        gmCounts.push(name + "=" + gmc.n);
    }
    console.log("F-12 zero-GC gate: real=" + g.n + " GC(s); mutants " + gmCounts.join(", ") +
        " (2e6 steps after 3e5 warm-up, 1 MiB semi-space)");
}

console.log(
    "fuzz (" + SEEDS.length + " seed(s)): ops=" + totalFuzzOps +
    ", allocs=" + totalAllocs +
    ", frees=" + totalFrees +
    ", fails=" + totalFails +
    ", exactHits=" + totalExactHits +
    ", reallocInPlace=" + totalReallocInPlace +
    ", checks=" + checks
);
console.log(fails ? "draft4-check: " + fails + " FAILED" : "draft4-check: ok");
process.exitCode = fails ? 1 : 0;
