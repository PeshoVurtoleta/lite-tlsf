/**
 * Bench.mjs -- the timed processes (B-2, B-6). One process = one contestant in one cell. Timing.mjs makes the page.
 *
 *   node Bench.mjs --list                               parts, cells, contestants, rounds, processes
 *   node Bench.mjs --part=<name>                        one part -> results/timing-<name>.json, whole or not at all
 *   node Bench.mjs --trace-shape [--out=F]              which calls V8 leaves in each driver; not timed
 *   node Bench.mjs --dry --out=F [--part=<name>]        one round, a counter in place of the clock
 *   node --expose-gc --allow-natives-syntax Bench.mjs --child=<kind>/<at>/<contestant> [--mode=dry|shape|real]
 *       [--ends=..] [--cap=ms]
 *
 * A part is started once: it leaves results/timing-<name>.started.json, and with that file there it exits with 3.
 * Start parts with a script that holds the host lock with --strict. Exits: 3 not again, 4 a process failed, 5 a file
 * changed during the run, 69 no lock. A child writes one line to stderr. Times of its contestant are in it only with
 * --mode=real. A dry or shape child writes `wall`, a guess of how long its process would take in a real run; the parent
 * adds these up per part and keeps none.
 * The clock is read around whole passes and nowhere else. A dry run reads it too, but only to find the number of steps
 * and to give up in time; no such reading is stored or printed for a contestant, only the sum of a part.
 * MIT (c) Zahary Shinikchiev <shinikchiev@yahoo.com>
 */
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, realpathSync, renameSync, writeFileSync, writeSync } from "node:fs";
import { cpus, loadavg, release } from "node:os";
import { dirname, resolve } from "node:path";
import { PerformanceObserver } from "node:perf_hooks";
import { fileURLToPath } from "node:url";
import { makeRng } from "./Oracle.mjs";
import { LIST, SEED, contestant, firstRefusal, isRefusal, openReplay, openSteady, opsFor, replayLoad, steadyLoad }
    from "./Template.mjs";

const SELF = fileURLToPath(import.meta.url);
const HERE = new URL("./", import.meta.url);
const RESULTS = new URL("results/", HERE);
export const partFile = (part) => "timing-" + part + ".json";

// --- what is run ---------------------------------------------------------------------------------
const UNITS = ["pool", "twin", "slowed", "playcanvas", "firstFit", "noop"];
const BYTES = ["poolBytes", "thingCompact", "thingNoCompact", "memoryAllocator", "humanwhocodes", "newUint8Array"];
const steady = (...sizes) => sizes.flatMap((n) => ["newest", "shuffled"].map((order) => (
    { id: order + "/" + n, who: [...UNITS, ...BYTES] })));
const replays = (trace) => [
    { id: trace + "/R", who: ["pool", "twin", "slowed", "playcanvas", "playcanvasWarm", "noop"] },
    { id: trace + "/B", who: [...BYTES, "twinBytes", "slowedBytes", "noop"] },
];
/** In the order in which they are run. */
export const PARTS = {
    "s1000": { rounds: 15, cells: steady(1000) },
    "s16-64": { rounds: 7, cells: steady(16, 64) },
    "s256-4096": { rounds: 7, cells: steady(256, 4096) },
    "s16384": { rounds: 7, cells: steady(16384) },
    "s65536": { rounds: 7, cells: steady(65536) },
    "r-khronos": { rounds: 15, trace: "khronos-real", cells: replays("khronos-real") },
    "r-nodeperf": { rounds: 15, trace: "nodeperf", cells: replays("nodeperf") },
    "slowest": { rounds: 15, cells: [{ id: "slowest/1000",
        who: ["pool", "playcanvas", "thingCompact", "memoryAllocator", "newUint8Array", "noop"] }] },
};
export const SHAPES = { processes: 8, at: 1000, who: [...UNITS, ...BYTES] };
const jobsOf = (part) => PARTS[part].cells.flatMap((c) => c.who.map((who) => c.id + "/" + who));

