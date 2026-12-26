// npm run torture -- garbage collections and retention on Node. Counts only, no times.
// Phase 1 (lite-gc-profiler): every lane of test/lib/lanes.mjs in a process of its own (`--lane <name>`): major 0,
//   minor 0, array buffers +0. A 1 MiB young generation over 400,000 steps sees about 3 bytes per step;
//   test/alloc.test.mjs reads finer. Two controls must turn red the same way.
// Phase 2 (lite-leak): 4096 allocators, each made and used in an effect of its own root, then dropped.
//   Tracker "owner" registers inside the effect: 0 findings and 0 leaks say that disposing the root cleaned up. It
//   cannot see retention, because the disposal unregisters the target. Tracker "collect" registers outside any owner:
//   its size falls only when the allocator is really collected, so size 0 is the proof. WeakRefs count it once more.
//   Tracker "plain" does the same before any root or kernel exists: the timer kernel clears the timers of a disposed
//   root, so a timer that keeps an allocator alive would be cured by this test. The trackers count allocators and not
//   what they own; tables that stay behind show in the bytes of all array buffers, small objects in the used heap: the
//   fourth batch of 4096 allocators may add 8 bytes for each (the first three compile and warm up). Each of them also
//   refuses one dead handle and one bad argument, so a list that grows only in such a refusal shows as well.
// The lanes never share a process with phase 2: when the objects of one allocation site survive, V8 allocates later
// ones in old space, where no scavenge counts them, and code that allocates on every step then reads minor 0.
// Exit 0 ok, 1 FAIL, 2 NO VERDICT (wrong flags, a missing package, a GC observer that saw nothing or did not drain).
// MIT (c) Zahary Shinikchiev <shinikchiev@yahoo.com>
import { CONTROL_MIN, FLAGS, HOT, WARM, pool, runLane } from "./lib/gc-controls.mjs";
import { LANES, drive } from "./lib/lanes.mjs";
import { MODULE, SUBJECT } from "./lib/subject.mjs";

function noVerdict(why) {
    console.log("torture: NO VERDICT -- " + why);
    process.exit(2);
}
// Exactly these flags and no other: V8 takes the last spelling of a flag, so one more flag could undo a pin.
const given = process.execArgv, args = process.argv.slice(2);
if (given.length !== FLAGS.length || !FLAGS.every((f) => given.includes(f))) {
    noVerdict("run with exactly: " + FLAGS.join(" ") + " (got: " + (given.join(" ") || "none") + ")");
}
if (process.env.NODE_OPTIONS) noVerdict("NODE_OPTIONS must be empty");
if (args.length !== 0 && !(args.length === 2 && args[0] === "--lane")) noVerdict("bad arguments: " + args.join(" "));
const load = (name) => import(name).catch((e) => noVerdict("cannot load " + name + ": " + e.message));

// Two lanes that must be red, through the same measurement. Each is built for one channel.
function box() { // a double stored into an array of tagged values makes one heap number per step
    const a = [{}, 0.5];
    let n = 0;
    return { step: () => { n++; a[n & 1] = n + 0.5; }, check: () => (n === HOT + WARM ? "" : n + " steps") };
}
function retain() { // off-heap growth and one full gc in the window. 128 bytes: V8 keeps up to 64 in its own heap
    const kept = [];
    let n = 0;
    return { step: () => { n++; kept.push(new Float64Array(16)); if (n === WARM + (HOT >>> 1)) globalThis.gc(); },
        check: () => (kept.length === HOT + WARM ? "" : kept.length + " kept") };
}
const RED = [
    { name: "control-box", make: box, caught: (r) => r.minor >= CONTROL_MIN },
    { name: "control-retain", make: retain, caught: (r) => r.major >= 1 && r.buffers >= HOT * 128 },
];

