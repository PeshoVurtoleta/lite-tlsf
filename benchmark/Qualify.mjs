/**
 * Qualify.mjs -- runs the oracle on every contestant and prints who may stand in which table. Counts and yes / no only.
 *
 *   node Qualify.mjs [--out=FILE]  the parent: one child process per contestant and configuration, at most 6 at a time;
 *                                  FILE gets the printed text too
 *   node Qualify.mjs --one=ID      a child: prints one JSON line
 *
 * Exit 0 = every cell filled, our own foils and controls clean, versions as locked. A finding on a rival is a result,
 * not a failure. Two runs must print the same text. The load is the oracle's safety load, NOT a fill measurement.
 */
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { ADAPTERS } from "./Adapters.mjs";
import { FOILS, bestFit, firstFit, noop } from "./Foils.mjs";
import { halfFit } from "./HalfFit.mjs";
import { REFUSED, checkSize, qualify } from "./Oracle.mjs";
import { pool } from "./Pool.mjs";

const SELF = fileURLToPath(import.meta.url);
const TIMEOUT_MS = 240000;
const PARALLEL = 6;
const OPTIONS = { seeds: 40, steps: 4000, length: 4096, maxLive: 256, verifyEvery: 32 };
const WIDE_LENGTH = 65536; // a third run for exact searches: on 4,096 units a wrong last step of one hardly shows
const R_ALIGNS = [1, 3, 5, 6, 7, 12];
const R_UNIT = 4; // bytes per unit: the oracle writes and checks 4 bytes for every unit of group R
const FACT_SIZES = [...Array.from({ length: 64 }, (_, i) => i + 1), 100, 127, 255, 256, 1000, 4095, 4096, 65537];
const FACT_LENGTH = 1 << 20;
const FACT_BLOCKS = 8;
const OPTIONAL = ["allocAligned", "size", "grow", "compact", "resize"];

const CONFIGS = [];
for (const adapter of [...ADAPTERS, ...FOILS, bestFit, pool, halfFit]) {
    if (adapter.group === "R") CONFIGS.push({ id: adapter.name, adapter, align: null });
    else for (const align of [8, 16]) CONFIGS.push({ id: adapter.name + "@" + align, adapter, align });
}
const CONTROL_ID = "firstFit-steps";
const isOurs = (a) => a.version === "own" || a.ours === true;
/** Their search promises to find a fit whenever there is one. */
const EXACT = [firstFit, bestFit, pool, halfFit];

// --- child ---------------------------------------------------------------------------------------
/** firstOffset and charged(n) against what a fresh instance does: 8 equal blocks must lie charged(n) apart. */
function facts(c) {
    const out = { firstOffset: null, charged: null, firstOffsetBad: null, chargedBad: null, sizes: FACT_SIZES.length };
    for (const n of FACT_SIZES) {
        checkSize(n);
        const inst = c.adapter.create(FACT_LENGTH, 1, FACT_BLOCKS, c.align === null ? {} : { align: c.align });
        const want = inst.charged(n);
        out.firstOffset = inst.firstOffset;
        let last = 0;
        for (let i = 0; i < FACT_BLOCKS; i++) {
            const h = inst.alloc(n);
            if (h === REFUSED) throw new Error("facts: refused " + n);
            const at = inst.offset(h);
            if (i === 0) {
                if (at !== inst.firstOffset) out.firstOffsetBad ??= "n = " + n + ": at " + at;
            } else if (at - last !== want) {
                out.chargedBad ??= "n = " + n + ", block " + i + ": takes " + (at - last) + ", formula " + want;
            }
            last = at;
        }
    }
    return out;
}

function runOne(c) {
    // spills / threw live on the instances; the oracle does not see them
    const made = [];
    const counted = {
        ...c.adapter,
        create(...args) {
            const inst = c.adapter.create(...args);
            made.push(inst);
            return inst;
        },
    };
    const isR = c.adapter.group === "R";
    const result = qualify(counted, { ...OPTIONS, unitBytes: isR ? R_UNIT : 1, aligns: isR ? R_ALIGNS : [c.align] });
    // the oracle calls a refusal false when n units fit at the alignment; the adapter asked for n + a - 1. Without
    // aligned requests that padding is gone and what is left is the module's own search.
    const plain = isR ? qualify(c.adapter, { ...OPTIONS, unitBytes: R_UNIT, aligns: [1] }) : null;
    const wide = EXACT.includes(c.adapter)
        ? qualify(c.adapter, { ...OPTIONS, length: WIDE_LENGTH, unitBytes: 1, aligns: [1] }) : null;
    const extra = {};
    for (const key of ["spills", "threw"]) {
        if (key in made[0]) extra[key] = made.reduce((sum, inst) => sum + inst[key], 0);
    }
    const reasons = c.adapter.notApplicable;
    const unexplained = OPTIONAL.filter((k) => (typeof made[0][k] === "function") === (k in reasons));
    return { facts: facts(c), result, plain, wide, extra, unexplained };
}

