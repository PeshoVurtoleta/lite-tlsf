// A call that is cut short, by a stack overflow, a timeout or anything else that stops it half way.
// I01, I04: real stack overflows at 50 depths, in five tiers of V8, each its own process (test/lib/stack-child.mjs).
// I02: by bytecode, nothing after the first store of a function can be the place of a cut. rebuild, which reset() runs,
// can be cut between its stores, but only while _mask is 0: that is its first store, and the value is its last one.
// I05, I06: reset() is the one call that can be cut half way: it has loops after its first store. A planted throw cuts
// it at a chosen place, see cutReset(). I05 also cuts it by a real stack overflow, wherever that falls.
// MIT (c) Zahary Shinikchiev <shinikchiev@yahoo.com>
import { test } from "node:test";
import { availableParallelism } from "node:os";
import { fileURLToPath } from "node:url";
import { RangeAllocator, SUBJECT, UNSAFE } from "./lib/subject.mjs";
import { DEAD, must, mustThrow, outcome, show, walk } from "./lib/walk.mjs";
import { handleBits, variant } from "./lib/make.mjs";
import { afterCutReset, limiter, runNode, snapshot } from "./lib/cut-model.mjs";
import { LANE, codeRow, plant, unsafeRow } from "./lib/code-controls.mjs";

// ---- the stack-limit lanes, for I01 and I04 ------------------------------------------------------------------------
const TIERS = {
    interp: ["cold", "--no-turbofan", "--no-maglev", "--no-sparkplug"],
    cold: ["cold"],
    lazy: ["lazy"],                                    // a fresh module per call: helpers get compiled at the limit
    maglev: ["warm", "--maglev", "--no-turbofan"],     // Node 22: the flag is there, the tier is not built in
    turbo: ["warm", "--no-concurrent-recompilation"],
};
const CALLS = 150; // per shape: 3 values of maxBlocks x 50 stack phases
const FREES = ["free-none", "free-next", "free-prev", "free-both"];
// alloc ends in _carve and allocAligned in _carveAligned, so each needs all its ways through
const ALLOCS = ["alloc-tail", "alloc-exact", "alloc-split", "alloc-walk", "alloc-worn"];
const ALIGNED = ["aligned-gap-rest", "aligned-gap-fit", "aligned-rest", "aligned-exact", "aligned-worn"];
const GROWS = ["grow-last-free", "grow-last-live"];
const READS = ["offsetOf", "sizeOf", "isLive"];
const SHAPES = [...ALLOCS, ...ALIGNED, ...FREES, ...GROWS, "reset", ...READS];
// Shapes that a tier cannot cut inside the method, and why. All of them are cut there in the four other tiers; row I02
// covers them by bytecode, and I05 covers reset(). An overflow before the method starts is still asked for.
const NOT_INSIDE = {
    // the first call of a method compiles it, which needs more stack than the call: the overflow is in the compiler
    lazy: ["grow-last-free", "grow-last-live", "reset", "isLive"],
};
const outside = (tier, shape) => NOT_INSIDE[tier]?.includes(shape) === true;
// Faults of a lane by the row they belong to. The third list means that the lane did not see enough: red for both.
const RULES = {
    I01: ["damaged", "lost-units", "lost-nodes", "not-refused", "not-repaired", "bad-return"],
    I04: ["changed"], // threw, and yet something is different; reset() is excepted
    blind: ["never-cut", "threw-uncut", "snapshot-blind", "never-in-tier", "rounds"],
};

const CHILD = fileURLToPath(new URL("./lib/stack-child.mjs", import.meta.url));
const run = limiter(Math.min(6, Math.max(1, availableParallelism() - 2)));
const started = new Map();
/**
 * The result of one lane; started once per process, on first use. mode "control": the call is not cut at all; "torn":
 * only reset(), of an instance so large that the stack mostly ends inside it.
 */