async function oneLane(name) {
    const lane = [...LANES, ...RED].find((l) => l.name === name);
    if (lane === undefined) noVerdict("no lane " + name);
    const { GcProfiler, checkNoGc } = await load("@zakkster/lite-gc-profiler");
    const made = lane.make(MODULE);
    drive(made.step, WARM);
    const p = new GcProfiler(1024).start();
    p.phase("pre");
    p.forceSettle();
    const m0 = process.memoryUsage();
    p.sampleHeap(performance.now(), m0.heapUsed, m0);
    p.phase("steady");
    drive(made.step, HOT);
    p.phase("post");
    p.forceSettle();
    const m1 = process.memoryUsage();
    p.sampleHeap(performance.now(), m1.heapUsed, m1);
    // GC entries arrive later, as tasks: summary() before that reads an empty window.
    let st = await p.settle();
    if (st.drained !== true) st = await p.settle({ maxWaitMs: 5000 });
    const s = p.summary(), gc = s.phases.steady.gc;
    p.stop();
    if (st.drained !== true) noVerdict("the GC observer did not drain");
    // forceSettle() collects on both sides of the window: an observer that did not see that sees nothing.
    if (!(s.phases.pre.gc.major >= 2 && s.phases.post.gc.major >= 2)) noVerdict("the GC observer is blind");
    if (s.arrayBuffers.settled !== true) noVerdict("array buffers not settled");
    const report = checkNoGc(s, { maxArrayBuffersGrowth: 0, phases: { steady: { maxMajor: 0, maxMinor: 0 } } });
    if (report.verdict !== "pass" && report.verdict !== "fail") noVerdict("lite-gc-profiler says " + report.verdict);
    console.log("LANE " + name + " major=" + gc.major + " minor=" + gc.minor + " buffers=" +
        s.arrayBuffers.growthBytes + " proof=" + (made.check(HOT + WARM) || "ok"));
    process.exit(report.ok === true && report.verdict === "pass" ? 0 : 1);
}