/** Blocks visited per search with k free blocks of 1 unit in front of one that fits. */
function firstFitSteps() {
    const rows = [];
    for (let e = 4; e <= 12; e++) {
        const k = 1 << e;
        const inst = firstFit.create(2 * k + 64, 1, 2 * k + 8);
        const small = [];
        for (let i = 0; i < 2 * k; i++) small.push(inst.alloc(1));
        for (let i = 0; i < 2 * k; i += 2) inst.free(small[i]);
        const searches = 64;
        let from = inst.steps;
        for (let i = 0; i < searches; i++) inst.free(inst.alloc(2));
        const hit = (inst.steps - from) / searches;
        from = inst.steps;
        for (let i = 0; i < searches; i++) if (inst.alloc(65) !== REFUSED) throw new Error("65 units fit");
        rows.push({ free: k, hit, miss: (inst.steps - from) / searches });
    }
    return rows;
}

// --- parent --------------------------------------------------------------------------------------
function child(id) {
    return new Promise((resolve) => {
        const args = [SELF, "--one=" + id];
        execFile(process.execPath, args, { timeout: TIMEOUT_MS, maxBuffer: 1 << 26 }, (error, stdout, stderr) => {
            if (error && error.killed) return resolve({ error: "TIMEOUT" });
            if (error) return resolve({ error: "PROCESS " + (stderr || error.message).trim().slice(0, 600) });
            try {
                resolve(JSON.parse(stdout));
            } catch (e) {
                resolve({ error: "no JSON: " + stdout.slice(0, 200) });
            }
        });
    });
}

async function children(ids) {
    const out = new Array(ids.length);
    let next = 0;
    const worker = async () => {
        while (next < ids.length) { const i = next++; out[i] = await child(ids[i]); }
    };
    await Promise.all(Array.from({ length: Math.min(PARALLEL, ids.length) }, worker));
    return out;
}

const problems = [];
let printed = "";
function print(line) {
    console.log(line);
    printed += line + "\n";
}
const row = (cells) => print("| " + cells.join(" | ") + " |");
const sha = (s) => createHash("sha256").update(s).digest("hex");

/** The oracle asks for reuse. bumpFloor by its nature never reuses: NOT COVERED is its right answer, not a problem. */
const onlyNoReuse = (a, r) => a.neverReuses === true && r.findings.length === 0 && r.crash === null
    && r.missing.length === 1 && r.missing[0] === "reuse";

function checkCell(c, r, code) {
    const cell = r.checks[code];
    if (cell === "FAIL") {
        const hits = r.findings.filter((f) => f.code === code);
        return "FAIL (" + new Set(hits.map((f) => f.seed)).size + " seeds)";
    }
    if (cell === "NOT COVERED" && r.findings.length === 0 && !onlyNoReuse(c.adapter, r)) {
        problems.push(c.id + ": " + code + " not covered");
    }
    return cell;
}

const measured = (r) => r.spaceBack.yes + r.spaceBack.no === OPTIONS.seeds;
const asClaimed = (c, r) => (r.spaceBack.no === 0) === c.adapter.mergesClaim;

function spaceCell(c, r) {
    const { yes, no } = r.spaceBack;
    const all = yes + no;
    if (all !== OPTIONS.seeds && r.findings.length === 0) problems.push(c.id + ": spaceBack ran on " + all + " seeds");
    return (all !== OPTIONS.seeds ? "not measured" : no === 0 ? "yes" : "NO") + " (" + yes + "/" + all + ")";
}