/** The jobs of one round, shuffled with a fixed seed. */
export function orderOf(part, round) {
    const jobs = jobsOf(part), rng = makeRng(SEED + 1000 * (1 + Object.keys(PARTS).indexOf(part)) + round);
    for (let i = jobs.length - 1; i > 0; i--) {
        const j = rng.below(i + 1);
        [jobs[i], jobs[j]] = [jobs[j], jobs[i]];
    }
    return jobs;
}

/** Every file that a number depends on, from benchmark/. */
export const FILES = [
    "Adapters.mjs", "Bench.mjs", "Count.mjs", "Foils.mjs", "Oracle.mjs", "Pool.mjs", "Template.mjs", "Timing.mjs",
    "Traces.mjs", "../Tlsf.js", "package-lock.json", "traces/MANIFEST.json", "traces/khronos-real.json.br",
    "traces/nodeperf.json.br", "results/counts.json", "results/WORK.md",
    "node_modules/@foxglove/avl/dist/AVLNode.js",
    "node_modules/@foxglove/avl/dist/AVLTree.js",
    "node_modules/@foxglove/avl/dist/index.js",
    "node_modules/@humanwhocodes/memory/dist/memory.js",
    "node_modules/@thi.ng/api/typedarray.js",
    "node_modules/@thi.ng/binary/align.js",
    "node_modules/@thi.ng/checks/is-number.js",
    "node_modules/@thi.ng/errors/assert.js",
    "node_modules/@thi.ng/errors/deferror.js",
    "node_modules/@thi.ng/errors/illegal-arguments.js",
    "node_modules/@thi.ng/malloc/api.js",
    "node_modules/@thi.ng/malloc/index.js",
    "node_modules/@thi.ng/malloc/native.js",
    "node_modules/@thi.ng/malloc/pool.js",
    "node_modules/memory-allocator/BufferRange.js",
    "node_modules/memory-allocator/MemoryAllocator.js",
    "node_modules/memory-allocator/MemoryRef.js",
    "node_modules/memory-allocator/Ranges.js",
    "node_modules/memory-allocator/index.js",
    "node_modules/playcanvas/build/playcanvas/src/core/block-allocator.js",
];
export const hashes = () => Object.fromEntries(FILES.map((f) =>
    [f, createHash("sha256").update(readFileSync(new URL(f, HERE))).digest("hex")]));
export const machine = () => ({ cpu: cpus()[0]?.model ?? "unknown", cores: cpus().length, platform: process.platform,
    arch: process.arch, os: release(), node: process.version, v8: process.versions.v8 });

// --- one process ---------------------------------------------------------------------------------
export const TIMED = 9, BATCHES = 5000, BATCH = 1000, STEPS = 20000;
const LEAST_STEPS = 500, PASS_MS = 60, WARM = { real: [8, 60], shape: [8, 8], dry: [8, 60] }, SETTLED = 1.01;
const SETUP_MS = 20000, PROCESS_MS = 30000, SLOWEST_MS = 60000, DRY_BATCHES = 100;
export const instancesAt = (n) => (n < 16384 ? 12 : 3);

class Capped extends Error {}
const breathe = () => new Promise((done) => setImmediate(done));

/**
 * All instances once, each between two readings of the clock. work: K instances; fresh() before the clock, pass(k)
 * inside it, done(k, what pass gave) after all K. row < 0: warm-up.
 */
async function turn(work, clock, times, row) {
    let sum = 0;
    work.fresh();
    for (let k = 0; k < work.K; k++) {
        const from = clock();
        const end = work.pass(k);
        const ms = clock() - from;
        if (!(ms > 0 && ms < Infinity)) throw new Error("no time: " + ms);
        work.ends[k] = end;
        if (row >= 0) times[k * TIMED + row] = ms;
        sum += ms;
    }
    for (let k = 0; k < work.K; k++) work.done(k, work.ends[k]);
    await breathe(); // promises of the pass end here
    return sum;
}

const now = () => performance.now(); // milliseconds since the process started
const counter = () => { let t = 0; return () => (t += 0.7); };