function lane(build, tier, mode = "cut") {
    const key = build + " " + tier + " " + mode;
    if (!started.has(key)) started.set(key, run(async () => {
        const file = build === "subject" ? SUBJECT : build === "unsafe" ? UNSAFE : plant(LANE[build], build);
        const [state, ...flags] = TIERS[tier];
        const out = await runNode([...flags, "--allow-natives-syntax", CHILD, file, state, mode], 600);
        const j = JSON.parse(out.trim().split("\n").pop());
        if (j.end !== true) throw new Error("the lane did not reach its end");
        return j;
    }));
    started.get(key).catch(() => {}); // whoever awaits it reports it
    return started.get(key);
}
/** Every fault of a lane: { shape, rule, eg }. s.threw: rounds with an overflow; s.real: with one inside the module. */
function faults(j) {
    const out = [];
    if (Object.keys(j.shapes).join() !== SHAPES.join()) out.push({ shape: "(lane)", rule: "rounds", eg: "" });
    for (const [shape, s] of Object.entries(j.shapes)) {
        const bad = (rule, yes) => { if (yes) out.push({ shape, rule, eg: s.eg }); };
        bad("rounds", s.calls !== CALLS);
        bad("damaged", s.damaged > 0);
        bad("changed", s.changed > 0);
        bad("lost-units", s.lost > 0);
        bad("lost-nodes", s.lostNodes > 0);
        bad("not-refused", s.notRefused > 0);
        bad("not-repaired", s.notRepaired > 0);
        bad("bad-return", s.badReturn > 0);
        if (j.mode === "control") {
            bad("threw-uncut", s.threw !== 0);
            // the snapshot must see what a call does, or it could not see what a cut call left behind
            bad("snapshot-blind", !READS.includes(shape) && s.effect !== CALLS);
        } else { // a shape that a tier never cut, or never ran, proves nothing about that tier
            bad("never-cut", (outside(j.tier, shape) ? s.threw : s.real) === 0);
            bad("never-in-tier", j.wantTier !== "" && s.inTier === 0);
        }
    }
    return out;
}
function tell(t, label, j) {
    const n = (k) => Object.values(j.shapes).reduce((a, s) => a + s[k], 0);
    t.diagnostic(label + ": calls " + n("calls") + ", cut " + n("threw") + ", changed " + n("changed") + ", damaged " +
        n("damaged") + ", lost " + n("lost") + " + " + n("lostNodes") + ", bad return " + n("badReturn") +
        "; reset cut half way " + n("cutReset") + ", not refused " + n("notRefused") + ", not repaired " +
        n("notRepaired") + (j.wantTier ? "; in " + j.wantTier + " " + n("inTier") : "") + "; really cut / in tier: " +
        Object.entries(j.shapes).map(([k, s]) => k + " " + s.real + "/" + s.inTier).join(", "));
}
const list = (f) => f.map((x) => x.shape + " " + x.rule).join(", ") + (f[0]?.eg ? " (" + f[0].eg + ")" : "");

/** Subtests of I01 and I04 that are the same: the build in five tiers, and the same follow-up after an uncut call. */
async function laneRow(t, row, controls) {
    const mine = (j) => faults(j).filter((f) => RULES[row].includes(f.rule) || RULES.blind.includes(f.rule));
    t.diagnostic("build " + SUBJECT);
    for (const tier of Object.keys(TIERS)) lane("subject", tier); // all of them side by side
    for (const b of ["subject", "unsafe"]) lane(b, "cold", "control");
    for (const b of controls) lane(b, "interp");
    for (const tier of Object.keys(TIERS)) await t.test("the build, " + tier, async (s) => {
        const j = await lane("subject", tier), f = mine(j);
        tell(s, tier, j);
        must(f.length === 0, row, "cut calls, " + tier + ": " + list(f) + "; want none");
    });
    for (const b of ["subject", "unsafe"]) await t.test("control: an uncut call, " + b, async (s) => {
        const j = await lane(b, "cold", "control"), f = faults(j);
        tell(s, b + ", uncut", j);
        must(f.length === 0, row, "control, uncut calls of " + b + ": " + list(f) + "; want none");
    });
}
/** Subtest: a lane that cut nothing, or that never ran in its tier, must be red for every shape. */
function blindRow(t, row) {
    return t.test("control: an idle lane", async () => {
        for (const tier of Object.keys(TIERS)) {
            const j = await lane("subject", tier), idle = structuredClone(j), cool = structuredClone(j);
            const early = structuredClone(j); // cut, but never inside the module
            for (const n of SHAPES) {
                idle.shapes[n].real = idle.shapes[n].threw = early.shapes[n].real = cool.shapes[n].inTier = 0;
            }
            const names = (x, rule) => faults(x).filter((f) => f.rule === rule).map((f) => f.shape).join();
            must(names(idle, "never-cut") === SHAPES.join(), row, "control: " + tier + " without a cut is not red");
            must(names(early, "never-cut") === SHAPES.filter((n) => !outside(tier, n)).join(), row, "control: " +
                tier + " without a cut inside the module is not red");
            must(names(cool, "never-in-tier") === (j.wantTier === "" ? "" : SHAPES.join()), row, "control: " + tier +
                " outside its tier is not red");
        }
    });
}
/** Subtest: a build with a planted fault must have the faults of `want`, and none that is not in `may`. */
function red(t, row, build, want, may) {
    return t.test("control: " + build, async (s) => {
        const j = await lane(build, "interp"), f = faults(j), got = f.map((x) => x.shape + " " + x.rule);
        tell(s, build, j);
        for (const w of want) must(got.includes(w), row, "control " + build + ": no '" + w + "' in: " + list(f));
        const extra = f.filter((x) => !may(x));
        must(extra.length === 0, row, "control " + build + " also has: " + list(extra));
    });
}

