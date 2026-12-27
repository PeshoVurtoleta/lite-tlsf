// Row T01, STATISTICAL: the time of an alloc + free pair, where the first search of alloc hits, does not grow
// with the number of live blocks. An alloc whose first search misses may read its whole class: row O02 shows that.
//
//   node bench/gate/witness.mjs             15 processes, well under a minute. Exit 0 pass, 1 fail, 2 no verdict
//   node bench/gate/witness.mjs --selftest  the rules on made-up numbers, nothing is timed
//
// Its place is hosted CI, .github/workflows/statistical.yml, started by hand. 2 is never a pass and is not run again to
// get another answer. The proof that the work per call is bounded lies in test/: no loop (O01) and the count of
// table entries (O02, O03). This is the witness on a clock. It says nothing about speed.
//
// The load. N live blocks of 1 unit with a free range between any two, in 64 size classes, so a class holds N / 64
// ranges. A lap asks once for every class: every other time for the exact size, else for one unit less, which has to
// come from the class above, is cut and grows together again. After a lap the instance is as before. The ranges a lap
// touches lie side by side in the tables for every N: a larger N means longer lists and tables, not more memory read.
// So a growing time is work, not the cache. A program that jumps between many blocks will see its caches.
//
// The rules. One process times all sizes in turn, in one compiled piece of code: 21 passes each, median. Figure = the
// time at N over the time at 256 in the same process; median of 15 processes, with the 4th and 12th smallest as its
// 96.5% interval.
//   2 if a time is missing, if the twin (256 against 256) leaves 0.95 .. 1.05, or if the control does not fail. The
//     control is the engine with the planted fault scan-own-class of row O02: it reads its whole class.
//   1 if the interval of any N lies above 1.10.   0 if every interval ends at or below 1.10.   2 otherwise.
// MIT (c) Zahary Shinikchiev <shinikchiev@yahoo.com>
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { cpus, loadavg } from "node:os";
import { fileURLToPath } from "node:url";
import { variant } from "../../test/lib/make.mjs";
import faults from "../../test/lib/mutants/cost.mjs";
import { RangeAllocator, SUBJECT } from "../../test/lib/subject.mjs"; // Tlsf.js, unless TLSF_SUBJECT names another

const SIZES = [256, 1024, 4096, 32768];
const PROCESSES = 15, PASSES = 21, WARM = 30;
const LAPS = 100; // one entry gives 32 handles per lap; at 32,768 it has 4,095, so LAPS = 127 would wear it out
const BOUND = 1.10, TWIN = [0.95, 1.05];
const CLASSES = Int32Array.from({ length: 64 }, (_, k) => (k < 32 ? 64 + 2 * k : 128 + 4 * (k - 32)));

function build(T, n) {
    let length = n;
    for (let i = 0; i < n; i++) length += CLASSES[i & 63];
    const t = new T(length, 2 * n), holes = []; // 2 n blocks live during the set-up
    for (let i = 0; i < n; i++) {
        holes.push(t.alloc(CLASSES[i & 63]));
        t.alloc(1);
    }
    for (const h of holes) t.free(h);
    if (t.liveBlocks !== n || t.freeBlocks !== n || t.maxBlocks !== 2 * n) throw new Error("set-up of " + n);
    return t;
}

function laps(t, count) {
    let sum = 0;
    for (let l = 0; l < count; l++) {
        for (let k = 0; k < 64; k++) {
            const h = t.alloc(CLASSES[k] - (k & 1));
            sum = (sum + h) | 0; // a refusal would make free() throw
            t.free(h);
        }
    }
    return sum;
}

const median = (v) => v.slice().sort((a, b) => a - b)[v.length >> 1]; // odd lengths only

/** ns per pair, median pass, for every entry of `sizes`. */
function time(T, sizes) {
    const seen = sizes.map(() => []);
    for (let p = -WARM; p < PASSES; p++) {
        for (let j = 0; j < sizes.length; j++) {
            const i = (j * (p & 1 ? 1 : sizes.length - 1) + p + WARM) % sizes.length; // every size in every place
            const t = build(T, sizes[i]);
            laps(t, 1);
            const from = performance.now();
            laps(t, LAPS);
            const ns = (performance.now() - from) * 1e6 / (LAPS * 64);
            if (t.liveBlocks !== sizes[i] || t.freeBlocks !== sizes[i] || t.maxBlocks !== 2 * sizes[i]) {
                throw new Error("the load left a trace");
            }
            if (p >= 0) seen[i].push(ns);
        }
    }
    return seen.map(median);
}

