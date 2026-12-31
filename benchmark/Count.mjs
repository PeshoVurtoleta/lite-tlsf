/**
 * Count.mjs -- work per call (B-1) and heap bytes per pair (B-5), counted. There is no clock here.
 *
 *   node Count.mjs [--out=results/WORK.md] [--only=work]     exit 1: a rule is void or the control did not fail
 *
 * B-1 counts the pool in a copy of ../Tlsf.js in which every read or write of a table element adds 1, PlayCanvas in a
 * copy of its file with one counter in the loop over a bucket, firstFit and bestFit by their own `steps`. Both copies
 * have to give the same places as the originals on the nine golden traces, and the pool's count has to agree with a
 * second one, a view in front of the tables of the unchanged engine.
 * B-5 is alloc-per-op.mjs of @zakkster/lite-utils, one process per lane. This file is its bench file too: the tool
 * calls setup() and then the lane that LITE_TLSF_LANE names. The pairs are those of the timing, from Template.mjs.
 * --only=work leaves B-5 out and writes nothing.
 * MIT (c) Zahary Shinikchiev <shinikchiev@yahoo.com>
 */
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { bestFit, firstFit } from "./Foils.mjs";
import { argOf, isMain } from "./Misuse.mjs";
import { REFUSED } from "./Oracle.mjs";
import { engineSource } from "./Pool.mjs";
import { contestant, dataUrl, edited, openSteady, steadyLoad } from "./Template.mjs";
import { TRACES, loadTrace } from "./Traces.mjs";
import { RangeAllocator } from "../Tlsf.js";
import { BlockAllocator } from "playcanvas/build/playcanvas/src/core/block-allocator.js";

const PLAYCANVAS = "node_modules/playcanvas/build/playcanvas/src/core/block-allocator.js";
const TOOL = "../node_modules/@zakkster/lite-utils/alloc-per-op.mjs";
const read = (file) => readFileSync(new URL(file, import.meta.url), "utf8");