test("I01 after a call cut by a stack overflow no range in use is handed out", async (t) => {
    await laneRow(t, "I01", ["unsafe", "call-between-two-stores"]);
    await blindRow(t, "I01");
    await red(t, "I01", "unsafe", ["alloc-split damaged", "free-both damaged", "grow-last-live damaged"], (f) =>
        !RULES.blind.includes(f.rule));
    await red(t, "I01", "call-between-two-stores", ["free-none damaged", "free-both damaged",
        ...FREES.map((n) => n + " changed")], (f) => FREES.includes(f.shape));
});

test("I04 a call that threw has changed nothing, reset() excepted", async (t) => {
    await laneRow(t, "I04", ["unsafe", "threw-after-effect", "call-in-carve", "call-in-carveAligned", "call-in-grow"]);
    await blindRow(t, "I04");
    await red(t, "I04", "unsafe", ["alloc-split changed", "free-both changed", "grow-last-live changed"], (f) =>
        !RULES.blind.includes(f.rule));
    await red(t, "I04", "threw-after-effect", FREES.map((n) => n + " changed"), (f) => FREES.includes(f.shape) &&
        f.rule === "changed");
    for (const [build, own] of [["call-in-carve", ALLOCS], ["call-in-carveAligned", ALIGNED],
        ["call-in-grow", GROWS]]) {
        await red(t, "I04", build, own.map((n) => n + " changed"), (f) => own.includes(f.shape) &&
            !RULES.blind.includes(f.rule));
    }
    await t.test("control: an instance that hides its state is refused", () => {
        class Hidden { #tag = new Int32Array(4); _length = 4; get(i) { return this.#tag[i]; } }
        class Boxed { constructor() { this._state = { tag: new Int32Array(4) }; } }
        class Few { constructor() {
            for (let i = 0; i < 17; i++) this["_" + i] = i < 8 ? new Int32Array(4) : i; // 8 tables, 9 numbers
        } }
        for (const [T, rx] of [[Few, /SNAPSHOT sees 9 numbers/],
            [Hidden, /SNAPSHOT sees 0 typed arrays/], [Boxed, /SNAPSHOT cannot see into the own/]]) {
            const { err } = outcome(() => snapshot(new T()));
            must(rx.test(err?.message), "I04", "control: the snapshot of " + T.name + " gave " + err?.message);
        }
    });
});

test("I02 no call and no loop back edge is reachable after the first store", async (t) => {
    await codeRow(t, "I02");
    await unsafeRow(t, "I02");
});

// ---- a reset() that is cut half way --------------------------------------------------------------------------------
// A real overflow or timeout can stop reset() at the back edge of one of its loops, but nobody can choose where. So a
// Proxy in place of one table throws at a chosen store, and the real table goes back afterwards. What must hold then:
// afterCutReset() in test/lib/cut-model.mjs.
/** The four places: in the loop over _heads, and in the loop over _tag right after the first live handle has ended. */
const PLACES = [["_heads", 1], ["_heads", 416], ["_heads", 832], ["_tag", 0]];
const placeName = ([key, n]) => key === "_tag" ? "after the first handle ended" : "at store " + n + " of " + key;

function cutReset(t, id, place) {
    const [key, n] = place, real = t[key], cut = new Error("planted cut");
    let stores = 0, ended = false;
    t[key] = new Proxy(real, {
        get: (target, k) => target[k], // `length` needs the real table as its receiver
        set(target, k, v) {
            stores++;
            if (key === "_tag" ? ended : stores === n) throw cut;
            if (target[k] > 0 && v < 0) ended = true;
            target[k] = v;
            return true;
        },
    });
    const { err } = outcome(() => t.reset());
    t[key] = real;
    must(err === cut, id, "reset() was not cut " + placeName(place) + ": " + (err === null ? "it returned" :
        err?.name + ": " + err?.message));
    // Only a round with the mark counts, and every round has to count: without it the half built instance looks usable.
    must(t._mask === 0, id, "reset() cut " + placeName(place) + " left _mask " + t._mask + ", want 0");
}

/** The same for a cut that nobody planted: the stack ends inside reset(), at the back edge of one of its loops. */
async function overflowRow(t, id) {
    await t.test("cut by a stack overflow", async (s) => {
        const r = (await lane("subject", "interp", "torn")).shapes.reset;
        s.diagnostic("rounds " + r.calls + ", cut " + r.threw + ", left torn " + r.torn + ", torn without the mark " +
            r.unmarked + "; ended in line: " + Object.entries(r.lines).map(([l, n]) => l + " x " + n).join(", "));
        must(r.unmarked === 0, id, r.unmarked + " rounds: " + r.eg);
        must(r.torn > 0, id, "none of " + r.calls + " rounds left _mask 0, so no real cut was judged");
        must(r.notRepaired === 0, id, r.notRepaired + " of " + r.torn + " torn rounds: " + r.eg);
    });
    // its reset() has no mark: every cut one must show up as such, and none may count as torn
    await t.test("control: a reset() without a mark", async (s) => {
        const r = (await lane("unsafe", "interp", "torn")).shapes.reset;
        s.diagnostic("rounds " + r.calls + ", cut " + r.threw + ", left torn " + r.torn + ", torn without the mark " +
            r.unmarked);
        must(r.unmarked > 0 && r.torn === 0, id, "control Unsafe.mjs: " + r.unmarked + " rounds without the mark, " +
            r.torn + " with it; want more than 0, and 0");
    });
}

test("I05 after a cut reset() everything names reset(), and the next one repairs it", async (t) => {
    t.diagnostic("build " + SUBJECT);
    for (const place of PLACES) await t.test("cut " + placeName(place), () => {
        const id = "I05", a = new RangeAllocator(4096, 12), hs = [];
        for (let i = 0; i < 6; i++) hs.push(a.alloc(100));
        a.free(hs[1]); a.free(hs[4]);
        cutReset(a, id, place);
        afterCutReset(a, id, hs, 12);
    });
    await overflowRow(t, "I05");
});

test("I06 a cut reset() loses no worn-out node and counts none twice", async (t) => {
    t.diagnostic("build " + SUBJECT + ", with HANDLE_BITS 6");
    const L = 8, { RangeAllocator: Short } = await variant([handleBits(6, L)], "one life per node");
    for (const place of PLACES) await t.test("cut " + placeName(place), () => {
        const id = "I06", a = new Short(1000, L), dead = () => a._tag.filter((v) => v === DEAD).length;
        const old = [a.alloc(10), a.alloc(10)];
        for (const h of old) a.free(h);
        for (let i = 0; i < 3; i++) old.push(a.alloc(10));
        must(dead() === 2 && a._worn === 2 && a.liveBlocks === 3 && a.maxBlocks === L - 1, id, "the set-up has " +
            dead() + " DEAD tags, _worn " + a._worn + ", " + a.liveBlocks + " live blocks, maxBlocks " + a.maxBlocks +
            "; want 2, 2, 3, " + (L - 1));
        cutReset(a, id, place);
        // the order of the loops is free: at a cut in the loop over _heads the tags may have had their turn
        const wornBefore = dead(), most = place[0] === "_tag" ? 3 : 5, least = place[0] === "_tag" ? 3 : 2;
        must(wornBefore >= least && wornBefore <= most, id, "after the cut there are " + wornBefore +
            " DEAD tags, want " + least + " .. " + most);

        const { err } = outcome(() => a.reset());
        must(err === null, id, "the next reset() threw " + err?.message);
        must(a._mask !== 0, id, "the next reset() left _mask 0");
        must(dead() === 5, id, dead() + " DEAD tags after the next reset(), want 5");
        must(a.maxBlocks === L - 3, id, "maxBlocks is " + a.maxBlocks + " after the next reset(), want " + (L - 3));
        const s = walk(a, id);
        must(s.live === 0 && s.free === 1 && s.units === 1000, id, "the next reset() left " + s.live +
            " live blocks, " + s.free + " free ranges, " + s.units + " free units; want 0, 1, 1000");
        for (const h of old) {
            must(a.isLive(h) === false, id, "old handle " + h + " is live after the next reset()");
            mustThrow(() => a.free(h), RangeError, id, "free of the old handle " + h);
        }
        const h = a.alloc(1000);
        must(h > 0 && !old.includes(h) && a.offsetOf(h) === 0, id, "alloc(1000) after the next reset(): " + show(h));
    });
});
