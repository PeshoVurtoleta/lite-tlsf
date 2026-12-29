// One lane of the stack-limit test. test/interrupt.test.mjs starts it:
// node [tier flags] --allow-natives-syntax stack-child.mjs <absolute path of a build> <cold|warm|lazy> <mode>
// mode: cut; control = the call is not cut at all; torn = only reset(), at maxBlocks 20000, see TORN.
// Every round: a fresh instance, 40 blocks, then ONE call made again and again from the deepest frame outwards, so that
// the stack ends at a different place inside the call each time, until it returns or has changed something.
// Then the shadow model takes over.
// MIT (c) Zahary Shinikchiev <shinikchiev@yahoo.com>
import { realpathSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { DEAD, rng } from "./walk.mjs";
import { INTERNALS, OVERFLOW, afterCutReset, changedSince, follow, snapshot, stamp } from "./cut-model.mjs";

const [build, tier, mode] = process.argv.slice(2);
if (!["cold", "warm", "lazy"].includes(tier) || !["cut", "control", "torn"].includes(mode)) {
    throw new Error("usage: see above");
}
const URL0 = pathToFileURL(realpathSync(build)).href;
let T = (await import(URL0)).RangeAllocator, seq = 0;
// Is f in the tier this lane is for? cold and lazy lanes are about the way there, so nothing is asked of them.
// Official builds of Node 22 know --maglev, but are built without it: there the lane runs in Sparkplug, and says so.
const flags = process.execArgv, off = (x) => flags.includes("--no-" + x);
const MID = process.config.variables.v8_enable_maglev === 0 ? "Sparkplug" : "Maglev";
const WANT = off("sparkplug") ? "Ignition" : tier !== "warm" ? "" : off("turbofan") ? MID : "Turbofan";
const inTier = WANT === "" ? () => false : new Function("f", "return %ActiveTierIs" + WANT + "(f)");
const COMPILE = { Turbofan: "OptimizeFunctionOnNextCall", Maglev: "OptimizeMaglevOnNextCall",
    Sparkplug: "CompileBaseline" }[WANT];
const native = (name) => name === undefined ? null : new Function("f", "return %" + name + "(f)");
const prepare = native("PrepareFunctionForOptimization"), optimize = native(COMPILE);
// The arrow around the call must stay a frame of its own: inlined together with a small method there is no place left
// in the method where the stack could end. The same for dive() below: optimized code makes sure of more stack than its
// own frame needs, and a small method would always find room in that.
const keepApart = native("NeverOptimizeFunction");
// An overflow counts as a cut of the method only if it happened in the module, not in the arrow around the call. The
// text of `stack` is made on first use, so the errors are kept and read later, far from the limit.
Error.stackTraceLimit = 1;
const caught = new Array(64).fill(null);
const inModule = (e) => String(e.stack).split("\n").some((l) => /^\s+at /.test(l) && l.includes(URL0));
/** Code of the lane's tier for f, trained on instances of its own: the warm-up can leave a rarer method without it. */
function heat(f, use) { for (let k = 0; k < 3 && !inTier(f); k++) { prepare(f); use(); optimize(f); use(); } }

// Of a small instance hardly any overflow ends inside reset(). Of one this large, nearly all of them do in Ignition
// code, in its first loop (Node 22, 24 and 26); why the size matters is not known.
const TORN = mode === "torn";
const SIZES = TORN ? [20000] : [41, 63, 299]; // maxBlocks: one spare block, some, many
const MAX_TORN = 8; // so many torn rounds are judged, more than a second each; the lane then ends
const PHASES = 50, BLOCKS = 40, K = 5, B = 60, LONG = 4096, FULL = BLOCKS * B;
// name, method, length, blocks freed before (in this order), the call, kind, wanted size, wanted alignment, odd sizes,
// and whether the node of the last freed block is worn out: then an exact fit has to take another one
const SHAPES = [
    ["alloc-tail", "alloc", LONG, [], (t) => t.alloc(100), "new", 100, 1],
    ["alloc-exact", "alloc", LONG, [10, 20, 30], (t) => t.alloc(60), "new", 60, 1],
    ["alloc-split", "alloc", LONG, [10, 11, 20, 21, 30, 31], (t) => t.alloc(40), "new", 40, 1],
    // 120 and 121 share a class, 120 stands in front, no class above has a block: only the walk finds 121
    ["alloc-walk", "alloc", FULL + 121, [20, 10], (t) => t.alloc(121), "new", 121, 1, { 10: 120, 20: 121 }],
    ["alloc-worn", "alloc", LONG, [20], (t) => t.alloc(60), "new", 60, 1, {}, true],
    ["aligned-gap-rest", "allocAligned", LONG, [], (t) => t.allocAligned(100, 256), "new", 100, 256],
    ["aligned-gap-fit", "allocAligned", FULL, [20], (t) => t.allocAligned(56, 7), "new", 56, 7],
    ["aligned-rest", "allocAligned", LONG, [], (t) => t.allocAligned(100, 1), "new", 100, 1],
    ["aligned-exact", "allocAligned", LONG, [10, 20, 30], (t) => t.allocAligned(60, 1), "new", 60, 1],
    ["aligned-worn", "allocAligned", LONG, [20], (t) => t.allocAligned(60, 1), "new", 60, 1, {}, true],
    ["free-none", "free", LONG, [], (t, h) => t.free(h), "free"],
    ["free-next", "free", LONG, [K + 1], (t, h) => t.free(h), "free"],
    ["free-prev", "free", LONG, [K - 1], (t, h) => t.free(h), "free"],
    ["free-both", "free", LONG, [K - 1, K + 1], (t, h) => t.free(h), "free"],
    ["grow-last-free", "grow", LONG, [], (t) => t.grow(LONG + 300), "grow"],
    ["grow-last-live", "grow", FULL, [], (t) => t.grow(FULL + 300), "grow"],
    ["reset", "reset", LONG, [3, 7, 8], (t) => t.reset(), "reset"],
    ["offsetOf", "offsetOf", LONG, [3], (t, h) => t.offsetOf(h), "read", K * B],
    ["sizeOf", "sizeOf", LONG, [3], (t, h) => t.sizeOf(h), "read", B],
    ["isLive", "isLive", LONG, [3], (t, h) => t.isLive(h), "read", true],
];

if (tier === "warm") for (const maxBlocks of [2047, 700]) {
    let len = 1 << 17;
    const t = new T(len, maxBlocks), r = rng(5), L = [];
    for (let i = 0; i < 400000; i++) {
        const w = r();
        if (w < 0.36) { const p = t.alloc(1 + (r() * 900 | 0)); if (p > 0) L.push(p); }
        else if (w < 0.49) { const p = t.allocAligned(1 + (r() * 300 | 0), 1 + (r() * 60 | 0)); if (p > 0) L.push(p); }
        else if (w < 0.50) t.grow(++len);
        else if (L.length > 0) {
            const j = r() * L.length | 0;
            if (!t.isLive(L[j]) || t.offsetOf(L[j]) + t.sizeOf(L[j]) > len) throw new Error("warm-up: bad block");
            t.free(L[j]); L[j] = L[L.length - 1]; L.pop();
        }
    }
    for (let i = 0; i < 200; i++) t.reset();
}

/** Wears out the node of the free range that begins at p: a real one lasts for a million blocks or more. */
function wearOut(t, p) {
    let n = t._next[0];
    while (t._off[n] !== p) n = t._next[n];
    if (n === 0 || t._tag[n] >= 0) throw new Error("layout: no free range at " + p);
    t._tag[n] = DEAD;
    t._maxBlocks -= ++t._worn & 1;
}

/** Runs f with the stack moved by k numbers. In small steps: a small method leaves only a few places to hit. */
function shifted(k, f) { let r = 0; (function () { r = f(); }).apply(null, new Array(k).fill(0)); return r; }

/** After a cut reset() every method that changes the instance must throw and change nothing. */
function torn(t, tgt, p, S) {
    if (INTERNALS.freeLists(t) === null) { // calling alloc might not return
        S.notRefused++; S.eg ||= "after a cut reset(): a free list does not end";
        return;
    }
    const s = snapshot(t);
    const tries = [["alloc", () => t.alloc(1)], ["allocAligned", () => t.allocAligned(1, 1)],
        ["grow", () => t.grow(LONG + 300)], ["free", () => t.free(tgt)]];
    for (const [name, f] of tries) {
        let how = "returned";
        try { f(); } catch (e) {
            how = /reset\(\)/.test(e.message) ? "" : "threw without naming reset(): " + e.message;
        }
        if (how === "" && changedSince(t, s)) how = "threw, but changed the instance";
        if (how !== "") { S.notRefused++; S.eg ||= "after a cut reset(): " + name + " " + how; return; }
    }
    // not judged, only counted: what the queries answer for a handle from before the cut
    const reads = [["offsetOf", () => t.offsetOf(tgt), p], ["sizeOf", () => t.sizeOf(tgt), B],
        ["isLive", () => t.isLive(tgt), true]];
    for (const [name, f, old] of reads) {
        let k = "threw";
        try { k = f() === old ? "old" : "other"; } catch { /* counted as threw */ }
        S.tornReads[name + "-" + k] = (S.tornReads[name + "-" + k] || 0) + 1;
    }
}

const shapes = {};
for (const [name, method, LEN, freed, call, kind, want, wantAlign, odd = {}, worn = false] of SHAPES) {
    if (TORN && kind !== "reset") continue;
    const S = shapes[name] = { calls: 0, threw: 0, real: 0, cuts: 0, effect: 0, changed: 0, damaged: 0, how: {},
        lost: 0, lostNodes: 0, cutReset: 0, notRefused: 0, notRepaired: 0, badReturn: 0, inTier: 0, tornReads: {},
        torn: 0, unmarked: 0, lines: {}, eg: "" };
    keepApart(call);
    for (let si = 0; si < SIZES.length; si++) for (let phase = 0; phase < PHASES; phase++) {
        if (S.torn === MAX_TORN) break;
        // nothing of it is compiled yet
        if (tier === "lazy") T = (await import(URL0 + "?fresh=" + (++seq))).RangeAllocator;
        const maxBlocks = SIZES[si], t = new T(LEN, maxBlocks), u8 = new Uint8Array(8192), hs = [], held = new Map();
        for (let i = 0; i < BLOCKS; i++) hs.push(t.alloc(odd[i] || B));
        for (let i = 0, p = 0; i < BLOCKS; i++) {
            const n = odd[i] || B;
            if (t.offsetOf(hs[i]) !== p) throw new Error("layout: block " + i + " is at " + t.offsetOf(hs[i])
                + ", not " + p);
            held.set(hs[i], { p, n, a: 1, id: stamp(u8, p, n) });
            p += n;
        }
        const wantAt = held.get(hs[20]).p;
        for (const i of freed) { t.free(hs[i]); held.delete(hs[i]); }
        if (worn) wearOut(t, wantAt);
        const limit = worn ? maxBlocks - 1 : maxBlocks;
        if (name === "alloc-walk") { // proof that only the walk can find it
            const top = INTERNALS.freeLists(t).pop();
            if (!(top[0] < want && top.includes(want))) throw new Error("layout: alloc-walk needs no walk: " + top);
        }
        const tgt = hs[K], s = snapshot(t);
        const { ak, ar, ac, vk, vv } = s;
        if (optimize !== null) heat(T.prototype[method], () => {
            const z = new T(LEN, maxBlocks), zs = [];
            for (let i = 0; i < BLOCKS; i++) zs.push(z.alloc(odd[i] || B));
            for (const i of freed) z.free(zs[i]);
            if (worn) wearOut(z, wantAt);
            call(z, zs[K]);
        });
        if (inTier(T.prototype[method])) S.inTier++;
        let stop = false, pending = false, threw = false, cuts = 0, changed = false, ret = 0, own = null;
        const dive = () => {
            try { dive(); } catch (e) { if (!(e instanceof RangeError)) throw e; }
            if (stop) return;
            if (!pending) { // otherwise the comparison below was itself cut one frame deeper: finish it first
                pending = true;
                try { ret = call(t, tgt); stop = true; return; } catch (e) {
                    caught[cuts & 63] = e; threw = true; cuts++;
                    if (e.message !== OVERFLOW) own = e;
                }
            }
            // no call from here on: this code runs at the stack limit
            for (let k = 0; k < ar.length; k++) {
                const a = ar[k], b = ac[k];
                if (t[ak[k]] !== a) changed = true;
                for (let i = 0; i < b.length; i++) if (a[i] !== b[i]) changed = true;
            }
            for (let k = 0; k < vk.length; k++) if (t[vk[k]] !== vv[k]) changed = true;
            pending = false;
            if (changed || own !== null) stop = true;
        };
        if (mode === "control") { ret = call(t, tgt); stop = true; }
        else { keepApart(dive); shifted(2 * phase + (si & 1), dive); }
        if (!stop) throw new Error("driver: the call neither returned nor changed anything");
        S.calls++; S.cuts += cuts;
        if (threw) S.threw++;
        if (caught.slice(0, Math.min(cuts, 64)).some(inModule)) S.real++;
        const cut = changed || own !== null;
        if (!cut && changedSince(t, s)) S.effect++;
        if (own !== null) {
            S.damaged++; S.how.throw = (S.how.throw || 0) + 1;
            S.eg ||= "a valid call was refused at the limit: " + own.message;
        }
        let len = LEN;
        if (TORN) { // only a round that ends with the mark counts as torn; without it the instance looks usable
            if (!changed) continue;
            if (t._mask !== 0) { S.unmarked++; S.eg ||= "a cut reset() left _mask " + t._mask + ", want 0"; continue; }
            S.torn++;
            const line = (/:(\d+):\d+\)?$/m.exec(caught[(cuts - 1) & 63].stack) || [])[1];
            S.lines[line] = (S.lines[line] || 0) + 1;
            try { afterCutReset(t, "I05", hs, maxBlocks); }
            catch (e) { S.notRepaired++; S.eg ||= e.name + ": " + e.message; }
            continue;
        }
        if (changed && kind === "reset") {
            S.cutReset++;
            torn(t, tgt, K * B, S);
            let f;
            const c = { len, maxBlocks, live: new Map(), first: [], seed: phase, whole: true };
            try { t.reset(); f = follow(t, u8, c); }
            catch (e) { f = { bad: "throw", eg: e.message }; }
            if (f.bad !== "" || f.lost !== 0 || f.lostNodes !== 0) {
                S.notRepaired++; S.eg ||= "reset() after a cut reset(): " + f.bad + " " + f.eg;
            }
            continue;
        }
        if (changed) { // what the caller may believe after a throw
            S.changed++;
            if (kind === "free") {
                let on = false;
                try { on = t.isLive(tgt); } catch { /* gone */ }
                if (!on) held.delete(tgt);
            } else if (kind === "grow") len = t.length;
        } else if (!cut) { // the call returned at some depth: its own effect
            if (kind === "free") held.delete(tgt);
            else if (kind === "reset") held.clear();
            else if (kind === "grow") len = LEN + 300;
            const p = kind === "new" && ret > 0 ? t.offsetOf(ret) : 0;
            const good = kind === "read" ? ret === want
                : kind === "new" ? ret > 0 && !held.has(ret) && p % wantAlign === 0
                    && (name !== "alloc-walk" || p === wantAt) : ret === undefined;
            if (!good) { S.badReturn++; S.eg ||= "returned " + ret; continue; }
            if (kind === "new") held.set(ret, { p, n: want, a: wantAlign, id: stamp(u8, p, want) });
        }
        const first = [K - 1, K + 1, K - 2, K + 2, 9, 11, 12, 19, 21, 22, 29, 31, 39].map((i) => hs[i]);
        const f = follow(t, u8, { len, maxBlocks: limit, live: held, first, seed: 77 + phase * 131 + si,
            whole: !changed });
        if (f.bad !== "") { S.damaged++; S.how[f.bad] = (S.how[f.bad] || 0) + 1; S.eg ||= f.eg; }
        else { if (f.lost !== 0) S.lost++; if (f.lostNodes !== 0) S.lostNodes++; }
    }
}
// `end` says that the lane ran to its last line
console.log(JSON.stringify({ node: process.version, flags, wantTier: WANT, tier, mode, sizes: SIZES, phases: PHASES,
    shapes, end: true }));
