// Garbage collections and bytes per call. Every exit of every hot method has a lane (test/lib/lanes.mjs), every lane
// runs in a process of its own, and for every exit a copy of the build that stores one object there must turn red.
// MIT (c) Zahary Shinikchiev <shinikchiev@yahoo.com>
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { BOX, CONTROLS, CONTROL_MIN, KEEPER, KEEPS_BAD_ARGUMENTS, KEEPS_RECORDS, KEEPS_REFUSED, KEEPS_TABLES,
    KEEPS_TIMER, pool, run, runLane } from "./lib/gc-controls.mjs";
import { EXITS, LANES, drive } from "./lib/lanes.mjs";
import { applyEdits, variantFile } from "./lib/make.mjs";
import { MODULE, SUBJECT } from "./lib/subject.mjs";
import { must } from "./lib/walk.mjs";

const rowOf = (name) => LANES.find((l) => l.name === name)?.row;

// The lanes of a row on the build under test, then the row's controls. The build is judged first, so a build that
// allocates is named as such and not by a control that no longer fits.
async function noCollections(row, t) {
    const lanes = LANES.filter((l) => l.row === row), controls = CONTROLS.filter((c) => rowOf(c.lanes[0]) === row);
    must(lanes.length > 0 && controls.length > 0, row, lanes.length + " lanes and " + controls.length + " controls");
    const bad = [];
    t.diagnostic("build " + SUBJECT);
    await pool(lanes, async (l) => {
        const r = await runLane(SUBJECT, l.name);
        t.diagnostic("lane " + l.name + ": " + r.text);
        if (!r.green) bad.push("lane " + l.name + ": " + r.text + ", want 0");
    });
    must(bad.length === 0, row, bad.join("; "));
    const jobs = [];
    for (const c of controls) {
        try {
            const build = variantFile([c.edit], c.name);
            for (const lane of c.lanes) jobs.push({ c, lane, build });
        } catch (e) { bad.push("control " + c.name + " cannot be built: " + e.message.trim()); }
    }
    await pool(jobs, async ({ c, lane, build }) => {
        const r = await runLane(build, lane);
        t.diagnostic("control " + c.name + " in " + lane + ": " + r.text);
        if (r.problem !== "") bad.push("control " + c.name + " in " + lane + ": " + r.problem);
        else if (r.green || !(r.major + r.minor >= CONTROL_MIN)) bad.push("lane " + lane + " is blind: control " +
            c.name + " stores an object per step and shows " + r.text + ", want >= " + CONTROL_MIN);
    });
    must(bad.length === 0, row, bad.join("; "));
}

test("Z01 no collection in alloc, its -1, free on all four merge paths, offsetOf, sizeOf", (t) =>
    noCollections("Z01", t));
test("Z03 no collection in grow, behind a free and behind a live last range", (t) => noCollections("Z03", t));
test("Z05 no collection in allocAligned with and without a gap, its fallback, its -1", (t) => noCollections("Z05", t));
test("Z06 no collection in a refusal with -2", (t) => noCollections("Z06", t));
test("Z09 no collection in the walk of the own class, isLive and the six numbers", (t) => noCollections("Z09", t));
test("Z10 no collection in reset and at the last handle of an entry", (t) => noCollections("Z10", t));

test("lanes: every exit has a lane and a control, every lane has a control", () => {
    const id = "lanes", source = readFileSync(SUBJECT, "utf8");
    must(new Set(LANES.map((l) => l.name)).size === LANES.length, id, "two lanes with one name");
    must(new Set(CONTROLS.map((c) => c.name)).size === CONTROLS.length, id, "two controls with one name");
    for (const l of LANES) {
        for (const e of l.exits) must(EXITS.includes(e), id, l.name + " names an unknown exit " + e);
        must(["Z01", "Z03", "Z05", "Z06", "Z09", "Z10"].includes(l.row), id, l.name + " belongs to no row: " + l.row);
    }
    for (const e of EXITS) {
        must(LANES.some((l) => l.exits.includes(e)), id, "no lane takes " + e);
        must(CONTROLS.filter((c) => c.exit === e).length === 1, id, "not exactly one control breaks " + e);
    }
    for (const c of CONTROLS) for (const n of c.lanes) {
        must(LANES.find((l) => l.name === n)?.exits.includes(c.exit) === true, id, c.name + ": lane " + n +
            " does not take " + c.exit);
    }
    for (const l of LANES) must(CONTROLS.some((c) => c.lanes.includes(l.name)), id, "no control proves " + l.name);
    // Every quoted text occurs once in the build under test. All that do not are named together.
    const lost = [...CONTROLS, BOX, KEEPER, KEEPS_BAD_ARGUMENTS, KEEPS_RECORDS, KEEPS_REFUSED, KEEPS_TABLES,
        KEEPS_TIMER].filter((c) => {
        try { return applyEdits(source, [c.edit], c.name) === source; } catch { return true; }
    });
    must(lost.length === 0, id, "controls whose text is not exactly once in the build: " +
        lost.map((c) => c.name).join(", "));
});

