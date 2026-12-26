// npm run torture:d8 -- garbage collections per lane on d8 with 31-bit small integers (pointer compression), the build
// that Chrome uses and Node does not. A value from 2^30 on that crosses a real call boxes there and only there.
// d8 = TLSF_D8, else ~/.jsvu/engines/v8/d8.
//   "D8 ERROR <reason>", exit 1: TLSF_D8 names something that is missing (a typo must not look like "no d8 here"), or
//   there is a d8 that is not known to be pointer-compressed.
//   "D8 SKIP <reason>", exit 0, with TLSF_REQUIRE_D8=1 exit 1: TLSF_D8 is not set and there is none in that place.
// Default tiers; one process per lane.
// The build under test: 0 GCs in every window. Then every allocating control of gc-controls.mjs through the same judge:
// at least 2 GCs in each of its lanes.
// MIT (c) Zahary Shinikchiev <shinikchiev@yahoo.com>
import { existsSync, readFileSync, realpathSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { BOX, CONTROLS, CONTROL_MIN, WARM, pool, run } from "../test/lib/gc-controls.mjs";
import { LANES } from "../test/lib/lanes.mjs";
import { variantFile } from "../test/lib/make.mjs";
import { SUBJECT } from "../test/lib/subject.mjs";

/**
 * Steps in the window. A box is 12 bytes here, so one on every 8th step makes 1.5 bytes per step, and CONTROL_MIN = 2
 * collections of a 1 MiB young generation need 2 x 1,048,576 / 1.5 = 1,398,102 steps. 4,000,000 make 5.7 MiB. The
 * control BOX is such a box: it turns the gate red if this window is ever too short.
 */
export const D8_HOT = 4000000;
const RED = [...CONTROLS, BOX];
// Synchronous tier-up: on a loaded host a background compile can end inside the window, and the lane then runs
// unoptimized code there, which does box. The tiers themselves stay at their defaults.
const D8_FLAGS = ["--trace-gc", "--min-semi-space-size=1", "--max-semi-space-size=1", "--no-concurrent-recompilation"];
const CHILD = fileURLToPath(new URL("./d8-child.mjs", import.meta.url));

/** "" when bin is a pointer-compressed d8, else why it is not. */
export function skipReason(bin) {
    if (!existsSync(bin)) return "no d8 at " + bin + " (set TLSF_D8, or install v8 with jsvu)";
    let pc;
    try { pc = JSON.parse(readFileSync(join(dirname(bin), "v8_build_config.json"), "utf8")).pointer_compression; }
    catch { return "v8_build_config.json beside " + bin + " is missing or unreadable: pointer compression unknown"; }
    return pc === true ? "" : bin + " is not pointer-compressed (pointer_compression: " + JSON.stringify(pc) + ")";
}
/** Judge the output of one process: { gcs, problems }. Any doubt is a problem, never a zero. */
export function judge(r, lane, steps) {
    const problems = [];
    let state = 0, gcs = 0, checks = 0; // state: 0 before, 1 inside, 2 after the window
    if (r.error) problems.push("d8 did not run to its end: " + r.error);
    if (r.signal) problems.push("d8 killed by " + r.signal);
    else if (r.status !== 0) problems.push("d8 exit " + r.status);
    for (const line of r.stdout.split("\n")) {
        if (line.startsWith("MARK ")) {
            if (line === "MARK begin " + lane && state === 0) state = 1;
            else if (line === "MARK end " + lane && state === 1) state = 2;
            else problems.push("unexpected '" + line + "' (window doubled, out of order or of another lane)");
        } else if (line.startsWith("CHECK ")) {
            checks++;
            if (line !== "CHECK " + lane + " steps=" + steps + " ok") problems.push("lane proof failed: " + line);
        } else if (state === 1 && line !== "") {
            if (/ ms: (Scavenge|Mark-Compact)\b/.test(line)) gcs++;
            else problems.push("unknown line in the window: " + line.slice(0, 100));
        }
    }
    if (state === 0) problems.push("window missing");
    if (state === 1) problems.push("window never closed");
    if (checks !== 1) problems.push(checks + " CHECK lines, want 1");
    if (problems.length !== 0 && r.stderr) problems.push("stderr: " + r.stderr.trim().split("\n")[0].slice(0, 200));
    return { gcs, problems };
}

/** One job per lane on the build under test and per lane of each control; lost = controls that cannot be built. */
export function plan() {
    const jobs = LANES.map((l) => ({ lane: l.name, path: SUBJECT, control: "" })), lost = [];
    for (const c of RED) {
        try {
            const path = variantFile([c.edit], c.name);
            for (const lane of c.lanes) jobs.push({ lane, path, control: c.name });
        } catch (e) { lost.push("control " + c.name + " cannot be built: " + e.message.trim()); }
    }
    return { jobs, lost };
}
/** Report and exit code for the outputs `got` of the jobs. 0 only if every lane is clean and every control red. */
export function verdict(jobs, lost, got) {
    const fails = [...lost], lines = [], wanted = RED.reduce((n, c) => n + c.lanes.length, 0);
    let clean = 0, caught = 0;
    jobs.forEach(({ lane, control }, i) => {
        const { gcs, problems } = judge(got[i], lane, D8_HOT + WARM);
        const ok = problems.length === 0 && (control === "" ? gcs === 0 : gcs >= CONTROL_MIN);
        if (ok) { if (control === "") clean++; else caught++; }
        const label = control === "" ? "lane " + lane : "control " + control + " in " + lane;
        lines.push("D8 " + label + " gcs=" + gcs + (ok ? (control === "" ? " ok" : " caught") : " RED"));
        if (ok) return;
        if (problems.length !== 0) for (const p of problems) fails.push(label + ": " + p);
        else if (control === "") fails.push(label + ": " + gcs + " GCs in the window, want 0");
        else fails.push(label + ": " + gcs + " GCs, want >= " + CONTROL_MIN + ": the lane is blind on this exit");
    });
    lines.push("D8 lanes clean " + clean + "/" + LANES.length + ", controls caught " + caught + "/" + wanted + " (" +
        RED.length + " controls), d8 processes " + jobs.length);
    for (const f of fails) lines.push("D8 FAIL " + f);
    const ok = fails.length === 0 && LANES.length > 0 && clean === LANES.length && wanted > 0 && caught === wanted;
    lines.push(ok ? "D8 ok" : "D8 RED");
    return { lines, code: ok ? 0 : 1 };
}

async function main() {
    const named = process.env.TLSF_D8 || ""; // empty counts as not set
    const bin = named || join(homedir(), ".jsvu", "engines", "v8", "d8");
    const want = process.env.TLSF_REQUIRE_D8;
    const required = want !== undefined && want !== "" && want !== "0"; // anything unclear counts as required
    const skip = skipReason(bin);
    if (skip !== "" && (named !== "" || existsSync(bin))) {
        console.log("D8 ERROR " + skip);
        return 1;
    }
    if (skip !== "") {
        console.log("D8 SKIP " + skip);
        if (required) console.log("D8 FAIL TLSF_REQUIRE_D8 is set, so a skip is not allowed");
        return required ? 1 : 0;
    }
    const { jobs, lost } = plan();
    console.log("D8 " + bin + "\nD8 subject " + SUBJECT + "\nD8 window " + D8_HOT + " steps after " + WARM +
        ", flags " + D8_FLAGS.join(" "));
    const got = await pool(jobs, (j) => run(bin,
        [...D8_FLAGS, "--module", CHILD, "--", j.path, j.lane, String(D8_HOT), String(WARM)]));
    const { lines, code } = verdict(jobs, lost, got);
    console.log(lines.join("\n"));
    return code;
}
// realpath: started through a symlink this must still run, not end silently with exit 0.
const direct = process.argv[1] !== undefined && fileURLToPath(import.meta.url) === realpathSync(process.argv[1]);
if (direct) process.exitCode = await main();