function table(group, list, out) {
    print("\n## Group " + group + (group === "R"
        ? ", " + R_UNIT + " bytes per unit, 30% of the requests aligned to one of " + R_ALIGNS.join(", ") + " units"
        : ", 1 byte per unit, one alignment per row"));
    const codes = ["OVERLAP", "RANGE", "ALIGN", "PAYLOAD", "SIZE", "MOVE", "GROW", "FREE"];
    row(["Contestant", "Overlap", "Range", "Alignment", "Payload", "Size", "Moves", "Growth", "Free",
        "Space comes back", "as claimed", "False refusals", "without aligned requests"]);
    row(new Array(13).fill("---"));
    const rows = list.filter((c) => c.adapter.group === group);
    for (const c of rows) {
        const o = out.get(c.id);
        if (o.error) { row([c.id, ...new Array(12).fill(o.error.split("\n")[0])]); continue; }
        const r = o.result;
        row([c.id, ...codes.map((code) => checkCell(c, r, code)), spaceCell(c, r),
            !measured(r) ? "n/a" : asClaimed(c, r) ? "yes" : "NO",
            ...[r, o.plain].map((x) => (group === "B" ? "n/a" : x.falseRefusals + " of " + x.coverage.refusals))]);
    }
    if (group === "R") {
        print("\nThe last two columns: for an aligned request the adapter asks for n + a - 1 units, so a refusal "
            + "counted as false can be the padding's, not the search's. The last column is a second run of the same "
            + "seeds without aligned requests.");
        print("\npool and halfFit align by themselves: their adapter asks for n and a. The module looks for a "
            + "free range of n + a - 1 units and then at one range of its highest class, so here too a refusal can be "
            + "false.");
        print("\nExact searches once more, " + WIDE_LENGTH + " units, 1 byte per unit, no aligned requests");
        row(["Contestant", "verdict", "space comes back", "false refusals"]);
        row(["---", "---", "---", "---"]);
        for (const c of rows.filter((x) => EXACT.includes(x.adapter))) {
            const { error, wide } = out.get(c.id);
            if (error) continue;
            const { yes, no } = wide.spaceBack;
            row([c.id, wide.verdict, yes + "/" + (yes + no), wide.falseRefusals + " of " + wide.coverage.refusals]);
            if (wide.verdict !== "pass" || yes !== OPTIONS.seeds || wide.falseRefusals !== 0) {
                problems.push(c.id + ": not clean on " + WIDE_LENGTH + " units");
            }
        }
    }
    print("\nCoverage, summed over the seeds");
    const keys = ["allocs", "frees", "refusals", "reuse", "aligned", "grows", "beyond", "compacts", "moves", "maxLive"];
    row(["Contestant", ...keys, "other"]);
    row(new Array(keys.length + 2).fill("---"));
    for (const c of rows) {
        const o = out.get(c.id);
        if (o.error) continue;
        const other = Object.entries(o.extra).map(([k, v]) => k + " " + v + " (probes included)");
        const w = o.result.orderedWouldWork;
        if (w !== null) other.push("in the reported order inside one buffer: right " + w.yes + ", wrong " + w.no);
        row([c.id, ...keys.map((k) => o.result.coverage[k]), other.join("; ") || "-"]);
    }
    print("\nFormulas on fresh instances, " + FACT_SIZES.length
        + " sizes (1 .. 64, 100 .. 65537), 8 blocks each");
    row(["Contestant", "firstOffset", "holds", "charged(n) holds", "charged(1), (64), (1000)"]);
    row(["---", "---", "---", "---", "---"]);
    for (const c of rows) {
        const o = out.get(c.id);
        if (o.error) continue;
        const f = o.facts;
        const inst = c.adapter.create(FACT_LENGTH, 1, 8, c.align === null ? {} : { align: c.align });
        row([c.id, f.firstOffset, f.firstOffsetBad ?? "yes", f.chargedBad ?? "yes",
            [1, 64, 1000].map((n) => inst.charged(n)).join(", ")]);
        if (isOurs(c.adapter) && (f.firstOffsetBad ?? f.chargedBad)) {
            problems.push(c.id + ": own formula wrong");
        }
    }
    print("\nFindings");
    let none = true;
    for (const c of rows) {
        const o = out.get(c.id);
        if (o.error) { none = false; print("- " + c.id + ": " + o.error); continue; }
        const r = o.result;
        if (r.first !== null) {
            none = false;
            print("- " + c.id + ": " + r.findings.length + " in all; first " + JSON.stringify(r.first));
        }
        if (o.plain !== null && o.plain.verdict !== r.verdict) {
            none = false;
            print("- " + c.id + ": " + r.verdict + ", but " + o.plain.verdict + " without aligned requests");
        }
        if (r.crash !== null) { none = false; print("- " + c.id + ": CRASH " + JSON.stringify(r.crash)); }
    }
    if (none) print("- none");
    print("\nn/a, with the reason");
    for (const adapter of new Set(rows.map((c) => c.adapter))) {
        for (const [k, v] of Object.entries(adapter.notApplicable)) {
            print("- " + adapter.name + ", " + k + ": " + v);
        }
        if (adapter.freeReports === false) {
            print("- " + adapter.name + ", free: the module never says that a free failed");
        }
        if (adapter.neverReuses) {
            print("- " + adapter.name + ", NOT COVERED: no finding, but no unit was ever handed out twice, and "
                + "the oracle asks for that; its free does nothing, so it never can be");
        }
    }
    if (group === "B") {
        print("- all of group B, false refusals: the module's headers and rounding lie in the free units that "
            + "the oracle sees, so a free run of n units does not mean that n fit");
    }
}