test("lanes: each proves that it took its exit on every step, and that proof can fail", () => {
    const id = "lanes", STEPS = 9000;
    for (const l of LANES) {
        const made = l.make(MODULE);
        drive(made.step, STEPS);
        must(made.check(STEPS) === "", id, l.name + ": " + made.check(STEPS));
        must(/^only 9000 steps/.test(made.check(STEPS + 1)), id, l.name + " does not count its steps");
    }
    // Once a lane is set up, this build refuses every call and answers every read with a wrong value.
    const { RangeAllocator } = MODULE;
    for (const l of LANES) {
        let muted = false;
        class Mute extends RangeAllocator {
            alloc(n) { return muted ? -3 : super.alloc(n); }
            allocAligned(n, a) { return muted ? -3 : super.allocAligned(n, a); }
            free(h) { if (!muted) super.free(h); }
            grow(n) { if (!muted) super.grow(n); }
            reset() { if (!muted) super.reset(); }
            offsetOf(h) { return muted ? -3 : super.offsetOf(h); }
            sizeOf(h) { return muted ? -3 : super.sizeOf(h); }
            isLive(h) { return muted ? false : super.isLive(h); }
            get length() { return muted ? -3 : super.length; }
            get usedUnits() { return muted ? -3 : super.usedUnits; }
            get freeUnits() { return muted ? -3 : super.freeUnits; }
            get liveBlocks() { return muted ? -3 : super.liveBlocks; }
            get freeBlocks() { return muted ? -3 : super.freeBlocks; }
            get maxBlocks() { return muted ? -3 : super.maxBlocks; }
        }
        const made = l.make({ ...MODULE, RangeAllocator: Mute });
        muted = true;
        drive(made.step, 10);
        must(made.check(10) === "the exit was taken on 0 of 10 steps", id, l.name + " passes on a build that does " +
            "nothing: " + (made.check(10) || "ok"));
    }
});

// Bytes on the heap per step, read by alloc-per-op of lite-utils. NO VERDICT is a failure.
const at = (rel) => fileURLToPath(new URL(rel, import.meta.url));
const json = (rel) => JSON.parse(readFileSync(at(rel), "utf8"));
const TOOL = at("../node_modules/@zakkster/lite-utils/alloc-per-op.mjs");
const BENCH = at("./lib/alloc-lanes.mjs");

/** { verdict, peak } of one lane alone. Throws on anything that is not a clean PASS or FAIL. */
async function bytesPerStep(build, lane) {
    const id = "bytes", r = await run(process.execPath, ["--expose-gc", TOOL, "--max", "1", "--json", "--lane", lane,
        BENCH], { env: { TLSF_SUBJECT: build }, timeout: 180000 });
    const what = lane + " on " + build + "\n" + r.stdout + r.stderr;
    must(r.error === "" && r.signal === null && (r.status === 0 || r.status === 1), id, "no verdict, exit " + r.status +
        " " + r.error + ": " + what);
    const out = JSON.parse(r.stdout.trim().split("\n").at(-1));
    must(out.gate.max === 1 && out.gate.lanes.length === 1 && out.gate.lanes[0].lane === lane, id, "not the lane " +
        "asked for: " + what);
    const { verdict, peak } = out.gate.lanes[0];
    must(verdict === (r.status === 0 ? "PASS" : "FAIL") && out.gate.verdict === verdict && Number.isFinite(peak), id,
        "verdict and exit code disagree: " + what);
    if (lane !== "must-fail") {
        const proof = r.stderr.split("\n").filter((l) => l.startsWith("LANE-PROOF "));
        const m = /^LANE-PROOF (\S+) steps=(\d+) ok$/.exec(proof[0] ?? "");
        must(proof.length === 1 && m !== null && m[1] === lane && Number(m[2]) >= out.warm + out.n * out.windows, id,
            "the lane proves nothing: " + what);
    }
    return { verdict, peak };
}

test("bytes: every lane stays under 1 byte per step, an object per step does not", async (t) => {
    const id = "bytes", bad = [];
    // Another version may read or print differently, so the installed one must be the pinned one.
    const pinned = json("../package.json").devDependencies["@zakkster/lite-utils"];
    const installed = json("../node_modules/@zakkster/lite-utils/package.json").version;
    must(/^\d+\.\d+\.\d+$/.test(pinned) && installed === pinned, id, "lite-utils " + installed + " is installed, " +
        pinned + " is pinned");
    const jobs = LANES.map((l) => ({ build: SUBJECT, lane: l.name, want: "PASS", label: "" }));
    jobs.push({ build: SUBJECT, lane: "must-fail", want: "FAIL", label: "control " });
    // One control in the source as well: it shows that the bytes of the build are read, not only those of the lane.
    const c = CONTROLS.find((x) => x.name === "gc-alloc");
    try {
        jobs.push({ build: variantFile([c.edit], c.name), lane: c.lanes[0], want: "FAIL", label: "control " + c.name +
            " in " });
    } catch (e) { bad.push("control " + c.name + " cannot be built: " + e.message.trim()); }
    await pool(jobs, async (j) => {
        let r;
        try { r = await bytesPerStep(j.build, j.lane); }
        catch (e) { bad.push(j.label + j.lane + ": " + e.message); return; }
        const text = j.label + j.lane + " " + r.verdict + " " + r.peak.toFixed(3) + " B per step";
        t.diagnostic(text);
        if (r.verdict !== j.want) bad.push(text + ", want " + j.want);
    });
    must(bad.length === 0, id, bad.join("; "));
});