async function everything() {
    const later = setTimeout; // taken before lite-leak's timer kernel wraps it: the harness's own timers are no finding
    await load("@zakkster/lite-gc-profiler"); // the lanes need it: say so once, before they start
    const Leak = await load("@zakkster/lite-leak");
    const { createRoot, effect } = await load("@zakkster/lite-signal");
    const fails = [];
    console.log("SUBJECT " + SUBJECT);

    // ---- phase 1: garbage collections per lane ---------------------------------------------------------
    let major = 0, minor = 0, ok = 0, caught = 0;
    const got = await pool([...LANES, ...RED], (l) => runLane(SUBJECT, l.name));
    LANES.forEach((l, i) => {
        const r = got[i];
        major += r.major;
        minor += r.minor;
        if (r.green) ok++; else fails.push("lane " + l.name + ": " + r.text + ", want 0");
        console.log("LANE " + l.name + ": " + r.text + (r.green ? " ok" : " FAIL"));
    });
    RED.forEach((c, i) => {
        const r = got[LANES.length + i], red = r.problem === "" && !r.green && c.caught(r);
        if (red) caught++; else fails.push(c.name + " not caught: " + r.text);
        console.log("CONTROL " + c.name + ": " + r.text + (red ? " caught" : " NOT CAUGHT"));
    });

    // ---- phase 2: retention --------------------------------------------------------------------------
    const CYCLES = 4096, MAX_ALIVE = 16, ROUNDS = 20, MAX_BYTES = CYCLES * 4, MAX_HEAP = CYCLES * 8;
    let refused = 0, badArguments = 0;
    let made = 0; // never the same length twice: a cache with the length as its key has to grow in every batch too
    async function heapAfterBatch() {
        for (let i = 0; i < CYCLES; i++) {
            const length = 1024 + made++, t = new MODULE.RangeAllocator(length, 8), a = t.alloc(100);
            t.allocAligned(64, 256);
            t.grow(length + 1024);
            t.free(a);
            try { t.free(a); } catch (e) { if (e instanceof RangeError) refused++; }
            try { t.alloc(-made); } catch (e) { if (e instanceof RangeError) badArguments++; }
            t.reset();
        }
        for (let i = 0; i < 4; i++) { globalThis.gc(); await new Promise((r) => later(r, 5)); }
        return process.memoryUsage().heapUsed;
    }
    await heapAfterBatch();
    await heapAfterBatch();
    const heap3 = await heapAfterBatch(), heap = await heapAfterBatch() - heap3;
    if (!(heap <= MAX_HEAP)) fails.push("retention: heap +" + heap + " bytes, want <= " + MAX_HEAP +
        ": something is kept for every dropped allocator or refused call");
    if (refused !== made) fails.push("retention: " + refused + " of " + made + " dead handles were refused");
    if (badArguments !== made) fails.push("retention: " + badArguments + " of " + made + " bad arguments were refused");
    // Finalizers run in tasks of their own after a gc, so give them some; the count of rounds only ends a red run.
    async function collectAll(tracker) {
        for (let i = 0; i < 4 || (i < ROUNDS && tracker.size() !== 0); i++) {
            globalThis.gc();
            await new Promise((r) => later(r, 25));
        }
        return process.memoryUsage().arrayBuffers;
    }
    const plain = Leak.createLeakTracker({ name: "tlsf-plain" });
    const bytes0 = await collectAll(plain);
    function plainCycle(i) {
        const t = new MODULE.RangeAllocator(1024 + i, 8);
        t.free(t.alloc(100));
        t.reset();
        plain.track(t, null, "range-allocator");
    }
    for (let i = 0; i < CYCLES; i++) plainCycle(i);
    const bytes1 = await collectAll(plain), plainSize = plain.size();
    if (plainSize !== 0) {
        fails.push("retention: plain tracker size " + plainSize + ", want 0: allocators are kept alive");
    }
    const leaks = [], warns = [], refs = [];
    const owner = Leak.createLeakTracker({
        name: "tlsf-owner",
        onLeak: (r) => leaks.push(r.kind + ":" + String(r.tag)),
        onWarning: (w) => warns.push(w.kind + ":" + w.reason),
    });
    owner.registerKernel(Leak.createOwnerCascadeOrphanKernel());
    owner.registerKernel(Leak.createTimerOrphanKernel());
    owner.registerKernel(Leak.createListenerOrphanKernel());
    owner.registerKernel(Leak.createObserverOrphanKernel());
    owner.registerKernel(Leak.createAsyncRetentionKernel());
    const collect = Leak.createLeakTracker({ name: "tlsf-collect" });
    let used = 0;
    function cycle(i) {
        let t = null;
        const dispose = createRoot(() => effect(() => {
            t = new MODULE.RangeAllocator(1024 + i, 8);
            owner.track(t, onOwnerCleanup, "range-allocator", { audit: true });
            const a = t.alloc(100), b = t.allocAligned(64, 256);
            t.grow(2048 + i);
            t.free(a);
            // b stays live in the dropped allocator
            if (a > 0 && t.offsetOf(b) % 256 === 0 && t.liveBlocks === 1 && t.length === 2048 + i) used++;
        }));
        collect.track(t, null, "range-allocator");
        refs.push(new WeakRef(t));
        dispose();
        t = null;
    }
    for (let i = 0; i < CYCLES; i++) cycle(i);
    const bytes2 = await collectAll(collect), size = collect.size(), findings = owner.audit();
    for (const [name, more] of [["plain", bytes1 - bytes0], ["in a root", bytes2 - bytes1]]) {
        if (!(more <= MAX_BYTES)) fails.push("retention: array buffers +" + more + " bytes (" + name + "), want <= " +
            MAX_BYTES + ": tables of dropped allocators are kept alive");
    }
    let alive = 0;
    for (const r of refs) if (r.deref() !== undefined) alive++;
    if (used !== CYCLES) fails.push("retention: " + used + " of " + CYCLES + " allocators were really used");
    if (size !== 0) fails.push("retention: tracker size " + size + ", want 0: allocators are kept alive");
    if (alive > MAX_ALIVE) fails.push("retention: " + alive + " allocators alive by WeakRef, want <= " + MAX_ALIVE);
    if (owner.size() !== 0) fails.push("retention: owner tracker size " + owner.size() + ", want 0");
    if (findings.length !== 0) {
        fails.push("retention: " + findings.length + " findings, first " + findings[0].kind + ":" + findings[0].reason);
    }
    if (leaks.length !== 0) fails.push("retention: " + leaks.length + " leaks, first " + leaks[0]);
    // The other way round: an allocator that is held must be counted, or size 0 says nothing.
    const held = new MODULE.RangeAllocator(8, 1);
    collect.track(held, null, "held");
    globalThis.gc();
    await new Promise((r) => later(r, 25));
    if (collect.size() !== size + 1 || held.length !== 8) fails.push("retention: the tracker does not count");
    console.log("RETENTION cycles=" + CYCLES + " used=" + used + " refused=" + refused + " plain=" + plainSize +
        " size=" + size + " bytes=" + (bytes1 - bytes0) + "," + (bytes2 - bytes1) + " heap=" + heap + " alive=" +
        alive + " findings=" + findings.length + " leaks=" + leaks.length + " warnings=" + warns.length);

    if (LANES.length === 0) fails.push("no lane");
    console.log("GATE leak=size " + (plainSize + size) + "/0 findings=" + findings.length + " warnings=" +
        warns.length + " | gc major=" + major + " minor=" + minor + " | lanes=" + ok + "/" + LANES.length +
        " controls=" + caught + "/" + RED.length + " | " + (fails.length === 0 ? "ok" : "FAIL"));
    for (const f of fails) console.log("torture: FAIL " + f);
    process.exit(fails.length === 0 ? 0 : 1); // not exitCode: a timer of the build would keep a red run alive
}
function onOwnerCleanup() {} // module scope: a cleanup or a tag that captured the target would keep it alive

if (args.length === 2) await oneLane(args[1]); else await everything();
