// draft2-check.mjs -- independent overlap oracle + door tests + F-4 O(1) bytecode gate +
// mutant teeth + F-3/F-8/F-9 deterministic probes for Tlsf.draft2.js
// Usage: node draft2-check.mjs [seed]   (or TLSF_SEED=<n> node draft2-check.mjs)
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import {
    TlsfDraft2,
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
} from "./Tlsf.draft2.js";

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
const fail = (m) => { fails++; if (fails <= 20) console.log("FAIL: " + m); };
const check = (cond, msg) => { checks++; if (!cond) fail(msg); };
const mustThrow = (fn, msg, ErrType) => {
    checks++;
    try {
        fn();
        fail(msg + " (did not throw)");
    } catch (e) {
        if (ErrType && !(e instanceof ErrType)) {
            fail(msg + " (expected " + ErrType.name + ", got " + (e && e.constructor ? e.constructor.name : typeof e) + ")");
        }
    }
};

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
// 1. Constructor, buffer brand-checks (cross-realm, resizable, growable, detached) & F-1/R-10
// ---------------------------------------------------------------------------------------------
{
    for (const badSize of [0, -8, -0, 8, 16, 20, 25, 30, 100, 24.5, NaN, Infinity, -Infinity, (1 << 30) + 8]) {
        mustThrow(() => new TlsfDraft2(badSize), "ctor bad size " + String(badSize), RangeError);
    }
    for (const badType of [null, undefined, "256", true, {}, [], 256n, new Uint8Array(256), { byteLength: 256, [Symbol.toStringTag]: "ArrayBuffer" }]) {
        mustThrow(() => new TlsfDraft2(badType), "ctor bad type " + String(badType), TypeError);
    }

    // External ArrayBuffer: bad lengths, resizable, detached, and cross-realm.
    mustThrow(() => new TlsfDraft2(new ArrayBuffer(16)), "ctor small ArrayBuffer", RangeError);
    mustThrow(() => new TlsfDraft2(new ArrayBuffer(28)), "ctor unaligned ArrayBuffer", RangeError);
    const resAb = new ArrayBuffer(256, { maxByteLength: 1024 });
    mustThrow(() => new TlsfDraft2(resAb), "ctor resizable ArrayBuffer must throw", TypeError);

    const detAb = new ArrayBuffer(256);
    structuredClone(detAb, { transfer: [detAb] });
    mustThrow(() => new TlsfDraft2(detAb), "ctor detached ArrayBuffer must throw", RangeError);

    const ext = new ArrayBuffer(2048);
    const tExt = new TlsfDraft2(ext);
    check(tExt.buffer === ext, "external ArrayBuffer not adopted");
    tExt._walk();

    // Cross-realm ArrayBuffer via vm.
    const xAb = vm.runInNewContext("new ArrayBuffer(1024)");
    const tX = new TlsfDraft2(xAb);
    check(tX.buffer === xAb, "cross-realm ArrayBuffer not adopted");
    const xp = tX.alloc(500);
    check(xp === 8, "cross-realm alloc failed");
    tX.free(xp);
    tX._walk();

    // SharedArrayBuffer: fixed accepted, growable refused, full lifecycle verified.
    if (typeof SharedArrayBuffer === "function") {
        mustThrow(() => new TlsfDraft2(new SharedArrayBuffer(16)), "ctor small SAB", RangeError);
        mustThrow(() => new TlsfDraft2(new SharedArrayBuffer(28)), "ctor unaligned SAB", RangeError);
        const growSab = new SharedArrayBuffer(256, { maxByteLength: 1024 });
        mustThrow(() => new TlsfDraft2(growSab), "ctor growable SAB must throw", TypeError);

        const sab = new SharedArrayBuffer(4096);
        const tSab = new TlsfDraft2(sab);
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
        const t = new TlsfDraft2(heapBytes);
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
    const t1G = new TlsfDraft2(1 << 30);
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
{
    const t = new TlsfDraft2(4096);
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

    for (const badP of [-8, -0, 0, 4, p + 4, 4088, 4096, 8192, 8.5, NaN, Infinity, -Infinity, null, undefined, "8", 8n, poison]) {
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
    check(stats[STAT_ALLOC_COUNT] === 0 && stats[STAT_FREE_COUNT] === 0 && stats[STAT_FAIL_COUNT] === 0, "reset zeroed stats");

    // statsInto container type and length validation.
    for (const badOut of [null, undefined, [], new Uint8Array(20), new Float32Array(20), new BigInt64Array(20), { length: 20 }, "01234567890"]) {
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
    const tDet = new TlsfDraft2(abDet);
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
    const t31 = new TlsfDraft2(2048);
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
{
    const t = new TlsfDraft2(65536);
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
    const tG = new TlsfDraft2(1024);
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
    const tSmall = new TlsfDraft2(1024);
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
{
    const t = new TlsfDraft2(4096);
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

for (const seedVal of SEEDS) {
    const rnd = makeRng(seedVal);
    const BYTES = 1 << 20;
    const t = new TlsfDraft2(BYTES);
    const u8 = t.u8;
    const live = []; // { p, n, usable, stamp }
    const stats = new Float64Array(STAT_LEN);
    const ROUNDS = SEEDS.length === 1 ? 200000 : 60000;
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
                if (t.usableSize(entry.p) !== entry.usable) fail("seed " + seedVal + ": realloc OOM changed usableSize");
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
        totalFuzzOps++;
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
                fail("seed " + seedVal + ": " + e.message);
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
    const modPath = fileURLToPath(new URL("./Tlsf.draft2.js", import.meta.url));
    const hotFns = [
        "alloc", "allocAligned", "free", "realloc", "usableSize", "statsInto",
        "_findListFor", "_findList", "_popHead", "_insert", "_remove",
        "_finishAlloc", "_findAlignedFallback", "_reallocMove", "mapClass",
    ];
    const probeCode =
        "import { TlsfDraft2, STAT_LEN } from " + JSON.stringify(modPath) + ";\n" +
        "function loopControl(n) { let s = 0; for (let i = 0; i < n; i++) s += i; return s; }\n" +
        "const t = new TlsfDraft2(4096); const out = new Float64Array(STAT_LEN);\n" +
        "const a = t.alloc(64); const b = t.allocAligned(64, 256); const c = t.realloc(a, 500);\n" +
        "t.usableSize(b); t.statsInto(out); t.free(b); t.free(c);\n" +
        "const ts = new TlsfDraft2(1024); const fb = ts.allocAligned(764, 256); ts.free(fb);\n" +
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
// 7. Mutant teeth self-check (7 hand mutants, ROADMAP sections 3 & 8; each must be killed)
// ---------------------------------------------------------------------------------------------
{
    // Mutant 1 (F-1): disable exact-head probe -> must fail fresh 1000 B heap door test.
    class NoExactProbe extends TlsfDraft2 {
        _findListFor(size) {
            if (size > this.arenaBytes) return -1;
            const next = classOf(size) + (size < 256 ? 0 : 1);
            return this._findList(next >>> 5, next);
        }
    }
    const m1 = new NoExactProbe(1000);
    check(m1.alloc(m1.maxPayload) === -1, "Mutant 1 (no F-1 probe) must fail fresh 1000 B heap");

    // Mutant 2 (R-6): skip liveBitmap check -> forged interior header would NOT throw on free.
    class NoLiveBitmap extends TlsfDraft2 {
        free(p) {
            const H = this.H;
            const b = (p >>> 2) - 1;
            if ((H[b] & 1) !== 0) throw new Error("double free");
            H[b] |= 1;
        }
    }
    const m2 = new NoLiveBitmap(4096);
    const m2p = m2.alloc(128);
    m2.H[((m2p + 16) >>> 2) - 1] = 32;
    let m2Threw = false;
    try { m2.free(m2p + 16); } catch { m2Threw = true; }
    check(!m2Threw, "Mutant 2 (no R-6 bitmap) must silently accept forged header");

    // Mutant 3: skip next-block merge (keeps prev-merge) -> _walk() must catch adjacent free blocks.
    class NoNextMerge extends TlsfDraft2 {
        free(p) {
            const slot = p >>> 3;
            this.liveBitmap[slot >>> 5] &= ~(1 << slot);
            this._liveBlocks--;
            this._freeCount++;
            const H = this.H;
            let b = (p >>> 2) - 1;
            const hdr = H[b];
            let size = hdr & -8;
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
    }
    const m3 = new NoNextMerge(4096);
    const m3a = m3.alloc(64);
    m3.free(m3a); // adjacent to remaining tail free block!
    mustThrow(() => m3._walk(), "Mutant 3 (no next merge) must be caught by _walk()", Error);

    // Mutant 4: skip prev-block merge (keeps next-merge) -> _walk() must catch adjacent free blocks.
    class NoPrevMerge extends TlsfDraft2 {
        free(p) {
            const slot = p >>> 3;
            this.liveBitmap[slot >>> 5] &= ~(1 << slot);
            this._liveBlocks--;
            this._freeCount++;
            const H = this.H;
            const b = (p >>> 2) - 1;
            let size = H[b] & -8;
            const n = b + (size >>> 2);
            const nhdr = H[n];
            if ((nhdr & 1) !== 0) {
                const ns = nhdr & -8;
                this._remove(n, ns);
                size += ns;
            }
            H[b] = size | 1;
            const after = b + (size >>> 2);
            H[after - 1] = b;
            H[after] |= 2;
            this._insert(b, size);
        }
    }
    const m4 = new NoPrevMerge(4096);
    const m4a = m4.alloc(64);
    const m4b = m4.alloc(64);
    const m4c = m4.alloc(64);
    m4.free(m4a);
    m4.free(m4b); // m4c is used so next-merge doesn't fire; missing prev-merge leaves m4a + m4b adjacent!
    mustThrow(() => m4._walk(), "Mutant 4 (no prev merge) must be caught by _walk()", Error);
    void m4c;

    // Mutant 5: stale flBitmap on last block removal -> _walk() must catch bitmap mismatch.
    const m5 = new TlsfDraft2(4096);
    const m5a = m5.alloc(m5.maxPayload);
    m5.flBitmap |= 1;
    mustThrow(() => m5._walk(), "Mutant 5 (stale flBitmap) must be caught by _walk()", Error);
    void m5a;

    // Mutant 6: split threshold 8 instead of 16 -> _walk() must catch bad size 8.
    class SplitAt8 extends TlsfDraft2 {
        _finishAlloc(b, bsize, size, prevFlag) {
            const H = this.H;
            const rest = bsize - size;
            const after = b + (bsize >>> 2);
            if (rest >= 8) {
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
    }
    const m6 = new SplitAt8(40); // arena 32 B; alloc(20) -> size 24 -> rest = 8!
    m6.alloc(20);
    mustThrow(() => m6._walk(), "Mutant 6 (split threshold 8) must be caught by _walk()", Error);

    // Mutant 7: no round-up in alloc -> usableSize < n.
    class NoRoundUp extends TlsfDraft2 {
        alloc(n) {
            const size = Math.max(16, n & -8);
            const li = this._findListFor(size);
            if (li < 0) return -1;
            const b = this._popHead(li);
            return this._finishAlloc(b, this.H[b] & -8, size, 0);
        }
    }
    const m7 = new NoRoundUp(4096);
    const m7p = m7.alloc(29);
    check(m7.usableSize(m7p) < 29, "Mutant 7 (no round-up) must violate usableSize >= n");
}

// ---------------------------------------------------------------------------------------------
// 8. F-8 Robson witness + F-3 structured fragmentation traces (Phase, Mesh churn, Message burst)
// ---------------------------------------------------------------------------------------------
{
    // F-8 witness: no non-moving allocator can guarantee success whenever freeBytes >= n.
    // 72 B heap -> arena 64 B (four 16 B blocks). Free blocks 0 and 2 -> 32 B free, largest hole 16 B.
    // Requesting 20 B (block 24 B <= 32 B freeBytes) legitimately returns -1!
    const tRob = new TlsfDraft2(72);
    const r0 = tRob.alloc(12), r1 = tRob.alloc(12), r2 = tRob.alloc(12), r3 = tRob.alloc(12);
    tRob.free(r0);
    tRob.free(r2);
    const stRob = tRob.statsInto(new Float64Array(STAT_LEN));
    check(stRob[STAT_FREE_BYTES] === 32 && tRob.alloc(20) === -1, "F-8 Robson witness");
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
        const tp = new TlsfDraft2(HBYTES);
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
        const tp = new TlsfDraft2(HBYTES);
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
        const tp = new TlsfDraft2(HBYTES);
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
        check(meanU >= minExpectedUtil, "F-3 " + label + " mean util " + (meanU * 100).toFixed(2) + "% < " + (minExpectedUtil * 100) + "%");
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

console.log(
    "fuzz (" + SEEDS.length + " seed(s)): ops=" + totalFuzzOps +
    ", allocs=" + totalAllocs +
    ", frees=" + totalFrees +
    ", fails=" + totalFails +
    ", exactHits=" + totalExactHits +
    ", reallocInPlace=" + totalReallocInPlace +
    ", checks=" + checks
);
console.log(fails ? "draft2-check: " + fails + " FAILED" : "draft2-check: ok");
process.exitCode = fails ? 1 : 0;