/** As many steps as a pass over all instances does in PASS_MS, at most STEPS. */
async function findSteps(work, late) {
    const least = Math.ceil(LEAST_STEPS / work.K);
    work.steps = least;
    for (let i = 0; i < 12; i++) {
        late();
        const ms = await turn(work, now, null, -1);
        const next = Math.max(least, Math.min(STEPS, Math.floor(work.steps * Math.min(8, PASS_MS / ms))));
        const near = Math.abs(next - work.steps) < 0.1 * work.steps;
        work.steps = next;
        if (near) return;
    }
}

/** Warm until three passes in a row differ by under 1% and the driver is on TurboFan. settled: the first of the two. */
export async function warmUp(work, clock, mode, late, tier) {
    const [least, most] = WARM[mode], last = [];
    let warm = 0, settled = false;
    while (warm < most && !(settled && tier() === "TurboFan")) {
        late();
        last.push(await turn(work, clock, null, -1));
        warm++;
        const three = last.slice(-3);
        settled = warm >= least && three.length === 3 && Math.max(...three) < SETTLED * Math.min(...three);
    }
    return { warm, settled };
}

function steadyWork(c, load, order, K, late) {
    const sizes = load.sizes.map(c.size), inst = Array.from({ length: K }, () => openSteady(c, load, late));
    const at = Int32Array.from({ length: K }, (_, k) => Math.floor(k * LIST / K));
    const work = {
        K, steps: 0, ends: new Int32Array(K), fresh() {},
        pass: (k) => c[order](inst[k].m, sizes, load.picks, inst[k].live, at[k], work.steps),
        done(k, end) {
            const want = (at[k] + work.steps) & (LIST - 1);
            if (end !== want) throw new Error("the driver did not do its steps: at " + end + ", not " + want);
            at[k] = end;
        },
        books(want) {
            for (const { m } of inst) {
                const held = c.held === null ? want : c.held(m);
                if (held !== want) throw new Error("live blocks: " + held + ", not " + want);
            }
        },
        drain() {
            for (const { m, live } of inst) for (let i = 0; i < load.n; i++) c.setUpFree(m, live[i], i);
        },
    };
    work.books(load.n);
    return work;
}

/** A new instance per pass. One of the old ones stays, so that no hidden class of the module dies between passes. */
function replayWork(c, load, ends) {
    if (ends?.length !== load.seeds.length) throw new Error("a replay needs --ends, one per seed");
    const ops = load.seeds.map((s) => opsFor(c, s.ops)), live = load.seeds.map((s) => new Array(s.ids).fill(0));
    const asked = ops.map((o, k) => o.subarray(0, ends[k]).filter((v) => v > 0).length);
    let m = [];
    const work = {
        K: ops.length, ends: new Int32Array(ops.length), old: null,
        fresh() {
            work.old = m[0];
            m = ops.map((_, k) => openReplay(c, load, asked[k]));
            globalThis.gc(); // what the harness dropped is not collected inside the clock
        },
        pass: (k) => c.replay(m[k], ops[k], live[k], ends[k]),
        done(k, end) {
            if (end !== asked[k]) throw new Error("the driver made " + end + " requests, not " + asked[k]);
            const want = 2 * asked[k] - ends[k], held = c.held === null ? want : c.held(m[k]);
            if (held !== want) throw new Error("live blocks after the replay: " + held + ", not " + want);
            const made = c.nodes === undefined ? 0 : c.nodes(m[k]) - asked[k] - 1; // one is there from the start
            if (made !== 0) throw new Error("the replay made nodes, or they were not filled: " + made);
        },
    };
    return work;
}

/** at: when a batch began, ms: how long it took, gc: [when, how long, kind] of the collections V8 reported. */
async function slowest(work, clock, late, mode) {
    const batches = mode === "real" ? BATCHES : DRY_BATCHES, gc = [];
    const at = new Float64Array(batches), to = new Float64Array(batches);
    const seen = new PerformanceObserver((list) => gc.push(...list.getEntries()));
    seen.observe({ entryTypes: ["gc"] });
    work.steps = BATCH;
    for (let i = 0; i < batches; i++) {
        at[i] = clock();
        const end = work.pass(0);
        to[i] = clock();
        work.done(0, end);
        if (i % 500 === 499) late();
    }
    for (let i = 0; i < 3; i++) await breathe();
    gc.push(...seen.takeRecords());
    seen.disconnect();
    if (mode !== "real") {
        const made = Array.from({ length: BATCHES }, (_, i) => i);
        return { at: made, ms: made.map(() => 0.7), gc: [], seen: gc.length };
    }
    return {
        at: Array.from(at, (t) => t - at[0]), ms: Array.from(at, (t, i) => to[i] - t),
        gc: gc.map((e) => [e.startTime - at[0], e.duration, e.detail.kind]),
    };
}

