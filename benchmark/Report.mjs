/**
 * Report.mjs -- turns the counts of Matrix.mjs into tables.
 *
 *   node Report.mjs [results/counts.json]     writes results/COUNTS.md
 *
 * The same input gives the same text. Exits 1 and writes nothing if the counts were not made with the files, packages
 * and traces on disk (rule V7), or if a full run lacks a row, has one twice or has one without all its seeds.
 * stats, compare, share, fills, judgeV2, judgeK2, judgeK3, provenance and completeness are exported for tests. The
 * words: METHODOLOGY.md.
 */
import { createHash } from "node:crypto";
import { readFileSync, realpathSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { CONTROLS, CONTROL_TRACE, COST_TABLES, FILL_TABLES, GROWERS, HEAD_FILES, HEAP_CONTROLS, HEAP_PROCESSES,
    PACKAGES } from "./Matrix.mjs";
import { TRACES } from "./Traces.mjs";

const MIN_POINTS = 0.5;
const MIN_ERRORS = 3;
const K2_ROWS = 2;

// --- pure functions ------------------------------------------------------------------------------
/** sd with n - 1. */
export function stats(values) {
    const n = values.length;
    if (n === 0) throw new Error("stats of nothing");
    const mean = values.reduce((s, v) => s + v, 0) / n;
    const sd = n < 2 ? 0 : Math.sqrt(values.reduce((s, v) => s + (v - mean) ** 2, 0) / (n - 1));
    return { n, mean, sd, min: Math.min(...values), max: Math.max(...values) };
}

/**
 * Rule R6 on per-seed fills in percent: a - b in points, its standard error, and one word seen from a. "better" and
 * "worse" need 0.5 points and 3 standard errors, both; anything less is a tie.
 */
export function compare(a, b) {
    if (a.length !== b.length) throw new Error("compare: not the same seeds");
    const d = stats(a.map((v, i) => v - b[i]));
    const se = d.sd / Math.sqrt(d.n), size = Math.abs(d.mean);
    const clear = size >= MIN_POINTS && size >= MIN_ERRORS * se;
    return { points: d.mean, se, word: !clear ? "tie" : d.mean > 0 ? "better" : "worse" };
}

/** Sum over the seeds divided by a sum over the seeds. */
export function share(seeds, of, by) {
    const sum = (f) => seeds.reduce((s, x) => s + f(x), 0);
    return sum(of) / sum(by);
}

/** holder[key] if it is a number; else an error, because a figure or a word made of nothing must not be printed. */
function numberOf(where, row, holder, key) {
    if (!Number.isFinite(holder[key])) throw new Error(where + ": a seed without a number: " + keyOf(row));
    return holder[key];
}

/** Fill in percent per seed, or null if a seed ended without a refusal. */
export function fills(row) {
    if (row.seeds.some((s) => !s.refused)) return null;
    const length = numberOf("fills", row, row, "length");
    return row.seeds.map((s) => (100 * numberOf("fills", row, s, "liveUnits")) / length);
}

/**
 * Rule V2 on per-seed fills in percent: HalfFit has to fill less than the pool by 3 standard errors of the paired
 * difference. The 0.5 points of "better" are not part of it. Where it does not hold, the fill row is void.
 */
export function judgeV2(halfFills, poolFills) {
    const { points, se } = compare(halfFills, poolFills);
    return { points, se, holds: points < 0 && Math.abs(points) >= MIN_ERRORS * se };
}

/**
 * Rule K2. rows: [{ trace, rival, pool, half }], per-seed fills of PlayCanvas, the pool and HalfFit. `better` = the
 * traces on which PlayCanvas is better than the pool, `clean` = those of them that V2 does not void.
 */
export function judgeK2(rows) {
    const better = rows.filter((r) => compare(r.rival, r.pool).word === "better").map((r) => r.trace);
    const voids = rows.filter((r) => !judgeV2(r.half, r.pool).holds).map((r) => r.trace);
    const clean = better.filter((t) => !voids.includes(t));
    return { of: rows.length, better, voids, clean, fires: better.length >= K2_ROWS || clean.length >= K2_ROWS };
}

/**
 * Rule K3. rows: [{ trace, typed, first, objects, rival }] in bytes per live block; typed = the mean of all seeds,
 * first = seed 1. `dearer` = traces not below the rival in either reading, `firstOnly` = those of them that are below
 * it by the mean.
 */
export function judgeK3(rows) {
    const out = rows.map((r) => ({ ...r, below: Math.max(r.typed, r.first) + r.objects < r.rival }));
    const dearer = out.filter((r) => !r.below);
    return { rows: out, dearer: dearer.map((r) => r.trace),
        firstOnly: dearer.filter((r) => r.typed + r.objects < r.rival).map((r) => r.trace) };
}

// --- may these counts be printed -----------------------------------------------------------------
const read = (name) => readFileSync(new URL(name, import.meta.url));
const shaOf = (bytes) => createHash("sha256").update(bytes).digest("hex");

/** Rule V7: what differs between the head of the counts and the files on disk. Empty = nothing. */
export function provenance(head) {
    const out = [];
    const same = (what, names, have, want) => {
        for (const name of new Set([...names, ...Object.keys(have ?? {})])) {
            if (!names.includes(name)) out.push(what + " " + name + " is in the head and not known here");
            else if (have?.[name] === undefined) out.push(what + " " + name + " is not in the head");
            else if (have[name] !== want(name)) {
                out.push(what + " " + name + " is not the one these counts were made with");
            }
        }
    };
    same("file", HEAD_FILES, head.sha256, (name) => shaOf(read(name)));
    const locked = JSON.parse(read("package-lock.json").toString()).packages;
    same("package", PACKAGES, head.versions, (name) => locked["node_modules/" + name].version);
    for (const t of TRACES) {
        if (shaOf(read("traces/" + t.name + ".json.br")) !== t.packedSha256) {
            out.push("trace " + t.name + " is not the one in the manifest");
        }
    }
    if (head.only !== null && !(typeof head.only === "string" && head.only !== "")) {
        out.push("the head does not say whether this is a full run");
    }
    return out;
}

const keyOf = (r) => [r.section, r.table, r.contestant, r.trace, r.mode].map((x) => x ?? "-").join(" / ");

/** Every row that a full run has: key -> the seeds it needs, the processes of a heap row, or its status. */
export function expected() {
    const out = new Map();
    const add = (section, table, contestant, trace, mode, need) => {
        out.set(keyOf({ section, table, contestant, trace, mode }), need);
    };
    const none = undefined;
    for (const [table, { group, contestants, only }] of Object.entries(FILL_TABLES)) {
        const traces = TRACES.filter((t) => t.use !== "speed" && t.groups.includes(group)
            && (only === undefined || only.includes(t.name)));
        const cost = COST_TABLES.includes(table);
        const names = contestants.map((a) => a.name);
        for (const t of traces) {
            for (const name of names) {
                add("B-3", table, name, t.name, none, { seeds: t.seeds });
                if (cost) add("B-4", table, name, t.name, none, { seeds: t.seeds });
            }
            if (!cost) continue;
            for (const name of [...names, ...HEAP_CONTROLS]) {
                add("B-4 heap", table, name, t.name, none, { processes: HEAP_PROCESSES });
            }
        }
        if (cost) for (const name of names) add("larson", table, name, "larson", none, { seeds: 40 });
    }
    for (const t of TRACES.filter((x) => x.groups.includes("R") && x.name !== "larson")) {
        add("B-9", none, "oneBufferEach", t.name, "oneBufferEach", { seeds: t.seeds });
        for (const { adapter, modes } of GROWERS) {
            for (const mode of modes) add("B-9", none, adapter.name, t.name, mode, { seeds: t.seeds });
        }
    }
    const growers = GROWERS.map((g) => g.adapter.name);
    for (const { contestants } of Object.values(FILL_TABLES)) {
        for (const a of contestants) {
            if (!growers.includes(a.name)) add("B-9", none, a.name, none, none, { status: "n/a" });
        }
    }
    for (const name of CONTROLS) add("control", none, name, CONTROL_TRACE, none, { seeds: 40 });
    return out;
}

/** What is missing, double, unknown or short in the rows of a full run. Empty = nothing. */
export function completeness(rows) {
    const want = expected(), seen = new Set(), out = [];
    for (const r of rows) {
        const key = keyOf(r), need = want.get(key);
        if (seen.has(key)) out.push("double row: " + key);
        seen.add(key);
        if (need === undefined) { out.push("unknown row: " + key); continue; }
        if (r.status !== need.status) out.push("status " + r.status + " and not " + need.status + ": " + key);
        const seeds = r.seeds === undefined ? undefined : new Set(r.seeds.map((s) => s.seed)).size;
        if (seeds !== need.seeds || (seeds !== undefined && r.seeds.length !== seeds)) {
            out.push((r.seeds?.length ?? "no") + " seeds and not " + (need.seeds ?? "none") + ": " + key);
        }
        if (r.processes !== need.processes) out.push(r.processes + " processes and not " + need.processes + ": " + key);
    }
    for (const key of want.keys()) if (!seen.has(key)) out.push("missing row: " + key);
    return out;
}

// --- text ----------------------------------------------------------------------------------------
const f2 = (x) => x.toFixed(2);
const signed = (x) => (x < 0 ? "-" : "+") + Math.abs(x).toFixed(2);
const whole = (x) => String(Math.round(x));

function table(head, rows) {
    return ["| " + head.join(" | ") + " |", "|" + head.map(() => "---").join("|") + "|",
        ...rows.map((r) => "| " + r.join(" | ") + " |"), ""];
}

const unique = (rows, key) => [...new Set(rows.map((r) => r[key]))];
const NO_VERDICT = {
    mesh: "too few blocks at this old size", phase: "too few blocks at this old size",
    building: "40 seeds hardly separate anybody here; it stands for the overhead only",
};
const FILL_TITLE = {
    R4: "Group R, unit 4 B, no alignment",
    R4a3: "Group R, unit 4 B, every fourth request aligned to 3 units (12 B)",
    R4a6: "Group R, unit 4 B, every fourth request aligned to 6 units (24 B)",
    R4a12: "Group R, unit 4 B, every fourth request aligned to 12 units (48 B)",
    R32: "Group R, unit 32 B (one vertex), index blocks rounded up to it too",
    B1: "Group B, bytes, everything aligned to 8 B",
};

const DRAFT4_ROUNDS = "Not the same rounding: draft4 keeps a 4 B header in the range and rounds every block up to 8 B "
    + "(at least 16).";
const OUR_LOOP = "playcanvasStep is our loop, passes of 16 until the request fits. PlayCanvas itself makes at most one "
    + "bounded pass per change and a full pass when a request does not fit. "
    + "A block can move several times in this loop.";

const OURS = ["pool", "halfFit"];
const listed = (list) => (list.length === 0 ? "none" : list.join(", "));

/** V2 on one fill row: { points, se, holds }, or null where there is nothing to judge. */
function v2Of(rows, tableName, trace) {
    if (trace in NO_VERDICT) return null;
    const [half, pool] = ["halfFit", "pool"].map((c) => {
        const row = rows.find((r) => r.section === "B-3" && r.table === tableName && r.contestant === c
            && r.trace === trace);
        return row === undefined ? null : fills(row);
    });
    return half === null || pool === null ? null : judgeV2(half, pool);
}

/** The pool against every other contestant of one table. No word where the row is void or has no verdict. */
function poolLess(rows, tableName, mine, who) {
    const others = who.filter((c) => !OURS.includes(c));
    if (!who.includes("pool") || others.length === 0) return [];
    const fillOf = (c, trace) => {
        const row = mine.find((r) => r.contestant === c && r.trace === trace);
        return row === undefined ? undefined : fills(row);
    };
    return ["The pool less each of the others, in points, with the standard error and the word seen from the pool. A "
        + "row that is VOID by V2 or has no verdict gets no word.", "",
        ...table(["Trace", "V2", ...others], unique(mine, "trace").map((trace) => {
            const v2 = v2Of(rows, tableName, trace), pool = fillOf("pool", trace);
            return [trace, v2 === null ? "not judged" : v2.holds ? "holds" : "VOID", ...others.map((c) => {
                const other = fillOf(c, trace);
                if (pool === undefined || other === undefined) return "not run";
                if (pool === null || other === null) return "no verdict";
                const v = compare(pool, other);
                return signed(v.points) + " +-" + f2(v.se) + (v2 !== null && v2.holds ? " " + v.word : "");
            })];
        }))];
}

function fillTables(rows) {
    const out = [];
    for (const [name, title] of Object.entries(FILL_TITLE)) {
        const mine = rows.filter((r) => r.section === "B-3" && r.table === name && r.seeds !== undefined);
        if (mine.length === 0) continue;
        const who = unique(mine, "contestant"), ref = name === "B1" ? "thingCompact" : "playcanvas";
        const get = (c, t) => mine.find((r) => r.contestant === c && r.trace === t);
        out.push("### " + title, "", "Fill in %, mean of the seeds (least seed). Then the difference to " + ref
            + " in points, its standard error, and the word. Last column: rule V2, the control halfFit less the pool. "
            + "Where it does not hold the row is VOID: its numbers stay, its words do not count.", "");
        const units = mine.filter((r) => r.roundsTo !== r.unitBytes);
        if (units.length !== 0) {
            out.push("Not the same rounding: " + unique(units, "contestant").join(", ") + " work in units of "
                + unique(units, "roundsTo").join(", ") + " B; the others round inside, each in its own way. Fill "
                + "counts the bytes asked for in every column.", "");
        }
        if (who.includes("draft4")) out.push(DRAFT4_ROUNDS, "");
        const body = [], detail = [];
        for (const trace of unique(mine, "trace")) {
            const first = get(ref, trace) ?? mine.find((r) => r.trace === trace);
            const base = get(ref, trace) === undefined ? null : fills(get(ref, trace));
            const v2 = v2Of(rows, name, trace);
            const cells = [], more = [];
            for (const c of who) {
                const row = get(c, trace);
                if (row === undefined) { cells.push("not run"); more.push("not run"); continue; }
                const mineFill = fills(row);
                if (mineFill === null) {
                    const ended = row.seeds.filter((s) => !s.refused).length;
                    const why = "no verdict: " + ended + " of " + row.seeds.length + " seeds ended without a refusal";
                    cells.push(why);
                    more.push(why);
                    continue;
                }
                const s = stats(mineFill);
                let cell = f2(s.mean) + " (" + f2(s.min) + ")";
                if (c === ref) cell += " reference";
                else if (base === null) cell += " no verdict: nothing to compare with";
                else {
                    const v = compare(mineFill, base);
                    cell += " " + signed(v.points) + " +-" + f2(v.se)
                        + (v2 === null ? "" : " " + (v2.holds ? v.word : "VOID"));
                }
                cells.push(cell);
                const count = (key) => (row.seeds[0][key] === null ? "n/a"
                    : row.seeds.filter((x) => x[key]).length + "/" + row.seeds.length);
                const part = (key) => f2(stats(row.seeds.map((x) =>
                    (100 * numberOf("refusals", row, x, key)) / row.length)).mean);
                more.push([count("spaceWasThere"), count("searchMissed"),
                    ...(row.stride === 0 ? [] : [count("paddedMissed"),
                        row.seeds.filter((x) => x.refusedAligned).length + "/" + row.seeds.length]),
                    part("freeUnits"), part("largestGap")].join(" ; "));
            }
            const why = NO_VERDICT[trace];
            body.push([trace, first.label, why === undefined ? first.use : "no verdict: " + why, ...cells,
                v2 === null ? "not judged" : signed(v2.points) + " +-" + f2(v2.se) + (v2.holds ? " holds" : " VOID")]);
            detail.push([trace, ...more]);
        }
        out.push(...table(["Trace", "Label", "Use", ...who, "V2: halfFit less pool"], body));
        out.push(...poolLess(rows, name, mine, who));
        const stride = mine[0].stride !== 0;
        if (stride && OURS.some((c) => who.includes(c))) {
            out.push("pool and halfFit align inside the module: nobody pads for them, and what they skip in front "
                + "stays free. For them the third number below means that a free range of n + stride - 1 units was "
                + "there.", "");
        }
        out.push("The refusals behind it. Each cell: space was there ; search missed ; "
            + (stride ? "search missed what the adapter asked for, padding included ; refused request was an aligned "
                + "one ; " : "") + "free in % ; largest gap in %.", "", ...table(["Trace", ...who], detail));
    }
    return out;
}

function lengthTables(rows) {
    const out = ["Final length / peak live units, mean of the seeds (largest seed). 1.00 is the least possible. "
        + "Peak live is taken after a resize; during it both blocks are live, so on `grow` 1.00 cannot be reached.", "",
        OUR_LOOP, ""];
    const title = { tight: "Grows by exactly what is missing, from length 1",
        step: "Grows by at least a quarter, from a quarter of the fixed length",
        "step+pack": "As above, but packs first when the free units would be enough" };
    for (const mode of Object.keys(title)) {
        const mine = rows.filter((r) => r.section === "B-9" && r.mode === mode);
        if (mine.length === 0) continue;
        out.push("### " + title[mode], "");
        const who = GROWERS.map((g) => g.adapter.name);
        out.push(...table(["Trace", "Label", ...who], unique(mine, "trace").map((trace) => {
            const cells = GROWERS.map(({ adapter, modes }) => {
                const row = mine.find((r) => r.contestant === adapter.name && r.trace === trace);
                if (row === undefined) {
                    if (modes.includes(mode)) return "not run";
                    return adapter.moves === null ? "n/a: has no call that moves blocks"
                        : "same as playcanvas: no pack";
                }
                const s = stats(row.seeds.map((x) =>
                    numberOf("lengths", row, x, "finalLength") / numberOf("lengths", row, x, "peakLive")));
                return f2(s.mean) + " (" + f2(s.max) + ")";
            });
            return [trace, mine.find((r) => r.trace === trace).label, ...cells];
        })));
    }
    out.push("Not in these tables, by their own design:", "");
    for (const r of rows.filter((x) => x.section === "B-9" && x.status === "n/a")) {
        out.push("- " + r.contestant + ": n/a, " + r.reason);
    }
    return [...out, ""];
}

function copyTables(rows) {
    const out = ["Units per unit asked for: the sum over the seeds divided by the sum of the units of all requests, "
        + "resizes included. Buffers, growths and passes are means per seed. \"Growth, live\" copies what is live, "
        + "\"growth, all\" the whole old buffer; one of the two happens, never both. Moved units are whole blocks with "
        + "their spare room, \"growth, live\" counts only units asked for: this matters for whole.", "", OUR_LOOP, ""];
    const cell = (x) => (x === 0 ? "0" : x.toFixed(3));
    for (const mode of ["tight", "step", "step+pack"]) {
        const mine = rows.filter((r) => r.section === "B-9" && r.mode === mode);
        if (mine.length === 0) continue;
        out.push("### Mode " + mode, "");
        const body = [];
        for (const trace of unique(mine, "trace")) {
            for (const r of mine.filter((x) => x.trace === trace)) {
                const of = (key) => (s) => numberOf("copies", r, s, key);
                const mean = (key) => f2(stats(r.seeds.map(of(key))).mean);
                const per = (key) => cell(share(r.seeds, of(key), of("unitsAsked")));
                body.push([trace, r.contestant, mean("buffers"), mean("growths"), per("liveAtGrowth"),
                    per("lengthAtGrowth"), mean("passes"), mean("moves"), per("unitsMoved"), per("resizeUnits")]);
            }
            const b = rows.find((r) => r.mode === "oneBufferEach" && r.trace === trace);
            if (b === undefined) continue;
            const of = (key) => (s) => numberOf("copies", b, s, key);
            body.push([trace, "one buffer per object", f2(stats(b.seeds.map(of("buffers"))).mean), "none", "0", "0",
                "none", "none", "0", cell(share(b.seeds, of("resizeUnits"), of("unitsAsked")))]);
        }
        out.push(...table(["Trace", "Contestant", "Buffers made", "Growths", "Growth, live", "Growth, all", "Passes",
            "Moves", "Moved by packing", "Copied by resize"], body));
    }
    const base = rows.filter((r) => r.mode === "oneBufferEach");
    const all = (r, key) => stats(r.seeds.map((s) => numberOf("copies", r, s, key)));
    if (base.length !== 0) {
        out.push("### One buffer per object, no allocator", "", "A resize makes a new buffer, and for a moment both "
            + "are live. Both are in the buffers live at once. The peak live units are taken after it.", "", ...table(
            ["Trace", "Buffers made", "Most buffers live at once (largest seed)", "Peak live units"],
            base.map((r) => [r.trace, whole(all(r, "buffers").mean),
                whole(all(r, "peakBuffers").mean) + " (" + all(r, "peakBuffers").max + ")",
                whole(all(r, "peakLive").mean)])));
    }
    out.push("Group B: n/a, the reasons stand under B-9.", "");
    return out;
}

function costTables(rows, flags) {
    const out = ["Bytes per live block at the first refusal, unless a column says otherwise. The columns are different "
        + "kinds of memory and are not added up. \"Safe\" is an instance made for the most blocks any seed can have, "
        + "\"at the peak\" one made for that seed's own peak. Headers, rounding and spare room lie "
        + "inside the range. The rounding up to the unit in group R is done by the loader, is the same for everybody "
        + "and is not in these columns. JS objects: seed 1 only, median of five processes (least to most), run with "
        + flags + ". With these flags all five read the same, so least and most show no spread.", ""];
    for (const name of ["R4", "B1"]) {
        const mine = rows.filter((r) => r.section === "B-4" && r.table === name && r.seeds !== undefined);
        if (mine.length === 0) continue;
        out.push("### " + FILL_TITLE[name], "");
        if (mine.some((r) => r.contestant === "draft4")) out.push(DRAFT4_ROUNDS, "");
        const body = [];
        const heapOf = (c, t) => {
            const h = rows.find((r) => r.section === "B-4 heap" && r.table === name && r.contestant === c
                && r.trace === t);
            const of = (key) => numberOf("JS objects", h, h, key);
            return h === undefined ? "not run" : of("median") + " (" + of("least") + " to " + of("most") + ")";
        };
        for (const trace of unique(mine, "trace")) {
            for (const r of mine.filter((x) => x.trace === trace)) {
                if (r.seeds.length === 0) {
                    body.push([trace, r.contestant, "no refusal", ...Array(8).fill("-")]);
                    continue;
                }
                const of = (s, key) => numberOf("costs", r, s, key);
                const perBlock = (key) => f2(stats(r.seeds.map((s) => of(s, key) / of(s, "liveBlocks"))).mean);
                const least = r.atLeast ? "at least " : "";
                body.push([trace, r.contestant, whole(stats(r.seeds.map((s) => of(s, "liveBlocks"))).mean),
                    perBlock("typedBytesSafe"), perBlock("typedBytesAtPeak"), heapOf(r.contestant, trace),
                    perBlock("headerBytes"), least + perBlock("roundingBytes"), of(r.seeds[0], "rangeFixed"),
                    of(r.seeds[0], "typedBytesSafe"), of(r.seeds[0], "cpuCopyBytes")]);
            }
            for (const c of ["objectPerBlock", "nothing"]) {
                body.push([trace, "control: " + c, "-", "-", "-", heapOf(c, trace), "-", "-", "-", "-", "-"]);
            }
        }
        out.push(...table(["Trace", "Contestant", "Live blocks", "Typed arrays, safe", "Typed arrays, at the peak",
            "JS objects", "Headers in the range", "Rounding and spare room in the range", "Range, fixed, bytes in all",
            "Typed arrays, safe, bytes in all", "CPU copy if the range is GPU memory, bytes in all"], body));
    }
    return out;
}

function checkTables(rows) {
    const out = [];
    const larson = rows.filter((r) => r.section === "larson");
    if (larson.length !== 0) {
        out.push("larson has room for twice its peak, so nobody who reuses space should refuse. thingNoCompact does "
            + "not merge, so it can. Seeds with a refusal:", "",
            ...table(["Table", "Contestant", "Reuses space", "Seeds with a refusal"], larson.map((r) => [
                r.table, r.contestant, r.reuses ? "yes" : "no",
                r.seeds.filter((s) => s.refused).length + "/" + r.seeds.length])));
    }
    for (const r of rows.filter((x) => x.section === "control")) {
        out.push("- control " + r.contestant + ": noticed on " + r.caught + " of " + r.seeds.length + " seeds of "
            + r.trace);
    }
    return [...out, ""];
}

// --- the rules and the features ------------------------------------------------------------------
function rulesV2(rows) {
    const body = [];
    for (const name of Object.keys(FILL_TITLE)) {
        const mine = rows.filter((r) => r.section === "B-3" && r.table === name);
        if (mine.length === 0) continue;
        const all = unique(mine, "trace").map((trace) => [trace, v2Of(rows, name, trace)]);
        const judged = all.filter(([, v]) => v !== null);
        const voids = judged.filter(([, v]) => !v.holds).map(([trace]) => trace);
        const others = all.filter(([, v]) => v === null).map(([trace]) => trace);
        body.push([name + ": " + FILL_TITLE[name], judged.length, voids.length, listed(voids), listed(others)]);
    }
    return ["### V2: can the row tell a good search from a poor one?", "", "halfFit is the pool with one level of "
        + "lists. A row counts only if it fills less than the pool there, by at least " + MIN_ERRORS + " standard "
        + "errors of the paired difference. A void row keeps its numbers and gives no word, and no claim rests on it.",
        "",
        ...table(["Table", "Rows judged", "Void", "Which", "Not judged"], body)];
}

function rulesK2(rows) {
    const golden = TRACES.filter((t) => t.use === "golden").map((t) => t.name);
    const fillOf = (contestant, trace) => {
        const row = rows.find((r) => r.section === "B-3" && r.table === "R4" && r.contestant === contestant
            && r.trace === trace);
        return row === undefined ? null : fills(row);
    };
    const all = golden.map((trace) => ({ trace, rival: fillOf("playcanvas", trace), pool: fillOf("pool", trace),
        half: fillOf("halfFit", trace) }));
    const lacking = all.filter((r) => [r.rival, r.pool, r.half].includes(null)).map((r) => r.trace);
    const out = ["### K2: does PlayCanvas fill better than the pool?", "", "The rule fires if PlayCanvas is \"better\" "
        + "(" + MIN_POINTS + " points and " + MIN_ERRORS + " standard errors) on " + K2_ROWS + " or more of the "
        + golden.length + " golden rows of R4. It is counted over all of them, and once more without the void rows.",
        ""];
    if (lacking.length !== 0) {
        return [...out, "Not judged: these rows are not there or have no fill: " + listed(lacking), ""];
    }
    const k = judgeK2(all);
    return [...out,
        "- All rows: better on " + k.better.length + " of " + k.of + " (" + listed(k.better) + ").",
        "- Without the void rows (" + listed(k.voids) + "): better on " + k.clean.length + " of "
            + (k.of - k.voids.length) + " (" + listed(k.clean) + ").",
        "- " + (k.fires
            ? "K2 FIRES: PlayCanvas' search finds fits that the pool's misses, and the README has to say so."
            : "K2 does not fire: these rows do not show that PlayCanvas' search finds more than the pool's."), ""];
}

function rulesK3(rows) {
    const cost = rows.filter((r) => r.section === "B-4" && r.table === "R4");
    const heapOf = (contestant, trace) => {
        const row = rows.find((r) => r.section === "B-4 heap" && r.table === "R4" && r.contestant === contestant
            && r.trace === trace);
        return row === undefined ? undefined : numberOf("K3", row, row, "median");
    };
    // Seed 1 is the first of the trace, the one Heap.mjs replays. A seed that never refused has no costs.
    const firstSeed = (trace) => rows.find((r) => r.section === "B-3" && r.table === "R4" && r.contestant === "pool"
        && r.trace === trace)?.seeds[0].seed;
    const all = unique(cost, "trace").map((trace) => {
        const row = cost.find((r) => r.contestant === "pool" && r.trace === trace), seeds = row?.seeds ?? [];
        const per = seeds.map((s) => numberOf("K3", row, s, "typedBytesSafe") / numberOf("K3", row, s, "liveBlocks"));
        return { trace, typed: per.length === 0 ? undefined : stats(per).mean,
            first: seeds.length !== 0 && seeds[0].seed === firstSeed(trace) ? per[0] : undefined,
            objects: heapOf("pool", trace), rival: heapOf("playcanvas", trace) };
    });
    const lacks = (r) => [r.typed, r.first, r.objects, r.rival].includes(undefined);
    const k = judgeK3(all.filter((r) => !lacks(r))), lacking = all.filter(lacks).map((r) => r.trace);
    return ["### K3: is the pool's bookkeeping cheaper than PlayCanvas'?", "", "Bytes per live block at the first "
        + "refusal, table R4. The pool's two columns are added for this rule only. Everywhere else they stay apart, "
        + "because they are different kinds of memory. Typed arrays: mean of all seeds, and in the last column seed 1 "
        + "alone. JS objects: seed 1 only. A trace counts as dearer if it is dearer in either reading.", "",
        ...table(["Trace", "pool, typed arrays at the safe limit", "pool, JS objects", "playcanvas, JS objects",
            "pool below playcanvas", "pool, typed arrays, seed 1"],
        k.rows.map((r) => [r.trace, f2(r.typed), r.objects, r.rival, r.below ? "yes" : "NO", f2(r.first)])),
        ...(lacking.length === 0 ? [] : ["Not judged, a number is not there: " + listed(lacking), ""]),
        "- " + (k.dearer.length !== 0
            ? "K3 FIRES: the pool is dearer than PlayCanvas, or no cheaper, in either reading on " + k.dearer.length
                + " of " + k.rows.length + " traces (" + listed(k.dearer) + "), so the README may not use memory as an "
                + "argument. On seed 1 alone, not by the mean: " + listed(k.firstOnly) + "."
            : lacking.length !== 0 || k.rows.length === 0
                ? "K3 is not judged: numbers are missing for "
                    + (all.length === 0 ? "every trace" : listed(lacking)) + "."
                : "K3 does not fire: in either reading the pool is below PlayCanvas on all " + k.rows.length
                    + " traces judged."), ""];
}

const NEVER_SAYS = "the module never says that a free failed";
const NOT_CLAIMED = "after everything was freed the whole range did not come back as one piece (QUALIFY.md)";
/** Group B. Behind the "; " of its reason an adapter says what it does itself because its module does not align. */
const alignedInB = (a) => {
    const byAdapter = a.notApplicable.allocAligned?.split("; ")[1];
    return "one alignment for the whole pool" + (byAdapter === undefined ? "" : ", not the module's: " + byAdapter);
};
/** [column, key of notApplicable or null, does the adapter have it, the reason of a `no` without such a key] */
const FEATURES = [
    ["aligned requests", "allocAligned", (a) => !("allocAligned" in a.notApplicable)],
    ["tells the size of a block", "size", (a) => !("size" in a.notApplicable)],
    ["can grow", "grow", (a) => !("grow" in a.notApplicable)],
    ["moves blocks", "compact", (a) => a.moves !== null],
    ["resizes a block", "resize", (a) => !("resize" in a.notApplicable)],
    ["all freed space comes back as one piece", null, (a) => a.mergesClaim, NOT_CLAIMED],
    ["says when a free is wrong", null, (a) => a.freeReports !== false, NEVER_SAYS],
];

function featureTable() {
    const out = ["Made from the fields of the adapters. A `no` says that the adapter does not offer it; the reason "
        + "below says whether the module lacks it or it is not used here. \"Says when a free is wrong\" means that it "
        + "can report one, not that it notices every one: Misuse.mjs shows what a wrong free does. Qualify.mjs calls "
        + "every method that is there, checks that a missing one has its reason, and measures the merging. "
        + "Misuse.mjs drives the four rival packages, the pool and halfFit only. draft4 is in neither script. "
        + "firstFit, bestFit, pool and halfFit in group B are the modules of group R in units of 8 B; their yes and no "
        + "is taken from there.", "", "\"Says when a free is wrong\" was put to the test only for the modules in "
        + "Misuse.mjs; for the others it is the adapter's own word.", ""];
    for (const group of ["R", "B"]) {
        const seen = new Map();
        const all = [...Object.values(FILL_TABLES).flatMap((t) => t.contestants), ...GROWERS.map((g) => g.adapter)];
        for (const a of all) if (a.group === group && !seen.has(a.name)) seen.set(a.name, a);
        const reasons = [];
        const body = [...seen.values()].map((a) => [a.name, a.label + "; version " + a.version,
            ...FEATURES.map(([what, key, has, without]) => {
                if (key === "allocAligned" && group === "B") return alignedInB(a);
                if (!has(a)) {
                    reasons.push("- " + a.name + ", " + what + ": no, " + (a.notApplicable[key] ?? without));
                    return "no";
                }
                return key === "allocAligned" && a.nativeAlign !== true ? "yes, padded by the adapter" : "yes";
            })]);
        out.push("### Group " + group, "", ...table(["Contestant", "What it is", ...FEATURES.map((f) => f[0])], body),
            ...reasons, "");
    }
    return out;
}

/** sha = the sha256 of the file that the counts were read from. */
export function report(file, sha) {
    const { head, rows } = file;
    return [
        "# Counts", "",
        "Written by Report.mjs from the counts of Matrix.mjs. How it is counted and what each word means: "
            + "METHODOLOGY.md. Counts only: there is no timing here.", "",
        "Made from a counts file with sha256 " + sha + ". That file is not in git; Matrix.mjs makes it again.", "",
        "- noop, bumpFloor and `new Uint8Array(n)` are not in these tables. noop places nothing. bumpFloor never takes "
            + "space back and exists for timing; bump covers its fill. `new Uint8Array(n)` has no range to fill.",
        "- draft4 is a frozen draft, a reference for counts, not the published module. That one is pool.",
        "- whole and bump are models of two projects, written from reading, not their code.",
        "- bestFit is our foil. The idea is that of gfx-rs/range-alloc; it is not its code and does not speak for it. "
            + "It is no recommended allocator: its alloc looks at every free range, unless one fits exactly before "
            + "that.",
        "- No trace is a recording of a real program; see the label of each row.",
        ...(head.only === null ? [] : ["- PART OF A RUN: --only=" + head.only]), "",
        "Node " + head.node + ", " + head.platform + ". "
            + Object.entries(head.versions).map(([k, v]) => k + " " + v).join(", ") + ".", "",
        ...table(["File", "sha256"], Object.entries(head.sha256)),
        "## What the rules say", "", ...rulesV2(rows), ...rulesK2(rows), ...rulesK3(rows),
        "## What each one can do", "", ...featureTable(),
        "## B-3: fill at the first refusal, fixed length", "", ...fillTables(rows),
        "## B-9: length needed when the range may grow", "", ...lengthTables(rows),
        "## B-10: units copied and buffers made", "", ...copyTables(rows),
        "## B-4: cost of the bookkeeping", "", ...costTables(rows, head.heapFlags),
        "## Checks of the runner", "", ...checkTables(rows),
    ].join("\n").trimEnd() + "\n";
}

// --- program -------------------------------------------------------------------------------------
if (process.argv[1] !== undefined && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
    const bytes = readFileSync(process.argv[2] ?? new URL("results/counts.json", import.meta.url));
    const file = JSON.parse(bytes.toString("utf8"));
    const wrong = provenance(file.head).map((x) => "V7: " + x);
    if (file.head.only === null) wrong.push(...completeness(file.rows));
    if (wrong.length !== 0) {
        for (const line of wrong.slice(0, 20)) console.log(line);
        console.log("nothing written: " + wrong.length + " wrong");
        process.exitCode = 1;
    } else {
        const text = report(file, shaOf(bytes));
        writeFileSync(new URL("results/COUNTS.md", import.meta.url), text);
        console.log("results/COUNTS.md, sha256 " + shaOf(text));
    }
}