function versions() {
    const read = (p) => readFileSync(new URL(p, import.meta.url), "utf8");
    const text = read("./package-lock.json");
    const lock = JSON.parse(text).packages;
    const direct = JSON.parse(read("./package.json")).dependencies;
    print("\n## Versions, installed against package-lock.json (sha256 " + sha(text) + ")");
    for (const [path, entry] of Object.entries(lock)) {
        if (path === "") continue;
        const name = path.slice(path.lastIndexOf("node_modules/") + 13);
        const have = JSON.parse(read("./" + path + "/package.json")).version;
        const same = have === entry.version && (!(name in direct) || direct[name] === have);
        if (!same) problems.push(name + ": installed " + have + ", locked " + entry.version);
        print("- " + name + " " + have + (same ? " = lock" : " NOT the lock's " + entry.version)
            + (name in direct ? ", contestant" : ""));
    }
}

async function main() {
    const ids = [...CONFIGS.map((c) => c.id), CONTROL_ID];
    const results = await children(ids);
    const out = new Map(ids.map((id, i) => [id, results[i]]));
    print("# Qualification: seeds 1.." + OPTIONS.seeds + ", " + OPTIONS.steps + " steps, length " + OPTIONS.length
        + ", at most " + OPTIONS.maxLive + " live. A safety load, not a fill measurement.");
    for (const f of ["Oracle.mjs", "Adapters.mjs", "Foils.mjs", "Pool.mjs", "HalfFit.mjs", "../Tlsf.js",
        "Qualify.mjs"]) {
        print(f + " sha256 " + sha(readFileSync(new URL("./" + f, import.meta.url), "utf8")));
    }
    for (const c of CONFIGS) {
        const o = out.get(c.id);
        if (o.error) { problems.push(c.id + ": " + o.error); continue; }
        for (const k of o.unexplained) problems.push(c.id + ": " + k + " is both there and n/a, or neither");
        const r = o.result;
        if (r.crash !== null) problems.push(c.id + ": crash");
        if (EXACT.includes(c.adapter) && o.plain.falseRefusals !== 0) problems.push(c.id + ": its search missed a fit");
        if (isOurs(c.adapter) && r.verdict !== "pass" && !onlyNoReuse(c.adapter, r)) {
            problems.push(c.id + ": our own code, verdict " + r.verdict);
        }
        if (isOurs(c.adapter) && measured(r) && !asClaimed(c, r)) {
            problems.push(c.id + ": our own code, space comes back: not as claimed");
        }
    }
    table("R", CONFIGS, out);
    print("- " + noop.name + " is not in the table: " + noop.notQualified);
    table("B", CONFIGS, out);

    print("\n## Control firstFit: blocks visited per search, k free blocks of 1 unit before the one that fits");
    const steps = out.get(CONTROL_ID);
    if (steps.error) {
        problems.push(CONTROL_ID + ": " + steps.error);
    } else {
        row(["k", "search for 2 units (fits)", "search for 65 units (refused)"]);
        row(["---", "---", "---"]);
        for (const s of steps) row([s.free, s.hit, s.miss]);
        const rises = steps.every((s, i) => i === 0 || (s.hit > steps[i - 1].hit && s.miss > steps[i - 1].miss));
        print("rises at every step: " + (rises ? "yes" : "NO"));
        if (!rises) problems.push("firstFit does not climb: it is no control");
    }
    versions();
    print("\nsha256 of all result integers: " + sha(JSON.stringify([...out])));
    print("problems: " + (problems.length === 0 ? "none" : ""));
    for (const p of problems) print("- " + p);
    process.exitCode = problems.length === 0 ? 0 : 1;
    const target = process.argv.find((a) => a.startsWith("--out="));
    if (target !== undefined) writeFileSync(target.slice(6), printed);
}

const one = process.argv.find((a) => a.startsWith("--one="));
if (one === undefined) {
    await main();
} else {
    const id = one.slice(6);
    const c = CONFIGS.find((x) => x.id === id);
    if (c === undefined && id !== CONTROL_ID) throw new Error("unknown id " + id);
    process.stdout.write(JSON.stringify(c === undefined ? firstFitSteps() : runOne(c)));
}