export function judge(rows) {
    const figure = (of) => {
        const v = rows.map(of).sort((a, b) => a - b);
        return { mid: v[7], lo: v[3], hi: v[11] };
    };
    const twin = figure((r) => r.engine[SIZES.length] / r.engine[0]);
    const control = figure((r) => r.control[1] / r.control[0]);
    const grown = SIZES.slice(1).map((n, i) => ({ n, ...figure((r) => r.engine[i + 1] / r.engine[0]) }));
    let rc, why;
    if (rows.length !== PROCESSES) [rc, why] = [2, rows.length + " of " + PROCESSES + " processes"];
    else if (!rows.every(({ engine: e, control: c }) => e.length === SIZES.length + 1 && c.length === 2 &&
        [...e, ...c].every((x) => x > 0 && x < Infinity))) [rc, why] = [2, "a time is missing"];
    else if (twin.lo < TWIN[0] || twin.hi > TWIN[1]) [rc, why] = [2, "the twin differs from itself: too much noise"];
    else if (control.lo <= BOUND) [rc, why] = [2, "the control did not fail, so this gate sees nothing here"];
    else if (grown.some((g) => g.lo > BOUND)) [rc, why] = [1, "the time grows with the number of blocks"];
    else if (grown.every((g) => g.hi <= BOUND)) [rc, why] = [0, "no growth above the bound"];
    else [rc, why] = [2, "an interval holds the bound"];
    return { rc, why, twin, control, grown };
}

function selftest() {
    const rows = (e, { twin = 1, control = 9, noise = 0, n = PROCESSES } = {}) => Array.from({ length: n }, (_, i) => {
        const z = 1 + noise * (i - 7) / 7;
        return { engine: [20, 20 * e[0], 20 * e[1], 20 * e[2] * z, 20 * twin], control: [20, 20 * control] };
    });
    const cases = [
        [0, rows([1, 1, 1])], [0, rows([1, 1, 1.05])], [1, rows([1, 1, 1.2])], [1, rows([1, 1.2, 1])],
        [1, rows([1.1, 1.3, 1.88])], [2, rows([1, 1, 1.1], { noise: 0.2 })], [2, rows([1, 1, 1], { twin: 1.08 })],
        [2, rows([1, 1, 1], { control: 1 })], [2, rows([1, 1, 1.2], { control: 1.05 })],
        [2, rows([1, 1, 1], { n: 14 })], [2, rows([1, 1, NaN])],
        [2, [...rows([1, 1, 1], { n: 14 }), { engine: [20, 20, null, 20, 20], control: [20, 180] }]],
    ];
    cases.forEach(([want, r], i) => {
        const got = judge(r);
        if (got.rc !== want) throw new Error("selftest " + i + ": want " + want + ", got " + got.rc + ", " + got.why);
    });
    console.log("witness selftest: " + cases.length + " of " + cases.length + " as expected");
}

async function child() {
    const Control = (await variant(faults.find((m) => m.name === "scan-own-class").edits, "scan-own-class"))
        .RangeAllocator;
    const engine = time(RangeAllocator, [...SIZES, SIZES[0]]); // the last one is the twin
    const control = time(Control, [SIZES[0], SIZES[SIZES.length - 1]]);
    console.log(JSON.stringify({ engine, control }));
}

function main() {
    const self = fileURLToPath(import.meta.url), rows = [], from = Date.now();
    const sha = createHash("sha256").update(readFileSync(SUBJECT)).digest("hex");
    const quiet = process.env.QUIET_LOCK_HOST === "quiet", hosted = process.env.GITHUB_ACTIONS === "true";
    console.log("T01 " + new Date().toISOString() + ", node " + process.version + ", " + process.platform + "-" +
        process.arch + ", " + (cpus()[0]?.model ?? "cpu unknown") + ", load1 " + loadavg()[0].toFixed(2) +
        ", engine " + sha.slice(0, 8) + ", " + (hosted ? "hosted" : quiet ? "local, quiet" :
        "local, NOT QUIET: a first look only"));
    for (let i = 0; i < PROCESSES; i++) {
        const p = spawnSync(process.execPath, [self, "--child"], { encoding: "utf8", timeout: 120000 });
        if (p.status !== 0) {
            console.log("process " + i + " ended with " + (p.status ?? p.signal) + "\n" + p.stderr + "NO VERDICT");
            return 2;
        }
        rows.push(JSON.parse(p.stdout));
    }
    const r = judge(rows), show = (f) => f.mid.toFixed(3) + " (" + f.lo.toFixed(3) + " .. " + f.hi.toFixed(3) + ")";
    console.log("256 live blocks: " + median(rows.map((x) => x.engine[0])).toFixed(1) + " ns per pair");
    for (const g of r.grown) console.log("time at " + g.n + " / time at 256: " + show(g));
    console.log("twin, 256 / 256: " + show(r.twin) + "\ncontrol scan-own-class, " + SIZES[SIZES.length - 1] +
        " / 256: " + show(r.control) + "\n" + ["PASS", "FAIL", "NO VERDICT"][r.rc] + ": " + r.why + ". Bound " +
        BOUND.toFixed(2) + ", " + PROCESSES + " processes, " + Math.round((Date.now() - from) / 1000) + " s, load1 " +
        loadavg()[0].toFixed(2));
    return r.rc;
}

if (process.argv[2] === "--child") await child();
else if (process.argv[2] === "--selftest") selftest();
else if (process.argv.length === 2) process.exitCode = main();
else {
    console.error("usage: node bench/gate/witness.mjs [--selftest]");
    process.exitCode = 64;
}