/** V8's name for the code that a function runs on. Made on demand: every child has the flag for it, the parent not. */
let ask = null;
const tierOf = (f) => (ask ??= new Function("f", "return %ActiveTierIsTurbofan(f) ? 'TurboFan' : "
    + "%ActiveTierIsMaglev(f) ? 'Maglev' : 'neither'"))(f);

async function measure(job, mode, ends, cap) {
    const [kind, where, who] = job.split("/"), c = await contestant(who), real = mode === "real";
    const limit = kind === "slowest" ? SLOWEST_MS : PROCESS_MS;
    const by = (ms, what) => () => {
        if (now() > Math.min(cap, ms)) throw new Capped(what + " over " + Math.min(cap, ms) / 1000 + " s");
    };
    const late = by(limit, "the process");
    const replay = where === "R" || where === "B", n = replay ? 0 : Number(where);
    const order = kind === "newest" ? "newest" : "shuffled", K = kind === "slowest" ? 1 : instancesAt(n);
    const work = replay ? replayWork(c, replayLoad(kind), ends)
        : steadyWork(c, steadyLoad(n), order, K, by(SETUP_MS, "the set-up"));
    globalThis.gc();
    if (!replay) await findSteps(work, late);
    const begun = now(), clock = real ? now : counter(), driver = c[replay ? "replay" : order];
    const out = await warmUp(work, clock, mode, late, () => tierOf(driver));
    if (mode === "shape") out.warmTier = tierOf(driver);
    // dry: the number of steps would tell a time
    const steps = replay ? ends : new Array(work.K).fill(real ? work.steps : STEPS);
    if (kind === "slowest") {
        const from = now();
        Object.assign(out, await slowest(work, clock, late, mode));
        out.wall = [out.warm, 60].map((w) =>
            begun + w * (from - begun) / out.warm + (now() - from) * BATCHES / DRY_BATCHES);
    } else {
        const times = new Float64Array(work.K * TIMED);
        for (let row = 0; row < TIMED; row++) {
            late();
            await turn(work, clock, times, row);
        }
        out.times = steps.map((_, k) => Array.from(times.subarray(k * TIMED, (k + 1) * TIMED)));
        out.wall = [out.warm, 60].map((w) =>
            Math.min(limit, begun + (w + TIMED) * (now() - begun) / (out.warm + TIMED)));
    }
    late();
    out.tier = tierOf(driver);
    out.steps = steps;
    if (!replay) {
        work.books(n);
        if (!real) {
            work.drain();
            work.books(0);
        }
    }
    if (real) delete out.wall;
    return out;
}

/** Ends of the replays: the first op that somebody in the table refuses. Compared with the counted pages. */
async function cuts(trace) {
    const load = replayLoad(trace), out = {};
    const counted = JSON.parse(readFileSync(new URL("counts.json", RESULTS), "utf8"));
    for (const [group, table] of [["R", "R4"], ["B", "B1"]]) {
        const { who } = Object.values(PARTS).flatMap((p) => p.cells).find((c) => c.id === trace + "/" + group);
        const ends = load.seeds.map((s) => s.ops.length);
        for (const name of who.filter((w) => w !== "noop" && w !== "newUint8Array")) {
            const c = await contestant(name);
            const known = name.replace(/^(pool|twin|slowed)(Bytes)?$/, "pool").replace(/Warm$/, "");
            const row = counted.rows.find((r) => r.section === "B-3" && r.table === table && r.trace === trace
                && r.contestant === known);
            load.seeds.forEach((s, k) => {
                const at = firstRefusal(c, load, s), seed = row?.seeds.find((x) => x.seed === s.seed);
                const want = seed === undefined ? NaN : seed.refused ? seed.op - 1 : s.ops.length;
                if (at !== want) throw new Error(trace + ", " + name + ", seed " + s.seed + ": refuses at " + at
                    + ", counts.json has " + want);
                if (at < ends[k]) ends[k] = at;
            });
        }
        out[group] = ends;
    }
    return out;
}

