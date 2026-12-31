/**
 * Timing.mjs -- from the raw files of Bench.mjs to results/TIMING.md. Runs no contestant and reads no clock.
 *
 *   node Timing.mjs                                 all parts, or it names the missing ones and writes nothing
 *   node Timing.mjs --partial --out=F [--raw=DIR]   what there is; never to results/TIMING.md
 *   node Timing.mjs --selftest                      the rules on made-up numbers
 *
 * What a word means and what voids it: METHODOLOGY.md. A ratio is always time of the pool / time of the other one.
 * Anything missing, zero, not finite, out of order or made with other files stops it: exit 1, nothing is written.
 * MIT (c) Zahary Shinikchiev <shinikchiev@yahoo.com>
 */
import { existsSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { BATCH, BATCHES, PARTS, SHAPES, STEPS, TIMED, hashes, instancesAt, machine, orderOf, partFile }
    from "./Bench.mjs";
import { makeRng } from "./Oracle.mjs";
import { SEED } from "./Template.mjs";

const RESULTS = new URL("results/", import.meta.url);
const DRAWS = 10000, MARK = 0.05, TWIN = [0.98, 1.02], SLOWED = 1.05, FLOOR = 2, PLACE = [0.90, 1.10];
const LEVEL_GAP = 0.03, LEVEL_LEAST = 3, NOISY_ROUNDS = 0.10;
const RANGES = ["playcanvas", "firstFit"], CANVASES = ["playcanvas", "playcanvasWarm"];
const TIERS = ["TurboFan", "Maglev", "neither"];
const BYTES = ["thingCompact", "thingNoCompact", "memoryAllocator", "humanwhocodes", "newUint8Array"];
const LABEL = { firstFit: "firstFit (control)", newUint8Array: "`new Uint8Array(n)`" };
const label = (who) => LABEL[who] ?? who;

// --- statistics ----------------------------------------------------------------------------------
export function median(v) {
    const s = Array.from(v).sort((a, b) => a - b), h = s.length >> 1;
    return s.length & 1 ? s[h] : (s[h - 1] + s[h]) / 2;
}

/** DRAWS samples of k places with replacement, the same ones for every ratio of k rounds. */
const samples = new Map();
function drawsOf(k) {
    if (!samples.has(k)) {
        const rng = makeRng(SEED);
        samples.set(k, Uint8Array.from({ length: DRAWS * k }, () => rng.below(k)));
    }
    return samples.get(k);
}

/**
 * Median over the rounds of a / b of the same round, with its 95% bootstrap interval. k is odd. A draw names places in
 * the sorted ratios and not rounds: the same bootstrap, but the interval then ends at the same two places in every cell
 * of k rounds. With draws of rounds a cell could get the next place by the luck of the draw, and with it another word.
 */
export function ratio(a, b) {
    const k = a.length, r = a.map((x, i) => x / b[i]), draws = drawsOf(k), mids = new Float64Array(DRAWS);
    const sorted = r.slice().sort((x, y) => x - y), hits = new Uint8Array(k);
    for (let d = 0; d < DRAWS; d++) {
        hits.fill(0);
        for (let i = 0; i < k; i++) hits[draws[d * k + i]]++;
        let at = -1;
        for (let seen = 0; seen <= k >> 1; seen += hits[at]) at++;
        mids[d] = sorted[at];
    }
    mids.sort();
    return { mid: median(r), lo: mids[DRAWS / 40], hi: mids[DRAWS - DRAWS / 40 - 1] };
}

export const wordOf = (r, mark) => (r.hi < 1 - mark ? "faster" : r.lo > 1 + mark ? "slower" : "no clear difference");

/** Two groups of processes: the largest gap between neighbours, if it is over 3% with 3 or more on either side. */
export function levels(v) {
    const s = v.slice().sort((a, b) => a - b);
    let at = -1, gap = LEVEL_GAP;
    for (let i = LEVEL_LEAST; i + LEVEL_LEAST <= s.length; i++) {
        if (s[i] / s[i - 1] - 1 > gap) [at, gap] = [i, s[i] / s[i - 1] - 1];
    }
    return at < 0 ? null : [s.slice(0, at), s.slice(at)].map((g) => ({ processes: g.length, mid: median(g) }));
}

// --- reading: everything is as it has to be, or it throws ----------------------------------------
const good = (x) => typeof x === "number" && x > 0 && x < Infinity;

function checkRow(row, part, where, ends) {
    const bad = (why) => { throw new Error(where + ": " + why); };
    if (row.outcome === "capped" || row.outcome === "refused") {
        if (row.times !== undefined || row.ms !== undefined) bad(row.outcome + ", and has times");
        return;
    }
    if (row.outcome !== "ok") bad("outcome " + row.outcome);
    if (typeof row.settled !== "boolean" || !(row.warm >= 8 && row.warm <= 60)) bad("no warm-up");
    if (!TIERS.includes(row.tier)) bad("no tier of the driver");
    const [kind, at] = row.job.split("/");
    if (kind === "slowest") {
        if (row.ms?.length !== BATCHES || row.at?.length !== BATCHES || !row.ms.every(good)) bad("a time is missing");
        if (!Array.isArray(row.gc)) bad("no list of collections");
        return;
    }
    const K = PARTS[part].trace === undefined ? instancesAt(Number(at)) : 12;
    if (row.steps?.length !== K || !row.steps.every((s) => Number.isInteger(s) && s > 0)) bad("no steps");
    if (PARTS[part].trace !== undefined && !sameText(row.steps, ends?.[at])) bad("not the calls of this replay");
    const whole = (t) => t?.length === TIMED && t.every(good);
    if (row.times?.length !== K || !row.times.every(whole)) bad("a time is missing");
}

const sameText = (a, b) => JSON.stringify(a) === JSON.stringify(b);
function checkHead(raw, part, here) {
    const bad = (why) => { throw new Error(part + ": " + why); };
    if (raw.part !== part || raw.dry !== false) bad("not the raw file of a real run of this part");
    for (const [file, sha] of Object.entries(here.files)) {
        if (raw.files?.[file] !== sha) bad("made with another " + file);
    }
    if (Object.keys(raw.files).length !== Object.keys(here.files).length) bad("made with another list of files");
    if (!sameText(raw.machine, here.machine)) bad("made on another machine or Node: " + JSON.stringify(raw.machine));
}

function checkPart(raw, part, here) {
    checkHead(raw, part, here);
    const { rounds } = PARTS[part], want = [];
    for (let round = 0; round < rounds; round++) {
        orderOf(part, round).forEach((job, place) => want.push(round + " " + place + " " + job));
    }
    if (raw.rounds?.length !== rounds || typeof raw.ended !== "string") throw new Error(part + ": not whole");
    if (!sameText(want, raw.rows.map((r) => r.round + " " + r.place + " " + r.job))) {
        throw new Error(part + ": not every process once, in the order that the seed gives");
    }
    for (const row of raw.rows) checkRow(row, part, part + ", round " + row.round + ", " + row.job, raw.ends);
}

/** ns per pair, or per call in a replay: median over the instances of their median pass. */
export const figure = (row) => median(row.times.map((t, k) => median(t) * 1e6 / row.steps[k]));

// --- judging -------------------------------------------------------------------------------------
/** Not quiet at the start, or another busy node process in more than a tenth of the rounds. */
const isNoisy = (raw) => raw.host !== "quiet"
    || raw.rounds.filter((r) => r.busy.length > 0).length > NOISY_ROUNDS * raw.rounds.length;

/** One cell: figures per contestant and round, the controls, a ratio and a word per rival. */
function judgeCell(id, who, rows, noisy) {
    const cell = { id, runs: {}, gone: {}, rivals: {}, why: [], unsettled: {} };
    for (const w of who) {
        const mine = rows.filter((r) => r.job === id + "/" + w), out = mine.find((r) => r.outcome !== "ok");
        if (out === undefined) cell.runs[w] = mine.map(figure);
        else cell.gone[w] = out.outcome + ": " + out.why; // the first one has the reason, later ones were not started
        const late = mine.filter((r) => r.outcome === "ok" && !r.settled).length;
        if (late > 0) cell.unsettled[w] = late + " of " + mine.length;
    }
    const own = who.includes("twinBytes") ? ["poolBytes", "twinBytes", "slowedBytes"] : ["pool", "twin", "slowed"];
    const { runs } = cell;
    let mark = MARK;
    if ([...own, "noop"].every((w) => runs[w] !== undefined)) {
        cell.twin = ratio(runs[own[1]], runs[own[0]]);
        cell.slowed = ratio(runs[own[2]], runs[own[0]]);
        mark = Math.max(MARK, Math.abs(cell.twin.lo - 1), Math.abs(cell.twin.hi - 1));
        const over = Object.keys(runs).filter((w) => w !== "noop")
            .map((w) => ({ w, times: median(runs[w].map((t, i) => t / runs.noop[i])) }));
        cell.floor = over.reduce((a, b) => (b.times < a.times ? b : a));
        if (!(cell.twin.mid >= TWIN[0] && cell.twin.mid <= TWIN[1])) cell.why.push("twin off");
        if (!(cell.slowed.lo > SLOWED)) cell.why.push("slowed control not seen");
        if (!(cell.floor.times >= FLOOR)) cell.why.push(cell.floor.w + " under twice noop");
    } else {
        cell.why.push("a control gave no number");
    }
    if (noisy) cell.why.push("PRELIMINARY");
    cell.mark = mark;
    for (const w of who) {
        const base = [...RANGES, ...CANVASES].includes(w) ? "pool" : BYTES.includes(w) ? "poolBytes" : null;
        if (base === null) continue;
        if (runs[w] === undefined || runs[base] === undefined) {
            cell.rivals[w] = { ratio: null, word: null, why: cell.gone[w] ?? base + " " + cell.gone[base],
                passed: runs[base] !== undefined };
            continue;
        }
        const r = ratio(runs[base], runs[w]);
        cell.rivals[w] = { ratio: r, word: cell.why.length === 0 ? wordOf(r, mark) : null, why: cell.why.join(", "),
            place: r.lo <= PLACE[1] && r.hi >= PLACE[0] };
    }
    return cell;
}

/** The smallest n from which every cell says "faster". Where only the rival gave no number, n is passed over, named. */
export function crossover(list) {
    let from = null;
    const without = [];
    for (const { n, rival } of list.slice().sort((a, b) => b.n - a.n)) {
        if (rival.passed) without.unshift(n);
        else if (rival.word === "faster") from = n;
        else break;
    }
    return { from, without };
}

/** Rule K1. No verdict where one is needed counts as fired: a claim needs a number. */
export function judgeK1(cells) {
    const word = (id, w) => cells[id]?.rivals[w]?.word ?? null;
    const replays = ["khronos-real/R", "nodeperf/R"].flatMap((id) => CANVASES.map((w) => word(id, w)));
    const thing = (w) => ["newest/1000", "shuffled/1000"].map((id) => word(id, w));
    const compact = thing("thingCompact"); // thi.ng's own default. Without compact it may refuse and give no number
    return {
        ranges: replays.every((w) => w === "faster"),
        bytes: ![...compact, ...thing("thingNoCompact")].includes("slower") && !compact.includes(null),
    };
}

/** Processes whose driver did not end on TurboFan: a line per cell, contestant and tier. */
function offTurboFan(part, rows) {
    return PARTS[part].cells.flatMap((c) => c.who.flatMap((w) => {
        const mine = rows.filter((r) => r.job === c.id + "/" + w);
        return TIERS.slice(1).map((tier) => [tier, mine.filter((r) => r.outcome === "ok" && r.tier === tier).length])
            .filter(([, n]) => n > 0)
            .map(([tier, n]) => c.id + ", " + label(w) + ": " + n + " of " + mine.length + " processes, " + tier);
    }));
}

function judgeSlowest(rows) {
    return PARTS.slowest.cells[0].who.map((w) => {
        const mine = rows.filter((r) => r.job.endsWith("/" + w)), out = mine.find((r) => r.outcome !== "ok");
        if (out !== undefined) return { who: w, gone: out.outcome + ": " + out.why };
        return { who: w, runs: mine.map((r) => {
            const s = r.ms.slice().sort((a, b) => a - b), top = r.ms.indexOf(s[BATCHES - 1]);
            const inside = (i) => r.gc.some(([t, d]) => t < r.at[i] + r.ms[i] && t + d > r.at[i]);
            const ns = (ms) => ms * 1e6 / BATCH;
            return { mid: ns(median(s)), p99: ns(s[Math.ceil(BATCHES * 0.99) - 1]), most: ns(s[BATCHES - 1]),
                collected: inside(top), batches: r.at.filter((_, i) => inside(i)).length };
        }) };
    });
}

/** raws: part -> raw file, "shape" included. here: { files, machine } of this moment. */
export function analyse(raws, here, partial = false) {
    const missing = ["shape", ...Object.keys(PARTS)].filter((p) => raws[p] === undefined);
    if (missing.length > 0 && !partial) throw new Error("missing: " + missing.join(", "));
    const cells = {}, noisy = {}, off = [];
    let slow = null;
    for (const part of Object.keys(PARTS)) {
        const raw = raws[part];
        if (raw === undefined) continue;
        checkPart(raw, part, here);
        noisy[part] = isNoisy(raw);
        off.push(...offTurboFan(part, raw.rows));
        if (part === "slowest") slow = judgeSlowest(raw.rows);
        else for (const c of PARTS[part].cells) cells[c.id] = judgeCell(c.id, c.who, raw.rows, noisy[part]);
    }
    if (raws.shape !== undefined) {
        checkHead(raws.shape, "shape", here);
        if (raws.shape.rows?.length !== SHAPES.who.length * SHAPES.processes) throw new Error("shape: not whole");
    }
    return { raws, missing, cells, noisy, off, slow, k1: judgeK1(cells) };
}

// --- the page ------------------------------------------------------------------------------------
const table = (head, rows) => ["| " + head.join(" | ") + " |", "|" + "---|".repeat(head.length),
    ...rows.map((r) => "| " + r.join(" | ") + " |"), ""];
const f3 = (r) => r.mid.toFixed(3) + " (" + r.lo.toFixed(3) + " .. " + r.hi.toFixed(3) + ")";
/** Why a cell has no verdict stands in the table of the controls. */
const verdict = (x) => (x === undefined ? "no verdict, not run" : x.ratio === null ? "no number, " + x.why
    : f3(x.ratio) + " " + (x.word ?? "no verdict") + (x.place ? "; may come from the place of the code" : ""));
const f1 = (x) => x.toFixed(1);
const spread = (v) => f1(median(v)) + " (" + f1(Math.min(...v)) + " .. " + f1(Math.max(...v)) + ")";
/** ns of one contestant in one cell, or why there is none. */
const speed = (c, w) => (c === undefined ? "not run" : c.runs[w] === undefined ? c.gone[w] : spread(c.runs[w]));
const NS = [16, 64, 256, 1000, 4096, 16384, 65536];
const ORDERS = { newest: "newest first: the block just allocated is freed",
    shuffled: "shuffled: a block from a prepared list is freed, the next one takes its place" };

function steadyTables(cells) {
    const lines = [];
    for (const [order, text] of Object.entries(ORDERS)) {
        const at = (n) => cells[order + "/" + n];
        for (const [group, who] of [["R, ranges", RANGES], ["B, bytes", BYTES]]) {
            lines.push("### Group " + group + ", " + text, "", ...table(["pool / ...", ...NS], who.map((w) =>
                [label(w), ...NS.map((n) => verdict(at(n)?.rivals[w]))])));
        }
        lines.push("### ns per pair, " + order, "", "Median of the processes (least .. most).", "",
            ...table(["Contestant", ...NS], SHAPES.who.map((w) => [label(w), ...NS.map((n) => speed(at(n), w))])));
    }
    return lines;
}

function replayTables(cells, raws) {
    const lines = [];
    for (const [group, who] of [["R", CANVASES], ["B", BYTES]]) {
        const ids = ["khronos-real", "nodeperf"], at = (t) => cells[t + "/" + group];
        const all = PARTS["r-khronos"].cells.find((c) => c.id.endsWith("/" + group)).who;
        const calls = ids.map((t) => {
            const ends = raws[Object.keys(PARTS).find((p) => PARTS[p].trace === t)]?.ends[group];
            return t + " " + (ends === undefined ? "not run" : Math.min(...ends) + " .. " + Math.max(...ends));
        });
        lines.push("### Group " + group, "", "Calls of one replay, least .. most of the 12 seeds: " + calls.join(", ")
            + ".", "", ...table(["pool / ...", ...ids],
            who.map((w) => [label(w), ...ids.map((t) => verdict(at(t)?.rivals[w]))])),
        "ns per call, median of the processes (least .. most):", "",
        ...table(["Contestant", ...ids], all.map((w) => [label(w), ...ids.map((t) => speed(at(t), w))])));
    }
    return lines;
}

function crossoverTable(cells) {
    const rows = [...RANGES, ...BYTES].map((w) => [label(w), ...Object.keys(ORDERS).map((order) => {
        if (NS.some((n) => cells[order + "/" + n] === undefined)) return "not all cells are there";
        const { from, without } = crossover(NS.map((n) => ({ n, rival: cells[order + "/" + n].rivals[w] })));
        return (from === null ? "none up to " + NS.at(-1) : String(from))
            + (without.length === 0 ? "" : " (no number of the other one at " + without.join(", ") + ")");
    })]);
    return table(["Against", ...Object.keys(ORDERS)], rows);
}

function listed(cells, of, none) {
    const lines = Object.values(cells).flatMap(of);
    return [...(lines.length === 0 ? [none] : lines.map((l) => "- " + l)), ""];
}

function shapeTable(raw) {
    const rows = [];
    for (const w of SHAPES.who) {
        for (const order of Object.keys(ORDERS)) {
            const seen = new Map();
            for (const r of raw.rows.filter((x) => x.job === order + "/" + SHAPES.at + "/" + w)) {
                const key = [r.tier, r.calls.join(", ") || "none", r.built.join(", ") || "none"].join(" | ");
                seen.set(key, (seen.get(key) ?? 0) + 1);
            }
            for (const [key, n] of [...seen].sort((a, b) => b[1] - a[1])) rows.push([label(w), order, n, key]);
        }
    }
    return table(["Contestant", "Order", "Processes", "Driver after 8 warm passes", "Not built into the driver",
        "Built into the driver, in order"], rows);
}

function slowestTable(slow) {
    const show = (r) => [r.mid, r.p99, r.most].map((x) => x.toFixed(1)).join(" / ") + (r.collected ? " *" : "");
    const numbers = Array.from({ length: PARTS.slowest.rounds }, (_, i) => i + 1);
    const summary = ({ who, gone, runs }) => (gone !== undefined ? [label(who), gone, "-", "-"] : [label(who),
        median(runs.map((r) => r.most)).toFixed(1),
        runs.reduce((n, r) => n + r.batches, 0) + " of " + runs.length * BATCHES,
        runs.filter((r) => r.collected).length + " of " + runs.length]);
    return [
        ...table(["Contestant", "Slowest, median of the processes", "Batches with a collection",
            "Processes whose slowest batch had one"], slow.map(summary)),
        "Each process: median / 99th percentile / slowest batch. * = V8 reported a collection inside the slowest one.",
        "", ...table(["Contestant", ...numbers], slow.map((s) => [label(s.who),
            ...numbers.map((i) => (s.gone !== undefined ? "-" : show(s.runs[i - 1])))])),
    ];
}

export function page(a) {
    const { raws, cells, k1 } = a, parts = Object.keys(PARTS).filter((p) => raws[p] !== undefined);
    const any = raws[parts[0]] ?? raws.shape, has = (c) => Object.keys(c.rivals);
    const rivalsWith = (test) => (c) => has(c).filter((w) => test(c.rivals[w]))
        .map((w) => c.id + ", " + label(w) + ": " + f3(c.rivals[w].ratio));
    const without = Object.values(cells).filter((c) => c.why.length > 0);
    const silent = ["newest/1000", "shuffled/1000"].flatMap((id) => ["thingCompact", "thingNoCompact"]
        .filter((w) => cells[id] !== undefined && cells[id].rivals[w].ratio === null).map((w) => w + " in " + id));
    return ["# Timing", "",
        "Written by Timing.mjs from the raw files of Bench.mjs, which are not in git. How it is timed and what each "
            + "word means: METHODOLOGY.md. One machine, one version of Node: a measurement and not a law.", "",
        "- Every ratio is time of the pool / time of the other one. Below 1 the pool needs less time.",
        "- faster, slower: the whole 95% interval lies below or above 1 by more than the mark of its cell (5%, or more "
            + "if the twin shows more).",
        "- Everybody runs as shipped, in a loop of one text. What V8 builds into it differs, see the last table.",
        "- Intervals over 7 rounds are coarse. Only 1000 blocks and the replays have 15. The 95% are those of the "
            + "bootstrap: over 7 rounds its interval is the 2nd to the 6th ratio, which holds the true median in 87.5% "
            + "of cases; over 15 the 5th to the 12th, 92.3%.",
        ...(a.missing.length === 0 ? [] : ["- NOT COMPLETE. Missing: " + a.missing.join(", ") + "."]), "",
        any.machine.cpu + ", " + any.machine.cores + " cores, " + any.machine.platform + " " + any.machine.arch + " "
            + any.machine.os + ", Node " + any.machine.node + ", V8 " + any.machine.v8 + ".", "",
        ...table(["Part", "Began", "Host at the start", "load1 at the start and the end", "Rounds",
            "Rounds with another busy node process", "Counts as"], parts.map((p) => [p, raws[p].date, raws[p].host,
            raws[p].load1.map((x) => x.toFixed(2)).join(", "), raws[p].rounds.length,
            raws[p].rounds.filter((r) => r.busy.length > 0).length, a.noisy[p] ? "PRELIMINARY, no words" : "quiet"])),
        "## Where the pool is slower", "",
        ...listed(cells, rivalsWith((r) => r.word === "slower"), "In no cell that has a verdict."),
        ...(without.length === 0 ? [] : ["Cells without a verdict, which this list cannot show: "
            + without.map((c) => c.id + " (" + c.why.join(", ") + ")").join("; ") + ".", ""]),
        "## What the rules say", "",
        "- K1, range allocators: " + (k1.ranges ? "does not fire. The pool is faster than both rows of PlayCanvas in "
            + "both replays." : "FIRES. The pool is not faster than both rows of PlayCanvas in both replays, or there "
            + "is no verdict, so no speed is claimed over range allocators."),
        "- K1, byte allocators: " + (k1.bytes ? "does not fire. thi.ng is not faster at 1000 blocks in either order."
            : "FIRES. thi.ng is faster at 1000 blocks in one order, or there is no verdict, so no speed is claimed "
            + "over byte allocators.") + (silent.length === 0 ? "" : " No number: " + silent.join(", ") + "."), "",
        "### Crossover: the smallest number of live blocks from which the pool is faster in every larger cell", "",
        ...crossoverTable(cells),
        "## Pairs at a steady number of live blocks", "", ...steadyTables(cells),
        "## Replays", "",
        "Up to the first request that anybody in the table refuses. A new instance for every pass. "
            + "playcanvas makes its nodes when it needs them, inside the clock. playcanvasWarm is the same class with "
            + "one spare node per request made before the clock, as after a long run. K1 reads both.", "",
        ...replayTables(cells, raws),
        "## Controls", "",
        "Twin: the pool's own bytes once more. Slowed: the pool with 16 more multiplications in alloc; it has to be "
            + "seen. Floor: the contestant with the fewest multiples of the empty loop.", "",
        ...table(["Cell", "twin / pool", "slowed / pool", "Floor", "Mark", "Verdict"], Object.values(cells).map((c) => [
            c.id, ...(c.twin === undefined ? ["-", "-", "-"]
                : [f3(c.twin), f3(c.slowed), c.floor.w + " " + c.floor.times.toFixed(1)]),
            (100 * c.mark).toFixed(1) + "%", c.why.length === 0 ? "counts" : "NONE: " + c.why.join(", ")])),
        "### Two levels", "",
        "The processes of these fall into two groups more than 3% apart. Their median is not a speed.", "",
        ...listed(cells, (c) => Object.entries(c.runs).flatMap(([w, v]) => {
            const two = levels(v);
            return two === null ? [] : [c.id + ", " + label(w) + ": " + two.map((g) => g.mid.toFixed(1) + " ns in "
                + g.processes).join(", ") + " processes"];
        }), "Nobody."),
        "### Not settled after 60 passes", "",
        ...listed(cells, (c) => Object.entries(c.unsettled).map(([w, n]) => c.id + ", " + label(w) + ": " + n
            + " processes"), "Nobody."),
        "### Not on TurboFan at the end", "",
        "V8's last compiler had not taken over the driver of these when the last pass ended. neither = not on Maglev "
            + "either. The warm-up waits for it, up to 60 passes; they keep their number.", "",
        ...listed(a.off, (line) => line, "Nobody."),
        "### No number", "",
        ...listed(cells, (c) => Object.entries(c.gone).map(([w, why]) => c.id + ", " + label(w) + ": " + why),
            "Nobody."),
        "## The slowest batch", "",
        "Shuffled pairs at 1000 live blocks, " + BATCHES + " batches of " + BATCH + " pairs per process. ns per pair "
            + "of the batch. The slowest batch of noop is the host." + (a.noisy.slowest ? " PRELIMINARY." : ""), "",
        ...(a.slow === null ? ["Not run.", ""] : slowestTable(a.slow)),
        "## What V8 left as calls", "",
        ...(raws.shape === undefined ? ["Not run.", ""] : [SHAPES.processes + " processes per contestant, half of "
            + "them per order, traced and not timed. Not built in: functions that V8's TurboFan compiled on their own, "
            + "or looked at and built in nowhere. They stay calls, in the driver or further down. Some of "
            + "the names belong to the constructor and not to the loop, like `rebuild`.", "",
            ...shapeTable(raws.shape)]),
        "## Files", "", ...table(["File", "sha256"], Object.entries(any.files)),
    ].join("\n").trimEnd() + "\n";
}

// --- self-test: made-up numbers ------------------------------------------------------------------
const MADE = { pool: 30, twin: 30, slowed: 45, poolBytes: 32, twinBytes: 32, slowedBytes: 48, playcanvas: 60,
    playcanvasWarm: 55, firstFit: 70, noop: 2, thingCompact: 90, thingNoCompact: 80, memoryAllocator: 900,
    humanwhocodes: 3000, newUint8Array: 200 };
/** A whole set of raw files. ns(who, cell, round) or undefined for the number in MADE; edit(row) changes a row. */
function madeUp(here, ns = () => undefined, edit = () => {}) {
    const raws = {}, at = Array.from({ length: BATCHES }, (_, i) => i);
    for (const [part, { rounds, trace }] of Object.entries(PARTS)) {
        const raw = { part, dry: false, date: "2026-01-01", ended: "2026-01-01", ...structuredClone(here),
            host: "quiet", load1: [1, 1], rows: [],
            rounds: Array.from({ length: rounds }, () => ({ load1: 1, busy: [] })),
            ends: trace === undefined ? null : { R: new Array(12).fill(STEPS), B: new Array(12).fill(STEPS) } };
        for (let round = 0; round < rounds; round++) {
            orderOf(part, round).forEach((job, place) => {
                const who = job.split("/")[2], cell = job.slice(0, -who.length - 1);
                const row = { round, place, job, outcome: "ok", warm: 8, settled: true, tier: "TurboFan" };
                const t = ns(who, cell, round) ?? MADE[who];
                if (part === "slowest") { // the slowest batch is number 7, with a collection in it
                    const ms = at.map((i) => (i === 7 ? 2 : 1) * t * BATCH / 1e6);
                    Object.assign(row, { at, ms, gc: [[7, 0.001, 1]] });
                } else {
                    const K = trace === undefined ? instancesAt(Number(job.split("/")[1])) : 12;
                    row.steps = new Array(K).fill(STEPS);
                    row.times = row.steps.map(() => new Array(TIMED).fill(t * STEPS / 1e6));
                }
                edit(row, raw);
                raw.rows.push(row);
            });
        }
        raws[part] = raw;
    }
    raws.shape = { part: "shape", dry: false, ...structuredClone(here), rows: SHAPES.who.flatMap((w) =>
        Array.from({ length: SHAPES.processes }, (_, i) => ({ tier: "TurboFan", built: ["alloc"], calls: ["_carve"],
            job: (i & 1 ? "shuffled/" : "newest/") + SHAPES.at + "/" + w }))) };
    return raws;
}

function selftest() {
    const here = { files: { "a.mjs": "1", "b.mjs": "2" }, machine: { node: "v0", cpu: "made up" } }, wrong = [];
    let checks = 0;
    const expect = (what, got, want) => {
        checks++;
        if (!sameText(got, want)) wrong.push(what + ": got " + JSON.stringify(got) + ", want " + JSON.stringify(want));
    };
    const drift = [1, 1.2, 0.8, 1.1, 0.9, 1.3, 0.7, 1.05, 0.95, 1.15, 0.85, 1.25, 0.75, 1.02, 0.98]; // of the host
    const run = (ns, edit) => analyse(madeUp(here, ns, edit), here);
    const refuses = (what, make, message) => {
        let got = "it was accepted";
        try { analyse(make(), here); } catch (e) { got = e.message; }
        expect(what, got.includes(message) ? message : got, message);
    };
    const only = (who, cell, t) => (w, c, round) => (w === who && c === cell ? (typeof t === "function" ? t(round) : t)
        : undefined);

    const plain = run((w, c, round) => MADE[w] * drift[round]), text = page(plain), N = "newest/1000";
    const rival = (a, w, id = N) => a.cells[id].rivals[w].word;
    const cross = (a, w) => crossover(NS.map((n) => ({ n, rival: a.cells["newest/" + n].rivals[w] })));
    expect("clearly faster, the host drifts by 30%", rival(plain, "playcanvas"), "faster");
    expect("its ratio, and an interval that the drift does not widen", f3(plain.cells[N].rivals.playcanvas.ratio),
        "0.500 (0.500 .. 0.500)");
    expect("faster: far from the place of the code", plain.cells[N].rivals.playcanvas.place, false);
    expect("a clean cell", plain.cells[N].why, []);
    expect("K1 does not fire", plain.k1, { ranges: true, bytes: true });
    expect("crossover from the first cell", cross(plain, "playcanvas"), { from: 16, without: [] });
    expect("no list of losses", text.includes("In no cell that has a verdict."), true);
    expect("slowest: the batch with the collection", [plain.slow[0].runs[0].collected, plain.slow[0].runs[0].batches],
        [true, 1]);

    const slower = run(only("thingCompact", N, 20));
    expect("clearly slower", rival(slower, "thingCompact"), "slower");
    expect("K1 fires for bytes", slower.k1, { ranges: true, bytes: false });
    expect("the loss stands in the list", page(slower).includes("- newest/1000, thingCompact: 1.600"), true);
    const tie = run(only("playcanvas", N, 30.5));
    expect("tie", rival(tie, "playcanvas"), "no clear difference");
    expect("tie: may come from the place", tie.cells[N].rivals.playcanvas.place, true);
    const twin = run(only("twin", N, 31));
    expect("twin off", [rival(twin, "playcanvas"), twin.cells[N].why], [null, ["twin off"]]);
    const wide = run((w, c, round) => (c !== N ? undefined : w === "twin" ? (round % 3 === 0 ? 33 : 30)
        : w === "playcanvas" ? 32.6 : undefined));
    expect("a twin with a wide interval raises the mark", [wide.cells[N].mark > 0.05, rival(wide, "playcanvas")],
        [true, "no clear difference"]);
    expect("a twin that is too quick", run(only("twin", N, 29)).cells[N].why, ["twin off"]);
    const words = [[1.06, 1.2], [1.04, 1.2], [0.8, 0.94], [0.8, 0.96]].map(([lo, hi]) => wordOf({ lo, hi }, 0.05));
    expect("words just past the mark and just short of it", words, ["slower", "no clear difference", "faster",
        "no clear difference"]);
    const partly = run(only("slowed", N, (round) => (round % 3 === 0 ? 31 : 45)));
    expect("slowed control seen in the median, not in the whole interval", [partly.cells[N].slowed.mid > SLOWED,
        partly.cells[N].why], [true, ["slowed control not seen"]]);
    const blind = run(only("slowed", N, 31));
    expect("slowed control not seen", blind.cells[N].why, ["slowed control not seen"]);
    const low = run(only("newUint8Array", N, 3));
    expect("under twice noop", [low.cells[N].why, rival(low, "playcanvas")],
        [["newUint8Array under twice noop"], null]);
    const two = run(only("pool", N, (round) => (round % 3 === 0 ? 34 : 30)));
    expect("two levels", levels(two.cells[N].runs.pool)?.map((g) => g.processes), [10, 5]);
    expect("two levels: two processes are too few", levels([30, 30, 30, 34, 34]), null);
    expect("two levels: 2% is no gap", levels([30, 30, 30, 30.6, 30.6, 30.6]), null);
    expect("two levels on the page",
        page(two).includes("- newest/1000, pool: 30.0 ns in 10, 34.0 ns in 5 processes"), true);

    const maglev = run(undefined, (row) => {
        if (row.job === "newest/4096/thingCompact" && row.round < 2) row.tier = "Maglev";
        if (row.job === "slowest/1000/pool" && row.round === 4) row.tier = "neither";
    }), section = (t) => t.split("### Not on TurboFan at the end\n")[1].split("\n###")[0].trim().split("\n").slice(2);
    expect("a process on Maglev is listed", section(page(maglev)), ["- newest/4096, thingCompact: 2 of 7 processes, "
        + "Maglev", "- slowest/1000, pool: 1 of 15 processes, neither"]);
    expect("it keeps its number", rival(maglev, "thingCompact", "newest/4096"), "faster");
    expect("all on TurboFan", section(text), ["Nobody."]);
    for (const job of ["newest/1000/noop", "slowest/1000/noop"]) {
        refuses(job + " without a tier", () => madeUp(here, undefined, (row) => {
            if (row.job === job && row.round === 3) delete row.tier;
        }), "round 3, " + job + ": no tier of the driver");
    }

    const missing = madeUp(here);
    delete missing.s16384;
    refuses("a missing part", () => missing, "missing: s16384");
    expect("a missing part, --partial", analyse(missing, here, true).missing, ["s16384"]);
    const spoil = (value) => () => madeUp(here, undefined, (row) => {
        if (row.job === "newest/1000/noop" && row.round === 3) row.times[2][4] = value;
    });
    for (const [name, value] of [["NaN", NaN], ["zero", 0], ["Infinity", Infinity], ["null", null]]) {
        refuses("a time is " + name, spoil(value), "a time is missing");
    }
    refuses("another file", () => madeUp(here, undefined, (row, raw) => {
        if (raw.part === "r-nodeperf") raw.files["b.mjs"] = "3";
    }), "r-nodeperf: made with another b.mjs");
    refuses("another Node", () => madeUp(here, undefined, (row, raw) => {
        if (raw.part === "s65536") raw.machine.node = "v1";
    }), "s65536: made on another machine or Node");
    refuses("a dry run", () => madeUp(here, undefined, (row, raw) => { raw.dry = true; }),
        "not the raw file of a real run");
    refuses("another order", () => {
        const raws = madeUp(here);
        raws.s1000.rows.reverse();
        return raws;
    }, "s1000: not every process once");
    const order = orderOf("s1000", 0), sorted = order.slice().sort();
    const plainList = PARTS.s1000.cells.flatMap((c) => c.who.map((w) => c.id + "/" + w));
    expect("rounds are shuffled, each in its own way", [sameText(order, orderOf("s1000", 1)),
        sameText(sorted, orderOf("s1000", 1).sort()), sameText(order, plainList)], [false, true, false]);

    const noisy = run(undefined, (row, raw) => {
        if (raw.part === "s1000") for (const i of [1, 5]) raw.rounds[i].busy = ["1 50%"];
    });
    expect("a noisy part", [noisy.noisy.s1000, rival(noisy, "playcanvas"), noisy.noisy["s16-64"]], [true, null, false]);
    const once = run(undefined, (row, raw) => { if (raw.part === "s1000") raw.rounds[1].busy = ["1 50%"]; });
    expect("one busy round of 15 is allowed", once.noisy.s1000, false);
    const loud = run(undefined, (row, raw) => { if (/^(s1000|r-nodeperf)$/.test(raw.part)) raw.host = "no"; });
    expect("not quiet at the start", [rival(loud, "playcanvas"), loud.k1], [null, { ranges: false, bytes: false }]);
    const gone = (job, round) => (row) => {
        if (row.job !== job || (round !== undefined && row.round !== round)) return;
        Object.assign(row, { outcome: "capped", why: "made up" });
        delete row.times;
    };
    const late = run(undefined, gone("newest/65536/pool", 4));
    expect("the pool capped in one round", [cross(late, "playcanvas"), late.cells["newest/65536"].why],
        [{ from: null, without: [] }, ["a control gave no number"]]);
    expect("K1 without a number of thi.ng", run(undefined, gone("newest/1000/thingCompact")).k1.bytes, false);
    const loose = run(undefined, gone("shuffled/1000/thingNoCompact"));
    expect("K1 names a variant without a number", [loose.k1.bytes, page(loose).split("\n").some((l) => l.startsWith(
        "- K1, byte") && !l.includes("FIRES") && l.endsWith(" No number: thingNoCompact in shuffled/1000."))],
    [true, true]);
    const capped = run(undefined, (row) => {
        if (!/^(newest|shuffled)\/65536\/humanwhocodes$/.test(row.job)) return;
        Object.assign(row, { outcome: "capped", why: row.round === 0 ? "the set-up over 20 s" : "not started again" });
        delete row.times;
    });
    const last = capped.cells["newest/65536"];
    expect("a capped rival", [last.rivals.humanwhocodes.word, last.why, last.gone, last.rivals.thingCompact.word],
        [null, [], { humanwhocodes: "capped: the set-up over 20 s" }, "faster"]);
    expect("crossover beside a capped cell", cross(capped, "humanwhocodes"), { from: 16, without: [65536] });
    refuses("capped, and has times", () => madeUp(here, undefined, (row) => {
        if (row.job === "newest/65536/humanwhocodes") row.outcome = "capped";
    }), "capped, and has times");
    const k1 = run(only("playcanvas", "nodeperf/R", 31));
    expect("K1 fires", [k1.k1.ranges, page(k1).includes("K1, range allocators: FIRES")], [false, true]);
    for (const w of CANVASES) {
        expect("K1 fires if the pool is faster than one row only, not than " + w,
            run(only(w, "khronos-real/R", 31)).k1.ranges, false);
        expect("K1 fires without a number of " + w, run(undefined, gone("nodeperf/R/" + w)).k1.ranges, false);
    }
    refuses("other steps than the replay has", () => madeUp(here, undefined, (row) => {
        if (row.job === "nodeperf/B/thingCompact" && row.round === 2) row.steps[5]++;
    }), "nodeperf/B/thingCompact: not the calls of this replay");
    const none = run(only("playcanvas", "newest/65536", 30));
    expect("crossover none", cross(none, "playcanvas"), { from: null, without: [] });
    expect("crossover on the page", page(none).includes("| playcanvas | none up to 65536 | 16 |"), true);

    const rng = makeRng(SEED + 1), noise = (sd) => { // two uniform numbers make one of a bell curve
        const u = (rng.u32() + 1) / 4294967297, v = rng.u32() / 4294967296;
        return Math.exp(sd * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v));
    };
    for (const k of [7, 15]) {
        for (const sd of [0.02, 0.05, 0.10]) {
            const seen = { faster: 0, slower: 0, "no clear difference": 0 }, cases = 1000;
            for (let i = 0; i < cases; i++) {
                const make = () => Array.from({ length: k }, () => 30 * noise(sd));
                seen[wordOf(ratio(make(), make()), MARK)]++;
            }
            console.log("no difference, " + k + " rounds, noise " + 100 * sd + "%: " + (seen.faster + seen.slower)
                + " of " + cases + " say something else (faster " + seen.faster + ", slower " + seen.slower + ")");
            const few = sd > 0.02 || seen.faster + seen.slower <= cases / 100;
            expect("no difference, " + k + " rounds, noise 2%: at most 1% false words", few, true);
        }
    }
    for (const w of wrong) console.log("WRONG " + w);
    console.log("timing selftest: " + (checks - wrong.length) + " of " + checks + " as expected");
    return wrong.length === 0 ? 0 : 1;
}