// --- the counting copies -------------------------------------------------------------------------
/** Every `table[index]` becomes `(COUNT.n += k, table)[index]`: k = 2 where the element is read and written back. */
export function countingText(source) {
    const table = /\b(?:(?:this|p)\._)?(?:off|prev|next|fprev|fnext|tag|heads|sl)\[/g;
    let text = "", from = 0;
    for (const m of source.matchAll(table)) {
        let end = m.index + m[0].length;
        for (let open = 1; open > 0; end++) open += source[end] === "[" ? 1 : source[end] === "]" ? -1 : 0;
        const k = /^\s*(?:\||&)=/.test(source.slice(end, end + 8)) ? 2 : 1;
        text += source.slice(from, m.index) + "(COUNT.n += " + k + ", " + m[0].slice(0, -1) + ")[";
        from = m.index + m[0].length;
    }
    return text + source.slice(from) + "\nexport const COUNT = { n: 0 };\n";
}
const counting = await import(dataUrl(countingText(engineSource)));
const looking = await import(dataUrl(edited(read(PLAYCANVAS), [
    ["while (node) {\n\t\t\t\tif (node._size >= size) {",
        "while (node) {\n\t\t\t\tLOOKED.n++;\n\t\t\t\tif (node._size >= size) {"],
    ["class BlockAllocator {", "export const LOOKED = { n: 0 };\nclass BlockAllocator {"],
], PLAYCANVAS)));

/** The second count: a view in front of every table of an engine that nobody has edited. */
const WATCHED = { n: 0 };
function watched(length, live) {
    const t = new RangeAllocator(length, live);
    const entry = (key) => { if (typeof key === "string" && /^\d+$/.test(key)) WATCHED.n++; };
    for (const k of Object.keys(t)) {
        if (!ArrayBuffer.isView(t[k])) continue;
        t[k] = new Proxy(t[k], {
            get(o, key) { entry(key); return Reflect.get(o, key, o); }, // `length` wants the real table
            set(o, key, v) { entry(key); o[key] = v; return true; },
        });
    }
    return t;
}

const TLSF = { alloc: (m, n) => m.alloc(n), refused: (h) => h < 0, free: (m, h) => m.free(h),
    at: (m, h) => m.offsetOf(h) };
const CANVAS = { alloc: (m, n) => m.allocate(n), refused: (h) => h === null, free: (m, h) => m.free(h),
    at: (m, h) => h.offset };
const FOIL = { alloc: (m, n) => m.alloc(n), refused: (h) => h === REFUSED, free: (m, h) => m.free(h),
    seen: (m) => m.steps };
/** open(length in units, blocks), seen(instance): the count so far. */
const WHO = {
    pool: { ...TLSF, open: (length, live) => new counting.RangeAllocator(length, live), seen: () => counting.COUNT.n },
    playcanvas: { ...CANVAS, open: (length) => new looking.BlockAllocator(length), seen: () => looking.LOOKED.n },
    firstFit: { ...FOIL, open: (length, live) => firstFit.create(length, 0, live) },
    bestFit: { ...FOIL, open: (length, live) => bestFit.create(length, 0, live) },
};
const ORIGINAL = {
    pool: { ...TLSF, open: (length, live) => new RangeAllocator(length, live) },
    playcanvas: { ...CANVAS, open: (length) => new BlockAllocator(length) },
};

/** 40 seeds of every golden trace, up to the first refusal. "" or where the two differ. */
function otherPlace(a, b) {
    for (const { name } of TRACES.filter((t) => t.use === "golden")) {
        const t = loadTrace(name);
        for (const { seed, ops } of t.seeds) {
            const x = a.open(t.length, t.plannedLive), y = b.open(t.length, t.plannedLive), hx = [], hy = [];
            for (let i = 0, ids = 0; i < ops.length; i++) {
                if (ops[i] < 0) {
                    a.free(x, hx[-ops[i] - 1]);
                    b.free(y, hy[-ops[i] - 1]);
                    continue;
                }
                const resize = ops[i] === 0, id = resize ? ops[i + 1] : ids++;
                if (resize) i += 2;
                const p = a.alloc(x, ops[i]), q = b.alloc(y, ops[i]), no = a.refused(p);
                if (no !== b.refused(q) || (!no && a.at(x, p) !== b.at(y, q))) {
                    return name + ", seed " + seed + ", op " + i;
                }
                if (no) break;
                if (resize) {
                    a.free(x, hx[id]);
                    b.free(y, hy[id]);
                }
                hx[id] = p;
                hy[id] = q;
            }
        }
    }
    return "";
}

// --- B-1: the loads ------------------------------------------------------------------------------
const SIZES = [16, 64, 256, 1024, 4096, 16384, 65536];
const FLAT_FROM = 256;
/** The 64 classes of bench/gate/witness.mjs, 64 to 252 units. */
const CLASSES = Int32Array.from({ length: 64 }, (_, k) => (k < 32 ? 64 + 2 * k : 128 + 4 * (k - 32)));
const REST = 4096; // the free range behind all others
const LARGE = [300, 1000, 3000]; // above every class, below REST: an exact fit would move it in the lists
const LAPS = 4, MERGES = 64;

class Tally {
    all = [];
    get largest() { return Math.max(...this.all); }
    get least() { return Math.min(...this.all); }
    get mean() { return this.all.reduce((a, b) => a + b, 0) / this.all.length; }
    get text() { return this.largest + " (" + this.mean.toFixed(1) + ")"; }
}

/** n free ranges, a live block of 1 unit behind each, `rest` free units at the end. */
function bed(w, n, sizeOf, rest, lastFirst) {
    let length = rest;
    for (let i = 0; i < n; i++) length += sizeOf(i) + 1;
    const m = w.open(length, 2 * n), holes = [], posts = [];
    const get = (size) => {
        const h = w.alloc(m, size);
        if (w.refused(h)) throw new Error("set-up: no room for " + size);
        return h;
    };
    for (let i = 0; i < n; i++) {
        holes.push(get(sizeOf(i)));
        posts.push(get(1));
    }
    if (lastFirst) holes.reverse();
    for (const h of holes) w.free(m, h);
    const count = (tally, call) => {
        const before = w.seen(m), out = call();
        tally.all.push(w.seen(m) - before);
        return out;
    };
    return { m, posts, count, get };
}

/** All counts of one contestant at n live blocks. */
function work(w, n) {
    const out = { class: new Tally(), large: new Tally(), late: new Tally(), free: new Tally() };
    const a = bed(w, n, (i) => CLASSES[i & 63], REST, false);
    const pair = (kind, size) => {
        const h = a.count(out[kind], () => a.get(size));
        a.count(out.free, () => w.free(a.m, h));
    };
    for (let i = 0; i < LAPS * 64; i++) pair("class", CLASSES[i & 63] - (i & 1));
    for (let i = 0; i < LAPS * LARGE.length; i++) pair("large", LARGE[i % LARGE.length]);
    // a block between two free ranges: the free that has the most to do. The bed is not needed after this
    for (let i = 0; i < Math.min(n, 2 * MERGES); i += 2) a.count(out.free, () => w.free(a.m, a.posts[i]));
    // n ranges of one class, one of them large enough, at the highest place and at the end of the pool's list
    const b = bed(w, n, (i) => (i === n - 1 ? 1040 : 1024), 0, true);
    b.count(out.late, () => b.get(1040));
    return out;
}

/** Free ranges of PlayCanvas' fullest bucket in the bed of `class`. */
function fullest(n) {
    const { m } = bed(WHO.playcanvas, n, (i) => CLASSES[i & 63], REST, false);
    const lengths = m._freeBucketHeads.map((b) => {
        let k = 0;
        for (; b !== null; b = b._nextFree) k++;
        return k;
    });
    return Math.max(...lengths);
}

const word = (counts, kind) =>
    (counts.at(-1)[kind].largest <= counts[SIZES.indexOf(FLAT_FROM)][kind].largest ? "flat" : "climbs");

function countWork() {
    const wrong = [];
    for (const who of Object.keys(ORIGINAL)) {
        const at = otherPlace(WHO[who], ORIGINAL[who]);
        if (at !== "") wrong.push("the counting copy of " + who + " gives another place: " + at);
    }
    const flat = (w) => JSON.stringify(Object.values(work(w, FLAT_FROM)).map((t) => t.all));
    if (flat(WHO.pool) !== flat({ ...TLSF, open: watched, seen: () => WATCHED.n })) {
        wrong.push("the counting copy of the pool and the view in front of its tables count differently");
    }
    const counts = Object.fromEntries(Object.entries(WHO).map(([who, w]) => [who, SIZES.map((n) => work(w, n))]));
    // answers known beforehand: these searches have to look at every range
    for (const [kind, who, more] of [["large", "firstFit", 1], ["large", "bestFit", 1], ["late", "firstFit", 0],
        ["late", "bestFit", 0], ["late", "playcanvas", 0]]) {
        SIZES.forEach((n, i) => {
            const { least } = counts[who][i][kind];
            if (least === n + more) return;
            wrong.push(kind + ", " + who + ", " + n + " blocks: a request looked at " + least
                + " ranges and not at all " + (n + more));
        });
    }
    let v3 = true;
    for (let i = SIZES.indexOf(FLAT_FROM); i + 1 < SIZES.length; i++) {
        v3 &&= counts.firstFit[i + 1].large.largest >= 2 * counts.firstFit[i].large.largest;
    }
    if (!v3) wrong.push("V3: firstFit does not double from step to step in `large`");
    return { counts, wrong, v3 };
}

// --- B-5: the lanes, and the tool ----------------------------------------------------------------
const BLOCKS = 1000;
const FLAGS = ["--expose-gc", "--no-concurrent-recompilation", "--single-threaded-gc", "--random-seed=1",
    "--hash-seed=1", "--min-semi-space-size=16", "--max-semi-space-size=16"];
const TOOL_ARGS = ["--json", "--n", "100000", "--sub", "1000", "--windows", "5", "--warm", "200000"];
const PAIRS = ["pool", "playcanvas", "poolBytes", "thingCompact", "thingNoCompact", "memoryAllocator", "humanwhocodes",
    "newUint8Array", "noop"];
const BOX = "control/box", BOX_BYTES = 16;

const { NODE_OPTIONS, NODE_COMPILE_CACHE, NODE_V8_COVERAGE, ...ENV } = process.env;

export const lanes = {};
/** Called by the tool. */
export async function setup() {
    const id = process.env.LITE_TLSF_LANE ?? "";
    if (id === BOX) {
        const box = [{}, {}, {}, {}, {}, {}, {}, {}];
        lanes[id] = (i) => { box[i & 7] = i + 0.5; }; // a number that is not whole, kept in a list: an object of 16 B
        return;
    }
    const [order, who] = id.split("/"), cold = order.startsWith("cold-");
    const c = await contestant(who), load = steadyLoad(BLOCKS), { m, live } = openSteady(c, load);
    const step = c[cold ? order.slice(5) : order], sizes = load.sizes.map(c.size), at = new Int32Array(1);
    if (cold) while (m._pool.length > 0) m._pool.pop();
    lanes[id] = cold
        ? () => { at[0] = step(m, sizes, load.picks, live, at[0], 1); while (m._pool.length > 0) m._pool.pop(); }
        : () => { at[0] = step(m, sizes, load.picks, live, at[0], 1); };
}

/** Whole bytes per pair, or the words of the tool when it gives no number. */
function bytesPerPair(id) {
    const p = spawnSync(process.execPath, [...FLAGS, fileURLToPath(new URL(TOOL, import.meta.url)), ...TOOL_ARGS,
        fileURLToPath(import.meta.url)], { encoding: "utf8", timeout: 300000, maxBuffer: 1 << 26,
        env: { ...ENV, LITE_TLSF_LANE: id } });
    if (p.status === 0) {
        const { peak } = JSON.parse(p.stdout.trim().split("\n").pop()).benches[0].rows[0];
        if (!Number.isFinite(peak)) throw new Error(id + ": the tool ended with 0 and gave no number");
        return { bytes: Math.round(peak), peak };
    }
    if (p.status !== 2) throw new Error(id + ": the tool ended with " + (p.status ?? p.signal) + "\n" + p.stderr);
    const why = p.stderr.split("\n").find((l) => l.includes("NO VERDICT")) ?? "it gave no reason";
    return { bytes: null, why: why.replace(/^.*?NO VERDICT: (BENCH .*?: )?(lane \S+ )?/, "") };
}

function countBytes() {
    const wrong = [], cells = {};
    const ids = [BOX, ...PAIRS.flatMap((who) => ["newest/" + who, "shuffled/" + who]),
        "cold-newest/playcanvas", "cold-shuffled/playcanvas"];
    for (const id of ids) {
        cells[id] = bytesPerPair(id);
        console.log("B-5 " + id + ": " + (cells[id].why ?? cells[id].peak.toFixed(3) + " B"));
    }
    if (cells[BOX].bytes !== BOX_BYTES) wrong.push("B-5: the control of 16 B per call reads " + cells[BOX].bytes);
    for (const order of ["newest/", "shuffled/"]) {
        if (cells[order + "noop"].bytes !== 0) wrong.push("B-5: the loop itself is not at 0 in " + order + "noop");
    }
    return { cells, wrong };
}

// --- the page ------------------------------------------------------------------------------------
const table = (head, rows) => ["| " + head.join(" | ") + " |", "|" + "---|".repeat(head.length),
    ...rows.map((r) => "| " + r.join(" | ") + " |"), ""];
const FILES = ["Count.mjs", "Template.mjs", "Foils.mjs", "Adapters.mjs", "Oracle.mjs", "Pool.mjs", "Traces.mjs",
    "Misuse.mjs", "../Tlsf.js", PLAYCANVAS, TOOL, "package-lock.json", "traces/MANIFEST.json"];
const versionOf = (dir) => JSON.parse(read(dir + "/package.json")).version;
const PACKAGES = ["@humanwhocodes/memory", "@thi.ng/malloc", "memory-allocator", "playcanvas"];

const KINDS = [
    ["class", "One request per size class, every other one for one unit less than the class holds. "
        + "After each request its block is freed."],
    ["large", "300, 1,000 or 3,000 units: more than any range but the last one, which all lists have at the far end."],
    ["late", "All ranges lie in one class of the pool and one bucket of PlayCanvas; only the last one in the lists is "
        + "large enough. This is the call in which the pool's first search misses. One call per cell."],
    ["free", "The frees of `class` and `large`, and blocks that have a free range on both sides."],
];

export function page({ counts, wrong, v3 }, bytes, full) {
    const isVoid = wrong.length !== 0, say = (kind, who) => (isVoid ? "void" : word(counts[who], kind));
    const cell = (order, who) => {
        const c = bytes.cells[order + "/" + who];
        return c === undefined ? "-" : c.bytes === null ? "no number: " + c.why : String(c.bytes);
    };
    const poolBytes = ["newest", "shuffled"].map((o) => bytes.cells[o + "/pool"].bytes);
    const lines = ["# Work per call", "",
        "Written by Count.mjs: how much a call looks at, and how many heap bytes a warm pair of calls makes. Counts "
            + "only: there is no timing here. A count is not a speed.", "",
        "Node " + process.version + ", " + process.platform + " " + process.arch + ". @zakkster/lite-tlsf "
            + versionOf("..") + ", " + PACKAGES.map((p) => p + " " + versionOf("node_modules/" + p)).join(", ")
            + ", @zakkster/lite-utils " + versionOf("../node_modules/@zakkster/lite-utils") + ".", "",
        ...table(["File", "sha256"], FILES.map((f) => [f, createHash("sha256").update(read(f)).digest("hex")])),
        "## What the rules say", "",
        "- V3 " + (v3 ? "holds: firstFit, the control that must climb, at least doubles from step to step in `large` "
            + "from " + FLAT_FROM + " blocks on." : "VOID: firstFit does not climb, so these loads show nothing, and "
            + "the timing is void too."),
        ...wrong.map((w) => "- VOID: " + w + "."),
        ...["class", "large", "free"].map((k) => "- pool, `" + k + "`: " + say(k, "pool") + "."),
        "- pool, `late`: " + say("late", "pool") + ". No bound holds for this call: it may read every range of its "
            + "class.",
        "- B-5: " + (bytes.wrong.length === 0 ? "the control reads its " + BOX_BYTES + " B per call, the empty loop 0."
            : "VOID: " + bytes.wrong.join("; ") + "."), "",
        "flat = the largest count at " + SIZES.at(-1) + " live blocks is at most the largest at " + FLAT_FROM
            + ". climbs = it is not. void = a check failed, and no row says anything.", "",
        "## B-1: what one call looks at", "",
        "N live blocks with a free range between any two, in 64 size classes, and one free range behind them that is "
            + "larger than all. Cells: largest (mean) over the calls.",
        "- pool: table elements read or written, both counted, by the whole call.",
        "- playcanvas: free ranges looked at in the loop over one bucket. It takes the head of a higher bucket without "
            + "looking at others; that counts 0.",
        "- firstFit, bestFit: free ranges looked at.",
        "- These are different units. Compare the cells of a row with each other, not the rows.", ""];
    for (const [kind, text] of KINDS) {
        const who = kind === "free" ? ["pool"] : Object.keys(WHO);
        const rows = who.map((w) => [w, ...counts[w].map((c) => c[kind].text), say(kind, w)]);
        if (kind === "class") rows.push(["playcanvas, free ranges in its fullest bucket", ...full, "-"]);
        lines.push("### " + kind, "", text, "", ...table(["Contestant", ...SIZES, "Rule"], rows));
    }
    lines.push("## B-5: heap bytes per pair", "",
        "One pair = one block allocated and one freed, at " + BLOCKS + " live blocks, sizes 16 to 1,024 bytes, after "
            + "200,000 pairs. newest: the block just allocated is freed. shuffled: a live block from a prepared list "
            + "is freed and the next one takes its place. Measured with alloc-per-op.mjs, rounded to whole bytes; the "
            + "most of four windows of 100,000 pairs.", "",
        ...table(["Contestant", "newest", "shuffled"], [
            ...PAIRS.map((w) => [w === "newUint8Array" ? "`new Uint8Array(n)`" : w, cell("newest", w),
                cell("shuffled", w)]),
            ["playcanvas, cold", cell("cold-newest", "playcanvas"), cell("cold-shuffled", "playcanvas")],
            ["control: one object of 16 B per call", String(bytes.cells[BOX].bytes ?? bytes.cells[BOX].why), "-"]]),
        poolBytes.every((b) => b === 0) ? "pool: zero heap allocation per call once optimized."
            : "pool: NOT at 0 here, see the table.", "",
        "playcanvas, cold: its list of spare nodes is emptied after every pair, as for a program whose number of "
            + "blocks still grows. Warm, it reuses its nodes.", "",
        "node " + FLAGS.join(" ") + " alloc-per-op.mjs " + TOOL_ARGS.join(" "), "",
        "## What is not counted", "",
        "- `free` of playcanvas, firstFit and bestFit. bestFit shifts its list in `free`.",
        "- Work of the pool outside its tables, and of the others outside the loop named above.",
        "- The byte allocators in B-1: their searches have no counter here.",
        "- Memory outside the heap: the bytes of an `ArrayBuffer`, so also the payload of `new Uint8Array(n)`.",
        "- Bytes made before the code is optimized, and by the set-up.",
        "- Time. No count here says which call is quicker.", "");
    return lines.join("\n").trimEnd() + "\n";
}

if (isMain(import.meta.url)) {
    const only = argOf("only"), out = argOf("out");
    for (const a of process.argv.slice(2)) if (!/^--(out=.+|only=work)$/.test(a)) throw new Error("unknown: " + a);
    const b1 = countWork();
    for (const [who, c] of Object.entries(b1.counts)) {
        for (const kind of who === "pool" ? ["class", "large", "late", "free"] : ["class", "large", "late"]) {
            console.log("B-1 " + who + " " + kind + ": " + c.map((x) => x[kind].text).join(", "));
        }
    }
    const b5 = only === "work" ? { cells: {}, wrong: [] } : countBytes();
    const wrong = [...b1.wrong, ...b5.wrong];
    if (only !== "work") {
        const text = page(b1, b5, SIZES.map(fullest));
        writeFileSync(out ?? new URL("results/WORK.md", import.meta.url), text);
        console.log("written, sha256 " + createHash("sha256").update(text).digest("hex"));
    }
    for (const w of wrong) console.log("VOID " + w);
    process.exitCode = wrong.length === 0 ? 0 : 1;
}