const TAG = "BENCH ";
const { NODE_OPTIONS, NODE_COMPILE_CACHE, NODE_V8_COVERAGE, ...ENV } = process.env;
async function child(options) {
    const job = options.child, mode = options.mode ?? "dry", out = { job };
    if (!Object.hasOwn(WARM, mode)) throw new Error("no mode " + mode);
    if (job.startsWith("cuts/")) {
        Object.assign(out, { outcome: "ok", cuts: await cuts(job.slice(5)) });
    } else {
        const ends = options.ends?.split(",").map(Number) ?? null, cap = Number(options.cap ?? Infinity);
        try {
            Object.assign(out, { outcome: "ok" }, await measure(job, mode, ends, cap));
        } catch (e) {
            if (e instanceof Capped) Object.assign(out, { outcome: "capped", why: e.message });
            else if (isRefusal(job.split("/")[2], e)) Object.assign(out, { outcome: "refused", why: e.message });
            else throw e;
            if (mode !== "real") out.wall = [now(), now()];
        }
    }
    writeSync(2, TAG + JSON.stringify(out) + "\n");
}

// --- many processes ------------------------------------------------------------------------------
function spawnChild(job, mode, ends, flags = []) {
    const limit = (job.startsWith("cuts/") ? 120000 : job.startsWith("slowest/") ? SLOWEST_MS : PROCESS_MS) + 15000;
    const p = spawnSync(process.execPath, ["--expose-gc", "--allow-natives-syntax", ...flags, SELF, "--child=" + job,
        "--mode=" + mode, ...(ends === null ? [] : ["--ends=" + ends])], { encoding: "utf8", timeout: limit,
        killSignal: "SIGKILL", maxBuffer: 1 << 29, env: ENV });
    if (p.error?.code === "ETIMEDOUT" && !job.startsWith("cuts/")) {
        const why = "stopped from outside after " + limit / 1000 + " s";
        return { job, outcome: "capped", why, wall: [limit, limit] };
    }
    const lines = (p.stderr ?? "").split("\n").filter((l) => l.startsWith(TAG));
    if (p.status !== 0 || lines.length !== 1) {
        throw new Error(job + " ended with " + (p.status ?? p.signal) + "\n" + (p.stderr ?? "").slice(0, 2000));
    }
    return { ...JSON.parse(lines[0].slice(TAG.length)), stdout: p.stdout };
}

/** Other `node` processes with 10% CPU or more. */
function busy() {
    const p = spawnSync("ps", ["-Ao", "pid=,ppid=,pcpu=,comm="], { encoding: "utf8" });
    if (p.status !== 0) return ["ps failed"];
    const line = /^\s*(\d+)\s+(\d+)\s+([\d.]+)\s+(.+)$/;
    const all = p.stdout.split("\n").map((l) => line.exec(l)).filter((m) => m !== null);
    const parent = new Map(all.map((m) => [m[1], m[2]])), mine = new Set();
    for (let pid = String(process.pid); pid !== undefined && !mine.has(pid); pid = parent.get(pid)) mine.add(pid);
    return all.filter((m) => m[4].trim().split("/").pop() === "node" && Number(m[3]) >= 10 && !mine.has(m[1]))
        .map((m) => m[1] + " " + m[3] + "%");
}

const headOf = (part, dry) => ({ part, dry, date: new Date().toISOString(), machine: machine(),
    host: process.env.QUIET_LOCK_HOST ?? "unknown", why: process.env.QUIET_LOCK_WHY ?? "", files: hashes() });

/**
 * A contestant that gave no number in a cell once (capped or refused) has none there: later rounds do not start it
 * again. `wall` of a dry run: what the part would take, least and most, from the sums over its processes.
 */