// --- program -------------------------------------------------------------------------------------
function main() {
    const options = {};
    for (const arg of process.argv.slice(2)) {
        const m = /^--(partial|selftest|out|raw)(?:=(.+))?$/.exec(arg);
        if (m === null) throw new Error("unknown option " + arg);
        options[m[1]] = m[2] ?? "";
    }
    if (options.selftest !== undefined) return selftest();
    const partial = options.partial !== undefined, usual = fileURLToPath(new URL("TIMING.md", RESULTS));
    if (partial ? !options.out || resolve(options.out) === usual : options.raw !== undefined) {
        throw new Error("--partial wants --out, another file than results/TIMING.md; --raw goes with --partial");
    }
    const dir = options.raw ? pathToFileURL(resolve(options.raw) + "/") : RESULTS, raws = {};
    for (const part of ["shape", ...Object.keys(PARTS)]) {
        const file = new URL(partFile(part), dir);
        if (existsSync(file)) raws[part] = JSON.parse(readFileSync(file, "utf8"));
    }
    if (!readFileSync(new URL("WORK.md", RESULTS), "utf8").includes("\n- V3 holds")) {
        throw new Error("results/WORK.md does not say that V3 holds: the timing is void");
    }
    const text = page(analyse(raws, { files: hashes(), machine: machine() }, partial));
    writeFileSync(options.out || usual, text);
    console.log("written: " + (options.out || usual));
    return 0;
}

if (process.argv[1] !== undefined && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
    try {
        process.exitCode = main();
    } catch (e) {
        console.error("nothing written: " + e.message);
        process.exitCode = 1;
    }
}