function runPart(part, dry, ends) {
    const { rounds } = PARTS[part], out = { load1: [loadavg()[0]], ends, rounds: [], rows: [] }, gone = new Map();
    const wall = [0, 0];
    for (let round = 0; round < (dry ? 1 : rounds); round++) {
        orderOf(part, round).forEach((job, place) => {
            const row = { round, place, job }, [kind, group] = job.split("/");
            if (gone.has(job)) {
                out.rows.push({ ...row, outcome: gone.get(job), why: "not started again" });
                return;
            }
            const r = spawnChild(job, dry ? "dry" : "real", ends === null || kind === "slowest" ? null : ends[group]);
            delete r.stdout;
            if (r.outcome !== "ok") gone.set(job, r.outcome);
            if (dry) for (const i of [0, 1]) wall[i] += r.wall[i] * (r.outcome === "ok" ? rounds : 1);
            delete r.wall;
            out.rows.push({ ...row, ...r });
        });
        out.rounds.push({ load1: loadavg()[0], busy: busy() });
    }
    out.load1.push(loadavg()[0]);
    return { out, wall };
}
const endsOf = (part) => (PARTS[part].trace === undefined ? null
    : spawnChild("cuts/" + PARTS[part].trace, "dry", null).cuts);
const text = (raw) => JSON.stringify({ ...raw, rows: null }).slice(0, -1).replace(/,?"rows":null/, "")
    + ',"rows":[\n' + raw.rows.map((r) => JSON.stringify(r)).join(",\n") + "\n]}\n";

function realPart(part) {
    const file = new URL(partFile(part), RESULTS), mark = new URL("timing-" + part + ".started.json", RESULTS);
    if (existsSync(file) || existsSync(mark)) {
        console.error(part + ": " + (existsSync(file) ? "is there" : "began and broke off") + "; it is not run again");
        return 3;
    }
    if (process.env.QUIET_LOCK_HOST === undefined) {
        console.error(part + ": the host lock is not held; nothing was run");
        return 69;
    }
    const head = headOf(part, false), ends = endsOf(part); // before the mark: a missing file costs no part
    writeFileSync(mark, JSON.stringify({ date: head.date, pid: process.pid }) + "\n", { flag: "wx" });
    const { out } = runPart(part, false, ends);
    if (JSON.stringify(hashes()) !== JSON.stringify(head.files)) {
        console.error(part + ": a file changed during the run; nothing is kept");
        return 5;
    }
    const tmp = new URL(partFile(part) + ".tmp", RESULTS);
    writeFileSync(tmp, text({ ...head, ended: new Date().toISOString(), ...out }));
    renameSync(tmp, file);
    console.log(part + ": whole, " + out.rows.length + " rows");
    return 0;
}

function dryRun(parts, target) {
    const all = {};
    for (const part of parts) {
        const from = now(), { out, wall } = runPart(part, true, endsOf(part));
        all[part] = { ...headOf(part, true), ended: new Date().toISOString(), ...out };
        const count = (what) => out.rows.filter((r) => r.outcome === what).length;
        console.log(part + ": " + out.rows.length + " processes in " + ((now() - from) / 1000).toFixed(0)
            + " s, capped " + count("capped") + ", refused " + count("refused") + ", not on TurboFan at the end "
            + out.rows.filter((r) => r.outcome === "ok" && r.tier !== "TurboFan").length + "; the whole part, nominal: "
            + wall.map((ms) => (ms / 60000).toFixed(1)).join(" to ") + " min");
    }
    writeFileSync(target, JSON.stringify(all) + "\n");
}

// --- which calls are left ------------------------------------------------------------------------
/** One thread compiles, so that the lines of two compilations do not mix. */
const TRACE = ["--trace-turbo-inlining", "--concurrent-turbofan-max-threads=1"];
const INLINED = /^Inlining \S+ \{\S+ <SharedFunctionInfo ?(.*?)>\} into (\S+) \{\S+ <SharedFunctionInfo ?(.*?)>\}/;
const TARGET = /^(?: *- target:|Cannot consider|Not considering|Considering) .*?<SharedFunctionInfo ?(.*?)>\}/;
/** Names that belong to the harness, not to a contestant. */
const OWN = new Set(["", "setUpAlloc", "setUpFree", "u32", "below", "bytes", "mix", "late", "size", "pass", "turn",
    "done", "held", "openSteady", "drain", "books", "listStats", "wrappedFn"]);
/**
 * From V8's trace. built: what is built into the last code of the driver `root`, in order. calls: other functions that
 * TurboFan compiled on their own or looked at and built in nowhere. A line that cannot be read stops it.
 */
export function shapeOf(trace, root) {
    const by = new Map(), roots = new Set(), inside = new Set(), looked = new Set();
    let last = "";
    for (const line of trace.split("\n")) {
        const target = TARGET.exec(line);
        if (target !== null) looked.add(target[1]);
        if (!line.includes("Inlining 0x")) continue;
        const m = INLINED.exec(line);
        if (m === null) throw new Error("a line of the trace cannot be read: " + line.slice(0, 200));
        const key = m[3] + " " + m[2];
        if (!by.has(key)) by.set(key, []);
        by.get(key).push(m[1]);
        inside.add(m[1]);
        roots.add(m[3]);
        if (m[3] === root) last = key;
    }
    const built = by.get(last) ?? [];
    const calls = [...roots, ...[...looked].filter((f) => !inside.has(f))];
    return { built, calls: [...new Set(calls)].filter((f) => f !== root && !OWN.has(f) && !built.includes(f)).sort() };
}

function traceShape(target) {
    const rows = [], head = headOf("shape", false);
    for (const who of SHAPES.who) {
        for (let i = 0; i < SHAPES.processes; i++) {
            const order = i & 1 ? "shuffled" : "newest", job = order + "/" + SHAPES.at + "/" + who;
            const r = spawnChild(job, "shape", null, TRACE);
            if (r.outcome !== "ok") throw new Error(job + ": " + r.why);
            // without this, "nothing is built in" could also mean that TurboFan never compiled the driver
            if (r.tier !== "TurboFan") throw new Error(job + ": the driver ends on " + r.tier);
            rows.push({ job, tier: r.warmTier, ...shapeOf(r.stdout, order) });
        }
    }
    writeFileSync(target, text({ ...head, rows }));
    console.log("shape: " + rows.length + " processes, not timed");
}

// --- program -------------------------------------------------------------------------------------
function list() {
    let all = 0;
    for (const [part, { rounds, cells }] of Object.entries(PARTS)) {
        const each = jobsOf(part).length;
        all += each * rounds;
        console.log(part + ": " + rounds + " rounds of " + each + " = " + rounds * each + " processes");
        for (const c of cells) console.log("    " + c.id + ": " + c.who.join(", "));
    }
    console.log("shape: " + SHAPES.who.length * SHAPES.processes + " processes, not timed");
    console.log("in all " + all + " timed processes");
}

async function main() {
    const options = {};
    for (const arg of process.argv.slice(2)) {
        const m = /^--(list|dry|trace-shape|part|out|child|mode|ends|cap)(?:=(.+))?$/.exec(arg);
        if (m === null) throw new Error("unknown option " + arg);
        options[m[1]] = m[2] ?? "";
    }
    const { part, out } = options;
    if (part !== undefined && !Object.hasOwn(PARTS, part)) throw new Error("no part " + part);
    if (options.child !== undefined) return child(options);
    if (options.list !== undefined) return list();
    if (options["trace-shape"] !== undefined) {
        const target = out ?? fileURLToPath(new URL(partFile("shape"), RESULTS));
        if (existsSync(target)) throw new Error(target + " is there");
        return traceShape(target);
    }
    if (options.dry !== undefined) {
        const inside = !out || realpathSync(dirname(resolve(out))) + "/" === fileURLToPath(RESULTS);
        if (inside) throw new Error("--dry wants --out outside results/");
        return dryRun(part === undefined ? Object.keys(PARTS) : [part], out);
    }
    if (part === undefined) throw new Error("say --list, --part=, --trace-shape, --dry or --child=");
    try {
        process.exitCode = realPart(part);
    } catch (e) {
        console.error(part + ": " + e.message);
        process.exitCode = 4;
    }
}

if (process.argv[1] !== undefined && realpathSync(process.argv[1]) === SELF) await main();
